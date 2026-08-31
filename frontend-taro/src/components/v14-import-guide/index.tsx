import { Image, Text, View } from '@tarojs/components'
import photoBackIcon from '@/assets/v14/import-photo/back.png'
import photoPrimaryIcon from '@/assets/v14/import-photo/primary-active.png'
import photoSetColorIcon from '@/assets/v14/import-photo/set-color.png'
import photoWhiteLightIcon from '@/assets/v14/import-photo/white-light.png'
import pixelBackIcon from '@/assets/v14/import-pixel/back.png'
import cropAfterImage from '@/assets/v14/import-pixel/crop-after.png'
import cropBeforeImage from '@/assets/v14/import-pixel/crop-before.png'
import './index.scss'

interface V14ImportGuideProps {
  mode: 'pixel-art' | 'photo'
  onCancel: () => void
  onChoose: () => void
}

export function V14ImportGuide({ mode, onCancel, onChoose }: V14ImportGuideProps) {
  const isPhoto = mode === 'photo'

  return (
    <View className='v14-import-guide'>
      <View className='v14-import-guide__header'>
        <Image mode='aspectFit' src={isPhoto ? photoBackIcon : pixelBackIcon} onClick={onCancel} />
        <Text>{isPhoto ? '导入图片' : '导入图纸'}</Text>
        <View />
      </View>

      <View className='v14-import-guide__preview' onClick={onChoose}>
        <Text>＋</Text>
        <Text>{isPhoto ? '选择照片' : '选择拼豆图纸'}</Text>
      </View>

      {isPhoto ? (
        <View className='v14-import-guide__photo-panel'>
          <Text className='v14-import-guide__panel-title'>照片转拼豆模式</Text>
          <Text className='v14-import-guide__panel-copy'>选择照片后可裁剪、调整亮度和配色，再进入拼豆编辑。</Text>
          <View className='v14-import-guide__photo-modes'>
            <View><Image mode='aspectFit' src={photoPrimaryIcon} /><Text>原色</Text></View>
            <View><Image mode='aspectFit' src={photoSetColorIcon} /><Text>设定颜色</Text></View>
            <View><Image mode='aspectFit' src={photoWhiteLightIcon} /><Text>全亮</Text></View>
          </View>
        </View>
      ) : (
        <View className='v14-import-guide__pixel-panel'>
          <View>
            <Text className='v14-import-guide__panel-title'>步骤1/3：选择图纸</Text>
            <Text className='v14-import-guide__panel-copy'>拖动蓝框调整范围（自动吸附网格）</Text>
            <Text className='v14-import-guide__panel-copy'>尽可能裁掉素材以外的部分，识别效果更佳</Text>
            <Text className='v14-import-guide__warning'>不要包含图纸坐标轴数字区域</Text>
          </View>
          <View className='v14-import-guide__examples'>
            <Image mode='aspectFit' src={cropAfterImage} />
            <Text>→</Text>
            <Image mode='aspectFit' src={cropBeforeImage} />
          </View>
        </View>
      )}

      <View className='v14-import-guide__actions'>
        <View onClick={onCancel}><Text>上一步</Text></View>
        <View onClick={onChoose}><Text>{isPhoto ? '选择照片' : '开始识别'}</Text></View>
      </View>
    </View>
  )
}
