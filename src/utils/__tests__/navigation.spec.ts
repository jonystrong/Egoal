import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RouteLocationRaw } from 'vue-router'
import type { DeviceItem } from '@/api/test'
import { gotoEss } from '../navigation'

/** 路由替身：记录 SPA 跳转目标 */
function createRouterMock() {
  return { push: vi.fn<(to: RouteLocationRaw) => void>() }
}

const DEVICE: DeviceItem = {
  id: 3,
  name: '储能变流器 PCS-01',
  type: 'SC500HV',
  status: 'online',
  ip: '192.168.2.11',
  location: '储能集装箱 A',
  createTime: '2026-03-15 14:02',
}

const ESS_ROUTE = { name: 'ess', params: { id: '3' } }

afterEach(() => {
  vi.clearAllMocks()
})

describe('gotoEss', () => {
  it('SPA 路由跳转到 /ess/<设备id>（不再按柜体 IP 整页重载）', () => {
    const router = createRouterMock()

    gotoEss(router, DEVICE)

    expect(router.push).toHaveBeenCalledExactlyOnceWith(ESS_ROUTE)
  })

  it('柜体 IP 缺失：告警提示，跳转照常（柜体接口回落默认源）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const router = createRouterMock()

    gotoEss(router, { ...DEVICE, ip: '' })

    expect(warn).toHaveBeenCalledOnce()
    expect(router.push).toHaveBeenCalledExactlyOnceWith(ESS_ROUTE)
    warn.mockRestore()
  })
})
