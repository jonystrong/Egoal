import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  createMockTrendSource,
  createWsTrendSource,
  type TrendHistory,
  type TrendPoint,
  type TrendProtocol,
} from '../trend'

const lastOf = <T>(items: T[]) => items[items.length - 1]!

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
})

describe('createMockTrendSource', () => {
  it('load 给出完整历史，subscribe 后每秒推送一个采样点，退订后停止', async () => {
    vi.setSystemTime(new Date(2026, 10, 30, 13, 0, 5))
    const source = createMockTrendSource()

    const history = await source.load()
    expect(history.points).toHaveLength(3600)
    expect(history.buckets).toHaveLength(1440)

    const onPoint = vi.fn<(point: TrendPoint) => void>()
    const off = source.subscribe(onPoint)
    await vi.advanceTimersByTimeAsync(3000)
    expect(onPoint.mock.calls.map(([point]) => point.ts)).toEqual([
      Date.now() - 2000,
      Date.now() - 1000,
      Date.now(),
    ])
    expect(lastOf(history.points).ts).toBe(Date.now() - 3000)

    off()
    await vi.advanceTimersByTimeAsync(3000)
    expect(onPoint).toHaveBeenCalledTimes(3)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('实时推送补齐订阅前流逝的时间，与历史曲线衔接', async () => {
    const start = new Date(2026, 10, 30, 13, 0, 0).getTime()
    vi.setSystemTime(start)
    const source = createMockTrendSource()
    const history = await source.load()

    await vi.advanceTimersByTimeAsync(2500)
    const onPoint = vi.fn<(point: TrendPoint) => void>()
    source.subscribe(onPoint)
    await vi.advanceTimersByTimeAsync(1000)
    expect(onPoint).toHaveBeenCalledTimes(3)
    expect(onPoint.mock.calls[0]![0].ts).toBe(lastOf(history.points).ts + 1000)
  })
})

describe('createWsTrendSource', () => {
  /** 搭配一个记录推送监听器的 socket 替身，以及一份「约定好」的测试报文映射 */
  const setup = () => {
    let pushListener: ((message: unknown) => void) | null = null
    const off = vi.fn<() => void>()
    const socket = {
      // SocketClient.request 为泛型方法，替身用 any 收窄以匹配任意实例化
      request: vi.fn<(payload: any, options?: any) => Promise<any>>().mockResolvedValue({
        id: '1',
        points: [],
        buckets: [],
      }),
      on: vi.fn<(listener: (message: unknown) => void) => () => void>((listener) => {
        pushListener = listener
        return off
      }),
    }
    const protocol: TrendProtocol = {
      historyRequest: () => ({ type: 'trend.history' }),
      parseHistory: (message) => {
        const { points, buckets } = message as TrendHistory
        return { points, buckets }
      },
      parsePoint: (message) => {
        const { type, data } = message as { type?: string; data?: TrendPoint }
        return type === 'trend.point' ? (data ?? null) : null
      },
    }
    return {
      socket,
      off,
      source: createWsTrendSource(socket, protocol),
      push: (message: unknown) => pushListener?.(message),
    }
  }

  it('load 通过 request 发送历史查询，并用 protocol 解析响应', async () => {
    const { socket, source } = setup()
    await expect(source.load()).resolves.toEqual({ points: [], buckets: [] })
    expect(socket.request).toHaveBeenCalledWith({ type: 'trend.history' })
  })

  it('subscribe 分发解析出的采样点、忽略无关消息，全部退订后取消推送订阅', () => {
    const { source, socket, off, push } = setup()
    const a = vi.fn<(point: TrendPoint) => void>()
    const b = vi.fn<(point: TrendPoint) => void>()
    const offA = source.subscribe(a)
    const offB = source.subscribe(b)
    expect(socket.on).toHaveBeenCalledTimes(1)

    push({ type: 'trend.point', data: { ts: 1, p: 2, soc: 3 } })
    push({ type: 'heartbeat' })
    expect(a).toHaveBeenCalledExactlyOnceWith({ ts: 1, p: 2, soc: 3 })
    expect(b).toHaveBeenCalledExactlyOnceWith({ ts: 1, p: 2, soc: 3 })

    offA()
    push({ type: 'trend.point', data: { ts: 4, p: 5, soc: 6 } })
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(2)
    expect(off).not.toHaveBeenCalled()

    offB()
    expect(off).toHaveBeenCalledTimes(1)
  })
})
