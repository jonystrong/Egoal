import { computed } from 'vue'
import { themeMode } from '@/utils/theme'

/**
 * 大屏画布配色（ECharts canvas 无法消费 CSS 变量，单独维护两套值）
 *
 * 与 smart.scss 的全局令牌保持同一套信号色：
 * - 暗色（大屏默认）：亮青 / 亮蓝 / 琥珀，深底浅字；
 * - 亮色：信号色加深保证白底对比度，文字与网格转深灰蓝。
 *
 * 图表 option 只消费 chartPalette，随 themeMode 自动重算并重渲染；
 * 调整大屏配色时与 smart.scss 同步改这里即可全局生效。
 */

/** 暗色（大屏默认）画布配色 */
const DARK = {
  /** 弹层：底 / 边框 / 文字 */
  tooltipBg: 'rgba(12, 26, 44, 0.92)',
  tooltipBorder: 'rgba(53, 224, 208, 0.35)',
  tooltipText: '#dcebf6',
  /** 轴标签 / 网格线 / 轴线 / 槽底（与 smart.scss --dim 同值，暗色提亮后同步） */
  label: '#93b0cd',
  grid: 'rgba(120, 160, 190, 0.13)',
  axisLine: 'rgba(120, 160, 190, 0.2)',
  track: 'rgba(120, 160, 190, 0.14)',
  /** 仪表盘刻度 / 分割线 / 标题与数值文字 / 锚点底 */
  gaugeTick: 'rgba(53, 224, 208, 0.45)',
  gaugeSplit: 'rgba(120, 160, 190, 0.28)',
  muted: '#8ca8bf',
  strong: '#ffffff',
  anchorBg: '#0c1a2c',
  /** 信号色（与 smart.scss 令牌同值） */
  cyan: '#35e0d0',
  cyanDeep: '#127a78',
  blue: '#4d92ff',
  amber: '#ffb648',
  green: '#46d69a',
  slate: '#5d7d99',
  red: '#ff6b7a',
}

/** 亮色画布配色：信号色加深保对比度，文字 / 网格转深灰蓝 */
const LIGHT: typeof DARK = {
  tooltipBg: 'rgba(255, 255, 255, 0.96)',
  tooltipBorder: 'rgba(11, 143, 136, 0.4)',
  tooltipText: '#16283a',
  label: '#6e869c',
  grid: 'rgba(23, 68, 110, 0.12)',
  axisLine: 'rgba(23, 68, 110, 0.24)',
  track: 'rgba(23, 68, 110, 0.12)',
  gaugeTick: 'rgba(11, 143, 136, 0.5)',
  gaugeSplit: 'rgba(23, 68, 110, 0.3)',
  muted: '#48627c',
  strong: '#16283a',
  anchorBg: '#ffffff',
  cyan: '#0b8f88',
  cyanDeep: '#0a6f6a',
  blue: '#2563eb',
  amber: '#b45309',
  green: '#15803d',
  slate: '#64748b',
  red: '#dc2626',
}

export type ChartPalette = typeof DARK

/** 十六进制色 → 指定透明度的 rgba（画布渐变色标无法用 color-mix，需此助手） */
export function withAlpha(hex: string, alpha: number): string {
  const n = Number.parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

/** 当前主题的画布配色：随 themeMode 切换，驱动各图表 option 重算 */
export const chartPalette = computed<ChartPalette>(() =>
  themeMode.value === 'dark' ? DARK : LIGHT,
)
