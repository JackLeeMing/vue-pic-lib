import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  createLocalPhoto,
  createUrlPhoto,
  deletePhoto,
  listPhotosPage,
  resolvePhotoImageSrc,
  resetPhotoLibraryForTests,
  revokeResolvedPhoto,
} from './photoLibrary'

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
    const file = new File(['image-bytes'], 'local.png', { type: 'image/png' })

    const photo = await createLocalPhoto({ name: 'Local', file })
    const resolved = await resolvePhotoImageSrc(photo)

    expect(photo.sourceType).toBe('local')
    expect(photo.url).not.toBe('')
    expect(resolved.src).toBe('blob:local-photo')
    expect(resolved.objectUrl).toBe('blob:local-photo')
    expect(createObjectURL).toHaveBeenCalledTimes(1)

    createObjectURL.mockRestore()
  })

  it('deletes local blob data when deleting a local photo', async () => {
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:deleted-photo')
    const file = new File(['image-bytes'], 'delete-me.jpg', { type: 'image/jpeg' })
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
})
