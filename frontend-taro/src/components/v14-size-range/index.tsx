import { Image, Text, View } from '@tarojs/components'
import rangeMaxIcon from '@/assets/v14/local-gallery/range-max.png'
import rangeMinIcon from '@/assets/v14/local-gallery/range-min.png'
import './index.scss'

export interface V14SizeRangeOption {
  label: string
  value: number
}

interface V14SizeRangeProps {
  options: V14SizeRangeOption[]
  minIndex: number
  maxIndex: number
  onChange: (minIndex: number, maxIndex: number) => void
}

export function V14SizeRange({
  options,
  minIndex,
  maxIndex,
  onChange
}: V14SizeRangeProps) {
  const denominator = Math.max(1, options.length - 1)
  const minPercent = (minIndex / denominator) * 100
  const maxPercent = (maxIndex / denominator) * 100

  function selectIndex(index: number) {
    if (Math.abs(index - minIndex) <= Math.abs(index - maxIndex)) {
      onChange(Math.min(index, maxIndex), maxIndex)
      return
    }
    onChange(minIndex, Math.max(index, minIndex))
  }

  return (
    <View className='v14-size-range' aria-label='按图纸尺寸筛选'>
      <View className='v14-size-range__track'>
        <View
          className='v14-size-range__selection'
          style={{ left: `${minPercent}%`, width: `${maxPercent - minPercent}%` }}
        />
        {options.map((option, index) => (
          <View
            key={`${option.label}-${option.value}`}
            className='v14-size-range__mark'
            style={{ left: `${(index / denominator) * 100}%` }}
            onClick={() => selectIndex(index)}
          >
            <Text>{option.label}</Text>
          </View>
        ))}
        <Image
          className='v14-size-range__thumb v14-size-range__thumb--max'
          mode='aspectFit'
          src={rangeMaxIcon}
          style={{ left: `${maxPercent}%` }}
        />
        <Image
          className='v14-size-range__thumb v14-size-range__thumb--min'
          mode='aspectFit'
          src={rangeMinIcon}
          style={{ left: `${minPercent}%` }}
        />
      </View>
    </View>
  )
}
