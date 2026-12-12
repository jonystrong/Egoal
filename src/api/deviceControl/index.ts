// 柜体类接口统一走 cabinetRequest：直连当前绑定柜体的从机 IP（仅换源，见 utils/cabinet.ts）
import { cabinetRequest as request, type HttpRequestConfig } from '@/utils/request'

/**
 * 设备控制接口（c_hub HTTP 服务，约定见《设备控制页面接口文档.md》）：
 * - 控制类接口（全局开关 / PCS / BCU / TMS）已按文档对齐：所有参数（含 POST）
 *   均通过 URL Query String 传递，无 JSON 请求体；成功时 data 回显所设命令字 / 数值；
 * - 路径拼写以文档为准：atuo、acticePower 为后端既有拼写，勿自行「纠正」。
 *
 * 实时数据：全站仅一条 websocket 连接（客户端 /ws/coreData，vite 代理去前缀后转发
 * 后端 /coreData），帧结构 [{ address, val }, ...]；地址 / 特殊值见
 * 《ModbusSlave点位设计v1.0.xlsx》「核心读取点位」sheet，映射集中在 ADDRESS_MAP / POINT_ENUMS。
 */

/* ---------- 实时推送（websocket /coreData，单连接） ---------- */

/** websocket 实时推送地址（唯一连接；客户端 /ws/coreData → 代理转发后端 /coreData） */
export const CONTROL_WS_URL = 'ws/coreData'

/** 推送点位：address 为点表「核心读取点位」地址列，val 为寄存器原始值 */
export interface CorePoint {
  address: number
  val: number
}

/** websocket 推送帧：点位数组，约 1s 一帧 */
export type CoreDataFrame = CorePoint[]

/** 点表通用无效值（0xFFFF）：无数据 / 未采集，页面统一展示「—」 */
export const INVALID_VAL = 65535

/* ---------- PCS 功率趋势（实时推送逐点积累，约 1s 一个点，仅前端内存保存） ---------- */

/** PCS 实时状态（null = 尚未收到 / 点表无效值；字段与点表「核心读取点位」PCS信息一致） */
export interface PcsStatus {
  /** 额定功率 kW addr1 */
  rated_power: number | null
  /** 实时有功功率 kW addr2（负充正放） */
  power: number | null
  /** 交流A或AB相电压 V addr6 */
  voltage_a: number | null
  /** 交流B或BC相电压 V addr7 */
  voltage_b: number | null
  /** 交流C或CA相电压 V addr8 */
  voltage_c: number | null
  /** A相电流 A addr9 */
  current_a: number | null
  /** B相电流 A addr10 */
  current_b: number | null
  /** C相电流 A addr11 */
  current_c: number | null
  /** 实时无功功率 kvar addr12 */
  reactive_power: number | null
  /** 模块温度 °C addr13（多模块取最高） */
  temperature: number | null
  /** 频率 addr14（点表未标注单位与分辨率） */
  frequency: number | null
  /** 并离网状态 addr15：5 并网 / 6 离网 */
  grid_state: number | null
  /** 充放电状态 addr16：7 充电 / 8 放电 */
  charge_state: number | null
  /** 启动状态 addr17：2 停机 / 3 开机 / 99 故障 */
  run_state: number | null
  /** 目标功率 kW（点表暂无读取地址；本地下发后先本地回显，供功率设置弹窗预填） */
  target_power: number | null
}

/**
 * 电池（BMS）实时状态（null = 尚未收到 / 点表无效值；字段与点表「核心读取点位」BMS信息一致，
 * 内部SOC addr22 点表备注「不对外展示」未收录）
 */
export interface BatteryStatus {
  /** SOC % addr20 */
  soc: number | null
  /** SOH % addr21 */
  soh: number | null
  /** 允许充电电流 A addr23 */
  charge_cur_limit: number | null
  /** 允许放电电流 A addr24 */
  discharge_cur_limit: number | null
  /** 累计电压 V addr25 */
  dc_voltage: number | null
  /** 簇电压 V addr26 */
  cluster_voltage: number | null
  /** 簇电流 A addr27 */
  dc_current: number | null
  /** 高压箱最高温度 °C addr28 */
  hvbox_max_temp: number | null
  /** 预充状态 addr30（点表未提供字典，按原始值展示） */
  precharge_status: number | null
  /** 运行状态 addr31（点表未提供字典，按原始值展示） */
  system_status: number | null
  /** 最高单体电压 V addr32 */
  max_cell_voltage: number | null
  /** 最低单体电压 V addr33 */
  min_cell_voltage: number | null
  /** 平均单体电压 V addr34 */
  avg_cell_voltage: number | null
  /** 最高单体温度 °C addr35 */
  max_cell_temp: number | null
  /** 最低单体温度 °C addr36 */
  min_cell_temp: number | null
  /** 平均单体温度 °C addr37 */
  avg_temp: number | null
  /** 最高极柱温度 °C addr38 */
  max_pole_temp: number | null
  /** 最大允许充电功率 kW addr39 */
  max_charge_power: number | null
  /** 最大允许放电功率 kW addr40 */
  max_discharge_power: number | null
  /** 正接触器状态 addr43：0 断开 / 1 合上 */
  contactor_pos: number | null
  /** 负接触器状态 addr44：0 断开 / 1 合上 */
  contactor_neg: number | null
}

/** 温控（冷源）实时状态（null = 尚未收到 / 点表无效值） */
export interface TctrlStatus {
  /** 开关机状态 addr60：0 关机 / 1 开机 */
  run_state: number | null
  /** 模式 addr61：0 停止 / 1 内循环 / 2 制冷 / 3 加热 / 4 全自动 */
  mode: number | null
  /** 回水温度 °C addr63 */
  inlet_temp: number | null
  /** 出水温度 °C addr62 */
  outlet_temp: number | null
  /** 进水压力 Bar addr64 */
  inlet_pressure: number | null
  /** 出水压力 Bar addr65 */
  outlet_pressure: number | null
  /** 环境温度 °C addr66 */
  ambient_temp: number | null
}

/**
 * 核心读取点位 → 页面字段映射（地址见点表 v1.0「核心读取点位」sheet）。
 * 推送 val 为寄存器原始值，不做倍率换算，按原值展示。
 */
export const ADDRESS_MAP: Record<number, { target: 'pcs' | 'bat' | 'tctrl'; key: string }> = {
  // PCS 信息（设备状态1/2/3 addr3-5 点表旧定义，页面不展示不采集）
  1: { target: 'pcs', key: 'rated_power' },
  2: { target: 'pcs', key: 'power' },
  6: { target: 'pcs', key: 'voltage_a' },
  7: { target: 'pcs', key: 'voltage_b' },
  8: { target: 'pcs', key: 'voltage_c' },
  9: { target: 'pcs', key: 'current_a' },
  10: { target: 'pcs', key: 'current_b' },
  11: { target: 'pcs', key: 'current_c' },
  12: { target: 'pcs', key: 'reactive_power' },
  13: { target: 'pcs', key: 'temperature' },
  14: { target: 'pcs', key: 'frequency' },
  15: { target: 'pcs', key: 'grid_state' },
  16: { target: 'pcs', key: 'charge_state' },
  17: { target: 'pcs', key: 'run_state' },
  // BMS 信息（内部SOC addr22 点表备注「不对外展示」，未收录）
  20: { target: 'bat', key: 'soc' },
  21: { target: 'bat', key: 'soh' },
  23: { target: 'bat', key: 'charge_cur_limit' },
  24: { target: 'bat', key: 'discharge_cur_limit' },
  25: { target: 'bat', key: 'dc_voltage' },
  26: { target: 'bat', key: 'cluster_voltage' },
  27: { target: 'bat', key: 'dc_current' },
  28: { target: 'bat', key: 'hvbox_max_temp' },
  30: { target: 'bat', key: 'precharge_status' },
  31: { target: 'bat', key: 'system_status' },
  32: { target: 'bat', key: 'max_cell_voltage' },
  33: { target: 'bat', key: 'min_cell_voltage' },
  34: { target: 'bat', key: 'avg_cell_voltage' },
  35: { target: 'bat', key: 'max_cell_temp' },
  36: { target: 'bat', key: 'min_cell_temp' },
  37: { target: 'bat', key: 'avg_temp' },
  38: { target: 'bat', key: 'max_pole_temp' },
  39: { target: 'bat', key: 'max_charge_power' },
  40: { target: 'bat', key: 'max_discharge_power' },
  43: { target: 'bat', key: 'contactor_pos' },
  44: { target: 'bat', key: 'contactor_neg' },
  // 冷源信息
  60: { target: 'tctrl', key: 'run_state' },
  61: { target: 'tctrl', key: 'mode' },
  62: { target: 'tctrl', key: 'outlet_temp' },
  63: { target: 'tctrl', key: 'inlet_temp' },
  64: { target: 'tctrl', key: 'inlet_pressure' },
  65: { target: 'tctrl', key: 'outlet_pressure' },
  66: { target: 'tctrl', key: 'ambient_temp' },
}

/**
 * 点表「备注」列特殊值字典：地址 → 值 → i18n key（deviceSetting.csVal_*）。
 * 仅收录备注中明确给出的枚举；未收录值按原始数值展示。
 */
export const POINT_ENUMS: Record<number, Record<number, string>> = {
  15: { 5: 'csValGrid', 6: 'csValOffGrid' },
  16: { 7: 'csValCharge', 8: 'csValDischarge' },
  17: { 2: 'csValStop', 3: 'csValStart', 99: 'csValFault' },
  43: { 0: 'csValContOpen', 1: 'csValContClosed' },
  44: { 0: 'csValContOpen', 1: 'csValContClosed' },
  60: { 0: 'csValTmsOff', 1: 'csValTmsOn' },
  61: {
    0: 'csValModeStop',
    1: 'csValModeCycle',
    2: 'csValModeCool',
    3: 'csValModeHeat',
    4: 'csValModeAuto',
  },
}

/* ---------- 事件记录查询（GET /find/event，Query 传参 cmd = 最近 N 条） ---------- */

/** 事件记录：time_key 为 UTC epoch 秒，addr_key 为事件类型编码，value 为事件关联值 */
export interface SecEvent {
  /** UTC epoch 秒 */
  time_key: number
  /** 事件类型编码（见 EVENT_ENUMS） */
  addr_key: number
  /** 事件关联值：状态枚举值，或功率变化数值（事件 3 kW / 4 kvar） */
  value: number
}

/**
 * 事件类型编码 → i18n key（deviceSetting.ev*），见接口文档事件表：
 * 0 手自动切换 / 1 PCS 开关机 / 2 PCS 复位 / 3 PCS 有功功率变化 / 4 PCS 无功功率变化 /
 * 5 PCS 模式设置 / 30 电池复位 / 31 电池上下高压 / 60 液冷开关 / 61 液冷模式设置 /
 * 80 储能运行模式设置 / 99 急停；未收录编码视为寄存器地址，页面回显「地址 N · 写入值 V」。
 */
export const EVENT_ENUMS: Record<number, string> = {
  0: 'ev0',
  1: 'ev1',
  2: 'ev2',
  3: 'ev3',
  4: 'ev4',
  5: 'ev5',
  30: 'ev30',
  31: 'ev31',
  60: 'ev60',
  61: 'ev61',
  80: 'ev80',
  99: 'ev99',
}

/**
 * 事件值字典：addr_key → value → i18n key（复用 csVal*）；缺失条目按数值（功率类带单位）展示。
 * 事件 2/30 值 0 为 NULL 不设条目（仅展示事件名）；99 急停无关联值。
 */
export const EVENT_VALUE_ENUMS: Record<number, Record<number, string>> = {
  0: { 0: 'evValManual', 1: 'evValAuto' },
  1: { 0: 'csValStop', 1: 'csValStart' },
  2: { 0: 'evValCloseReset', 1: 'evValReset' },
  5: { 4: 'csValGrid', 5: 'csValOffGrid' },
  30: { 1: 'evValReset' },
  31: { 0: 'evValClose', 1: 'evValOpen' },
  60: { 0: 'csValTmsOff', 1: 'csValTmsOn' },
  61: {
    0: 'csValModeStop',
    1: 'csValModeCycle',
    2: 'csValModeCool',
    3: 'csValModeHeat',
    4: 'csValModeAuto',
  },
  80: {
    0: 'evValModeNone',
    1: 'csValStop',
    2: 'evValModeGrid',
    3: 'evValModeOffGrid',
    9: 'evValEmergency',
  },
}

/* ---------- 全局状态开关（参数名 switch，Query String 传递） ---------- */

/** 开关 / 状态值：0 / 1 */
export type SwitchValue = 0 | 1

/** 获取 WS 广播开关 */
export const getWsSwitch = () => request.get<SwitchValue>('/ws/switch')

/** 设置 WS 广播开关（成功 data 回显所设值） */
export const setWsSwitch = (value: SwitchValue) =>
  request.post<SwitchValue>('/ws/switch', null, { params: { switch: value } })

/** 获取手动 / 自动状态：0 自动 / 1 手动（路径 atuo 为后端既有拼写；可传 silent 用于初始化回显） */
export const getAutoSwitch = (config?: HttpRequestConfig) =>
  request.get<SwitchValue>('/atuo/switch', config)

/** 设置手动 / 自动状态（成功 data 回显所设值） */
export const setAutoSwitch = (value: SwitchValue) =>
  request.post<SwitchValue>('/atuo/switch', null, { params: { switch: value } })

/* ---------- 储能运行模式 ---------- */

/** 储能运行模式：0 不动作 / 1 停机 / 2 并网运行 / 3 离网运行 / 9 紧急停机 */
export type EssMode = 0 | 1 | 2 | 3 | 9

/** 获取储能运行模式 */
export const getEssMode = () => request.get<EssMode>('/mode/switch')

/** 设置储能运行模式（成功 data 回显所设值） */
export const setEssMode = (value: EssMode) =>
  request.post<EssMode>('/mode/switch', null, { params: { switch: value } })

/* ---------- PCS 控制（命令字经后端统一分发函数校验，非法值返回 400 参数错误） ---------- */

/** PCS 启停命令字：0 停机 / 1 启动 */
export type PcsStartCmd = 0 | 1
/** PCS 复位命令字：0 NULL / 1 复位 */
export type PcsResetCmd = 0 | 1
/** PCS 工作模式命令字：4 并网 / 5 离网 */
export type PcsModeCmd = 4 | 5

/** PCS 曲线历史单条序列（value 与 xAxis.time_key 按下标一一对应） */
export interface PcsCurveSeries {
  /** 点位地址（点表地址列，如 2062 / 2063） */
  addr_key: number
  /** 采样值序列，与 time_key 等长；null = 该时刻无数据 */
  value: Array<number | null>
}

/** PCS 曲线历史数据（GET /find/psc/power） */
export interface PcsCurveHistory {
  /** 横轴：type 为轴类型（当前固定 category）；time_key 为秒级 Unix 时间戳序列 */
  xAxis: {
    type: string
    /** 秒级 Unix 时间戳，与各序列 value 等长 */
    time_key: number[]
  }
  /** 各点位序列 */
  series: PcsCurveSeries[]
}

/** PCS 曲线采样点：[毫秒级 Unix 时间戳, 功率值]（value 为 null = 该时刻无数据，曲线断开不连线；
 *  ECharts time 轴按毫秒解释数值，历史接口的秒级时间戳需 ×1000） */
export type PcsCurvePoint = [number, number | null]

/** 获取 PCS 曲线历史数据 */
export const getPcsCurveHistory = () => request.get<PcsCurveHistory>('/find/psc/power')

/** 查询最近 cmd 条事件记录（最近操作列表数据源；数据库异常后端返回空数组） */
export const getEventRecords = (cmd: number) =>
  request.get<SecEvent[]>('/find/event', { params: { cmd } })

/** PCS 启动控制 */
export const setPcsStart = (cmd: PcsStartCmd) =>
  request.post<PcsStartCmd>('/pcs/start', null, { params: { cmd } })

/** PCS 复位命令 */
export const setPcsReset = (cmd: PcsResetCmd) =>
  request.post<PcsResetCmd>('/pcs/reset', null, { params: { cmd } })

/** PCS 工作模式设定（并网 / 离网） */
export const setPcsMode = (cmd: PcsModeCmd) =>
  request.post<PcsModeCmd>('/pcs/mode', null, { params: { cmd } })

/** PCS 交流有功设定（i16：-32768 ~ 32767，缺失 / 越界后端按 0 处理；路径 acticePower 为后端既有拼写） */
export const setPcsActivePower = (power: number) =>
  request.post<number>('/pcs/acticePower', null, { params: { power } })

/** PCS 交流无功设定（i16，支持负值；缺失 / 越界后端按 0 处理） */
export const setPcsReactivePower = (power: number) =>
  request.post<number>('/pcs/reactivePower', null, { params: { power } })

/* ---------- BCU（电池二级 BMS）控制 ---------- */

/** BCU 重置命令字：0 NULL / 1 重置 */
export type BcuResetCmd = 0 | 1
/** BCU 开关命令字：0 关 / 1 开 */
export type BcuSwitchCmd = 0 | 1

/** 电池二级 BMS 重置指令 */
export const setBcuReset = (cmd: BcuResetCmd) =>
  request.post<BcuResetCmd>('/bcu/reset', null, { params: { cmd } })

/** 电池二级 BMS 开关控制 */
export const setBcuSwitch = (cmd: BcuSwitchCmd) =>
  request.post<BcuSwitchCmd>('/bcu/switch', null, { params: { cmd } })

/* ---------- TMS（液冷）控制 ---------- */

/** TMS 启停命令字：0 关机 / 1 开机 */
export type TmsStartCmd = 0 | 1
/** TMS 模式命令字：0 停止 / 1 内循环 / 2 制冷 / 3 加热 / 4 全自动 */
export type TmsModeCmd = 0 | 1 | 2 | 3 | 4

/** 液冷启动控制 */
export const setTmsStart = (cmd: TmsStartCmd) =>
  request.post<TmsStartCmd>('/tms/start', null, { params: { cmd } })

/** 液冷模式控制 */
export const setTmsMode = (cmd: TmsModeCmd) =>
  request.post<TmsModeCmd>('/tms/mode', null, { params: { cmd } })
