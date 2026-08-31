import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/utils/persistence', () => ({
  ensurePersistedString: () => 'user-test',
  readPersistedState: (_key: string, fallback: unknown) => fallback,
  writePersistedState: vi.fn(() => true)
}))

import { useUserStore } from './user-store'

describe('user store session', () => {
  beforeEach(() => {
    useUserStore.setState({
      isLoggedIn: false,
      username: '',
      email: '',
      phone: '',
      avatarPath: '',
      language: 'zh-CN'
    })
  })

  it('registers, edits bindings and logs out without discarding profile data', () => {
    const store = useUserStore.getState()
    store.register('creator01', '创物小熊')
    useUserStore.getState().setEmail('bear@example.com')
    useUserStore.getState().setPhone('13800138000')
    useUserStore.getState().logout()

    expect(useUserStore.getState()).toMatchObject({
      isLoggedIn: false,
      username: 'creator01',
      nickname: '创物小熊',
      email: 'bear@example.com',
      phone: '13800138000'
    })
  })

  it('clears account fields when the account is deactivated', () => {
    useUserStore.getState().register('creator02')
    useUserStore.getState().deactivate()
    expect(useUserStore.getState()).toMatchObject({
      isLoggedIn: false,
      username: '',
      email: '',
      phone: ''
    })
  })
})
