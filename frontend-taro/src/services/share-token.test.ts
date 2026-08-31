import { describe, expect, it, vi } from 'vitest'
import { createPatternShareToken, parsePatternShareToken } from './share-token'

describe('share token', () => {
  it('round trips a pattern with Chinese text', () => {
    vi.spyOn(Date, 'now').mockReturnValue(123)
    const entry = {
      id: 'one',
      title: '小熊图纸',
      createdAt: '2026-09-01T00:00:00.000Z',
      sourceLabel: '本地',
      gridSize: { width: 2, height: 1 },
      totalBeads: 2,
      palettePreset: '默认',
      pixelMatrix: [['A1', 'B2']],
      colorSummary: [
        { code: 'A1', name: 'White', name_zh: '白色', hex: '#ffffff', rgb: [255, 255, 255] as [number, number, number], count: 1 },
        { code: 'B2', name: 'Black', name_zh: '黑色', hex: '#000000', rgb: [0, 0, 0] as [number, number, number], count: 1 }
      ]
    }
    const parsed = parsePatternShareToken(createPatternShareToken(entry))
    expect(parsed.title).toBe('小熊图纸')
    expect(parsed.id).toBe('shared-123')
    expect(parsed.sourceLabel).toBe('分享口令')
  })

  it('rejects unrelated text', () => {
    expect(() => parsePatternShareToken('hello')).toThrow('未识别到创物集分享口令')
  })
})
