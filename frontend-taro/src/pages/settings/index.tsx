import { useMemo, useState } from 'react'
import Taro from '@tarojs/taro'
import { Input, ScrollView, Text, View } from '@tarojs/components'
import { buildPatternStateFromHistory } from '@/features/pixel-editor/history'
import { V14PageShell } from '@/components/v14-page-shell'
import { parsePatternShareToken } from '@/services/share-token'
import { useDeviceStore } from '@/store/device-store'
import { useHistoryStore } from '@/store/history-store'
import { usePatternStore } from '@/store/pattern-store'
import { type AppLanguage, useUserStore } from '@/store/user-store'
import type { PatternHistoryEntry } from '@/types/community'
import './index.scss'

type SettingsSection = 'language' | 'permission' | 'device' | 'share-token' | 'disclaimer'

const SECTION_TITLES: Record<SettingsSection, string> = {
  language: '语言',
  permission: '权限检查',
  device: '设备信息',
  'share-token': '识别分享口令',
  disclaimer: '免责声明'
}

function currentSection(): SettingsSection {
  const section = Taro.getCurrentInstance().router?.params?.section
  return section && section in SECTION_TITLES ? section as SettingsSection : 'language'
}

function LanguageSettings() {
  const language = useUserStore((state) => state.language)
  const setLanguage = useUserStore((state) => state.setLanguage)
  const options: Array<{ value: AppLanguage; label: string; detail: string }> = [
    { value: 'zh-CN', label: '简体中文', detail: 'Chinese (Simplified)' },
    { value: 'en', label: 'English', detail: '英语' }
  ]
  return (
    <View className='settings-list'>
      {options.map((option) => (
        <View className={`settings-list__row ${language === option.value ? 'is-selected' : ''}`} key={option.value} onClick={() => {
          setLanguage(option.value)
          Taro.showToast({ title: '语言设置已保存', icon: 'success' })
        }}>
          <View><Text>{option.label}</Text><Text>{option.detail}</Text></View>
          <Text className='settings-list__check'>{language === option.value ? '✓' : ''}</Text>
        </View>
      ))}
    </View>
  )
}

function PermissionSettings() {
  const isOnline = typeof navigator === 'undefined' || navigator.onLine
  const hasBluetooth = typeof navigator !== 'undefined' && 'bluetooth' in navigator
  const items = [
    { label: '蓝牙', detail: hasBluetooth ? '浏览器支持，连接时请求授权' : '当前浏览器不支持 Web Bluetooth', ready: hasBluetooth },
    { label: '相机/相册', detail: '选择图片时由系统请求授权', ready: typeof Taro.chooseImage === 'function' },
    { label: '本地存储', detail: '用于作品、豆仓和设置数据', ready: typeof Taro.setStorageSync === 'function' },
    { label: '网络', detail: isOnline ? '网络已连接' : '当前离线，仍可本地创作', ready: isOnline }
  ]
  return (
    <>
      <View className='settings-list'>
        {items.map((item) => (
          <View className='settings-list__row' key={item.label}>
            <View><Text>{item.label}</Text><Text>{item.detail}</Text></View>
            <Text className={item.ready ? 'settings-status is-ready' : 'settings-status'}>{item.ready ? '可用' : '待开启'}</Text>
          </View>
        ))}
      </View>
      <View className='v14-secondary-button' onClick={() => void Taro.redirectTo({ url: '/pages/home/index?openConnection=1' })}><Text>检查蓝牙并连接设备</Text></View>
      <View className='v14-secondary-button' onClick={() => void Taro.chooseImage({ count: 1, sourceType: ['album', 'camera'] }).then(() => Taro.showToast({ title: '图片权限可用', icon: 'success' })).catch(() => undefined)}><Text>检查相机/相册权限</Text></View>
    </>
  )
}

function DeviceSettings() {
  const targetDeviceUuid = useDeviceStore((state) => state.targetDeviceUuid)
  const connectionMode = useDeviceStore((state) => state.connectionMode)
  const bleConnectionStatus = useDeviceStore((state) => state.bleConnectionStatus)
  const bleCharacteristicStatus = useDeviceStore((state) => state.bleCharacteristicStatus)
  const wifiDevice = useDeviceStore((state) => state.registeredWifiDevice)
  return (
    <>
      <View className='v14-panel device-info-card'>
        <View><Text>设备类型</Text><Text>{targetDeviceUuid ? '创物集拼豆显示板' : '未连接'}</Text></View>
        <View><Text>连接方式</Text><Text>{connectionMode === 'ble' ? 'BLE 蓝牙' : 'Wi-Fi'}</Text></View>
        <View><Text>设备编号</Text><Text>{targetDeviceUuid || '—'}</Text></View>
        <View><Text>连接状态</Text><Text>{bleConnectionStatus === 'connected' ? '已连接' : '未连接'}</Text></View>
        <View><Text>数据通道</Text><Text>{bleCharacteristicStatus === 'ready' ? '已就绪' : '未就绪'}</Text></View>
        <View><Text>Wi-Fi 地址</Text><Text>{wifiDevice?.ip || '—'}</Text></View>
      </View>
      <View className='v14-primary-button' onClick={() => void Taro.redirectTo({ url: '/pages/home/index?openConnection=1' })}><Text>连接设备</Text></View>
      <View className='v14-secondary-button' onClick={() => void Taro.navigateTo({ url: '/pages/account/index' })}><Text>打开设备与云端中心</Text></View>
    </>
  )
}

function ShareTokenSettings() {
  const addEntry = useHistoryStore((state) => state.addEntry)
  const [token, setToken] = useState('')
  const [entry, setEntry] = useState<PatternHistoryEntry | null>(null)
  const [notice, setNotice] = useState('')

  function parse() {
    try {
      const parsed = parsePatternShareToken(token)
      setEntry(parsed)
      setNotice('分享口令识别成功')
    } catch (error) {
      setEntry(null)
      setNotice(error instanceof Error ? error.message : '分享口令识别失败')
    }
  }

  async function paste() {
    const result = await Taro.getClipboardData().catch(() => null)
    if (result?.data) setToken(result.data)
  }

  async function importEntry() {
    if (!entry) return
    addEntry(entry)
    usePatternStore.setState(buildPatternStateFromHistory(entry))
    Taro.showToast({ title: '图纸已导入', icon: 'success' })
    await Taro.redirectTo({ url: '/pages/home/index' })
  }

  return (
    <View className='v14-panel share-token-card'>
      <Text className='share-token-card__lead'>粘贴以 CWJ1 开头的创物集分享口令，识别后可直接进入拼豆编辑。</Text>
      <Input aria-label='分享口令' placeholder='CWJ1…' value={token} onInput={(event) => setToken(event.detail.value)} />
      <View className='share-token-card__actions'><View onClick={() => void paste()}><Text>粘贴</Text></View><View onClick={parse}><Text>立即识别</Text></View></View>
      {notice ? <Text className='share-token-card__notice' role='status'>{notice}</Text> : null}
      {entry ? (
        <View className='share-token-result'>
          <Text>{entry.title}</Text>
          <Text>{entry.gridSize.width}×{entry.gridSize.height} · {entry.totalBeads} 颗 · {entry.colorSummary.length} 色</Text>
          <View className='v14-primary-button' onClick={() => void importEntry()}><Text>导入并编辑</Text></View>
        </View>
      ) : null}
    </View>
  )
}

function DisclaimerSettings() {
  return (
    <View className='v14-panel disclaimer-card'>
      <Text className='disclaimer-card__title'>创物集 DIY 拼豆免责声明</Text>
      <Text>1. 用户应确保上传、导入、发布及分享的图片、文字和图纸合法合规，不侵犯第三方知识产权、肖像权、隐私权等合法权益。</Text>
      <Text>2. 可公开发布的内容会进行内容安全检测；检测为违规时，仅提示“所发布内容含违规信息”，并阻止本次发布。</Text>
      <Text>3. 本地创作、豆仓库存及设备配置默认保存在当前设备。卸载、清理浏览器数据或更换设备可能造成数据丢失，请及时导出备份。</Text>
      <Text>4. 蓝牙、Wi-Fi 与实体显示板功能受浏览器、微信版本、系统权限和硬件状态影响。发送图案前请确认设备型号和尺寸一致。</Text>
      <Text>5. 继续使用即表示您已阅读并同意本声明。</Text>
    </View>
  )
}

export default function SettingsPage() {
  const section = useMemo(currentSection, [])
  return (
    <V14PageShell title={SECTION_TITLES[section]} fallbackUrl='/pages/profile/index'>
      <ScrollView className='settings-page__scroll' scrollY>
        {section === 'language' ? <LanguageSettings /> : null}
        {section === 'permission' ? <PermissionSettings /> : null}
        {section === 'device' ? <DeviceSettings /> : null}
        {section === 'share-token' ? <ShareTokenSettings /> : null}
        {section === 'disclaimer' ? <DisclaimerSettings /> : null}
      </ScrollView>
    </V14PageShell>
  )
}
