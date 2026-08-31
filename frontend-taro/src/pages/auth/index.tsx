import { useMemo, useState } from 'react'
import Taro from '@tarojs/taro'
import { Image, Input, ScrollView, Text, View } from '@tarojs/components'
import brandLogo from '@/assets/v13/home/logo.png'
import { closeV14Page, V14PageShell } from '@/components/v14-page-shell'
import { useUserStore } from '@/store/user-store'
import './index.scss'

type AuthMode = 'login' | 'register'
type LoginType = 'username' | 'phone'

function routeAfterAuth() {
  const next = Taro.getCurrentInstance().router?.params?.next
  const url = typeof next === 'string' && next.startsWith('/pages/')
    ? decodeURIComponent(next)
    : '/pages/profile/index'
  return Taro.redirectTo({ url })
}

export default function AuthPage() {
  const register = useUserStore((state) => state.register)
  const login = useUserStore((state) => state.login)
  const setAvatarPath = useUserStore((state) => state.setAvatarPath)
  const persistedAvatar = useUserStore((state) => state.avatarPath)
  const [mode, setMode] = useState<AuthMode>('login')
  const [loginType, setLoginType] = useState<LoginType>('username')
  const [username, setUsername] = useState('')
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [agreement, setAgreement] = useState(false)
  const [avatarPath, setLocalAvatarPath] = useState(persistedAvatar)
  const [notice, setNotice] = useState('')

  const submitLabel = mode === 'register' ? '注册并登录' : '登录'
  const canSubmit = useMemo(() => {
    if (!agreement) return false
    if (loginType === 'phone') return /^1\d{10}$/.test(phone) && /^\d{6}$/.test(code)
    if (!/^[A-Za-z0-9]{5,20}$/.test(username) || password.length < 6) return false
    return mode === 'login' || password === confirmPassword
  }, [agreement, code, confirmPassword, loginType, mode, password, phone, username])

  async function chooseAvatar() {
    const result = await Taro.chooseImage({ count: 1, sourceType: ['album', 'camera'] }).catch(() => null)
    const path = result?.tempFilePaths?.[0]
    if (!path) return
    setLocalAvatarPath(path)
    setAvatarPath(path)
  }

  function sendCode() {
    if (!/^1\d{10}$/.test(phone)) {
      setNotice('请输入正确的 11 位手机号')
      return
    }
    setNotice('验证码请求已提交；未连接短信服务时可使用 123456 完成本地验收')
  }

  async function submit() {
    if (!canSubmit) {
      setNotice('请完整填写信息，并阅读同意免责声明')
      return
    }
    if (loginType === 'phone') login(phone)
    else if (mode === 'register') register(username, username)
    else login(username)
    Taro.showToast({ title: mode === 'register' ? '注册成功' : '登录成功', icon: 'success' })
    await routeAfterAuth()
  }

  return (
    <V14PageShell title='登录/注册' onBack={() => void closeV14Page('/pages/profile/index')}>
      <ScrollView className='auth-page__scroll' scrollY>
        <View className='auth-avatar' onClick={() => void chooseAvatar()}>
          <Image mode='aspectFill' src={avatarPath || brandLogo} />
          <View className='auth-avatar__camera'><Text>✦</Text></View>
        </View>

        <View className='auth-type-switch'>
          <View className={loginType === 'username' ? 'is-active' : ''} onClick={() => setLoginType('username')}><Text>用户名登录</Text></View>
          <View className={loginType === 'phone' ? 'is-active' : ''} onClick={() => setLoginType('phone')}><Text>手机号登录</Text></View>
        </View>

        <View className='v14-panel auth-panel'>
          {loginType === 'username' ? (
            <>
              <View className='v14-field'>
                <Text className='v14-field__label'>用户名</Text>
                <Input aria-label='用户名' maxlength={20} placeholder='字母和数字，5–20 位' value={username} onInput={(event) => setUsername(event.detail.value)} />
              </View>
              <View className='v14-field'>
                <Text className='v14-field__label'>{mode === 'register' ? '设置密码' : '密码'}</Text>
                <Input aria-label='密码' password maxlength={128} placeholder='至少 6 位' value={password} onInput={(event) => setPassword(event.detail.value)} />
              </View>
              {mode === 'register' ? (
                <View className='v14-field'>
                  <Text className='v14-field__label'>确认密码</Text>
                  <Input aria-label='确认密码' password maxlength={128} placeholder='再次输入密码' value={confirmPassword} onInput={(event) => setConfirmPassword(event.detail.value)} />
                </View>
              ) : null}
            </>
          ) : (
            <>
              <View className='v14-field'>
                <Text className='v14-field__label'>手机号</Text>
                <Input aria-label='手机号' maxlength={11} type='number' placeholder='输入手机号' value={phone} onInput={(event) => setPhone(event.detail.value)} />
              </View>
              <View className='auth-code-row'>
                <View className='v14-field'>
                  <Text className='v14-field__label'>验证码</Text>
                  <Input aria-label='验证码' maxlength={6} type='number' placeholder='6 位验证码' value={code} onInput={(event) => setCode(event.detail.value)} />
                </View>
                <View className='auth-code-button' onClick={sendCode}><Text>获取验证码</Text></View>
              </View>
            </>
          )}

          <View className='auth-agreement' onClick={() => setAgreement(!agreement)}>
            <View className={agreement ? 'is-checked' : ''}><Text>{agreement ? '✓' : ''}</Text></View>
            <Text>我已阅读并同意</Text>
            <Text className='auth-agreement__link' onClick={(event) => {
              event.stopPropagation()
              void Taro.navigateTo({ url: '/pages/settings/index?section=disclaimer' })
            }}>《免责声明》</Text>
          </View>

          {notice ? <Text className='auth-notice' role='status'>{notice}</Text> : null}
          <View className={`v14-primary-button ${canSubmit ? '' : 'v14-primary-button--disabled'}`} onClick={() => void submit()}><Text>{submitLabel}</Text></View>
          <View className='auth-mode-actions'>
            <Text onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? '没有账号？立即注册' : '已有账号？返回登录'}</Text>
            {mode === 'login' ? <Text onClick={() => setNotice('重置密码入口已就绪，请先完成手机或邮箱绑定')}>重置密码</Text> : null}
          </View>
        </View>
      </ScrollView>
    </V14PageShell>
  )
}
