import { Image, Text, View } from '@tarojs/components'
import linkIcon from '@/assets/v13/common/link.png'
import powerIcon from '@/assets/v13/common/power.png'
import homeBackground from '@/assets/v13/home/background.png'
import cardLibrary from '@/assets/v13/home/card-library.png'
import cardPhotoImport from '@/assets/v13/home/card-photo-import.png'
import homeHero from '@/assets/v13/home/hero.png'
import homeLogo from '@/assets/v13/home/logo.png'
import buttonLibrary from '@/assets/v13/home/button-library.png'
import buttonPhotoImport from '@/assets/v13/home/button-photo-import.png'
import './index.scss'

interface V13HomeLandingProps {
  hasLocalDraft: boolean
  onCreate: () => void
  onPixelImport: () => void
  onPhotoImport: () => void
  onOpenLibrary: () => void
  onOpenConnection: () => void
  onRestoreDraft: () => void
}

const HOME_ACTIONS = [
  {
    key: 'photo-import',
    title: '上传图片',
    subtitle: '选择照片并生成拼豆图',
    card: cardPhotoImport,
    button: buttonPhotoImport
  },
  {
    key: 'library',
    title: '素材库',
    subtitle: '优秀作品，随时搜索',
    card: cardLibrary,
    button: buttonLibrary
  }
] as const

export function V13HomeLanding({
  hasLocalDraft,
  onPhotoImport,
  onOpenLibrary,
  onOpenConnection,
  onRestoreDraft
}: V13HomeLandingProps) {
  const handlers = {
    'photo-import': onPhotoImport,
    library: onOpenLibrary
  }

  return (
    <View className='v13-home'>
      <Image className='v13-home__background' mode='widthFix' src={homeBackground} />
      <View className='v13-home__header'>
        <View className='v13-round-action' hoverClass='v13-tap-hover' onClick={onPhotoImport}>
          <Image mode='aspectFit' src={powerIcon} />
        </View>
        <Image className='v13-home__logo' mode='aspectFit' src={homeLogo} />
        <View
          className='v13-round-action'
          hoverClass='v13-tap-hover'
          onClick={onOpenConnection}
        >
          <Image mode='aspectFit' src={linkIcon} />
        </View>
      </View>

      <Image className='v13-home__hero' mode='widthFix' src={homeHero} />

      <View className='v13-home__action-panel'>
        <View className='v13-home__action-grid'>
          {HOME_ACTIONS.map((action) => (
            <View
              key={action.key}
              className={`v13-entry-card v13-entry-card--${action.key}`}
              hoverClass='v13-entry-card--hover'
              hoverStayTime={40}
              onClick={handlers[action.key]}
            >
              <Image className='v13-entry-card__background' mode='scaleToFill' src={action.card} />
              <View className='v13-entry-card__copy'>
                <Text className='v13-entry-card__title'>{action.title}</Text>
                <Text className='v13-entry-card__subtitle'>{action.subtitle}</Text>
              </View>
              <Image className='v13-entry-card__button' mode='widthFix' src={action.button} />
            </View>
          ))}
        </View>
        {hasLocalDraft ? (
          <View className='v13-home__restore' hoverClass='v13-tap-hover' onClick={onRestoreDraft}>
            <Text>恢复上次本地草稿</Text>
          </View>
        ) : null}
      </View>
    </View>
  )
}
