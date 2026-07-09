<script setup lang="ts">
import { ElMessage, type UploadFile } from 'element-plus'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import {
  createLocalPhotos,
  createUrlPhoto,
  createUrlPhotos,
  deletePhoto,
  exportPhotoLibraryBackup,
  importPhotoLibraryBackup,
  listPhotosPage,
  resolvePhotoImageSrc,
  revokeResolvedPhoto,
  type PhotoRecord,
  type ResolvedPhotoSrc,
} from '@/services/photoLibrary'

type CreateMode = 'url' | 'local' | 'minio'

interface PhotoCard {
  photo: PhotoRecord
  resolved?: ResolvedPhotoSrc
  imageError?: string
}

const PAGE_SIZE = 12
const DEFAULT_MINIO_API_BASE = 'https://minio-api.h5lego.cn'
const DEFAULT_MINIO_BUCKET = 'images'
const MINIO_SETTINGS_STORAGE_KEY = 'vue-pic-lib:minio-settings'

interface MinioObjectNameParseResult {
  valid: boolean
  names: string[]
}

const mode = ref<CreateMode>('url')
const name = ref('')
const imageUrl = ref('')
const minioApiBase = ref(DEFAULT_MINIO_API_BASE)
const minioBucket = ref(DEFAULT_MINIO_BUCKET)
const minioObjectNames = ref('')
const selectedFiles = ref<File[]>([])
const cards = ref<PhotoCard[]>([])
const page = ref(1)
const hasMore = ref(true)
const isLoading = ref(false)
const isSaving = ref(false)
const isExporting = ref(false)
const isImporting = ref(false)
const errorMessage = ref('')
const previewVisible = ref(false)
const previewInitialIndex = ref(0)
const drawerVisible = ref(false)
const uploadResetKey = ref(0)

const minioObjectNameTokens = computed(() =>
  minioObjectNames.value
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean),
)
const minioObjectNameParseResult = computed(() => parseMinioObjectNameTokens(minioObjectNameTokens.value))
const minioInvalidTokens = computed(() => minioObjectNameParseResult.value.invalidTokens)

const canSubmit = computed(() => {
  if (mode.value === 'url') return Boolean(imageUrl.value.trim())
  if (mode.value === 'minio') {
    return (
      Boolean(minioBucket.value.trim()) &&
      minioObjectNameParseResult.value.names.length > 0 &&
      minioInvalidTokens.value.length === 0
    )
  }
  if (!name.value.trim()) return false
  return selectedFiles.value.length > 0
})

const minioObjectCount = computed(() => minioObjectNameParseResult.value.names.length)
const minioPreviewUrls = computed(() => {
  const apiBase = minioApiBase.value.trim()
  const bucket = minioBucket.value.trim()

  if (!apiBase || !bucket) {
    return []
  }

  return minioObjectNameParseResult.value.names
    .slice(0, 3)
    .map((objectName) => buildMinioObjectUrl(apiBase, bucket, objectName))
})
const minioRemainingPreviewCount = computed(() => Math.max(0, minioObjectCount.value - 3))

function parseMinioObjectNames() {
  return minioObjectNameParseResult.value.names
}

function parseMinioObjectNameTokens(tokens: string[]) {
  const names: string[] = []
  const invalidTokens: string[] = []

  for (const token of tokens) {
    const parsed = expandMinioObjectNameToken(token)

    if (parsed.valid) {
      names.push(...parsed.names)
    } else {
      invalidTokens.push(token)
    }
  }

  return { names, invalidTokens }
}

function buildMinioObjectUrl(apiBase: string, bucket: string, objectName: string) {
  return `${apiBase.replace(/\/+$/, '')}/${bucket.replace(/^\/+|\/+$/g, '')}/${objectName}`
}

function expandMinioObjectNameToken(token: string): MinioObjectNameParseResult {
  const rangeMatch = token.match(/^(.*?)(\d+)~(\d+)(?::(\d+))?(\.[^/.\s]+)$/)

  if (!token.includes('~')) {
    return { valid: true as const, names: [token] }
  }

  if (!rangeMatch) {
    return { valid: false as const, names: [] }
  }

  const [, prefix, startRaw, endRaw, stepRaw, extension] = rangeMatch

  if (!startRaw || !endRaw || !extension) {
    return { valid: false as const, names: [] }
  }

  const start = Number(startRaw)
  const end = Number(endRaw)
  const stepValue = stepRaw ? Number(stepRaw) : 1

  if (!Number.isInteger(start) || !Number.isInteger(end) || !Number.isInteger(stepValue)) {
    return { valid: false as const, names: [] }
  }

  if (stepValue <= 0) {
    return { valid: false as const, names: [] }
  }

  const step = start <= end ? stepValue : -stepValue
  const width = Math.max(startRaw.length, endRaw.length)
  const expanded: string[] = []

  for (let value = start; step > 0 ? value <= end : value >= end; value += step) {
    expanded.push(`${prefix}${String(value).padStart(width, '0')}${extension}`)
  }

  return { valid: true as const, names: expanded }
}

function loadMinioSettings() {
  const stored = window.localStorage.getItem(MINIO_SETTINGS_STORAGE_KEY)

  if (!stored) {
    return
  }

  try {
    const parsed = JSON.parse(stored) as Partial<{ apiBase: string; bucket: string }>

    if (typeof parsed.apiBase === 'string' && parsed.apiBase.trim()) {
      minioApiBase.value = parsed.apiBase
    }

    if (typeof parsed.bucket === 'string' && parsed.bucket.trim()) {
      minioBucket.value = parsed.bucket
    }
  } catch {
    window.localStorage.removeItem(MINIO_SETTINGS_STORAGE_KEY)
  }
}

const previewCards = computed(() =>
  cards.value.filter((card) => card.resolved?.src && !card.imageError),
)

const previewUrls = computed(() => previewCards.value.map((card) => card.resolved?.src ?? ''))

function openDrawer() {
  drawerVisible.value = true
}

function closeDrawer() {
  drawerVisible.value = false
}

function clearResolvedCards() {
  for (const card of cards.value) {
    if (card.resolved) {
      revokeResolvedPhoto(card.resolved)
    }
  }
}

async function resolveCards(photos: PhotoRecord[]) {
  return Promise.all(
    photos.map(async (photo) => {
      const card: PhotoCard = { photo }

      try {
        card.resolved = await resolvePhotoImageSrc(photo)
      } catch (error) {
        card.imageError = error instanceof Error ? error.message : '图片加载失败'
      }

      return card
    }),
  )
}

async function loadPage(nextPage: number) {
  if (isLoading.value || (!hasMore.value && nextPage !== 1)) return

  isLoading.value = true
  errorMessage.value = ''

  try {
    const result = await listPhotosPage({ page: nextPage, pageSize: PAGE_SIZE })
    const nextCards = await resolveCards(result.items)

    if (nextPage === 1) {
      closePreview()
      clearResolvedCards()
      cards.value = nextCards
    } else {
      cards.value = [...cards.value, ...nextCards]
    }

    page.value = nextPage
    hasMore.value = result.hasMore
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '读取图片记录失败'
    ElMessage.error(errorMessage.value)
  } finally {
    isLoading.value = false
  }
}

async function refreshWall() {
  hasMore.value = true
  await loadPage(1)
}

function resetCreateForm() {
  name.value = ''
  imageUrl.value = ''
  minioObjectNames.value = ''
  selectedFiles.value = []
  uploadResetKey.value += 1
}

async function submitPhoto() {
  if (!canSubmit.value || isSaving.value) return

  isSaving.value = true
  errorMessage.value = ''

  try {
    if (mode.value === 'url') {
      await createUrlPhoto({ name: name.value, url: imageUrl.value })
    } else if (mode.value === 'minio') {
      const apiBase = minioApiBase.value.trim()
      const bucket = minioBucket.value.trim()
      const objectNames = parseMinioObjectNames()

      if (minioInvalidTokens.value.length > 0) {
        throw new Error(`以下范围语法无效：${minioInvalidTokens.value.join(', ')}`)
      }

      await createUrlPhotos(
        objectNames.map((objectName) => ({
          name: objectName,
          url: buildMinioObjectUrl(apiBase, bucket, objectName),
        })),
      )
    } else {
      await createLocalPhotos({ namePrefix: name.value, files: selectedFiles.value })
    }

    resetCreateForm()
    ElMessage.success('图片已保存')
    await refreshWall()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '新增图片失败'
    ElMessage.error(errorMessage.value)
  } finally {
    isSaving.value = false
  }
}

function syncSelectedFiles(uploadFiles: UploadFile[]) {
  const nextFiles: File[] = []

  for (const file of uploadFiles) {
    if (file.raw) {
      nextFiles.push(file.raw)
    }
  }

  selectedFiles.value = nextFiles
}

function handleUploadChange(_uploadFile: UploadFile, uploadFiles: UploadFile[]) {
  syncSelectedFiles(uploadFiles)
}

function handleUploadRemove(_uploadFile: UploadFile, uploadFiles: UploadFile[]) {
  syncSelectedFiles(uploadFiles)
}

function readFileAsText(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()

    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('备份文件读取失败'))
        return
      }

      resolve(reader.result)
    }
    reader.onerror = () => reject(reader.error ?? new Error('备份文件读取失败'))
    reader.readAsText(file)
  })
}

async function exportBackup() {
  if (isExporting.value) return

  isExporting.value = true
  errorMessage.value = ''

  try {
    const backup = await exportPhotoLibraryBackup()
    const content = JSON.stringify(backup, null, 2)
    const blob = new Blob([content], { type: 'application/json' })
    const objectUrl = URL.createObjectURL(blob)
    const link = document.createElement('a')

    link.href = objectUrl
    link.download = `vue-pic-lib-backup-${backup.exportedAt}.json`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(objectUrl)
    ElMessage.success('备份已导出')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '导出备份失败'
    ElMessage.error(errorMessage.value)
  } finally {
    isExporting.value = false
  }
}

async function handleBackupImport(uploadFile: UploadFile) {
  if (!uploadFile.raw || isImporting.value) return

  isImporting.value = true
  errorMessage.value = ''

  try {
    const content = await readFileAsText(uploadFile.raw)
    const backup = JSON.parse(content) as unknown

    await importPhotoLibraryBackup(backup)
    await refreshWall()
    ElMessage.success('备份已导入')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '导入备份失败'
    ElMessage.error(errorMessage.value)
  } finally {
    isImporting.value = false
  }
}

async function removePhoto(card: PhotoCard) {
  errorMessage.value = ''

  try {
    await deletePhoto(card.photo)

    if (card.resolved) {
      revokeResolvedPhoto(card.resolved)
    }

    cards.value = cards.value.filter((item) => item.photo.id !== card.photo.id)
    closePreview()
    ElMessage.success('图片已删除')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '删除图片失败'
    ElMessage.error(errorMessage.value)
  }
}

function openPreview(card: PhotoCard) {
  const index = previewCards.value.findIndex((item) => item.photo.id === card.photo.id)

  if (index === -1) return

  previewInitialIndex.value = index
  previewVisible.value = true
}

function closePreview() {
  previewVisible.value = false
}

function handleScroll() {
  const distanceToBottom =
    document.documentElement.scrollHeight - (window.scrollY + window.innerHeight)

  if (distanceToBottom < 240) {
    void loadPage(page.value + 1)
  }
}

onMounted(() => {
  loadMinioSettings()
  void refreshWall()
  window.addEventListener('scroll', handleScroll, { passive: true })
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', handleScroll)
  clearResolvedCards()
})

watch([minioApiBase, minioBucket], ([apiBase, bucket]) => {
  window.localStorage.setItem(
    MINIO_SETTINGS_STORAGE_KEY,
    JSON.stringify({
      apiBase,
      bucket,
    }),
  )
})

defineExpose({
  handleUploadChange,
  minioApiBase,
  minioBucket,
  minioObjectNames,
  mode,
  name,
  submitPhoto,
})
</script>

<template>
  <main class="photo-page">
    <section class="wall-section" aria-label="图片墙">
      <ElEmpty
        v-if="cards.length === 0 && !isLoading"
        class="empty-state"
        description="点击右下角按钮，添加图片链接、批量上传本地图片，或从 MinIO 批量生成图片记录。"
      />

      <div v-else class="masonry-wall">
        <ElCard v-for="card in cards" :key="card.photo.id" class="photo-card" shadow="hover">
          <button
            v-if="card.resolved && !card.imageError"
            class="image-button"
            type="button"
            data-test="preview-image"
            @click="openPreview(card)"
          >
            <img
              :src="card.resolved.src"
              :alt="card.photo.name"
              loading="lazy"
              @error="card.imageError = '图片加载失败'"
            />
          </button>
          <div v-else class="image-fallback">
            {{ card.imageError || '图片不可用' }}
          </div>

          <div class="card-body">
            <div>
              <h2>{{ card.photo.name }}</h2>
              <ElTag :type="card.photo.sourceType === 'url' ? 'success' : 'warning'" effect="light">
                {{ card.photo.sourceType === 'url' ? '链接图片' : '本地图片' }}
              </ElTag>
            </div>
            <ElButton type="danger" plain size="small" @click="removePhoto(card)">删除</ElButton>
          </div>
        </ElCard>
      </div>

      <div class="load-state">
        <ElText v-if="isLoading" type="info">正在加载...</ElText>
        <ElText v-else-if="cards.length > 0 && !hasMore" type="info">已经到底了</ElText>
      </div>
    </section>

    <ElButton
      class="floating-trigger"
      type="primary"
      circle
      data-test="open-drawer"
      @click="openDrawer"
    >
      管理
    </ElButton>

    <ElDrawer
      v-model="drawerVisible"
      class="control-drawer"
      title="图片管理"
      size="min(440px, 100vw)"
      @close="closeDrawer"
    >
      <div class="drawer-body">
        <section class="drawer-section">
          <div class="section-heading">
            <p class="eyebrow">Create</p>
            <h2>新增图片</h2>
            <p>支持单张链接、本地批量上传，以及按 MinIO 对象名批量生成链接记录。</p>
          </div>

          <ElForm label-position="top" @submit.prevent="submitPhoto">
            <ElFormItem label="新增模式">
              <ElRadioGroup v-model="mode">
                <ElRadioButton data-test="mode-url" label="url">图片链接</ElRadioButton>
                <ElRadioButton data-test="mode-local" label="local">本地上传</ElRadioButton>
                <ElRadioButton data-test="mode-minio" label="minio">MinIO</ElRadioButton>
              </ElRadioGroup>
            </ElFormItem>

            <ElFormItem v-if="mode !== 'minio'" :label="mode === 'url' ? '图片名称' : '图片名称前缀'">
              <ElInput
                v-model="name"
                data-test="name-input"
                :placeholder="mode === 'url' ? '例如：秋日街角' : '例如：旅行记忆'"
                clearable
              />
            </ElFormItem>

            <ElFormItem v-if="mode === 'url'" label="图片 URL">
              <ElInput
                v-model="imageUrl"
                placeholder="https://example.com/photo.jpg"
                clearable
              />
            </ElFormItem>

            <template v-else-if="mode === 'minio'">
              <ElFormItem label="MinIO API 地址">
                <ElInput
                  v-model="minioApiBase"
                  data-test="minio-api-input"
                  placeholder="https://minio-api.h5lego.cn"
                  clearable
                />
              </ElFormItem>

              <ElFormItem label="Bucket 名称">
                <ElInput
                  v-model="minioBucket"
                  data-test="minio-bucket-input"
                  placeholder="images"
                  clearable
                />
              </ElFormItem>

              <ElFormItem label="图片名称（逗号分割）">
                <ElInput
                  v-model="minioObjectNames"
                  data-test="minio-objects-input"
                  type="textarea"
                  :rows="4"
                  placeholder="cover.jpg, nested/banner.png, 1~100.png, 10~50.jpg"
                />
                <p class="upload-tip">
                  支持逗号、换行和范围语法，例：`1~100.png`、`1~100:2.png`。
                  当前将生成 {{ minioObjectCount }} 条图片记录。
                </p>
                <p v-if="minioInvalidTokens.length > 0" class="upload-tip form-warning">
                  以下范围语法无效：{{ minioInvalidTokens.join(', ') }}
                </p>
                <div v-if="minioPreviewUrls.length > 0" class="minio-preview">
                  <p class="upload-tip">预览前 {{ minioPreviewUrls.length }} 条链接：</p>
                  <ul class="minio-preview-list">
                    <li v-for="previewUrl in minioPreviewUrls" :key="previewUrl">
                      {{ previewUrl }}
                    </li>
                  </ul>
                  <p v-if="minioRemainingPreviewCount > 0" class="upload-tip">
                    还有 {{ minioRemainingPreviewCount }} 条未展示。
                  </p>
                </div>
              </ElFormItem>
            </template>

            <ElFormItem v-else label="选择图片">
              <ElUpload
                :key="uploadResetKey"
                accept="image/*"
                :auto-upload="false"
                multiple
                :show-file-list="true"
                @change="handleUploadChange"
                @remove="handleUploadRemove"
              >
                <ElButton>选择本地图片</ElButton>
              </ElUpload>
              <p class="upload-tip">
                将按照 {{ name || '名称前缀' }}-1、{{ name || '名称前缀' }}-2 的格式保存。
              </p>
            </ElFormItem>

            <ElButton
              class="submit-button"
              type="primary"
              native-type="submit"
              data-test="submit-photo"
              :disabled="!canSubmit"
              :loading="isSaving"
            >
              新增图片
            </ElButton>

            <ElAlert
              v-if="errorMessage"
              class="form-error"
              type="error"
              :title="errorMessage"
              show-icon
              :closable="false"
            />
          </ElForm>
        </section>

        <section class="drawer-section">
          <div class="section-heading">
            <p class="eyebrow">Backup</p>
            <h2>数据管理</h2>
            <p>导出会包含链接记录和本地图片 Blob 数据，导入后会刷新整面照片墙。</p>
          </div>

          <div class="backup-actions">
            <ElButton :loading="isExporting" @click="exportBackup">导出备份</ElButton>
            <ElUpload
              accept="application/json,.json"
              :auto-upload="false"
              :show-file-list="false"
              @change="handleBackupImport"
            >
              <ElButton :loading="isImporting" type="warning" plain>导入备份</ElButton>
            </ElUpload>
          </div>
        </section>
      </div>
    </ElDrawer>

    <ElImageViewer
      v-if="previewVisible"
      :url-list="previewUrls"
      :initial-index="previewInitialIndex"
      @close="closePreview"
    />
  </main>
</template>

<style scoped>
.photo-page {
  min-height: 100vh;
  padding: 22px 22px 84px;
}

.wall-section {
  min-height: calc(100vh - 106px);
}

.masonry-wall {
  column-count: 4;
  column-gap: 22px;
}

.photo-card {
  display: inline-block;
  width: 100%;
  margin: 0 0 22px;
  overflow: hidden;
  border: 1px solid var(--color-border);
  border-radius: 28px;
  background: rgba(255, 255, 255, 0.82);
  box-shadow: 0 24px 70px rgba(37, 31, 21, 0.12);
  backdrop-filter: blur(18px);
  break-inside: avoid;
}

.photo-card :deep(.el-card__body) {
  padding: 0;
}

.image-button {
  display: block;
  width: 100%;
  min-height: 170px;
  padding: 0;
  border: 0;
  cursor: zoom-in;
  background: #e7dcc9;
}

.image-button img {
  display: block;
  width: 100%;
  height: auto;
}

.image-fallback {
  display: grid;
  min-height: 220px;
  place-items: center;
  padding: 24px;
  color: var(--color-muted);
  text-align: center;
  background: #e7dcc9;
}

.card-body {
  display: flex;
  gap: 16px;
  align-items: center;
  justify-content: space-between;
  padding: 16px;
}

.card-body h2 {
  margin: 0 0 8px;
  color: var(--color-heading);
  font-size: 1.02rem;
  font-weight: 900;
}

.load-state {
  min-height: 48px;
  padding: 20px 0 0;
  text-align: center;
}

.empty-state {
  min-height: calc(100vh - 180px);
  border: 1px solid var(--color-border);
  border-radius: 28px;
  background: rgba(255, 255, 255, 0.72);
}

.floating-trigger {
  position: fixed;
  right: 24px;
  bottom: 28px;
  z-index: 20;
  width: 64px;
  height: 64px;
  border: 0;
  border-radius: 999px;
  box-shadow: 0 18px 38px rgba(26, 33, 24, 0.24);
}

.control-drawer :deep(.el-drawer__header) {
  margin-bottom: 0;
  padding-bottom: 0;
}

.drawer-body {
  display: grid;
  gap: 22px;
}

.drawer-section {
  padding: 20px;
  border: 1px solid rgba(177, 150, 110, 0.2);
  border-radius: 24px;
  background:
    radial-gradient(circle at top left, rgba(250, 204, 21, 0.12), transparent 34%),
    rgba(255, 250, 243, 0.82);
}

.section-heading {
  margin-bottom: 18px;
}

.section-heading h2 {
  margin: 6px 0 10px;
  color: var(--color-heading);
  font-size: 1.2rem;
}

.section-heading p:last-child {
  margin: 0;
  color: var(--color-muted);
  line-height: 1.6;
}

.eyebrow {
  margin: 0;
  color: var(--color-accent);
  font-size: 0.78rem;
  font-weight: 800;
  letter-spacing: 0.18em;
  text-transform: uppercase;
}

.submit-button {
  width: 100%;
}

.form-error {
  margin-top: 16px;
}

.upload-tip {
  margin: 12px 0 0;
  color: var(--color-muted);
  font-size: 0.9rem;
}

.backup-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

@media (max-width: 980px) {
  .masonry-wall {
    column-count: 3;
  }
}

@media (max-width: 680px) {
  .photo-page {
    padding: 16px 16px 88px;
  }

  .masonry-wall {
    column-count: 1;
  }

  .photo-card,
  .empty-state,
  .drawer-section {
    border-radius: 22px;
  }

  .floating-trigger {
    right: 16px;
    bottom: 20px;
  }
}
</style>
