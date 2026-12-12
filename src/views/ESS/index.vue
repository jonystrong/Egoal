<script setup lang="ts">
/**
 * ESS 储能柜详情页（指挥中心风格，内容 1:1 对齐 scheme-d.html 原型，样式沿用 smart-ess.scss）
 *
 * 左栏：柜体设备信息卡 + 实时 SOC + 充电量/放电量/剩余电量
 * 中栏：储能柜体视图（总览条 + 盒语言对齐 EMS 能源柜 CabinetCard 的柜体主体 + BMS/PCS/液冷信息卡）+ 实时功率曲线
 * 右栏：电芯运行参数 + 功率/温度趋势 + 近期运行事件
 * 设备绑定沿用路由参数逻辑：/ess/:id → getDeviceById → store；
 * 顶栏柜体下拉可切换查看柜体（路由 replace，重新绑定）。
 */
import {
  computed,
  onActivated,
  onDeactivated,
  onMounted,
  onUnmounted,
  ref,
} from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { getDeviceById, MOCK_DEVICES } from '@/api/test'
import { useDeviceStore } from '@/stores/modules/device'
import { chartPalette, withAlpha } from '@/utils/chart-theme'
import EChart from '@/components/EChart.vue'
import CardFrame from '@/components/CardFrame.vue'
import FitSvgText from '@/components/FitSvgText.vue'
import SvgTipHost from '@/components/SvgTipHost.vue'
import EllipsisTip from '@/components/EllipsisTip.vue'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const deviceStore = useDeviceStore()

const rand = (a: number, b: number) => a + Math.random() * (b - a)
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const fmtN = (n: number) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 0 })
const fmt1 = (n: number) =>
  Number(n).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const fmt2 = (n: number) =>
  Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/* ---------- 柜体详情数据（对齐 scheme-d 示意值；reactive 缓存供实时抖动） ---------- */
interface CabDetail {
  /** 柜体编号（CAB-A01-01#）与柜体号（261） */
  code: string
  cabNo: string
  /** 额定功率 kW / 额定容量 kVA / 柜体容量 kWh */
  ratedP: number
  ratedCap: number
  capKwh: number
  soc: number
  soh: number
  /** 今日充电量 / 放电量 / 剩余电量 kWh */
  charged: number
  discharged: number
  remain: number
  /** 柜体环境 */
  temp: number
  hum: number
  onGrid: boolean
  /** 实时有功 / 无功 */
  power: number
  reactive: number
  /** BMS：总电压 / 单体电压 / 温差 */
  totalV: number
  cellMin: number
  cellMax: number
  tDiff: number
  /** 柜体状态：门 / 消防 / 安防 / 环境 */
  door: boolean
  fire: boolean
  sec: boolean
  env: boolean
  /** PCS：交流 / 直流电压 / 工作模式 / 模块温度 */
  acV: number
  dcV: number
  workMode: 'grid-chg' | 'grid-dch' | 'standby'
  modTemp: number
  /** 概览：充电功率 / 放电功率 / 活动告警 */
  chgP: number
  dchP: number
  alarms: number
  /** 通信链路：EMP / BMS / PCS / 液冷 */
  link: [boolean, boolean, boolean, boolean]
  /** 液冷：进出温度 / 进出压力 / 自循环 */
  coolTi: number
  coolTo: number
  coolPi: number
  coolPo: number
  coolSelf: boolean
  /** 电芯温度：最高 / 中位 / 最低 */
  tempMax: number
  tempMid: number
  tempMin: number
  /** 实时功率近 1 小时峰值 / 电池模组区 8 模组在位状态 */
  peak: number
  cellsOk: boolean[]
}

/** 方案 D 基准柜体（261 · CAB-A01-01#） */
const BASE: CabDetail = {
  code: '',
  cabNo: '261',
  ratedP: 1200,
  ratedCap: 1250,
  capKwh: 1045,
  soc: 73.5,
  soh: 97.5,
  charged: 865,
  discharged: 736,
  remain: 768,
  temp: 33.5,
  hum: 46,
  onGrid: true,
  power: 73.5,
  reactive: 12.3,
  totalV: 786.4,
  cellMin: 3.06,
  cellMax: 3.85,
  tDiff: 5.8,
  door: true,
  fire: true,
  sec: true,
  env: true,
  acV: 400,
  dcV: 754.1,
  workMode: 'grid-chg',
  modTemp: 42.5,
  chgP: 73.5,
  dchP: 0,
  alarms: 0,
  link: [true, true, true, true],
  coolTi: 18.4,
  coolTo: 26.1,
  coolPi: 0.42,
  coolPo: 0.35,
  coolSelf: true,
  tempMax: 39.7,
  tempMid: 36.8,
  tempMin: 33.9,
  peak: 96.8,
  cellsOk: [true, true, true, true, false, false, false, true],
}

/** 各柜体在基准上的差异（其余字段沿用基准示意值） */
const OVERRIDES: Record<number, Partial<CabDetail>> = {
  1: {},
  2: {
    cabNo: '262',
    soc: 82.4,
    soh: 95.8,
    workMode: 'grid-dch',
    power: 64.2,
    reactive: -8.4,
    charged: 512,
    discharged: 698,
    temp: 35.1,
    hum: 44,
    tempMax: 37.8,
    tempMid: 35.2,
    tempMin: 32.6,
    peak: 88.4,
    cellsOk: [true, true, true, true, true, true, true, true],
  },
  3: {
    cabNo: '263',
    soc: 68.9,
    soh: 96.4,
    power: 142.3,
    charged: 1246,
    discharged: 1103,
    temp: 36.8,
    hum: 47,
    tempMax: 41.2,
    tempMid: 37.3,
    tempMin: 33.4,
    peak: 158.7,
    cellsOk: [true, true, true, true, true, false, false, true],
  },
  4: {
    cabNo: '264',
    soc: 47.6,
    soh: 94.2,
    workMode: 'standby',
    power: 0,
    reactive: 0,
    alarms: 2,
    onGrid: false,
    temp: 31.2,
    hum: 43,
    tempMax: 35.4,
    tempMid: 32.6,
    tempMin: 29.8,
    peak: 52.6,
    cellsOk: [true, true, false, false, true, true, true, true],
  },
  5: {
    cabNo: '265',
    soc: 71.2,
    soh: 96.9,
    power: 106.2,
    charged: 934,
    discharged: 812,
    temp: 34.8,
    hum: 45,
    tempMax: 38.6,
    tempMid: 35.1,
    tempMin: 31.9,
    peak: 120.4,
    cellsOk: [true, true, true, false, true, true, true, true],
  },
  6: {
    cabNo: '266',
    soc: 58.3,
    soh: 93.6,
    workMode: 'standby',
    power: 0,
    reactive: 0,
    onGrid: false,
    env: false,
    link: [false, true, false, true],
    temp: 29.6,
    hum: 41,
    tempMax: 33.2,
    tempMid: 31.4,
    tempMin: 28.7,
    peak: 0,
    cellsOk: [true, false, false, true, true, true, true, true],
  },
  7: {
    cabNo: '267',
    soc: 88.1,
    soh: 98.2,
    workMode: 'grid-dch',
    power: 158.7,
    reactive: 6.2,
    charged: 1426,
    discharged: 1588,
    temp: 35.6,
    hum: 44,
    tempMax: 39.1,
    tempMid: 36.4,
    tempMin: 32.8,
    peak: 172.3,
    cellsOk: [true, true, true, true, true, true, true, true],
  },
  8: {
    cabNo: '268',
    soc: 12.4,
    soh: 92.4,
    workMode: 'standby',
    power: 0,
    reactive: 0,
    alarms: 1,
    temp: 27.8,
    hum: 39,
    tempMax: 31.6,
    tempMid: 29.2,
    tempMin: 26.9,
    peak: 38.5,
    cellsOk: [false, false, true, true, true, true, false, false],
  },
}

/** 柜体编号 ↔ 设备 id（与 EMS 机柜编号规则一致） */
const CODES = ['CAB-A01', 'CAB-A02', 'CAB-A03', 'CAB-A04', 'CAB-B01', 'CAB-B02', 'CAB-B03', 'CAB-B04']
function codeFor(deviceId: number): string {
  return CODES[deviceId - 1] ?? 'CAB-A01'
}
function idFor(code: string): number {
  const idx = CODES.indexOf(code)
  return idx >= 0 ? idx + 1 : 1
}

/** 由功率派生充放电功率与工作模式文案 */
function derivePower(d: CabDetail) {
  if (d.workMode === 'grid-chg') {
    d.chgP = d.power
    d.dchP = 0
  } else if (d.workMode === 'grid-dch') {
    d.chgP = 0
    d.dchP = d.power
  } else {
    d.chgP = 0
    d.dchP = 0
  }
}

/** 按设备 id 构建柜体详情（reactive 缓存：实时抖动直接改缓存字段） */
const detailCache: Record<number, CabDetail> = {}
function detailFor(id: number): CabDetail {
  if (!detailCache[id]) {
    const d = { ...BASE, code: `${codeFor(id)}-01#`, ...OVERRIDES[id] }
    d.remain = Math.round((d.capKwh * d.soc) / 100)
    derivePower(d)
    detailCache[id] = d
  }
  return detailCache[id]
}

/* ---------- 设备绑定：路由参数 → getDeviceById → store；store 已持久化，命中缓存（同一设备）则直接复用 ---------- */
const device = computed(() => deviceStore.currentDevice)
const binding = ref(false)
const viewedCode = ref('CAB-A01')

async function bindFromRoute() {
  const id = Number(route.params.id)
  if (!Number.isInteger(id) || id <= 0) return
  viewedCode.value = codeFor(id)
  if (device.value?.id === id) return
  binding.value = true
  const found = await getDeviceById(id)
  deviceStore.setCurrentDevice(found)
  binding.value = false
}

const viewedId = computed(() => idFor(viewedCode.value))
const viewed = computed<CabDetail>(() => detailFor(viewedId.value))
/** 设备名与在线状态：store 已绑定时用 store，否则回退到演示设备清单 */
const devName = computed(
  () => device.value?.name ?? MOCK_DEVICES[viewedId.value - 1]?.name ?? viewed.value.code,
)
const devStatus = computed(
  () => device.value?.status ?? MOCK_DEVICES[viewedId.value - 1]?.status ?? 'online',
)

/* ---------- 派生文案 ---------- */
const runStateText = computed(() =>
  viewed.value.workMode === 'grid-chg'
    ? t('ess.charging')
    : viewed.value.workMode === 'grid-dch'
      ? t('ess.discharging')
      : t('ess.standby'),
)
/* ---------- 实时 SOC 竖式电池：电量分段（<10% 红 / 10–80% 琥珀 / >80% 绿）与 10 格电芯点亮 ---------- */
const socLevel = computed(() =>
  viewed.value.soc > 80 ? 'high' : viewed.value.soc >= 10 ? 'mid' : 'low',
)
/** 电芯点亮进度：1 格代表 10%，小数部分对应边界格的半亮 */
const socCell = computed(() => viewed.value.soc / 10)
/** 电芯纵坐标（viewBox 0 0 48 104，i=1 为最底格，上下各留 5 内边距） */
function cellY(i: number): number {
  return Math.round((12 + (10 - i) * 8.72) * 100) / 100
}
/** 充放电状态描述的实时功率：充电取 chgP / 放电取 dchP，待机为 0 隐藏 */
const runPower = computed(() => (viewed.value.chgP > 0 ? viewed.value.chgP : viewed.value.dchP))
const workModeText = computed(() =>
  viewed.value.workMode === 'grid-chg'
    ? t('ess.workGridChg')
    : viewed.value.workMode === 'grid-dch'
      ? t('ess.workGridDch')
      : t('ess.workStandby'),
)
/* ---------- 柜体状态皮肤：放电=青（EMS 运行色）/ 充电=琥珀（页面充电语义）/ 待机=蓝灰 ---------- */
const cabSkin = computed(() =>
  viewed.value.workMode === 'grid-chg'
    ? 'ess-cab--chg'
    : viewed.value.workMode === 'grid-dch'
      ? 'ess-cab--dch'
      : 'ess-cab--stb',
)
/* ---------- 左栏 · 今日电量统计（充/放/剩三线，24H 累计演示曲线） ---------- */
/** 设备型号（面板英文副标题） */
const devType = computed(
  () =>
    (device.value?.type ?? MOCK_DEVICES[viewedId.value - 1]?.type ?? '').toUpperCase(),
)

/** smoothstep 平滑累计权重：0→1 平滑递增，保证末点恰为当前累计值 */
const smooth = (x: number) => x * x * (3 - 2 * x)

const energyOption = computed(() => {
  const p = chartPalette.value
  const d = viewed.value
  const n = 24
  const charge: number[] = []
  const disch: number[] = []
  const remain: number[] = []
  /* 剩余电量按正弦波动并归一化到末点=当前值 */
  const w = Array.from({ length: n }, (_, i) => 0.92 + 0.08 * Math.sin(i * 0.85))
  for (let i = 0; i < n; i++) {
    charge.push(Math.round(d.charged * smooth(i / (n - 1)) * 10) / 10)
    disch.push(Math.round(d.discharged * smooth(i / (n - 1)) * 10) / 10)
    remain.push(Math.round((d.remain * w[i]!) / w[n - 1]! * 10) / 10)
  }
  return {
    /* 调色板对齐系列顺序：tooltip 标记色与图例色块（琥珀充电/青放电/绿剩余）一致 */
    color: [p.amber, p.cyan, p.green],
    grid: { left: 6, right: 10, top: 10, bottom: 8 },
    tooltip: {
      trigger: 'axis',
      backgroundColor: p.tooltipBg,
      borderColor: p.tooltipBorder,
      textStyle: { color: p.tooltipText, fontSize: 12 },
    },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: Array.from({ length: n }, (_, i) => `${String(i).padStart(2, '0')}:00`),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { show: false },
    },
    yAxis: {
      type: 'value',
      axisLabel: { show: false },
      splitLine: { lineStyle: { color: p.grid, type: 'dashed' } },
    },
    series: [
      {
        name: t('ess.kpiCharge'),
        type: 'line',
        data: charge,
        symbol: 'none',
        lineStyle: { color: p.amber, width: 2 },
      },
      {
        name: t('ess.kpiDischarge'),
        type: 'line',
        data: disch,
        symbol: 'none',
        lineStyle: { color: p.cyan, width: 2 },
      },
      {
        name: t('ess.kpiRemain'),
        type: 'line',
        data: remain,
        symbol: 'none',
        lineStyle: { color: p.green, width: 1.8, type: 'dashed' },
      },
    ],
  }
})

/* ---------- 顶栏工具条：返回 / 柜体切换 ---------- */
function backToEms() {
  router.push('/ems')
}
/** 柜体切换：Element Plus 下拉（v-model 同步编号，路由 replace 重新绑定） */
function onCabSelect(code: string) {
  router.replace({ name: 'ess', params: { id: String(idFor(code)) } })
}

/* ---------- 告警事件表（演示数据）：时间 / 故障编码 / 故障值 ---------- */
interface LogRow {
  time: string
  /** 故障编码：65535（0xFFFF，无有效数据）/ 0（无故障）非真实告警 */
  code: number
  /** 故障值（带单位） */
  val: string
}
/** 演示事件时间：基于当前时间回溯 n 分钟，格式 年-月-日 时:分 */
function agoTime(min: number): string {
  const d = new Date(Date.now() - min * 60000)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}
const logRows = ref<LogRow[]>([
  { time: agoTime(38), code: 4302, val: '85.3 ℃' },
  { time: agoTime(126), code: 18, val: '3.65 V' },
  { time: agoTime(214), code: 65535, val: '--' },
  { time: agoTime(302), code: 7, val: '0.98 kΩ' },
  { time: agoTime(395), code: 0, val: '--' },
])
/** 编码 65535 / 0 不展示告警内容 */
const shownLogs = computed(() => logRows.value.filter((r) => r.code !== 0 && r.code !== 65535))

/* ---------- 中 01 · 柜体视图（SVG 分区 + 信息卡） ---------- */
type StageRow = { l: string; v: string }
/** 信息卡对应的子系统（点击卡片打开该子系统详情抽屉） */
type CabCardKey = 'bms' | 'pcs' | 'cool'
type StageCard = {
  key: CabCardKey
  x: number
  y: number
  title: string
  state: string
  rows: StageRow[]
  accent?: 'pv' | 'grid' | 'load'
  /** 柜体侧接线高度（对应分区中线：BMS 扫描屏 102 / PCS·液冷仓 229） */
  targetY: number
  /** HUD 角标 / 流光带主题色（异常态转红，见 card-frame.html 变体） */
  hud: 'blue' | 'amber' | 'green' | 'red'
}
/** 卡片 accent → HUD 主题色映射 */
const HUD_BY_ACCENT: Record<NonNullable<StageCard['accent']>, StageCard['hud']> = {
  grid: 'blue',
  pv: 'amber',
  load: 'green',
}
/* 信息卡尺寸与切角：整卡走切角外形，与 ov-box / ekpi 的切角语言统一 */
const CARD_W = 158
const CARD_H = 108
/* 切角 16px，与 card-frame.html clip-path 一致 */
const CARD_C = 16
const CARD_X_L = 8
const CARD_X_R = 534
/* 仅三张卡：左侧电池/PCS 上下分布，右侧温控垂直居中 */
/* 左卡两片：上下留大间隙（44px），连接线 mid 分别对齐 BMS / PCS 分区 */
const CARD_YS_L = [30, 182]
/* 右卡单片：中线对齐柜内液冷分区（218+34/2=235 → y=235-54） */
const CARD_Y_R = 181
/**
 * 柜体 → 卡片连接线：90° 折角走线（横 → 竖 → 横，在两端点水平中位转折），
 * 转角带 8px 小圆角（视觉保持直角），两端接近等高时退化为直线；
 * 水平行进方向自适应（sx）：柜体在右 / 卡片在左时同样产出规整的圆角拐弯
 */
const LINK_R = 8
const linkPath = (x0: number, y0: number, x1: number, y1: number) => {
  const mx = (x0 + x1) / 2
  const dy = y1 - y0
  if (Math.abs(dy) < 1) return `M${x0} ${y0} H${x1}`
  const sy = dy > 0 ? 1 : -1
  const sx = x1 > x0 ? 1 : -1
  const r = Math.min(LINK_R, Math.abs(dy) / 2, Math.abs(x1 - x0) / 2)
  return (
    `M${x0} ${y0} H${mx - sx * r}` +
    ` Q${mx} ${y0} ${mx} ${y0 + sy * r}` +
    ` V${y1 - sy * r}` +
    ` Q${mx} ${y1} ${mx + sx * r} ${y1}` +
    ` H${x1}`
  )
}
const abnormalText = computed(() => t('ess.stAbnormal'))
const isWarn = (s: string) => s === abnormalText.value

const stageCards = computed<StageCard[]>(() => {
  const d = viewed.value
  return [
    {
      key: 'bms',
      x: CARD_X_L,
      y: CARD_YS_L[0]!,
      title: t('ess.cardBms'),
      targetY: 102,
      state: t('ess.stNormal'),
      accent: 'grid',
      hud: HUD_BY_ACCENT.grid,
      rows: [
        { l: t('ess.rSoc'), v: `${d.soc.toFixed(1)}%` },
        { l: t('ess.soh'), v: `${d.soh.toFixed(1)}%` },
        { l: t('ess.rTotalV'), v: `${d.totalV.toFixed(1)} V` },
        { l: t('ess.rCellV'), v: `${d.cellMin.toFixed(2)} ~ ${d.cellMax.toFixed(2)} V` },
        { l: t('ess.rTDiff'), v: `${d.tDiff.toFixed(1)} ℃` },
      ],
    },
    {
      key: 'pcs',
      x: CARD_X_L,
      y: CARD_YS_L[1]!,
      title: t('ess.cardPcs'),
      targetY: 229,
      state: t('ess.stRun'),
      accent: 'pv',
      hud: HUD_BY_ACCENT.pv,
      rows: [
        { l: t('ess.rPower'), v: `${fmt1(Math.abs(d.power))} kW` },
        { l: t('ess.rAcV'), v: `${d.acV.toFixed(1)} V` },
        { l: t('ess.rDcV'), v: `${d.dcV.toFixed(1)} V` },
        { l: t('ess.rWorkMode'), v: workModeText.value },
        { l: t('ess.rModTemp'), v: `${d.modTemp.toFixed(1)} ℃` },
      ],
    },
    {
      key: 'cool',
      x: CARD_X_R,
      y: CARD_Y_R,
      title: t('ess.cardCool'),
      targetY: 229,
      state: t('ess.stNormal'),
      accent: 'load',
      hud: HUD_BY_ACCENT.load,
      rows: [
        { l: t('ess.rInT'), v: `${d.coolTi.toFixed(1)} ℃` },
        { l: t('ess.rOutT'), v: `${d.coolTo.toFixed(1)} ℃` },
        { l: t('ess.rInP'), v: `${d.coolPi.toFixed(2)} MPa` },
        { l: t('ess.rOutP'), v: `${d.coolPo.toFixed(2)} MPa` },
        { l: t('ess.rCoolMode'), v: d.coolSelf ? t('ess.coolSelf') : t('ess.coolForced') },
      ],
    },
  ]
})

/* ---------- 柜体信息卡详情抽屉：点击柜体两侧 BMS / PCS / 液冷信息卡打开，
   展示对应子系统全部数据（视觉对齐设备设置页的详情抽屉） ---------- */
const drawerOpen = ref(false)
const activeCard = ref<CabCardKey>('bms')

function openDetail(key: CabCardKey) {
  activeCard.value = key
  drawerOpen.value = true
}

interface DetailRow {
  label: string
  value: string
}

/** 按当前卡片动态生成抽屉标题、主读数与字段网格（行序与卡片一致，再补齐未上卡的字段） */
const detail = computed<{ title: string; sub: string; value: string; rows: DetailRow[] }>(() => {
  const d = viewed.value
  if (activeCard.value === 'pcs') {
    return {
      title: t('ess.cardPcs'),
      sub: t('ess.subPcs'),
      value: `${fmt1(Math.abs(d.power))} kW`,
      rows: [
        { label: t('ess.metaRatedP'), value: `${fmtN(d.ratedP)} kW` },
        { label: t('ess.metaRatedCap'), value: `${fmtN(d.ratedCap)} kVA` },
        { label: t('ess.rPower'), value: `${fmt1(d.power)} kW` },
        { label: t('ess.rReactiveP'), value: `${fmt1(d.reactive)} kvar` },
        { label: t('ess.rChgP'), value: `${fmt1(d.chgP)} kW` },
        { label: t('ess.rDchP'), value: `${fmt1(d.dchP)} kW` },
        { label: t('ess.rAcV'), value: `${d.acV.toFixed(1)} V` },
        { label: t('ess.rDcV'), value: `${d.dcV.toFixed(1)} V` },
        { label: t('ess.rWorkMode'), value: workModeText.value },
        { label: t('ess.rModTemp'), value: `${d.modTemp.toFixed(1)} ℃` },
      ],
    }
  }
  if (activeCard.value === 'cool') {
    return {
      title: t('ess.cardCool'),
      sub: t('ess.subCool'),
      value: `${d.coolTi.toFixed(1)} ℃`,
      rows: [
        { label: t('ess.rInT'), value: `${d.coolTi.toFixed(1)} ℃` },
        { label: t('ess.rOutT'), value: `${d.coolTo.toFixed(1)} ℃` },
        { label: t('ess.rInP'), value: `${d.coolPi.toFixed(2)} MPa` },
        { label: t('ess.rOutP'), value: `${d.coolPo.toFixed(2)} MPa` },
        { label: t('ess.rCoolMode'), value: d.coolSelf ? t('ess.coolSelf') : t('ess.coolForced') },
        { label: t('ess.rCoolComm'), value: d.link[3] ? t('ess.stNormal') : t('ess.stAbnormal') },
      ],
    }
  }
  return {
    title: t('ess.cardBms'),
    sub: t('ess.subBms'),
    value: `${d.soc.toFixed(1)} %`,
    rows: [
      { label: t('ess.rSoc'), value: `${d.soc.toFixed(1)} %` },
      { label: t('ess.soh'), value: `${d.soh.toFixed(1)} %` },
      { label: t('ess.rTotalV'), value: `${d.totalV.toFixed(1)} V` },
      { label: t('ess.cellMaxV'), value: `${d.cellMax.toFixed(2)} V` },
      { label: t('ess.cellMinV'), value: `${d.cellMin.toFixed(2)} V` },
      { label: t('ess.cellDiff'), value: `${(d.cellMax - d.cellMin).toFixed(2)} V` },
      { label: t('ess.rTDiff'), value: `${d.tDiff.toFixed(1)} ℃` },
      { label: t('ess.tempMax'), value: `${fmt1(d.tempMax)} ℃` },
      { label: t('ess.tempMid'), value: `${fmt1(d.tempMid)} ℃` },
      { label: t('ess.tempMin'), value: `${fmt1(d.tempMin)} ℃` },
      { label: t('ess.kpiCharge'), value: `${fmtN(d.charged)} kWh` },
      { label: t('ess.kpiDischarge'), value: `${fmtN(d.discharged)} kWh` },
      { label: t('ess.kpiRemain'), value: `${fmtN(d.remain)} kWh` },
    ],
  }
})

/** 顶部总览条：5 个独立盒子，值文字按语义配色（青/绿/琥珀/灰） */
const overallItems = computed(() => {
  const d = viewed.value
  return [
    {
      label: t('ess.ovState'),
      value: runStateText.value,
      /* 充电琥珀 / 放电青 / 待机灰 */
      cls: d.workMode === 'grid-chg' ? 'ov-amber' : d.workMode === 'grid-dch' ? 'ov-cyan' : 'ov-slate',
    },
    {
      label: t('ess.ovTemp'),
      value: `${fmt1(d.temp)} ℃`,
      /* ≥42 ℃ 转琥珀提示（与信息卡告警阈值一致） */
      cls: d.temp >= 42 ? 'ov-amber' : 'ov-green',
    },
    { label: t('ess.ovHum'), value: `${d.hum} %RH`, cls: 'ov-cyan' },
    {
      label: t('ess.ovGrid'),
      value: d.onGrid ? t('ess.gridOn') : t('ess.gridOff'),
      cls: d.onGrid ? 'ov-green' : 'ov-amber',
    },
    {
      label: t('ess.ovPq'),
      value: `${fmt1(Math.abs(d.power))} kW / ${fmt1(Math.abs(d.reactive))} kvar`,
      cls: 'ov-text',
    },
  ]
})

/* ---------- 中 02 · 实时功率曲线（近 1 小时，每分钟一点） ---------- */
const CURVE_POINTS = 61
function seedCurve(base: number): number[] {
  return Array.from({ length: CURVE_POINTS }, (_, i) => {
    const wave = Math.sin(i * 0.35) * base * 0.18
    return Math.max(0, Math.round((base * 0.8 + wave + rand(-2, 2)) * 10) / 10)
  })
}
const curveData = ref<number[]>(seedCurve(BASE.power))
const powerNow = computed(() => curveData.value.at(-1) ?? 0)
const powerPeak = computed(() => Math.max(...curveData.value, viewed.value.peak))
/** 实时无功曲线（kvar）：围绕当前无功小幅波动（可正可负，感性与容性） */
function seedReactive(base: number): number[] {
  return Array.from({ length: CURVE_POINTS }, (_, i) => {
    const wave = Math.sin(i * 0.28 + 1.2) * Math.abs(base) * 0.25
    return Math.round((base + wave + rand(-0.8, 0.8)) * 10) / 10
  })
}
const curveReactive = ref<number[]>(seedReactive(BASE.reactive))
const reactiveNow = computed(() => curveReactive.value.at(-1) ?? 0)

/** 时:分:秒（两位补零） */
function fmtHMS(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

const curveOption = computed(() => {
  const p = chartPalette.value
  const peak = powerPeak.value
  const yMax = Math.max(60, Math.ceil((peak * 1.25) / 50) * 50)
  /* 无功可负（容性），轴下限按无功序列最低值留 20% 余量并取 5 的倍数 */
  const rMin = Math.min(...curveReactive.value, viewed.value.reactive, 0)
  const yMin = rMin < 0 ? Math.floor((rMin * 1.2) / 5) * 5 : 0
  /* x 轴按当前时钟回推的具体时分秒：最近 1 小时每分钟一点（对齐整分，与实时推送的滑动窗口一致） */
  const nowMin = Math.floor(Date.now() / 60000) * 60000
  return {
    /* 调色板对齐系列顺序：tooltip / 图例标记色与 HTML 图例一致（仅设 lineStyle 时主色会落回默认色板） */
    color: [p.cyan, p.amber],
    grid: { left: 6, right: 10, top: 10, bottom: 18 },
    tooltip: {
      trigger: 'axis',
      backgroundColor: p.tooltipBg,
      borderColor: p.tooltipBorder,
      textStyle: { color: p.tooltipText, fontSize: 12 },
      /* 数值统一保留两位小数 */
      valueFormatter: (value: number | string) => Number(value).toFixed(2),
    },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: curveData.value.map((_, i) =>
        fmtHMS(new Date(nowMin - (CURVE_POINTS - 1 - i) * 60000)),
      ),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: p.label, fontSize: 10, interval: 14 },
    },
    yAxis: {
      type: 'value',
      max: yMax,
      min: yMin,
      axisLabel: { show: false },
      splitLine: { lineStyle: { color: p.grid, type: 'dashed' } },
    },
    series: [
      {
        name: t('ess.curveLegend'),
        type: 'line',
        data: [...curveData.value],
        symbol: 'none',
        lineStyle: { color: p.cyan, width: 2 },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: withAlpha(p.cyan, 0.28) },
              { offset: 1, color: withAlpha(p.cyan, 0) },
            ],
          },
        },
      },
      {
        name: t('ess.curveLegendQ'),
        type: 'line',
        data: [...curveReactive.value],
        symbol: 'none',
        lineStyle: { color: p.amber, width: 1.6 },
      },
    ],
  }
})

/* ---------- 右 03 · 电芯运行参数 ---------- */
const tempMarkPct = computed(() => clamp((viewed.value.tempMax / 60) * 100, 0, 100).toFixed(0))

/* ---------- 右 04 · 功率/温度双轴趋势（近 10 小时，ECharts） ---------- */
const trendBasePw = [62, 78, 96, 132, 148, 136, 118, 104, 92, 86]
const trendBaseTemp = [37.2, 37.8, 38.4, 39.1, 39.8, 40.6, 41.2, 41.8, 42.1, 41.6]
const trendLabels = Array.from({ length: 11 }, (_, i) => `${String(8 + i).padStart(2, '0')}:00`)

/* 画布配色随主题切换（ECharts 无法消费 CSS 变量，见 utils/chart-theme.ts） */
const trendOption = computed(() => {
  const p = chartPalette.value
  return {
    /* 调色板对齐系列顺序：tooltip 标记色与图例色块（青功率/琥珀温度）一致 */
    color: [p.cyan, p.amber],
    grid: { left: 6, right: 10, top: 12, bottom: 22 },
    tooltip: {
      trigger: 'axis',
      backgroundColor: p.tooltipBg,
      borderColor: p.tooltipBorder,
      textStyle: { color: p.tooltipText, fontSize: 12 },
    },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: trendLabels,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: p.label, fontSize: 10, interval: 1 },
    },
    yAxis: [
      {
        type: 'value',
        max: 200,
        axisLabel: { show: false },
        splitLine: { lineStyle: { color: p.grid, type: 'dashed' } },
      },
      { type: 'value', max: 60, show: false },
    ],
    series: [
      {
        name: t('ess.trendLegendPower'),
        type: 'line',
        data: [...trendBasePw, Math.round(viewed.value.power)],
        symbol: 'none',
        lineStyle: { color: p.cyan, width: 2.2 },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: withAlpha(p.cyan, 0.3) },
              { offset: 1, color: withAlpha(p.cyan, 0) },
            ],
          },
        },
      },
      {
        name: t('ess.trendLegendTemp'),
        type: 'line',
        yAxisIndex: 1,
        data: [...trendBaseTemp, Math.round(viewed.value.tempMax * 10) / 10],
        symbol: 'none',
        lineStyle: { color: p.amber, width: 1.8, type: 'dashed' },
      },
    ],
  }
})

/* ---------- 实时轻微波动（演示动效；待机柜体静止） ---------- */
let liveTimer = -1
function startLive() {
  if (liveTimer < 0) {
    liveTimer = window.setInterval(() => {
      const d = viewed.value
      if (d.workMode !== 'standby') {
        d.power = clamp(d.power + rand(-2.2, 2.2), 8, 220)
        derivePower(d)
        /* 无功随之小幅波动（±0.6 kvar），保持感性/容性方向稳定 */
        d.reactive = clamp(d.reactive + rand(-0.6, 0.6), -30, 60)
        d.temp = clamp(d.temp + rand(-0.2, 0.2), 28, 48)
        d.tempMax = clamp(d.tempMax + rand(-0.2, 0.2), 30, 50)
        d.tempMin = clamp(d.tempMin + rand(-0.2, 0.2), 24, d.tempMax - 1)
        d.tempMid = (d.tempMax + d.tempMin) / 2
      }
      curveData.value = [...curveData.value.slice(1), d.power]
      curveReactive.value = [...curveReactive.value.slice(1), d.reactive]
    }, 2600)
  }
}
function stopLive() {
  window.clearInterval(liveTimer)
  liveTimer = -1
}

/* ---------- 生命周期：绑定 + 动效启停 ---------- */
onMounted(() => {
  bindFromRoute()
  startLive()
})
onActivated(() => {
  bindFromRoute()
  startLive()
})
onDeactivated(stopLive)
onUnmounted(() => {
  stopLive()
})
</script>

<template>
  <div class="ess-root">
    <!-- SVG 文本悬浮提示浮层（Teleport 到 body，单例） -->
    <SvgTipHost />
    <!-- 顶部工具条：返回 / 柜体切换 / BMS 状态（全局顶栏与 EMS 保持同一，仅名称不同） -->
    <div class="ess-toolbar">
      <button type="button" class="back-btn" @click="backToEms">
        <b>←</b> {{ t('ess.back') }}
      </button>
      <span class="vline"></span>
      <label class="cab-select"
        >{{ t('ess.curCabinet') }}
        <el-select
          v-model="viewedCode"
          class="cab-select__box"
          :aria-label="t('ess.curCabinet')"
          @change="onCabSelect"
        >
          <el-option
            v-for="(c, code) in CODES"
            :key="code"
            :value="c"
            :label="`${c}-01# · ${MOCK_DEVICES[idFor(c) - 1]?.name ?? c}`"
          />
        </el-select>
      </label>
      <div class="sysbar">
        <span class="pulse"></span>{{ t('ess.bmsLabel') }} <b>{{ t('ess.bmsOk') }}</b>
      </div>
    </div>

    <!-- 三栏主体 -->
    <main class="ess-main">
      <!-- 左栏 -->
      <aside class="column column--left">
        <div class="panel">
          <div class="panel__head">
            <div class="panel__title">
              <h3>{{ devName }}</h3>
              <em>{{ devType }}</em>
            </div>
            <span class="badge" :class="{ warn: devStatus !== 'online' }">
              <i></i><span>{{ t(`status.${devStatus}`) }}</span>
            </span>
          </div>
          <div class="panel__body">
            <div class="kv-rows">
              <div class="kv-row">
                <span>{{ t('ess.metaRatedP') }}</span><b>{{ fmtN(viewed.ratedP) }} kW</b>
              </div>
              <div class="kv-row">
                <span>{{ t('ess.metaRatedCap') }}</span><b>{{ fmtN(viewed.ratedCap) }} kVA</b>
              </div>
              <div class="kv-row">
                <span>{{ t('ess.metaCode') }}</span><b>{{ viewed.code }}</b>
              </div>
            </div>
            <!-- <div class="mode-switch">
              <span>{{ t('ess.modeLabel') }}</span>
              <div class="mode-btns">
                <button
                  v-for="m in ['self', 'peak', 'demand']"
                  :key="m"
                  type="button"
                  :class="{ active: m === 'self' ? viewed.workMode === 'standby' : m === 'peak' ? viewed.workMode === 'grid-chg' : viewed.workMode === 'grid-dch' }"
                  @click="setMode(m)"
                >
                  {{ t(`ess.mode${m.charAt(0).toUpperCase()}${m.slice(1)}`) }}
                </button>
              </div>
            </div> -->
          </div>
        </div>

        <div class="panel panel--soc">
          <div class="panel__head">
            <div class="panel__title">
              <h3>{{ t('ess.socTitle') }}</h3>
              <em>{{ t('ess.socSubEn') }}</em>
            </div>
            <EllipsisTip class="panel__hint">{{ t('ess.socSub') }}</EllipsisTip>
          </div>
          <div class="panel__body">
            <div class="soc-wrap">
              <!-- 竖式电池：百分比数值居最上方，10 格电芯自下而上点亮，颜色随电量分段（<10% 红 / 10–80% 琥珀 / >80% 绿） -->
              <div class="soc-batt" :class="`soc-batt--${socLevel}`">
                <div class="soc-batt__val">{{ viewed.soc.toFixed(1) }}<i>%</i></div>
                <svg class="soc-batt__svg" viewBox="0 0 48 104">
                  <rect class="soc-batt__cap" x="16" y="0.75" width="16" height="5.5" rx="2" />
                  <rect class="soc-batt__shell" x="1.5" y="7" width="45" height="95.5" rx="6" />
                  <rect
                    v-for="i in 10"
                    :key="i"
                    class="soc-batt__cell"
                    :class="{ 'is-on': socCell >= i, 'is-part': socCell < i && socCell > i - 1 }"
                    x="6.5"
                    :y="cellY(i)"
                    width="35"
                    height="7"
                    rx="1.8"
                  />
                </svg>
              </div>
              <div class="soc-side">
                <!-- 充放电状态描述：方向箭头 + 状态文案 + 实时功率（色随工作模式） -->
                <div class="soc-state" :class="`soc-state--${viewed.workMode}`">
                  <i class="soc-state__arrow" aria-hidden="true">
                    <svg viewBox="0 0 12 12">
                      <path v-if="viewed.workMode === 'grid-chg'" d="M6 10V2M2.6 5.4 6 2l3.4 3.4" />
                      <path
                        v-else-if="viewed.workMode === 'grid-dch'"
                        d="M6 2v8M2.6 6.6 6 10l3.4-3.4"
                      />
                      <path v-else d="M2.5 6h7" />
                    </svg>
                  </i>
                  <span>{{ runStateText }}</span>
                  <b v-if="runPower > 0">{{ fmt1(runPower) }} kW</b>
                </div>
                <div>
                  <span>{{ t('ess.soh') }}</span
                  ><b class="g">{{ viewed.soh.toFixed(1) }}%</b>
                </div>
                <div>
                  <span>{{ t('ess.remainCap') }}</span
                  ><b>{{ fmtN(viewed.remain) }} kWh</b>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="panel">
          <div class="panel__head">
            <div class="panel__title">
              <h3>{{ t('ess.energyTitle') }}</h3>
              <em>{{ t('ess.energySubEn') }}</em>
            </div>
            <EllipsisTip class="panel__hint">{{ t('ess.energyHint') }}</EllipsisTip>
          </div>
          <div class="panel__body">
            <div class="ov-strip ov-strip--kpi3">
              <div class="ov-box">
                <EllipsisTip>{{ t('ess.kpiCharge') }}</EllipsisTip>
                <EllipsisTip tag="b" class="ov-amber">{{ fmtN(viewed.charged) }}<i>kWh</i></EllipsisTip>
              </div>
              <div class="ov-box">
                <EllipsisTip>{{ t('ess.kpiDischarge') }}</EllipsisTip>
                <EllipsisTip tag="b" class="ov-cyan">{{ fmtN(viewed.discharged) }}<i>kWh</i></EllipsisTip>
              </div>
              <div class="ov-box">
                <EllipsisTip>{{ t('ess.kpiRemain') }}</EllipsisTip>
                <EllipsisTip tag="b" class="ov-green">{{ fmtN(viewed.remain) }}<i>kWh</i></EllipsisTip>
              </div>
            </div>
            <EChart class="trend-svg" :option="energyOption" />
            <div class="trend-legend">
              <span
                ><i :style="{ background: chartPalette.amber }"></i>{{ t('ess.kpiCharge') }}</span
              >
              <span
                ><i :style="{ background: chartPalette.cyan }"></i>{{ t('ess.kpiDischarge') }}</span
              >
              <span
                ><i :style="{ background: chartPalette.green }"></i>{{ t('ess.kpiRemain') }}</span
              >
            </div>
          </div>
        </div>
      </aside>

      <!-- ---------- 中栏 ---------- -->
      <section class="column column--center">
        <div class="panel">
          <div class="panel__head">
            <div class="panel__title">
              <span class="panel__ord">01</span>
              <h3>{{ t('ess.cabTitle', { no: viewed.cabNo }) }}</h3>
              <em>{{ t('ess.flowEn') }}</em>
            </div>
            <EllipsisTip class="panel__hint">{{ t('ess.cabOkHint') }}</EllipsisTip>
          </div>
          <div class="panel__body">
            <!-- 顶部总览条：5 个独立盒子，值文字按语义配色；多语言超宽自动省略 + 悬浮提示 -->
            <div class="ov-strip">
              <div v-for="item in overallItems" :key="item.label" class="ov-box">
                <EllipsisTip>{{ item.label }}</EllipsisTip>
                <EllipsisTip tag="b" :class="item.cls">{{ item.value }}</EllipsisTip>
              </div>
            </div>
            <svg
              class="flow-svg"
              viewBox="0 0 700 320"
              preserveAspectRatio="xMidYMid meet"
              aria-label="储能柜体视图"
            >
              <defs>
                <marker id="arw" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
                  <path class="flow-arrow" d="M0 0 L6 3 L0 6 Z" opacity=".8" />
                </marker>
              </defs>

              <!-- 储能柜主体：盒语言 1:1 对齐 EMS 能源柜 CabinetCard（切角机身/状态顶线/LED/扫描屏/模组格/侧板） -->
              <g class="ess-cab" :class="cabSkin">
                <!-- 渐变/图案随柜体自带：状态色相关停靠点经 CSS 变量 --cab-c 随充/放/待机换肤 -->
                <defs>
                  <!-- 机身暗色三段渐变（EMS .cab__body 158deg） -->
                  <linearGradient id="cabBody" x1="0" y1="0" x2="0.38" y2="0.93">
                    <stop offset="0" stop-color="#173650" />
                    <stop offset="0.42" stop-color="#0d2034" />
                    <stop offset="1" stop-color="#091727" />
                  </linearGradient>
                  <!-- 状态色顶线：向右渐隐（EMS .cab__body::before 72%）；水平线零高包围盒，须用 userSpaceOnUse -->
                  <linearGradient id="cabTop" gradientUnits="userSpaceOnUse" x1="278" y1="57" x2="408" y2="57">
                    <stop offset="0" class="cab-top-a" />
                    <stop offset="0.72" class="cab-top-b" />
                  </linearGradient>
                  <!-- BMS 扫描屏暗底（EMS .cab__screen） -->
                  <linearGradient id="cabScreen" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stop-color="#06131f" />
                    <stop offset="1" stop-color="#081c28" />
                  </linearGradient>
                  <!-- 扫描线纹理（EMS .cab__screen::after 3+1px） -->
                  <pattern id="cabScan" width="4" height="4" patternUnits="userSpaceOnUse">
                    <rect width="4" height="1" fill="rgba(53, 224, 208, 0.05)" />
                  </pattern>
                  <!-- 3D 侧板厚度渐变（EMS .cab__side） -->
                  <linearGradient id="cabSide" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0" stop-color="#0a1a2b" />
                    <stop offset="1" stop-color="#06111e" />
                  </linearGradient>
                </defs>

                <!-- 3D 侧板：右后侧斜切厚度（对齐 EMS skewY(-28deg)） -->
                <path class="cab-side" d="M422 68 L432 62.7 V264.7 L422 270 Z" />
                <!-- 机身：右上/左下切角 + 暗色渐变 + 落影 -->
                <path class="cab-body" d="M278 56 H408 L422 70 V282 H292 L278 268 Z" />
                <!-- 状态色顶线（充=琥珀 / 放=青 / 待机=蓝灰） -->
                <path class="cab-topline" d="M278 57 H408" />

                <!-- 顶部铭牌：LED 呼吸灯 + 运行状态（EMS .cab__top 同款布局；柜名与面板标题重复故不重复展示） -->
                <circle class="cab-led" cx="290" cy="70" r="3.5" />
                <FitSvgText
                  class="cab-state"
                  :x="412"
                  :y="73.5"
                  :max="124"
                  anchor="end"
                  :text="runStateText"
                />

                <!-- BMS 扫描屏：SOC 辉光大数 + 电量液位柱（EMS .cab__screen） -->
                <g class="cab-screen">
                  <rect class="cab-screen__bg" x="288" y="82" width="124" height="40" />
                  <rect class="cab-screen__scan" x="288" y="82" width="124" height="40" />
                  <FitSvgText
                    class="cab-screen__label"
                    :x="294"
                    :y="93"
                    :max="92"
                    :text="t('ess.zoneBms')"
                  />
                  <text class="cab-screen__val" x="294" y="114">
                    {{ viewed.soc.toFixed(1) }}<tspan class="cab-screen__unit">%</tspan>
                    <tspan class="cab-screen__tag" dx="7">SOC</tspan>
                  </text>
                  <rect class="cab-gauge__cap" x="395" y="87.5" width="7" height="2.5" rx="1" />
                  <rect class="cab-gauge__frame" x="391" y="90" width="15" height="24" rx="2" />
                  <rect
                    class="cab-gauge__fill"
                    x="393"
                    :y="112 - (20 * viewed.soc) / 100"
                    width="11"
                    :height="(20 * viewed.soc) / 100"
                    rx="1"
                  />
                </g>

                <!-- 电池模组区：8 模组在位状态（在位=状态色发光格，离位=虚线灰格） -->
                <FitSvgText
                  class="cab-zone"
                  :x="288"
                  :y="134"
                  :max="110"
                  :text="t('ess.zoneCells')"
                />
                <g
                  v-for="(ok, i) in viewed.cellsOk"
                  :key="i"
                  :class="ok ? 'cab-cell cab-cell--on' : 'cab-cell cab-cell--off'"
                >
                  <rect
                    :x="289 + (i % 4) * 32"
                    :y="141 + Math.floor(i / 4) * 30"
                    width="26"
                    height="26"
                    rx="1"
                  />
                  <rect
                    v-if="ok"
                    class="cab-cell__bar"
                    :x="289 + (i % 4) * 32"
                    :y="141 + Math.floor(i / 4) * 30"
                    width="26"
                    height="3"
                  />
                  <text
                    :x="289 + (i % 4) * 32 + 13"
                    :y="141 + Math.floor(i / 4) * 30 + 17"
                    text-anchor="middle"
                  >
                    {{ String(i + 1).padStart(2, '0') }}
                  </text>
                </g>

                <!-- PCS / 液冷仓：暗色沉槽 + 状态色数值（EMS .cab__meter 同系） -->
                <g class="cab-bay">
                  <rect x="288" y="210" width="58" height="38" />
                  <FitSvgText class="bay-label" :x="294" :y="223" :max="46" :text="t('ess.zonePcs')" />
                  <FitSvgText
                    class="bay-val"
                    :x="294"
                    :y="240"
                    :max="46"
                    :text="`${fmt1(Math.abs(viewed.power))} kW`"
                  />
                </g>
                <g class="cab-bay">
                  <rect x="354" y="210" width="58" height="38" />
                  <FitSvgText class="bay-label" :x="360" :y="223" :max="46" :text="t('ess.zoneCool')" />
                  <FitSvgText
                    class="bay-val bay-val--txt"
                    :x="360"
                    :y="240"
                    :max="46"
                    :text="viewed.coolSelf ? t('ess.coolSelf') : t('ess.coolForced')"
                  />
                </g>

                <!-- 柜底铭牌：柜体编号 + 容量（EMS .cab__foot） -->
                <text class="cab-foot__code" x="288" y="269">{{ viewed.code }}</text>
                <text class="cab-foot__cap" x="412" y="269" text-anchor="end">
                  {{ fmtN(viewed.capKwh) }} kWh
                </text>
              </g>

              <!-- 信息卡：切角外形 + 分层文字（标题/状态/标签/数值），与页面盒子风格统一 -->
              <template v-for="card in stageCards" :key="card.title">
                <!-- 连接线：90° 折角（横→竖→横），实线底槽 + 流动虚线（青色） -->
                <!-- 数据流统一由柜体 → 各信息卡：路径起点在柜体侧（带发光端口点），箭头（marker-end）与虚线流向都指向卡片 -->
                <template v-if="card.x < 200">
                  <circle class="flow-port" cx="274" :cy="card.targetY" r="2.4" />
                  <path
                    class="flow-track"
                    :d="linkPath(274, card.targetY, card.x + CARD_W, card.y + 28)"
                    stroke-width="1.6"
                  />
                  <path
                    class="flow-line flow-line--slow flow-line--load"
                    :d="linkPath(274, card.targetY, card.x + CARD_W, card.y + 28)"
                    marker-end="url(#arw)"
                  />
                </template>
                <template v-else>
                  <!-- 右侧起点让出柜体 3D 侧板（侧板右缘 432），终点贴齐卡片左缘 -->
                  <circle class="flow-port" cx="434" :cy="card.targetY" r="2.4" />
                  <path
                    class="flow-track"
                    :d="linkPath(434, card.targetY, card.x, card.y + 28)"
                    stroke-width="1.6"
                  />
                  <path
                    class="flow-line flow-line--slow flow-line--load"
                    :d="linkPath(434, card.targetY, card.x, card.y + 28)"
                    marker-end="url(#arw)"
                  />
                </template>
                <!-- 整卡可点击：点击打开该子系统详情抽屉；透明热区兜底覆盖整卡（含 CardFrame
                    空白处），hover / 聚焦提亮提示可点击，Enter / Space 键盘可达 -->
                <g
                  class="flow-card"
                  role="button"
                  tabindex="0"
                  :aria-label="`${card.title} · ${t('ess.viewDetail')}`"
                  @click="openDetail(card.key)"
                  @keydown.enter.prevent="openDetail(card.key)"
                  @keydown.space.prevent="openDetail(card.key)"
                >
                  <rect
                    class="flow-card__hit"
                    :x="card.x"
                    :y="card.y"
                    :width="CARD_W"
                    :height="CARD_H"
                  />
                  <!-- 卡片盒装饰：公共组件 CardFrame（切角/渐变底/电路纹理/HUD 角标/流光带） -->
                  <CardFrame
                    :x="card.x"
                    :y="card.y"
                    :w="CARD_W"
                    :h="CARD_H"
                    :c="CARD_C"
                    :hud="card.hud"
                    :warn="isWarn(card.state)"
                  />
                  <g class="flow-node">
                    <rect
                      v-if="card.accent"
                      class="flow-node__bar"
                      :class="`flow-node__bar--${card.accent}`"
                      :x="card.x"
                      :y="card.y"
                      width="3"
                      :height="CARD_H - CARD_C"
                    />
                    <!-- 标题行 -->
                    <FitSvgText
                      class="flow-card__title"
                      :x="card.x + 11"
                      :y="card.y + 21"
                      :max="88"
                      :text="card.title"
                    />
                    <FitSvgText
                      class="flow-card__state"
                      :class="{ 'flow-card__state--warn': isWarn(card.state) }"
                      :x="card.x + CARD_W - 11"
                      :y="card.y + 21"
                      :max="48"
                      anchor="end"
                      :text="card.state"
                    />
                    <path
                      class="flow-card__rule"
                      :d="`M${card.x + 11} ${card.y + 29} H${card.x + CARD_W - 11}`"
                    />
                    <!-- 数据行：标签左对齐、数值右对齐并提亮加粗 -->
                    <template v-for="(row, ri) in card.rows" :key="row.l">
                      <FitSvgText
                        class="flow-card__label"
                        :x="card.x + 11"
                        :y="card.y + 43 + ri * 14"
                        :max="76"
                        :text="row.l"
                      />
                      <FitSvgText
                        class="flow-card__value"
                        :x="card.x + CARD_W - 11"
                        :y="card.y + 43 + ri * 14"
                        :max="60"
                        anchor="end"
                        :text="row.v"
                      />
                    </template>
                  </g>
                </g>
              </template>
            </svg>
          </div>
        </div>

        <div class="panel">
          <div class="panel__head">
            <div class="panel__title">
              <span class="panel__ord">02</span>
              <h3>{{ t('ess.curveTitle') }}</h3>
              <em>{{ t('ess.curveEn') }}</em>
            </div>
            <EllipsisTip class="panel__hint">{{ t('ess.curveHint') }}</EllipsisTip>
          </div>
          <div class="panel__body">
            <div class="trend-legend">
              <span><i :style="{ background: chartPalette.cyan }"></i>{{ t('ess.curveLegend') }}</span>
              <span>{{ t('ess.curveNow') }} {{ fmt2(powerNow) }} kW</span>
              <span><i :style="{ background: chartPalette.amber }"></i>{{ t('ess.curveLegendQ') }}</span>
              <span>{{ t('ess.curveNow') }} {{ fmt2(reactiveNow) }} kvar</span>
              <span>{{ t('ess.curvePeak') }} {{ fmt2(powerPeak) }} kW</span>
            </div>
            <EChart class="trend-svg" :option="curveOption" />
          </div>
        </div>
      </section>

      <!-- ---------- 右栏 ---------- -->
      <aside class="column column--right">
        <div class="panel">
          <div class="panel__head">
            <div class="panel__title">
              <span class="panel__ord">03</span>
              <h3>{{ t('ess.cellTitle') }}</h3>
              <em>{{ t('ess.cellEn') }}</em>
            </div>
            <EllipsisTip class="panel__hint">{{ t('ess.cellHint') }}</EllipsisTip>
          </div>
          <div class="panel__body">
            <div class="param-grid">
              <div class="param">
                <span>{{ t('ess.cellMaxV') }}</span
                ><b>{{ viewed.cellMax.toFixed(2) }}<em>V</em></b>
              </div>
              <div class="param">
                <span>{{ t('ess.cellMinV') }}</span
                ><b>{{ viewed.cellMin.toFixed(2) }}<em>V</em></b>
              </div>
              <div class="param">
                <span>{{ t('ess.tempMax') }}</span
                ><b>{{ fmt1(viewed.tempMax) }}<em>°C</em></b>
              </div>
              <div class="param">
                <span>{{ t('ess.tempMin') }}</span
                ><b>{{ fmt1(viewed.tempMin) }}<em>°C</em></b>
              </div>
              <div class="param">
                <span>{{ t('ess.cellDiffTemp') }}</span
                ><b>{{ fmt1(viewed.tDiff) }}<em>°C</em></b>
              </div>
              <div class="param">
                <span>{{ t('ess.cellDiff') }}</span
                ><b>{{ (viewed.cellMax - viewed.cellMin).toFixed(2) }}<em>V</em></b>
              </div>
            </div>
            <div class="temp-bar">
              <div class="temp-bar__top">
                <span>{{ t('ess.tempRangeLabel') }}</span>
                <b>{{ fmt1(viewed.tempMin) }} — {{ fmt1(viewed.tempMax) }} °C</b>
              </div>
              <div class="temp-bar__track">
                <i class="temp-bar__mark" :style="{ left: tempMarkPct + '%' }"></i>
              </div>
            </div>
          </div>
        </div>

        <div class="panel">
          <div class="panel__head">
            <div class="panel__title">
              <span class="panel__ord">04</span>
              <h3>{{ t('ess.trendTitle') }}</h3>
              <em>{{ t('ess.trendEn') }}</em>
            </div>
            <EllipsisTip class="panel__hint">{{ t('ess.trendHint') }}</EllipsisTip>
          </div>
          <div class="panel__body">
            <div class="trend-legend">
              <span><i :style="{ background: chartPalette.cyan }"></i>{{ t('ess.trendLegendPower') }}</span>
              <span><i :style="{ background: chartPalette.amber }"></i>{{ t('ess.trendLegendTemp') }}</span>
            </div>
            <EChart class="trend-svg" :option="trendOption" />
          </div>
        </div>

        <div class="panel">
          <div class="panel__head">
            <div class="panel__title">
              <span class="panel__ord">05</span>
              <h3>{{ t('ess.logTitle') }}</h3>
              <em>{{ t('ess.logEn') }}</em>
            </div>
            <EllipsisTip class="panel__hint">{{ t('ess.logHint') }}</EllipsisTip>
          </div>
          <div class="panel__body" style="padding-top: 4px; padding-bottom: 6px">
            <div class="log-scroll">
              <table class="log-table">
                <thead>
                  <tr>
                    <th style="width: 150px">{{ t('ess.logTime') }}</th>
                    <th style="width: 96px">{{ t('ess.logCode') }}</th>
                    <th>{{ t('ess.logVal') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <!-- 故障编码 65535（0xFFFF 无效数据）/ 0（无故障）非真实告警，不展示 -->
                  <tr v-for="(row, i) in shownLogs" :key="row.time + String(i)">
                    <td>{{ row.time }}</td>
                    <td>{{ row.code }}</td>
                    <td>{{ row.val }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </aside>
    </main>

    <!-- ---------- 柜体信息卡详情抽屉：展示点击子系统（BMS / PCS / 液冷）的全部数据 ---------- -->
    <el-drawer
      v-model="drawerOpen"
      direction="rtl"
      size="380px"
      class="ess-drawer"
      :show-close="true"
      append-to-body
    >
      <template #header>
        <div class="ess-drawer__head">
          <h2>{{ detail.title }}</h2>
          <em>{{ detail.sub }}</em>
        </div>
      </template>
      <div class="ess-drawer__body">
        <div class="ess-drawer__value">{{ detail.value }}</div>
        <div class="ess-dgrid">
          <div v-for="row in detail.rows" :key="row.label">
            <label>{{ row.label }}</label>
            <b>{{ row.value }}</b>
          </div>
        </div>
      </div>
    </el-drawer>
  </div>
</template>
