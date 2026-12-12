import type { RouteLocationRaw } from 'vue-router'
import type { DeviceItem } from '@/api/test'

/** gotoEss 只用到路由的 push 能力（传入组件内 useRouter() 得到的实例即可） */
export interface EssRouter {
  push: (to: RouteLocationRaw) => unknown
}

/**
 * 从 EMS 进入柜体 ESS 详情页（单线图 / 柜体清单弹窗点击能量柜时调用）。
 *
 * 一律 SPA 路由跳转（不再整页重载）：页面始终由主机提供，柜体接口与 WebSocket 的目标
 * 地址在请求层按当前绑定设备替换为从机 IP（开发 / 生产统一处理，见 utils/cabinet.ts），
 * 切换柜体零刷新、状态全保留。柜体 IP 缺失时柜体接口无法直连该从机（回落默认源），
 * 告警提示，跳转照常。
 *
 * 路由实例由调用方传入，不在模块内 import @/router 单例：
 * 开发环境下别名与相对路径可能被解析成两个模块 URL（两份 router 实例），
 * 用错实例会出现「地址栏变了、RouterView 不切换」。
 */
export function gotoEss(router: EssRouter, device: DeviceItem): void {
  if (!device.ip) {
    console.warn(
      `[navigation] 设备「${device.name}」(id=${device.id}) 缺少 IP，柜体接口将无法直连该从机`,
    )
  }
  router.push({ name: 'ess', params: { id: String(device.id) } })
}
