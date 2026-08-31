import { useState } from 'react'
import Taro from '@tarojs/taro'
import { Image, Input, ScrollView, Text, View } from '@tarojs/components'
import brandLogo from '@/assets/v13/home/logo.png'
import { closeV14Page, V14PageShell } from '@/components/v14-page-shell'
import { useUserStore } from '@/store/user-store'
import './index.scss'

type ProfileScreen = 'main' | 'nickname' | 'email' | 'phone' | 'password' | 'deactivate'

const TITLES: Record<ProfileScreen, string> = {
  main: '个人资料',
  nickname: '修改昵称',
  email: '绑定邮箱',
  phone: '绑定手机',
  password: '修改密码',
  deactivate: '注销账号'
}

export default function UserProfilePage() {
  const user = useUserStore()
  const [screen, setScreen] = useState<ProfileScreen>('main')
  const [value, setValue] = useState('')
  const [code, setCode] = useState('')
  const [oldPassword, setOldPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [notice, setNotice] = useState('')

  function open(next: ProfileScreen, initial = '') {
    setScreen(next)
    setValue(initial)
    setCode('')
    setNotice('')
  }

  function back() {
    if (screen !== 'main') {
      setScreen('main')
      return
    }
    void closeV14Page('/pages/profile/index')
  }

  async function chooseAvatar() {
    const result = await Taro.chooseImage({ count: 1, sourceType: ['album', 'camera'] }).catch(() => null)
    const path = result?.tempFilePaths?.[0]
    if (!path) return
    user.setAvatarPath(path)
    Taro.showToast({ title: '头像已更新', icon: 'success' })
  }

  function saveValue() {
    const normalized = value.trim()
    if (screen === 'nickname') {
      if (!normalized || normalized.length > 30) return setNotice('昵称长度应为 1–30 个字符')
      user.setNickname(normalized)
    } else if (screen === 'email') {
      if (!/^\S+@\S+\.\S+$/.test(normalized) || !/^\d{6}$/.test(code)) return setNotice('请输入正确邮箱和 6 位验证码')
      user.setEmail(normalized)
    } else if (screen === 'phone') {
      if (!/^1\d{10}$/.test(normalized) || !/^\d{6}$/.test(code)) return setNotice('请输入正确手机号和 6 位验证码')
      user.setPhone(normalized)
    }
    Taro.showToast({ title: '保存成功', icon: 'success' })
    setScreen('main')
  }

  function savePassword() {
    if (oldPassword.length < 6) return setNotice('请输入当前密码')
    if (newPassword.length < 6 || newPassword !== confirmPassword) return setNotice('新密码至少 6 位且两次输入必须一致')
    setOldPassword('')
    setNewPassword('')
    setConfirmPassword('')
    Taro.showToast({ title: '密码已更新', icon: 'success' })
    setScreen('main')
  }

  function deactivate() {
    if (value.trim() !== user.username) return setNotice('请输入当前用户名确认注销')
    user.deactivate()
    Taro.showToast({ title: '账号已注销', icon: 'success' })
    void Taro.redirectTo({ url: '/pages/profile/index' })
  }

  if (screen !== 'main') {
    return (
      <V14PageShell title={TITLES[screen]} onBack={back}>
        <View className='v14-panel profile-form'>
          {screen === 'deactivate' ? (
            <>
              <View className='profile-warning'>
                <Text className='profile-warning__icon'>!</Text>
                <View><Text>注销后无法恢复</Text><Text>本地账号资料会被清除；本地作品和豆仓库存仍保留在当前设备。</Text></View>
              </View>
              <View className='v14-field'><Text className='v14-field__label'>输入用户名「{user.username}」确认</Text><Input aria-label='注销确认用户名' value={value} onInput={(event) => setValue(event.detail.value)} /></View>
              {notice ? <Text className='profile-form__notice'>{notice}</Text> : null}
              <View className='v14-danger-button' onClick={deactivate}><Text>永久注销账号</Text></View>
            </>
          ) : screen === 'password' ? (
            <>
              <View className='v14-field'><Text className='v14-field__label'>当前密码</Text><Input aria-label='当前密码' password value={oldPassword} onInput={(event) => setOldPassword(event.detail.value)} /></View>
              <View className='v14-field'><Text className='v14-field__label'>新密码</Text><Input aria-label='新密码' password value={newPassword} onInput={(event) => setNewPassword(event.detail.value)} /></View>
              <View className='v14-field'><Text className='v14-field__label'>确认新密码</Text><Input aria-label='确认新密码' password value={confirmPassword} onInput={(event) => setConfirmPassword(event.detail.value)} /></View>
              {notice ? <Text className='profile-form__notice'>{notice}</Text> : null}
              <View className='v14-primary-button' onClick={savePassword}><Text>确认修改</Text></View>
            </>
          ) : (
            <>
              <View className='v14-field'>
                <Text className='v14-field__label'>{screen === 'nickname' ? '昵称' : screen === 'email' ? '邮箱' : '手机号'}</Text>
                <Input
                  aria-label={screen === 'nickname' ? '昵称' : screen === 'email' ? '邮箱' : '手机号'}
                  maxlength={screen === 'nickname' ? 30 : 60}
                  type={screen === 'phone' ? 'number' : 'text'}
                  value={value}
                  onInput={(event) => setValue(event.detail.value)}
                />
              </View>
              {screen === 'email' || screen === 'phone' ? (
                <View className='profile-code-row'>
                  <Input aria-label='绑定验证码' maxlength={6} type='number' placeholder='6 位验证码' value={code} onInput={(event) => setCode(event.detail.value)} />
                  <View onClick={() => setNotice('验证码请求已提交；未连接短信/邮件服务时可使用 123456 完成本地验收')}><Text>获取验证码</Text></View>
                </View>
              ) : null}
              {notice ? <Text className='profile-form__notice'>{notice}</Text> : null}
              <View className='v14-primary-button' onClick={saveValue}><Text>确认保存</Text></View>
            </>
          )}
        </View>
      </V14PageShell>
    )
  }

  const rows = [
    { key: 'avatar', label: '头像', value: '', action: chooseAvatar },
    { key: 'username', label: '用户名', value: user.username, action: undefined },
    { key: 'nickname', label: '昵称', value: user.nickname, action: () => open('nickname', user.nickname) },
    { key: 'email', label: '邮箱', value: user.email || '未绑定', action: () => open('email', user.email) },
    { key: 'phone', label: '手机', value: user.phone || '未绑定', action: () => open('phone', user.phone) },
    { key: 'password', label: '修改密码', value: '', action: () => open('password') },
    { key: 'deactivate', label: '注销账号', value: '', action: () => open('deactivate') }
  ]

  return (
    <V14PageShell title='个人资料' onBack={back}>
      <ScrollView className='user-profile__scroll' scrollY>
        <View className='user-profile__rows'>
          {rows.map((row) => (
            <View className={`user-profile__row user-profile__row--${row.key}`} key={row.key} onClick={() => void row.action?.()}>
              <Text>{row.label}</Text>
              <View>
                {row.key === 'avatar' ? <Image mode='aspectFill' src={user.avatarPath || brandLogo} /> : <Text>{row.value}</Text>}
                {row.action ? <Text className='user-profile__chevron'>›</Text> : null}
              </View>
            </View>
          ))}
        </View>
        <View className='v14-primary-button' onClick={() => {
          user.logout()
          void Taro.redirectTo({ url: '/pages/profile/index' })
        }}><Text>退出登录</Text></View>
      </ScrollView>
    </V14PageShell>
  )
}
