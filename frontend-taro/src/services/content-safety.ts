import Taro from '@tarojs/taro'
import { getRuntimeEnv } from '@/utils/runtime-env'

const UNSAFE_CONTENT_MESSAGE = '所发布内容含违规信息'
const SERVICE_UNAVAILABLE_MESSAGE = '内容安全检查暂不可用，请稍后重试'
const WEAPP_CONTENT_SAFETY_ENV_ID = 'cloud1-d3g4xt39r26199032'
const DEFAULT_OPERATION_TIMEOUT_MS = 15_000

interface ContentSafetyResult {
  success?: boolean
  code?: string
  suggest?: 'pass' | 'review' | 'risky'
}

export interface ContentSafetyCloudClient {
  uploadFile(input: { cloudPath: string; filePath: string }): Promise<{ fileID: string }>
  callFunction(input: {
    name: 'checkContentSafety'
    data: Record<string, unknown>
  }): Promise<{ result?: unknown }>
  deleteFile(fileID: string): Promise<void>
}

export interface ContentSafetyAdapter {
  checkImage(filePath: string): Promise<void>
  checkText(content: string, scene: 2 | 3): Promise<void>
}

let registeredAdapter: ContentSafetyAdapter | null = null
let cloudInitialized = false

function assertPassed(value: unknown) {
  const result = (value || {}) as ContentSafetyResult
  if (result.success === true && result.suggest === 'pass') {
    return
  }
  if (result.code === 'UNSAFE_CONTENT' || result.suggest === 'risky' || result.suggest === 'review') {
    throw new Error(UNSAFE_CONTENT_MESSAGE)
  }
  throw new Error(SERVICE_UNAVAILABLE_MESSAGE)
}

function normalizeFailure(error: unknown): never {
  if (error instanceof Error && error.message === UNSAFE_CONTENT_MESSAGE) {
    throw error
  }
  throw new Error(SERVICE_UNAVAILABLE_MESSAGE)
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  return Promise.race([
    promise,
    new Promise<T>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error(SERVICE_UNAVAILABLE_MESSAGE)), timeoutMs)
    })
  ]).finally(() => {
    if (timer) {
      clearTimeout(timer)
    }
  })
}

function getFileExtension(filePath: string) {
  const match = filePath.toLowerCase().match(/\.(jpe?g|png|bmp|gif|webp)(?:$|\?)/)
  return match?.[1] === 'jpeg' ? 'jpg' : match?.[1] || 'jpg'
}

export function createContentSafetyAdapter(
  client: ContentSafetyCloudClient,
  options: { now?: () => number; random?: () => string; timeoutMs?: number } = {}
): ContentSafetyAdapter {
  const now = options.now ?? Date.now
  const random = options.random ?? (() => Math.random().toString(16).slice(2, 10))
  const timeoutMs = options.timeoutMs ?? DEFAULT_OPERATION_TIMEOUT_MS

  return {
    async checkImage(filePath) {
      let fileID = ''
      try {
        const upload = await withTimeout(
          client.uploadFile({
            cloudPath: `content-safety/${now()}-${random()}.${getFileExtension(filePath)}`,
            filePath
          }),
          timeoutMs
        )
        fileID = upload.fileID
        const response = await withTimeout(
          client.callFunction({
            name: 'checkContentSafety',
            data: { action: 'image', fileID }
          }),
          timeoutMs
        )
        assertPassed(response.result)
      } catch (error) {
        normalizeFailure(error)
      } finally {
        if (fileID) {
          await withTimeout(client.deleteFile(fileID), Math.min(timeoutMs, 5_000)).catch(() => undefined)
        }
      }
    },

    async checkText(content, scene) {
      const normalized = content.trim()
      if (!normalized) {
        return
      }
      try {
        const response = await withTimeout(
          client.callFunction({
            name: 'checkContentSafety',
            data: { action: 'text', content: normalized, scene }
          }),
          timeoutMs
        )
        assertPassed(response.result)
      } catch (error) {
        normalizeFailure(error)
      }
    }
  }
}

function createWeappClient(): ContentSafetyCloudClient | null {
  const cloud = Taro.cloud
  if (!cloud || typeof cloud.uploadFile !== 'function' || typeof cloud.callFunction !== 'function') {
    return null
  }
  if (!cloudInitialized) {
    cloud.init({ env: WEAPP_CONTENT_SAFETY_ENV_ID, traceUser: true })
    cloudInitialized = true
  }

  return {
    async uploadFile(input) {
      return cloud.uploadFile(input)
    },
    async callFunction(input) {
      return cloud.callFunction({
        ...input,
        config: { env: WEAPP_CONTENT_SAFETY_ENV_ID }
      })
    },
    async deleteFile(fileID) {
      await cloud.deleteFile({ fileList: [fileID] })
    }
  }
}

export function registerContentSafetyAdapter(adapter: ContentSafetyAdapter | null) {
  registeredAdapter = adapter
}

function getAdapter() {
  if (registeredAdapter) {
    return registeredAdapter
  }
  const client = createWeappClient()
  if (!client) {
    throw new Error(SERVICE_UNAVAILABLE_MESSAGE)
  }
  registeredAdapter = createContentSafetyAdapter(client)
  return registeredAdapter
}

export async function assertWeappImageSafe(filePath: string) {
  if (getRuntimeEnv() !== 'weapp') {
    return
  }
  await getAdapter().checkImage(filePath)
}

export async function assertWeappTextSafe(content: string, scene: 2 | 3) {
  if (getRuntimeEnv() !== 'weapp') {
    return
  }
  await getAdapter().checkText(content, scene)
}
