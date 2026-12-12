import type { TrendHistory, TrendPoint } from '@/api/trend'
import { TREND_SPAN, TrendBuffer } from './trend-buffer'

/**
 * 储能站功率 / SOC 仿真（趋势图模拟数据）
 *
 * 口径与设计稿（CSEMS 125kW / 261kWh 站级大屏）保持一致：
 * - 谷充峰放：谷段 23:00–04:00 充至 90%，高峰 11:00–15:00 放至 15%，其余时段待机
 * - 功率按「剩余时间 × 目标电量差」平滑分配，SOC 由功率积分得到，落在 15% ~ 90%
 * - 功率符号：+ 放电 / − 充电（kW）
 * - 历史与实时共用同一个 step()：advance() 每次补齐中间每一秒，曲线首尾衔接
 */

const SECOND = 1000

/** PCS 额定功率 kW */
const P_RATED = 125
/** 最大充电功率 kW */
const P_CHARGE_MAX = P_RATED * 0.55
/** 装机容量 kWh */
const E_RATED = 261
/** 可用 SOC 区间 % */
const SOC_MIN = 15
const SOC_MAX = 90
/** PCS 变换效率 */
const EFF_PCS = 0.976
/** 功率跟随调度目标的一阶系数（每秒） */
const FOLLOW = 0.3
/** 低于该功率视为待机 kW */
const P_IDLE = 0.8
/** 参与充放电的最小功率 kW */
const P_FLOOR = 6

/** 运行窗口：起止为本地整点，target 为窗口结束时的目标 SOC（%） */
interface UsageWindow {
  from: number
  to: number
  target: number
}

const CHARGE_WINDOW: UsageWindow = { from: 23, to: 4, target: SOC_MAX }
const DISCHARGE_WINDOW: UsageWindow = { from: 11, to: 15, target: SOC_MIN }

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))

/** mulberry32：带种子的伪随机数，保证同一份种子的仿真结果可复现 */
function createRandom(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 当前时刻是否落在运行窗口内（窗口可跨零点） */
function inWindow(window: UsageWindow, hour: number) {
  return window.from < window.to
    ? hour >= window.from && hour < window.to
    : hour >= window.from || hour < window.to
}

/** 距窗口结束还剩多少小时 */
function remainHours(window: UsageWindow, hour: number) {
  const span = (window.to - window.from + 24) % 24 || 24
  const used = (hour - window.from + 24) % 24
  return Math.max(0.05, span - used)
}

/** 调度目标功率 kW：+ 放电 / − 充电 / 0 待机 */
function targetPower(hour: number, soc: number) {
  if (inWindow(CHARGE_WINDOW, hour)) {
    if (soc >= CHARGE_WINDOW.target - 0.05) return 0
    const need = ((CHARGE_WINDOW.target - soc) / 100) * E_RATED
    return -clamp(need / remainHours(CHARGE_WINDOW, hour) / EFF_PCS, P_FLOOR, P_CHARGE_MAX)
  }
  if (inWindow(DISCHARGE_WINDOW, hour)) {
    if (soc <= DISCHARGE_WINDOW.target + 0.05) return 0
    const need = ((soc - DISCHARGE_WINDOW.target) / 100) * E_RATED
    return clamp((need / remainHours(DISCHARGE_WINDOW, hour)) * EFF_PCS, P_FLOOR, P_RATED)
  }
  return 0
}

export interface StationSim {
  /**
   * 把仿真推进到 now（秒对齐），补齐中间每一秒。
   * collectFresh 为 true 时额外返回本次新增的采样点，供实时推送使用。
   */
  advance(now: number, collectFresh?: boolean): { history: TrendHistory; fresh: TrendPoint[] }
}

export function createStationSim(seed = 1): StationSim {
  const buffer = new TrendBuffer()
  const random = createRandom(seed)
  /** 已仿真到的时刻，0 表示尚未开始 */
  let lastTs = 0
  /** 本地时刻（小时，含小数） */
  let hour = 0
  let p = 0
  let soc = 40
  let tick = 0

  /** 推进 1 秒 */
  function step(ts: number): TrendPoint {
    const target = targetPower(hour, soc)
    let next = p + (target - p) * FOLLOW
    // 待机时不叠加纹波，功率干净地归零；充放电中叠加秒级纹波（PCS 载波级波动 + 随机扰动）
    if (target !== 0 || Math.abs(next) >= P_IDLE) {
      next += Math.sin(tick / 3.7) * 0.9 + (random() - 0.5) * 1.1
    }
    if (Math.abs(next) < P_IDLE) next = 0
    // 触及 SOC 上下限后不再朝该方向充放
    if ((soc <= SOC_MIN && next > 0) || (soc >= SOC_MAX && next < 0)) next = 0

    soc = clamp(soc - (next / 3600 / E_RATED) * 100, SOC_MIN, SOC_MAX)
    p = next
    tick += 1
    hour += 1 / 3600
    if (hour >= 24) hour -= 24
    return { ts, p, soc }
  }

  return {
    advance(now, collectFresh = false) {
      const end = Math.floor(now / SECOND) * SECOND
      // 首次推进从 24 小时前开始，保证三个视图都有完整历史
      let cursor = lastTs || end - TREND_SPAN.d24
      if (cursor === end - TREND_SPAN.d24) {
        const start = new Date(cursor)
        hour = start.getHours() + start.getMinutes() / 60 + start.getSeconds() / 3600
      }
      const fresh: TrendPoint[] = []
      while (cursor < end) {
        cursor += SECOND
        const point = step(cursor)
        buffer.push(point)
        if (collectFresh) fresh.push(point)
      }
      lastTs = Math.max(lastTs, end)
      return { history: buffer.history(), fresh }
    },
  }
}
