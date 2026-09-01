import { useEffect } from 'react'
import Taro from '@tarojs/taro'
import { Image, ScrollView, Text, View } from '@tarojs/components'
import { AppTabBar } from '@/components/app-tab-bar'
import clearIcon from '@/assets/v14/profile/clear.png'
import deviceIcon from '@/assets/v14/profile/device.png'
import disclaimerIcon from '@/assets/v14/profile/disclaimer.png'
import languageIcon from '@/assets/v14/profile/language.png'
import loginAvatar from '@/assets/v14/profile/not-logged-in.png'
import brandLogo from '@/assets/v13/home/logo.png'
import permissionIcon from '@/assets/v14/profile/permission.png'
import shareCodeIcon from '@/assets/v14/profile/share-code.png'
import updateIcon from '@/assets/v14/profile/update.png'
import { useHistoryStore } from '@/store/history-store'
import { usePatternStore } from '@/store/pattern-store'
import { useUserStore } from '@/store/user-store'
import { getAccountProfile } from '@/services/account-service'
import {
  clearPrivateApiAccessToken,
  getPrivateApiAccessToken
} from '@/services/identity'
import './index.scss'

interface ProfileMenuItem {
  key: string
  label: string
  icon: string
  showChevron?: boolean
  trailing?: string
  onClick: () => void | Promise<void>
}

export default function ProfilePage() {
  const isLoggedIn = useUserStore((state) => state.isLoggedIn)
  const nickname = useUserStore((state) => state.nickname)
  const avatarPath = useUserStore((state) => state.avatarPath)
  const applyAuthenticatedUser = useUserStore((state) => state.applyAuthenticatedUser)
  const logout = useUserStore((state) => state.logout)

  useEffect(() => {
    if (!isLoggedIn) return
    const token = getPrivateApiAccessToken()
    if (!token) {
      logout()
      return
    }
    void getAccountProfile(token)
      .then(applyAuthenticatedUser)
      .catch(() => {
        clearPrivateApiAccessToken()
        logout()
      })
  }, [applyAuthenticatedUser, isLoggedIn, logout])

  async function handleClearScreen() {
    const result = await Taro.showModal({
      title: '清空屏幕',
      content: '将清空当前画布与本地生成历史，是否继续？',
      confirmText: '清空',
      confirmColor: '#b86116'
    })
    if (!result.confirm) return
    usePatternStore.getState().clear()
    useHistoryStore.getState().clearHistory()
    Taro.showToast({ title: '已清空', icon: 'success' })
  }

  function handleUpdate() {
    if (typeof Taro.getUpdateManager !== 'function') {
      Taro.showToast({ title: '当前已是最新版本', icon: 'none' })
      return
    }
    const updateManager = Taro.getUpdateManager()
    updateManager.onCheckForUpdate((result) => {
      Taro.showToast({
        title: result.hasUpdate ? '发现新版本，下载后将提示重启' : '当前已是最新版本',
        icon: 'none'
      })
    })
  }

  const menuItems: ProfileMenuItem[] = [
    { key: 'language', label: '语言', icon: languageIcon, showChevron: true, onClick: () => Taro.navigateTo({ url: '/pages/settings/index?section=language' }) },
    { key: 'clear', label: '清空屏幕', icon: clearIcon, onClick: handleClearScreen },
    {
      key: 'device',
      label: '设备信息',
      icon: deviceIcon,
      showChevron: true,
      onClick: () => Taro.navigateTo({ url: '/pages/settings/index?section=device' })
    },
    {
      key: 'share-code',
      label: '识别分享口令',
      icon: shareCodeIcon,
      showChevron: true,
      onClick: () => Taro.navigateTo({ url: '/pages/settings/index?section=share-token' })
    },
    {
      key: 'permission',
      label: '权限检查',
      icon: permissionIcon,
      showChevron: true,
      onClick: () => Taro.navigateTo({ url: '/pages/settings/index?section=permission' })
    },
    {
      key: 'disclaimer',
      label: '免责声明',
      icon: disclaimerIcon,
      showChevron: true,
      onClick: () => Taro.navigateTo({ url: '/pages/settings/index?section=disclaimer' })
    },
    { key: 'update', label: '检查更新', icon: updateIcon, trailing: 'V14.2.8', onClick: handleUpdate }
  ]

  return (
    <View className='profile-page'>
      <ScrollView className='profile-page__scroll' scrollY>
        <View className='profile-page__content'>
          <View
            className='profile-login'
            onClick={() => void Taro.navigateTo({ url: isLoggedIn ? '/pages/user-profile/index' : '/pages/auth/index' })}
          >
            <Image className='profile-login__avatar' mode='aspectFill' src={avatarPath || (isLoggedIn ? brandLogo : loginAvatar)} />
            <Text className='profile-login__text'>{isLoggedIn ? nickname : '登录/注册'}</Text>
          </View>

          <View className='profile-menu'>
            {menuItems.map((item) => (
              <View
                key={item.key}
                className='profile-menu__item'
                hoverClass='profile-menu__item--hover'
                onClick={() => void item.onClick()}
              >
                <Image className='profile-menu__icon' mode='aspectFit' src={item.icon} />
                <Text className='profile-menu__label'>{item.label}</Text>
                {item.trailing ? (
                  <Text className='profile-menu__trailing'>{item.trailing}</Text>
                ) : item.showChevron ? (
                  <Text className='profile-menu__chevron'>›</Text>
                ) : null}
              </View>
            ))}
          </View>

          <View className='profile-disclaimer-link' onClick={() => void Taro.navigateTo({ url: '/pages/settings/index?section=disclaimer' })}>
            <Text>已阅读并同意《免责声明》</Text>
          </View>
        </View>
      </ScrollView>
      <AppTabBar current='profile' />
    </View>
  )
}
