import type { TrendBucket, TrendHistory, TrendMode, TrendPoint } from '@/api/trend'

/** 各视图的时间跨度（ms）：与三类缓冲容量一一对应 */
export const TREND_SPAN: Record<TrendMode, number> = {
  s10: 10 * 60 * 1000,
  s60: 60 * 60 * 1000,
  d24: 24 * 60 * 60 * 1000,
}

const MINUTE = 60 * 1000

/** 某一粒度下的视图窗口数据：秒级视图给出 points，分钟聚合视图给出 buckets（另一项为空） */
export interface TrendWindow {
  mode: TrendMode
  /** 窗口跨度（ms） */
  span: number
  /** 窗口起点（ms） */
  from: number
  /** 窗口终点：最新采样时刻（尚无数据时为 0） */
  to: number
  /** 是否为分钟聚合视图 */
  aggregated: boolean
  points: TrendPoint[]
  buckets: TrendBucket[]
}

/** 定长环形缓冲：写满后覆盖最旧数据，读出时按写入顺序展开 */
class Ring<T> {
  private items: T[] = []
  private head = 0
  private readonly capacity: number

  constructor(capacity: number) {
    this.capacity = capacity
  }

  /** 最新写入的一项（尚无数据时为 undefined） */
  get last(): T | undefined {
    const { length } = this.items
    if (!length) return undefined
    // 未写满时数组本身就是写入顺序；写满后 head 指向最旧的一项
    return length < this.capacity
      ? this.items[length - 1]
      : this.items[(this.head - 1 + this.capacity) % this.capacity]
  }

  push(item: T) {
    if (this.items.length < this.capacity) {
      this.items.push(item)
    } else {
      this.items[this.head] = item
      this.head = (this.head + 1) % this.capacity
    }
  }

  toArray(): T[] {
    return this.head
      ? [...this.items.slice(this.head), ...this.items.slice(0, this.head)]
      : [...this.items]
  }

  clear() {
    this.items = []
    this.head = 0
  }
}

/**
 * 趋势数据缓存：秒级原始点（近 1 小时）+ 分钟聚合桶（近 24 小时）
 *
 * 模拟数据源的仿真与图表侧的本地缓存共用本结构；写入的数据须按时间递增。
 */
export class TrendBuffer {
  private readonly points = new Ring<TrendPoint>(TREND_SPAN.s60 / 1000)
  private readonly buckets = new Ring<TrendBucket>(TREND_SPAN.d24 / MINUTE)
  /** 当前分钟桶的累加器，用于增量计算均值 */
  private bucketSum = 0
  private bucketCount = 0

  /** 最近一个采样点（尚无数据时为 null） */
  get latest(): TrendPoint | null {
    return this.points.last ?? null
  }

  /** 历史快照：近 1 小时秒级点 + 近 24 小时分钟桶，均按时间升序 */
  history(): TrendHistory {
    return { points: this.points.toArray(), buckets: this.buckets.toArray() }
  }

  /** 用历史数据整体替换当前缓存 */
  reset(history: TrendHistory) {
    this.points.clear()
    this.buckets.clear()
    for (const point of history.points) this.points.push(point)
    for (const bucket of history.buckets) this.buckets.push(bucket)
    // 末尾分钟桶的样本数未知，后续采样若落入同一分钟，按「均值即 1 个样本」合并
    const last = history.buckets[history.buckets.length - 1]
    this.bucketSum = last?.pAvg ?? 0
    this.bucketCount = last ? 1 : 0
  }

  /** 追加一个采样点，并归入对应的分钟桶 */
  push(point: TrendPoint) {
    this.points.push(point)

    const ts = Math.floor(point.ts / MINUTE) * MINUTE
    const current = this.buckets.last
    if (current && current.ts === ts) {
      current.pMin = Math.min(current.pMin, point.p)
      current.pMax = Math.max(current.pMax, point.p)
      this.bucketSum += point.p
      this.bucketCount += 1
      current.pAvg = this.bucketSum / this.bucketCount
      current.soc = point.soc
    } else {
      this.buckets.push({ ts, pMin: point.p, pMax: point.p, pAvg: point.p, soc: point.soc })
      this.bucketSum = point.p
      this.bucketCount = 1
    }
  }

  /** 取指定粒度视图窗口内的数据；窗口终点为最新采样时刻 */
  window(mode: TrendMode): TrendWindow {
    const span = TREND_SPAN[mode]
    const to = this.latest?.ts ?? 0
    const from = to - span
    const startOf = <T extends { ts: number }>(items: T[]) => {
      const start = items.findIndex((item) => item.ts >= from)
      return start < 0 ? [] : items.slice(start)
    }

    if (mode === 'd24') {
      return {
        mode,
        span,
        from,
        to,
        aggregated: true,
        points: [],
        buckets: startOf(this.buckets.toArray()),
      }
    }
    return {
      mode,
      span,
      from,
      to,
      aggregated: false,
      points: startOf(this.points.toArray()),
      buckets: [],
    }
  }
}
