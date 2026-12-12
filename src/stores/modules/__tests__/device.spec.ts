import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { DeviceItem } from '@/api/test'
import { useDeviceStore } from '../device'

/** 缓存键：与主题 / 语言的 app-* 命名保持一致 */
const DEVICE_KEY = 'app-device'

const PCS: DeviceItem = {
  id: 3,
  name: '储能变流器 PCS-01',
  type: 'SC500HV',
  status: 'online',
  ip: '192.168.2.11',
  location: '储能集装箱 A',
  createTime: '2026-03-15 14:02',
}
const METER: DeviceItem = {
  id: 5,
  name: '智能电表 EM-01',
  type: 'DTSD1352',
  status: 'online',
  ip: '192.168.1.31',
  location: '1#配电室',
  createTime: '2026-03-18 10:41',
}

/** 模拟页面刷新 / 浏览器重启：换一个全新 pinia，新 store 只能靠 localStorage 恢复 */
function reopenStore() {
  setActivePinia(createPinia())
  return useDeviceStore()
}

beforeEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('useDeviceStore', () => {
  it('从未选择过设备时为 null，且不写缓存', () => {
    const store = reopenStore()

    expect(store.currentDevice).toBeNull()
    expect(localStorage.getItem(DEVICE_KEY)).toBeNull()
  })

  it('记录设备后写入缓存；页面刷新（store 重建）自动恢复该设备', () => {
    reopenStore().setCurrentDevice(PCS)

    const reopened = reopenStore()
    expect(reopened.currentDevice).toEqual(PCS)
  })

  it('切换设备以最后一次为准：缓存被覆盖，刷新后恢复的是新设备', () => {
    reopenStore().setCurrentDevice(PCS)
    const store = reopenStore()

    store.setCurrentDevice(METER)

    expect(reopenStore().currentDevice).toEqual(METER)
  })

  it('设备信息更新（如信息设置保存改名）后刷新仍是更新后的内容', () => {
    const store = reopenStore()
    store.setCurrentDevice(PCS)

    store.setCurrentDevice({ ...PCS, name: '储能变流器 PCS-01（改）', status: 'alarm' })

    expect(reopenStore().currentDevice).toEqual({
      ...PCS,
      name: '储能变流器 PCS-01（改）',
      status: 'alarm',
    })
  })

  it('传 null 清除设备并删除缓存，刷新后不再恢复', () => {
    const store = reopenStore()
    store.setCurrentDevice(PCS)

    store.setCurrentDevice(null)

    expect(store.currentDevice).toBeNull()
    expect(localStorage.getItem(DEVICE_KEY)).toBeNull()
    expect(reopenStore().currentDevice).toBeNull()
  })

  it('缓存损坏或结构不符时视为未选择，并清掉脏数据', () => {
    const badValues = [
      '{not json',
      JSON.stringify({ name: '缺少 id' }),
      JSON.stringify({ id: 0 }),
      'null',
      '"text"',
    ]
    for (const bad of badValues) {
      localStorage.setItem(DEVICE_KEY, bad)

      const store = reopenStore()

      expect(store.currentDevice).toBeNull()
      expect(localStorage.getItem(DEVICE_KEY)).toBeNull()
    }
  })

  it('localStorage 不可用时退化为内存态：记录设备不抛错，刷新后为未选择', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    const store = reopenStore()

    expect(() => store.setCurrentDevice(PCS)).not.toThrow()
    expect(store.currentDevice).toEqual(PCS)

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    expect(reopenStore().currentDevice).toBeNull()
  })
})
