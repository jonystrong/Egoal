/**
 * 设备运行状态的共用映射：文案 + 语义化 class
 *
 * online 在线 / alarm 告警 / offline 离线；
 * 未登记的状态原样展示，空值兜底为「未知」。
 * 供 EMS 设备列表与 ESS 设备详情页共用；文案走 i18n（status.*）。
 */
import i18n from '@/locales'

/** 已登记的状态（对应语言包 status.* 与语义化 class is-*） */
const REGISTERED = ['online', 'alarm', 'offline'] as const

/** 状态 → 多语言文案（未登记状态原样返回，空值兜底为「未知」） */
export function statusLabel(status: string): string {
  if ((REGISTERED as readonly string[]).includes(status)) {
    return i18n.global.t(`status.${status}`)
  }
  return status || i18n.global.t('status.unknown')
}

/** 状态 → 语义化 class（is-online / is-alarm / is-offline / is-unknown） */
export function statusClass(status: string): string {
  return (REGISTERED as readonly string[]).includes(status) ? `is-${status}` : 'is-unknown'
}
