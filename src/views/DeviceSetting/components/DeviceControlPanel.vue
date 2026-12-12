<script setup lang="ts">
/**
 * 设备控制面板（设备设置页「设备控制」Tab 内容）
 *
 * 布局参考 scheme-c：PCS / 电池 / 温控三张不等宽卡片（5 / 4 / 3 列，三卡常驻，
 * 缺数据的子系统照常展示「—」，高度固定不随页面拉伸）+ 底部「最近操作 / 快捷控制」
 * 通栏（高度自适应，拉伸占满剩余空间）；点击卡片右上角详情按钮弹出 Element Plus 抽屉，
 * 展示该卡片全部详细数据与对应的控制按钮。
 * 实时数据：单一 websocket 连接（/ws/coreData，绑定柜体后直连该柜体从机 IP、未绑定时经
 * vite 代理转发，见 utils/cabinet.ts），推送点位帧
 * [{ address, val }, ...]，按点表《ModbusSlave点位设计v1.0.xlsx》「核心读取点位」映射到
 * PCS / 电池 / 温控三卡片展示；特殊值（枚举状态、65535 无效值）经 POINT_ENUMS 字典 + i18n 渲染。
 * 控制指令已对接 c_hub HTTP 接口（api/deviceControl，全 Query 传参）：下发中按钮图标转圈、
 * 其余控制按钮禁用，成功才更新点亮状态，失败不改变状态（点亮复原）；最近操作不再本地造
 * 记录，打开 / 激活页面、指令下发成功、手自动切换与切换语言后统一拉取 /find/event 后端事件。
 *
 * PCS 主卡片功率实时曲线 EChart：打开 / 激活时经 getPcsCurveHistory 整量回填历史（有功
 * addr_key 2062、无功 2063，秒级时间戳 ×1000），随后 websocket 推送按约 1s 一点继续追加
 * （有功 addr2 / 无功 addr12）；两条序列各保留最多 36000 点（秒级 ≈ 10 小时），仅内存保存。
 * 曲线以 sampling: 'lttb' 抽样让 ECharts 自动适配全量数据渲染。
 */
import {
  computed,
  onActivated,
  onDeactivated,
  onMounted,
  onUnmounted,
  reactive,
  ref,
  shallowRef,
  triggerRef,
  watch,
} from 'vue'
import type { CSSProperties, ShallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { chartPalette, withAlpha } from '@/utils/chart-theme'
import { cabinetWsUrl } from '@/utils/cabinet'
import { createSocket, type SocketClient } from '@/utils/websocket'
import type { DeviceItem } from '@/api/test'
import {
  ADDRESS_MAP,
  CONTROL_WS_URL,
  EVENT_ENUMS,
  EVENT_VALUE_ENUMS,
  INVALID_VAL,
  POINT_ENUMS,
  getEventRecords,
  getPcsCurveHistory,
  setBcuReset,
  setBcuSwitch,
  setPcsActivePower,
  setPcsMode,
  setPcsReset,
  setPcsStart,
  setTmsMode,
  type BatteryStatus,
  type CoreDataFrame,
  type PcsCurvePoint,
  type PcsStatus,
  type SecEvent,
  type TctrlStatus,
} from '@/api/deviceControl'

import EChart from '@/components/EChart.vue'

const props = defineProps<{
  /** 当前选中设备（来自 store，刷新后由缓存恢复；null = 从未选择且无缓存，展示引导空态） */
  device: DeviceItem | null
  /** 手动控制开关：开启后才允许下发控制指令；自动控制（默认）时全部控制按钮禁用 */
  manualControl?: boolean
}>()

const router = useRouter()
const { t, locale } = useI18n()

/* ---------- 实时状态（websocket /coreData 推送，点位映射见 api/deviceControl） ---------- */

const pcs = ref<PcsStatus>({
  rated_power: null,
  power: null,
  voltage_a: null,
  voltage_b: null,
  voltage_c: null,
  current_a: null,
  current_b: null,
  current_c: null,
  reactive_power: null,
  temperature: null,
  frequency: null,
  grid_state: null,
  charge_state: null,
  run_state: null,
  target_power: null,
})
const bat = ref<BatteryStatus>({
  soc: null,
  soh: null,
  charge_cur_limit: null,
  discharge_cur_limit: null,
  dc_voltage: null,
  cluster_voltage: null,
  dc_current: null,
  hvbox_max_temp: null,
  precharge_status: null,
  system_status: null,
  max_cell_voltage: null,
  min_cell_voltage: null,
  avg_cell_voltage: null,
  max_cell_temp: null,
  min_cell_temp: null,
  avg_temp: null,
  max_pole_temp: null,
  max_charge_power: null,
  max_discharge_power: null,
  contactor_pos: null,
  contactor_neg: null,
})
const tctrl = ref<TctrlStatus>({
  run_state: null,
  mode: null,
  inlet_temp: null,
  outlet_temp: null,
  inlet_pressure: null,
  outlet_pressure: null,
  ambient_temp: null,
})

let socket: SocketClient | null = null
let offFrame: (() => void) | null = null

/** 三张卡片状态引用表：按 ADDRESS_MAP.target 写入 */
const STATUS_REFS = { pcs, bat, tctrl } as const

/** 应用一帧点位数据：无效值（65535）置 null，其余按原值写入状态（不做倍率换算） */
function applyCoreFrame(frame: CoreDataFrame) {
  if (!Array.isArray(frame)) return
  let hasPower = false
  let hasReactive = false
  for (const point of frame) {
    if (!point || typeof point.address !== 'number') continue
    const def = ADDRESS_MAP[point.address]
    if (!def) continue
    const raw = Number(point.val)
    const val = Number.isFinite(raw) && raw !== INVALID_VAL ? raw : null
    const target = STATUS_REFS[def.target]
    target.value = { ...target.value, [def.key]: val }
    if (def.target === 'pcs' && def.key === 'power' && val != null) hasPower = true
    if (def.target === 'pcs' && def.key === 'reactive_power' && val != null) hasReactive = true
  }
  // 有功（addr2，负充正放）/ 无功（addr12）落各自曲线时序，与推送同节奏（约 1s 一点）；
  // 时间戳存毫秒——ECharts time 轴按毫秒解释数值，存秒会导致横轴整体错位
  const now = Date.now()
  if (hasPower) appendCurvePoint(activeSeries, now, pcs.value.power!)
  if (hasReactive) appendCurvePoint(reactiveSeries, now, pcs.value.reactive_power!)
  // 电池上/下电按钮点亮跟随接口高压状态，指令下发结果仅即时回显，随后以实时帧为准
  syncBatCmdLamp()
}

/** 点位枚举文案：字典命中走 i18n；无效 / 未收到显示「—」；未收录值展示原始数值 */
function enumText(addr: number, val: number | null | undefined): string {
  if (val == null || val === INVALID_VAL) return '—'
  const key = POINT_ENUMS[addr]?.[val]
  return key ? t(`deviceSetting.${key}`) : String(val)
}

/** PCS 主状态文案：停机 / 故障优先，否则并离网 + 充放电组合 */
const pcsStatusText = computed(() => {
  const run = pcs.value.run_state
  if (run != null && run !== INVALID_VAL && run !== 3) return enumText(17, run)
  const text = [enumText(15, pcs.value.grid_state), enumText(16, pcs.value.charge_state)]
    .filter((v) => v !== '—')
    .join('·')
  return text || '—'
})

/** 电池高压状态：正负接触器均合上才算闭合 */
const batHvText = computed(() => {
  const { contactor_pos: pos, contactor_neg: neg } = bat.value
  if (pos == null || neg == null) return '—'
  return t(`deviceSetting.${pos === 1 && neg === 1 ? 'csValContClosed' : 'csValContOpen'}`)
})

/** 温控状态文案：关机优先，否则按模式字典 */
const tctrlStatusText = computed(() => {
  if (tctrl.value.run_state === 0) return t('deviceSetting.csValTmsOff')
  return enumText(61, tctrl.value.mode)
})

/* ---------- PCS 功率实时曲线：历史回填 + 推送逐点积累（每序列至多 36000 点 ≈ 10h，仅内存） ---------- */

/** 每条序列最多保留的点数：秒级采样 × 10h = 36000 点，超出从队头裁剪 */
const CURVE_POINTS = 36_000
const POWER_MAX = 250

/** 有功曲线（历史 addr_key 2062 / 推送 addr2）：[毫秒时间戳, kW]，null = 无数据断开 */
const activeSeries = shallowRef<PcsCurvePoint[]>([])
/** 无功曲线（历史 addr_key 2063 / 推送 addr12）：[毫秒时间戳, kvar] */
const reactiveSeries = shallowRef<PcsCurvePoint[]>([])

/** 追加一个采样点（时间戳毫秒），超上限从队头裁剪；shallowRef 手动触发依赖更新 */
function appendCurvePoint(target: ShallowRef<PcsCurvePoint[]>, timeMs: number, power: number) {
  const list = target.value
  list.push([timeMs, Math.round(power * 10) / 10])
  if (list.length > CURVE_POINTS) list.splice(0, list.length - CURVE_POINTS)
  triggerRef(target)
}

/** in-flight 去重：mounted 与 keep-alive activated 首次进入会先后各触发一次拉取 */
let curveLoading = false

/** 拉取 PCS 曲线历史（有功 2062 / 无功 2063）并整量回填两条序列；整量替换可顺带去重，
 *  覆盖拉取期间追加的少量实时点；mounted / keep-alive activated 都会调用（in-flight 去重），
 *  重回页面时补齐离线期间的曲线缺口 */
async function loadCurveHistory() {
  if (curveLoading) return
  curveLoading = true
  try {
    const data = await getPcsCurveHistory()
    const timeMs = (data?.xAxis?.time_key ?? []).map((sec) => sec * 1000)
    const byAddr = new Map((data?.series ?? []).map((s) => [s.addr_key, s.value]))
    const build = (addr: number): PcsCurvePoint[] => {
      const values = byAddr.get(addr) ?? []
      return timeMs
        .map((ms, i) => [ms, values[i] ?? null] as PcsCurvePoint)
        .slice(-CURVE_POINTS)
    }
    activeSeries.value = build(2062)
    reactiveSeries.value = build(2063)
  } catch {
    // 历史拉取失败：保留已积累的实时点继续展示（错误提示由 request 统一弹出）
  } finally {
    curveLoading = false
  }
}

/* ---------- 实时连接（唯一 websocket，推送帧进入 applyCoreFrame） ---------- */

function startRealtime() {
  if (socket) return
  // 函数式 url：每次（重）连时求值，直连当前绑定柜体的从机 IP（见 utils/cabinet.ts）
  socket = createSocket({ url: () => cabinetWsUrl(CONTROL_WS_URL) })
  offFrame = socket.on((msg) => applyCoreFrame(msg as CoreDataFrame))
  socket.connect()
}

function stopRealtime() {
  offFrame?.()
  offFrame = null
  socket?.close()
  socket = null
}

onMounted(() => {
  startRealtime()
  loadCurveHistory()
  loadEventLogs()
})
onActivated(() => {
  startRealtime()
  loadCurveHistory()
  loadEventLogs() // keep-alive 返回页面时恢复连接并刷新事件记录
})
// 手动 / 自动开关切换（父组件 setAutoSwitch 成功后翻转 prop）同样落事件（addr_key 0），同步刷新
watch(
  () => props.manualControl,
  () => loadEventLogs(),
)
// 切换语言后列表文本仍是旧语言渲染结果，重新请求一次按新语言生成
watch(locale, () => loadEventLogs())
// 柜体 IP 变更（如信息设置保存修改连接地址）：实时连接立即切换到新地址并重拉历史 / 事件；
// IP 未变（仅改名等）不动作。页面被 keep-alive 缓存时 socket 已关闭，重进由 onActivated 重建
watch(
  () => props.device?.ip,
  (ip, old) => {
    if (ip === old) return
    if (socket) {
      socket.close()
      socket.connect()
    }
    loadCurveHistory()
    loadEventLogs()
  },
)
onDeactivated(stopRealtime)
onUnmounted(() => {
  const s = socket
  stopRealtime()
  s?.destroy()
})

/* ---------- PCS 功率实时曲线 option（历史 + 实时全量展示，LTTB 抽样自适应渲染） ---------- */

const trendOption = computed(() => {
  const p = chartPalette.value
  return {
    // 实时追加场景（约 1s/点，满载 2×36000 点）：关闭动画避免整条路径过渡重绘；
    // 以 sampling: 'lttb' 抽样让 ECharts 自动适配全量数据渲染（v6 line 已移除 large 模式）
    animation: false,
    legend: {
      top: 0,
      right: 4,
      itemWidth: 10,
      itemHeight: 5,
      itemGap: 8,
      textStyle: { color: p.label, fontSize: 9 },
    },
    grid: { left: 4, right: 8, top: 22, bottom: 4, containLabel: true },
    tooltip: {
      trigger: 'axis',
      backgroundColor: p.tooltipBg,
      borderColor: p.tooltipBorder,
      textStyle: { color: p.tooltipText, fontSize: 11 },
      // 两序列各带数值与单位（有功 kW / 无功 kvar）；无数据（null）显示「—」
      formatter: (params: any) => {
        const list = (Array.isArray(params) ? params : [params]) as Array<{
          marker: string
          seriesName: string
          value: PcsCurvePoint
        }>
        const time = list[0]?.value?.[0]
        if (time == null) return ''
        const rows = list.map((it) => {
          const unit = it.seriesName === t('deviceSetting.csActivePower') ? ' kW' : ' kvar'
          return it.marker + it.seriesName + ' <b>' + (it.value[1] ?? '—') + '</b>' + unit
        })
        const timeText = new Date(time).toLocaleTimeString('zh-CN', { hour12: false })
        return timeText + '<br/>' + rows.join('<br/>')
      },
    },
    xAxis: {
      type: 'time',
      axisLine: { lineStyle: { color: p.axisLine } },
      axisTick: { show: false },
      axisLabel: {
        color: p.label,
        fontSize: 9,
        hideOverlap: true,
        formatter: (value: number) => {
          const d = new Date(value)
          return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
        },
      },
      splitLine: { show: false },
    },
    yAxis: {
      type: 'value',
      splitNumber: 3,
      axisLabel: { color: p.label, fontSize: 9, formatter: '{value}' },
      splitLine: { lineStyle: { color: p.grid, type: 'dashed' } },
    },
    series: [
      {
        name: t('deviceSetting.csActivePower'),
        type: 'line',
        showSymbol: false,
        smooth: 0.2,
        // LTTB 按像素密度抽稀，36000 点的渲染量随视口自适应
        sampling: 'lttb',
        lineStyle: { width: 1.6, color: p.cyan },
        itemStyle: { color: p.cyan },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: withAlpha(p.cyan, 0.3) },
              { offset: 1, color: withAlpha(p.cyan, 0.01) },
            ],
          },
        },
        data: activeSeries.value,
      },
      {
        name: t('deviceSetting.csReactivePower'),
        type: 'line',
        showSymbol: false,
        smooth: 0.2,
        sampling: 'lttb',
        lineStyle: { width: 1.3, color: p.amber },
        itemStyle: { color: p.amber },
        data: reactiveSeries.value,
      },
    ],
  }
})

/* ---------- 温控渐变色带：沿用已确定的连续绿→红渐变色标 ---------- */

const TEMP_COLOR_STOPS: Array<[number, string]> = [
  [0, '#4dc35e'],
  [0.16, '#74c64f'],
  [0.32, '#bdc824'],
  [0.5, '#ffca03'],
  [0.68, '#f97f1d'],
  [0.84, '#f5512f'],
  [1, '#f33b36'],
]

const tempScaleStyle = computed<CSSProperties>(() => ({
  background: `linear-gradient(90deg, ${TEMP_COLOR_STOPS.map(([f, c]) => `${c} ${(f * 100).toFixed(0)}%`).join(', ')})`,
}))
const tempMarker = computed(() => {
  const v = tctrl.value.ambient_temp
  if (v == null) return 0
  return Math.max(0, Math.min(100, ((v + 40) / 100) * 100))
})

/* ---------- 控制按钮（抽屉内）与快捷控制 ---------- */

type CardKey = 'pcs' | 'bat' | 'tctrl'

const PCS_KEYS = ['power', 'reset', 'gridon', 'gridoff', 'boot', 'stop']
const BAT_KEYS = ['power_up', 'power_down', 'reset']
const TCTRL_KEYS = ['cool', 'heat', 'cycle', 'off']

const ICONS: Record<string, string[]> = {
  power: ['M13 2 3 14h7l-1 8 10-12h-7l1-8z'],
  gridon: ['M9 2v6M15 2v6M6 8h12v3a6 6 0 0 1-12 0V8zM12 17v5'],
  // 离网：45° 拔出的插头（插脚朝右上，电源线断开成两截），与 gridon 插头同族
  gridoff: [
    'M16.9 2.8 12.7 7',
    'M21.2 7 17 11.3',
    'M10.6 4.9 19.1 13.4 17 15.5A6 6 0 0 1 8.5 7.1z',
    'M8.5 15.5 6.9 17.1',
    'M5.3 18.7 4 20',
  ],
  boot: ['M12 2v10', 'M18.4 6.6a9 9 0 1 1-12.77.04'],
  reset: ['M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8', 'M3 3v5h5'],
  stop: ['M8 7h8a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z'],
  power_up: ['M3 8h14v9H3z', 'M17 10.5h3v4h-3', 'M10 14.5V10', 'M8.2 12l1.8-2 1.8 2'],
  power_down: ['M3 8h14v9H3z', 'M17 10.5h3v4h-3', 'M10 9.5v4.5', 'M8.2 12l1.8 2 1.8-2'],
  cool: ['M12 2v20M3.3 7l17.4 10M20.7 7 3.3 17'],
  heat: [
    'M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z',
  ],
  cycle: [
    'm17 2 4 4-4 4',
    'M3 11v-1a4 4 0 0 1 4-4h14',
    'm7 22-4-4 4-4',
    'M21 13v1a4 4 0 0 1-4 4H3',
  ],
  off: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M5 5l14 14'],
}

/** 详情入口按钮图标（右向双箭头，指向详情抽屉弹出方向）：仅图标无文字 */
const DETAIL_ICON = ['m6 17 5-5-5-5', 'm13 17 5-5-5-5']

const QUICK_ACTIONS: Array<{ key: string; label: string; icon: string; tone: string }> = [
  { key: 'boot', label: 'csQuickStart', icon: 'boot', tone: 'primary' },
  { key: 'stop', label: 'csQuickStop', icon: 'stop', tone: 'danger' },
  { key: 'reset', label: 'csQuickReset', icon: 'reset', tone: '' },
  { key: 'power', label: 'csQuickPower', icon: 'power', tone: '' },
]

const activeCmds = reactive<Record<string, boolean>>({})
/** 正在下发的指令 id：下发期间禁用全部控制按钮，避免指令并发乱序 */
const pendingCmd = ref<string | null>(null)

/** 电池上/下电点亮同步：按接口高压状态——正负接触器（addr43/44）均合上 = 上电(1)，
 *  其余（任一断开 / 无效值）= 下电(0)；未收到帧时不判定，保持两键全灭。
 *  每帧执行一次，指令下发成功后的本地回显会被下一帧实际状态纠正 */
function syncBatCmdLamp() {
  const { contactor_pos: pos, contactor_neg: neg } = bat.value
  if (pos == null || neg == null) return
  const on = pos === 1 && neg === 1
  activeCmds['bat:power_up'] = on
  activeCmds['bat:power_down'] = !on
}

/** 该按钮是否为当前下发中的指令：图标位转圈提示进行中 */
function isCmdPending(card: CardKey, key: string) {
  return pendingCmd.value === `${card}:${key}`
}

interface OpLog {
  time: string
  text: string
  ok: boolean
}

/** 最近操作展示与查询条数（面板 2×5 网格） */
const OP_LOG_MAX = 10

/** Date → 本地 HH:mm:ss */
function fmtClock(d: Date): string {
  return [d.getHours(), d.getMinutes(), d.getSeconds()]
    .map((v) => String(v).padStart(2, '0'))
    .join(':')
}

/** 事件 UTC epoch 秒 → 本地 HH:mm:ss */
function eventTime(sec: number) {
  return fmtClock(new Date(sec * 1000))
}

/** 功率类事件（3 有功 / 4 无功）值无字典：按数值 + 单位展示 */
const EVENT_UNITS: Record<number, string> = { 3: ' kW', 4: ' kvar' }

/** 事件记录 → 操作文本：类型 / 值字典命中走 i18n，功率类拼数值与单位；未收录事件编码视为
 *  寄存器地址通用回显，展示「地址 N · 写入值 V」（时间列已单独展示，不重复拼入） */
function eventText(ev: SecEvent): string {
  const nameKey = EVENT_ENUMS[ev.addr_key]
  // 未收录事件编码视为寄存器地址通用回显：地址 N · 写入值 V
  if (!nameKey) {
    return t('deviceSetting.csLogEvent', {
      name: `${t('deviceSetting.csLogAddr')} ${ev.addr_key}`,
      value: `${t('deviceSetting.csLogWriteVal')} ${ev.value}`,
    })
  }
  const valKey = EVENT_VALUE_ENUMS[ev.addr_key]?.[ev.value]
  const unit = EVENT_UNITS[ev.addr_key]
  const name = t(`deviceSetting.${nameKey}`)
  const value = valKey ? t(`deviceSetting.${valKey}`) : unit != null ? ev.value.toFixed(1) + unit : null
  return value ? t('deviceSetting.csLogEvent', { name, value }) : name
}

/** 最近操作：打开 / 激活页面、指令下发成功、手自动切换与切换语言后经 /find/event 拉取后端事件记录 */
const opLogs = ref<OpLog[]>([])

let eventsLoading = false

/** 拉取最近 N 条事件记录填充列表；接口未承诺排序，按时间倒序截取展示；失败保留现有列表 */
async function loadEventLogs() {
  if (eventsLoading) return
  eventsLoading = true
  try {
    const list = await getEventRecords(OP_LOG_MAX)
    opLogs.value = [...list]
      .sort((a, b) => b.time_key - a.time_key)
      .slice(0, OP_LOG_MAX)
      .map((ev) => ({ time: eventTime(ev.time_key), text: eventText(ev), ok: true }))
  } catch {
    // 查询失败保留现有列表（错误提示由 request 统一弹出）
  } finally {
    eventsLoading = false
  }
}

/* ---------- 控制指令下发映射（c_hub 控制接口，全 Query 传参，成功 data 回显命令字） ---------- */

/** 卡片按钮 → 下发动作：on 为目标开关状态（开关型按钮依赖，单次命令忽略） */
const CMD_SENDERS: Record<string, (on: boolean) => Promise<unknown>> = {
  // PCS：boot → 开机(1)/取消开机(0)、stop → 停机(0)/取消停机(1)、reset → 复位(1)、grid → 并网(4)/离网(5)
  'pcs:boot': (on) => setPcsStart(on ? 1 : 0),
  'pcs:stop': (on) => setPcsStart(on ? 0 : 1),
  'pcs:reset': () => setPcsReset(1),
  'pcs:gridon': () => setPcsMode(4),
  'pcs:gridoff': () => setPcsMode(5),
  // 电池：power_up/down → 开关(1/0)、reset → 重置(1)
  'bat:power_up': () => setBcuSwitch(1),
  'bat:power_down': () => setBcuSwitch(0),
  'bat:reset': () => setBcuReset(1),
  // 温控：四模式互斥 → 模式命令字（2 制冷 / 3 加热 / 1 内循环 / 0 停止）
  'tctrl:cool': () => setTmsMode(2),
  'tctrl:heat': () => setTmsMode(3),
  'tctrl:cycle': () => setTmsMode(1),
  'tctrl:off': () => setTmsMode(0),
}

/** 互斥点亮组：下发成功后同组仅点亮目标按钮；grid 为独立开关单独翻转；reset 单次命令不保持点亮 */
const CMD_GROUPS: Partial<Record<CardKey, string[]>> = {
  pcs: ['boot', 'stop'],
  bat: ['power_up', 'power_down'],
  tctrl: ['cool', 'heat', 'cycle', 'off'],
}

/** 组内下发成功后应点亮的按钮（缺省点亮当前按钮）：启停对均为开关语义，
 *  点亮跟随下发结果——发 1 点亮开机（运行态），发 0 点亮停机 */
const CMD_LIT_KEY: Record<string, (on: boolean) => string> = {
  'pcs:boot': (on) => (on ? 'boot' : 'stop'),
  'pcs:stop': (on) => (on ? 'stop' : 'boot'),
}

/** 控制按钮：先弹 Element Plus 确认框，确认后调用 c_hub 控制接口下发命令字，
 *  按下发结果更新点亮状态并写操作记录；取消 / 关闭弹窗或下发失败均不改变状态。 */
async function toggleCmd(card: CardKey, key: string) {
  // 自动控制模式下按钮已禁用，这里兜底拦截；下发期间拒绝并发指令
  if (!props.manualControl || pendingCmd.value) return
  const id = `${card}:${key}`
  // 功率按钮不走指令下发，与快捷控制「功率设置」一致：打开输入弹窗
  if (card === 'pcs' && key === 'power') {
    openPowerDialog()
    return
  }
  const send = CMD_SENDERS[id]
  if (!send) return
  const on = !activeCmds[id]
  const name = t(`deviceSetting.csBtn_${key}`)
  const stateText = t(on ? 'deviceSetting.csStateOn' : 'deviceSetting.csStateOff')
  try {
    await ElMessageBox.confirm(
      t('deviceSetting.csConfirmText', { name, state: stateText }),
      t('deviceSetting.csConfirmTitle'),
      {
        type: 'warning',
        confirmButtonText: t('deviceSetting.csConfirmOk'),
        cancelButtonText: t('deviceSetting.csConfirmCancel'),
        showClose: true,
      },
    )
  } catch {
    /* 取消或点右上角关闭：不下发指令 */
    return
  }
  pendingCmd.value = id
  try {
    await send(on)
    const group = CMD_GROUPS[card]
    if (group?.includes(key)) {
      const lit = CMD_LIT_KEY[id]?.(on) ?? key
      for (const k of group) activeCmds[`${card}:${k}`] = k === lit
    } else if (key === 'grid') {
      activeCmds[id] = on
    }
    ElMessage.success(t(on ? 'deviceSetting.csCmdOn' : 'deviceSetting.csCmdOff', { name }))
    // 下发成功立即刷新一次事件记录，让最近操作面板即时反映本次下发
    // （后端落库若稍慢可能漏查最新一条，重进 / 重激活页面时会补全）
    loadEventLogs()
  } catch {
    // 失败提示已由 request 统一弹出；点亮状态保持不变，操作记录统一来自后端事件
  } finally {
    pendingCmd.value = null
  }
}

function runQuick(action: (typeof QUICK_ACTIONS)[number]) {
  // 自动控制模式下按钮已禁用，这里兜底拦截
  if (!props.manualControl) return
  // 功率设置不走指令确认，改为打开输入弹窗
  if (action.key === 'power') {
    openPowerDialog()
    return
  }
  toggleCmd('pcs', action.key)
}

/* ---------- 功率设置弹窗：输入目标功率，确认后提交 ---------- */

const powerDialogOpen = ref(false)
const powerInput = ref<number | undefined>(0)
const powerSubmitting = ref(false)

/** 打开功率设置弹窗：预填当前目标功率（取整，后端 power 为 i16） */
function openPowerDialog() {
  powerInput.value = Math.round(pcs.value.target_power ?? 0)
  powerDialogOpen.value = true
}

/** 提交目标功率：调用 setPcsActivePower（c_hub /pcs/acticePower，Query 传参），按下发结果提示 */
async function submitPower() {
  if (powerInput.value == null) {
    ElMessage.warning(t('deviceSetting.csPowerRequired'))
    return
  }
  powerSubmitting.value = true
  try {
    // 后端 power 为 i16 整数（无法解析按 0 处理），发送前取整
    const value = Math.round(powerInput.value)
    await setPcsActivePower(value)
    pcs.value = { ...pcs.value, target_power: value }
    ElMessage.success(t('deviceSetting.csPowerOk', { value }))
    powerDialogOpen.value = false
    loadEventLogs() // 功率变化会记事件（addr_key 3），同步刷新最近操作
  } catch {
    /* 失败提示已由 request 统一弹出，弹窗保持打开便于修改重试 */
  } finally {
    powerSubmitting.value = false
  }
}

/** 抽屉详情：按当前卡片动态生成大数字、状态、字段网格与控制按钮 */
const drawerOpen = ref(false)
const activeCard = ref<CardKey>('pcs')

function openDetail(key: CardKey) {
  activeCard.value = key
  drawerOpen.value = true
}

interface DetailRow {
  label: string
  value: string
}

const detail = computed<{
  title: string
  value: string
  status: string
  rows: DetailRow[]
  keys: string[]
}>(() => {
  if (activeCard.value === 'bat') {
    return {
      title: t('deviceSetting.csBatTitle'),
      value: `${num(bat.value.soc)} %`,
      status: `${enumText(31, bat.value.system_status)} · ${batHvText.value}`,
      // 行序与行名对齐点表「核心读取点位」BMS信息 sheet（内部SOC 不对外展示，未收录）
      rows: [
        { label: t('deviceSetting.csSocText'), value: `${num(bat.value.soc)} %` },
        { label: t('deviceSetting.csSoh'), value: `${num(bat.value.soh)} %` },
        {
          label: t('deviceSetting.csChargeCurAllow'),
          value: `${num(bat.value.charge_cur_limit)} A`,
        },
        {
          label: t('deviceSetting.csDischargeCurAllow'),
          value: `${num(bat.value.discharge_cur_limit)} A`,
        },
        { label: t('deviceSetting.csTotalVoltage'), value: `${num(bat.value.dc_voltage)} V` },
        { label: t('deviceSetting.csClusterVoltage'), value: `${num(bat.value.cluster_voltage)} V` },
        { label: t('deviceSetting.csClusterCurrent'), value: `${num(bat.value.dc_current)} A` },
        { label: t('deviceSetting.csHvBoxMaxTemp'), value: `${num(bat.value.hvbox_max_temp)} °C` },
        {
          label: t('deviceSetting.csPrechargeStatus'),
          value: enumText(30, bat.value.precharge_status),
        },
        { label: t('deviceSetting.csRunStatus'), value: enumText(31, bat.value.system_status) },
        { label: t('deviceSetting.csMaxCellVolt'), value: `${num(bat.value.max_cell_voltage)} V` },
        { label: t('deviceSetting.csMinCellVolt'), value: `${num(bat.value.min_cell_voltage)} V` },
        { label: t('deviceSetting.csAvgCellVolt'), value: `${num(bat.value.avg_cell_voltage)} V` },
        { label: t('deviceSetting.csMaxCellTemp'), value: `${num(bat.value.max_cell_temp)} °C` },
        { label: t('deviceSetting.csMinCellTemp'), value: `${num(bat.value.min_cell_temp)} °C` },
        { label: t('deviceSetting.csAvgCellTemp'), value: `${num(bat.value.avg_temp)} °C` },
        { label: t('deviceSetting.csMaxPoleTemp'), value: `${num(bat.value.max_pole_temp)} °C` },
        {
          label: t('deviceSetting.csMaxChargePower'),
          value: `${num(bat.value.max_charge_power)} kW`,
        },
        {
          label: t('deviceSetting.csMaxDischargePower'),
          value: `${num(bat.value.max_discharge_power)} kW`,
        },
        { label: t('deviceSetting.csContactorPos'), value: enumText(43, bat.value.contactor_pos) },
        { label: t('deviceSetting.csContactorNeg'), value: enumText(44, bat.value.contactor_neg) },
      ],
      keys: BAT_KEYS,
    }
  }
  if (activeCard.value === 'tctrl') {
    return {
      title: t('deviceSetting.csTctrlTitle'),
      value: `${num(tctrl.value.ambient_temp)} °C`,
      status: tctrlStatusText.value,
      // 行序与行名对齐点表「核心读取点位」冷源信息 sheet
      rows: [
        { label: t('deviceSetting.csTmsSwitch'), value: enumText(60, tctrl.value.run_state) },
        { label: t('deviceSetting.csTmsMode'), value: enumText(61, tctrl.value.mode) },
        { label: t('deviceSetting.csOutWaterTemp'), value: `${num(tctrl.value.outlet_temp)} °C` },
        { label: t('deviceSetting.csRetWaterTemp'), value: `${num(tctrl.value.inlet_temp)} °C` },
        {
          label: t('deviceSetting.csInWaterPress'),
          value: `${num(tctrl.value.inlet_pressure, 2)} Bar`,
        },
        {
          label: t('deviceSetting.csOutWaterPress'),
          value: `${num(tctrl.value.outlet_pressure, 2)} Bar`,
        },
        { label: t('deviceSetting.csAmbientTemp'), value: `${num(tctrl.value.ambient_temp)} °C` },
      ],
      keys: TCTRL_KEYS,
    }
  }
  return {
    title: t('deviceSetting.csPcsTitle'),
    value: `${num(pcs.value.power)} kW`,
    status: pcsStatusText.value,
    // 行序与行名对齐点表「核心读取点位」PCS信息 sheet（设备状态1/2/3 点表旧定义，不展示）
    rows: [
      { label: t('deviceSetting.csRatedPower'), value: `${num(pcs.value.rated_power)} kW` },
      { label: t('deviceSetting.csActivePower'), value: `${num(pcs.value.power)} kW` },
      { label: t('deviceSetting.csVoltA'), value: `${num(pcs.value.voltage_a)} V` },
      { label: t('deviceSetting.csVoltB'), value: `${num(pcs.value.voltage_b)} V` },
      { label: t('deviceSetting.csVoltC'), value: `${num(pcs.value.voltage_c)} V` },
      { label: t('deviceSetting.csCurA'), value: `${num(pcs.value.current_a)} A` },
      { label: t('deviceSetting.csCurB'), value: `${num(pcs.value.current_b)} A` },
      { label: t('deviceSetting.csCurC'), value: `${num(pcs.value.current_c)} A` },
      { label: t('deviceSetting.csReactivePower'), value: `${num(pcs.value.reactive_power)} kvar` },
      { label: t('deviceSetting.csPcsTemp'), value: `${num(pcs.value.temperature)} °C` },
      { label: t('deviceSetting.csFreq'), value: num(pcs.value.frequency) },
      { label: t('deviceSetting.csGridState'), value: enumText(15, pcs.value.grid_state) },
      { label: t('deviceSetting.csChargeState'), value: enumText(16, pcs.value.charge_state) },
      { label: t('deviceSetting.csStartState'), value: enumText(17, pcs.value.run_state) },
    ],
    keys: PCS_KEYS,
  }
})

/** 数值展示：空值兜底「—」，默认 1 位小数 */
function num(v: number | null | undefined, digits = 1) {
  return v == null ? '—' : v.toFixed(digits)
}

function backToEms() {
  router.push('/ems')
}

/** 打开详情时强制图表重算尺寸（抽屉有了实际宽度后再 resize） */
watch(drawerOpen, (open) => {
  if (!open) activeCard.value = 'pcs'
})
</script>

<template>
  <div class="cs-layout">
    <template v-if="device">
      <!-- ---------- 卡片网格：PCS 5 / 电池 4 / 温控 3，三卡常驻，窄屏媒体查询自适应 ---------- -->
      <div class="cs-grid">
        <!-- PCS 主设备（详情抽屉仅由右上角详情按钮打开） -->
        <article class="cs-card cs-card--pcs">
          <header class="cs-card__head">
            <i class="cs-card__bar" aria-hidden="true"></i>
            <span class="cs-card__ord">01</span>
            <div>
              <h2 class="cs-card__title">{{ t('deviceSetting.csPcsMain') }}</h2>
            </div>
            <button
              type="button"
              class="cs-detail-btn"
              :title="t('deviceSetting.csViewDetail')"
              :aria-label="t('deviceSetting.csViewDetail')"
              @click.stop="openDetail('pcs')"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path v-for="(d, i) in DETAIL_ICON" :key="i" :d="d" />
              </svg>
            </button>
          </header>

          <div class="cs-hero">
            <b>{{ num(pcs.power) }}</b
            ><em>kW</em>
            <b>&nbsp; / &nbsp;</b>
            <b>{{ num(pcs.reactive_power) }}</b
            ><em>kvar</em>
            <!-- <span class="cs-chip" :class="{ 'cs-chip--warn': pcs.run_state === 99 }">{{
              pcsStatusText
            }}</span> -->
          </div>

          <div class="cs-trend">
            <EChart :option="trendOption" height="100%" />
          </div>

          <div class="cs-metrics">
            <div>
              <label>{{ t('deviceSetting.csGridStatus') }}</label>
              <b>{{ enumText(15, pcs.grid_state) }}</b>
            </div>
            <div>
              <label>{{ t('deviceSetting.csDeviceStatus') }}</label>
              <b>{{ enumText(16, pcs.charge_state) }}</b>
            </div>
            <div>
              <label>{{ t('deviceSetting.csBootStatus') }}</label>
              <b>{{ enumText(17, pcs.run_state) }}</b>
            </div>
          </div>
        </article>

        <!-- 电池（详情抽屉仅由右上角详情按钮打开） -->
        <article class="cs-card cs-card--bat">
          <header class="cs-card__head">
            <i class="cs-card__bar" aria-hidden="true"></i>
            <span class="cs-card__ord">02</span>
            <div>
              <h2 class="cs-card__title">{{ t('deviceSetting.csBatTitle') }}</h2>
            </div>
            <button
              type="button"
              class="cs-detail-btn"
              :title="t('deviceSetting.csViewDetail')"
              :aria-label="t('deviceSetting.csViewDetail')"
              @click.stop="openDetail('bat')"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path v-for="(d, i) in DETAIL_ICON" :key="i" :d="d" />
              </svg>
            </button>
          </header>

          <div class="cs-ring-wrap">
            <div
              class="cs-ring"
              :style="{
                background: `conic-gradient(var(--ui-accent) calc(${bat.soc ?? 0} * 1%), var(--ui-line) 0)`,
              }"
            >
              <div class="cs-ring__in">
                <b>{{ num(bat.soc) }}<small>%</small></b>
                <span>{{ t('deviceSetting.csSoc') }}</span>
              </div>
            </div>
          </div>

          <div class="cs-metrics">
            <div>
              <label>{{ t('deviceSetting.csDcVoltage') }}</label>
              <b>{{ num(bat.dc_voltage) }} V</b>
            </div>
            <div>
              <label>{{ t('deviceSetting.csDcCurrent') }}</label>
              <b>{{ num(bat.dc_current) }} A</b>
            </div>
            <div>
              <label>{{ t('deviceSetting.csSoh') }}</label>
              <b>{{ num(bat.soh) }} %</b>
            </div>
          </div>
        </article>

        <!-- 温控 -->
        <article class="cs-card cs-card--thp">
          <header class="cs-card__head">
            <i class="cs-card__bar" aria-hidden="true"></i>
            <span class="cs-card__ord">03</span>
            <div>
              <h2 class="cs-card__title">{{ t('deviceSetting.csTctrlTitle') }}</h2>
            </div>
            <button
              type="button"
              class="cs-detail-btn"
              :title="t('deviceSetting.csViewDetail')"
              :aria-label="t('deviceSetting.csViewDetail')"
              @click.stop="openDetail('tctrl')"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path v-for="(d, i) in DETAIL_ICON" :key="i" :d="d" />
              </svg>
            </button>
          </header>

          <div class="cs-hero cs-hero--temp">
            <b>{{ num(tctrl.ambient_temp) }}</b
            ><em>°C</em>
            <span class="cs-chip cs-chip--warn">{{ tctrlStatusText }}</span>
          </div>

          <div class="cs-scale" :style="tempScaleStyle">
            <i class="cs-scale__marker" :style="{ left: `${tempMarker}%` }"></i>
          </div>
          <div class="cs-scale__labels">
            <span>−40 °C</span><span>0</span><span>20</span><span>60 °C</span>
          </div>

          <div class="cs-temprows">
            <div>
              <span>{{ t('deviceSetting.csInletTemp') }}</span
              ><b>{{ num(tctrl.inlet_temp) }} °C</b>
            </div>
            <div>
              <span>{{ t('deviceSetting.csInletPressure') }}</span
              ><b>{{ num(tctrl.inlet_pressure, 2) }} Bar</b>
            </div>
            <div>
              <span>{{ t('deviceSetting.csOutletTemp') }}</span
              ><b>{{ num(tctrl.outlet_temp) }} °C</b>
            </div>
            <div>
              <span>{{ t('deviceSetting.csOutletPressure') }}</span
              ><b>{{ num(tctrl.outlet_pressure, 2) }} Bar</b>
            </div>
          </div>
        </article>
      </div>

      <!-- ---------- 底部通栏：最近操作 / 快捷控制 ---------- -->
      <div class="cs-ops">
        <section class="cs-panel cs-ops__log">
          <header class="cs-panel__head">
            <span>{{ t('deviceSetting.csRecentOps') }}</span>
          </header>
          <div class="cs-logs">
            <div
              v-for="(log, i) in opLogs"
              :key="`${log.time}-${i}`"
              class="cs-logline"
              :class="{ 'is-ok': log.ok }"
            >
              <time>{{ log.time }}</time>
              <span :title="log.text">{{ log.text }}</span>
            </div>
          </div>
        </section>

        <section class="cs-panel cs-ops__quick">
          <header class="cs-panel__head">
            <span>{{ t('deviceSetting.csQuickControl') }}</span>
            <span>{{ t('deviceSetting.csConfirmHint') }}</span>
          </header>
          <div class="cs-quickgrid">
            <button
              v-for="action in QUICK_ACTIONS"
              :key="action.key"
              type="button"
              class="cs-quickbtn"
              :class="[{ 'is-loading': isCmdPending('pcs', action.key) }, `is-${action.tone}`]"
              :disabled="!manualControl || !!pendingCmd"
              @click="runQuick(action)"
            >
              <svg
                v-if="!isCmdPending('pcs', action.key)"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path v-for="(d, i) in ICONS[action.icon]" :key="i" :d="d" />
              </svg>
              <span>{{ t(`deviceSetting.${action.label}`) }}</span>
            </button>
          </div>
        </section>
      </div>

      <!-- ---------- 卡片详情抽屉（Element Plus） ---------- -->
      <el-drawer
        v-model="drawerOpen"
        direction="rtl"
        size="380px"
        class="cs-drawer"
        :show-close="true"
        append-to-body
      >
        <template #header>
          <div class="cs-drawer__head">
            <h2>{{ detail.title }}</h2>
          </div>
        </template>
        <div class="cs-drawer__body">
          <div class="cs-drawer__value">{{ detail.value }}</div>
          <!-- <div class="cs-drawer__status"><i class="lamp is-online"></i>{{ detail.status }}</div> -->

          <div class="cs-dgrid">
            <div v-for="row in detail.rows" :key="row.label">
              <label>{{ row.label }}</label>
              <b>{{ row.value }}</b>
            </div>
          </div>

          <div class="cs-dsec">{{ t('deviceSetting.control') }}</div>
          <div class="cs-dacts">
            <button
              v-for="k in detail.keys"
              :key="k"
              type="button"
              class="cs-dbtn"
              :class="{
                'is-active': !!activeCmds[`${activeCard}:${k}`],
                'is-loading': isCmdPending(activeCard, k),
              }"
              :aria-pressed="!!activeCmds[`${activeCard}:${k}`]"
              :disabled="!manualControl || !!pendingCmd"
              @click="toggleCmd(activeCard, k)"
            >
              <svg
                v-if="!isCmdPending(activeCard, k)"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path v-for="(d, i) in ICONS[k]" :key="i" :d="d" />
              </svg>
              <i v-else class="cs-spin" aria-hidden="true"></i>
              <span>{{ t(`deviceSetting.csBtn_${k}`) }}</span>
              <i class="cs-dbtn__lamp"></i>
            </button>
          </div>
        </div>
      </el-drawer>

      <!-- ---------- 功率设置弹窗：输入目标功率，确认后提交修改 ---------- -->
      <el-dialog
        v-model="powerDialogOpen"
        :title="t('deviceSetting.csQuickPower')"
        width="19rem"
        append-to-body
        class="cs-power-dialog"
        :align-center="true"
        :close-on-click-modal="false"
      >
        <div class="cs-power-form">
          <label>{{ t('deviceSetting.csTargetPower') }}</label>
          <el-input-number
            v-model="powerInput"
            class="cs-power-input"
            :max="POWER_MAX"
            :step="10"
            :precision="2"
            controls-position="right"
          />
          <span class="cs-power-unit">kW</span>
          <!-- <p class="cs-power-hint">{{ t('deviceSetting.csPowerHint', { max: POWER_MAX }) }}</p> -->
        </div>
        <template #footer>
          <el-button @click="powerDialogOpen = false">{{
            t('deviceSetting.csConfirmCancel')
          }}</el-button>
          <el-button type="primary" :loading="powerSubmitting" @click="submitPower">
            {{ t('deviceSetting.csPowerConfirm') }}
          </el-button>
        </template>
      </el-dialog>
    </template>

    <!-- 未选择设备：引导回 EMS 选择 -->
    <div v-else class="page-empty">
      <p class="empty-title">{{ t('deviceSetting.emptyTitle') }}</p>
      <p class="empty-hint">{{ t('deviceSetting.emptyHint') }}</p>
      <button type="button" class="steel-btn" @click="backToEms">
        {{ t('deviceSetting.toEms') }}
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss">
/* ---------- 布局根：铺满父容器高度，卡片区与底部通栏按剩余空间分配 ---------- */
.cs-layout {
  display: flex;
  flex-direction: column;
  gap: clamp(0.9rem, 1.2vh, 1.6rem);
  min-height: 100%;
}

/* ---------- 不等宽卡片网格：PCS 5 / 电池 4 / 温控 3 ---------- */
.cs-grid {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  grid-auto-rows: minmax(min-content, 1fr);
  gap: clamp(0.9rem, 1.6vh, 1.6rem);
  align-items: stretch;
  /* 三卡高度固定：网格只占内容高度，随页面拉伸的剩余高度交给底部通栏 */
  flex: 0 0 auto;
}

.cs-card {
  /* 包装器沿用 EMS .panel：深墨蓝渐变钢面 + 右上/左下 12px 切角 */
  position: relative;
  display: flex;
  flex-direction: column;
  /* 内容不再 space-between 拉散：多余高度交给各卡片的中部弹性区（图表 / 圆环 / 温度行） */
  min-width: 0;
  padding: 0 1.15rem 1.2rem;
  background: linear-gradient(155deg, rgba(16, 36, 58, 0.92) 0%, rgba(9, 22, 38, 0.94) 100%);
  border: 1px solid var(--line);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.025),
    0 14px 32px -20px rgba(0, 0, 0, 0.85);
  clip-path: polygon(
    0 0,
    calc(100% - 12px) 0,
    100% 12px,
    100% 100%,
    12px 100%,
    0 calc(100% - 12px)
  );

  /* 左上 / 右下青色角标：EMS .panel::before 同款 */
  &::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 2;
    pointer-events: none;
    background:
      linear-gradient(var(--cyan), var(--cyan)) left top / 16px 2px no-repeat,
      linear-gradient(var(--cyan), var(--cyan)) left top / 2px 16px no-repeat,
      linear-gradient(var(--cyan), var(--cyan)) right bottom / 16px 2px no-repeat,
      linear-gradient(var(--cyan), var(--cyan)) right bottom / 2px 16px no-repeat;
    opacity: 0.58;
  }

  /* 固定栅格跨度：三卡 5/4/3，窄屏自适应交给媒体查询 */
  &--pcs {
    grid-column: span 5;
  }
  &--bat {
    grid-column: span 4;
  }
  &--thp {
    grid-column: span 3;
  }
}

/* 头部：EMS .panel__head 的渐变条 + 底边线 + 左下青色刻度收口 */
.cs-card__head {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.55rem;
  min-height: 2.6rem;
  margin: 0 -1.15rem 0.9rem;
  padding: 0.45rem 1.15rem;
  background: linear-gradient(90deg, rgba(28, 68, 94, 0.42), rgba(20, 44, 68, 0.08));
  border-bottom: 1px solid var(--line);

  &::after {
    content: '';
    position: absolute;
    left: 0;
    bottom: -1px;
    width: 92px;
    height: 1px;
    background: linear-gradient(90deg, var(--cyan), transparent);
  }

  > div {
    flex: 1;
    min-width: 0;
  }
}

/* 标题前的信号竖条（EMS .panel__bar） */
.cs-card__bar {
  flex: none;
  width: 3px;
  height: 14px;
  background: var(--cyan);
  box-shadow: 0 0 8px var(--cyan);
}

/* 槽位序号（EMS .panel__ord） */
.cs-card__ord {
  flex: none;
  font-family: var(--ui-font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: var(--cyan);
  opacity: 0.85;
}

.cs-card__title {
  margin: 0;
  font-family: var(--ui-font-disp);
  font-size: 1.12rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--ui-text);
}

/* 右上角详情入口：无边框裸图标（不套盒子），点击打开对应卡片详情抽屉 */
.cs-detail-btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  color: var(--ui-text-3);
  background: none;
  border: none;
  cursor: pointer;
  transition: color 0.15s ease;

  svg {
    width: 1.2rem;
    height: 1.2rem;
  }

  &:hover {
    color: var(--cyan);
  }

  &:focus-visible {
    outline: 1px solid var(--cyan);
    outline-offset: 2px;
    border-radius: 2px;
  }
}

/* 大数字读数 */
.cs-hero {
  display: flex;
  align-items: baseline;
  gap: 0.3rem;
  flex-wrap: wrap;
  margin-bottom: 0.6rem;

  b {
    font-family: var(--ui-font-disp);
    font-size: 2.4rem;
    font-weight: 600;
    line-height: 1;
    letter-spacing: 0.01em;
    font-variant-numeric: tabular-nums;
    color: var(--ui-accent);
  }

  em {
    font-style: normal;
    font-size: 0.95rem;
    color: var(--ui-text-2);
  }

  &--temp b {
    color: var(--ui-online);
  }
}

.cs-chip {
  display: inline-flex;
  align-items: center;
  margin-left: 0.4rem;
  padding: 0.28rem 0.6rem;
  border: 1px solid color-mix(in srgb, var(--ui-online) 40%, transparent);
  border-radius: 2px;
  font-size: 0.8rem;
  color: var(--ui-online);
  align-self: center;

  &--warn {
    border-color: color-mix(in srgb, var(--ui-alarm) 40%, transparent);
    color: var(--ui-alarm);
  }
}

/* PCS 功率趋势图：弹性区撑满卡片剩余高度，图表 100% 跟随容器 */
.cs-trend {
  flex: 1 1 auto;
  min-height: 9rem;
  margin: 0.2rem 0 0.9rem;
  padding: 0.3rem 0.4rem;
  border: 1px solid var(--ui-line);
  border-radius: 2px;
  background: var(--ui-well);
  overflow: hidden;
}

/* 三格指标 */
.cs-metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.5rem;

  > div {
    min-width: 0;
    padding: 0.6rem 0.65rem;
    background: var(--ui-well);
    border: 1px solid var(--ui-line);
    border-radius: 2px;
  }

  label {
    display: block;
    margin-bottom: 0.35rem;
    font-size: 0.78rem;
    color: var(--ui-text-3);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  b {
    font-family: var(--ui-font-disp);
    font-size: 1rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--ui-text);
    white-space: nowrap;
  }
}

/* 电池 SOC 圆环：弹性区在卡片中部垂直居中，指标与标签保持贴底不散开 */
.cs-ring-wrap {
  flex: 1 1 auto;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0.4rem 0 1rem;
}

.cs-ring {
  width: 9.6rem;
  height: 9.6rem;
  border-radius: 50%;
  display: grid;
  place-items: center;
  position: relative;

  &::after {
    content: '';
    position: absolute;
    inset: 0.8rem;
    border-radius: 50%;
    background: var(--ui-steel);
  }
}

.cs-ring__in {
  position: relative;
  z-index: 1;
  text-align: center;

  b {
    display: block;
    font-family: var(--ui-font-disp);
    font-size: 2rem;
    font-weight: 600;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    color: var(--ui-text);

    small {
      font-size: 1.02rem;
      color: var(--ui-text-3);
      margin-left: 0.1rem;
    }
  }

  span {
    display: block;
    margin-top: 0.4rem;
    font-size: 0.8rem;
    color: var(--ui-text-3);
  }
}

/* 温控渐变色带 */
.cs-scale {
  position: relative;
  height: 0.85rem;
  border-radius: 1rem;
  margin: 0.7rem 0 0.4rem;

  &__marker {
    position: absolute;
    top: -0.25rem;
    bottom: -0.25rem;
    width: 2px;
    background: var(--ui-text);
    box-shadow: 0 0 6px rgba(255, 255, 255, 0.7);
    transform: translateX(-1px);
  }

  &__labels {
    display: flex;
    justify-content: space-between;
    font-size: 0.74rem;
    color: var(--ui-text-3);
    margin-bottom: 0.8rem;
  }
}

/* 温控行：弹性区等分剩余高度，行内容垂直居中，避免整块内容悬空或拉散 */
.cs-temprows {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;

  > div {
    flex: 1 1 auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.5rem 0;
    border-top: 1px dashed var(--ui-line);
    font-size: 0.85rem;

    span {
      color: var(--ui-text-3);
    }
    b {
      font-family: var(--ui-font-disp);
      font-weight: 500;
      font-variant-numeric: tabular-nums;
      color: var(--ui-text);
    }
  }
}

/* ---------- 底部通栏：高度自适应，拉伸占满三卡下方剩余高度 ---------- */
.cs-ops {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: 1rem;
  margin-top: 1rem;
  /* 拉伸占满剩余高度；shrink 0 保证矮屏下不被压缩，超出自然滚动 */
  flex: 1 0 auto;

  &__log {
    grid-column: span 8;
    /* 面板纵向布局：操作记录列表填满面板剩余高度 */
    display: flex;
    flex-direction: column;
  }
  &__quick {
    position: relative;
    grid-column: span 4;
    display: flex;
    flex-direction: column;
  }
}

.cs-panel {
  /* 与卡片同样的 EMS .panel 包装器 */
  position: relative;
  min-width: 0;
  padding: 0 1.15rem 1.1rem;
  background: linear-gradient(155deg, rgba(16, 36, 58, 0.92) 0%, rgba(9, 22, 38, 0.94) 100%);
  border: 1px solid var(--line);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.025),
    0 14px 32px -20px rgba(0, 0, 0, 0.85);
  clip-path: polygon(
    0 0,
    calc(100% - 12px) 0,
    100% 12px,
    100% 100%,
    12px 100%,
    0 calc(100% - 12px)
  );

  &::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 2;
    pointer-events: none;
    background:
      linear-gradient(var(--cyan), var(--cyan)) left top / 16px 2px no-repeat,
      linear-gradient(var(--cyan), var(--cyan)) left top / 2px 16px no-repeat,
      linear-gradient(var(--cyan), var(--cyan)) right bottom / 16px 2px no-repeat,
      linear-gradient(var(--cyan), var(--cyan)) right bottom / 2px 16px no-repeat;
    opacity: 0.58;
  }
}

.cs-panel__head {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  min-height: 2.6rem;
  margin: 0 -1.15rem 0.8rem;
  padding: 0.45rem 1.15rem;
  background: linear-gradient(90deg, rgba(28, 68, 94, 0.42), rgba(20, 44, 68, 0.08));
  border-bottom: 1px solid var(--line);
  font-size: 0.95rem;
  font-weight: 600;
  color: var(--ui-text);

  &::after {
    content: '';
    position: absolute;
    left: 0;
    bottom: -1px;
    width: 92px;
    height: 1px;
    background: linear-gradient(90deg, var(--cyan), transparent);
  }
}

/* 左右两列、每列五条：按列填充（左列 1-5，右列 6-10），时间与指令同一行；
   列表填满面板剩余高度，行高 1fr 随面板拉伸均分 */
.cs-logs {
  flex: 1 1 auto;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-template-rows: repeat(5, minmax(0, 1fr));
  grid-auto-flow: column;
  gap: 0.4rem 0.6rem;
}

.cs-logline {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  min-width: 0;
  padding: 0.4rem 0.55rem;
  font-size: 0.8rem;
  color: var(--ui-text-2);

  time {
    flex: none;
    font-family: var(--ui-font-mono);
    font-size: 0.72rem;
    font-variant-numeric: tabular-nums;
    color: var(--ui-text-3);
  }

  span {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &.is-ok span {
    color: var(--ui-online);
  }
}

/* 快捷按钮组在面板内绝对居中（随左侧操作记录面板等高拉伸） */
.cs-quickgrid {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.55rem;
  width: calc(100% - 2.3rem);
}

.cs-quickbtn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  min-height: 2.6rem;
  padding: 0.5rem;
  font-size: 0.9rem;
  color: var(--ui-text-2);
  background: var(--ui-well);
  border: 1px solid var(--ui-line);
  border-radius: 2px;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    color 0.15s ease;

  svg {
    width: 1.15rem;
    height: 1.15rem;
    flex: none;
  }

  &:hover:not(:disabled) {
    border-color: var(--ui-accent-line);
    color: var(--ui-text);
  }
  &.is-primary {
    border-color: var(--ui-accent-line);
    color: var(--ui-accent);
  }
  &.is-danger {
    border-color: color-mix(in srgb, var(--ui-danger) 40%, transparent);
    color: var(--ui-danger);
  }

  /* 自动控制模式 / 下发中：整体禁用，压灰并锁鼠标指针 */
  &:disabled {
    cursor: not-allowed;
    opacity: 0.45;

    &.is-primary,
    &.is-danger,
    &:hover {
      color: var(--ui-text-2);
      border-color: var(--ui-line);
    }
  }

  /* 正在下发的按钮：可见度略高于其余禁用按钮，指针为进行中 */
  &.is-loading:disabled {
    opacity: 0.75;
    cursor: progress;
  }
}

/* ---------- 下发中转圈：替换按钮 SVG 图标位（is-loading 由 pendingCmd 驱动） ---------- */
.cs-spin {
  flex: none;
  width: 1.15rem;
  height: 1.15rem;
  border: 1.7px solid currentColor;
  border-top-color: transparent;
  border-radius: 50%;
  animation: cs-spin 0.7s linear infinite;
}

@keyframes cs-spin {
  to {
    transform: rotate(360deg);
  }
}

/* ---------- 抽屉详情 ---------- */
/* 头部用 EMS .panel__head 的渐变条 + 底边收口，右上角保留 Element Plus 关闭按钮 */
:deep(.el-drawer__header) {
  margin-bottom: 0;
  padding: 0.85rem 1.2rem;
  border-bottom: 1px solid var(--line);
  background: linear-gradient(90deg, rgba(28, 68, 94, 0.42), rgba(20, 44, 68, 0.08));
}

:deep(.el-drawer__close-btn) {
  color: var(--ui-text-2);
  transition: color 0.15s ease;

  &:hover {
    color: var(--cyan);
  }
}

.cs-drawer__head {
  min-width: 0;

  h2 {
    margin: 0;
    font-family: var(--ui-font-disp);
    font-size: 1.25rem;
    font-weight: 600;
    line-height: 1.3;
    color: var(--ui-text);
  }
}

.cs-drawer__body {
  padding-bottom: 1.5rem;
}

.cs-drawer__value {
  font-family: var(--ui-font-disp);
  font-size: 2.2rem;
  font-weight: 600;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  color: var(--ui-accent);
  margin-bottom: 0.5rem;
}

.cs-drawer__status {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.9rem;
  color: var(--ui-online);
  margin-bottom: 1.2rem;
}

.cs-dgrid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.55rem;
  margin-bottom: 1.2rem;

  > div {
    min-width: 0;
    padding: 0.7rem 0.75rem;
    background: var(--ui-well);
    border: 1px solid var(--ui-line);
    border-radius: 2px;
  }

  label {
    display: block;
    margin-bottom: 0.35rem;
    font-size: 0.78rem;
    color: var(--ui-text-3);
  }

  b {
    font-family: var(--ui-font-disp);
    font-size: 1rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--ui-text);
  }
}

.cs-dsec {
  margin: 1.2rem 0 0.6rem;
  padding-top: 0.9rem;
  border-top: 1px solid var(--ui-line);
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--ui-text-2);
}

.cs-dacts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.55rem;
}

.cs-dbtn {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  min-height: 2.5rem;
  padding: 0.45rem 0.3rem;
  font-size: 0.88rem;
  color: var(--ui-text-2);
  background: var(--ui-well);
  border: 1px solid var(--ui-line);
  border-radius: 2px;
  cursor: pointer;

  svg {
    width: 1.1rem;
    height: 1.1rem;
    flex: none;
  }
  &:hover:not(:disabled) {
    border-color: var(--ui-accent-line);
    color: var(--ui-text);
  }

  /* 自动控制模式：整体禁用，压灰并锁鼠标指针（激活态指令保持原色，仅锁交互） */
  &:disabled {
    cursor: not-allowed;
    opacity: 0.45;

    &:hover {
      color: var(--ui-text-2);
      border-color: var(--ui-line);
    }
  }

  /* 正在下发的按钮：可见度略高于其余禁用按钮，指针为进行中 */
  &.is-loading:disabled {
    opacity: 0.75;
    cursor: progress;
  }

  &.is-active {
    color: var(--ui-well);
    background: var(--ui-accent);
    border-color: var(--ui-accent);

    .cs-dbtn__lamp {
      background: var(--ui-online);
      box-shadow: 0 0 0.35rem var(--ui-online);
    }
  }

  &__lamp {
    position: absolute;
    top: 0.35rem;
    right: 0.35rem;
    width: 0.3rem;
    height: 0.3rem;
    border-radius: 1px;
    background: var(--ui-line-strong);
  }
}

/* ---------- 功率设置弹窗 ---------- */
.cs-power-form {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.7rem;

  label {
    flex: none;
    font-size: 0.92rem;
    color: var(--ui-text-2);
  }

  .cs-power-input {
    flex: 1;
  }

  .cs-power-unit {
    flex: none;
    font-size: 0.92rem;
    color: var(--ui-text-3);
  }
}

.cs-power-hint {
  flex-basis: 100%;
  margin: 0;
  font-size: 0.8rem;
  color: var(--ui-text-3);
}

/* ---------- 空态 ---------- */
.page-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.7rem;
  min-height: 16rem;
  border: 1px dashed var(--ui-line-strong);
  border-radius: 2px;
  text-align: center;
}

.empty-title {
  font-size: 1.25rem;
  font-weight: 600;
}
.empty-hint {
  font-size: 1rem;
  color: var(--ui-text-2);
}

/* 亮色主题：与 EMS html:not(.dark) .panel 的浅色钢面覆盖保持一致 */
html:not(.dark) {
  .cs-card,
  .cs-panel {
    background: linear-gradient(155deg, #ffffff 0%, #f1f6fa 100%);
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.7),
      0 12px 26px -20px rgba(30, 60, 90, 0.4);
  }

  .cs-card__head,
  .cs-panel__head {
    background: linear-gradient(90deg, rgba(30, 90, 140, 0.09), rgba(30, 90, 140, 0.02));
  }
}

/* ---------- 响应式 ---------- */
@media (max-width: 1180px) {
  .cs-card--pcs {
    grid-column: span 12;
  }
  .cs-card--bat,
  .cs-card--thp {
    grid-column: span 6;
  }
  .cs-ops__log,
  .cs-ops__quick {
    grid-column: span 12;
  }

  /* 快捷面板独占一行后绝对定位会塌陷，回退文档流；margin auto 在面板拉伸时垂直居中 */
  .cs-quickgrid {
    position: static;
    transform: none;
    width: auto;
    max-width: 28rem;
    margin: auto;
  }

  /* 窄屏卡片高度由内容决定，图表百分比高度无处参照，回退固定高度 */
  .cs-trend {
    flex: 0 0 auto;
    height: 9rem;
    min-height: 0;
  }
}

@media (max-width: 768px) {
  .cs-grid,
  .cs-ops {
    gap: 0.75rem;
  }

  .cs-card--bat,
  .cs-card--thp {
    grid-column: span 12;
  }

  /* 窄屏收小切角，避免削掉过多内容 */
  .cs-card,
  .cs-panel {
    clip-path: polygon(0 0, calc(100% - 9px) 0, 100% 9px, 100% 100%, 9px 100%, 0 calc(100% - 9px));
  }

  .cs-metrics {
    grid-template-columns: 1fr;
  }
  /* 窄屏操作记录改单列十行，恢复按行填充 */
  .cs-logs {
    grid-template-columns: 1fr;
    grid-template-rows: none;
    grid-auto-flow: row;
  }

  /* 手机端触控优化：卡片右上角详情入口加大图标与热区（原图标仅约 19px，难点中） */
  .cs-detail-btn {
    padding: 0.35rem;

    svg {
      width: 1.5rem;
      height: 1.5rem;
    }
  }

  /* 手机端文本防溢出：抽屉明细标签/数值超长折行（不裁断），状态行允许换行 */
  .cs-dgrid {
    > div {
      min-width: 0;
    }

    label,
    b {
      overflow-wrap: anywhere;
      white-space: normal;
    }
  }
  .cs-drawer__status {
    flex-wrap: wrap;
  }
  .cs-drawer__value {
    overflow-wrap: anywhere;
  }
}

@media (max-width: 420px) {
  .cs-hero b {
    font-size: 2rem;
  }
  .cs-dgrid {
    grid-template-columns: 1fr;
  }
}

/* 抽屉宽度在窄屏下自适应 */
:deep(.cs-drawer) {
  max-width: 100vw;
}

@media (max-width: 420px) {
  :deep(.cs-drawer) {
    width: 100vw !important;
  }
}
</style>
