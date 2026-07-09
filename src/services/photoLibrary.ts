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

export interface BackupBlobRecord {
  id: string
  mimeType: string
  dataBase64: string
}

export interface PhotoLibraryBackup {
  version: 1
  exportedAt: number
  photos: PhotoRecord[]
  blobs: BackupBlobRecord[]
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

async function getAllPhotos() {
  const db = await openPhotoDatabase()
  const transaction = db.transaction(PHOTO_STORE, 'readonly')
  const records = await requestToPromise<PhotoRecord[]>(
    transaction.objectStore(PHOTO_STORE).getAll(),
  )
  await transactionDone(transaction)

  return records
}

async function blobToBase64(blob: Blob) {
  if (typeof blob.arrayBuffer === 'function') {
    const buffer = await blob.arrayBuffer()
    const bytes = new Uint8Array(buffer)
    let binary = ''

    for (const byte of bytes) {
      binary += String.fromCharCode(byte)
    }

    return btoa(binary)
  }

  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()

    reader.onload = () => {
      const result = reader.result

      if (typeof result !== 'string') {
        reject(new Error('Failed to read blob data'))
        return
      }

      const separator = result.indexOf(',')
      resolve(separator >= 0 ? result.slice(separator + 1) : result)
    }
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read blob data'))
    reader.readAsDataURL(blob)
  })
}

function base64ToBlob(dataBase64: string, mimeType: string) {
  const binary = atob(dataBase64)
  const bytes = new Uint8Array(binary.length)

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }

  return new Blob([bytes], { type: mimeType })
}

function assertPhotoRecord(value: unknown): asserts value is PhotoRecord {
  if (!value || typeof value !== 'object') {
    throw new Error('Invalid backup photo record')
  }

  const photo = value as Partial<PhotoRecord>

  if (
    typeof photo.id !== 'string' ||
    typeof photo.name !== 'string' ||
    (photo.sourceType !== 'url' && photo.sourceType !== 'local') ||
    typeof photo.url !== 'string' ||
    typeof photo.createdAt !== 'number'
  ) {
    throw new Error('Invalid backup photo record')
  }
}

function assertBackupBlobRecord(value: unknown): asserts value is BackupBlobRecord {
  if (!value || typeof value !== 'object') {
    throw new Error('Invalid backup blob record')
  }

  const blob = value as Partial<BackupBlobRecord>

  if (
    typeof blob.id !== 'string' ||
    typeof blob.mimeType !== 'string' ||
    typeof blob.dataBase64 !== 'string'
  ) {
    throw new Error('Invalid backup blob record')
  }
}

function assertPhotoLibraryBackup(value: unknown): asserts value is PhotoLibraryBackup {
  if (!value || typeof value !== 'object') {
    throw new Error('Invalid backup file')
  }

  const backup = value as Partial<PhotoLibraryBackup>

  if (backup.version !== 1 || !Array.isArray(backup.photos) || !Array.isArray(backup.blobs)) {
    throw new Error('Unsupported backup file')
  }

  for (const photo of backup.photos) {
    assertPhotoRecord(photo)
  }

  for (const blob of backup.blobs) {
    assertBackupBlobRecord(blob)
  }

  const blobIds = new Set(backup.blobs.map((blob) => blob.id))
  const missingLocalBlob = backup.photos.find(
    (photo) => photo.sourceType === 'local' && !blobIds.has(photo.url),
  )

  if (missingLocalBlob) {
    throw new Error(`Missing local image data for ${missingLocalBlob.name}`)
  }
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

export async function createUrlPhotos(input: Array<{ name: string; url: string }>) {
  if (!input.length) {
    throw new Error('At least one photo URL is required')
  }

  const photos = input.map((item, index) => {
    const name = item.name.trim()
    const url = item.url.trim()

    if (!name) {
      throw new Error('Photo name is required')
    }

    if (!url) {
      throw new Error('Photo URL is required')
    }

    return {
      id: createId(),
      name,
      sourceType: 'url' as const,
      url,
      createdAt: Date.now() + index,
    } satisfies PhotoRecord
  })

  const db = await openPhotoDatabase()
  const transaction = db.transaction(PHOTO_STORE, 'readwrite')
  const photoStore = transaction.objectStore(PHOTO_STORE)

  for (const photo of photos) {
    photoStore.add(photo)
  }

  await transactionDone(transaction)

  return photos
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
    blob: new Blob([input.file], { type: input.file.type }),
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

export async function createLocalPhotos(input: { namePrefix: string; files: File[] }) {
  const namePrefix = input.namePrefix.trim()

  if (!namePrefix) {
    throw new Error('Photo name prefix is required')
  }

  if (!input.files.length) {
    throw new Error('At least one photo file is required')
  }

  const db = await openPhotoDatabase()
  const transaction = db.transaction([BLOB_STORE, PHOTO_STORE], 'readwrite')
  const blobStore = transaction.objectStore(BLOB_STORE)
  const photoStore = transaction.objectStore(PHOTO_STORE)

  const photos = input.files.map((file, index) => {
    const blobRecord: PhotoBlobRecord = {
      id: createId(),
      blob: new Blob([file], { type: file.type }),
      mimeType: file.type,
    }
    const photo: PhotoRecord = {
      id: createId(),
      name: `${namePrefix}-${index + 1}`,
      sourceType: 'local',
      url: blobRecord.id,
      createdAt: Date.now() + index,
    }

    blobStore.add(blobRecord)
    photoStore.add(photo)

    return photo
  })

  await transactionDone(transaction)

  return photos
}

export async function listPhotosPage(input: { page: number; pageSize: number }): Promise<PhotoPage> {
  const page = Math.max(1, input.page)
  const pageSize = Math.max(1, input.pageSize)
  const records = await getAllPhotos()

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

export async function exportPhotoLibraryBackup(): Promise<PhotoLibraryBackup> {
  const photos = await getAllPhotos()
  const localPhotos = photos.filter((photo) => photo.sourceType === 'local')
  const db = await openPhotoDatabase()
  const transaction = db.transaction(BLOB_STORE, 'readonly')
  const blobStore = transaction.objectStore(BLOB_STORE)
  const blobRecords: PhotoBlobRecord[] = []

  for (const photo of localPhotos) {
    const blobRecord = await requestToPromise<PhotoBlobRecord | undefined>(
      blobStore.get(photo.url),
    )

    if (!blobRecord) {
      throw new Error(`Missing local image data for ${photo.name}`)
    }

    blobRecords.push(blobRecord)
  }

  await transactionDone(transaction)

  const blobs = await Promise.all(
    blobRecords.map(async (blobRecord) => ({
      id: blobRecord.id,
      mimeType: blobRecord.mimeType,
      dataBase64: await blobToBase64(blobRecord.blob),
    })),
  )

  return {
    version: 1,
    exportedAt: Date.now(),
    photos,
    blobs,
  }
}

export async function importPhotoLibraryBackup(input: unknown) {
  assertPhotoLibraryBackup(input)

  const db = await openPhotoDatabase()
  const transaction = db.transaction([BLOB_STORE, PHOTO_STORE], 'readwrite')
  const blobStore = transaction.objectStore(BLOB_STORE)
  const photoStore = transaction.objectStore(PHOTO_STORE)

  for (const blob of input.blobs) {
    blobStore.put({
      id: blob.id,
      mimeType: blob.mimeType,
      blob: base64ToBlob(blob.dataBase64, blob.mimeType),
    } satisfies PhotoBlobRecord)
  }

  for (const photo of input.photos) {
    photoStore.put(photo)
  }

  await transactionDone(transaction)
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
