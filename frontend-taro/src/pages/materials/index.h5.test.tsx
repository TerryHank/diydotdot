import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('@tarojs/taro', () => ({
  default: {
    hideLoading: vi.fn(),
    redirectTo: vi.fn(),
    request: vi.fn(),
    showLoading: vi.fn(),
    showToast: vi.fn()
  }
}))

vi.mock('@/components/app-tab-bar', () => ({
  AppTabBar: () => null
}))

import MaterialsPageH5 from './index.h5'

describe('materials H5 page', () => {
  it('renders the v14 cloud-material filters and advanced controls', () => {
    const html = renderToStaticMarkup(<MaterialsPageH5 />)
    expect(html).toContain('云素材')
    expect(html).toContain('推荐')
    expect(html).toContain('最近')
    expect(html).toContain('按图纸尺寸筛选')
    expect(html).toContain('104×104')
    expect(html).toContain('不限')
    expect(html).toContain('搜索素材')
    expect(html).toContain('全部来源')
    expect(html).toContain('全部分类')
    expect(html).toContain('104 × 74')
    expect(html).toContain('搜索历史')
  })
})
