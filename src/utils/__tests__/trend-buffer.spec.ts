import { describe, expect, it } from 'vitest'

import { TREND_SPAN, TrendBuffer } from '../trend-buffer'

const point = (ts: number, p: number, soc = 50) => ({ ts, p, soc })

describe('TrendBuffer 秒级点缓冲', () => {
  it('按写入顺序读出，写满后覆盖最旧的数据', () => {
    const buffer = new TrendBuffer()
    for (let i = 0; i < 3605; i += 1) buffer.push(point(i * 1000, i))

    const { points } = buffer.history()
    expect(points).toHaveLength(3600)
    expect(points[0]).toMatchObject({ ts: 5000, p: 5 })
    expect(points[3599]).toMatchObject({ ts: 3604000, p: 3604 })
    expect(buffer.latest?.p).toBe(3604)
  })

  it('同一分钟的采样点归入同一个分钟桶，记录包络与均值', () => {
    const buffer = new TrendBuffer()
    const base = 1700000010000 // 不是整分边界，验证按分钟起点归桶
    ;[10, -4, 30, 12].forEach((p, i) => buffer.push(point(base + i * 1000, p, 60 + p)))

    expect(buffer.history().buckets).toEqual([
      { ts: Math.floor(base / 60000) * 60000, pMin: -4, pMax: 30, pAvg: 12, soc: 72 },
    ])
  })

  it('尚无数据时 latest 为 null，窗口终点为 0', () => {
    const buffer = new TrendBuffer()
    expect(buffer.latest).toBeNull()
    expect(buffer.window('s10')).toMatchObject({ from: -TREND_SPAN.s10, to: 0, points: [] })
  })
})

describe('TrendBuffer 视图窗口', () => {
  it('s10 / s60 取窗口内的秒级点，d24 取窗口内的分钟桶', () => {
    const buffer = new TrendBuffer()
    const now = 1700000160000 // 整分边界
    // 前 23 小时每 30 秒一个点，近 1 小时每秒一个点
    for (let ts = now - TREND_SPAN.d24; ts < now - TREND_SPAN.s60; ts += 30000) {
      buffer.push(point(ts, ts % 40))
    }
    for (let i = 0; i < 3600; i += 1) buffer.push(point(now - TREND_SPAN.s60 + i * 1000, i % 7))
    const latest = now - 1000

    const s10 = buffer.window('s10')
    expect(s10.aggregated).toBe(false)
    // 窗口两端均含，共 601 个点
    expect(s10.points).toHaveLength(601)
    expect(s10.points[0]?.ts).toBe(latest - TREND_SPAN.s10)
    expect(s10.to).toBe(latest)

    const s60 = buffer.window('s60')
    expect(s60.points).toHaveLength(3600)

    const d24 = buffer.window('d24')
    expect(d24.aggregated).toBe(true)
    expect(d24.buckets).toHaveLength(1440)
    expect(d24.points).toEqual([])
  })

  it('reset 用历史数据整体替换缓存，之后的采样并入末尾分钟桶', () => {
    const buffer = new TrendBuffer()
    buffer.push(point(1000, 99))
    const ts = 1700000040000 // 整分边界
    buffer.reset({
      points: [point(ts, 10), point(ts + 1000, 30)],
      buckets: [{ ts, pMin: 10, pMax: 30, pAvg: 20, soc: 55 }],
    })

    expect(buffer.history().points).toHaveLength(2)
    buffer.push(point(ts + 2000, 40, 56))
    // 末尾桶的样本数未知：均值按「已有均值 + 新样本」合并
    expect(buffer.history().buckets).toEqual([{ ts, pMin: 10, pMax: 40, pAvg: 30, soc: 56 }])
    expect(buffer.latest).toEqual(point(ts + 2000, 40, 56))
  })
})
