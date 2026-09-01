import Taro from '@tarojs/taro'
import { getRuntimeEnv } from '@/utils/runtime-env'

const UNSAFE_CONTENT_MESSAGE = '所发布内容含违规信息'
const SERVICE_UNAVAILABLE_MESSAGE = '内容安全检查暂不可用，请稍后重试'
const WEAPP_CONTENT_SAFETY_ENV_ID = 'cloud1-d3g4xt39r26199032'
const DEFAULT_OPERATION_TIMEOUT_MS = 20_000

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

interface WeappCloudCallbacks<T> {
  success: (result: T) => void
  fail: (error: unknown) => void
  complete: (result: T | { errMsg?: string }) => void
}

export interface WeappCloudApi {
  init(input: { env: string; traceUser: boolean }): void
  uploadFile(input: {
    cloudPath: string
    filePath: string
  } & WeappCloudCallbacks<{ fileID: string; errMsg?: string }>): unknown
  callFunction(input: {
    name: 'checkContentSafety'
    data: Record<string, unknown>
    config: { env: string }
  } & WeappCloudCallbacks<{ result?: unknown; errMsg?: string }>): unknown
  deleteFile(input: {
    fileList: string[]
  } & WeappCloudCallbacks<{ fileList?: unknown[]; errMsg?: string }>): unknown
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

function callbackOperation<T>(
  start: (callbacks: WeappCloudCallbacks<T>) => unknown
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false
    const finish = (handler: (value: never) => void, value: unknown) => {
      if (settled) return
      settled = true
      handler(value as never)
    }

    try {
      start({
        success: (result) => finish(resolve, result),
        fail: (error) => finish(reject, error),
        complete: (result) => {
          if (settled) return
          const errMsg =
            result && typeof result === 'object' && 'errMsg' in result
              ? String(result.errMsg || '')
              : ''
          if (!errMsg || errMsg.endsWith(':ok')) {
            finish(resolve, result)
          } else {
            finish(reject, result)
          }
        }
      })
    } catch (error) {
      finish(reject, error)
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

export function createWeappCloudClient(
  cloud: WeappCloudApi,
  envId = WEAPP_CONTENT_SAFETY_ENV_ID
): ContentSafetyCloudClient {
  return {
    uploadFile(input) {
      return callbackOperation((callbacks) =>
        cloud.uploadFile({ ...input, ...callbacks })
      )
    },
    callFunction(input) {
      return callbackOperation((callbacks) =>
        cloud.callFunction({
          ...input,
          config: { env: envId },
          ...callbacks
        })
      )
    },
    deleteFile(fileID) {
      return callbackOperation((callbacks) =>
        cloud.deleteFile({ fileList: [fileID], ...callbacks })
      ).then(() => undefined)
    }
  }
}

function createWeappClient(): ContentSafetyCloudClient | null {
  const wxCloud =
    typeof globalThis !== 'undefined'
      ? (globalThis as { wx?: { cloud?: WeappCloudApi } }).wx?.cloud
      : undefined
  const cloud = wxCloud ?? (Taro.cloud as unknown as WeappCloudApi | undefined)
  if (!cloud || typeof cloud.uploadFile !== 'function' || typeof cloud.callFunction !== 'function') {
    return null
  }
  if (!cloudInitialized) {
    cloud.init({ env: WEAPP_CONTENT_SAFETY_ENV_ID, traceUser: true })
    cloudInitialized = true
  }
  return createWeappCloudClient(cloud)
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
