export type PhotoSourceType = 'url' | 'local'

export interface PhotoRecord {
  id: string
  name: string
  sourceType: PhotoSourceType
  url: string
  createdAt: number
}

export interface PhotoBlobRecord {
  id: string
  blob: Blob
  mimeType: string
}

export interface PhotoPage {
  items: PhotoRecord[]
  hasMore: boolean
}

export interface ResolvedPhotoSrc {
  src: string
  objectUrl?: string
}

const DB_NAME = 'vue-pic-lib'
const DB_VERSION = 1
const PHOTO_STORE = 'photos'
const BLOB_STORE = 'photoBlobs'

let dbPromise: Promise<IDBDatabase> | undefined

function createId() {
  if ('randomUUID' in crypto) {
    return crypto.randomUUID()
  }

  return `${Date.now()}-${Math.random().toString(16).slice(2)}`
}

function openPhotoDatabase() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION)

      request.onupgradeneeded = () => {
        const db = request.result

        if (!db.objectStoreNames.contains(PHOTO_STORE)) {
          const photoStore = db.createObjectStore(PHOTO_STORE, { keyPath: 'id' })
          photoStore.createIndex('createdAt', 'createdAt')
        }

        if (!db.objectStoreNames.contains(BLOB_STORE)) {
          db.createObjectStore(BLOB_STORE, { keyPath: 'id' })
        }
      }

      request.onsuccess = () => {
        request.result.onversionchange = () => {
          request.result.close()
        }
        resolve(request.result)
      }
      request.onerror = () => reject(request.error ?? new Error('Failed to open photo database'))
    })
  }

  return dbPromise
}

function requestToPromise<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'))
  })
}

function transactionDone(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB transaction failed'))
    transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB transaction aborted'))
  })
}

export async function createUrlPhoto(input: { name: string; url: string }) {
  const name = input.name.trim()
  const url = input.url.trim()

  if (!name) {
    throw new Error('Photo name is required')
  }

  if (!url) {
    throw new Error('Photo URL is required')
  }

  const photo: PhotoRecord = {
    id: createId(),
    name,
    sourceType: 'url',
    url,
    createdAt: Date.now(),
  }

  const db = await openPhotoDatabase()
  const transaction = db.transaction(PHOTO_STORE, 'readwrite')
  transaction.objectStore(PHOTO_STORE).add(photo)
  await transactionDone(transaction)

  return photo
}

export async function createLocalPhoto(input: { name: string; file: File }) {
  const name = input.name.trim()

  if (!name) {
    throw new Error('Photo name is required')
  }

  if (!input.file) {
    throw new Error('Photo file is required')
  }

  const blobRecord: PhotoBlobRecord = {
    id: createId(),
    blob: input.file,
    mimeType: input.file.type,
  }
  const photo: PhotoRecord = {
    id: createId(),
    name,
    sourceType: 'local',
    url: blobRecord.id,
    createdAt: Date.now(),
  }

  const db = await openPhotoDatabase()
  const transaction = db.transaction([BLOB_STORE, PHOTO_STORE], 'readwrite')
  transaction.objectStore(BLOB_STORE).add(blobRecord)
  transaction.objectStore(PHOTO_STORE).add(photo)
  await transactionDone(transaction)

  return photo
}

export async function listPhotosPage(input: { page: number; pageSize: number }): Promise<PhotoPage> {
  const page = Math.max(1, input.page)
  const pageSize = Math.max(1, input.pageSize)
  const db = await openPhotoDatabase()
  const transaction = db.transaction(PHOTO_STORE, 'readonly')
  const records = await requestToPromise<PhotoRecord[]>(
    transaction.objectStore(PHOTO_STORE).getAll(),
  )
  await transactionDone(transaction)

  const sorted = records.sort((a, b) => b.createdAt - a.createdAt)
  const start = (page - 1) * pageSize
  const items = sorted.slice(start, start + pageSize)

  return {
    items,
    hasMore: start + pageSize < sorted.length,
  }
}

export async function resolvePhotoImageSrc(photo: PhotoRecord): Promise<ResolvedPhotoSrc> {
  if (photo.sourceType === 'url') {
    return { src: photo.url }
  }

  const db = await openPhotoDatabase()
  const transaction = db.transaction(BLOB_STORE, 'readonly')
  const blobRecord = await requestToPromise<PhotoBlobRecord | undefined>(
    transaction.objectStore(BLOB_STORE).get(photo.url),
  )
  await transactionDone(transaction)

  if (!blobRecord) {
    throw new Error('Local image data was not found')
  }

  const objectUrl = URL.createObjectURL(blobRecord.blob)

  return {
    src: objectUrl,
    objectUrl,
  }
}

export async function deletePhoto(photo: PhotoRecord) {
  const db = await openPhotoDatabase()
  const storeNames = photo.sourceType === 'local' ? [PHOTO_STORE, BLOB_STORE] : [PHOTO_STORE]
  const transaction = db.transaction(storeNames, 'readwrite')

  transaction.objectStore(PHOTO_STORE).delete(photo.id)

  if (photo.sourceType === 'local') {
    transaction.objectStore(BLOB_STORE).delete(photo.url)
  }

  await transactionDone(transaction)
}

export function revokeResolvedPhoto(resolved: ResolvedPhotoSrc) {
  if (resolved.objectUrl) {
    URL.revokeObjectURL(resolved.objectUrl)
  }
}

export async function resetPhotoLibraryForTests() {
  if (dbPromise) {
    const db = await dbPromise
    db.close()
  }

  dbPromise = undefined

  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME)

    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error ?? new Error('Failed to delete test database'))
    request.onblocked = () => reject(new Error('Photo database reset was blocked'))
  })
}
