import { describe, test, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { HttpClient, originalAxios } from '../src/index'

// 基础配置
const baseURL = 'https://jsonplaceholder.typicode.com'

// 测试用例分组
describe('HttpClient 功能测试', () => {
  // 基础请求实例
  const baseHttp = new HttpClient({ lang: 'en' }, { baseURL, timeout: 10000 })

  // 基础请求方法
  const baseRequest = {
    getList: (params?: any) => baseHttp.get('/posts', params),
    getDetail: (id: number) => baseHttp.get(`/posts/${id}`),
    getComments: (id: number) => baseHttp.get(`/posts/${id}/comments`),
    getCommentsByQuery: (postId: number) =>
      baseHttp.get('/comments', { postId }),
    create: (data: any) => baseHttp.post('/posts', data),
    update: (id: number, data: any) => baseHttp.put(`/posts/${id}`, data),
    partialUpdate: (id: number, data: any) =>
      baseHttp.patch(`/posts/${id}`, data),
    delete: (id: number) => baseHttp.delete(`/posts/${id}`),
  }

  // 测试所有HTTP方法
  describe('基础HTTP方法测试', () => {
    it('GET /posts 应返回帖子列表', async () => {
      const data = await baseRequest.getList({ _limit: 2 })
      const isArray = Array.isArray(data)
      expect(isArray).toBe(true)
      expect(isArray && data.length).toBe(2)
      expect(data[0]).toHaveProperty('id')
    })

    it('GET /posts/1 应返回单篇帖子详情', async () => {
      const data = await baseRequest.getDetail(1)
      expect(data).toHaveProperty('id', 1)
      expect(data).toHaveProperty('title')
    })

    it('GET /posts/1/comments 应返回评论列表', async () => {
      const data = await baseRequest.getComments(1)
      expect(Array.isArray(data)).toBe(true)
      expect(data[0]).toHaveProperty('postId', 1)
    })

    it('GET /comments?postId=1 应通过查询参数返回评论', async () => {
      const data = await baseRequest.getCommentsByQuery(1)
      expect(Array.isArray(data)).toBe(true)
      expect(data[0]).toHaveProperty('postId', 1)
    })

    it('POST /posts 应创建新帖子', async () => {
      const newPost = { title: 'Test Post', body: 'Test Body', userId: 1 }
      const data = await baseRequest.create(newPost)
      expect(data).toHaveProperty('id')
    })

    it('PUT /posts/1 应全量更新帖子', async () => {
      const updatedData = { title: 'Updated', body: 'Updated Body', userId: 1 }
      const data = await baseRequest.update(1, updatedData)
      expect(data).toHaveProperty('id', 1)
    })

    it('PATCH /posts/1 应部分更新帖子', async () => {
      const partialData = { title: 'Partially Updated' }
      const data = await baseRequest.partialUpdate(1, partialData)
      expect(data).toHaveProperty('id', 1)
    })

    it('DELETE /posts/1 应删除帖子', async () => {
      const data = await baseRequest.delete(1)
      expect(data).toEqual({}) // jsonplaceholder删除接口返回空对象
    })
  })

  // 测试提示功能
  describe('错误提示(tip)功能测试', () => {
    it('当请求失败时应触发tipFn', async () => {
      // 自定义错误提示函数
      const tipFn = vi.fn()
      const httpWithTip = new HttpClient(
        {
          lang: 'en',
          tip: true,
          tipFn,
        },
        { baseURL },
      )

      // 故意请求不存在的接口
      await httpWithTip.get('/invalid-path').catch(() => {})

      // 验证提示函数被调用
      expect(tipFn).toHaveBeenCalled()
      expect(tipFn.mock.calls[0][0]).toContain('404')
    })

    it('当disableTip为true时不应触发提示', async () => {
      const tipFn = vi.fn()
      const httpWithTip = new HttpClient({ tip: true, tipFn }, { baseURL })

      // 禁用提示的请求
      await httpWithTip
        .get('/invalid-path', undefined, {
          httpConfig: { disableTip: true },
        })
        .catch(() => {})

      expect(tipFn).not.toHaveBeenCalled()
    })
  })

  // 测试代理功能
  describe('代理(proxy)配置测试', () => {
    it('应正确代理匹配的路径', async () => {
      // 配置代理: 将/api/*代理到baseURL/*
      const httpWithProxy = new HttpClient(
        {
          proxyConfig: [['/api', baseURL]],
        },
        { baseURL: 'https://invalid-domain.com' }, // 无效的默认地址，确保代理生效
      )

      // 请求代理路径
      const data = await httpWithProxy.get('/api/posts/1')
      expect(data).toHaveProperty('id', 1)
    })

    it('应优先匹配最长的代理规则', async () => {
      const httpWithProxy = new HttpClient({
        proxyConfig: [
          ['/api/posts', `${baseURL}/posts`],
          ['/api/posts/1', `${baseURL}/posts/99`], // 更长的匹配规则
        ],
      })

      // 应匹配到第二个代理规则（更长路径）
      const data = await httpWithProxy.get('/api/posts/1')
      expect(data).toHaveProperty('id', 99)
    })
  })

  // 测试钩子函数
  describe('钩子函数(hooks)测试', () => {
    it('beforeHook应在请求发送前执行', async () => {
      const beforeHook = vi.fn(async config => {
        // 在钩子中添加自定义头
        config.headers['X-Test'] = 'beforeHook'
      })

      const httpWithHooks = new HttpClient({ beforeHook }, { baseURL })

      await httpWithHooks.get('/posts/1')
      expect(beforeHook).toHaveBeenCalled()
      // 验证钩子参数包含请求配置
      expect(beforeHook.mock.calls[0][0]).toHaveProperty('url', '/posts/1')
    })

    it('afterHook应在响应后执行', async () => {
      const afterHook = vi.fn()
      const httpWithHooks = new HttpClient({ afterHook }, { baseURL })

      await httpWithHooks.get('/posts/1')
      expect(afterHook).toHaveBeenCalled()
      // 验证钩子接收响应数据和错误标记
      const [response, isError] = afterHook.mock.calls[0]
      expect(isError).toBe(false)
      expect(response).toHaveProperty('status', 200)
    })

    it('错误场景下afterHook应正确执行', async () => {
      const afterHook = vi.fn()
      const httpWithHooks = new HttpClient({ afterHook }, { baseURL })

      // 故意发起失败请求
      await httpWithHooks.get('/invalid-path').catch(() => {})

      expect(afterHook).toHaveBeenCalled()
      const [error, isError] = afterHook.mock.calls[0]
      expect(isError).toBe(true)
      expect(error).toBeInstanceOf(Error)
    })

    it('可通过disableHooks禁用钩子函数', async () => {
      const beforeHook = vi.fn()
      const afterHook = vi.fn()
      const httpWithHooks = new HttpClient(
        { beforeHook, afterHook },
        { baseURL },
      )

      // 禁用所有钩子
      await httpWithHooks.get('/posts/1', undefined, {
        httpConfig: { disableHooks: true },
      })

      expect(beforeHook).not.toHaveBeenCalled()
      expect(afterHook).not.toHaveBeenCalled()
    })

    it('可单独禁用before或after钩子', async () => {
      const beforeHook = vi.fn()
      const afterHook = vi.fn()
      const httpWithHooks = new HttpClient(
        { beforeHook, afterHook },
        { baseURL },
      )

      // 只禁用before钩子
      await httpWithHooks.get('/posts/1', undefined, {
        httpConfig: { disableHooks: { before: true, after: false } },
      })

      expect(beforeHook).not.toHaveBeenCalled()
      expect(afterHook).toHaveBeenCalled()
    })
  })

  // 测试重复请求取消
  describe('重复请求处理测试', () => {
    it('cancelDuplicated应取消重复请求', async () => {
      const tipFn = vi.fn()
      const httpWithCancel = new HttpClient(
        {
          cancelDuplicated: true,
          tip: true,
          tipFn,
        },
        { baseURL },
      )

      // 同时发起两个相同请求
      const promise1 = httpWithCancel.get('/posts', { _limit: 1 })
      const promise2 = httpWithCancel.get('/posts', { _limit: 1 })

      const [data1, data2] = await Promise.allSettled([promise1, promise2])

      // 第一个请求被取消，第二个成功
      expect(data1.status).toBe('rejected')
      expect(data2.status).toBe('fulfilled')
      expect(tipFn).toHaveBeenCalledWith(
        expect.stringContaining('请求已取消: canceled （请求地址: /posts）'),
      )
    })
  })

  // 测试表单提交
  describe('表单提交测试', () => {
    it('formData应正确提交表单数据', async () => {
      const formData = {
        title: 'Form Post',
        body: 'Form Body',
      }

      const data = await baseHttp.formData('/users', formData)
      expect(data).toHaveProperty('id')
    })
  })
})

// 原始axios对比测试
describe('originalAxios 对比测试', () => {
  it('应与HttpClient保持一致的基础功能', async () => {
    // 对比POST请求结果
    const [axiosRes, httpRes] = await Promise.all([
      originalAxios.post(`${baseURL}/posts`, { title: 'Axios Test' }),
      new HttpClient().post(`${baseURL}/posts`, { title: 'HttpClient Test' }),
    ])

    expect(axiosRes.data).toHaveProperty('id')
    expect(httpRes).toHaveProperty('id')
  })
})
