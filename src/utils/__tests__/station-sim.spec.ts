import { describe, expect, it } from 'vitest'

import { createStationSim } from '../station-sim'

const SECOND = 1000
const E_RATED = 261

/** 本地时间构造，避免时区影响运行窗口断言 */
const at = (hour: number, minute = 0) => new Date(2026, 10, 30, hour, minute, 0).getTime()

const lastOf = <T>(items: T[]) => items[items.length - 1]!

describe('createStationSim 历史仿真', () => {
  it('首次推进给出完整 24 小时历史：近 1 小时秒级点 + 近 24 小时分钟桶', () => {
    const { history, fresh } = createStationSim().advance(at(13, 30))

    expect(history.points).toHaveLength(3600)
    expect(history.buckets).toHaveLength(1440)
    expect(fresh).toEqual([]) // 未要求收集时不返回新增点
    expect(lastOf(history.buckets)?.ts).toBe(at(13, 30)) // 末尾桶为当前分钟
  })

  it('SOC 始终落在可用区间内，且等于功率对时间的积分', () => {
    const { history } = createStationSim(7).advance(at(13))
    for (const { soc } of history.points) expect(soc).toBeGreaterThanOrEqual(15)
    for (const { soc } of history.points) expect(soc).toBeLessThanOrEqual(90)

    // 12:00 ~ 13:00 处于放电窗口中段，SOC 远离上下限，适合校验电量守恒
    const from = at(12)
    const to = at(13)
    const segment = history.buckets.filter((b) => b.ts >= from && b.ts < to)
    const dischargedKwh = segment.reduce((sum, b) => sum + b.pAvg / 60, 0)
    const first = segment[0]!
    const last = lastOf(segment)
    expect(last.soc - first.soc).toBeCloseTo(-(dischargedKwh / E_RATED) * 100, 0)
    expect(last.soc).toBeLessThan(first.soc)
  })

  it('按谷充峰放运行：谷段充电、高峰放电、其余时段待机', () => {
    const lastP = (hour: number) => lastOf(createStationSim(3).advance(at(hour)).history.points)?.p

    expect(lastP(1)).toBeLessThan(0)
    expect(lastP(13)).toBeGreaterThan(0)
    expect(lastP(20)).toBe(0)
  })

  it('同一份数据可复现：相同种子得到相同曲线', () => {
    const a = createStationSim(42).advance(at(13)).history
    const b = createStationSim(42).advance(at(13)).history
    expect(b.points).toEqual(a.points)
    expect(b.buckets).toEqual(a.buckets)
  })
})

describe('createStationSim 实时推进', () => {
  it('补齐两次调用之间的每一秒，曲线首尾衔接', () => {
    const sim = createStationSim()
    const first = sim.advance(at(13))
    const second = sim.advance(at(13) + 5 * SECOND, true)

    expect(second.fresh).toHaveLength(5)
    expect(second.fresh.map((p) => p.ts)).toEqual(
      Array.from({ length: 5 }, (_, i) => at(13) + (i + 1) * SECOND),
    )
    // 上一次的末点被 5 个新点顶到倒数第 6 位
    const points = second.history.points
    expect(points[points.length - 6]).toEqual(lastOf(first.history.points))
    expect(lastOf(points)).toEqual(lastOf(second.fresh))
    expect(second.history.points).toHaveLength(3600)
  })

  it('同一秒内重复推进不产生新点；时钟回拨不倒退', () => {
    const sim = createStationSim()
    sim.advance(at(13))
    expect(sim.advance(at(13), true).fresh).toEqual([])
    expect(sim.advance(at(12), true).fresh).toEqual([])
    expect(sim.advance(at(13) + SECOND, true).fresh).toHaveLength(1)
  })
})
