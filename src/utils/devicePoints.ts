/**
 * 点位实时值的共用判断 / 换算：故障行判定 + 转换值取值。
 * 供设备设置页的设备卡点表（高亮故障行 / 展示转换值）与
 * 页面顶部数据总览（故障点计数）共用。
 */
import type { DevicePoint } from '@/api/deviceSetting'

/** 故障行：登记了故障码且当前触发（实时值 > 0） */
export function isFaultRow(p: DevicePoint) {
  return p.fault_code !== 0 && p.o_val > 0
}

/** 转换值：按点位格式类型取对应字段 —— INT → c_val，FLOAT → cf_val，BIT → b_val；类型未知时无转换值 */
export function convVal(p: DevicePoint): number | null {
  switch (p.formart_data_type.toUpperCase()) {
    case 'INT':
      return p.c_val
    case 'FLOAT':
      return p.cf_val
    case 'BIT':
      return p.b_val
    default:
      return null
  }
}
