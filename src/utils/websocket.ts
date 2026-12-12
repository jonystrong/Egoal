/**
 * WebSocket 连接管理器
 *
 * 功能：
 * - 完整生命周期控制：connect / close / destroy，状态机管理（idle/connecting/open/closing/closed/reconnecting）
 * - 心跳机制：定时发送心跳，超时未收到任何回包判定连接假死，强制断开触发重连
 * - 指数退避重连：延迟随失败次数指数增长并带随机抖动，网络恢复（online 事件）时立即重连
 * - 请求/响应匹配：nanoid 生成唯一请求 id，request() 返回 Promise，按 id 匹配服务端响应
 * - 轮询封装：startPolling(key, payload, options) 直接使用，断线自动暂停、重连自动恢复
 *
 * 默认消息约定（均可通过 options 自定义）：
 * - 发送的请求消息：{ [idKey]: 'xxx', ...payload }，payload 为非对象时包装为 { [idKey]: 'xxx', data: payload }
 * - 服务端响应消息：携带与请求相同的 id 字段，request() 以整条消息 resolve
 * - 心跳：发送 { type: 'ping' }，响应 { type: 'pong' }
 * - 其余消息广播给 on() 注册的监听器
 *
 * 使用示例：
 * ```ts
 * const socket = new SocketClient({
 *   url: 'ws://localhost:8080/ws',
 *   debug: true,
 *   onOpen: () => console.log('已连接'),
 * })
 * socket.connect()
 *
 * // 1. 普通推送订阅
 * const off = socket.on((msg) => console.log('收到推送:', msg))
 *
 * // 2. 请求/响应（nanoid 匹配）
 * const res = await socket.request({ type: 'getDeviceList', page: 1 })
 *
 * // 3. 轮询：每 5s 请求一次，直接回调使用
 * socket.startPolling('deviceStatus', { type: 'getDeviceStatus' }, {
 *   interval: 5000,
 *   onData: (data) => console.log('轮询结果:', data),
 *   onError: (err) => console.warn('轮询失败:', err),
 * })
 *
 * // 组件卸载时
 * socket.destroy()
 * ```
 */

import { nanoid } from 'nanoid'

/* ------------------------------ 类型定义 ------------------------------ */

/** 连接状态机 */
export type SocketState =
  | 'idle' // 初始状态，尚未连接
  | 'connecting' // 首次连接中
  | 'open' // 已连接，可正常收发
  | 'closing' // 主动关闭中
  | 'closed' // 已关闭（手动关闭 / 重连次数耗尽 / 已销毁）
  | 'reconnecting' // 断线重连中（指数退避等待中）

/** 消息负载（服务端/客户端约定的 JSON 结构） */
export type SocketMessage = Record<string, any>

/** 服务端推送消息监听器（心跳回包与请求响应不会进入这里） */
export type MessageListener = (data: any, event: MessageEvent) => void

/** 状态变化监听器 */
export type StateListener = (state: SocketState, prevState: SocketState) => void

/** 轮询请求负载：直接传值或传工厂函数（每轮重新生成，如带时间戳的请求） */
export type PollPayload<T> = T | (() => T)

export interface ReconnectOptions {
  /** 是否自动重连，默认 true（手动 close() 后永不重连） */
  enabled?: boolean
  /** 最大自动重连次数，默认 Infinity */
  maxRetries?: number
  /** 首次重连延迟（ms），默认 1000 */
  baseDelay?: number
  /** 最大重连延迟（ms），默认 30000 */
  maxDelay?: number
}

export interface SocketOptions {
  /** WebSocket 服务地址，传函数可实现动态地址（如带 token 参数） */
  url: string | (() => string)
  protocols?: string | string[]

  /** 单次请求默认超时（ms），默认 10000 */
  requestTimeout?: number

  /** 心跳发送间隔（ms），默认 30000；设为 0 关闭心跳 */
  heartbeatInterval?: number
  /** 心跳发出后等待响应的超时（ms），默认 6000，超时判定假死并强制重连 */
  heartbeatTimeout?: number
  /** 心跳消息内容，默认 { type: 'ping' } */
  heartbeatMessage?: SocketMessage | string
  /** 判断一条消息是否为心跳响应，默认 msg.type === 'pong' */
  isPong?: (msg: any) => boolean

  /** request() 注入的请求 id 字段名，默认 'id' */
  idKey?: string
  /** 从服务端消息中提取请求 id 以匹配 request() 的响应，默认取 msg[idKey] ?? msg.requestId */
  getMessageId?: (msg: any) => string | null | undefined

  /** 序列化，默认 JSON.stringify */
  serialize?: (data: any) => string | ArrayBuffer
  /** 反序列化，默认尝试 JSON.parse，失败则返回原始字符串 */
  deserialize?: (event: MessageEvent) => any

  /** 未连接时的待发消息队列上限，超出丢弃最旧消息，默认 50 */
  maxQueueSize?: number

  /** 自动重连配置 */
  reconnect?: ReconnectOptions

  /** 连接成功回调 */
  onOpen?: () => void
  /** 连接关闭回调（手动关闭与异常断开均会触发） */
  onClose?: (event: CloseEvent) => void
  /** 连接错误回调 */
  onError?: (event: Event) => void
  /** 状态变化回调 */
  onStateChange?: StateListener
  /** 自动重连次数耗尽回调 */
  onReconnectFailed?: () => void

  /** 打开调试日志，默认 false */
  debug?: boolean
}

export interface RequestOptions {
  /** 本次请求超时（ms），默认取 requestTimeout */
  timeout?: number
}

export interface PollOptions<T> {
  /** 轮询间隔（ms），默认 5000 */
  interval?: number
  /** 是否立即执行第一轮，默认 true */
  immediate?: boolean
  /** 单次轮询请求的超时（ms），默认取 requestTimeout */
  timeout?: number
  /** 每轮请求成功回调 */
  onData?: (data: T) => void
  /** 每轮请求失败回调（超时、断线等） */
  onError?: (err: Error) => void
}

export class SocketError extends Error {
  override name = 'SocketError'
}

export class SocketTimeoutError extends SocketError {
  override name = 'SocketTimeoutError'
}

interface PendingRequest {
  id: string
  resolve: (value: any) => void
  reject: (err: Error) => void
  timer: ReturnType<typeof setTimeout>
}

interface PollTask<T = any> {
  key: string
  getPayload: () => T
  interval: number
  timeout?: number
  onData?: (data: T) => void
  onError?: (err: Error) => void
  timer: ReturnType<typeof setTimeout> | null
  /** 上一轮请求是否仍在等待响应 */
  busy: boolean
}

type SendResult = 'sent' | 'queued' | 'failed'

interface ResolvedOptions extends SocketOptions {
  requestTimeout: number
  heartbeatInterval: number
  heartbeatTimeout: number
  heartbeatMessage: SocketMessage | string
  idKey: string
  isPong: (msg: any) => boolean
  getMessageId: (msg: any) => string | null | undefined
  serialize: (data: any) => string | ArrayBuffer
  deserialize: (event: MessageEvent) => any
  maxQueueSize: number
  debug: boolean
  reconnect: Required<ReconnectOptions>
}

/* ------------------------------ 默认实现 ------------------------------ */

const defaultSerialize = (data: any): string => JSON.stringify(data)

const defaultDeserialize = (event: MessageEvent): any => {
  const raw: unknown = event.data
  if (typeof raw !== 'string') return raw
  try {
    return JSON.parse(raw)
  } catch {
    return raw
  }
}

const defaultIsPong = (msg: any): boolean => !!msg && typeof msg === 'object' && msg.type === 'pong'

const defaultGetMessageId = (msg: any, idKey: string): string | null => {
  if (!msg || typeof msg !== 'object') return null
  return msg[idKey] ?? msg.requestId ?? null
}

/* ------------------------------ 主类 ------------------------------ */

export class SocketClient {
  private opts: ResolvedOptions
  private socket: WebSocket | null = null
  private _state: SocketState = 'idle'

  /** 手动关闭标记：close() 置位后，onclose 不再触发自动重连 */
  private manualClosed = false
  /** 已发生的失败重连次数（连接成功后清零） */
  private retries = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null
  /** 上一个心跳是否仍在等待回包 */
  private waitingPong = false
  private lastPingAt = 0

  /** 待匹配响应的请求表：id -> PendingRequest */
  private pending = new Map<string, PendingRequest>()
  /** 未连接时的待发消息队列，连接成功后按序补发 */
  private queue: any[] = []
  private listeners = new Set<MessageListener>()
  private stateListeners = new Set<StateListener>()
  private polls = new Map<string, PollTask>()
  private onlineListener: (() => void) | null = null

  constructor(options: SocketOptions) {
    this.opts = {
      ...options,
      requestTimeout: options.requestTimeout ?? 10_000,
      heartbeatInterval: options.heartbeatInterval ?? 30_000,
      heartbeatTimeout: options.heartbeatTimeout ?? 6_000,
      heartbeatMessage: options.heartbeatMessage ?? { type: 'ping' },
      isPong: options.isPong ?? defaultIsPong,
      idKey: options.idKey ?? 'id',
      getMessageId:
        options.getMessageId ?? ((msg) => defaultGetMessageId(msg, options.idKey ?? 'id')),
      serialize: options.serialize ?? defaultSerialize,
      deserialize: options.deserialize ?? defaultDeserialize,
      maxQueueSize: options.maxQueueSize ?? 50,
      debug: options.debug ?? false,
      reconnect: {
        enabled: options.reconnect?.enabled ?? true,
        maxRetries: options.reconnect?.maxRetries ?? Infinity,
        baseDelay: options.reconnect?.baseDelay ?? 1_000,
        maxDelay: options.reconnect?.maxDelay ?? 30_000,
      },
    }

    // 网络恢复时立即尝试重连，而不必等退避计时器走完
    if (typeof window !== 'undefined') {
      this.onlineListener = () => this.handleOnline()
      window.addEventListener('online', this.onlineListener)
    }
  }

  /* ------------------------------ 对外只读状态 ------------------------------ */

  get state(): SocketState {
    return this._state
  }

  get isOpen(): boolean {
    return this._state === 'open'
  }

  /* ------------------------------ 生命周期 ------------------------------ */

  /**
   * 建立连接（幂等，重复调用不会产生多个连接）。
   * 手动 close() 后再次调用可恢复连接与自动重连。
   */
  connect(): void {
    this.manualClosed = false
    this.retries = 0
    this.clearReconnectTimer()
    if (this._state === 'open' || this._state === 'connecting' || this.socket) return
    this.openSocket()
  }

  /** 主动关闭：不会触发自动重连，清空待发队列；可用 connect() 重新开启 */
  close(): void {
    this.manualClosed = true
    this.clearReconnectTimer()
    this.stopHeartbeat()
    this.queue.length = 0
    const ws = this.socket
    if (!ws) {
      this.setState('closed')
      return
    }
    this.detach(ws)
    this.setState('closing')
    ws.close()
    this.socket = null
    this.rejectPending(new SocketError('连接已手动关闭'))
    this.setState('closed')
    this.opts.onClose?.({} as CloseEvent)
  }

  /** 销毁实例：关闭连接、清空全部轮询/监听/待处理请求，实例不可再用 */
  destroy(): void {
    this.close()
    this.stopAllPolling()
    this.rejectPending(new SocketError('socket 已销毁'))
    this.listeners.clear()
    this.stateListeners.clear()
    if (this.onlineListener && typeof window !== 'undefined') {
      window.removeEventListener('online', this.onlineListener)
      this.onlineListener = null
    }
  }

  /* ------------------------------ 发送 ------------------------------ */

  /** 发送一条消息，不等待响应。返回是否真正发出（未连接时为 false，可能已入队） */
  send(data: any): boolean {
    return this.sendRaw(data) === 'sent'
  }

  /**
   * 发起一次请求并等待匹配 id 的响应，以整条响应消息 resolve。
   * - 超时未收到响应 → reject SocketTimeoutError
   * - 连接中发送会自动入队，连接成功后补发
   * - 等待期间断线 → reject SocketError
   */
  request<T = any>(payload: any, options: RequestOptions = {}): Promise<T> {
    const timeout = options.timeout ?? this.opts.requestTimeout
    const id = nanoid(12)
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new SocketTimeoutError(`请求超时（${timeout}ms）：${this.opts.idKey}=${id}`))
      }, timeout)
      this.pending.set(id, { id, resolve, reject, timer })

      const result = this.sendRaw(this.withId(id, payload))
      if (result === 'failed') {
        clearTimeout(timer)
        this.pending.delete(id)
        reject(new SocketError('连接未就绪，发送失败'))
      }
      // 'queued' 时保持 pending，连接成功后补发；断线时由 rejectPending 统一 reject
    })
  }

  /** 注入请求 id：payload 为对象时展开合并，否则包装为 data 字段 */
  private withId(id: string, payload: any): SocketMessage {
    if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
      return { ...payload, [this.opts.idKey]: id }
    }
    return { [this.opts.idKey]: id, data: payload }
  }

  private sendRaw(data: any): SendResult {
    const ws = this.socket
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(this.opts.serialize(data))
      return 'sent'
    }
    // 连接中/重连中，入队待连接后补发
    if (!this.manualClosed && (this._state === 'connecting' || this._state === 'reconnecting')) {
      if (this.queue.length >= this.opts.maxQueueSize) this.queue.shift()
      this.queue.push(data)
      return 'queued'
    }
    return 'failed'
  }

  private flushQueue(): void {
    const list = this.queue.splice(0)
    for (const data of list) this.sendRaw(data)
  }

  /* ------------------------------ 轮询 ------------------------------ */

  /**
   * 启动轮询：按固定间隔发送请求，结果通过 onData 回调返回。
   * - 连接未就绪或上一轮未返回时自动跳过本轮
   * - 断线期间自动暂停，重连成功后自动恢复
   * - 重复调用同一 key 会覆盖旧任务
   */
  startPolling<T = any>(key: string, payload: PollPayload<T>, options: PollOptions<T> = {}): void {
    this.stopPolling(key)
    const task: PollTask<T> = {
      key,
      getPayload: typeof payload === 'function' ? (payload as () => T) : () => payload,
      interval: options.interval ?? 5_000,
      timeout: options.timeout,
      onData: options.onData,
      onError: options.onError,
      timer: null,
      busy: false,
    }
    this.polls.set(key, task)
    if (options.immediate ?? true) {
      this.runPoll(task)
    } else {
      this.schedulePoll(task)
    }
  }

  /** 停止并移除指定轮询任务 */
  stopPolling(key: string): void {
    const task = this.polls.get(key)
    if (!task) return
    if (task.timer) clearTimeout(task.timer)
    this.polls.delete(key)
  }

  /** 停止并移除全部轮询任务 */
  stopAllPolling(): void {
    this.polls.forEach((task) => {
      if (task.timer) clearTimeout(task.timer)
    })
    this.polls.clear()
  }

  private schedulePoll(task: PollTask): void {
    if (task.timer) clearTimeout(task.timer)
    // 用 setTimeout 链而非 setInterval，避免请求耗时超过间隔时产生任务堆积
    task.timer = setTimeout(() => {
      task.timer = null
      this.tickPoll(task)
    }, task.interval)
  }

  private tickPoll(task: PollTask): void {
    // 上一轮仍在等待响应：定时器链由 runPoll 的 finally 续接，这里不再排下一轮
    if (task.busy) return
    if (!this.isOpen) {
      // 断线期间暂停轮询，稍后再试
      this.schedulePoll(task)
      return
    }
    this.runPoll(task)
  }

  private runPoll(task: PollTask): void {
    task.busy = true
    this.request(task.getPayload(), { timeout: task.timeout })
      .then((data) => task.onData?.(data))
      .catch((err: Error) => task.onError?.(err))
      .finally(() => {
        task.busy = false
        // 任务已被覆盖（startPolling 同 key）或停止则不再续接
        if (this.polls.get(task.key) === task) this.schedulePoll(task)
      })
  }

  /* ------------------------------ 事件订阅 ------------------------------ */

  /** 订阅服务端推送消息，返回取消订阅函数 */
  on(listener: MessageListener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** 订阅状态变化，返回取消订阅函数 */
  onStateChange(listener: StateListener): () => void {
    this.stateListeners.add(listener)
    return () => this.stateListeners.delete(listener)
  }

  /** 等待连接就绪；已在 open 状态时立即 resolve */
  waitForOpen(timeout = this.opts.requestTimeout): Promise<void> {
    if (this.isOpen) return Promise.resolve()
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        off()
        reject(new SocketTimeoutError('等待连接就绪超时'))
      }, timeout)
      const off = this.onStateChange((state) => {
        if (state === 'open') {
          clearTimeout(timer)
          off()
          resolve()
        } else if (state === 'closed') {
          clearTimeout(timer)
          off()
          reject(new SocketError('连接已关闭'))
        }
      })
    })
  }

  /* ------------------------------ 内部：连接管理 ------------------------------ */

  private openSocket(): void {
    if (this.socket) return
    const url = typeof this.opts.url === 'function' ? this.opts.url() : this.opts.url
    this.setState(this.retries > 0 ? 'reconnecting' : 'connecting')
    this.debug(`连接 ${url}（第 ${this.retries + 1} 次尝试）`)
    try {
      const ws = new WebSocket(url, this.opts.protocols)
      this.socket = ws
      ws.onopen = () => this.handleOpen()
      ws.onmessage = (e) => this.handleMessage(e)
      ws.onclose = (e) => this.handleClose(e)
      ws.onerror = (e) => this.opts.onError?.(e)
    } catch (err) {
      // 构造失败（如非法 url），走重连流程
      this.socket = null
      this.debug('WebSocket 构造失败', err)
      this.scheduleReconnect()
    }
  }

  private handleOpen(): void {
    this.retries = 0
    this.waitingPong = false
    this.setState('open')
    this.flushQueue()
    this.startHeartbeat()
    this.opts.onOpen?.()
  }

  private handleClose(event: CloseEvent): void {
    this.socket = null
    this.stopHeartbeat()
    this.rejectPending(new SocketError('连接已断开'))
    this.opts.onClose?.(event)

    if (this.manualClosed) {
      this.setState('closed')
      return
    }

    const { enabled, maxRetries } = this.opts.reconnect
    if (!enabled || this.retries >= maxRetries) {
      this.setState('closed')
      this.opts.onReconnectFailed?.()
      this.debug('重连次数已耗尽，停止自动重连')
      return
    }
    this.setState('reconnecting')
    this.scheduleReconnect()
  }

  private scheduleReconnect(): void {
    this.clearReconnectTimer()
    const { baseDelay, maxDelay } = this.opts.reconnect
    // 指数退避 + 全抖动：避免服务端重启后被同一时刻的重连风暴冲击
    const expDelay = Math.min(maxDelay, baseDelay * 2 ** this.retries)
    const delay = Math.round(Math.random() * expDelay)
    this.retries += 1
    this.debug(`将在 ${delay}ms 后进行第 ${this.retries} 次重连`)
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this.openSocket()
    }, delay)
  }

  private handleOnline(): void {
    // 网络恢复且正处于断开/重连等待时，立即重连
    if (this.manualClosed || this.socket) return
    if (this._state === 'open' || this._state === 'connecting') return
    this.clearReconnectTimer()
    this.debug('网络已恢复，立即尝试重连')
    this.openSocket()
  }

  /** 心跳超时后强制断开：保持 onclose 监听，触发自动重连流程 */
  private forceReconnect(): void {
    this.socket?.close()
  }

  private detach(ws: WebSocket): void {
    ws.onopen = null
    ws.onmessage = null
    ws.onclose = null
    ws.onerror = null
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
  }

  /* ------------------------------ 内部：心跳 ------------------------------ */

  private startHeartbeat(): void {
    this.stopHeartbeat()
    if (!this.opts.heartbeatInterval) return
    this.heartbeatTimer = setInterval(() => this.tickHeartbeat(), this.opts.heartbeatInterval)
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }
    this.waitingPong = false
  }

  private tickHeartbeat(): void {
    const now = Date.now()
    // 上一个心跳在超时时间内没有收到任何回包，判定连接假死
    if (this.waitingPong && now - this.lastPingAt > this.opts.heartbeatTimeout) {
      this.debug('心跳超时，判定连接假死，强制重连')
      this.forceReconnect()
      return
    }
    this.waitingPong = true
    this.lastPingAt = now
    this.send(this.opts.heartbeatMessage)
  }

  /* ------------------------------ 内部：消息处理 ------------------------------ */

  private handleMessage(event: MessageEvent): void {
    // 收到任何消息都视为连接活跃，重置心跳判定
    this.waitingPong = false

    let msg: any
    try {
      msg = this.opts.deserialize(event)
    } catch (err) {
      this.debug('消息反序列化失败', err)
      return
    }

    if (this.opts.isPong(msg)) return

    // 按请求 id 匹配 request() 的响应
    const id = this.opts.getMessageId(msg)
    if (id != null) {
      const task = this.pending.get(String(id))
      if (task) {
        clearTimeout(task.timer)
        this.pending.delete(task.id)
        task.resolve(msg)
        return
      }
    }

    // 非响应消息 → 广播给订阅者
    this.listeners.forEach((listener) => {
      try {
        listener(msg, event)
      } catch (err) {
        this.debug('消息监听器执行异常', err)
      }
    })
  }

  private rejectPending(err: Error): void {
    this.pending.forEach((task) => {
      clearTimeout(task.timer)
      task.reject(err)
    })
    this.pending.clear()
  }

  private setState(next: SocketState): void {
    if (this._state === next) return
    const prev = this._state
    this._state = next
    this.debug(`状态：${prev} → ${next}`)
    this.stateListeners.forEach((listener) => listener(next, prev))
    this.opts.onStateChange?.(next, prev)
  }

  private debug(...args: any[]): void {
    if (this.opts.debug) console.log('[WebSocket]', ...args)
  }
}

/** 创建 SocketClient 实例的快捷方式 */
export function createSocket(options: SocketOptions): SocketClient {
  return new SocketClient(options)
}
