import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import HomeView from './HomeView.vue'

const photo = {
  id: 'photo-1',
  name: 'Preview Photo',
  sourceType: 'url' as const,
  url: 'https://example.com/photo.jpg',
  createdAt: 1,
}

vi.mock('@/services/photoLibrary', () => ({
  createLocalPhoto: vi.fn(),
  createUrlPhoto: vi.fn(),
  deletePhoto: vi.fn(),
  listPhotosPage: vi.fn(async () => ({ items: [photo], hasMore: false })),
  resolvePhotoImageSrc: vi.fn(async () => ({ src: photo.url })),
  revokeResolvedPhoto: vi.fn(),
}))

describe('HomeView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('opens the image viewer with the loaded photo list when clicking an image', async () => {
    const wrapper = mount(HomeView, {
      global: {
        stubs: {
          ElAlert: true,
          ElButton: { template: '<button v-bind="$attrs"><slot /></button>' },
          ElCard: { template: '<section><slot /></section>' },
          ElEmpty: true,
          ElForm: { template: '<form><slot /></form>' },
          ElFormItem: { template: '<label><slot /></label>' },
          ElImageViewer: {
            props: ['urlList', 'initialIndex'],
            template:
              '<div data-test="image-viewer" :data-urls="urlList.join(\',\')" :data-index="initialIndex"></div>',
          },
          ElInput: true,
          ElRadioButton: { template: '<button><slot /></button>' },
          ElRadioGroup: { template: '<div><slot /></div>' },
          ElTag: { template: '<span><slot /></span>' },
          ElText: { template: '<p><slot /></p>' },
          ElUpload: { template: '<div><slot /></div>' },
        },
      },
    })

    await flushPromises()

    await wrapper.get('[data-test="preview-image"]').trigger('click')

    const viewer = wrapper.get('[data-test="image-viewer"]')
    expect(viewer.attributes('data-urls')).toBe(photo.url)
    expect(viewer.attributes('data-index')).toBe('0')
  })
})
