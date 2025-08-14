import { describe, test, expect } from 'vitest'
import { merge, inBrowser } from '../src/index'

describe('core test', () => {
  test('merge test', () => {
    const data = merge({ a: 1 }, { b: 2 }, { a: 3 })
    expect(data).toEqual({ a: 3, b: 2 })
  })

  test('brower test', () => {
    const data = inBrowser()
    expect(data).toEqual(false)
  })
})
