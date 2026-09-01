import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { APK_MATERIAL_GALLERY } from '@/generated/apk-material-gallery'

const assetRoot = fileURLToPath(new URL('../assets/apk-materials', import.meta.url))

describe('bundled offline material gallery', () => {
  it('contains the verified PixDotDot APK cloud-material snapshot', () => {
    const gallery = APK_MATERIAL_GALLERY

    expect(gallery.schemaVersion).toBe(2)
    expect(gallery.archiveTotal).toBe(337)
    expect(gallery.bundledTotal).toBe(20)
    expect(gallery.works).toHaveLength(20)
    expect(new Set(gallery.works.map((work) => work.id)).size).toBe(20)
    expect(gallery.sourceReference).toContain('apk-analysis-f691f7fecf294599')
    expect(gallery.works.slice(0, 5).map((work) => work.id)).toEqual([
      56476,
      56439,
      56565,
      56538,
      56539
    ])

    for (const work of gallery.works) {
      expect(work.source).toBe('pixdotdot-apk')
      expect(work.category).toBe('PixDotDot')
      expect(work.palette).toEqual([])
      expect(work.keys).toEqual([])
      expect(work.grid).toBe('')
      expect(work.imageUrl).toMatch(/\.png$/)
      expect(work.original?.imageWidth).toBe(work.width)
      expect(work.original?.imageHeight).toBe(work.height)
      const image = fs.readFileSync(path.join(assetRoot, `${work.id}.png`))
      expect(image.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
      expect(image.readUInt32BE(16)).toBe(work.width)
      expect(image.readUInt32BE(20)).toBe(work.height)
    }
  })
})
