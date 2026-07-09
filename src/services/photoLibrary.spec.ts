import { beforeEach, describe, expect, it, vi } from 'vitest'

const nativeBlob = (await new Response('').blob()).constructor as typeof Blob
Object.defineProperty(globalThis, 'Blob', {
  value: nativeBlob,
  configurable: true,
})
await import('fake-indexeddb/auto')

const {
  createLocalPhoto,
  createLocalPhotos,
  createUrlPhoto,
  createUrlPhotos,
  deletePhoto,
  exportPhotoLibraryBackup,
  importPhotoLibraryBackup,
  listPhotosPage,
  resolvePhotoImageSrc,
  resetPhotoLibraryForTests,
  revokeResolvedPhoto,
} = await import('./photoLibrary')

function createTestImageFile(content: string, type: string) {
  return new Blob([content], { type }) as File
}

describe('photoLibrary', () => {
  beforeEach(async () => {
    await resetPhotoLibraryForTests()
  })

  it('creates URL photos and returns newest records first by page', async () => {
    const first = await createUrlPhoto({ name: 'Forest', url: 'https://example.com/forest.jpg' })
    const second = await createUrlPhoto({ name: 'Harbor', url: 'https://example.com/harbor.jpg' })

    const page = await listPhotosPage({ page: 1, pageSize: 1 })

    expect(first.sourceType).toBe('url')
    expect(second.url).toBe('https://example.com/harbor.jpg')
    expect(page.items).toHaveLength(1)
    expect(page.items[0]?.id).toBe(second.id)
    expect(page.hasMore).toBe(true)
  })

  it('stores local uploads as blob records and resolves them to object URLs', async () => {
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:local-photo')
    const file = createTestImageFile('image-bytes', 'image/png')

    const photo = await createLocalPhoto({ name: 'Local', file })
    const resolved = await resolvePhotoImageSrc(photo)

    expect(photo.sourceType).toBe('local')
    expect(photo.url).not.toBe('')
    expect(resolved.src).toBe('blob:local-photo')
    expect(resolved.objectUrl).toBe('blob:local-photo')
    expect(createObjectURL).toHaveBeenCalledTimes(1)

    createObjectURL.mockRestore()
  })

  it('creates multiple local photos with generated prefix names', async () => {
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:batch-photo')

    const photos = await createLocalPhotos({
      namePrefix: 'Trip',
      files: [
        createTestImageFile('first-image-bytes', 'image/png'),
        createTestImageFile('second-image-bytes', 'image/jpeg'),
      ],
    })
    const page = await listPhotosPage({ page: 1, pageSize: 10 })
    const resolved = await resolvePhotoImageSrc(page.items[0]!)

    expect(photos.map((photo) => photo.name)).toEqual(['Trip-1', 'Trip-2'])
    expect(page.items).toHaveLength(2)
    expect(page.items.map((photo) => photo.name).sort()).toEqual(['Trip-1', 'Trip-2'])
    expect(resolved.src).toBe('blob:batch-photo')

    createObjectURL.mockRestore()
  })

  it('creates multiple URL photos and keeps the provided names and urls', async () => {
    const photos = await createUrlPhotos([
      { name: 'cover.jpg', url: 'https://minio-api.h5lego.cn/images/cover.jpg' },
      { name: 'detail/banner.png', url: 'https://minio-api.h5lego.cn/images/detail/banner.png' },
    ])
    const page = await listPhotosPage({ page: 1, pageSize: 10 })

    expect(photos).toHaveLength(2)
    expect(photos.map((photo) => photo.name)).toEqual(['cover.jpg', 'detail/banner.png'])
    expect(photos.map((photo) => photo.url)).toEqual([
      'https://minio-api.h5lego.cn/images/cover.jpg',
      'https://minio-api.h5lego.cn/images/detail/banner.png',
    ])
    expect(page.items).toHaveLength(2)
    expect(page.items.map((photo) => photo.name).sort()).toEqual(['cover.jpg', 'detail/banner.png'])
  })

  it('deletes local blob data when deleting a local photo', async () => {
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:deleted-photo')
    const file = createTestImageFile('image-bytes', 'image/jpeg')
    const photo = await createLocalPhoto({ name: 'Delete me', file })

    await deletePhoto(photo)

    await expect(resolvePhotoImageSrc(photo)).rejects.toThrow('Local image data was not found')

    createObjectURL.mockRestore()
  })

  it('revokes object URLs for local resolved photos', async () => {
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)

    revokeResolvedPhoto({ src: 'blob:photo', objectUrl: 'blob:photo' })
    revokeResolvedPhoto({ src: 'https://example.com/photo.jpg' })

    expect(revokeObjectURL).toHaveBeenCalledTimes(1)
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:photo')

    revokeObjectURL.mockRestore()
  })

  it('exports local uploaded images with base64 blob data', async () => {
    const file = createTestImageFile('local-image-bytes', 'image/png')
    const photo = await createLocalPhoto({ name: 'Backup local', file })

    const backup = await exportPhotoLibraryBackup()

    expect(backup.version).toBe(1)
    expect(backup.photos).toEqual([photo])
    expect(backup.blobs).toHaveLength(1)
    expect(backup.blobs[0]).toMatchObject({
      id: photo.url,
      mimeType: 'image/png',
    })
    expect(backup.blobs[0]?.dataBase64).toBe(btoa('local-image-bytes'))
  })

  it('exports multiple local uploaded images without closing the IndexedDB transaction early', async () => {
    await createLocalPhoto({
      name: 'First local',
      file: createTestImageFile('first-image-bytes', 'image/png'),
    })
    await createLocalPhoto({
      name: 'Second local',
      file: createTestImageFile('second-image-bytes', 'image/jpeg'),
    })

    const backup = await exportPhotoLibraryBackup()

    expect(backup.photos).toHaveLength(2)
    expect(backup.blobs.map((blob) => blob.dataBase64).sort()).toEqual(
      [btoa('first-image-bytes'), btoa('second-image-bytes')].sort(),
    )
  })

  it('imports a backup and restores local uploaded image blobs', async () => {
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:restored')
    const backup = {
      version: 1 as const,
      exportedAt: 123,
      photos: [
        {
          id: 'photo-local',
          name: 'Restored local',
          sourceType: 'local' as const,
          url: 'blob-local',
          createdAt: 456,
        },
      ],
      blobs: [
        {
          id: 'blob-local',
          mimeType: 'image/jpeg',
          dataBase64: btoa('restored-image-bytes'),
        },
      ],
    }

    await importPhotoLibraryBackup(backup)

    const page = await listPhotosPage({ page: 1, pageSize: 10 })
    const resolved = await resolvePhotoImageSrc(page.items[0]!)

    expect(page.items[0]).toMatchObject({
      id: 'photo-local',
      name: 'Restored local',
      sourceType: 'local',
      url: 'blob-local',
    })
    expect(resolved.src).toBe('blob:restored')
    expect(createObjectURL).toHaveBeenCalledTimes(1)

    createObjectURL.mockRestore()
  })

  it('overwrites existing records when importing matching ids', async () => {
    await importPhotoLibraryBackup({
      version: 1,
      exportedAt: 1,
      photos: [
        {
          id: 'same-id',
          name: 'Old name',
          sourceType: 'url',
          url: 'https://example.com/old.jpg',
          createdAt: 1,
        },
      ],
      blobs: [],
    })

    await importPhotoLibraryBackup({
      version: 1,
      exportedAt: 2,
      photos: [
        {
          id: 'same-id',
          name: 'New name',
          sourceType: 'url',
          url: 'https://example.com/new.jpg',
          createdAt: 2,
        },
      ],
      blobs: [],
    })

    const page = await listPhotosPage({ page: 1, pageSize: 10 })

    expect(page.items).toHaveLength(1)
    expect(page.items[0]).toMatchObject({
      id: 'same-id',
      name: 'New name',
      url: 'https://example.com/new.jpg',
    })
  })
})
