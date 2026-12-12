/**
 * 能源控制柜（单线图电池簇内缩放展示 / 弹窗原尺寸展示）数据结构
 */
export type CabinetState = 'run' | 'idle' | 'warn' | 'off'

export interface Cabinet {
  /** 柜体编号（如 CAB-A01） */
  id: string
  /** 关联设备 id（MOCK_DEVICES / 路由参数用） */
  deviceId: number
  /** 设备名称 */
  name: string
  state: CabinetState
  /** 电压 V */
  voltage: number
  /** 电流 A */
  current: number
  /** 有功功率 kW */
  power: number
  /** 功率因数 */
  pf: number
  /** 柜内温度 °C */
  temp: number
  /** 今日电量 kWh */
  today: number
  /** 运行效率 % */
  eff: number
  /** 屏内迷你曲线数据 */
  wave: number[]
}

/** 状态 → 品牌色 */
export const STATE_COLORS: Record<CabinetState, string> = {
  run: '#35e0d0',
  idle: '#4d92ff',
  warn: '#ffb648',
  off: '#5d7d99',
}

/** 阵列列数：超过 6 柜排 4 列，否则 3 列，保证两行排满（单线图电池簇内与弹窗共用） */
export const cabinetColumns = (count: number) => (count > 6 ? 4 : 3)
