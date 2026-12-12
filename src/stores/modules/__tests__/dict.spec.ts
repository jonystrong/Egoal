import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'
import { createPinia, setActivePinia } from 'pinia'

import { getDictList, type Dict } from '@/api/dict'
import { DICT_IDS, useDictStore } from '../dict'

vi.mock('@/api/dict', () => ({
  getDictList: vi.fn<() => Promise<Dict[]>>(),
}))

const getDictListMock = vi.mocked(getDictList)

/** 手工控制结算时机的 Promise 替身（模拟慢接口，测并发去重） */
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

/** 与后端约定的运行模式字典报文（key 为存储值，value 为显示文本） */
const MODE_LIST = [
  { key: '1', value: '并网模式' },
  { key: '2', value: '离网模式' },
  { key: '3', value: '混合模式' },
]
const MODE_KV = { 1: '并网模式', 2: '离网模式', 3: '混合模式' }

beforeEach(() => {
  setActivePinia(createPinia())
  getDictListMock.mockReset()
})

describe('useDictStore', () => {
  it('同一字典并发与先后获取都只请求一次，缓存后不再发请求', async () => {
    const gate = deferred<typeof MODE_LIST>()
    getDictListMock.mockReturnValue(gate.promise)
    const store = useDictStore()

    // 请求进行中再次触发：共享同一个 Promise，不重复发请求
    const first = store.loadDict(DICT_IDS.RUN_MODE)
    const second = store.loadDict(DICT_IDS.RUN_MODE)
    expect(getDictListMock).toHaveBeenCalledTimes(1)

    gate.resolve(MODE_LIST)
    await expect(first).resolves.toEqual(MODE_KV)
    await expect(second).resolves.toEqual(MODE_KV)

    // 已缓存后再取：直接复用缓存
    await store.loadDict(DICT_IDS.RUN_MODE)
    expect(getDictListMock).toHaveBeenCalledTimes(1)
  })

  it('getDict 未加载时自动补发请求且只发一次，数据到达后响应式更新', async () => {
    const gate = deferred<typeof MODE_LIST>()
    getDictListMock.mockReturnValue(gate.promise)
    const store = useDictStore()

    const runModeMap = computed(() => store.getDict(DICT_IDS.RUN_MODE))
    expect(runModeMap.value).toEqual({})
    expect(getDictListMock).toHaveBeenCalledTimes(1)

    // 加载期间反复读取 / 换其他接口读取，都不重复发请求
    store.getDict(DICT_IDS.RUN_MODE)
    store.getDictList(DICT_IDS.RUN_MODE)
    expect(getDictListMock).toHaveBeenCalledTimes(1)

    gate.resolve(MODE_LIST)
    await flushPromises()
    expect(runModeMap.value).toEqual(MODE_KV)
  })

  it('getDictList 以 [{ key, value }] 输出且保持服务端返回顺序', async () => {
    getDictListMock.mockResolvedValue(MODE_LIST)
    const store = useDictStore()
    await store.loadDict(DICT_IDS.RUN_MODE)

    expect(store.getDictList(DICT_IDS.RUN_MODE)).toEqual(MODE_LIST)
  })

  it('getDictLabel 按 key 取显示值，数字 key 自动转字符串，查不到返回空串', async () => {
    getDictListMock.mockResolvedValue(MODE_LIST)
    const store = useDictStore()
    await store.loadDict(DICT_IDS.RUN_MODE)

    expect(store.getDictLabel(DICT_IDS.RUN_MODE, '2')).toBe('离网模式')
    expect(store.getDictLabel(DICT_IDS.RUN_MODE, 1)).toBe('并网模式')
    expect(store.getDictLabel(DICT_IDS.RUN_MODE, '99')).toBe('')
    expect(store.getDictLabel(DICT_IDS.RUN_MODE, undefined)).toBe('')
    expect(store.getDictLabel(DICT_IDS.RUN_MODE, '')).toBe('')
  })

  it('加载失败返回空表且不缓存；失败期间读取不自动重试，显式 loadDict 可恢复', async () => {
    getDictListMock.mockRejectedValueOnce(new Error('网络异常'))
    const store = useDictStore()

    await expect(store.loadDict(DICT_IDS.RUN_MODE)).resolves.toEqual({})
    // 失败过的字典读取时不自动重试，避免渲染期间反复发请求
    expect(store.getDict(DICT_IDS.RUN_MODE)).toEqual({})
    expect(getDictListMock).toHaveBeenCalledTimes(1)

    // 显式重试成功后恢复正常读取
    getDictListMock.mockResolvedValueOnce(MODE_LIST)
    await store.loadDict(DICT_IDS.RUN_MODE)
    expect(store.getDict(DICT_IDS.RUN_MODE)).toEqual(MODE_KV)
  })

  it('未登记数据源的字典返回空表并给出警告，不发起任何请求', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const store = useDictStore()

    await expect(store.loadDict('notRegistered')).resolves.toEqual({})
    expect(getDictListMock).not.toHaveBeenCalled()
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('notRegistered'))

    warnSpy.mockRestore()
  })

  it('任意页面（重新调用 useDictStore）共享同一份缓存，不重复请求', async () => {
    getDictListMock.mockResolvedValue(MODE_LIST)

    // 「页面 A」加载字典
    const pageA = useDictStore()
    await pageA.loadDict(DICT_IDS.RUN_MODE)

    // 「页面 B」重新取 store 并直接读取：命中缓存，不再发请求
    const pageB = useDictStore()
    expect(pageB.getDictLabel(DICT_IDS.RUN_MODE, '3')).toBe('混合模式')
    expect(getDictListMock).toHaveBeenCalledTimes(1)
  })
})
