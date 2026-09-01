import { useEffect, useMemo, useState } from 'react'
import Taro from '@tarojs/taro'
import { Image, Input, Picker, ScrollView, Text, View } from '@tarojs/components'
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
  MATERIAL_CATEGORY_OPTIONS,
  MATERIAL_SOURCE_OPTIONS,
  buildMaterialPatternImport,
  decodeMaterialPaletteIndices,
  getMaterialSourceLabel
} from '@/features/material-library/model'
import {
  BOARD_SIZE_OPTIONS,
  getBoardSize,
  getPresetColors
} from '@/features/pixel-editor/model'
import {
  normalizeMaterialSearchQuery,
  recordMaterialSearch
} from '@/features/material-library/search-history'
import {
  getMaterialGalleryWork,
  listMaterialGallery
} from '@/services/material-library-service'
import {
  applyMaterialPatternImport,
  savePendingMaterialImport
} from '@/services/material-pattern-import'
import { useHistoryStore } from '@/store/history-store'
import { usePatternStore } from '@/store/pattern-store'
import type { MaterialGalleryWork } from '@/types/material-library'
import { readPersistedState, writePersistedState } from '@/utils/persistence'
import { resolveWeappUploadablePath } from '@/utils/weapp-upload'
import './index.scss'

const SIZE_RANGE_OPTIONS: V14SizeRangeOption[] = [
  { label: '0×0', value: 0 },
  { label: '32×32', value: 32 },
  { label: '52×52', value: 52 },
  { label: '78×78', value: 78 },
  { label: '104×104', value: 104 },
  { label: '不限', value: Number.POSITIVE_INFINITY }
]

const PAGE_SIZE = 20
const SEARCH_HISTORY_STORAGE_KEY = 'pixeldoodle:material-search-history-v1'

function initialBoardId() {
  const current = usePatternStore.getState().boardSize
  return BOARD_SIZE_OPTIONS.find(
    (item) => item.width === current.width && item.height === current.height
  )?.id ?? BOARD_SIZE_OPTIONS[0].id
}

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
  const [total, setTotal] = useState(0)
  const [delivery, setDelivery] = useState<'remote' | 'offline'>('offline')
  const [archiveTotal, setArchiveTotal] = useState(0)
  const [bundledTotal, setBundledTotal] = useState(0)
  const [fallbackReason, setFallbackReason] = useState('')
  const [hasMore, setHasMore] = useState(false)
  const [page, setPage] = useState(1)
  const [queryInput, setQueryInput] = useState('')
  const [query, setQuery] = useState('')
  const [source, setSource] = useState('')
  const [category, setCategory] = useState('')
  const [boardId, setBoardId] = useState(initialBoardId)
  const [feed, setFeed] = useState<'recommended' | 'latest'>('recommended')
  const [minSizeIndex, setMinSizeIndex] = useState(0)
  const [maxSizeIndex, setMaxSizeIndex] = useState(SIZE_RANGE_OPTIONS.length - 1)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [workingId, setWorkingId] = useState<number | null>(null)
  const [reloadToken, setReloadToken] = useState(0)
  const [searchHistory, setSearchHistory] = useState<string[]>(() =>
    readPersistedState<string[]>(SEARCH_HISTORY_STORAGE_KEY, [])
  )

  const selectedBoard = getBoardSize(boardId)

  useEffect(() => {
    let active = true
    setIsLoading(true)
    setErrorMessage('')
    void listMaterialGallery({
      page,
      perPage: PAGE_SIZE,
      query,
      source,
      category,
      boardSize: selectedBoard
    }).then(
      (response) => {
        if (!active) return
        setWorks(response.works)
        setTotal(response.total)
        setHasMore(response.hasMore)
        setDelivery(response.delivery ?? 'remote')
        setArchiveTotal(response.archiveTotal ?? 0)
        setBundledTotal(response.bundledTotal ?? 0)
        setFallbackReason(response.fallbackReason ?? '')
        setIsLoading(false)
      },
      (error) => {
        if (!active) return
        setWorks([])
        setTotal(0)
        setHasMore(false)
        setErrorMessage(error instanceof Error ? error.message : '素材库加载失败')
        setIsLoading(false)
      }
    )
    return () => {
      active = false
    }
  }, [boardId, category, page, query, reloadToken, source])

  function commitSearch(value = queryInput) {
    const normalized = normalizeMaterialSearchQuery(value)
    const nextHistory = recordMaterialSearch(searchHistory, normalized)
    setQueryInput(normalized)
    setSearchHistory(nextHistory)
    writePersistedState(SEARCH_HISTORY_STORAGE_KEY, nextHistory)
    setPage(1)
    setQuery(normalized)
  }

  function selectSearchHistory(value: string) {
    commitSearch(value)
  }

  function clearSearchHistory() {
    setSearchHistory([])
    writePersistedState(SEARCH_HISTORY_STORAGE_KEY, [])
  }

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
    if (response.work.imageUrl) {
      const sourcePath = await resolveWeappUploadablePath(
        response.work.imageUrl,
        `material_${response.work.id}.${response.work.original?.format || 'png'}`
      )
      state.setBoardSize(selectedBoard)
      state.setLedSize(Math.max(selectedBoard.width, selectedBoard.height))
      const generated = await usePatternStore.getState().generateFromFile(sourcePath, {
        fileName: response.work.title,
        gridWidth: selectedBoard.width,
        gridHeight: selectedBoard.height,
        palettePreset: state.palettePreset
      })
      return {
        work: response.work,
        payload: {
          version: 1 as const,
          kind: 'material-library' as const,
          importId: `material-${response.work.source}-${response.work.id}-${Date.now()}`,
          createdAt: new Date().toISOString(),
          title: response.work.title,
          material: {
            id: response.work.id,
            source: response.work.source,
            category: response.work.category,
            tags: [...response.work.tags],
            originalSize: {
              width: response.work.width,
              height: response.work.height
            }
          },
          boardSize: { ...generated.grid_size },
          palettePreset: generated.palette_preset,
          pixelMatrix: generated.pixel_matrix,
          colorSummary: generated.color_summary,
          totalBeads: generated.total_beads,
          colorMapping: []
        }
      }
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
      const { payload, work } = await prepareMaterial(workId)
      const patternState = usePatternStore.getState()
      if (patternState.totalBeads > 0) {
        const backupSaved = useHistoryStore.getState().addEntry({
          id: `before-material-${Date.now()}`,
          title: `套用「${work.title}」前的作品`,
          createdAt: new Date().toISOString(),
          sourceLabel: '素材套用前自动备份',
          gridSize: { ...patternState.gridSize },
          totalBeads: patternState.totalBeads,
          palettePreset: patternState.palettePreset,
          pixelMatrix: patternState.pixelMatrix.map((row) => [...row]),
          colorSummary: patternState.colorSummary.map((item) => ({ ...item }))
        })
        if (!backupSaved) throw new Error('当前作品无法自动备份，请先释放应用存储空间后重试')
      }
      if (Taro.getCurrentPages().length > 1) {
        applyMaterialPatternImport(payload)
        await Taro.navigateBack()
      } else {
        savePendingMaterialImport(payload)
        applyMaterialPatternImport(payload)
        await Taro.redirectTo({ url: '/pages/home/index?materialImport=1' })
      }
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
              onClick={() => commitSearch()}
            />
          </View>

          <View className='materials-weapp-page__search'>
            <Input
              placeholder='搜索图纸'
              value={queryInput}
              onInput={(event) => setQueryInput(event.detail.value)}
              onConfirm={() => commitSearch()}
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
              const maxValue = SIZE_RANGE_OPTIONS[nextMax].value
              if (Number.isFinite(maxValue)) {
                const option = BOARD_SIZE_OPTIONS.find(
                  (item) => Math.max(item.width, item.height) === maxValue
                )
                if (option) setBoardId(option.id)
              }
            }}
          />

          <View className='materials-weapp-filters'>
            <View className='materials-weapp-field'>
              <Text>来源</Text>
              <Picker
                mode='selector'
                range={['全部来源', ...MATERIAL_SOURCE_OPTIONS.map((item) => item.label)]}
                value={Math.max(0, MATERIAL_SOURCE_OPTIONS.findIndex((item) => item.value === source) + 1)}
                onChange={(event) => {
                  setSource(MATERIAL_SOURCE_OPTIONS[Number(event.detail.value) - 1]?.value || '')
                  setPage(1)
                }}
              >
                <View className='materials-weapp-picker'><Text>{MATERIAL_SOURCE_OPTIONS.find((item) => item.value === source)?.label || '全部来源'}</Text><Text>⌄</Text></View>
              </Picker>
            </View>
            <View className='materials-weapp-field'>
              <Text>分类</Text>
              <Picker
                mode='selector'
                range={['全部分类', ...MATERIAL_CATEGORY_OPTIONS]}
                value={Math.max(0, MATERIAL_CATEGORY_OPTIONS.indexOf(category) + 1)}
                onChange={(event) => {
                  setCategory(MATERIAL_CATEGORY_OPTIONS[Number(event.detail.value) - 1] || '')
                  setPage(1)
                }}
              >
                <View className='materials-weapp-picker'><Text>{category || '全部分类'}</Text><Text>⌄</Text></View>
              </Picker>
            </View>
            <View className='materials-weapp-field materials-weapp-field--wide'>
              <Text>目标钉板</Text>
              <Picker
                mode='selector'
                range={BOARD_SIZE_OPTIONS.map((item) => item.label)}
                value={Math.max(0, BOARD_SIZE_OPTIONS.findIndex((item) => item.id === boardId))}
                onChange={(event) => {
                  setBoardId(BOARD_SIZE_OPTIONS[Number(event.detail.value)]?.id || BOARD_SIZE_OPTIONS[0].id)
                  setPage(1)
                }}
              >
                <View className='materials-weapp-picker'><Text>{selectedBoard.label}</Text><Text>⌄</Text></View>
              </Picker>
            </View>
            <View className='materials-weapp-filter-submit' onClick={() => commitSearch()}><Text>搜索素材</Text></View>
          </View>

          <View className='materials-weapp-history'>
            <View className='materials-weapp-history__heading'><Text>搜索历史</Text>{searchHistory.length ? <Text onClick={clearSearchHistory}>清空</Text> : null}</View>
            <ScrollView className='materials-weapp-history__chips' scrollX>
              {searchHistory.length ? searchHistory.slice(0, 8).map((item) => <Text key={item} onClick={() => selectSearchHistory(item)}>{item}</Text>) : <Text>还没有搜索记录</Text>}
            </ScrollView>
          </View>

          <View className='materials-weapp-summary'>
            <Text>{isLoading ? '正在读取素材库…' : `找到 ${total} 张可适配图纸`}</Text>
            <Text>{delivery === 'offline' ? `${fallbackReason ? '在线库不可用 · ' : ''}内置 ${bundledTotal} 张 · 母库 ${archiveTotal} 张` : '在线素材库'} · {selectedBoard.label} · 第 {page} 页</Text>
          </View>

          {isLoading ? (
            <Text className='materials-weapp-page__state'>正在加载云素材…</Text>
          ) : errorMessage ? (
            <View className='materials-weapp-page__state'>
              <Text>{errorMessage}</Text>
              <Text className='materials-weapp-page__retry' onClick={() => setReloadToken((value) => value + 1)}>重试</Text>
            </View>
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
                    {work.imageUrl ? (
                      <Image mode='aspectFit' src={work.imageUrl} />
                    ) : (
                      <View className='materials-weapp-card__pixel-grid'>
                        {previewCells(work).map((cell) => (
                          <View key={cell.key} style={{ backgroundColor: cell.color }} />
                        ))}
                      </View>
                    )}
                  </View>
                  <View className='materials-weapp-card__title-row'>
                    <Text>{work.title}</Text>
                    <Text>{work.width}×{work.height}</Text>
                  </View>
                  <Text className='materials-weapp-card__meta'>{work.imageUrl ? `${work.original?.categoryName || work.category} · ${work.original?.uploadTime.slice(0, 10) || ''}` : `${work.palette.length} 色 · ${work.category || '其他'}`}</Text>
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

          <View className='materials-weapp-pagination'>
            <View className={page <= 1 || isLoading ? 'is-disabled' : ''} onClick={() => {
              if (page > 1 && !isLoading) setPage((value) => Math.max(1, value - 1))
            }}><Text>上一页</Text></View>
            <Text>第 {page} 页</Text>
            <View className={!hasMore || isLoading ? 'is-disabled' : ''} onClick={() => {
              if (hasMore && !isLoading) setPage((value) => value + 1)
            }}><Text>下一页</Text></View>
          </View>
        </View>
      </ScrollView>
    </View>
  )
}
