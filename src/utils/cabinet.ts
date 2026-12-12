/**
 * 柜体（从机）接口目标地址（统一出口）
 *
 * 部署架构：主机只部署一套前端包，从机不部署；各从机 IP 存于 EMS 能量柜列表的 ip 字段
 * （仅主机地址，端口由统一配置注入）。开发与生产统一处理，不做环境区分：绑定柜体后，
 * 柜体类接口（api/deviceControl、api/deviceSetting 与 /ws/coreData 实时推送）直连该从机
 * （后端已放行跨域）；未绑定柜体时回落默认源（本地开发走 vite 代理）。
 *
 * 端口统一配置入口：.env 的 VITE_HTTP_PORT / VITE_WS_PORT（主机与从机一致，HTTP 8082 /
 * WS 8083，两者不同；vite.config.ts 的开发代理同样从这里取）。ip 字段若残留协议 / 端口 /
 * 路径会被 hostOf 剥掉，避免拼出旧端口。
 *
 * 当前柜体 IP 由 device store 同步（创建时恢复缓存与 setCurrentDevice 各调一次）；
 * 本模块刻意不 import store，避免 request ↔ store 循环依赖。
 */

/** 后端统一端口（与 vite.config.ts 代理目标同源，见 .env 的 VITE_HTTP_PORT / VITE_WS_PORT） */
const HTTP_PORT = (import.meta.env.VITE_HTTP_PORT as string | undefined) || '8082'
const WS_PORT = (import.meta.env.VITE_WS_PORT as string | undefined) || '8083'

/** 从设备 ip 字段提取主机地址：兼容带协议 / 端口 / 路径的写法（端口统一由配置注入） */
function hostOf(ip: string): string {
  return ip.replace(/^[a-z][a-z\d+.-]*:\/\//i, '').split(/[/:]/)[0]!
}

/** 当前柜体（从机）主机地址；null = 未绑定，回落默认源 */
let cabinetIp: string | null = null

/** 同步当前柜体 IP（device store 绑定 / 清除设备时调用） */
export function setCabinetIp(ip: string | null | undefined): void {
  cabinetIp = ip || null
}

/**
 * 柜体 HTTP 接口源（作为 baseURL 前缀拼接，见 utils/request.ts 的 resolveBaseURL）：
 * - 已绑定柜体 → `${当前协议}//${主机}:${HTTP_PORT}`，路径不变仅换源换端口
 * - 未绑定柜体 → ''（沿用默认 baseURL：本地开发走 vite 代理）
 */
export function cabinetHttpOrigin(): string {
  if (!cabinetIp) return ''
  return `${window.location.protocol}//${hostOf(cabinetIp)}:${HTTP_PORT}`
}

/**
 * 柜体 WebSocket 地址（端口与 HTTP 不同，取 WS_PORT）：
 * - 已绑定柜体 → `ws(s)://${主机}:${WS_PORT}/${path}`（wss 跟随当前页面协议）
 * - 未绑定柜体 → `/${path}`（显式绝对路径走 vite 代理，不依赖页面所在路径）
 *
 * 配合 SocketClient 的函数式 url 使用（每次（重）连重新求值，切换柜体后重连即指向新地址）。
 */
export function cabinetWsUrl(path: string): string {
  const p = path.replace(/^\//, '')
  if (!cabinetIp) return `/${p}`
  const scheme = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${scheme}//${hostOf(cabinetIp)}:${WS_PORT}/${p}`
}
