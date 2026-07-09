import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import HomeView from './HomeView.vue'
import {
  createLocalPhotos,
  createUrlPhoto,
  listPhotosPage,
  resolvePhotoImageSrc,
} from '@/services/photoLibrary'

const photo = {
  id: 'photo-1',
  name: 'Preview Photo',
  sourceType: 'url' as const,
  url: 'https://example.com/photo.jpg',
  createdAt: 1,
}

vi.mock('@/services/photoLibrary', () => ({
  createLocalPhoto: vi.fn(),
  createLocalPhotos: vi.fn(),
  createUrlPhoto: vi.fn(),
  deletePhoto: vi.fn(),
  exportPhotoLibraryBackup: vi.fn(),
  importPhotoLibraryBackup: vi.fn(),
  listPhotosPage: vi.fn(async () => ({ items: [photo], hasMore: false })),
  resolvePhotoImageSrc: vi.fn(async () => ({ src: photo.url })),
  revokeResolvedPhoto: vi.fn(),
}))

const stubs = {
  ElAlert: true,
  ElButton: {
    props: ['loading', 'disabled'],
    emits: ['click'],
    template:
      '<button v-bind="$attrs" :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  },
  ElCard: { template: '<section><slot /></section>' },
  ElDrawer: {
    props: ['modelValue', 'title'],
    template:
      '<aside data-test="control-drawer" :data-model-value="String(modelValue)"><slot /></aside>',
  },
  ElEmpty: true,
  ElForm: { template: '<form @submit.prevent="$emit(\'submit\', $event)"><slot /></form>' },
  ElFormItem: { template: '<label><slot /></label>' },
  ElImageViewer: {
    props: ['urlList', 'initialIndex'],
    template:
      '<div data-test="image-viewer" :data-urls="urlList.join(\',\')" :data-index="initialIndex"></div>',
  },
  ElInput: {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template:
      '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
  ElRadioButton: {
    props: ['label'],
    template: '<button type="button" :data-label="label"><slot /></button>',
  },
  ElRadioGroup: {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<div><slot /></div>',
  },
  ElTag: { template: '<span><slot /></span>' },
  ElText: { template: '<p><slot /></p>' },
  ElUpload: { template: '<div><slot /></div>' },
}

describe('HomeView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(listPhotosPage).mockResolvedValue({ items: [photo], hasMore: false })
    vi.mocked(resolvePhotoImageSrc).mockResolvedValue({ src: photo.url })
  })

  it('opens the image viewer with the loaded photo list when clicking an image', async () => {
    const wrapper = mount(HomeView, { global: { stubs } })

    await flushPromises()
    await wrapper.get('[data-test="preview-image"]').trigger('click')

    const viewer = wrapper.get('[data-test="image-viewer"]')
    expect(viewer.attributes('data-urls')).toBe(photo.url)
    expect(viewer.attributes('data-index')).toBe('0')
  })

  it('opens the drawer from the floating action button', async () => {
    const wrapper = mount(HomeView, { global: { stubs } })

    await flushPromises()
    await wrapper.get('[data-test="open-drawer"]').trigger('click')

    expect(wrapper.get('[data-test="control-drawer"]').attributes('data-model-value')).toBe('true')
  })

  it('submits multiple local files with generated names', async () => {
    const wrapper = mount(HomeView, { global: { stubs } })
    const files = [
      new File(['a'], 'a.png', { type: 'image/png' }),
      new File(['b'], 'b.png', { type: 'image/png' }),
    ]

    await flushPromises()
    await wrapper.get('[data-test="open-drawer"]').trigger('click')

    wrapper.vm.mode = 'local'
    wrapper.vm.name = 'Album'
    wrapper.vm.handleUploadChange(
      { raw: files[0] } as never,
      [{ raw: files[0] }, { raw: files[1] }] as never,
    )

    await wrapper.vm.submitPhoto()
    await flushPromises()

    expect(createLocalPhotos).toHaveBeenCalledWith({
      namePrefix: 'Album',
      files,
    })
    expect(createUrlPhoto).not.toHaveBeenCalled()
  })

  it('loads the next page when scrolled near the bottom', async () => {
    vi.mocked(listPhotosPage)
      .mockResolvedValueOnce({ items: [photo], hasMore: true })
      .mockResolvedValueOnce({
        items: [{ ...photo, id: 'photo-2', name: 'Next Page', createdAt: 2 }],
        hasMore: false,
      })

    Object.defineProperty(document.documentElement, 'scrollHeight', {
      value: 1200,
      configurable: true,
    })
    Object.defineProperty(window, 'innerHeight', {
      value: 700,
      configurable: true,
    })
    Object.defineProperty(window, 'scrollY', {
      value: 320,
      configurable: true,
    })

    mount(HomeView, { global: { stubs } })
    await flushPromises()
    window.dispatchEvent(new Event('scroll'))
    await flushPromises()

    expect(listPhotosPage).toHaveBeenNthCalledWith(2, { page: 2, pageSize: 12 })
  })
})
