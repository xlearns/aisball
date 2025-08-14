import { toString } from '@aisball/core'

export const isFunction = <T extends Function>(val: any): val is T =>
  typeof val === 'function'
export const isNumber = (val: any): val is number => typeof val === 'number'
export const isString = (val: unknown): val is string => typeof val === 'string'
export const isObject = (val: any): val is object =>
  toString(val) === '[object Object]'
export const isUndefined = (val: any): val is undefined =>
  toString(val) === '[object Undefined]'
export const isNull = (val: any): val is null =>
  toString(val) === '[object Null]'
export const isRegExp = (val: any): val is RegExp =>
  toString(val) === '[object RegExp]'
export const isDate = (val: any): val is Date =>
  toString(val) === '[object Date]'

export function isPrimitive(
  val: any,
): val is string | number | boolean | symbol | bigint | null | undefined {
  return !val || Object(val) !== val
}

export const isWindow = (val: any): boolean =>
  typeof window !== 'undefined' && toString(val) === '[object Window]'
export const isBrowser = typeof window !== 'undefined'
