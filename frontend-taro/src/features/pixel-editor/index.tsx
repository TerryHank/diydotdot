import Taro from '@tarojs/taro'
import { Image, Picker, ScrollView, Text, View } from '@tarojs/components'
import { useEffect, useMemo, useRef, useState } from 'react'
import backIcon from '@/assets/v13/common/back.png'
import clearIcon from '@/assets/v13/editor/clear.png'
import eraserActiveIcon from '@/assets/v13/editor/eraser-active.png'
import eraserIcon from '@/assets/v13/editor/eraser.png'
import fillActiveIcon from '@/assets/v13/editor/fill-active.png'
import fillIcon from '@/assets/v13/editor/fill.png'
import numbersActiveIcon from '@/assets/v13/editor/numbers-active.png'
import numbersIcon from '@/assets/v13/editor/numbers.png'
import penActiveIcon from '@/assets/v13/editor/pen-active.png'
import penIcon from '@/assets/v13/editor/pen.png'
import redoActiveIcon from '@/assets/v13/editor/redo-active.png'
import redoIcon from '@/assets/v13/editor/redo.png'
import saveIcon from '@/assets/v13/editor/save.png'
import undoActiveIcon from '@/assets/v13/editor/undo-active.png'
import undoIcon from '@/assets/v13/editor/undo.png'
import { CanvasPanel } from '@/components/canvas-panel'
import type { PaletteColor, PalettePresetMap, PixelMatrix } from '@/types/api'
import {
  applyPaletteToPixelMatrix,
  clonePixelMatrix,
  createEmptyPixelMatrix,
  floodFillPixelMatrix,
  getPresetColors,
  matricesEqual,
  mirrorPixelMatrixHorizontally,
  rasterizeGridLine,
  rotatePixelMatrixClockwise,
  setPixelCell
} from './model'
import './index.scss'

type EditorTool = 'pen' | 'eyedropper' | 'eraser' | 'fill' | 'select' | 'pan'

const HISTORY_LIMIT = 40

export interface PixelEditorWeappProps {
  matrix: PixelMatrix
  colors: PaletteColor[]
  presets: PalettePresetMap
  palettePreset: string
  boardLabel: string
  colorLookup: Record<string, string>
  onBack: () => void
  onChange: (matrix: PixelMatrix) => void
  onPalettePresetChange: (preset: string) => void
  onSave: () => void
  onSendToDevice: () => void
  isSendingToDevice?: boolean
  deviceReady?: boolean
  onOpenWarehouse: () => void
}

interface ToolDefinition {
  value: EditorTool
  label: string
  icon?: string
  activeIcon?: string
  glyph?: string
}

const DRAWING_TOOLS: ToolDefinition[] = [
  { value: 'pen', label: '画笔', icon: penIcon, activeIcon: penActiveIcon },
  { value: 'eyedropper', label: '吸管', glyph: '◎' },
  { value: 'eraser', label: '橡皮擦', icon: eraserIcon, activeIcon: eraserActiveIcon },
  { value: 'fill', label: '填充', icon: fillIcon, activeIcon: fillActiveIcon },
  { value: 'select', label: '选格', glyph: '✓' },
  { value: 'pan', label: '移动', glyph: '↔' }
]

export function PixelEditorWeapp({
  matrix,
  colors,
  presets,
  palettePreset,
  boardLabel,
  colorLookup,
  onBack,
  onChange,
  onPalettePresetChange,
  onSave,
  onSendToDevice,
  isSendingToDevice = false,
  deviceReady = false,
  onOpenWarehouse
}: PixelEditorWeappProps) {
  const workingMatrixRef = useRef<PixelMatrix>(clonePixelMatrix(matrix))
  const strokeStartRef = useRef<PixelMatrix | null>(null)
  const drawingRef = useRef(false)
  const lastCellRef = useRef<{ x: number; y: number } | null>(null)
  const selectionActionRef = useRef(true)
  const selectedCellsRef = useRef<Set<string>>(new Set())
  const [workingMatrix, setWorkingMatrix] = useState(() => clonePixelMatrix(matrix))
  const [undoStack, setUndoStack] = useState<PixelMatrix[]>([])
  const [redoStack, setRedoStack] = useState<PixelMatrix[]>([])
  const [tool, setTool] = useState<EditorTool>('pen')
  const [selectedCode, setSelectedCode] = useState('')
  const [selectedPreset, setSelectedPreset] = useState(palettePreset)
  const [showCodes, setShowCodes] = useState(false)
  const [selectedCells, setSelectedCells] = useState<Set<string>>(() => new Set())
  const [canvasScale, setCanvasScale] = useState(1)

  const presetEntries = useMemo(() => Object.entries(presets), [presets])
  const presetColors = useMemo(
    () => getPresetColors(colors, presets, selectedPreset),
    [colors, presets, selectedPreset]
  )

  useEffect(() => {
    if (matricesEqual(matrix, workingMatrixRef.current)) {
      return
    }

    const next = clonePixelMatrix(matrix)
    workingMatrixRef.current = next
    setWorkingMatrix(next)
    setUndoStack([])
    setRedoStack([])
  }, [matrix])

  useEffect(() => {
    setSelectedPreset(palettePreset)
  }, [palettePreset])

  useEffect(() => {
    selectedCellsRef.current = selectedCells
  }, [selectedCells])

  useEffect(() => {
    if (presetColors.length === 0) {
      setSelectedCode('')
      return
    }

    if (!presetColors.some((color) => color.code === selectedCode)) {
      setSelectedCode(presetColors[0].code)
    }
  }, [presetColors, selectedCode])

  function recordChange(previous: PixelMatrix, next: PixelMatrix) {
    if (matricesEqual(previous, next)) {
      return
    }

    setUndoStack((items) => [...items, clonePixelMatrix(previous)].slice(-HISTORY_LIMIT))
    setRedoStack([])
    workingMatrixRef.current = next
    setWorkingMatrix(next)
    onChange(next)
  }

  function paintCell(cell: { x: number; y: number }) {
    const previousCell = lastCellRef.current
    if (previousCell?.x === cell.x && previousCell.y === cell.y) {
      return
    }

    const code = tool === 'eraser' ? null : selectedCode || null
    const cells = previousCell ? rasterizeGridLine(previousCell, cell).slice(1) : [cell]
    let next = workingMatrixRef.current
    for (const target of cells) {
      next = setPixelCell(next, target.x, target.y, code)
    }
    lastCellRef.current = cell
    workingMatrixRef.current = next
    setWorkingMatrix(next)
  }

  function selectCell(cell: { x: number; y: number }) {
    const previousCell = lastCellRef.current
    if (previousCell?.x === cell.x && previousCell.y === cell.y) {
      return
    }
    lastCellRef.current = cell
    const key = `${cell.x}:${cell.y}`
    setSelectedCells((current) => {
      const next = new Set(current)
      if (selectionActionRef.current) next.add(key)
      else next.delete(key)
      return next
    })
  }

  function handleCellTouchStart(cell: { x: number; y: number }) {
    lastCellRef.current = null

    if (tool === 'pan') return

    if (tool === 'eyedropper') {
      const code = workingMatrixRef.current[cell.y]?.[cell.x]
      if (code) {
        setSelectedCode(code)
        setTool('pen')
      }
      return
    }

    if (tool === 'fill') {
      const previous = workingMatrixRef.current
      recordChange(
        previous,
        floodFillPixelMatrix(previous, cell.x, cell.y, selectedCode || null)
      )
      return
    }

    drawingRef.current = true
    if (tool === 'select') {
      const key = `${cell.x}:${cell.y}`
      selectionActionRef.current = !selectedCellsRef.current.has(key)
      selectCell(cell)
      return
    }

    strokeStartRef.current = clonePixelMatrix(workingMatrixRef.current)
    paintCell(cell)
  }

  function handleCellTouchMove(cell: { x: number; y: number }) {
    if (!drawingRef.current) {
      return
    }
    if (tool === 'select') selectCell(cell)
    else paintCell(cell)
  }

  function finishStroke() {
    if (!drawingRef.current) {
      return
    }

    drawingRef.current = false
    lastCellRef.current = null
    if (tool === 'select') {
      return
    }

    const previous = strokeStartRef.current
    strokeStartRef.current = null
    if (previous) {
      recordChange(previous, workingMatrixRef.current)
    }
  }

  function undo() {
    const previous = undoStack[undoStack.length - 1]
    if (!previous) return

    const current = clonePixelMatrix(workingMatrixRef.current)
    const next = clonePixelMatrix(previous)
    setUndoStack((items) => items.slice(0, -1))
    setRedoStack((items) => [...items, current].slice(-HISTORY_LIMIT))
    workingMatrixRef.current = next
    setWorkingMatrix(next)
    onChange(next)
  }

  function redo() {
    const nextEntry = redoStack[redoStack.length - 1]
    if (!nextEntry) return

    const current = clonePixelMatrix(workingMatrixRef.current)
    const next = clonePixelMatrix(nextEntry)
    setRedoStack((items) => items.slice(0, -1))
    setUndoStack((items) => [...items, current].slice(-HISTORY_LIMIT))
    workingMatrixRef.current = next
    setWorkingMatrix(next)
    onChange(next)
  }

  function applySelectedPalette() {
    const previous = workingMatrixRef.current
    const next = applyPaletteToPixelMatrix(previous, colors, presets, selectedPreset)
    onPalettePresetChange(selectedPreset)
    recordChange(previous, next)
  }

  async function clearCanvas() {
    const result = await Taro.showModal({
      title: '清空画布',
      content: '确定清空当前画布吗？这一步可以撤销。'
    })
    if (!result.confirm) return

    const previous = workingMatrixRef.current
    recordChange(
      previous,
      createEmptyPixelMatrix(previous[0]?.length ?? 1, previous.length)
    )
  }

  function selectAllPlacedCells() {
    const next = new Set<string>()
    workingMatrixRef.current.forEach((row, y) => {
      row.forEach((code, x) => {
        if (code) next.add(`${x}:${y}`)
      })
    })
    setSelectedCells(next)
    setTool('select')
  }

  function invertPlacedSelection() {
    setSelectedCells((current) => {
      const next = new Set<string>()
      workingMatrixRef.current.forEach((row, y) => {
        row.forEach((code, x) => {
          const key = `${x}:${y}`
          if (code && !current.has(key)) next.add(key)
        })
      })
      return next
    })
    setTool('select')
  }

  function updateSelectedCells(code: string | null) {
    if (selectedCells.size === 0) return
    const previous = workingMatrixRef.current
    let next = previous
    selectedCells.forEach((key) => {
      const [x, y] = key.split(':').map(Number)
      next = setPixelCell(next, x, y, code)
    })
    recordChange(previous, next)
    setSelectedCells(new Set())
  }

  return (
    <View className='pixel-editor-weapp'>
      <View className='pixel-editor-weapp__header'>
        <View className='pixel-editor-weapp__back' onClick={onBack}>
          <Image mode='aspectFit' src={backIcon} />
        </View>
        <View className='pixel-editor-weapp__heading-copy'>
          <Text className='pixel-editor-weapp__eyebrow'>{boardLabel} 钉板</Text>
          <Text className='pixel-editor-weapp__title'>创作</Text>
        </View>
        <View className='pixel-editor-weapp__save-area'>
          <View className='pixel-editor-weapp__save' onClick={onSave}>
            <Image mode='aspectFit' src={saveIcon} />
          </View>
          <Text className='pixel-editor-weapp__send' onClick={onSendToDevice}>
            {isSendingToDevice ? '正在发送...' : deviceReady ? '发送到设备' : '连接并发送'}
          </Text>
          <View className='pixel-editor-weapp__warehouse' onClick={onOpenWarehouse}>
            <Text>豆仓核对</Text>
          </View>
        </View>
      </View>

      <View className='pixel-editor-weapp__zoom-row'>
        <Text>查看工具</Text>
        <View onClick={() => setCanvasScale((value) => Math.max(.65, Number((value - .15).toFixed(2))))}><Text>−</Text></View>
        <Text>{Math.round(canvasScale * 100)}%</Text>
        <View onClick={() => setCanvasScale(1)}><Text>适配</Text></View>
        <View onClick={() => setCanvasScale((value) => Math.min(1.5, Number((value + .15).toFixed(2))))}><Text>＋</Text></View>
      </View>

      <ScrollView className='pixel-editor-weapp__viewport' scrollX scrollY enhanced showScrollbar={false}>
        <View
          className='pixel-editor-weapp__canvas-scale'
          style={{ transform: `scale(${canvasScale})`, transformOrigin: 'center top' }}
        >
          <CanvasPanel
            showUploadGuide={false}
            uploadAreaMode='upload'
            uploadAreaClassName='upload-area'
            uploadAreaIcon='+'
            uploadAreaText=''
            uploadAreaHint=''
            pixelMatrix={workingMatrix}
            colorLookup={colorLookup}
            blankCellStyle='white'
            showCodes={showCodes}
            selectedCells={selectedCells}
            onPatternCellTouchStart={handleCellTouchStart}
            onPatternCellTouchMove={handleCellTouchMove}
            onPatternCellTouchEnd={finishStroke}
          />
        </View>
      </ScrollView>

      <View className='pixel-editor-weapp__correction'>
        <View className='pixel-editor-weapp__section-heading'>
          <View>
            <Text className='pixel-editor-weapp__section-title'>色号校对</Text>
            <Text className='pixel-editor-weapp__section-hint'>
              选中格子后，可批量改色或删除；下方色板用于选择替换色号。
            </Text>
          </View>
          <Text className='pixel-editor-weapp__selection-count'>已选 {selectedCells.size}</Text>
        </View>
        <View className='pixel-editor-weapp__correction-actions'>
          <View onClick={selectAllPlacedCells}><Text>全选非空</Text></View>
          <View onClick={invertPlacedSelection}><Text>反选</Text></View>
          <View className={selectedCells.size === 0 ? 'is-disabled' : ''} onClick={() => setSelectedCells(new Set())}><Text>取消选择</Text></View>
          <View className={selectedCells.size === 0 ? 'is-disabled' : ''} onClick={() => updateSelectedCells(selectedCode || null)}><Text>改为 {selectedCode || '所选色号'}</Text></View>
          <View className={`is-danger ${selectedCells.size === 0 ? 'is-disabled' : ''}`} onClick={() => updateSelectedCells(null)}><Text>删除</Text></View>
        </View>
      </View>

      <View className='pixel-editor-weapp__palette-panel'>
        <Text className='pixel-editor-weapp__section-title'>画笔颜色</Text>
        <Text className='pixel-editor-weapp__section-hint'>
          选择拼豆色号；切换方案后可一键重新匹配。
        </Text>
        <View className='pixel-editor-weapp__palette-actions'>
          <Picker
            mode='selector'
            range={presetEntries.map(([, preset]) => preset.label)}
            value={Math.max(0, presetEntries.findIndex(([key]) => key === selectedPreset))}
            onChange={(event) => {
              const entry = presetEntries[Number(event.detail.value)]
              if (entry) setSelectedPreset(entry[0])
            }}
          >
            <View className='pixel-editor-weapp__palette-picker'>
              <Text>{presets[selectedPreset]?.label || '选择配色方案'}</Text>
              <Text>⌄</Text>
            </View>
          </Picker>
          <View className='pixel-editor-weapp__apply-palette' onClick={applySelectedPalette}>
            <Text>一键套用</Text>
          </View>
        </View>
        <ScrollView className='pixel-editor-weapp__swatches' scrollY>
          <View className='pixel-editor-weapp__swatch-grid'>
            {presetColors.map((color) => (
              <View
                key={color.code}
                className={`pixel-editor-weapp__swatch ${selectedCode === color.code ? 'is-active' : ''}`}
                onClick={() => {
                  setSelectedCode(color.code)
                  if (selectedCells.size === 0) setTool('pen')
                }}
              >
                <View className='pixel-editor-weapp__swatch-color' style={{ backgroundColor: color.hex }} />
                <Text>{color.code}</Text>
              </View>
            ))}
          </View>
        </ScrollView>
      </View>

      <ScrollView className='pixel-editor-weapp__toolbar-scroll' scrollX>
        <View className='pixel-editor-weapp__toolbar'>
          {DRAWING_TOOLS.map((item) => {
            const active = tool === item.value
            return (
              <View
                key={item.value}
                className={`pixel-editor-weapp__tool ${active ? 'is-active' : ''}`}
                onClick={() => setTool(item.value)}
              >
                {item.icon ? (
                  <Image
                    mode='aspectFit'
                    src={active && item.activeIcon ? item.activeIcon : item.icon}
                  />
                ) : (
                  <View className='pixel-editor-weapp__tool-glyph'><Text>{item.glyph}</Text></View>
                )}
                <Text>{item.label}</Text>
              </View>
            )
          })}
          <View className={`pixel-editor-weapp__tool ${undoStack.length ? '' : 'is-disabled'}`} onClick={undo}>
            <Image mode='aspectFit' src={undoStack.length ? undoActiveIcon : undoIcon} />
            <Text>撤销</Text>
          </View>
          <View className={`pixel-editor-weapp__tool ${redoStack.length ? '' : 'is-disabled'}`} onClick={redo}>
            <Image mode='aspectFit' src={redoStack.length ? redoActiveIcon : redoIcon} />
            <Text>重做</Text>
          </View>
          <View className='pixel-editor-weapp__tool' onClick={() => void clearCanvas()}>
            <Image mode='aspectFit' src={clearIcon} />
            <Text>清空</Text>
          </View>
          <View className={`pixel-editor-weapp__tool ${showCodes ? 'is-active' : ''}`} onClick={() => setShowCodes((value) => !value)}>
            <Image mode='aspectFit' src={showCodes ? numbersActiveIcon : numbersIcon} />
            <Text>色号</Text>
          </View>
          <View className='pixel-editor-weapp__tool' onClick={() => recordChange(workingMatrixRef.current, mirrorPixelMatrixHorizontally(workingMatrixRef.current))}>
            <View className='pixel-editor-weapp__tool-glyph'><Text>↔</Text></View>
            <Text>镜像</Text>
          </View>
          <View
            className={`pixel-editor-weapp__tool ${workingMatrix.length === (workingMatrix[0]?.length ?? 0) ? '' : 'is-disabled'}`}
            onClick={() => {
              const previous = workingMatrixRef.current
              if (previous.length === (previous[0]?.length ?? 0)) {
                recordChange(previous, rotatePixelMatrixClockwise(previous))
              }
            }}
          >
            <View className='pixel-editor-weapp__tool-glyph'><Text>↻</Text></View>
            <Text>旋转</Text>
          </View>
        </View>
      </ScrollView>
    </View>
  )
}
