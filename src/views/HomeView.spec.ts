import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import HomeView from './HomeView.vue'
import {
  createLocalPhotos,
  createUrlPhoto,
  createUrlPhotos,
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
  createUrlPhotos: vi.fn(),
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
    window.localStorage.clear()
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

  it('submits minio object names as generated url photos', async () => {
    const wrapper = mount(HomeView, { global: { stubs } })

    await flushPromises()
    await wrapper.get('[data-test="open-drawer"]').trigger('click')

    wrapper.vm.mode = 'minio'
    wrapper.vm.minioApiBase = 'https://minio.example.com'
    wrapper.vm.minioBucket = 'gallery'
    wrapper.vm.minioObjectNames = 'cover.jpg, nested/banner.png , poster.webp'

    await wrapper.vm.submitPhoto()
    await flushPromises()

    expect(createUrlPhotos).toHaveBeenCalledWith([
      { name: 'cover.jpg', url: 'https://minio.example.com/gallery/cover.jpg' },
      { name: 'nested/banner.png', url: 'https://minio.example.com/gallery/nested/banner.png' },
      { name: 'poster.webp', url: 'https://minio.example.com/gallery/poster.webp' },
    ])
    expect(createUrlPhoto).not.toHaveBeenCalled()
    expect(createLocalPhotos).not.toHaveBeenCalled()
  })

  it('supports comma and newline separated minio object names', async () => {
    const wrapper = mount(HomeView, { global: { stubs } })

    await flushPromises()
    wrapper.vm.mode = 'minio'
    wrapper.vm.minioApiBase = 'https://minio.example.com/'
    wrapper.vm.minioBucket = '/gallery/'
    wrapper.vm.minioObjectNames = 'cover.jpg,\nfolder/banner.png\nposter.webp'

    await wrapper.vm.submitPhoto()
    await flushPromises()

    expect(createUrlPhotos).toHaveBeenCalledWith([
      { name: 'cover.jpg', url: 'https://minio.example.com/gallery/cover.jpg' },
      { name: 'folder/banner.png', url: 'https://minio.example.com/gallery/folder/banner.png' },
      { name: 'poster.webp', url: 'https://minio.example.com/gallery/poster.webp' },
    ])
  })

  it('expands numeric minio object name ranges before generating urls', async () => {
    const wrapper = mount(HomeView, { global: { stubs } })

    await flushPromises()
    wrapper.vm.mode = 'minio'
    wrapper.vm.minioApiBase = 'https://minio.example.com'
    wrapper.vm.minioBucket = 'gallery'
    wrapper.vm.minioObjectNames = '1~3.png,10~12.jpg'

    await wrapper.vm.submitPhoto()
    await flushPromises()

    expect(createUrlPhotos).toHaveBeenCalledWith([
      { name: '1.png', url: 'https://minio.example.com/gallery/1.png' },
      { name: '2.png', url: 'https://minio.example.com/gallery/2.png' },
      { name: '3.png', url: 'https://minio.example.com/gallery/3.png' },
      { name: '10.jpg', url: 'https://minio.example.com/gallery/10.jpg' },
      { name: '11.jpg', url: 'https://minio.example.com/gallery/11.jpg' },
      { name: '12.jpg', url: 'https://minio.example.com/gallery/12.jpg' },
    ])
  })

  it('expands numeric minio object name ranges with a custom step', async () => {
    const wrapper = mount(HomeView, { global: { stubs } })

    await flushPromises()
    wrapper.vm.mode = 'minio'
    wrapper.vm.minioApiBase = 'https://minio.example.com'
    wrapper.vm.minioBucket = 'gallery'
    wrapper.vm.minioObjectNames = '1~5:2.png,6~2:2.jpg'

    await wrapper.vm.submitPhoto()
    await flushPromises()

    expect(createUrlPhotos).toHaveBeenCalledWith([
      { name: '1.png', url: 'https://minio.example.com/gallery/1.png' },
      { name: '3.png', url: 'https://minio.example.com/gallery/3.png' },
      { name: '5.png', url: 'https://minio.example.com/gallery/5.png' },
      { name: '6.jpg', url: 'https://minio.example.com/gallery/6.jpg' },
      { name: '4.jpg', url: 'https://minio.example.com/gallery/4.jpg' },
      { name: '2.jpg', url: 'https://minio.example.com/gallery/2.jpg' },
    ])
  })

  it('shows the generated minio image count in the form', async () => {
    const wrapper = mount(HomeView, { global: { stubs } })

    await flushPromises()
    wrapper.vm.mode = 'minio'
    wrapper.vm.minioObjectNames = 'cover.jpg,\n1~3.png, poster.webp'
    await flushPromises()

    expect(wrapper.text()).toContain('将生成 5 条图片记录')
  })

  it('shows a preview of the first generated minio urls', async () => {
    const wrapper = mount(HomeView, { global: { stubs } })

    await flushPromises()
    wrapper.vm.mode = 'minio'
    wrapper.vm.minioApiBase = 'https://minio.example.com'
    wrapper.vm.minioBucket = 'gallery'
    wrapper.vm.minioObjectNames = 'cover.jpg,folder/banner.png,poster.webp,extra.png'
    await flushPromises()

    expect(wrapper.text()).toContain('https://minio.example.com/gallery/cover.jpg')
    expect(wrapper.text()).toContain('https://minio.example.com/gallery/folder/banner.png')
    expect(wrapper.text()).toContain('https://minio.example.com/gallery/poster.webp')
    expect(wrapper.text()).toContain('还有 1 条未展示')
  })

  it('hydrates minio settings from localStorage on mount', async () => {
    window.localStorage.setItem(
      'vue-pic-lib:minio-settings',
      JSON.stringify({
        apiBase: 'https://persisted.example.com',
        bucket: 'persisted-bucket',
      }),
    )

    const wrapper = mount(HomeView, { global: { stubs } })

    await flushPromises()
    wrapper.vm.mode = 'minio'
    await flushPromises()

    expect(wrapper.vm.minioApiBase).toBe('https://persisted.example.com')
    expect(wrapper.vm.minioBucket).toBe('persisted-bucket')
  })

  it('persists minio settings when values change', async () => {
    const wrapper = mount(HomeView, { global: { stubs } })

    await flushPromises()
    wrapper.vm.minioApiBase = 'https://saved.example.com'
    wrapper.vm.minioBucket = 'saved-bucket'
    await flushPromises()

    expect(window.localStorage.getItem('vue-pic-lib:minio-settings')).toBe(
      JSON.stringify({
        apiBase: 'https://saved.example.com',
        bucket: 'saved-bucket',
      }),
    )
  })

  it('shows invalid minio range tokens in the form', async () => {
    const wrapper = mount(HomeView, { global: { stubs } })

    await flushPromises()
    wrapper.vm.mode = 'minio'
    wrapper.vm.minioObjectNames = '1~.png, a~b.jpg, 1~5:0.png, valid.png'
    await flushPromises()

    expect(wrapper.text()).toContain('以下范围语法无效：1~.png, a~b.jpg, 1~5:0.png')
  })

  it('does not submit when minio range syntax is invalid', async () => {
    const wrapper = mount(HomeView, { global: { stubs } })

    await flushPromises()
    wrapper.vm.mode = 'minio'
    wrapper.vm.minioApiBase = 'https://minio.example.com'
    wrapper.vm.minioBucket = 'gallery'
    wrapper.vm.minioObjectNames = '1~.png, 2~4.jpg'

    await wrapper.vm.submitPhoto()
    await flushPromises()

    expect(createUrlPhotos).not.toHaveBeenCalled()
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
