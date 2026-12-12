import { request } from '@/utils/request'
import type { HttpRequestConfig } from '@/utils/request'

const testApi = '/test'

type ListParams = {
  pageNum: number
  pageSize: number
}

export type DeviceItem = {
  id: number
  /** 设备名称 */
  name: string
  /** 设备型号 */
  type: string
  /** 运行状态：online 在线 / alarm 告警 / offline 离线 */
  status: string
  /** 设备（从机）IP：仅主机地址，HTTP/WS 端口由统一配置注入（见 utils/cabinet.ts 与 .env） */
  ip: string
  /** 安装位置 */
  location: string
  /** 接入时间 */
  createTime: string
}

export function getDeviceList(params: ListParams, config?: HttpRequestConfig) {
  return request.get<DeviceItem[]>(testApi, { params, ...config })
}

/** 演示设备清单：后端接口未就绪时的兜底数据（列表页与详情查询共用） */
export const MOCK_DEVICES: DeviceItem[] = [
  {
    id: 1,
    name: '光伏逆变器 INV-01',
    type: 'SUN2000-100KTL',
    status: 'online',
    ip: '172.16.60.243',
    location: '1#厂房屋面',
    createTime: '2026-03-12 09:30',
  },
  {
    id: 2,
    name: '光伏逆变器 INV-02',
    type: 'SUN2000-100KTL',
    status: 'online',
    ip: '172.16.61.177',
    location: '2#厂房屋面',
    createTime: '2026-03-12 09:35',
  },
  {
    id: 3,
    name: '储能变流器 PCS-01',
    type: 'SC500HV',
    status: 'online',
    ip: '192.168.2.11',
    location: '储能集装箱 A',
    createTime: '2026-03-15 14:02',
  },
  {
    id: 4,
    name: '电池管理单元 BMS-01',
    type: 'ESM-48100B2',
    status: 'alarm',
    ip: '192.168.2.12',
    location: '储能集装箱 A',
    createTime: '2026-03-15 14:06',
  },
  {
    id: 5,
    name: '智能电表 EM-01',
    type: 'DTSD1352',
    status: 'online',
    ip: '192.168.1.31',
    location: '1#配电室',
    createTime: '2026-03-18 10:41',
  },
  {
    id: 6,
    name: '智能电表 EM-02',
    type: 'DTSD1352',
    status: 'offline',
    ip: '192.168.1.32',
    location: '2#配电室',
    createTime: '2026-03-18 10:43',
  },
  {
    id: 7,
    name: '环境监测仪 ENV-01',
    type: 'WS600-SENSOR',
    status: 'online',
    ip: '192.168.3.8',
    location: '楼顶气象站',
    createTime: '2026-04-02 16:20',
  },
  {
    id: 8,
    name: '光储网关 GW-01',
    type: 'EAGOAL-GW200',
    status: 'online',
    ip: '192.168.1.1',
    location: '中央控制室',
    createTime: '2026-03-01 08:00',
  },
]

/**
 * 按 id 查询设备详情（ESS 页通过路由参数查询并绑定设备时调用）。
 * TODO: 后期替换为真实接口查询，当前返回演示数据。
 */
export async function getDeviceById(id: number): Promise<DeviceItem | null> {
  await new Promise((resolve) => setTimeout(resolve, 200)) // 模拟网络延迟
  return MOCK_DEVICES.find((d) => d.id === id) ?? null
}
