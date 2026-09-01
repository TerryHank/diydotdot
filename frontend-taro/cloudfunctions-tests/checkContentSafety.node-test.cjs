'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const contentSafety = require('../cloudfunctions/checkContentSafety/index.js')

const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01])

function dependencies(overrides = {}) {
  return {
    cloud: {
      getWXContext: () => ({ OPENID: 'openid-123' }),
      downloadFile: async () => ({ fileContent: PNG_BYTES }),
      openapi: {
        security: {
          msgSecCheck: async () => ({ result: { suggest: 'pass' }, trace_id: 'trace-text' }),
          imgSecCheck: async () => ({ errCode: 0 })
        }
      }
    },
    ...overrides
  }
}

test('checks forum text with the current user openid', async () => {
  let captured
  const deps = dependencies()
  deps.cloud.openapi.security.msgSecCheck = async (input) => {
    captured = input
    return { result: { suggest: 'pass' }, trace_id: 'trace-text' }
  }

  const result = await contentSafety.handleContentSafety(
    { action: 'text', content: 'hello', scene: 3 },
    {},
    deps
  )

  assert.deepEqual(captured, {
    openid: 'openid-123',
    scene: 3,
    version: 2,
    content: 'hello'
  })
  assert.deepEqual(result, { success: true, suggest: 'pass', traceId: 'trace-text' })
})

test('blocks risky and review text', async (t) => {
  for (const suggest of ['risky', 'review']) {
    await t.test(suggest, async () => {
      const deps = dependencies()
      deps.cloud.openapi.security.msgSecCheck = async () => ({ result: { suggest } })
      const result = await contentSafety.handleContentSafety(
        { action: 'text', content: 'bad', scene: 2 },
        {},
        deps
      )
      assert.equal(result.success, false)
      assert.equal(result.code, 'UNSAFE_CONTENT')
      assert.equal(result.message, '所发布内容含违规信息')
    })
  }
})

test('downloads and checks a cloud image', async () => {
  let captured
  const deps = dependencies()
  deps.cloud.openapi.security.imgSecCheck = async (input) => {
    captured = input
    return { errCode: 0 }
  }
  const result = await contentSafety.handleContentSafety(
    { action: 'image', fileID: 'cloud://input/example.png' },
    {},
    deps
  )

  assert.equal(captured.media.contentType, 'image/png')
  assert.equal(Buffer.isBuffer(captured.media.value), true)
  assert.deepEqual(result, { success: true, suggest: 'pass' })
})

test('maps the WeChat risky image error to the generic public result', async () => {
  const deps = dependencies()
  deps.cloud.openapi.security.imgSecCheck = async () => {
    throw { errCode: 87014, errMsg: 'risky content' }
  }
  const result = await contentSafety.handleContentSafety(
    { action: 'image', fileID: 'cloud://input/example.png' },
    {},
    deps
  )

  assert.deepEqual(result, {
    success: false,
    code: 'UNSAFE_CONTENT',
    suggest: 'risky',
    message: '所发布内容含违规信息'
  })
})

test('pins the cloud runtime dependency used by the deployed function', () => {
  const packageJson = JSON.parse(
    fs.readFileSync(
      path.join(__dirname, '..', 'cloudfunctions', 'checkContentSafety', 'package.json'),
      'utf8'
    )
  )
  assert.deepEqual(packageJson.dependencies, { 'wx-server-sdk': '4.0.2' })

  const config = JSON.parse(
    fs.readFileSync(
      path.join(__dirname, '..', 'cloudfunctions', 'checkContentSafety', 'config.json'),
      'utf8'
    )
  )
  assert.equal(config.timeout, 20)
  assert.deepEqual(config.permissions.openapi, [
    'security.msgSecCheck',
    'security.imgSecCheck'
  ])
})
