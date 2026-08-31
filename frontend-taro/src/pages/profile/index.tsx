import Taro from '@tarojs/taro'
import { Image, ScrollView, Text, View } from '@tarojs/components'
import { AppTabBar } from '@/components/app-tab-bar'
import clearIcon from '@/assets/v14/profile/clear.png'
import deviceIcon from '@/assets/v14/profile/device.png'
import disclaimerIcon from '@/assets/v14/profile/disclaimer.png'
import languageIcon from '@/assets/v14/profile/language.png'
import loginAvatar from '@/assets/v14/profile/not-logged-in.png'
import permissionIcon from '@/assets/v14/profile/permission.png'
import shareCodeIcon from '@/assets/v14/profile/share-code.png'
import updateIcon from '@/assets/v14/profile/update.png'
import { useHistoryStore } from '@/store/history-store'
import { usePatternStore } from '@/store/pattern-store'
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
  async function handleLanguage() {
    const result = await Taro.showActionSheet({
      alertText: '选择语言',
      itemList: ['简体中文', 'English']
    }).catch(() => null)
    if (result?.tapIndex === 1) {
      Taro.showToast({ title: 'English 界面将在后续版本开放', icon: 'none' })
    }
  }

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

  async function handleShareCode() {
    await Taro.showShareMenu({
      withShareTicket: true,
      menus: ['shareAppMessage', 'shareTimeline']
    })
    Taro.showToast({ title: '请使用右上角分享给好友或朋友圈', icon: 'none' })
  }

  async function handlePermissions() {
    if (typeof Taro.openSetting !== 'function') {
      Taro.showToast({ title: '当前环境不支持权限设置', icon: 'none' })
      return
    }
    await Taro.openSetting()
  }

  async function handleDisclaimer() {
    await Taro.showModal({
      title: '免责声明',
      content: '用户上传或发布的图片应合法合规。系统会进行内容安全检测，违规内容将无法发布。',
      showCancel: false
    })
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
    { key: 'language', label: '语言', icon: languageIcon, showChevron: true, onClick: handleLanguage },
    { key: 'clear', label: '清空屏幕', icon: clearIcon, onClick: handleClearScreen },
    {
      key: 'device',
      label: '设备信息',
      icon: deviceIcon,
      showChevron: true,
      onClick: () => Taro.navigateTo({ url: '/pages/account/index' })
    },
    {
      key: 'share-code',
      label: '识别分享口令',
      icon: shareCodeIcon,
      showChevron: true,
      onClick: handleShareCode
    },
    {
      key: 'permission',
      label: '权限检查',
      icon: permissionIcon,
      showChevron: true,
      onClick: handlePermissions
    },
    {
      key: 'disclaimer',
      label: '免责声明',
      icon: disclaimerIcon,
      showChevron: true,
      onClick: handleDisclaimer
    },
    { key: 'update', label: '检查更新', icon: updateIcon, trailing: 'V14.2.6', onClick: handleUpdate }
  ]

  return (
    <View className='profile-page'>
      <ScrollView className='profile-page__scroll' scrollY>
        <View className='profile-page__content'>
          <View
            className='profile-login'
            onClick={() => void Taro.navigateTo({ url: '/pages/account/index' })}
          >
            <Image className='profile-login__avatar' mode='aspectFit' src={loginAvatar} />
            <Text className='profile-login__text'>登录/注册</Text>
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

          <View className='profile-disclaimer-link' onClick={() => void handleDisclaimer()}>
            <Text>已阅读并同意《免责声明》</Text>
          </View>
        </View>
      </ScrollView>
      <AppTabBar current='profile' />
    </View>
  )
}
