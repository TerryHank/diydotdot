import { useEffect, useMemo, useState } from 'react'
import Taro from '@tarojs/taro'
import { Image, Input, ScrollView, Text, View } from '@tarojs/components'
import backIcon from '@/assets/v14/materials/back.png'
import emptyIcon from '@/assets/v14/materials/empty.png'
import latestActiveIcon from '@/assets/v14/materials/latest-active.png'
import latestIcon from '@/assets/v14/materials/latest.png'
import recommendActiveIcon from '@/assets/v14/materials/recommend-active.png'
import recommendIcon from '@/assets/v14/materials/recommend.png'
import searchIcon from '@/assets/v14/materials/search-action.png'
import {
  V14SizeRange,
  type V14SizeRangeOption
} from '@/components/v14-size-range'
import {
  buildMaterialPatternImport,
  decodeMaterialPaletteIndices,
  getMaterialSourceLabel
} from '@/features/material-library/model'
import { BOARD_SIZE_OPTIONS, getPresetColors } from '@/features/pixel-editor/model'
import {
  getMaterialGalleryWork,
  listMaterialGallery
} from '@/services/material-library-service'
import { applyMaterialPatternImport } from '@/services/material-pattern-import'
import { useHistoryStore } from '@/store/history-store'
import { usePatternStore } from '@/store/pattern-store'
import type { MaterialGalleryWork } from '@/types/material-library'
import './index.scss'

const SIZE_RANGE_OPTIONS: V14SizeRangeOption[] = [
  { label: '0×0', value: 0 },
  { label: '32×32', value: 32 },
  { label: '52×52', value: 52 },
  { label: '78×78', value: 78 },
  { label: '104×104', value: 104 },
  { label: '不限', value: Number.POSITIVE_INFINITY }
]

function previewCells(work: MaterialGalleryWork) {
  try {
    const matrix = decodeMaterialPaletteIndices(work)
    const maxDimension = Math.max(work.width, work.height)
    const step = Math.max(1, Math.ceil(maxDimension / 18))
    return matrix
      .filter((_, y) => y % step === 0)
      .flatMap((row, y) =>
        row.filter((_, x) => x % step === 0).map((paletteIndex, x) => ({
          key: `${x}:${y}`,
          color: paletteIndex === null ? 'transparent' : work.palette[paletteIndex]
        }))
      )
  } catch {
    return []
  }
}

export default function MaterialsPage() {
  const [works, setWorks] = useState<MaterialGalleryWork[]>([])
  const [queryInput, setQueryInput] = useState('')
  const [query, setQuery] = useState('')
  const [feed, setFeed] = useState<'recommended' | 'latest'>('recommended')
  const [minSizeIndex, setMinSizeIndex] = useState(0)
  const [maxSizeIndex, setMaxSizeIndex] = useState(SIZE_RANGE_OPTIONS.length - 1)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [workingId, setWorkingId] = useState<number | null>(null)

  const selectedBoard = useMemo(() => {
    const maxValue = SIZE_RANGE_OPTIONS[maxSizeIndex].value
    if (!Number.isFinite(maxValue)) return BOARD_SIZE_OPTIONS[0]
    return (
      BOARD_SIZE_OPTIONS.find(
        (option) => Math.max(option.width, option.height) === maxValue
      ) ?? BOARD_SIZE_OPTIONS[0]
    )
  }, [maxSizeIndex])

  useEffect(() => {
    let active = true
    setIsLoading(true)
    setErrorMessage('')
    void listMaterialGallery({
      page: 1,
      perPage: 60,
      query,
      source: '',
      category: '',
      boardSize: selectedBoard
    }).then(
      (response) => {
        if (!active) return
        setWorks(response.works)
        setIsLoading(false)
      },
      (error) => {
        if (!active) return
        setWorks([])
        setErrorMessage(error instanceof Error ? error.message : '素材库加载失败')
        setIsLoading(false)
      }
    )
    return () => {
      active = false
    }
  }, [query, selectedBoard])

  const visibleWorks = useMemo(() => {
    const minSize = SIZE_RANGE_OPTIONS[minSizeIndex].value
    const maxSize = SIZE_RANGE_OPTIONS[maxSizeIndex].value
    const filtered = works.filter((work) => {
      const dimension = Math.max(work.width, work.height)
      return dimension >= minSize && dimension <= maxSize
    })
    return feed === 'latest' ? [...filtered].sort((left, right) => right.id - left.id) : filtered
  }, [feed, maxSizeIndex, minSizeIndex, works])

  async function prepareMaterial(workId: number) {
    const response = await getMaterialGalleryWork(workId)
    let state = usePatternStore.getState()
    if (!state.fullPaletteList.length) {
      await state.loadPalette()
      state = usePatternStore.getState()
    }
    const targetColors = getPresetColors(
      state.fullPaletteList,
      state.presets,
      state.palettePreset
    )
    return {
      work: response.work,
      payload: buildMaterialPatternImport(response.work, {
        boardSize: selectedBoard,
        colors: targetColors,
        palettePreset: state.palettePreset
      })
    }
  }

  async function applyMaterial(workId: number) {
    if (workingId !== null) return
    setWorkingId(workId)
    Taro.showLoading({ title: '正在适配钉板...' })
    try {
      const { payload } = await prepareMaterial(workId)
      applyMaterialPatternImport(payload)
      await Taro.redirectTo({ url: '/pages/home/index?materialImport=1' })
    } catch (error) {
      Taro.showToast({
        title: error instanceof Error ? error.message : '素材套用失败',
        icon: 'none'
      })
    } finally {
      Taro.hideLoading()
      setWorkingId(null)
    }
  }

  async function saveMaterial(workId: number) {
    if (workingId !== null) return
    setWorkingId(workId)
    try {
      const { payload, work } = await prepareMaterial(workId)
      const saved = useHistoryStore.getState().addEntry({
        id: `material-${work.source}-${work.id}-${payload.boardSize.width}x${payload.boardSize.height}`,
        title: payload.title,
        createdAt: new Date().toISOString(),
        sourceLabel: `素材收藏 · ${getMaterialSourceLabel(work.source)}`,
        gridSize: { ...payload.boardSize },
        totalBeads: payload.totalBeads,
        palettePreset: payload.palettePreset,
        pixelMatrix: payload.pixelMatrix.map((row) => [...row]),
        colorSummary: payload.colorSummary.map((item) => ({ ...item }))
      })
      Taro.showToast({
        title: saved ? '已收藏到本地图册' : '收藏失败，请检查存储空间',
        icon: saved ? 'success' : 'none'
      })
    } finally {
      setWorkingId(null)
    }
  }

  return (
    <View className='materials-weapp-page'>
      <ScrollView className='materials-weapp-page__scroll' scrollY>
        <View className='materials-weapp-page__content'>
          <View className='materials-weapp-page__header'>
            <Image mode='aspectFit' src={backIcon} onClick={() => void Taro.navigateBack()} />
            <Text>云素材</Text>
            <Image
              mode='aspectFit'
              src={searchIcon}
              onClick={() => setQuery(queryInput.trim())}
            />
          </View>

          <View className='materials-weapp-page__search'>
            <Input
              placeholder='搜索图纸'
              value={queryInput}
              onInput={(event) => setQueryInput(event.detail.value)}
              onConfirm={() => setQuery(queryInput.trim())}
            />
          </View>

          <View className='materials-weapp-page__tabs'>
            <View className={feed === 'recommended' ? 'is-active' : ''} onClick={() => setFeed('recommended')}>
              <Image mode='aspectFit' src={feed === 'recommended' ? recommendActiveIcon : recommendIcon} />
              <Text>推荐</Text>
            </View>
            <View className={feed === 'latest' ? 'is-active' : ''} onClick={() => setFeed('latest')}>
              <Image mode='aspectFit' src={feed === 'latest' ? latestActiveIcon : latestIcon} />
              <Text>最近</Text>
            </View>
          </View>

          <V14SizeRange
            options={SIZE_RANGE_OPTIONS}
            minIndex={minSizeIndex}
            maxIndex={maxSizeIndex}
            onChange={(nextMin, nextMax) => {
              setMinSizeIndex(nextMin)
              setMaxSizeIndex(nextMax)
            }}
          />

          {isLoading ? (
            <Text className='materials-weapp-page__state'>正在加载云素材…</Text>
          ) : errorMessage ? (
            <Text className='materials-weapp-page__state'>{errorMessage}</Text>
          ) : visibleWorks.length === 0 ? (
            <View className='materials-weapp-page__empty'>
              <Image mode='aspectFit' src={emptyIcon} />
              <Text>没有符合条件的素材</Text>
            </View>
          ) : (
            <View className='materials-weapp-page__grid'>
              {visibleWorks.map((work) => (
                <View className='materials-weapp-card' key={`${work.source}:${work.id}`}>
                  <View className='materials-weapp-card__preview'>
                    <View className='materials-weapp-card__pixel-grid'>
                      {previewCells(work).map((cell) => (
                        <View key={cell.key} style={{ backgroundColor: cell.color }} />
                      ))}
                    </View>
                  </View>
                  <View className='materials-weapp-card__title-row'>
                    <Text>{work.title}</Text>
                    <Text>{work.width}×{work.height}</Text>
                  </View>
                  <Text className='materials-weapp-card__meta'>{getMaterialSourceLabel(work.source)}</Text>
                  <View className='materials-weapp-card__actions'>
                    <Text onClick={() => void saveMaterial(work.id)}>收藏</Text>
                    <Text onClick={() => void applyMaterial(work.id)}>
                      {workingId === work.id ? '处理中' : '编辑'}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  )
}
