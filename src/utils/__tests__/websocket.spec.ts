import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SocketClient, SocketTimeoutError } from '../websocket'

/**
 * WebSocket 模拟实现：
 * - 测试通过 mockOpen / mockMessage / mockClose 手动驱动连接行为
 */
class MockWebSocket {
  static CONNECTING = 0
  static OPEN = 1
  static CLOSING = 2
  static CLOSED = 3

  static instances: MockWebSocket[] = []

  readyState = MockWebSocket.CONNECTING
  sent: string[] = []
  onopen: ((e: unknown) => void) | null = null
  onmessage: ((e: { data: string }) => void) | null = null
  onclose: ((e: unknown) => void) | null = null
  onerror: ((e: unknown) => void) | null = null

  constructor(public url: string) {
    MockWebSocket.instances.push(this)
  }

  send(data: string) {
    this.sent.push(data)
  }

  close() {
    this.mockClose()
  }

  /** 测试辅助：模拟连接成功 */
  mockOpen() {
    this.readyState = MockWebSocket.OPEN
    this.onopen?.({})
  }

  /** 测试辅助：模拟收到一条 JSON 消息 */
  mockMessage(data: unknown) {
    this.onmessage?.({ data: JSON.stringify(data) })
  }

  /** 测试辅助：模拟连接断开 */
  mockClose() {
    if (this.readyState === MockWebSocket.CLOSED) return
    this.readyState = MockWebSocket.CLOSED
    this.onclose?.({})
  }

  /** 测试辅助：取出最近一条已发送的 JSON 消息 */
  lastSent(): Record<string, any> {
    const raw = this.sent[this.sent.length - 1]
    if (!raw) throw new Error('没有已发送的消息')
    return JSON.parse(raw)
  }
}

const currentSocket = () => MockWebSocket.instances[MockWebSocket.instances.length - 1]!

beforeEach(() => {
  vi.useFakeTimers()
  MockWebSocket.instances = []
  vi.stubGlobal('WebSocket', MockWebSocket)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('SocketClient 生命周期', () => {
  it('connect 后 open，状态变为 open 并触发回调', () => {
    const onOpen = vi.fn<() => void>()
    const states: string[] = []
    const socket = new SocketClient({
      url: 'ws://test',
      onOpen,
      onStateChange: (s) => states.push(s),
    })
    socket.connect()

    expect(socket.state).toBe('connecting')
    currentSocket().mockOpen()

    expect(socket.state).toBe('open')
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(states).toEqual(['connecting', 'open'])
    socket.destroy()
  })

  it('connect 幂等，不会创建多个连接', () => {
    const socket = new SocketClient({ url: 'ws://test' })
    socket.connect()
    socket.connect()
    socket.connect()
    expect(MockWebSocket.instances).toHaveLength(1)
    socket.destroy()
  })

  it('未连接时发送的消息入队，连接成功后补发', async () => {
    const socket = new SocketClient({ url: 'ws://test' })
    socket.connect()

    const p = socket.request({ type: 'query' })
    // 连接中：尚未真正发出
    expect(currentSocket().sent).toHaveLength(0)

    currentSocket().mockOpen()
    const sent = currentSocket().lastSent()
    expect(sent.type).toBe('query')
    expect(sent.id).toBeTruthy()

    currentSocket().mockMessage({ id: sent.id, result: 'ok' })
    await expect(p).resolves.toMatchObject({ result: 'ok' })
    socket.destroy()
  })

  it('手动 close 后不自动重连，connect 可恢复', () => {
    const socket = new SocketClient({ url: 'ws://test' })
    socket.connect()
    currentSocket().mockOpen()

    socket.close()
    expect(socket.state).toBe('closed')

    vi.advanceTimersByTime(60_000)
    expect(MockWebSocket.instances).toHaveLength(1)

    socket.connect()
    currentSocket().mockOpen()
    expect(socket.state).toBe('open')
    socket.destroy()
  })

  it('destroy 后清理轮询、监听与 online 事件', () => {
    const removeSpy = vi.spyOn(window, 'removeEventListener')
    const socket = new SocketClient({ url: 'ws://test' })
    socket.connect()
    currentSocket().mockOpen()
    socket.on(vi.fn<(msg: any) => void>())
    socket.startPolling('t', { type: 'poll' }, { interval: 1000 })
    socket.destroy()

    expect(socket.state).toBe('closed')
    expect(removeSpy).toHaveBeenCalledWith('online', expect.any(Function))

    window.dispatchEvent(new Event('online'))
    expect(MockWebSocket.instances).toHaveLength(1) // 不再重连
  })
})

describe('SocketClient 请求/响应（nanoid 匹配）', () => {
  it('按 id 匹配响应并 resolve 整条消息', async () => {
    const socket = new SocketClient({ url: 'ws://test' })
    socket.connect()
    currentSocket().mockOpen()

    const p = socket.request({ type: 'getList', page: 1 })
    const sent = currentSocket().lastSent()
    expect(sent.page).toBe(1)
    expect(sent.id).toMatch(/^[\w-]{12}$/) // nanoid(12)

    currentSocket().mockMessage({ id: sent.id, result: 42 })
    await expect(p).resolves.toMatchObject({ result: 42 })
    socket.destroy()
  })

  it('非对象 payload 包装为 data 字段', async () => {
    const socket = new SocketClient({ url: 'ws://test' })
    socket.connect()
    currentSocket().mockOpen()

    const p = socket.request('raw-string')
    const sent = currentSocket().lastSent()
    expect(sent.data).toBe('raw-string')

    currentSocket().mockMessage({ id: sent.id, echo: true })
    await expect(p).resolves.toMatchObject({ echo: true })
    socket.destroy()
  })

  it('请求超时 reject SocketTimeoutError', async () => {
    const socket = new SocketClient({ url: 'ws://test' })
    socket.connect()
    currentSocket().mockOpen()

    const p = socket.request({ type: 'x' }, { timeout: 300 })
    p.catch(() => {}) // 先标记 rejection 已处理，避免 unhandled rejection 窗口
    await vi.advanceTimersByTimeAsync(300)
    await expect(p).rejects.toBeInstanceOf(SocketTimeoutError)
    socket.destroy()
  })

  it('等待响应期间断线，pending 请求统一 reject', async () => {
    const socket = new SocketClient({ url: 'ws://test' })
    socket.connect()
    currentSocket().mockOpen()

    const p = socket.request({ type: 'x' })
    currentSocket().mockClose()
    await expect(p).rejects.toThrow('连接已断开')
    socket.destroy()
  })

  it('连接未就绪且不可入队时（手动关闭），request 直接 reject', async () => {
    const socket = new SocketClient({ url: 'ws://test' })
    socket.close()
    await expect(socket.request({ type: 'x' })).rejects.toThrow('连接未就绪')
    socket.destroy()
  })

  it('推送消息广播给 on() 监听器，心跳回包不会', () => {
    const listener = vi.fn<(msg: any) => void>()
    const socket = new SocketClient({ url: 'ws://test' })
    socket.connect()
    currentSocket().mockOpen()
    socket.on(listener)

    currentSocket().mockMessage({ type: 'alarm', level: 1 })
    currentSocket().mockMessage({ type: 'pong' }) // 心跳回包被过滤
    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener.mock.calls[0]![0]).toMatchObject({ type: 'alarm' })
    socket.destroy()
  })
})

describe('SocketClient 心跳机制', () => {
  it('按间隔发送心跳，收到任何消息视为活跃', async () => {
    const socket = new SocketClient({
      url: 'ws://test',
      heartbeatInterval: 1000,
      heartbeatTimeout: 600,
    })
    socket.connect()
    currentSocket().mockOpen()

    await vi.advanceTimersByTimeAsync(1000)
    expect(currentSocket().lastSent().type).toBe('ping')

    // 服务端在每个间隔内及时回 pong，连接保持存活
    for (let i = 0; i < 5; i++) {
      currentSocket().mockMessage({ type: 'pong' })
      await vi.advanceTimersByTimeAsync(1000)
      expect(currentSocket().lastSent().type).toBe('ping')
    }
    expect(MockWebSocket.instances).toHaveLength(1)
    socket.destroy()
  })

  it('心跳超时判定假死，强制断开并重连', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(1) // 重连延迟固定为 expDelay
    const socket = new SocketClient({
      url: 'ws://test',
      heartbeatInterval: 1000,
      heartbeatTimeout: 600,
      reconnect: { baseDelay: 100 },
    })
    socket.connect()
    currentSocket().mockOpen()

    // t=1000 发出 ping，无回包；t=2000 检查超时 → 强制断开
    await vi.advanceTimersByTimeAsync(2000)
    expect(MockWebSocket.instances).toHaveLength(1)
    expect(socket.state).toBe('reconnecting')

    // t=2100 退避计时结束，新连接建立并恢复心跳
    await vi.advanceTimersByTimeAsync(100)
    expect(MockWebSocket.instances).toHaveLength(2)
    currentSocket().mockOpen()
    expect(socket.state).toBe('open')

    await vi.advanceTimersByTimeAsync(1000)
    expect(currentSocket().lastSent().type).toBe('ping')
    socket.destroy()
  })
})

describe('SocketClient 指数退避重连', () => {
  it('延迟按 2^n 增长（random=1 取上界），成功后计数清零', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(1)
    const socket = new SocketClient({
      url: 'ws://test',
      heartbeatInterval: 0,
      reconnect: { baseDelay: 100, maxDelay: 800 },
    })
    socket.connect()

    // 第 1 次失败 → 延迟 100ms
    currentSocket().mockClose()
    expect(socket.state).toBe('reconnecting')
    await vi.advanceTimersByTimeAsync(100)
    expect(MockWebSocket.instances).toHaveLength(2)
    currentSocket().mockClose()

    // 第 2 次 → 200ms（100ms 时还不该有新连接）
    await vi.advanceTimersByTimeAsync(100)
    expect(MockWebSocket.instances).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(100)
    expect(MockWebSocket.instances).toHaveLength(3)
    currentSocket().mockClose()

    // 第 3 次 → 400ms
    await vi.advanceTimersByTimeAsync(400)
    expect(MockWebSocket.instances).toHaveLength(4)
    currentSocket().mockOpen() // 连接成功，退避计数清零

    currentSocket().mockClose()
    await vi.advanceTimersByTimeAsync(100) // 重新从 baseDelay 开始
    expect(MockWebSocket.instances).toHaveLength(5)
    socket.destroy()
  })

  it('maxRetries 耗尽后停止重连并触发 onReconnectFailed', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const onReconnectFailed = vi.fn<() => void>()
    const socket = new SocketClient({
      url: 'ws://test',
      heartbeatInterval: 0,
      reconnect: { baseDelay: 100, maxRetries: 2 },
      onReconnectFailed,
    })
    socket.connect()

    // 第 1 次失败 → 重连延迟 100ms
    currentSocket().mockClose()
    await vi.advanceTimersByTimeAsync(100)
    // 第 2 次失败 → 重连延迟 200ms
    currentSocket().mockClose()
    await vi.advanceTimersByTimeAsync(200)
    // 第 3 次失败：已达到 maxRetries=2，停止重连
    currentSocket().mockClose()

    expect(socket.state).toBe('closed')
    expect(onReconnectFailed).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(60_000)
    expect(MockWebSocket.instances).toHaveLength(3) // 初始 + 2 次重连，之后不再尝试
    socket.destroy()
  })

  it('网络恢复（online 事件）时立即重连，不等退避计时', () => {
    const socket = new SocketClient({
      url: 'ws://test',
      heartbeatInterval: 0,
      reconnect: { baseDelay: 60_000 },
    })
    socket.connect()
    currentSocket().mockClose()
    expect(socket.state).toBe('reconnecting')

    window.dispatchEvent(new Event('online'))
    expect(MockWebSocket.instances).toHaveLength(2) // 未等 60s，立即重建连接
    socket.destroy()
  })
})

describe('SocketClient 轮询', () => {
  it('立即执行第一轮，按间隔循环，onData 返回响应', async () => {
    const onData = vi.fn<(data: any) => void>()
    const socket = new SocketClient({ url: 'ws://test', heartbeatInterval: 0 })
    socket.connect()
    currentSocket().mockOpen()

    socket.startPolling('status', { type: 'getStatus' }, { interval: 500, onData })

    // 第一轮立即发出
    const sent = currentSocket().lastSent()
    expect(sent.type).toBe('getStatus')
    currentSocket().mockMessage({ id: sent.id, status: 'running' })
    await vi.advanceTimersByTimeAsync(0)
    expect(onData).toHaveBeenCalledWith(expect.objectContaining({ status: 'running' }))

    // 500ms 后第二轮，重新生成请求 id
    await vi.advanceTimersByTimeAsync(500)
    expect(currentSocket().lastSent().id).not.toBe(sent.id)
    socket.destroy()
  })

  it('上一轮未返回时跳过本轮，不产生请求堆积', async () => {
    const socket = new SocketClient({
      url: 'ws://test',
      heartbeatInterval: 0,
      requestTimeout: 5000,
    })
    socket.connect()
    currentSocket().mockOpen()

    socket.startPolling('status', { type: 'getStatus' }, { interval: 100 })
    await vi.advanceTimersByTimeAsync(1000) // 多轮间隔过去，但请求一直未响应
    expect(currentSocket().sent).toHaveLength(1) // 只有第一轮真正发出
    socket.destroy()
  })

  it('断线期间暂停，重连后自动恢复', async () => {
    // 重连延迟带全抖动（random × maxDelay）；固定随机数让延迟落在断言窗口外，消除偶发失败
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const socket = new SocketClient({
      url: 'ws://test',
      heartbeatInterval: 0,
      reconnect: { baseDelay: 60_000 }, // 断线后 60s 内不自动重连，便于断言
    })
    socket.connect()
    currentSocket().mockOpen()

    socket.startPolling('status', { type: 'getStatus' }, { interval: 100, immediate: false })
    currentSocket().mockClose() // 断线
    await vi.advanceTimersByTimeAsync(1000)
    expect(MockWebSocket.instances).toHaveLength(1) // 未重连，轮询处于暂停状态

    socket.connect()
    currentSocket().mockOpen()
    await vi.advanceTimersByTimeAsync(100)
    expect(currentSocket().lastSent().type).toBe('getStatus') // 重连后自动恢复轮询
    socket.destroy()
  })

  it('stopPolling 后不再发送', async () => {
    const socket = new SocketClient({ url: 'ws://test', heartbeatInterval: 0 })
    socket.connect()
    currentSocket().mockOpen()

    socket.startPolling('status', { type: 'getStatus' }, { interval: 100, immediate: false })
    socket.stopPolling('status')
    await vi.advanceTimersByTimeAsync(1000)
    expect(currentSocket().sent).toHaveLength(0)
    socket.destroy()
  })

  it('重复 key 启动会覆盖旧任务', async () => {
    const onData1 = vi.fn<(data: any) => void>()
    const onData2 = vi.fn<(data: any) => void>()
    const socket = new SocketClient({ url: 'ws://test', heartbeatInterval: 0 })
    socket.connect()
    currentSocket().mockOpen()

    socket.startPolling('k', { type: 'v1' }, { interval: 100, onData: onData1 })
    socket.startPolling('k', { type: 'v2' }, { interval: 100, onData: onData2 })

    const sent = currentSocket().lastSent()
    expect(sent.type).toBe('v2')
    currentSocket().mockMessage({ id: sent.id, ok: 1 })
    await vi.advanceTimersByTimeAsync(0)
    expect(onData1).not.toHaveBeenCalled()
    expect(onData2).toHaveBeenCalledTimes(1)
    socket.destroy()
  })
})
