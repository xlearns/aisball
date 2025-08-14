/**
 * 延迟指定毫秒数的睡眠函数，支持通过 AbortSignal 取消及自定义取消处理
 *
 * @param {number} ms - 延迟的毫秒数（必须为非负整数）
 * @param {AbortSignal} [signal] - 可选的取消信号，用于提前终止延迟
 * @param {{ onAbort?: (reason: Error) => void }} [options] - 可选的配置对象
 * @param {(reason: Error) => void} [options.onAbort] - 自定义取消处理函数，当收到 abort 信号时调用，
 *   若提供则不会抛出默认错误；函数参数为包含取消原因的 Error 对象
 * @returns {Promise<void>} 延迟结束时 resolve 的 Promise，无返回值
 * @throws {Error} 当收到 abort 信号且未提供 options.onAbort 时，会抛出错误信息为"重试已取消"的异常
 * @example
 * // 基础用法：延迟 1000ms
 * await sleep(1000);
 *
 * @example
 * // 带取消功能：500ms 内可通过信号取消
 * const controller = new AbortController();
 * try {
 *   setTimeout(() => controller.abort(), 500);
 *   await sleep(1000, controller.signal);
 * } catch (e) {
 *   console.log(e.message); // 输出 "重试已取消"
 * }
 *
 * @example
 * // 自定义取消处理函数
 * const controller = new AbortController();
 * await sleep(1000, controller.signal, {
 *   onAbort: (reason) => {
 *     console.log('延迟被取消：', reason.message); // 输出 "延迟被取消：重试已取消"
 *   }
 * });
 * // 调用 abort 后不会抛出错误，而是执行自定义 onAbort
 * controller.abort();
 */
export function sleep(
  ms: number,
  signal?: AbortSignal,
  options?: { onAbort?: (reason: Error) => void },
): Promise<void> {
  return new Promise((resolve: () => void, reject: (reason: Error) => void) => {
    const timer = setTimeout(resolve, ms)
    const abortHandler = () => {
      clearTimeout(timer)
      const error = new Error('重试已取消')
      // 若提供了自定义 onAbort 则调用，否则抛出错误
      if (options?.onAbort) {
        options.onAbort(error)
      } else {
        reject(error)
      }
    }
    signal?.addEventListener('abort', abortHandler, { once: true })
  })
}

/**
 * 将字符串的首字母转为大写，其余字符保持不变
 * @param {string} str - 需要处理的字符串
 * @returns {string} 首字母大写后的字符串
 */
export function capitalizeFirstLetter(str: string) {
  // 处理非字符串或空字符串的情况
  if (typeof str !== 'string' || str.trim().length === 0) {
    return str
  }

  // 去除首尾空格后处理
  const trimmedStr = str.trim()
  // 首字母大写 + 剩余字符拼接
  return trimmedStr.charAt(0).toUpperCase() + trimmedStr.slice(1)
}

export const toString = (v: any) => Object.prototype.toString.call(v)

/**
 * 判断是否在浏览器环境
 * @returns 如果在浏览器环境则返回true，否则返回false
 */
export const inBrowser = (): boolean => {
  return typeof window !== 'undefined' && typeof document !== 'undefined'
}

/**
 * 合并对象
 * @param target 目标对象
 * @param sources 源对象列表
 * @returns 合并后的对象
 */
export const merge = <T extends object>(target: T, ...sources: T[]): T => {
  if (sources.length === 0) return target
  const source = sources.shift()
  if (source) {
    for (const key in source) {
      if (Object.prototype.hasOwnProperty.call(source, key)) {
        const targetValue = target[key]
        const sourceValue = source[key]
        if (
          targetValue &&
          typeof targetValue === 'object' &&
          !Array.isArray(targetValue) &&
          sourceValue &&
          typeof sourceValue === 'object' &&
          !Array.isArray(sourceValue)
        ) {
          ;(target as any)[key] = merge(
            targetValue as object,
            sourceValue as object,
          )
        } else if (sourceValue !== undefined) {
          ;(target as any)[key] = sourceValue
        }
      }
    }
  }

  return merge(target, ...sources)
}
