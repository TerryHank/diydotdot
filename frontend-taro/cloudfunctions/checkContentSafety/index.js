'use strict'

const MAX_IMAGE_BYTES = 10 * 1024 * 1024

class FunctionError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'FunctionError'
    this.code = code
  }
}

function getErrorCode(error) {
  return Number(error && (error.errCode || error.errcode || error.code))
}

function detectImageType(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) {
    throw new FunctionError('INVALID_IMAGE', 'Image is unavailable')
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg'
  }
  if (
    bytes.length >= 8 &&
    bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png'
  }
  if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return 'image/bmp'
  }
  if (bytes.length >= 6 && /^GIF8[79]a$/.test(bytes.subarray(0, 6).toString('ascii'))) {
    return 'image/gif'
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
    bytes.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp'
  }
  throw new FunctionError('INVALID_IMAGE', 'Unsupported image type')
}

function unsafeResult(suggest = 'risky') {
  return {
    success: false,
    code: 'UNSAFE_CONTENT',
    suggest,
    message: '所发布内容含违规信息'
  }
}

async function handleContentSafety(event, _context, dependencies) {
  const cloud = dependencies && dependencies.cloud
  if (!cloud || !cloud.openapi || !cloud.openapi.security) {
    throw new FunctionError('DEPENDENCY_ERROR', 'Security API is unavailable')
  }

  const wxContext = cloud.getWXContext()
  const openid = String(wxContext && wxContext.OPENID || '').trim()
  if (!openid) {
    throw new FunctionError('OPENID_REQUIRED', 'OpenID is unavailable')
  }

  if (event && event.action === 'text') {
    const content = String(event.content || '').trim().slice(0, 2500)
    const scene = Number(event.scene)
    if (!content || ![2, 3].includes(scene)) {
      throw new FunctionError('INVALID_REQUEST', 'Text content is invalid')
    }
    let response
    try {
      response = await cloud.openapi.security.msgSecCheck({
        openid,
        scene,
        version: 2,
        content
      })
    } catch (error) {
      if (getErrorCode(error) === 87014) {
        return unsafeResult()
      }
      throw new FunctionError('SECURITY_API_FAILED', 'Text security check failed')
    }
    const suggest = response && response.result && response.result.suggest
    return suggest === 'pass'
      ? { success: true, suggest: 'pass', traceId: response.traceId || response.trace_id }
      : unsafeResult(suggest === 'review' ? 'review' : 'risky')
  }

  if (event && event.action === 'image') {
    const fileID = String(event.fileID || '')
    if (!fileID.startsWith('cloud://') || typeof cloud.downloadFile !== 'function') {
      throw new FunctionError('INVALID_REQUEST', 'Cloud image is required')
    }
    const download = await cloud.downloadFile({ fileID })
    const bytes = Buffer.from(download && download.fileContent || [])
    const contentType = detectImageType(bytes)
    try {
      const response = await cloud.openapi.security.imgSecCheck({
        media: { contentType, value: bytes }
      })
      const suggest = response && response.result && response.result.suggest
      if (suggest && suggest !== 'pass') {
        return unsafeResult(suggest === 'review' ? 'review' : 'risky')
      }
      return { success: true, suggest: 'pass' }
    } catch (error) {
      if (getErrorCode(error) === 87014) {
        return unsafeResult()
      }
      throw new FunctionError('SECURITY_API_FAILED', 'Image security check failed')
    }
  }

  throw new FunctionError('INVALID_REQUEST', 'Unsupported content safety action')
}

function createDefaultDependencies() {
  const cloud = require('wx-server-sdk')
  cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
  return { cloud }
}

exports.FunctionError = FunctionError
exports.detectImageType = detectImageType
exports.handleContentSafety = handleContentSafety
exports.main = async (event, context) => {
  try {
    return await handleContentSafety(event, context, createDefaultDependencies())
  } catch (error) {
    return {
      success: false,
      code: error instanceof FunctionError ? error.code : 'SECURITY_CHECK_FAILED',
      message: '内容安全检查暂不可用，请稍后重试'
    }
  }
}

