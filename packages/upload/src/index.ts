import { HttpClient, EnhancedAxiosRequestConfig } from '@aisball/network'
import { merge } from '@aisball/core'
import type { AxiosRequestConfig, AxiosResponse } from 'axios'

// OSS相关类型定义
export namespace OSS {
  // 分片上传参数（包含上传凭证等信息）
  export interface MultipartUploadParams {
    accessKeyId?: string
    accessKeySecret?: string
    securityToken?: string
    bucket?: string
    region?: string
    [key: string]: any
  }

  // 初始化分片上传配置
  export interface InitMultipartUploadOption {
    timeout?: number
    headers?: Record<string, string>
    progress?: (progress: number) => void
    cancelToken?: any
    [key: string]: any
  }

  // 分片上传配置
  export interface MultipartUploadOption extends InitMultipartUploadOption {
    partSize?: number // 分片大小，默认5MB
    parallel?: number // 并发上传数量，默认3
    checkpoint?: Checkpoint // 断点续传检查点
    [key: string]: any
  }

  // 完成分片上传配置
  export interface CompleteMultipartUploadOptions
    extends InitMultipartUploadOption {
    [key: string]: any
  }

  // 分片信息
  export interface Part {
    number: number // 分片序号
    etag: string // 分片ETag
  }

  // 断点续传检查点
  export interface Checkpoint {
    uploadId: string
    file: File | Blob
    key: string
    parts: Part[]
    partSize: number
    [key: string]: any
  }

  // 初始化分片上传响应
  export interface InitMultipartResult {
    uploadId: string
    [key: string]: any
  }

  // 完成分片上传响应
  export interface CompleteMultipartResult {
    url: string
    etag: string
    [key: string]: any
  }

  // 普通上传响应
  export interface UploadResult {
    url: string
    etag: string
    [key: string]: any
  }
}

// 上传相关URL配置
export interface UploadEndpoints {
  initMultipart?: string // 初始化分片上传URL
  uploadPart?: string // 分片上传URL
  completeMultipart?: string // 完成分片上传URL
  upload?: string // 普通上传URL
}

export enum UploadConfig {
  partSize = 5 * 1024 * 1024, // 默认5MB分片
  parallel = 3, // 默认3个并发
}

// 上传配置选项
export interface UploaderOptions {
  request?: (config: AxiosRequestConfig) => Promise<AxiosResponse>
  baseURL?: string
  defaultParams?: OSS.MultipartUploadParams
  defaultOptions?: OSS.MultipartUploadOption
  endpoints?: UploadEndpoints // URL配置
}

/**
 * OSS上传工具类
 * 支持分片上传、断点续传和普通上传
 * 可自定义请求函数和各阶段URL
 */
export class OSSUploader {
  // 默认请求函数（使用封装的HttpClient）
  private request: (config: AxiosRequestConfig) => Promise<AxiosResponse>
  private baseURL?: string
  private defaultParams: OSS.MultipartUploadParams
  private defaultOptions: OSS.MultipartUploadOption
  // 默认URL配置（必选）
  private endpoints: Required<UploadEndpoints>

  constructor(options: UploaderOptions = {}) {
    // 初始化请求函数（支持自定义）
    this.request =
      options.request || new HttpClient().getAxiosInstance().request
    this.baseURL = options.baseURL

    // 合并默认参数与用户参数（支持深层合并）
    this.defaultParams = merge({}, options.defaultParams || {})
    this.defaultOptions = merge(
      {
        partSize: UploadConfig.partSize,
        parallel: UploadConfig.parallel,
      },
      options.defaultOptions || {},
    )

    // 合并默认URL与用户自定义URL（用户配置优先）
    const defaultEndpoints: Required<UploadEndpoints> = {
      initMultipart: '/oss/init-multipart',
      uploadPart: '/oss/upload-part',
      completeMultipart: '/oss/complete-multipart',
      upload: '/oss/upload',
    }

    this.endpoints = merge(
      defaultEndpoints,
      options.endpoints || {},
    ) as Required<UploadEndpoints>
  }

  /**
   * 复杂上传初始化，用于获取OSS的uploadId
   */
  async initMultipartUpload(
    name: string,
    params: OSS.MultipartUploadParams = {},
    option: OSS.InitMultipartUploadOption = {},
  ): Promise<OSS.InitMultipartResult> {
    // 合并参数（默认参数 -> 用户参数）
    const mergedParams = merge({}, this.defaultParams, params)
    const mergedOptions = merge({}, this.defaultOptions, option)

    const config: EnhancedAxiosRequestConfig = {
      method: 'post',
      url: this.endpoints.initMultipart,
      baseURL: this.baseURL,
      params: merge({ name }, mergedParams), // 合并基础参数与上传参数
      headers: mergedOptions.headers,
      timeout: mergedOptions.timeout,
      cancelToken: mergedOptions.cancelToken,
    }

    try {
      const response = await this.request(config)
      return response.data
    } catch (error) {
      throw new Error(`初始化分片上传失败: ${(error as Error).message}`)
    }
  }

  /**
   * 分片上传或恢复断点续传
   */
  async resumeMultipart(
    checkpoint: OSS.Checkpoint,
    params: OSS.MultipartUploadParams = {},
    options: OSS.MultipartUploadOption = {},
  ): Promise<{ parts: OSS.Part[]; checkpoint: OSS.Checkpoint }> {
    if (!checkpoint || !checkpoint.uploadId) {
      throw new Error('缺少上传检查点或uploadId')
    }

    // 合并参数
    const mergedParams = merge({}, this.defaultParams, params)
    const mergedOptions = merge({}, this.defaultOptions, options)
    const { file, key, uploadId, parts = [], partSize } = checkpoint

    // 计算文件分片信息
    const totalSize = file.size
    const totalParts = Math.ceil(totalSize / partSize)
    const pendingParts = Array.from(
      { length: totalParts },
      (_, i) => i + 1,
    ).filter(partNumber => !parts.some(p => p.number === partNumber))

    if (pendingParts.length === 0) {
      return { parts, checkpoint }
    }

    // 单个分片上传逻辑
    const uploadPart = async (partNumber: number) => {
      const start = (partNumber - 1) * partSize
      const end = Math.min(start + partSize, totalSize)
      const blob = file.slice(start, end)

      // 构建表单数据
      const formData = new FormData()
      formData.append('file', blob, `${key}-part-${partNumber}`)
      formData.append('uploadId', uploadId)
      formData.append('partNumber', partNumber.toString())
      formData.append('key', key)

      // 添加上传凭证参数
      Object.entries(mergedParams).forEach(([k, v]) => {
        formData.append(k, v as string)
      })

      const config: EnhancedAxiosRequestConfig = {
        method: 'post',
        url: this.endpoints.uploadPart,
        baseURL: this.baseURL,
        data: formData,
        headers: merge(
          { 'Content-Type': 'multipart/form-data' },
          mergedOptions.headers || {},
        ),
        timeout: mergedOptions.timeout,
        cancelToken: mergedOptions.cancelToken,
        onUploadProgress: progressEvent => {
          if (mergedOptions.progress && progressEvent.total) {
            const partProgress = progressEvent.loaded / progressEvent.total
            const overallProgress =
              (parts.length + partProgress / pendingParts.length) / totalParts
            mergedOptions.progress(overallProgress)
          }
        },
      }

      try {
        const response = await this.request(config)
        return { number: partNumber, etag: response.data.etag }
      } catch (error) {
        throw new Error(
          `分片${partNumber}上传失败: ${(error as Error).message}`,
        )
      }
    }

    // 控制并发上传
    const results: OSS.Part[] = []
    const concurrency = mergedOptions.parallel || UploadConfig.parallel

    for (let i = 0; i < Math.ceil(pendingParts.length / concurrency); i++) {
      const chunk = pendingParts.slice(i * concurrency, (i + 1) * concurrency)
      const partResults = await Promise.all(chunk.map(uploadPart))
      results.push(...partResults)
    }

    // 更新检查点
    const newParts = [...parts, ...results].sort((a, b) => a.number - b.number)
    return { parts: newParts, checkpoint: { ...checkpoint, parts: newParts } }
  }

  /**
   * 完成分片上传
   */
  async completeMultipartUpload(
    name: string,
    uploadId: string,
    parts: OSS.Part[],
    params: OSS.MultipartUploadParams = {},
    options: OSS.CompleteMultipartUploadOptions = {},
  ): Promise<OSS.CompleteMultipartResult> {
    if (!uploadId || !parts.length) {
      throw new Error('缺少uploadId或分片信息')
    }

    const mergedParams = merge({}, this.defaultParams, params)
    const mergedOptions = merge({}, this.defaultOptions, options)

    const config: EnhancedAxiosRequestConfig = {
      method: 'post',
      url: this.endpoints.completeMultipart,
      baseURL: this.baseURL,
      data: merge(
        { name, uploadId },
        { parts: parts.sort((a, b) => a.number - b.number) },
      ),
      params: mergedParams,
      headers: mergedOptions.headers,
      timeout: mergedOptions.timeout,
      cancelToken: mergedOptions.cancelToken,
    }

    try {
      const response = await this.request(config)
      return response.data
    } catch (error) {
      throw new Error(`完成分片上传失败: ${(error as Error).message}`)
    }
  }

  /**
   * 整合分片上传流程（含断点续传）
   */
  async MultipartUpload(
    file: File | Blob,
    key: string,
    params: OSS.MultipartUploadParams = {},
    option: OSS.MultipartUploadOption = {},
  ): Promise<OSS.CompleteMultipartResult> {
    const mergedOptions = merge({}, this.defaultOptions, option)
    let checkpoint = mergedOptions.checkpoint

    try {
      // 初始化分片上传（无检查点时）
      if (!checkpoint) {
        const initResult = await this.initMultipartUpload(
          key,
          params,
          mergedOptions,
        )
        checkpoint = {
          uploadId: initResult.uploadId,
          file,
          key,
          parts: [],
          partSize: mergedOptions.partSize || UploadConfig.partSize,
        }
      }

      // 执行分片上传
      const { parts, checkpoint: newCheckpoint } = await this.resumeMultipart(
        checkpoint,
        params,
        mergedOptions,
      )
      checkpoint = newCheckpoint

      // 完成上传
      return this.completeMultipartUpload(
        key,
        checkpoint.uploadId,
        parts,
        params,
        mergedOptions,
      )
    } catch (error) {
      // 错误时返回检查点（便于重试）
      throw merge({ message: (error as Error).message }, { checkpoint })
    }
  }

  /**
   * 普通文件上传（不支持分片）
   */
  async fileUpload(
    file: File | Blob,
    key: string,
    params: OSS.MultipartUploadParams = {},
    option: OSS.InitMultipartUploadOption = {},
  ): Promise<OSS.UploadResult> {
    const mergedParams = merge({}, this.defaultParams, params)
    const mergedOptions = merge({}, this.defaultOptions, option)

    const formData = new FormData()
    formData.append('file', file, key)
    formData.append('key', key)

    // 添加上传参数
    Object.entries(mergedParams).forEach(([k, v]) => {
      formData.append(k, v as string)
    })

    const config: EnhancedAxiosRequestConfig = {
      method: 'post',
      url: this.endpoints.upload,
      baseURL: this.baseURL,
      data: formData,
      headers: merge(
        { 'Content-Type': 'multipart/form-data' },
        mergedOptions.headers || {},
      ),
      timeout: mergedOptions.timeout,
      cancelToken: mergedOptions.cancelToken,
      onUploadProgress: progressEvent => {
        if (mergedOptions.progress && progressEvent.total) {
          mergedOptions.progress(progressEvent.loaded / progressEvent.total)
        }
      },
    }

    try {
      const response = await this.request(config)
      return response.data
    } catch (error) {
      throw new Error(`文件上传失败: ${(error as Error).message}`)
    }
  }

  /**
   * 更新请求函数
   */
  setRequest(request: (config: AxiosRequestConfig) => Promise<AxiosResponse>) {
    this.request = request
  }

  /**
   * 获取当前请求函数
   */
  getRequest(): (config: AxiosRequestConfig) => Promise<AxiosResponse> {
    return this.request
  }

  /**
   * 更新URL配置（支持部分更新）
   */
  setEndpoints(endpoints: UploadEndpoints) {
    this.endpoints = { ...this.endpoints, ...endpoints }
  }

  /**
   * 获取当前URL配置（返回副本，防止直接修改）
   */
  getEndpoints(): Required<UploadEndpoints> {
    return this.endpoints
  }
}

// 默认实例
export const ossUploader = new OSSUploader()

/**
 * @description: 分片上传/断点续传
 * @param {File | Blob} file 文件上传
 * @param {String} key 文件名
 * @param {OSS.MultipartUploadParams} params 上传凭证信息
 * @param {OSS.MultipartUploadOption} option 配置字段
 */
export const MultipartUpload = (
  file: File | Blob,
  key: string,
  params?: OSS.MultipartUploadParams,
  option?: OSS.MultipartUploadOption,
) => ossUploader.MultipartUpload(file, key, params, option)

/**
 * @description: 普通上传
 * @param {File | Blob} file 文件上传
 * @param {String} key 文件名
 * @param {OSS.MultipartUploadParams} params 上传凭证信息
 * @param {OSS.MultipartUploadOption} option 配置字段
 */
export const fileUpload = (
  file: File | Blob,
  key: string,
  params?: OSS.MultipartUploadParams,
  option?: OSS.InitMultipartUploadOption,
) => ossUploader.fileUpload(file, key, params, option)
