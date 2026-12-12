import { ref } from 'vue'
import { defineStore } from 'pinia'

import type { DeviceItem } from '@/api/test'
import { setCabinetIp } from '@/utils/cabinet'

/** localStorage 键（与 app-theme / app-locale 同一命名）：当前设备跨页面刷新、浏览器重启保留 */
const DEVICE_KEY = 'app-device'

/** 读取缓存的设备：数据损坏、结构不符或存储不可用时一律视为未选择 */
function loadCachedDevice(): DeviceItem | null {
  try {
    const raw = localStorage.getItem(DEVICE_KEY)
    if (!raw) return null
    let device: DeviceItem | null = null
    try {
      device = JSON.parse(raw) as DeviceItem | null
    } catch {
      /* JSON 损坏：按未选择处理 */
    }
    // 只认带合法 id 的对象（与 ESS 路由参数校验一致）；损坏 / 旧结构的脏数据直接删掉，免得每次刷新都读一遍
    if (device && typeof device === 'object' && Number.isInteger(device.id) && device.id > 0) {
      return device
    }
    localStorage.removeItem(DEVICE_KEY)
  } catch {
    /* 存储不可用（隐私模式等）：按未选择处理 */
  }
  return null
}

/**
 * 设备状态：EMS → ESS 页面跳转时携带的「当前选中设备」。
 *
 * 持久化在 localStorage：store 创建时先恢复上次的设备，因此页面刷新（如设备设置页直接刷新）
 * 或浏览器重启后当前设备不会丢失，设备设置页 / 顶栏不再因内存态清空而提示重新选择设备。
 * 信息设置保存后也通过本 store 更新，ESS 页头部随之响应。
 */
export const useDeviceStore = defineStore('device', () => {
  /** 当前选中设备的完整参数（null 表示未选择且无缓存；创建时先从 localStorage 恢复） */
  const currentDevice = ref<DeviceItem | null>(loadCachedDevice())

  /** 恢复缓存的设备同步为柜体接口目标：刷新后柜体接口仍直连该从机（见 utils/cabinet.ts） */
  setCabinetIp(currentDevice.value?.ip)

  /** 记录当前选中设备（EMS 列表点击 / ESS 信息设置保存时调用）；传 null 表示清除并删掉缓存 */
  function setCurrentDevice(device: DeviceItem | null) {
    currentDevice.value = device
    // 同步柜体接口目标：切换柜体后下一个请求即指向新从机（见 utils/cabinet.ts）
    setCabinetIp(device?.ip)
    try {
      if (device) localStorage.setItem(DEVICE_KEY, JSON.stringify(device))
      else localStorage.removeItem(DEVICE_KEY)
    } catch {
      /* 存储不可用（隐私模式等）：仅本次会话的内存态生效 */
    }
  }

  return { currentDevice, setCurrentDevice }
})
