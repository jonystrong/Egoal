import { ref } from 'vue'
import { defineStore } from 'pinia'

import { getDictList, type Dict } from '@/api/dict'

/** 供页面直接使用的字典项类型（{ key, value }） */
export type { Dict }

/**
 * 字典集中管理 store
 *
 * - 所有字典在 DICT_IDS 登记 id、在 fetchers 登记数据源，页面只认 id，不出现请求细节
 * - 同一字典全局只请求一次：已缓存直接复用；请求进行中并发调用共享同一个 Promise
 * - 读取接口为同步 + 响应式：传入字典 id 即可拿到 { key: value } 键值表或 { key, value } 列表
 *
 * 页面用法（任意页面可直接使用，无需自己发请求）：
 * ```ts
 * const dictStore = useDictStore()
 *
 * // 方式一：页面初始化时显式确保已加载（幂等，重复调用不会重复请求）
 * dictStore.loadDict(DICT_IDS.RUN_MODE)
 *
 * // 方式二：直接读。未加载时自动补发一次请求，数据到达后视图自动更新
 * const runModeMap = computed(() => dictStore.getDict(DICT_IDS.RUN_MODE))   // { key: value }
 * const runModes = computed(() => dictStore.getDictList(DICT_IDS.RUN_MODE)) // [{ key, value }]
 * dictStore.getDictLabel(DICT_IDS.RUN_MODE, device.mode)                    // 单项显示值
 * ```
 */

/** 字典 id 常量：页面统一从这里取 id，避免魔法字符串散落各处 */
export const DICT_IDS = {
  /** 储能运行模式 */
  RUN_MODE: 'runMode',
} as const

/** 已登记的字典 id 类型 */
export type DictId = (typeof DICT_IDS)[keyof typeof DICT_IDS]

/**
 * 字典 id → 数据源注册表（集中登记，TS 强制 DICT_IDS 中每个 id 都有对应数据源）。
 * 新增字典两步：① 在 DICT_IDS 中加 id；② 在此登记请求函数（api/dict 中的现成函数即可）。
 */
const fetchers: Record<DictId, (dictId: string) => Promise<Dict[]>> = {
  [DICT_IDS.RUN_MODE]: () => getDictList(),
}

export const useDictStore = defineStore('dict', () => {
  /** 字典键值表缓存：字典id → { key: value }（响应式，读取方随加载完成自动更新） */
  const dictKV = ref<Record<string, Record<string, string>>>({})
  /** 字典原始列表缓存：字典id → [{ key, value }]，保持服务端返回顺序（下拉选项等场景） */
  const dictLists = ref<Record<string, Dict[]>>({})

  /** 进行中的请求：字典id → Promise，并发调用共享同一请求 */
  const pendings = new Map<string, Promise<Record<string, string>>>()
  /** 加载失败过的字典：读取时不再自动重试，避免渲染期间反复发请求；显式 loadDict 可重试 */
  const failed = new Set<string>()

  /**
   * 加载字典（幂等）：已缓存直接返回；请求进行中则共享同一个 Promise。
   * 失败不抛出（请求封装已统一弹错提示），返回空表；再次调用本方法即可重试。
   */
  function loadDict(dictId: string): Promise<Record<string, string>> {
    failed.delete(dictId)
    const cached = dictKV.value[dictId]
    if (cached) return Promise.resolve(cached)

    const pending = pendings.get(dictId)
    if (pending) return pending

    const fetcher = (fetchers as Record<string, (id: string) => Promise<Dict[]>>)[dictId]
    if (!fetcher) {
      failed.add(dictId)
      console.warn(
        `[dictStore] 字典「${dictId}」未登记数据源，请到 src/stores/modules/dict.ts 的 fetchers 中注册`,
      )
      return Promise.resolve({})
    }

    const task = fetcher(dictId)
      .then((list) => {
        const items = Array.isArray(list) ? list : []
        const kv: Record<string, string> = {}
        for (const { key, value } of items) kv[key] = value
        dictLists.value[dictId] = items
        dictKV.value[dictId] = kv
        return kv
      })
      .catch((err) => {
        failed.add(dictId)
        console.warn(`[dictStore] 字典「${dictId}」加载失败：`, err)
        return {} as Record<string, string>
      })
      .finally(() => {
        pendings.delete(dictId)
      })
    pendings.set(dictId, task)
    return task
  }

  /** 未加载且不在加载中（也未失败过）时补发一次请求；失败过的字典等页面显式重试 */
  function ensureLoaded(dictId: string) {
    if (!dictKV.value[dictId] && !pendings.has(dictId) && !failed.has(dictId)) {
      void loadDict(dictId)
    }
  }

  /**
   * 读取字典键值表：传入字典 id 即得 { key: value }（同步、响应式）。
   * 首次读取自动补发一次请求，数据到达后引用它的计算属性 / 视图自动更新。
   */
  function getDict(dictId: string): Record<string, string> {
    ensureLoaded(dictId)
    return dictKV.value[dictId] ?? {}
  }

  /** 读取字典列表：[{ key, value }]，保持服务端返回顺序（下拉选项等场景） */
  function getDictList(dictId: string): Dict[] {
    ensureLoaded(dictId)
    return dictLists.value[dictId] ?? []
  }

  /** 取单项显示值：key 为空或字典中查不到时返回空字符串 */
  function getDictLabel(dictId: string, key: string | number | null | undefined): string {
    if (key === null || key === undefined || key === '') return ''
    ensureLoaded(dictId)
    return dictKV.value[dictId]?.[String(key)] ?? ''
  }

  return { dictKV, dictLists, loadDict, getDict, getDictList, getDictLabel }
})
