<script setup lang="ts">
/**
 * EMS 能源管理大屏（指挥中心风格，布局 1:1 对齐 WorkBuddy 设计稿）
 *
 * 左栏：24H 能耗趋势 / 能源结构占比 / 分区负载排名
 * 中栏：总览 KPI ×3 + 站级能量流单线图（电池簇内嵌能源控制柜阵列）+ 功率与 SOC 趋势
 * 右栏：实时功率仪表 / 实时告警事件 / 储能与能效分析
 * 数据为示意值 + 实时抖动动效，TODO: 接入实时接口。
 */
import { computed, onActivated, onDeactivated, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { MOCK_DEVICES } from '@/api/test'
import { createMockTrendSource, type TrendPoint } from '@/api/trend'
import { useDeviceStore } from '@/stores/modules/device'
import { chartPalette, withAlpha } from '@/utils/chart-theme'
import { gotoEss } from '@/utils/navigation'
import { TrendBuffer } from '@/utils/trend-buffer'
import EChart from '@/components/EChart.vue'
import Sparkline from '@/components/smart/Sparkline.vue'
import type { Cabinet, CabinetState } from '@/components/smart/types'
import CabinetDialog from './components/CabinetDialog.vue'
import EnergyFlowDiagram from './components/EnergyFlowDiagram.vue'
import PowerSocTrend from './components/PowerSocTrend.vue'

const { t } = useI18n()
const router = useRouter()
const deviceStore = useDeviceStore()

const rand = (a: number, b: number) => a + Math.random() * (b - a)
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))
const fmt1 = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

/* ---------- 控制柜：设备 + 电力示意字段 ---------- */
const CAB_ELECTRIC = [
  { voltage: 382.4, current: 186.2, power: 118.6, pf: 0.96, temp: 38.2, today: 1842.6, eff: 94.6 },
  { voltage: 380.8, current: 92.4, power: 58.7, pf: 0.94, temp: 34.6, today: 926.4, eff: 92.1 },
  { voltage: 396.2, current: 214.8, power: 142.3, pf: 0.98, temp: 46.8, today: 2134.8, eff: 88.4 },
  { voltage: 378.4, current: 142.6, power: 89.4, pf: 0.89, temp: 42.4, today: 1426.8, eff: 89.8 },
  { voltage: 0, current: 0, power: 0, pf: 0, temp: 26.4, today: 0, eff: 0 },
  { voltage: 383.6, current: 168.4, power: 106.2, pf: 0.97, temp: 36.8, today: 1684.2, eff: 95.2 },
  { voltage: 402.6, current: 228.2, power: 158.7, pf: 0.99, temp: 41.2, today: 2846.4, eff: 96.4 },
  { voltage: 402.6, current: 228.2, power: 158.7, pf: 0.99, temp: 41.2, today: 2846.4, eff: 96.4 },
]

function buildCabinets(): Cabinet[] {
  return MOCK_DEVICES.map((d, i) => {
    const e = CAB_ELECTRIC[i % CAB_ELECTRIC.length]!
    const state: CabinetState =
      d.status === 'online' ? 'run' : d.status === 'alarm' ? 'warn' : 'off'
    return {
      id: i < 4 ? `CAB-A0${i + 1}` : `CAB-B0${i - 3}`,
      deviceId: d.id,
      name: d.name,
      state,
      voltage: e.voltage,
      current: e.current,
      power: e.power,
      pf: e.pf,
      temp: e.temp,
      today: e.today,
      eff: e.eff,
      wave: Array.from(
        { length: 12 },
        (_, k) => Math.round((12 + Math.sin(k * 0.9 + i) * 5) * 10) / 10,
      ),
    }
  })
}

const cabinets = shallowRef<Cabinet[]>(buildCabinets())
const livePower = ref(1284.6)
const gaugeValue = ref(1284.6)

/** 能量柜清单弹窗：点击单线图中的「电池簇」盒子打开 */
const dialogOpen = ref(false)

/** 点击能量柜：SPA 跳转进入 ESS 详情页并绑定设备（柜体接口目标随之切换为该柜体从机 IP，见 utils/cabinet.ts） */
function openEss(c: Cabinet) {
  const device = MOCK_DEVICES.find((d) => d.id === c.deviceId)
  if (!device) return
  dialogOpen.value = false
  deviceStore.setCurrentDevice(device)
  gotoEss(router, device)
}

/* ---------- 站级功率 / SOC 趋势（单线图与趋势图共用同一份数据） ---------- */
// TODO(接口对接): 趋势 WebSocket 接口就绪后，换成 createWsTrendSource(socket, protocol)，其余代码不变
const trendSource = createMockTrendSource()
const trendBuffer = new TrendBuffer()
const trendLatest = shallowRef<TrendPoint | null>(null)
let offTrend: (() => void) | null = null
/** 请求批次：等待历史数据期间页面被切走时，用来丢弃过期结果 */
let trendToken = 0

/** 拉取历史并订阅实时采样点；已订阅时不重复处理 */
async function startTrend() {
  if (offTrend) return
  trendToken += 1
  const token = trendToken
  const history = await trendSource.load()
  if (token !== trendToken) return
  trendBuffer.reset(history)
  trendLatest.value = trendBuffer.latest
  offTrend = trendSource.subscribe((point) => {
    trendBuffer.push(point)
    trendLatest.value = point
  })
}
function stopTrend() {
  trendToken += 1
  offTrend?.()
  offTrend = null
}

/* ---------- 实时抖动（演示动效） ---------- */
let liveTimer = -1

function startLive() {
  if (liveTimer < 0) {
    liveTimer = window.setInterval(() => {
      cabinets.value = cabinets.value.map((c) => {
        if (c.state === 'run' || c.state === 'warn') {
          const power = clamp(c.power + rand(-1.8, 1.8), c.power * 0.92, c.power * 1.08)
          return {
            ...c,
            power,
            current: (power * 1000) / (c.voltage * 1.732 * c.pf),
            temp: clamp(c.temp + rand(-0.3, 0.3), 30, 48),
          }
        }
        return c
      })
      livePower.value = 1284.6 + rand(-12, 12)
      gaugeValue.value = 1284.6 + rand(-16, 16)
    }, 1600)
  }
}
function stopLive() {
  window.clearInterval(liveTimer)
  liveTimer = -1
}

onMounted(() => {
  startLive()
  startTrend()
})
onActivated(() => {
  startLive()
  startTrend()
})
onDeactivated(() => {
  stopLive()
  stopTrend()
  dialogOpen.value = false
})
onUnmounted(() => {
  stopLive()
  stopTrend()
})

/* ---------- 左 01 · 24H 能耗趋势 ---------- */
const trendToday = [420, 386, 362, 410, 520, 680, 890, 1120, 1280, 1180, 980, 760]
const trendYest = [462, 432, 402, 452, 562, 718, 910, 1060, 1190, 1240, 1080, 842]
const trendLabels = ['00:00', '04:00', '08:00', '12:00', '16:00', '20:00', '24:00']

/* 画布配色随主题切换（ECharts 无法消费 CSS 变量，见 utils/chart-theme.ts） */
const trendOption = computed(() => {
  const p = chartPalette.value
  return {
    grid: { left: 4, right: 4, top: 10, bottom: 22 },
    tooltip: {
      trigger: 'axis',
      backgroundColor: p.tooltipBg,
      borderColor: p.tooltipBorder,
      textStyle: { color: p.tooltipText, fontSize: 11 },
    },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: trendLabels,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: p.label, fontSize: 9 },
    },
    yAxis: {
      type: 'value',
      max: 1400,
      axisLabel: { show: false },
      splitLine: { lineStyle: { color: p.grid, type: 'dashed' } },
    },
    series: [
      {
        name: t('smart.trendYest'),
        type: 'line',
        data: trendYest,
        symbol: 'none',
        lineStyle: { color: p.slate, width: 1.4, type: 'dashed' },
      },
      {
        name: t('smart.trendToday'),
        type: 'line',
        data: trendToday,
        symbol: 'none',
        lineStyle: { color: p.cyan, width: 2.1 },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: withAlpha(p.cyan, 0.34) },
              { offset: 1, color: withAlpha(p.cyan, 0) },
            ],
          },
        },
      },
    ],
  }
})

/* ---------- 左 02 · 能源结构占比 ---------- */
/* 信号色随主题取当前画布调色板（同时供下方源清单 DOM 内联样式使用） */
const sources = computed(() => {
  const p = chartPalette.value
  return [
    { nameKey: 'smart.srcPv', v: 38.6, c: p.cyan },
    { nameKey: 'smart.srcGrid', v: 34.2, c: p.blue },
    { nameKey: 'smart.srcEss', v: 18.4, c: p.amber },
    { nameKey: 'smart.srcWind', v: 8.8, c: p.green },
  ]
})

const donutOption = computed(() => {
  const p = chartPalette.value
  return {
    tooltip: {
      trigger: 'item',
      backgroundColor: p.tooltipBg,
      borderColor: p.tooltipBorder,
      textStyle: { color: p.tooltipText, fontSize: 11 },
      valueFormatter: (v: number) => `${v}%`,
    },
    series: [
      {
        type: 'pie',
        radius: ['62%', '80%'],
        padAngle: 3,
        label: { show: false },
        labelLine: { show: false },
        data: sources.value.map((s) => ({
          name: t(s.nameKey),
          value: s.v,
          itemStyle: { color: s.c },
        })),
      },
    ],
  }
})

/* ---------- 左 03 · 分区负载排名 ---------- */
const zoneLoads = [
  { nameKey: 'smart.zoneA', v: 426 },
  { nameKey: 'smart.zoneB', v: 382 },
  { nameKey: 'smart.zoneC', v: 296 },
  { nameKey: 'smart.zoneD', v: 188 },
  { nameKey: 'smart.zoneE', v: 154 },
]

/* ---------- 右 04 · 实时功率仪表 ---------- */
const gaugeOption = computed(() => {
  // 画布内文字无法消费 CSS 变量，随主题切换重渲染配色
  const p = chartPalette.value
  return {
    series: [
      {
        type: 'gauge',
        startAngle: 180,
        endAngle: 360,
        min: 0,
        max: 2000,
        center: ['50%', '82%'],
        radius: 105,
        axisLine: { lineStyle: { width: 9, color: [[1, p.track]] } },
        progress: {
          show: true,
          width: 9,
          itemStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 1,
              y2: 0,
              colorStops: [
                { offset: 0, color: p.cyanDeep },
                { offset: 0.65, color: p.cyan },
                { offset: 1, color: p.amber },
              ],
            },
          },
        },
        axisTick: {
          distance: -8,
          length: 7,
          splitNumber: 4,
          lineStyle: { color: p.gaugeTick, width: 1 },
        },
        splitLine: {
          distance: -11,
          length: 11,
          splitNumber: 5,
          lineStyle: { color: p.gaugeSplit, width: 1 },
        },
        axisLabel: {
          distance: -2,
          color: p.label,
          fontSize: 9,
          formatter: (v: number) => (v === 0 || v === 2000 ? String(v) : ''),
        },
        pointer: { length: '68%', width: 3, itemStyle: { color: p.amber } },
        anchor: {
          show: true,
          size: 10,
          itemStyle: { color: p.anchorBg, borderColor: p.amber, borderWidth: 2 },
        },
        title: { show: true, offsetCenter: [0, '-8%'], color: p.muted, fontSize: 11 },
        detail: {
          show: true,
          offsetCenter: [0, '-28%'],
          formatter: () => fmt1(gaugeValue.value),
          color: p.strong,
          fontSize: 26,
          fontFamily: 'Bahnschrift, DIN Alternate, sans-serif',
          fontWeight: 700,
        },
        data: [{ value: gaugeValue.value, name: t('smart.gaugeUnitText') }],
      },
    ],
  }
})

/* ---------- 右 05 · 实时告警事件 ---------- */
const alarms = computed(() => [
  {
    time: '09:42',
    type: 'warn',
    titleKey: 'smart.almCabinetTemp',
    subKey: 'smart.almCabinetTempSub',
    tagKey: 'smart.tagWarn',
  },
  {
    time: '09:28',
    type: 'info',
    titleKey: 'smart.almSwitch',
    subKey: 'smart.almSwitchSub',
    tagKey: 'smart.tagInfo',
  },
  {
    time: '09:16',
    type: 'warn',
    titleKey: 'smart.almPfLow',
    subKey: 'smart.almPfLowSub',
    tagKey: 'smart.tagWarn',
  },
  {
    time: '08:55',
    type: 'ok',
    titleKey: 'smart.almChargeDone',
    subKey: 'smart.almChargeDoneSub',
    tagKey: 'smart.tagRecover',
  },
])
const alarmCount = computed(() => alarms.value.filter((a) => a.type === 'warn').length)

/* ---------- 右 06 · 储能与能效分析 ---------- */
const storageCharge = [820, 760, 910, 880, 1020, 940, 1050]
const storageDischarge = [640, 720, 680, 810, 760, 890, 820]

const storageOption = computed(() => {
  const p = chartPalette.value
  return {
    grid: { left: 2, right: 2, top: 8, bottom: 16 },
    tooltip: {
      trigger: 'axis',
      backgroundColor: p.tooltipBg,
      borderColor: p.tooltipBorder,
      textStyle: { color: p.tooltipText, fontSize: 11 },
      valueFormatter: (v: number) => `${v} kWh`,
    },
    xAxis: {
      type: 'category',
      data: [1, 2, 3, 4, 5, 6, 7].map((i) => t(`smart.dayShort${i}`)),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: p.axisLine } },
      axisLabel: { color: p.label, fontSize: 9 },
    },
    yAxis: { type: 'value', max: 1100, show: false },
    series: [
      {
        name: t('smart.storageCharge'),
        type: 'bar',
        data: storageCharge,
        barWidth: 13,
        itemStyle: {
          borderRadius: 1,
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: p.cyan },
              { offset: 1, color: withAlpha(p.cyan, 0.15) },
            ],
          },
        },
      },
      {
        name: t('smart.storageDischarge'),
        type: 'bar',
        data: storageDischarge,
        barWidth: 13,
        itemStyle: {
          borderRadius: 1,
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: p.amber },
              { offset: 1, color: withAlpha(p.amber, 0.15) },
            ],
          },
        },
      },
    ],
  }
})
</script>

<template>
  <div class="smart-root">
    <!-- 背景层 -->
    <div class="bg" aria-hidden="true">
      <div class="bg__grid"></div>
      <div class="bg__glow bg__glow--left"></div>
      <div class="bg__glow bg__glow--right"></div>
      <div class="bg__beam"></div>
      <div class="bg__vignette"></div>
    </div>

    <main class="layout">
      <!-- ---------- 左栏 ---------- -->
      <aside class="column column--left">
        <section class="panel panel--trend">
          <div class="panel__head">
            <div class="panel__title">
              <span class="panel__ord">01</span>
              <h2>{{ t('smart.panelTrend') }}</h2>
              <span class="panel__en">ENERGY TREND</span>
            </div>
            <span class="panel__unit">kWh</span>
          </div>
          <div class="panel__body">
            <div class="legend legend--inline">
              <span><i class="legend__dot legend__dot--cyan"></i>{{ t('smart.trendToday') }}</span>
              <span><i class="legend__dot legend__dot--slate"></i>{{ t('smart.trendYest') }}</span>
            </div>
            <EChart class="chart chart--trend" :option="trendOption" />
            <div class="statline">
              <div>
                <span>{{ t('smart.statPeak') }}</span
                ><b>1,462.8</b>
              </div>
              <div>
                <span>{{ t('smart.statValley') }}</span
                ><b>386.4</b>
              </div>
              <div>
                <span>{{ t('smart.statAvg') }}</span
                ><b>882.1</b>
              </div>
            </div>
          </div>
        </section>

        <section class="panel panel--structure">
          <div class="panel__head">
            <div class="panel__title">
              <span class="panel__ord">02</span>
              <h2>{{ t('smart.panelDonut') }}</h2>
              <span class="panel__en">SOURCE MIX</span>
            </div>
            <span class="panel__unit">{{ t('smart.donutUnit') }}</span>
          </div>
          <div class="panel__body panel__body--split">
            <div class="chart chart--donut">
              <EChart :option="donutOption" />
              <div class="donut__center">
                <b>12,846</b>
                <span>{{ t('smart.donutTotalLabel') }} kWh</span>
              </div>
            </div>
            <ul class="source-list">
              <li v-for="s in sources" :key="s.nameKey">
                <div class="src-top">
                  <span>
                    <i
                      class="legend__dot"
                      :style="{ background: s.c, boxShadow: `0 0 7px ${s.c}` }"
                    ></i
                    >{{ t(s.nameKey) }}
                  </span>
                  <b>{{ s.v.toFixed(1) }}%</b>
                </div>
                <div class="src-bar"><i :style="{ width: s.v + '%', '--c': s.c }"></i></div>
              </li>
            </ul>
          </div>
        </section>

        <section class="panel panel--load">
          <div class="panel__head">
            <div class="panel__title">
              <span class="panel__ord">03</span>
              <h2>{{ t('smart.panelRank') }}</h2>
              <span class="panel__en">ZONE LOAD</span>
            </div>
            <span class="panel__unit">kW</span>
          </div>
          <div class="panel__body">
            <div class="chart chart--bars">
              <div v-for="d in zoneLoads" :key="d.nameKey" class="bar-row">
                <span class="bar-row__name">{{ t(d.nameKey) }}</span>
                <div class="bar-row__track">
                  <i :style="{ width: (d.v / 460) * 100 + '%' }"></i>
                </div>
                <span class="bar-row__val">{{ d.v }}</span>
              </div>
            </div>
            <div class="panel__foot">
              <span class="tag tag--cyan">{{ t('smart.loadBalance') }}</span>
              <span class="panel__foottxt">{{ t('smart.loadDiff') }}</span>
            </div>
          </div>
        </section>
      </aside>

      <!-- ---------- 中栏 ---------- -->
      <section class="column column--center">
        <!-- 总览 KPI -->
        <div class="overview">
          <article class="ovcard ovcard--energy">
            <div class="ovcard__top">
              <span class="ovcard__label">{{ t('smart.kpiEnergy') }}</span>
              <span class="ovcard__badge">TOTAL CONSUMPTION</span>
            </div>
            <div class="ovcard__value"><b>12,846.5</b><em>kWh</em></div>
            <div class="ovcard__bottom">
              <span class="delta delta--down">↓ 6.2%</span>
              <span>{{ t('smart.vsYesterday') }}</span>
              <div class="spark">
                <Sparkline
                  :data="[18, 22, 19, 26, 24, 30, 28, 34, 31, 36, 33, 38]"
                  :color="chartPalette.cyan"
                  :w="92"
                  :h="26"
                />
              </div>
            </div>
          </article>

          <article class="ovcard ovcard--power">
            <div class="ovcard__top">
              <span class="ovcard__label">{{ t('smart.kpiPower') }}</span>
              <span class="ovcard__badge">LIVE POWER</span>
            </div>
            <div class="ovcard__value">
              <b>{{ fmt1(livePower) }}</b
              ><em>kW</em>
            </div>
            <div class="ovcard__bottom">
              <span class="delta delta--up">↑ 2.4%</span>
              <span>{{ t('smart.loadRate') }} <b class="inline-b">78.4%</b></span>
              <div class="spark">
                <Sparkline
                  :data="[22, 18, 26, 30, 24, 32, 28, 36, 30, 34, 38, 35]"
                  :color="chartPalette.blue"
                  :w="92"
                  :h="26"
                />
              </div>
            </div>
          </article>

          <article class="ovcard ovcard--eff">
            <div class="ovcard__top">
              <span class="ovcard__label">{{ t('smart.kpiEff') }}</span>
              <span class="ovcard__badge">EFFICIENCY</span>
            </div>
            <div class="ovcard__value"><b>92.8</b><em>%</em></div>
            <div class="ovcard__bottom">
              <div class="ring" aria-hidden="true">
                <svg viewBox="0 0 26 26">
                  <circle
                    cx="13"
                    cy="13"
                    r="10"
                    fill="none"
                    stroke="rgba(255, 182, 72, 0.18)"
                    stroke-width="3"
                  />
                  <circle
                    cx="13"
                    cy="13"
                    r="10"
                    fill="none"
                    stroke="#ffb648"
                    stroke-width="3"
                    stroke-linecap="round"
                    stroke-dasharray="58.31 62.83"
                    transform="rotate(-90 13 13)"
                  />
                </svg>
              </div>
              <span class="ovcard__sub"
                >{{ t('smart.carbonCut') }} <b class="inline-b">3.24 t</b></span
              >
              <span class="tag tag--cyan">{{ t('smart.betterBase') }}</span>
            </div>
          </article>
        </div>

        <!-- 站级能量流单线图：能量柜沿馈线上 / 下排布（点击柜体进入 ESS，点击「⋯ +N」查看全部） -->
        <EnergyFlowDiagram
          :cabinets="cabinets"
          :power="trendLatest?.p ?? 0"
          @open="dialogOpen = true"
          @select="openEss"
        />

        <!-- 功率与 SOC 趋势（当前为模拟数据，WebSocket 接口已预留） -->
        <PowerSocTrend :buffer="trendBuffer" :latest="trendLatest" />

        <!-- 能量柜清单弹窗 -->
        <CabinetDialog v-model:open="dialogOpen" :cabinets="cabinets" @select="openEss" />
      </section>

      <!-- ---------- 右栏 ---------- -->
      <aside class="column column--right">
        <section class="panel panel--gauge">
          <div class="panel__head">
            <div class="panel__title">
              <span class="panel__ord">04</span>
              <h2>{{ t('smart.panelGauge') }}</h2>
              <span class="panel__en">POWER MONITOR</span>
            </div>
            <span class="panel__unit">kW</span>
          </div>
          <div class="panel__body">
            <EChart class="chart chart--gauge" :option="gaugeOption" />
            <div class="phase">
              <div>
                <span>{{ t('smart.phaseA') }}</span
                ><b>231.4<em>V</em></b>
              </div>
              <div>
                <span>{{ t('smart.phaseB') }}</span
                ><b>229.8<em>V</em></b>
              </div>
              <div>
                <span>{{ t('smart.phaseC') }}</span
                ><b>230.6<em>V</em></b>
              </div>
            </div>
            <div class="panel__foot">
              <span>{{ t('smart.pfLabel') }} <b class="inline-b">0.96</b></span>
              <span>{{ t('smart.freqLabel') }} <b class="inline-b">50.02 Hz</b></span>
            </div>
          </div>
        </section>

        <section class="panel panel--alarm">
          <div class="panel__head">
            <div class="panel__title">
              <span class="panel__ord">05</span>
              <h2>{{ t('smart.panelAlarm') }}</h2>
              <span class="panel__en">ALERT STREAM</span>
            </div>
            <span class="alarm__count">{{ alarmCount }}</span>
          </div>
          <div class="panel__body">
            <ul class="alarm-list">
              <li v-for="a in alarms" :key="a.time" class="alarm" :class="`alarm--${a.type}`">
                <span class="alarm__time">{{ a.time }}</span>
                <span class="alarm__bar"></span>
                <div class="alarm__main">
                  <b>{{ t(a.titleKey) }}</b>
                  <span>{{ t(a.subKey) }}</span>
                </div>
                <span class="alarm__tag">{{ t(a.tagKey) }}</span>
              </li>
            </ul>
            <div class="panel__foot panel__foot--link">
              <span>{{ t('smart.alarmViewAll') }}</span>
              <b>→</b>
            </div>
          </div>
        </section>

        <section class="panel panel--storage">
          <div class="panel__head">
            <div class="panel__title">
              <span class="panel__ord">06</span>
              <h2>{{ t('smart.panelStorage') }}</h2>
              <span class="panel__en">STORAGE &amp; EFFICIENCY</span>
            </div>
            <span class="panel__unit">{{ t('smart.storageRange') }}</span>
          </div>
          <div class="panel__body">
            <div class="mini-stats">
              <div>
                <span>{{ t('smart.storageSoc') }}</span
                ><b>76<b>%</b></b>
              </div>
              <div>
                <span>{{ t('smart.storageCycleEff') }}</span
                ><b>94.2<b>%</b></b>
              </div>
              <div>
                <span>{{ t('smart.storageDischargeable') }}</span
                ><b>1,268<b>kWh</b></b>
              </div>
            </div>
            <EChart class="chart chart--storage" :option="storageOption" />
            <div class="storage__legend">
              <span
                ><i class="legend__dot legend__dot--cyan"></i>{{ t('smart.storageCharge') }}</span
              >
              <span
                ><i class="legend__dot legend__dot--amber"></i
                >{{ t('smart.storageDischarge') }}</span
              >
            </div>
          </div>
        </section>
      </aside>
    </main>
  </div>
</template>
