// 柜体类接口统一走 cabinetRequest：直连当前绑定柜体的从机 IP（仅换源，见 utils/cabinet.ts）
import { cabinetRequest as request } from '@/utils/request'

/** 查询参数：设备类型（如 BCU），缺省查询全部 */
interface Params {
  device_type?: string
  brand?: string
  mode?: string
  switch?: 0 | 1
  cmd?: string
  power?: number
}

/**
 * 设备信息（GET /findDeviceMsg 迂数组，此处为其中一个元素）。
 * 字段与后端返回一一对应：snake_case 原样保留（含后端拼写的 formart_data_type）。
 */
export interface DeviceMsg {
  /** 设备名称 */
  name: string
  /** 数据时间（yyyyMMddHHmm，如 202611061106） */
  date: string
  /** 从机地址 */
  address: number
  /** 设备类型（BCU / PCS …） */
  device_type: string
  /** 通讯协议 */
  protocol: string
  /** 连接地址（IP） */
  connect_address: string
  /** 连接参数（串口为「波特率,数据位,校验,停止位」） */
  connect_params: string
  /** 品牌 */
  brand: string
  /** 设备型号 */
  mode: string
  /** 程序版本 */
  version: string
  /** 终端号 */
  ter_no: string
  /** 是否在线：1 在线 / 0 离线 */
  status: number
  /** 端口 */
  port: number
  /** 机号 */
  no: number
  /** 采集任务列表 */
  tasks: DeviceTask[]
}

/** 采集任务：一次批量寄存器读取及其点表 */
export interface DeviceTask {
  id: number
  brand: string
  mode: string
  /** 所属设备号 */
  dev_no: number
  /** 任务名称 */
  name: string
  task_value: number
  /** Modbus 功能码（3 = 读保持寄存器…） */
  function_code: number
  /** 采集周期（ms） */
  car_time: number
  /** 起始寄存器地址 */
  start_address: number
  /** 结束寄存器地址 */
  end_address: number
  is_enable: number
  task_type: number
  no: number
  /** 任务点表 */
  points: DevicePoint[]
}

/** 点位：采集点配置与实时值 */
export interface DevicePoint {
  id: number
  brand: string
  mode: string
  dev_no: number
  /** 点位键（如 0x0210） */
  point_key: string
  /** 点位名称 */
  name: string
  /** 寄存器地址 */
  address: number
  /** 位序翻转：0 否 / 1 是 */
  bit_flip: number
  /** 倍率 */
  multi: number
  /** 计算偏移 */
  calc_offset: number
  /** 单位 */
  unit: string
  /** 格式数据类型（后端原样拼写 formart） */
  formart_data_type: string
  /** 消息类型（INFO / ALARM …） */
  msg_type: string
  is_enable: number
  /** 告警级别 */
  level: number
  /** 数据类型（INT16 / …） */
  data_type: string
  /** 计算表达式 */
  expr: string
  /** 故障码（0 = 非故障点） */
  fault_code: number
  /** 字节数 */
  data_len: number
  sync_address: number
  /** 字节序 */
  endian: number
  core_address: number
  cloud_address: number
  /** 存储周期 */
  save: number
  /** 英文名称 */
  en_name: string | null
  /** 实时值 */
  o_val: number
  /** 配置值 */
  c_val: number
  /** 块值 */
  b_val: number
  /** 校准值 */
  cf_val: number
}

/**
 * 设备信息 + 任务 + 点表（真实接口）。
 * dedupe：自动刷新与手动刷新并发时取消前一个相同请求。
 */
export const deviceMsg = (params?: Params) => {
  return request.get<DeviceMsg[]>('/findDeviceMsg', {
    params,
    dedupe: true,
  })
}

export interface RunMode {
  /** 不动作 */
  0: 0
  /** 停机 */
  1: 1
  /** 并网运行 */
  2: 2
  /** 离网运行 */
  3: 3
  /** 紧急停机 */
  9: 9
}

/**
 * 获取储能运行模式
 */
export const getRunModes = () => {
  return request.get<RunMode>('/mode/switch')
}

/** 点位编辑表单参数（task_type 12 / 13 的点表「编辑」弹窗的数据结构，name 仅为标识可缺省） */
export interface PointEditParams {
  /** 点位名称 */
  name?: string
  brand: string
  dev_no: number
  mode: string
  /** 寄存器地址 */
  address: number
  /** Modbus 功能码（4 = 04 读输入寄存器 / 6 = 06 写单个寄存器 / 10 = 10 写多个寄存器） */
  function_code: number
  /** 写入值（整型） */
  val: number
}

/**
 * 提交点位编辑（POST，set/allVal）。
 * 后端把参数放在 URL 查询字符串上（DevTools 里表现为 Query string parameters，body 为空）：
 * 用 axios 的 params 配置传对象即可，序列化与 URL 编码由 axios 完成，无需手动拼接。
 */
export const editPoint = (data: PointEditParams) => {
  return request.post<void>('set/allVal', null, { params: data })
}
