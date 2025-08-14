import axios, {
  AxiosInstance,
  AxiosRequestConfig,
  AxiosResponse,
  AxiosError,
  CreateAxiosDefaults,
  InternalAxiosRequestConfig,
} from 'axios'

import { inBrowser, merge } from '@aisball/core'
import { isFunction } from '@aisball/is'

export interface HttpRequestConfig {
  /** 是否禁用钩子函数 */
  disableHooks?: boolean | { before?: boolean; after?: boolean }
  /** 是否禁用错误提示 */
  disableTip?: boolean
  /** 自定义重复请求标识 */
  duplicatedKey?: string
  /** 启用详细调试日志 */
  debug?: boolean
}

declare module 'axios' {
  interface InternalAxiosRequestConfig {
    httpConfig?: HttpRequestConfig
    __originalUrl?: string // 存储原始URL用于调试
  }
}

export const originalAxios = axios

export enum RequestType {
  DUPLICATED_REQUEST = 'DUPLICATED_REQUEST',
}

export type ErrorMessageMaps = {
  [lang: string]: {
    [code: number | string]: string
    DEFAULT: string
    OFFLINE: string
    DUPLICATED_CANCELED: string
    PROXY_ERROR: string
    NETWORK_ERROR: string
  }
}

export const DEFAULT_ERROR_MESSAGES: ErrorMessageMaps = {
  'zh-cn': {
    400: '请求参数错误',
    401: '未授权，请重新登录',
    403: '拒绝访问',
    404: '资源不存在',
    405: '请求方法不允许',
    413: '请求数据过大',
    414: '请求URL过长',
    500: '服务器内部错误',
    502: '网关错误',
    504: '网关超时',
    DEFAULT: '请求失败',
    OFFLINE: '网络连接异常',
    DUPLICATED_CANCELED: '已取消重复请求',
    PROXY_ERROR: '代理配置错误',
    NETWORK_ERROR: '网络连接失败，请检查网络',
  },
  en: {
    400: 'Bad request',
    401: 'Unauthorized, please login again',
    403: 'Forbidden',
    404: 'Resource not found',
    405: 'Method not allowed',
    413: 'Request entity too large',
    414: 'Request URI too long',
    500: 'Internal server error',
    502: 'Bad gateway',
    504: 'Gateway timeout',
    DEFAULT: 'Request failed',
    OFFLINE: 'Network connection error',
    DUPLICATED_CANCELED: 'Duplicated request canceled',
    PROXY_ERROR: 'Proxy configuration error',
    NETWORK_ERROR: 'Network connection failed, please check your network',
  },
}

export interface HttpAxiosOptions {
  /** 是否显示错误提示 */
  tip?: boolean
  /** 错误提示函数 */
  tipFn?: (message: string) => void
  /** 错误处理函数映射 */
  errorHandlers?: Record<number | string, () => void>
  /** 错误信息语言 */
  lang?: keyof ErrorMessageMaps
  /** 请求发送前的钩子函数 */
  beforeHook?: (config: AxiosRequestConfig) => void | Promise<void>
  /** 响应接收后的钩子函数 */
  afterHook?: (
    response: AxiosResponse | AxiosError,
    isError: boolean,
  ) => void | Promise<void>
  /** 从响应数据中提取状态码的函数 */
  getResStatus?: (resData: any, response: AxiosResponse) => number | string
  /** 从响应数据中提取错误信息的函数 */
  getResErrMsg?: (resData: any) => string
  /** 从响应数据中提取业务数据的函数 */
  getResData?: (resData: any) => any
  /** 验证响应状态是否成功的函数 */
  validateStatus?: (status: number | string) => boolean
  /** 是否取消重复请求 */
  cancelDuplicated?: boolean
  /** 生成重复请求唯一标识的函数 */
  duplicatedKeyFn?: (config: AxiosRequestConfig) => string
  /** 代理配置 [[匹配路径, 目标地址], ...] */
  proxyConfig?: [string, string][]
  /** 全局启用调试日志 */
  debug?: boolean
}

export interface EnhancedAxiosRequestConfig extends AxiosRequestConfig {
  httpConfig?: HttpRequestConfig
  __originalUrl?: string
}

export class HttpClient {
  /** Axios实例 */
  private axiosInstance: AxiosInstance

  /** 存储待处理的请求及其取消控制器 */
  private pendingRequests = new Map<string, AbortController>()

  /** 是否显示错误提示 */
  private tip: boolean

  /** 错误提示函数 */
  private tipFn?: (message: string) => void

  /** 错误处理函数映射 */
  private errorHandlers: Record<number | string, () => void>

  /** 错误信息语言 */
  private lang: keyof ErrorMessageMaps

  /** 是否取消重复请求 */
  private cancelDuplicated: boolean

  /** 代理配置 */
  private proxyConfig: [string, string][] = []

  /** 全局调试开关 */
  private debug: boolean

  /** 请求发送前的钩子函数 */
  private beforeHook: (config: AxiosRequestConfig) => void | Promise<void>

  /** 响应接收后的钩子函数 */
  private afterHook: (
    response: AxiosResponse | AxiosError,
    isError: boolean,
  ) => void | Promise<void>

  /** 从响应数据中提取状态码的函数（新增response参数） */
  private getResStatus: (
    resData: any,
    response: AxiosResponse,
  ) => number | string

  /** 从响应数据中提取错误信息的函数 */
  private getResErrMsg: (resData: any) => string

  /** 从响应数据中提取业务数据的函数 */
  private getResData: (resData: any) => any

  /** 生成重复请求唯一标识的函数 */
  private duplicatedKeyFn: (config: AxiosRequestConfig) => string

  /** 验证响应状态是否成功的函数 */
  private validateStatus: (status: number | string) => boolean

  /** 默认的Axios配置 */
  private defaultAxiosConfig: CreateAxiosDefaults = {
    timeout: 20000,
    responseType: 'json',
    headers: {
      'Content-Type': 'application/json',
    },
  }

  constructor(
    options: HttpAxiosOptions = {},
    axiosConfig: CreateAxiosDefaults = {},
  ) {
    const {
      tip = true,
      tipFn,
      errorHandlers = {},
      lang = 'zh-cn',
      beforeHook,
      afterHook,
      getResStatus,
      getResErrMsg,
      getResData,
      validateStatus,
      cancelDuplicated = false,
      duplicatedKeyFn,
      proxyConfig = [],
      debug = false,
    } = options

    this.tip = tip && isFunction(tipFn)
    this.tipFn = tipFn
    this.errorHandlers = errorHandlers
    this.lang = DEFAULT_ERROR_MESSAGES[lang] ? lang : 'zh-cn'
    this.cancelDuplicated = cancelDuplicated
    this.proxyConfig = proxyConfig
    this.debug = debug

    this.beforeHook = isFunction(beforeHook) ? beforeHook : () => {}
    this.afterHook = isFunction(afterHook) ? afterHook : () => {}

    this.getResStatus = isFunction(getResStatus)
      ? getResStatus
      : (resData, response) => resData.errno ?? resData.code ?? response.status

    this.getResErrMsg = isFunction(getResErrMsg)
      ? getResErrMsg
      : resData => resData.errmsg ?? resData.message ?? ''

    this.getResData = isFunction(getResData)
      ? getResData
      : resData => resData.data ?? resData

    this.duplicatedKeyFn = isFunction(duplicatedKeyFn)
      ? duplicatedKeyFn
      : config => {
          const stringify = (obj: any) => {
            if (typeof obj !== 'object' || obj === null) return ''
            return JSON.stringify(
              Object.keys(obj)
                .sort()
                .reduce((res, key) => {
                  res[key] = obj[key]
                  return res
                }, {} as any),
            )
          }

          const params = stringify(config.params)
          const data = stringify(config.data)
          return `${config.method?.toUpperCase() || ''}${config.url}${params}${data}`
        }

    // 修复：默认验证HTTP状态码（200-299为成功）
    this.validateStatus = isFunction(validateStatus)
      ? validateStatus
      : status => {
          const numStatus = Number(status)
          return !isNaN(numStatus) && numStatus >= 200 && numStatus < 300
        }

    const mergedConfig = merge(this.defaultAxiosConfig, axiosConfig)
    if (this.debug) {
      console.log('[HttpClient] 初始化配置:', mergedConfig)
      console.log('[HttpClient] 代理配置:', proxyConfig)
    }

    this.axiosInstance = axios.create(mergedConfig)
    this.initInterceptors()
  }

  /**
   * 应用代理配置
   */
  private applyProxy(
    config: EnhancedAxiosRequestConfig,
  ): EnhancedAxiosRequestConfig {
    const debug = this.debug || config.httpConfig?.debug
    const originalUrl = config.url || ''
    config.__originalUrl = originalUrl

    if (this.proxyConfig.length === 0) {
      if (debug)
        console.log('[HttpClient] 无代理配置，使用原始URL:', originalUrl)
      return config
    }

    // 处理绝对URL（不应用代理）
    if (
      originalUrl.startsWith('http://') ||
      originalUrl.startsWith('https://')
    ) {
      if (debug) console.log('[HttpClient] 绝对URL，不应用代理:', originalUrl)
      return { ...config, baseURL: undefined }
    }

    // 查找最长匹配的代理规则
    let matchedProxy: [string, string] | null = null
    let maxMatchLength = 0
    const normalizedUrl = originalUrl.startsWith('/')
      ? originalUrl
      : `/${originalUrl}`

    for (const [pattern, target] of this.proxyConfig) {
      const normalizedPattern = pattern.startsWith('/')
        ? pattern
        : `/${pattern}`
      if (
        normalizedUrl === normalizedPattern ||
        normalizedUrl.startsWith(`${normalizedPattern}/`)
      ) {
        if (normalizedPattern.length > maxMatchLength) {
          matchedProxy = [normalizedPattern, target]
          maxMatchLength = normalizedPattern.length
        }
      }
    }

    if (matchedProxy) {
      const [pattern, target] = matchedProxy
      const newUrl = normalizedUrl.replace(pattern, '') || '/'
      const finalUrl = newUrl.startsWith('/') ? newUrl : `/${newUrl}`
      const proxiedConfig = {
        ...config,
        baseURL: target.replace(/\/$/, ''),
        url: finalUrl,
      }
      if (debug) {
        console.log(
          `[HttpClient] 代理生效: ${originalUrl} -> ${proxiedConfig.baseURL}${finalUrl}`,
        )
      }
      return proxiedConfig
    }

    if (debug) console.log('[HttpClient] 无匹配代理，使用原始URL:', originalUrl)
    return config
  }

  /**
   * 初始化拦截器
   */
  private initInterceptors(): void {
    // 请求拦截器
    this.axiosInstance.interceptors.request.use(
      async (config: EnhancedAxiosRequestConfig) => {
        const debug = this.debug || config.httpConfig?.debug
        if (debug)
          console.log('[HttpClient] 开始处理请求:', config.method, config.url)

        const proxiedConfig = this.applyProxy(config)

        if (this.cancelDuplicated) {
          this.handleDuplicatedRequest(proxiedConfig)
          if (debug) console.log('[HttpClient] 重复请求处理完成')
        }

        const { httpConfig: { disableHooks } = {} } = proxiedConfig
        const disableBefore =
          disableHooks === true || (disableHooks && disableHooks.before)
        if (!disableBefore) {
          if (debug) console.log('[HttpClient] 执行beforeHook')
          try {
            await this.beforeHook(proxiedConfig)
          } catch (e) {
            const message = `beforeHook error: ${(e as Error).message}`
            this.showErrorTip(proxiedConfig, message)
            if (debug) console.error('[HttpClient] beforeHook失败:', message)
          }
        }

        if (debug) {
          console.log('[HttpClient] 请求配置最终确认:', {
            method: proxiedConfig.method,
            url: proxiedConfig.url,
            baseURL: proxiedConfig.baseURL,
          })
        }
        return proxiedConfig as Promise<InternalAxiosRequestConfig>
      },
      (error: AxiosError) => {
        const debug =
          this.debug ||
          (error.config as EnhancedAxiosRequestConfig)?.httpConfig?.debug
        const message = error.message || '请求初始化失败'
        if (debug) console.error('[HttpClient] 请求拦截器错误:', message, error)
        this.showErrorTip(error.config as EnhancedAxiosRequestConfig, message)
        return Promise.reject(error)
      },
    )

    // 响应拦截器
    this.axiosInstance.interceptors.response.use(
      async (response: AxiosResponse) => {
        const config = response.config as EnhancedAxiosRequestConfig
        const debug = this.debug || config.httpConfig?.debug
        if (debug) {
          console.log(
            '[HttpClient] 收到响应:',
            response.status,
            config.__originalUrl,
            '响应数据:',
            response.data,
          )
        }

        this.removePendingRequest(config)

        const { httpConfig: { disableHooks } = {} } = config
        const disableAfter =
          disableHooks === true || (disableHooks && disableHooks.after)
        if (!disableAfter) {
          if (debug) console.log('[HttpClient] 执行afterHook（成功）')
          try {
            await this.afterHook(response, false)
          } catch (e) {
            const message = `afterHook error: ${(e as Error).message}`
            this.showErrorTip(config, message)
            if (debug) console.error('[HttpClient] afterHook失败:', message)
            return Promise.reject(message)
          }
        }

        return this.handleResponseData(response)
      },
      async (error: AxiosError) => {
        const config = error.config as EnhancedAxiosRequestConfig
        const debug = this.debug || config?.httpConfig?.debug
        if (debug) {
          console.error(
            '[HttpClient] 响应错误:',
            error.message,
            config?.__originalUrl,
            '错误详情:',
            error,
          )
        }

        this.removePendingRequest(config)

        if (config) {
          const { httpConfig: { disableHooks } = {} } = config
          const disableAfter =
            disableHooks === true || (disableHooks && disableHooks.after)
          if (!disableAfter) {
            if (debug) console.log('[HttpClient] 执行afterHook（错误）')
            try {
              await this.afterHook(error, true)
            } catch (e) {
              const message = `afterHook error: ${(e as Error).message}`
              this.showErrorTip(config, message)
              if (debug) console.error('[HttpClient] afterHook失败:', message)
              return Promise.reject(message)
            }
          }
        }

        return this.handleError(error)
      },
    )
  }

  /**
   * 处理重复请求
   */
  private handleDuplicatedRequest(config: EnhancedAxiosRequestConfig): void {
    const debug = this.debug || config.httpConfig?.debug
    const requestKey = this.getRequestKey(config)
    if (!requestKey) return

    if (this.pendingRequests.has(requestKey)) {
      const controller = this.pendingRequests.get(requestKey)
      controller?.abort(
        JSON.stringify({ type: RequestType.DUPLICATED_REQUEST }),
      )
      this.pendingRequests.delete(requestKey)
      if (debug) console.log(`[HttpClient] 取消重复请求: ${requestKey}`)
    }

    const controller = new AbortController()
    config.signal = controller.signal
    this.pendingRequests.set(requestKey, controller)
    if (debug) console.log(`[HttpClient] 添加请求到pending: ${requestKey}`)
  }

  /**
   * 移除已完成的请求
   */
  private removePendingRequest(config?: EnhancedAxiosRequestConfig): void {
    if (!config || !this.cancelDuplicated) return
    const requestKey = this.getRequestKey(config)
    if (requestKey && this.pendingRequests.has(requestKey)) {
      this.pendingRequests.delete(requestKey)
      if (this.debug || config.httpConfig?.debug) {
        console.log(`[HttpClient] 从pending移除请求: ${requestKey}`)
      }
    }
  }

  /**
   * 生成请求唯一标识
   */
  private getRequestKey(config: EnhancedAxiosRequestConfig): string {
    return config.httpConfig?.duplicatedKey || this.duplicatedKeyFn(config)
  }

  /**
   * 处理响应数据（核心修复点）
   */
  private handleResponseData(response: AxiosResponse): Promise<any> {
    return new Promise((resolve, reject) => {
      const config = response.config as EnhancedAxiosRequestConfig
      const debug = this.debug || config.httpConfig?.debug
      if (debug) console.log('[HttpClient] 开始处理响应数据')

      if (!response) {
        if (debug) console.log('[HttpClient] 响应为空')
        return resolve(null)
      }

      const resData = response.data
      // 修复：将response传递给getResStatus，确保能获取HTTP状态码
      const status = this.getResStatus(resData, response)
      if (debug) console.log('[HttpClient] 响应状态判定:', status)

      if (!this.validateStatus(status)) {
        const errmsgMaps = DEFAULT_ERROR_MESSAGES[this.lang]
        const message =
          this.getResErrMsg(resData) ||
          errmsgMaps[status as keyof typeof errmsgMaps] ||
          errmsgMaps.DEFAULT
        this.showErrorTip(config, message)
        this.triggerErrorHandler(status)
        if (debug) console.error('[HttpClient] 响应状态验证失败:', message)
        return reject(message)
      }

      const data = this.getResData(resData)
      if (debug) console.log('[HttpClient] 响应数据处理完成:', data)
      return resolve(data)
    })
  }

  /**
   * 处理错误信息
   */
  private handleError(error: AxiosError): Promise<never> {
    const config = error.config as EnhancedAxiosRequestConfig
    const debug = this.debug || config?.httpConfig?.debug
    const errmsgMaps = DEFAULT_ERROR_MESSAGES[this.lang]
    let message = errmsgMaps.DEFAULT
    let context = ''

    if (config?.__originalUrl) {
      context = `（请求地址: ${config.__originalUrl}）`
    }

    if (
      error instanceof AxiosError &&
      error.code === 'ERR_CANCELED' &&
      error.message
    ) {
      try {
        const errorData = JSON.parse(error.message)

        if (errorData.type === RequestType.DUPLICATED_REQUEST) {
          message = `${errmsgMaps.DUPLICATED_CANCELED} ${context}`
        } else {
          message = `请求已取消: ${error.message} ${context}`
        }
      } catch (e) {
        message = `请求已取消: ${error.message} ${context}`
      }
    } else if (!error.response && error.message.includes('Network Error')) {
      message = `${errmsgMaps.NETWORK_ERROR} ${context}`
    } else if (inBrowser() && !window.navigator.onLine) {
      message = `${errmsgMaps.OFFLINE} ${context}`
    } else if (error.response) {
      const status = error.response.status
      message = `${errmsgMaps[status] || error.message || errmsgMaps.DEFAULT}（状态码: ${status}）${context}`
      this.triggerErrorHandler(status)
    } else if (error.message) {
      message = `${error.message} ${context}`
    }

    this.showErrorTip(config, message)
    if (debug) console.error('[HttpClient] 错误处理完成:', message, error)
    return Promise.reject(new Error(message))
  }

  /**
   * 显示错误提示
   */
  private showErrorTip(
    config: EnhancedAxiosRequestConfig | undefined,
    message: string,
  ): void {
    if (!this.tip || !this.tipFn) return
    const disableTip = config?.httpConfig?.disableTip
    if (!disableTip) {
      this.tipFn(message)
    }
  }

  /**
   * 触发错误处理函数
   */
  private triggerErrorHandler(status: number | string): void {
    const handler = this.errorHandlers[status]
    if (isFunction(handler)) {
      try {
        handler()
      } catch (e) {
        console.error(
          `[HttpClient] 错误处理函数执行失败（status: ${status}）:`,
          e,
        )
      }
    }
  }

  /**
   * 通用请求方法
   */
  private request<T = any>(
    method: 'get' | 'post' | 'put' | 'delete' | 'patch',
    url: string,
    data?: any,
    config: EnhancedAxiosRequestConfig = {},
  ): Promise<AxiosResponse<T, any>> {
    const requestConfig: EnhancedAxiosRequestConfig = {
      method,
      url,
      ...config,
    }

    if (method === 'get') {
      requestConfig.params = data
    } else {
      requestConfig.data = data
    }

    return this.axiosInstance.request<T>(requestConfig)
  }

  /**
   * 发送GET请求
   */
  get<T = any>(
    url: string,
    params?: any,
    config?: EnhancedAxiosRequestConfig,
  ): Promise<AxiosResponse<T, any>> {
    return this.request<T>('get', url, params, config)
  }

  /**
   * 发送POST请求
   */
  post<T = any>(
    url: string,
    data?: any,
    config?: EnhancedAxiosRequestConfig,
  ): Promise<AxiosResponse<T, any>> {
    return this.request<T>('post', url, data, config)
  }

  /**
   * 发送PUT请求
   */
  put<T = any>(
    url: string,
    data?: any,
    config?: EnhancedAxiosRequestConfig,
  ): Promise<AxiosResponse<T, any>> {
    return this.request<T>('put', url, data, config)
  }

  /**
   * 发送DELETE请求
   */
  delete<T = any>(
    url: string,
    data?: any,
    config?: EnhancedAxiosRequestConfig,
  ): Promise<AxiosResponse<T, any>> {
    return this.request<T>('delete', url, data, config)
  }

  /**
   * 发送PATCH请求
   */
  patch<T = any>(
    url: string,
    data?: any,
    config?: EnhancedAxiosRequestConfig,
  ): Promise<AxiosResponse<T, any>> {
    return this.request<T>('patch', url, data, config)
  }

  /**
   * 发送表单数据请求
   */
  formData<T = any>(
    url: string,
    params: Record<string, any>,
    config?: EnhancedAxiosRequestConfig,
  ): Promise<AxiosResponse<T, any>> {
    const formData = new FormData()
    Object.entries(params).forEach(([key, value]) => {
      if (Array.isArray(value)) {
        value.forEach(item => formData.append(key, item))
      } else {
        formData.append(key, value)
      }
    })

    const formConfig: EnhancedAxiosRequestConfig = merge(
      {
        url,
        method: 'post',
        data: formData,
        // 移除手动设置的Content-Type，让浏览器自动生成（包含boundary）
        headers: {
          'Content-Type': undefined,
        },
      },
      config || {},
    )
    return this.axiosInstance.request<T>(formConfig)
  }

  /**
   * 获取原始的Axios实例
   */
  getAxiosInstance(): AxiosInstance {
    return this.axiosInstance
  }

  /**
   * 取消所有待处理的请求
   */
  cancelAllPendingRequests(): void {
    this.pendingRequests.forEach(controller => {
      controller.abort('All pending requests canceled')
    })
    this.pendingRequests.clear()
  }
}
