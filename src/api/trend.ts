import type { SocketClient, SocketMessage } from '@/utils/websocket'
import { createStationSim } from '@/utils/station-sim'

/**
 * 功率与 SOC 趋势 · 数据源契约
 *
 * 图表只依赖 TrendSource，不关心数据来自模拟还是 WebSocket：
 * - 当前：createMockTrendSource()，本地仿真，约 1s 推送一个采样点。
 * - 接口就绪后：用 createWsTrendSource(socket, protocol) 替换，其中 protocol 描述实际报文
 *   （历史查询报文 + 推送报文解析），连接 / 心跳 / 断线重连仍由 @/utils/websocket 负责。
 */

/** 趋势视图粒度：近 10 分钟秒级 / 近 1 小时秒级 / 近 24 小时分钟聚合 */
export type TrendMode = 's10' | 's60' | 'd24'

/** 采样点：p 为有功功率 kW（+放电 / −充电），soc 为荷电状态 % */
export interface TrendPoint {
  /** 采样时刻（ms 时间戳） */
  ts: number
  p: number
  soc: number
}

/** 分钟聚合桶：功率包络与均值 + 该分钟末的 SOC */
export interface TrendBucket {
  /** 分钟起点（ms 时间戳） */
  ts: number
  pMin: number
  pMax: number
  pAvg: number
  soc: number
}

/** 历史数据：近 1 小时秒级点 + 近 24 小时分钟桶，均按时间升序 */
export interface TrendHistory {
  points: TrendPoint[]
  buckets: TrendBucket[]
}

/** 趋势数据源：图表唯一依赖的数据接口 */
export interface TrendSource {
  /** 拉取历史曲线，用于初始化本地缓存 */
  load(): Promise<TrendHistory>
  /** 订阅实时采样点，返回取消订阅函数 */
  subscribe(onPoint: (point: TrendPoint) => void): () => void
}

/** WebSocket 报文映射：由后端接口约定决定，接口提供后按实际报文实现 */
export interface TrendProtocol {
  /** 历史查询请求报文（请求 id 由 SocketClient 自动注入） */
  historyRequest(): SocketMessage
  /** 把历史查询响应消息转换为本地缓存初值 */
  parseHistory(message: unknown): TrendHistory
  /** 把服务端推送消息转换为采样点；非趋势消息返回 null */
  parsePoint(message: unknown): TrendPoint | null
}

/** 模拟数据源：本地仿真储能站运行（谷充峰放），进入页面即有完整历史曲线 */
export function createMockTrendSource(): TrendSource {
  const sim = createStationSim()
  const listeners = new Set<(point: TrendPoint) => void>()
  let timer: ReturnType<typeof setInterval> | undefined

  return {
    // 每次加载都把仿真推进到当前时刻，页面从缓存恢复时曲线自动补齐
    load: async () => sim.advance(Date.now()).history,
    subscribe(onPoint) {
      listeners.add(onPoint)
      timer ??= setInterval(() => {
        for (const point of sim.advance(Date.now(), true).fresh) {
          for (const fn of listeners) fn(point)
        }
      }, 1000)
      return () => {
        listeners.delete(onPoint)
        if (!listeners.size) {
          clearInterval(timer)
          timer = undefined
        }
      }
    },
  }
}

/** WebSocket 数据源：报文结构由 protocol 描述，本函数只负责订阅与分发 */
export function createWsTrendSource(
  socket: Pick<SocketClient, 'request' | 'on'>,
  protocol: TrendProtocol,
): TrendSource {
  const listeners = new Set<(point: TrendPoint) => void>()
  let offPush: (() => void) | null = null

  return {
    load: async () => protocol.parseHistory(await socket.request(protocol.historyRequest())),
    subscribe(onPoint) {
      listeners.add(onPoint)
      // 首个订阅者到来时才挂接推送，页面未激活时不空转
      offPush ??= socket.on((message) => {
        const point = protocol.parsePoint(message)
        if (point) for (const fn of listeners) fn(point)
      })
      return () => {
        listeners.delete(onPoint)
        if (!listeners.size) {
          offPush?.()
          offPush = null
        }
      }
    },
  }
}
