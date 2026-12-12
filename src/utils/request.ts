/**
 * axios 请求封装
 *
 * 功能：
 * - 统一实例：baseURL / 超时集中在 options，baseURL 默认读环境变量 VITE_API_BASEURL（缺省 '/api'）
 * - 动态源：resolveBaseURL 每请求求值，非空返回值拼到 baseURL 前
 *   （柜体接口直连从机 IP 用，见 utils/cabinet.ts 与文件尾的 cabinetRequest）
 * - 请求拦截器：自动附加 token（默认 'Authorization: Bearer xxx'），可按请求 skipAuth 跳过；
 *   FormData 请求自动去除默认 JSON 头，由浏览器设置 multipart/form-data boundary
 * - 响应拦截器：约定信封 { code, message, data }，code 命中 successCodes 才 resolve data
 * - 错误归一化：超时 / 断网 / HTTP 状态码 / 业务码统一转为中文提示的 ApiError
 * - 重复请求取消：dedupe 开启时自动取消前一个相同 method+url+参数 的请求
 * - 失败自动重试：仅网络异常 / 超时重试
 * - 下载封装：download() 以 blob 下载并自动提取文件名
 *
 * 使用示例：
 * ```ts
 * import { request, ApiError } from '@/utils/request'
 *
 * // 1. 组件内直接使用：返回值已剥掉信封，直接是业务 data
 * const list = await request.get<DeviceItem[]>('/device/list', { params: { page: 1 } })
 * await request.post('/device/add', { name: '逆变器' })
 * await request.delete('/device/1')
 *
 * // 2. 在 src/api/ 下按模块组织接口（推荐）
 * export function getDeviceList(params: ListParams) {
 *   return request.get<DeviceItem[]>('/device/list', { params, dedupe: true })
 * }
 *
 * // 3. 静默请求：失败不弹提示，自行 catch 处理
 * try {
 *   await request.post('/device/refresh', null, { silent: true })
 * } catch (err) {
 *   if (err instanceof ApiError) console.warn(err.code, err.message)
 * }
 *
 * // 4. 文件下载（自动从 content-disposition 提取文件名并触发保存）
 * await request.download('/device/export', { year: 2025 })
 * ```
 *
 * 自定义实例（接 Pinia 用户 store、登录失效跳转等，见文件尾默认实例）：
 * ```ts
 * export const request = createRequest({
 *   getToken: () => userStore.token, // 返回空值则不携带 Authorization
 *   onUnauthorized: () => router.push('/login'),
 * })
 * ```
 */

import axios from 'axios'
import type { AxiosInstance, AxiosRequestConfig, InternalAxiosRequestConfig } from 'axios'
import { getToken } from './auth'
import { cabinetHttpOrigin } from './cabinet'

/* ------------------------------ 类型定义 ------------------------------ */

/** 服务端响应信封（HTTP 200 下的 JSON 结构约定） */
export interface ApiResult<T = any> {
  code: number
  message: string
  /** c_hub 服务（设备控制等接口）返回 msg 而非 message，读取时两者兼容 */
  msg?: string
  data: T
}

/** 归一化后的请求错误：网络层与业务层错误统一为该类型 */
export class ApiError extends Error {
  override name = 'ApiError'
  /** 业务错误码；HTTP 层错误（未拿到信封）时为 undefined */
  code?: number
  /** HTTP 状态码；网络异常 / 超时未到达服务端时为 undefined */
  httpStatus?: number

  constructor(
    message: string,
    options: { code?: number; httpStatus?: number; cause?: unknown } = {},
  ) {
    super(message)
    this.code = options.code
    this.httpStatus = options.httpStatus
    if (options.cause !== undefined) this.cause = options.cause
  }
}

export interface HttpRequestConfig extends AxiosRequestConfig {
  /** 失败不弹提示，仍会 reject */
  silent?: boolean
  /** 相同 method+url+参数 的请求自动取消前一个 */
  dedupe?: boolean
  /** 失败自动重试次数（仅网络异常 / 超时），默认取实例配置 */
  retryCount?: number
  /** 重试延迟（ms），默认取实例配置 */
  retryDelay?: number
  /** 本次请求不携带 token */
  skipAuth?: boolean
}

/** 拦截器收到的配置 = axios 原生配置 + 本封装扩展字段 */
type InternalHttpRequestConfig = InternalAxiosRequestConfig & HttpRequestConfig

export interface RequestOptions {
  /** 接口基础路径，默认 import.meta.env.VITE_API_BASEURL || '/api' */
  baseURL?: string
  /** 每请求求值的动态源：非空返回值拼到 baseURL 前（柜体接口直连从机 IP，见 utils/cabinet.ts） */
  resolveBaseURL?: () => string | undefined
  /** 默认超时（ms），默认 10000 */
  timeout?: number
  /** 取 token 的钩子，返回空值则不携带 */
  getToken?: () => string | null | undefined
  /** token 请求头字段名，默认 'Authorization' */
  tokenName?: string
  /** token 前缀，默认 'Bearer '，传空字符串表示不加前缀 */
  tokenPrefix?: string
  /** 视为成功的业务 code，默认 [0, 200] */
  successCodes?: number[]
  /** 视为登录失效的业务 code，命中后触发 onUnauthorized，默认 [401] */
  unauthorizedCodes?: number[]
  /** 登录失效回调（HTTP 401 与业务 code 均触发，内部已节流） */
  onUnauthorized?: () => void
  /** 默认失败重试次数（仅网络异常 / 超时），默认 0 */
  retryCount?: number
  /** 默认重试延迟（ms），默认 300 */
  retryDelay?: number
  /** 打开调试日志，默认 false */
  debug?: boolean
}

interface ResolvedOptions
  extends Required<Omit<RequestOptions, 'getToken' | 'onUnauthorized' | 'resolveBaseURL'>> {
  getToken: RequestOptions['getToken']
  onUnauthorized: RequestOptions['onUnauthorized']
  resolveBaseURL: RequestOptions['resolveBaseURL']
}

/* ------------------------------ 默认实现 ------------------------------ */

const DEFAULT_BASE_URL = (import.meta.env.VITE_API_BASEURL as string | undefined) || '/api'

/** HTTP 状态码 → 中文提示 */
const STATUS_MESSAGES: Record<number, string> = {
  400: '请求参数错误',
  401: '未登录或登录已过期',
  403: '没有权限访问该资源',
  404: '请求的资源不存在',
  408: '请求超时，请稍后重试',
  500: '服务器内部错误',
  502: '网关错误',
  503: '服务暂不可用，请稍后重试',
  504: '网关超时，请稍后重试',
}

/** dedupe key：method + url + 序列化后的参数 */
function buildDedupeKey(config: InternalAxiosRequestConfig): string {
  const { method = 'get', url = '', params, data } = config
  let payload = ''
  try {
    payload = JSON.stringify([params, data]) ?? ''
  } catch {
    // 循环引用等极端情况：降级为只按 method+url 判定
  }
  return `${method.toUpperCase()} ${url} ${payload}`
}

/** 将 axios 错误归一化为 ApiError（取消错误已在上游用 isCancel 拦截，不会走到这里） */
function normalizeError(error: unknown): ApiError {
  if (error instanceof ApiError) return error
  if (axios.isAxiosError(error)) {
    if (error.code === 'ECONNABORTED') return new ApiError('请求超时，请稍后重试', { cause: error })
    if (error.code === 'ERR_NETWORK')
      return new ApiError('网络异常，请检查网络连接', { cause: error })

    const status = error.response?.status
    if (!status) return new ApiError(error.message || '请求失败', { cause: error })

    const body = error.response?.data as ApiResult | undefined
    const bodyMessage = body?.message || body?.msg
    const fallback = STATUS_MESSAGES[status] ?? `请求失败（HTTP ${status}）`
    if (typeof bodyMessage === 'string' && bodyMessage) {
      return new ApiError(bodyMessage, { httpStatus: status, cause: error })
    }
    return new ApiError(fallback, { httpStatus: status, cause: error })
  }
  return new ApiError(error instanceof Error ? error.message : '未知错误', {
    cause: error instanceof Error ? undefined : error,
  })
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/* ------------------------------ 主类 ------------------------------ */

export class RequestClient {
  /** 全部 resolved 配置，公开只读供调用方查看 */
  readonly opts: ResolvedOptions
  /** 底层 axios 实例（逃生口，拦截器仍生效） */
  readonly instance: AxiosInstance

  /** 进行中的去重请求表：key -> AbortController */
  private pending = new Map<string, AbortController>()
  /** 请求配置 -> 去重元信息，响应后据此清理 pending，避免误删后来请求的控制器 */
  private meta = new WeakMap<
    InternalHttpRequestConfig,
    { key: string; controller: AbortController }
  >()

  /** 同一错误提示 1.5s 内只弹一次，防止并发失败时消息堆屏 */
  private lastToast = { message: '', at: 0 }
  private unauthorizedAt = 0

  constructor(options: RequestOptions = {}) {
    this.opts = {
      baseURL: options.baseURL ?? DEFAULT_BASE_URL,
      resolveBaseURL: options.resolveBaseURL,
      timeout: options.timeout ?? 10_000,
      getToken: options.getToken,
      tokenName: options.tokenName ?? 'Authorization',
      tokenPrefix: options.tokenPrefix ?? 'Bearer ',
      successCodes: options.successCodes ?? [0, 200],
      unauthorizedCodes: options.unauthorizedCodes ?? [401],
      onUnauthorized: options.onUnauthorized,
      retryCount: options.retryCount ?? 0,
      retryDelay: options.retryDelay ?? 300,
      debug: options.debug ?? false,
    }
    this.instance = axios.create({
      baseURL: this.opts.baseURL,
      timeout: this.opts.timeout,
      headers: { 'Content-Type': 'application/json;charset=UTF-8' },
    })
    this.setupInterceptors()
  }

  /* ------------------------------ 请求入口 ------------------------------ */

  /**
   * 发起请求并返回剥掉信封的业务 data。
   * - 业务失败（code 未命中 successCodes）→ reject ApiError（带业务 code）
   * - 超时 / 断网 → reject ApiError（httpStatus 为 undefined），按配置自动重试
   */
  async request<T = any>(config: HttpRequestConfig): Promise<T> {
    const maxRetries = config.retryCount ?? this.opts.retryCount
    const retryDelay = config.retryDelay ?? this.opts.retryDelay
    let attempt = 0
    for (;;) {
      try {
        return (await this.instance.request(config)) as T
      } catch (err) {
        // 非网络层错误（业务失败 / HTTP 状态错误 / 手动取消）直接抛出，不重试
        if (!(err instanceof ApiError) || err.httpStatus !== undefined) throw err
        if (attempt >= maxRetries) throw err
        attempt += 1
        this.debug(`请求失败，第 ${attempt} 次重试：${config.url}`, err)
        await sleep(retryDelay)
      }
    }
  }

  get<T = any>(url: string, config: HttpRequestConfig = {}): Promise<T> {
    return this.request<T>({ ...config, url, method: 'get' })
  }

  post<T = any>(url: string, data?: any, config: HttpRequestConfig = {}): Promise<T> {
    return this.request<T>({ ...config, url, method: 'post', data })
  }

  put<T = any>(url: string, data?: any, config: HttpRequestConfig = {}): Promise<T> {
    return this.request<T>({ ...config, url, method: 'put', data })
  }

  patch<T = any>(url: string, data?: any, config: HttpRequestConfig = {}): Promise<T> {
    return this.request<T>({ ...config, url, method: 'patch', data })
  }

  delete<T = any>(url: string, config: HttpRequestConfig = {}): Promise<T> {
    return this.request<T>({ ...config, url, method: 'delete' })
  }

  /**
   * 文件下载：blob 请求并触发浏览器保存，返回最终使用的文件名。
   * 文件名优先从 content-disposition 提取（支持 filename*=UTF-8'' 转义），取不到时按时间戳命名。
   */
  async download(url: string, params?: any, config: HttpRequestConfig = {}): Promise<string> {
    const response = await this.instance.request<Blob>({
      ...config,
      url,
      params,
      responseType: 'blob',
    })

    const disposition = (response.headers?.['content-disposition'] as string | undefined) ?? ''
    const filename =
      parseUtf8Filename(disposition) ?? parseAsciiFilename(disposition) ?? `下载文件_${Date.now()}`

    // 借助 <a download> 触发保存
    const objectUrl = URL.createObjectURL(response.data)
    const link = document.createElement('a')
    link.href = objectUrl
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(objectUrl)
    return filename
  }

  /* ------------------------------ 拦截器 ------------------------------ */

  private setupInterceptors(): void {
    this.instance.interceptors.request.use((rawConfig) => {
      const config = rawConfig as InternalHttpRequestConfig

      // 动态源：柜体接口直连当前绑定柜体的从机 IP（返回空值时沿用默认 baseURL，见 utils/cabinet.ts）
      const dynamicOrigin = this.opts.resolveBaseURL?.()
      if (dynamicOrigin) config.baseURL = dynamicOrigin + (config.baseURL ?? this.opts.baseURL)

      // FormData 请求：删掉实例默认的 JSON Content-Type。
      // 否则 axios 的 transformRequest 会因「有 JSON 头」把 FormData 直接序列化成 JSON
      // （见 axios defaults: isFormData && hasJSONContentType ? formDataToJSON(data) : data）；
      // 删掉后由浏览器自动设置 multipart/form-data; boundary=...
      if (config.data instanceof FormData) {
        config.headers.delete('Content-Type')
      }

      // 附加 token
      if (!config.skipAuth) {
        const token = this.opts.getToken?.()
        if (token) {
          config.headers.set(
            this.opts.tokenName,
            this.opts.tokenPrefix ? this.opts.tokenPrefix + token : token,
          )
        }
      }

      // 重复请求去重：取消前一个同参数请求，仅保留最新
      if (config.dedupe) {
        const key = buildDedupeKey(config)
        this.pending.get(key)?.abort()
        const controller = new AbortController()
        config.signal = controller.signal
        this.pending.set(key, controller)
        this.meta.set(config, { key, controller })
      }
      return config
    })

    this.instance.interceptors.response.use(
      // HTTP 2xx
      (response) => {
        const config = response.config as InternalHttpRequestConfig
        this.releasePending(config)
        // blob 请求（下载等）不走信封判断，交由调用方处理原始响应
        if (config.responseType === 'blob' || response.data instanceof Blob) return response

        const result = response.data as ApiResult
        // 非约定信封结构（如第三方接口直接返回数组）：原样透传
        if (!result || typeof result !== 'object' || !('code' in result)) return result

        if (this.opts.successCodes.includes(result.code)) return result.data

        // 业务失败：统一 reject ApiError
        const err = new ApiError(result.message || result.msg || '操作失败', { code: result.code })
        if (this.opts.unauthorizedCodes.includes(result.code)) {
          this.handleUnauthorized(err.message, config)
        } else {
          this.toast(err.message, config)
        }
        return Promise.reject(err)
      },
      // HTTP 非 2xx / 超时 / 断网 / 取消
      (error: unknown) => {
        const config = (error as { config?: InternalHttpRequestConfig }).config
        this.releasePending(config)

        // 被更新的重复请求取消：静默 reject，不打扰用户
        if (axios.isCancel(error)) {
          this.debug('请求已取消（被新的重复请求覆盖）', config?.url)
          return Promise.reject(error)
        }

        const apiError = normalizeError(error)
        if (apiError.httpStatus === 401) this.handleUnauthorized(apiError.message, config)
        else this.toast(apiError.message, config)
        return Promise.reject(apiError)
      },
    )
  }

  /* ------------------------------ 内部工具 ------------------------------ */

  /** 响应结束时清理去重表；仅当 key 仍指向自己的控制器时才删，避免误删后来请求的控制器 */
  private releasePending(config?: InternalHttpRequestConfig): void {
    const meta = config && this.meta.get(config)
    if (meta && this.pending.get(meta.key) === meta.controller) this.pending.delete(meta.key)
  }

  /** 登录失效处理：并发 401 在 1.5s 内只处理一次，避免重复跳转/提示 */
  private handleUnauthorized(message: string, config?: InternalHttpRequestConfig): void {
    if (config?.silent) return
    const now = Date.now()
    if (now - this.unauthorizedAt < 1500) return
    this.unauthorizedAt = now
    this.toast(message, config)
    this.opts.onUnauthorized?.()
  }

  /** 失败提示：同一消息 1.5s 内只弹一次，可按请求 silent 关闭 */
  private toast(message: string, config?: HttpRequestConfig): void {
    if (config?.silent) return
    const now = Date.now()
    if (this.lastToast.message === message && now - this.lastToast.at < 1500) return
    this.lastToast = { message, at: now }
    ElMessage.error(message)
  }

  private debug(...args: any[]): void {
    if (this.opts.debug) console.log('[Request]', ...args)
  }
}

/** 从 content-disposition 提取 filename*=UTF-8''xxx（RFC 5987 转义文件名，优先） */
function parseUtf8Filename(disposition: string): string | null {
  const match = disposition.match(/filename\*=(?:UTF-8'')?([^;]+)/i)
  const raw = match?.[1]?.trim().replace(/^"|"$/g, '')
  if (!raw) return null
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

/** 从 content-disposition 提取 filename="xxx" / filename=xxx */
function parseAsciiFilename(disposition: string): string | null {
  const match = disposition.match(/filename="?([^";]+)"?/i)
  const raw = match?.[1]?.trim()
  return raw || null
}

/* ------------------------------ 快捷方式 ------------------------------ */

/** 创建 RequestClient 实例的快捷方式 */
export function createRequest(options: RequestOptions = {}): RequestClient {
  return new RequestClient(options)
}

/**
 * 默认实例：baseURL 取环境变量 VITE_API_BASEURL（缺省 '/api'），token 自动从用户 store 注入。
 * 中心侧接口（字典、EMS 设备列表等）使用本实例。
 */
export const request = createRequest({
  getToken: () => getToken(),
})

/**
 * 柜体接口实例：直连当前绑定柜体的从机 IP（源经 utils/cabinet.ts 按绑定设备动态替换，
 * 路径与默认实例一致仅换源；未绑定柜体时与默认实例相同）。
 * 柜体类接口模块（api/deviceControl、api/deviceSetting）使用本实例。
 */
export const cabinetRequest = createRequest({
  getToken: () => getToken(),
  resolveBaseURL: cabinetHttpOrigin,
})
