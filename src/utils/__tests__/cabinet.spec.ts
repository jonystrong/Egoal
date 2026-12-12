import { afterEach, describe, expect, it, vi } from 'vitest'

type Cabinet = typeof import('../cabinet')

/**
 * 模块内持有当前柜体 IP，端口等环境量也在模块求值时读取：
 * 需要覆盖环境变量时先 vi.stubEnv，再经 loadCabinet 清空模块缓存重新导入。
 */
async function loadCabinet(): Promise<Cabinet> {
  vi.resetModules()
  return await import('../cabinet')
}

/** location 替身：cabinet 读取 window.location.protocol 决定 http(s)/ws(s) */
const locationMock = { protocol: 'http:' }

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  locationMock.protocol = 'http:'
})

describe('cabinetHttpOrigin', () => {
  it('已绑定柜体：当前协议 + 主机 + 统一 HTTP 端口（8082）', async () => {
    const { cabinetHttpOrigin, setCabinetIp } = await loadCabinet()

    setCabinetIp('192.168.2.11')

    expect(cabinetHttpOrigin()).toBe('http://192.168.2.11:8082')
  })

  it('ip 字段残留端口 / 协议 / 路径：剥掉后按统一端口拼接', async () => {
    const { cabinetHttpOrigin, setCabinetIp } = await loadCabinet()

    setCabinetIp('192.168.2.11:8090')
    expect(cabinetHttpOrigin()).toBe('http://192.168.2.11:8082')

    setCabinetIp('http://192.168.2.11:8090/ess')
    expect(cabinetHttpOrigin()).toBe('http://192.168.2.11:8082')
  })

  it('HTTP 端口可由 .env 覆盖（VITE_HTTP_PORT）', async () => {
    vi.stubEnv('VITE_HTTP_PORT', '9099')
    const { cabinetHttpOrigin, setCabinetIp } = await loadCabinet()

    setCabinetIp('192.168.2.11')

    expect(cabinetHttpOrigin()).toBe('http://192.168.2.11:9099')
  })

  it('https 页面：源协议跟随当前页面', async () => {
    locationMock.protocol = 'https:'
    vi.stubGlobal('location', locationMock)
    const { cabinetHttpOrigin, setCabinetIp } = await loadCabinet()

    setCabinetIp('192.168.2.11')

    expect(cabinetHttpOrigin()).toBe('https://192.168.2.11:8082')
  })

  it('未绑定柜体：返回空串（回落默认源）', async () => {
    const { cabinetHttpOrigin } = await loadCabinet()

    expect(cabinetHttpOrigin()).toBe('')
  })
})

describe('cabinetWsUrl', () => {
  it('未绑定柜体：绝对路径走 vite 代理（不依赖页面所在路径），容错缺省前导斜杠', async () => {
    const { cabinetWsUrl } = await loadCabinet()

    expect(cabinetWsUrl('ws/coreData')).toBe('/ws/coreData')
    expect(cabinetWsUrl('/ws/coreData')).toBe('/ws/coreData')
  })

  it('已绑定柜体：ws 协议 + 主机 + 统一 WS 端口（8083，与 HTTP 端口区分）+ 原路径', async () => {
    const { cabinetWsUrl, setCabinetIp } = await loadCabinet()

    setCabinetIp('192.168.2.11:8090')

    expect(cabinetWsUrl('ws/coreData')).toBe('ws://192.168.2.11:8083/ws/coreData')
  })

  it('WS 端口可由 .env 覆盖（VITE_WS_PORT）', async () => {
    vi.stubEnv('VITE_WS_PORT', '9098')
    const { cabinetWsUrl, setCabinetIp } = await loadCabinet()

    setCabinetIp('192.168.2.11')

    expect(cabinetWsUrl('ws/coreData')).toBe('ws://192.168.2.11:9098/ws/coreData')
  })

  it('https 页面：ws 协议升级为 wss', async () => {
    locationMock.protocol = 'https:'
    vi.stubGlobal('location', locationMock)
    const { cabinetWsUrl, setCabinetIp } = await loadCabinet()

    setCabinetIp('192.168.2.11')

    expect(cabinetWsUrl('ws/coreData')).toBe('wss://192.168.2.11:8083/ws/coreData')
  })
})

describe('setCabinetIp', () => {
  it('传 null 清除绑定：回落默认源与代理路径', async () => {
    const { cabinetHttpOrigin, cabinetWsUrl, setCabinetIp } = await loadCabinet()

    setCabinetIp('192.168.2.11')
    setCabinetIp(null)

    expect(cabinetHttpOrigin()).toBe('')
    expect(cabinetWsUrl('ws/coreData')).toBe('/ws/coreData')
  })
})
