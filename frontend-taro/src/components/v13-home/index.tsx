import Taro from '@tarojs/taro'
import { Image, Text, View } from '@tarojs/components'
import exportIcon from '@/assets/icons/toolbar-export.svg'
import homeIcon from '@/assets/icons/toolbar-home.svg'
import backIcon from '@/assets/v13/common/back.png'
import linkIcon from '@/assets/v13/common/link.png'
import powerIcon from '@/assets/v13/common/power.png'
import homeBackground from '@/assets/v13/home/background.png'
import cardFreeCreate from '@/assets/v13/home/card-free-create.png'
import cardLibrary from '@/assets/v13/home/card-library.png'
import cardPhotoImport from '@/assets/v13/home/card-photo-import.png'
import cardPixelImport from '@/assets/v13/home/card-pixel-import.png'
import homeHero from '@/assets/v13/home/hero.png'
import homeLogo from '@/assets/v13/home/logo.png'
import buttonFreeCreate from '@/assets/v13/home/button-free-create.png'
import buttonLibrary from '@/assets/v13/home/button-library.png'
import buttonPhotoImport from '@/assets/v13/home/button-photo-import.png'
import buttonPixelImport from '@/assets/v13/home/button-pixel-import.png'
import './index.scss'

interface V13EditorQuickToolsProps {
  boardLabel: string
  connected: boolean
  connectionLabel: string
  removeBackground: boolean
  canRegenerate: boolean
  onHome: () => void
  onToggleBackground: () => void
  onPickImage: () => void
  onRegenerate: () => void
  onChangeBoard: (id: string) => void
  onOpenConnection: () => void
  onOpenExport: () => void
  boardOptions: SetupOption[]
}

export function V13EditorQuickTools({
  boardLabel,
  connected,
  connectionLabel,
  removeBackground,
  canRegenerate,
  onHome,
  onToggleBackground,
  onPickImage,
  onRegenerate,
  onChangeBoard,
  onOpenConnection,
  onOpenExport,
  boardOptions
}: V13EditorQuickToolsProps) {
  async function handleBoardPicker() {
    try {
      const result = await Taro.showActionSheet({
        itemList: boardOptions.map((option) => option.label),
        alertText: '选择钉板尺寸'
      })
      const option = boardOptions[result.tapIndex]
      if (option) onChangeBoard(option.id)
    } catch {}
  }

  return (
    <View className='v13-editor-quick'>
      <View className='v13-editor-quick__button' onClick={onHome}>
        <Image mode='aspectFit' src={homeIcon} />
        <Text>主页</Text>
      </View>
      <View
        className={`v13-editor-quick__button ${removeBackground ? 'is-active' : ''}`}
        onClick={onToggleBackground}
      >
        <Text className='v13-editor-quick__glyph'>背</Text>
        <Text>去背</Text>
      </View>
      <View className='v13-editor-quick__button' onClick={onPickImage}>
        <Text className='v13-editor-quick__glyph'>+</Text>
        <Text>换图</Text>
      </View>
      <View className='v13-editor-quick__local-mode'>
        <Text>本地像素化</Text>
      </View>
      <View
        className={`v13-editor-quick__button ${canRegenerate ? '' : 'is-disabled'}`}
        onClick={onRegenerate}
      >
        <Text className='v13-editor-quick__glyph'>重</Text>
        <Text>重生成</Text>
      </View>
      <View className='v13-editor-quick__board' onClick={() => void handleBoardPicker()}>
        <Text>{boardLabel}</Text>
        <Text>⌄</Text>
      </View>
      <View
        className={`v13-editor-quick__button v13-editor-quick__connection ${connected ? 'is-connected' : ''}`}
        onClick={onOpenConnection}
      >
        <Text>{connectionLabel}</Text>
      </View>
      <View className='v13-editor-quick__button' onClick={onOpenExport}>
        <Image mode='aspectFit' src={exportIcon} />
        <Text>导出</Text>
      </View>
    </View>
  )
}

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
    key: 'free-create',
    title: '自由创作',
    subtitle: '激发想象，随心创作',
    card: cardFreeCreate,
    button: buttonFreeCreate
  },
  {
    key: 'pixel-import',
    title: '导入像素画',
    subtitle: '保留硬边，不平滑原像素',
    card: cardPixelImport,
    button: buttonPixelImport
  },
  {
    key: 'photo-import',
    title: '照片转拼豆',
    subtitle: '等比取样，量化为拼豆色',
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
  onCreate,
  onPixelImport,
  onPhotoImport,
  onOpenLibrary,
  onOpenConnection,
  onRestoreDraft
}: V13HomeLandingProps) {
  const handlers = {
    'free-create': onCreate,
    'pixel-import': onPixelImport,
    'photo-import': onPhotoImport,
    library: onOpenLibrary
  }

  return (
    <View className='v13-home'>
      <Image className='v13-home__background' mode='widthFix' src={homeBackground} />
      <View className='v13-home__header'>
        <View className='v13-round-action' hoverClass='v13-tap-hover' onClick={onCreate}>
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

interface SetupOption {
  id: string
  label: string
}

interface V13CreationSetupProps {
  boardOptions: SetupOption[]
  paletteOptions: SetupOption[]
  selectedBoard: string
  selectedPalette: string
  onBack: () => void
  onBoardChange: (value: string) => void
  onPaletteChange: (value: string) => void
  onStart: () => void
}

export function V13CreationSetup({
  boardOptions,
  paletteOptions,
  selectedBoard,
  selectedPalette,
  onBack,
  onBoardChange,
  onPaletteChange,
  onStart
}: V13CreationSetupProps) {
  return (
    <View className='v13-setup'>
      <View className='v13-page-header'>
        <View className='v13-page-header__back' hoverClass='v13-tap-hover' onClick={onBack}>
          <Image mode='aspectFit' src={backIcon} />
        </View>
        <Text className='v13-page-header__title'>参数选择</Text>
        <View />
      </View>

      <View className='v13-setup__panel'>
        <View className='v13-choice-group'>
          <Text className='v13-choice-group__legend'>配色方案</Text>
          <View className='v13-choice-group__options'>
            {paletteOptions.map((option) => (
              <View
                key={option.id}
                className={`v13-choice-button ${selectedPalette === option.id ? 'is-active' : ''}`}
                hoverClass='v13-tap-hover'
                onClick={() => onPaletteChange(option.id)}
              >
                <Text>{option.label}</Text>
              </View>
            ))}
          </View>
        </View>

        <View className='v13-choice-group'>
          <Text className='v13-choice-group__legend'>钉板尺寸</Text>
          <View className='v13-choice-group__options'>
            {boardOptions.map((option) => (
              <View
                key={option.id}
                className={`v13-choice-button ${selectedBoard === option.id ? 'is-active' : ''}`}
                hoverClass='v13-tap-hover'
                onClick={() => onBoardChange(option.id)}
              >
                <Text>{option.label}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>

      <View className='v13-setup__start' hoverClass='v13-tap-hover' onClick={onStart}>
        <Text>开始创作</Text>
      </View>
    </View>
  )
}
