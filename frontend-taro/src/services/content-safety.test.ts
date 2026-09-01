import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@tarojs/taro', () => ({ default: { cloud: undefined } }))
vi.mock('@/utils/runtime-env', () => ({ getRuntimeEnv: () => 'h5' }))

import {
  createContentSafetyAdapter,
  createWeappCloudClient,
  registerContentSafetyAdapter,
  type ContentSafetyCloudClient,
  type WeappCloudApi
} from './content-safety'

function createClient(overrides: Partial<ContentSafetyCloudClient> = {}) {
  return {
    uploadFile: vi.fn().mockResolvedValue({ fileID: 'cloud://safe/input.jpg' }),
    callFunction: vi.fn().mockResolvedValue({
      result: { success: true, suggest: 'pass' }
    }),
    deleteFile: vi.fn().mockResolvedValue(undefined),
    ...overrides
  } satisfies ContentSafetyCloudClient
}

afterEach(() => {
  registerContentSafetyAdapter(null)
  vi.restoreAllMocks()
})

describe('content safety adapter', () => {
  it('settles native WeChat cloud operations through complete callbacks', async () => {
    const cloud = {
      init: vi.fn(),
      uploadFile: vi.fn((input) => {
        input.complete({ fileID: 'cloud://safe/native.jpg', errMsg: 'uploadFile:ok' })
      }),
      callFunction: vi.fn((input) => {
        input.complete({
          result: { success: true, suggest: 'pass' },
          errMsg: 'callFunction:ok'
        })
      }),
      deleteFile: vi.fn((input) => {
        input.complete({ fileList: [], errMsg: 'deleteFile:ok' })
      })
    } as unknown as WeappCloudApi
    const adapter = createContentSafetyAdapter(createWeappCloudClient(cloud), {
      timeoutMs: 50
    })

    await expect(adapter.checkImage('/tmp/native.jpg')).resolves.toBeUndefined()
    expect(cloud.uploadFile).toHaveBeenCalledTimes(1)
    expect(cloud.callFunction).toHaveBeenCalledTimes(1)
    expect(cloud.deleteFile).toHaveBeenCalledTimes(1)
  })

  it('rejects a native WeChat complete callback that reports failure', async () => {
    const cloud = {
      init: vi.fn(),
      uploadFile: vi.fn((input) => {
        input.complete({ errMsg: 'uploadFile:fail network timeout' })
      }),
      callFunction: vi.fn(),
      deleteFile: vi.fn()
    } as unknown as WeappCloudApi
    const adapter = createContentSafetyAdapter(createWeappCloudClient(cloud), {
      timeoutMs: 50
    })

    await expect(adapter.checkImage('/tmp/native.jpg')).rejects.toThrow(
      '内容安全检查暂不可用，请稍后重试'
    )
    expect(cloud.callFunction).not.toHaveBeenCalled()
  })

  it('checks an uploaded image and always removes the temporary cloud file', async () => {
    const client = createClient()
    const adapter = createContentSafetyAdapter(client, {
      now: () => 123,
      random: () => 'fixed'
    })

    await expect(adapter.checkImage('/tmp/input.jpeg')).resolves.toBeUndefined()
    expect(client.uploadFile).toHaveBeenCalledWith({
      cloudPath: 'content-safety/123-fixed.jpg',
      filePath: '/tmp/input.jpeg'
    })
    expect(client.callFunction).toHaveBeenCalledWith({
      name: 'checkContentSafety',
      data: { action: 'image', fileID: 'cloud://safe/input.jpg' }
    })
    expect(client.deleteFile).toHaveBeenCalledWith('cloud://safe/input.jpg')
  })

  it.each(['risky', 'review'] as const)('blocks %s content with the required generic message', async (suggest) => {
    const client = createClient({
      callFunction: vi.fn().mockResolvedValue({
        result: { success: false, code: 'UNSAFE_CONTENT', suggest }
      })
    })
    const adapter = createContentSafetyAdapter(client)

    await expect(adapter.checkText('bad content', 3)).rejects.toThrow('所发布内容含违规信息')
  })

  it('fails closed when the cloud function is unavailable', async () => {
    const client = createClient({
      callFunction: vi.fn().mockRejectedValue(new Error('network unavailable'))
    })
    const adapter = createContentSafetyAdapter(client)

    await expect(adapter.checkText('hello', 2)).rejects.toThrow('内容安全检查暂不可用，请稍后重试')
  })

  it('fails closed instead of waiting forever for a cloud operation', async () => {
    const client = createClient({
      callFunction: vi.fn(() => new Promise(() => undefined))
    })
    const adapter = createContentSafetyAdapter(client, { timeoutMs: 5 })

    await expect(adapter.checkText('hello', 3)).rejects.toThrow(
      '内容安全检查暂不可用，请稍后重试'
    )
  })
})
