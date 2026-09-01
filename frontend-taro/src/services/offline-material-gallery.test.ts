import { describe, expect, it } from 'vitest'
import { APK_MATERIAL_GALLERY } from '@/generated/apk-material-gallery'

describe('bundled offline material gallery', () => {
  it('contains the verified PixDotDot APK cloud-material snapshot', () => {
    const gallery = APK_MATERIAL_GALLERY

    expect(gallery.schemaVersion).toBe(1)
    expect(gallery.archiveTotal).toBe(410)
    expect(gallery.bundledTotal).toBe(60)
    expect(gallery.works).toHaveLength(60)
    expect(new Set(gallery.works.map((work) => work.id)).size).toBe(60)
    expect(gallery.sourceReference).toContain('apk-analysis-f691f7fecf294599')

    for (const work of gallery.works) {
      expect(work.source).toBe('pixdotdot-apk')
      expect(work.palette.length).toBe(work.keys.length)
      expect(work.grid).toHaveLength(work.width * work.height * 2)
    }
  })
})
