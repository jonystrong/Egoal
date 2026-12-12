<script setup lang="ts">
/**
 * 功率与 SOC 趋势（EMS 中栏）
 *
 * 样式取自 CSEMS 站级大屏设计稿的「功率与 SOC 趋势」：
 * 左轴有功功率（+放电 / −充电，kW），右轴 SOC（%），三种粒度可切换：
 * 近 10 分钟 / 近 1 小时为秒级曲线，近 24 小时为分钟聚合（均值线 + min~max 包络）。
 *
 * 数据只依赖 TrendBuffer（由页面注入）：页面通过 TrendSource 写入历史与实时采样点，
 * 当前为模拟数据源，WebSocket 接口就绪后由页面替换数据源即可，本组件无需改动。
 */
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { TrendMode, TrendPoint } from '@/api/trend'
import EChart from '@/components/EChart.vue'
import { themeMode } from '@/utils/theme'
import type { TrendWindow } from '@/utils/trend-buffer'

/** 趋势数据的读取口（TrendBuffer 满足该接口）：组件只依赖它取窗口数据 */
interface TrendReader {
  window(mode: TrendMode): TrendWindow
}

const props = defineProps<{
  /** 趋势数据缓存（由页面创建并写入） */
  buffer: TrendReader
  /** 最新采样点：实时读数来源，每次更新触发图表刷新 */
  latest: TrendPoint | null
}>()

const { t } = useI18n()

/* ---------- 配色与字体（与设计稿一致；充电功率取更纯的绿，与 SOC 的青色拉开区分度） ---------- */
const COLOR = {
  discharge: '#ffb648',
  charge: '#3ddc84',
  soc: '#00e5ff',
  label: '#7f9dc4',
  socLabel: '#5fb4cc',
  grid: 'rgba(64, 180, 255, 0.08)',
  split: 'rgba(64, 180, 255, 0.1)',
  zero: 'rgba(120, 180, 230, 0.35)',
}
/** 亮色主题下的画布配色：线色加深保证对比度，文字 / 网格转深灰蓝 */
const COLOR_LIGHT = {
  discharge: '#b45309',
  charge: '#0f9b6c',
  soc: '#0288b8',
  label: '#48627c',
  socLabel: '#0b7f8f',
  grid: 'rgba(30, 90, 140, 0.1)',
  split: 'rgba(30, 90, 140, 0.12)',
  zero: 'rgba(60, 100, 140, 0.4)',
}
/** 当前主题的画布配色（ECharts 无法消费 CSS 变量，随 themeMode 重渲染） */
const color = computed(() => (themeMode.value === 'dark' ? COLOR : COLOR_LIGHT))
const FONT = '"Bahnschrift", "DIN Alternate", Consolas, monospace'
/** 功率绝对值低于该值不画线（待机） kW */
const DRAW_THRESHOLD = 0.05

const MODES: { key: TrendMode; label: string }[] = [
  { key: 's10', label: 'trend.modeS10' },
  { key: 's60', label: 'trend.modeS60' },
  { key: 'd24', label: 'trend.modeD24' },
]
const mode = ref<TrendMode>('s10')

const fmt1 = (n: number) =>
  Number(n).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const pad = (n: number) => String(n).padStart(2, '0')
function formatTime(ts: number, withSeconds: boolean) {
  const d = new Date(ts)
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  return withSeconds ? `${hm}:${pad(d.getSeconds())}` : hm
}

/* ---------- 取数：粒度或数据变化时重新截取窗口 ---------- */
const win = shallowRef<TrendWindow>(props.buffer.window(mode.value))
watch(
  [mode, () => props.latest],
  () => {
    win.value = props.buffer.window(mode.value)
  },
  { immediate: true },
)

/** 图例实时读数：放电 / 充电恒为非负值 */
const readouts = computed(() => {
  const p = props.latest?.p ?? 0
  const soc = props.latest?.soc ?? 0
  const hasData = !!props.latest
  return [
    {
      id: 'discharge',
      label: t('trend.discharge'),
      unit: 'kW',
      value: hasData ? fmt1(Math.max(0, p)) : '--',
    },
    {
      id: 'charge',
      label: t('trend.charge'),
      unit: 'kW',
      value: hasData ? fmt1(Math.max(0, -p)) : '--',
    },
    { id: 'soc', label: t('trend.soc'), unit: '%', value: hasData ? fmt1(soc) : '--' },
  ]
})
const aggregated = computed(() => mode.value === 'd24')
const sampleText = computed(() => t(aggregated.value ? 'trend.sampleAgg' : 'trend.sample1s'))
const hintText = computed(() => t(`trend.hint${mode.value.toUpperCase()}`))

/* ---------- 图表 ---------- */
/** 把窗口数据拆成三条序列；放电 / 充电不生效的时段置空，曲线在待机处断开 */
function toSeries(view: TrendWindow) {
  const discharge: [number, number | null][] = []
  const charge: [number, number | null][] = []
  const soc: [number, number][] = []
  /** 分钟包络：[时刻, 下沿, 上沿, 均值] */
  const envelope: [number, number, number, number][] = []
  let peak = 0

  const put = (ts: number, p: number, socValue: number) => {
    peak = Math.max(peak, Math.abs(p))
    discharge.push([ts, p > DRAW_THRESHOLD ? p : null])
    charge.push([ts, p < -DRAW_THRESHOLD ? p : null])
    soc.push([ts, socValue])
  }
  if (view.aggregated) {
    for (const b of view.buckets) {
      put(b.ts, b.pAvg, b.soc)
      envelope.push([b.ts, b.pMin, b.pMax, b.pAvg])
    }
  } else {
    for (const p of view.points) put(p.ts, p.p, p.soc)
  }
  return { discharge, charge, soc, envelope, peak }
}

/** 功率轴刻度步长档位 kW */
const POWER_STEPS = [5, 10, 20, 25, 50, 100, 200, 500, 1000]

/** 功率轴量程：按可见数据极值自适应，取「留 15% 余量后不超过 5 格」的最小刻度档位 */
function powerAxis(peak: number) {
  const reach = peak * 1.15
  const step = POWER_STEPS.find((s) => reach <= s * 5) ?? POWER_STEPS[POWER_STEPS.length - 1]!
  const max = Math.max(step * 2, Math.ceil(reach / step) * step)
  return { min: -max, max, interval: step }
}

/** #rrggbb → rgba */
function alpha(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`
}

/** 面积渐变：靠近曲线一侧浓，往零线方向淡出（充电在零线下方，方向相反） */
function areaFade(color: string, downward: boolean) {
  const solid = alpha(color, 0.16)
  return {
    color: {
      type: 'linear',
      x: 0,
      y: 0,
      x2: 0,
      y2: 1,
      colorStops: downward
        ? [
            { offset: 0, color: solid },
            { offset: 1, color: alpha(color, 0) },
          ]
        : [
            { offset: 0, color: alpha(color, 0) },
            { offset: 1, color: solid },
          ],
    },
  }
}

/** 折线末端的光点：白色实心 + 序列色描边 */
function endPoint(ts: number, value: number | null | undefined, color: string) {
  return value == null
    ? []
    : [{ coord: [ts, value], itemStyle: { color: '#fff', borderColor: color, borderWidth: 2 } }]
}

/** ECharts custom 系列 renderItem 用到的最小 api 子集 */
interface RenderApi {
  value(dim: number): number
  coord(point: number[]): number[]
}

/** 窗口内最新数据的时刻（实时端点） */
const lastTs = computed(
  () => (win.value.aggregated ? win.value.buckets.at(-1)?.ts : win.value.points.at(-1)?.ts) ?? null,
)

const option = computed<Record<string, unknown>>(() => {
  const view = win.value
  const data = toSeries(view)
  const tipTs = lastTs.value
  // 尚无数据时以当前时刻为窗口终点，空坐标系照常显示
  const to = view.to || Date.now()
  const power = powerAxis(data.peak)
  const dashed = { silent: true, symbol: 'none' as const, animation: false, label: { show: false } }

  const powerLine = (
    id: string,
    name: string,
    color: string,
    points: [number, number | null][],
    downward: boolean,
  ) => ({
    id,
    name,
    type: 'line',
    yAxisIndex: 0,
    data: points,
    showSymbol: false,
    sampling: 'lttb',
    lineStyle: { color, width: 2, cap: 'round', join: 'round' },
    itemStyle: { color },
    areaStyle: areaFade(color, downward),
    markPoint: {
      silent: true,
      symbol: 'circle',
      symbolSize: 9,
      label: { show: false },
      data: tipTs == null ? [] : endPoint(tipTs, points.at(-1)?.[1], color),
    },
  })

  return {
    animation: false,
    grid: { left: 46, right: 44, top: 26, bottom: 24 },
    textStyle: { fontFamily: FONT },
    tooltip: {
      trigger: 'axis',
      confine: true,
      transitionDuration: 0.12,
      backgroundColor: 'rgba(4, 12, 22, 0.95)',
      borderColor: 'rgba(64, 200, 255, 0.42)',
      borderWidth: 1,
      padding: [8, 10],
      textStyle: { color: '#dbeafe', fontSize: 11 },
      extraCssText: 'border-radius:3px;box-shadow:0 8px 24px rgba(0,0,0,.5);',
      axisPointer: { type: 'line', lineStyle: { color: 'rgba(0, 229, 255, 0.45)', width: 1 } },
      formatter: (params: unknown) => formatTooltip(params, view.aggregated),
    },
    xAxis: {
      type: 'time',
      min: to - view.span,
      max: to,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { show: true, lineStyle: { color: color.value.grid, type: 'solid' } },
      axisLabel: {
        color: color.value.label,
        fontSize: 9.5,
        hideOverlap: true,
        formatter: (value: number) => formatTime(value, mode.value === 's10'),
      },
    },
    yAxis: [
      {
        type: 'value',
        name: t('trend.powerAxis'),
        nameLocation: 'end',
        nameGap: 12,
        nameTextStyle: { color: color.value.label, fontSize: 9, align: 'left' },
        min: power.min,
        max: power.max,
        interval: power.interval,
        axisLabel: { color: color.value.label, fontSize: 10 },
        splitLine: { lineStyle: { color: color.value.split, type: 'solid' } },
      },
      {
        type: 'value',
        name: t('trend.socAxis'),
        nameLocation: 'end',
        nameGap: 12,
        nameTextStyle: { color: color.value.socLabel, fontSize: 9, align: 'right' },
        min: 0,
        max: 100,
        interval: 25,
        position: 'right',
        splitLine: { show: false },
        axisLabel: { color: color.value.socLabel, fontSize: 10 },
      },
    ],
    series: [
      // 分钟包络（仅 24h 视图）：每分钟一条 min~max 竖线，按充放电方向着色
      ...(view.aggregated
        ? [
            {
              id: 'envelope',
              name: t('trend.envelope'),
              type: 'custom',
              silent: true,
              z: 2,
              encode: { x: 0, y: [1, 2] },
              data: data.envelope,
              renderItem: (_params: unknown, api: RenderApi) => {
                const top = api.coord([api.value(0), api.value(2)])
                const bottom = api.coord([api.value(0), api.value(1)])
                return {
                  type: 'rect',
                  shape: {
                    x: top[0]! - 0.6,
                    y: top[1]!,
                    width: 1.2,
                    height: Math.max(1, bottom[1]! - top[1]!),
                  },
                  // 第 4 维为分钟均值，按充放电方向着色
                  style: {
                    fill: alpha(
                      api.value(3) >= 0 ? color.value.discharge : color.value.charge,
                      0.3,
                    ),
                  },
                }
              },
            },
          ]
        : []),
      {
        ...powerLine(
          'discharge',
          t('trend.discharge'),
          color.value.discharge,
          data.discharge,
          true,
        ),
        // 零线：充放电的分界
        markLine: {
          ...dashed,
          lineStyle: { color: color.value.zero, width: 1.2 },
          data: [{ yAxis: 0 }],
        },
      },
      powerLine('charge', t('trend.charge'), color.value.charge, data.charge, false),
      {
        id: 'soc',
        name: t('trend.soc'),
        type: 'line',
        yAxisIndex: 1,
        data: data.soc,
        showSymbol: false,
        sampling: 'lttb',
        lineStyle: { color: color.value.soc, width: 1.5, type: [5, 3] },
        itemStyle: { color: color.value.soc },
        areaStyle: { color: alpha(color.value.soc, 0.06) },
        markPoint: {
          silent: true,
          symbol: 'circle',
          symbolSize: 9,
          label: { show: false },
          data: tipTs == null ? [] : endPoint(tipTs, data.soc.at(-1)?.[1], color.value.soc),
        },
        // 最新采样时刻的竖向游标
        markLine: {
          ...dashed,
          lineStyle: { color: 'rgba(0, 229, 255, 0.5)', width: 1, type: [4, 4] },
          data: tipTs == null ? [] : [{ xAxis: tipTs }],
        },
      },
    ],
  }
})

/* ---------- 悬浮提示：一根竖线读出该时刻的全部序列 ---------- */
interface TooltipParam {
  seriesId?: string
  /** [时刻, 数值...]；包络为 [时刻, 下沿, 上沿, 均值] */
  value?: unknown
  axisValue?: number | string
}

function formatTooltip(raw: unknown, minuteOnly: boolean) {
  const list = Array.isArray(raw) ? (raw as TooltipParam[]) : []
  if (!list.length) return ''
  const valueOf = (id: string) =>
    list.find((item) => item.seriesId === id)?.value as (number | null)[] | undefined

  const row = (value: number, unit: string, label: string, color: string) =>
    `<div class="trend-tip__row"><i style="background:${color}"></i><b>${fmt1(value)}<em>${unit}</em></b><span>${label}</span></div>`
  const env = valueOf('envelope')
  return (
    `<div class="trend-tip__time">${formatTime(Number(list[0]?.axisValue), !minuteOnly)}</div>` +
    row(
      Math.max(0, valueOf('discharge')?.[1] ?? 0),
      'kW',
      t('trend.discharge'),
      color.value.discharge,
    ) +
    row(Math.max(0, -(valueOf('charge')?.[1] ?? 0)), 'kW', t('trend.charge'), color.value.charge) +
    row(valueOf('soc')?.[1] ?? 0, '%', t('trend.soc'), color.value.soc) +
    (env
      ? `<div class="trend-tip__env">${t('trend.envelope')} ${fmt1(env[1] ?? 0)} ~ ${fmt1(env[2] ?? 0)} kW</div>`
      : '')
  )
}
</script>

<template>
  <section class="panel trend">
    <div class="panel__head">
      <div class="panel__title">
        <i class="panel__bar" aria-hidden="true"></i>
        <h2>{{ t('trend.title') }}</h2>
        <span class="panel__en">{{ t('trend.en') }}</span>
      </div>
      <div class="trend__tools">
        <!-- 粒度切换 -->
        <span class="trend__sample">{{ sampleText }}</span>

        <div class="trend__seg" role="group" :aria-label="t('trend.title')">
          <button
            v-for="m in MODES"
            :key="m.key"
            type="button"
            :class="{ 'is-on': mode === m.key }"
            :aria-pressed="mode === m.key"
            @click="mode = m.key"
          >
            {{ t(m.label) }}
          </button>
        </div>
      </div>
    </div>

    <div class="panel__body">
      <div class="trend__legend">
        <!-- 图例即实时读数 -->
        <span v-for="item in readouts" :key="item.id" class="trend__key">
          <i :class="`trend__key--${item.id}`" aria-hidden="true"></i>
          <b
            >{{ item.value }}<em>{{ item.unit }}</em></b
          >
          <span>{{ item.label }}</span>
        </span>
        <span class="trend__hint">{{ hintText }}</span>
      </div>

      <div class="trend__plot">
        <EChart class="trend__chart" :option="option" />
        <div v-if="!latest" class="trend__empty">{{ t('trend.empty') }}</div>
      </div>
    </div>
  </section>
</template>

<style scoped lang="scss">
.trend {
  --trend-discharge: #ffb648;
  --trend-charge: #3ddc84;
  --trend-soc: #00e5ff;
}

/* 亮色主题：图例色与画布线色同步加深 */
:global(html:not(.dark)) .trend {
  --trend-discharge: #b45309;
  --trend-charge: #0f9b6c;
  --trend-soc: #0288b8;
}

.trend {
  .panel__en {
    flex: none;
  }
  @media (max-width: 1500px) {
    .panel__en {
      display: none;
    }
  }
}

.trend__tools {
  display: flex;
  align-items: center;
  gap: clamp(8px, 0.73vw, 14px);
  flex: none;
}
.trend__seg {
  display: flex;
  border: 1px solid rgba(64, 180, 255, 0.22);
  border-radius: 3px;
  overflow: hidden;
}
.trend__seg button {
  padding: 3px clamp(6px, 0.52vw, 10px);
  font-family: var(--font-sans);
  font-size: clamp(9px, 0.57vw, 11px);
  letter-spacing: 0.4px;
  white-space: nowrap;
  color: var(--dim);
  background: transparent;
  border: 0;
  cursor: pointer;
  transition:
    color 0.2s ease,
    background-color 0.2s ease,
    box-shadow 0.2s ease;
}
.trend__seg button + button {
  border-left: 1px solid rgba(64, 180, 255, 0.14);
}
.trend__seg button:hover {
  color: #9fe8ff;
  background: rgba(0, 180, 255, 0.1);
}
.trend__seg button.is-on {
  color: #bff0ff;
  background: rgba(0, 190, 240, 0.22);
  box-shadow: inset 0 -2px 0 #00e5ff;
}
.trend__seg button:focus-visible {
  outline: 1px solid #00e5ff;
  outline-offset: -1px;
}
.trend__sample {
  font-family: var(--font-num);
  font-size: clamp(9px, 0.57vw, 11px);
  color: var(--dim);
  white-space: nowrap;
}

.trend__legend {
  flex: none;
  display: flex;
  align-items: baseline;
  gap: clamp(10px, 1.04vw, 20px);
  margin-bottom: 2px;
  font-size: clamp(9px, 0.57vw, 11px);
  color: var(--muted);
  white-space: nowrap;
}
.trend__key {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
}
.trend__key i {
  align-self: center;
  width: 14px;
  height: 3px;
  border-radius: 2px;
  flex: none;
}
.trend__key--discharge i {
  background: var(--trend-discharge);
}
.trend__key--charge i {
  background: var(--trend-charge);
}
/* SOC 为虚线，与两条实线功率曲线区分 */
.trend__key--soc i {
  height: 0;
  background: none;
  border-top: 2px dashed var(--trend-soc);
  border-radius: 0;
}
.trend__key b {
  font-family: var(--font-num);
  font-size: clamp(11px, 0.68vw, 13px);
  font-weight: 600;
  color: var(--text);
}
.trend__key b em {
  margin-left: 2px;
}
.trend__hint {
  margin-left: auto;
  color: var(--dim);
}

/* 纵向弹性：图表容器按剩余高度拉伸（EChart 根节点带内联高度，需靠纵向 flex 撑满） */
.trend__plot {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.trend__chart {
  flex: 1;
  min-height: 0;
}
.trend__empty {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-size: 11px;
  color: var(--dim);
  pointer-events: none;
}

/* 悬浮提示（由 ECharts 挂在图表容器内，需穿透作用域） */
.trend__plot :deep(.trend-tip__time) {
  margin-bottom: 4px;
  font-family: var(--font-num);
  color: var(--dim);
}
.trend__plot :deep(.trend-tip__row) {
  display: flex;
  align-items: baseline;
  gap: 7px;
  line-height: 1.7;
}
.trend__plot :deep(.trend-tip__row i) {
  align-self: center;
  width: 12px;
  height: 2px;
  flex: none;
}
.trend__plot :deep(.trend-tip__row b) {
  min-width: 62px;
  font-family: var(--font-num);
  font-size: 12px;
  font-weight: 600;
  color: #fff;
}
.trend__plot :deep(.trend-tip__row em) {
  margin-left: 2px;
  font-size: 9px;
  font-style: normal;
  font-weight: 400;
  color: var(--muted);
}
.trend__plot :deep(.trend-tip__row span) {
  color: var(--muted);
}
.trend__plot :deep(.trend-tip__env) {
  margin-top: 3px;
  padding-top: 3px;
  border-top: 1px dashed rgba(64, 180, 255, 0.25);
  font-family: var(--font-num);
  color: var(--dim);
}

@media (prefers-reduced-motion: reduce) {
  .trend__seg button {
    transition: none;
  }
}
</style>
