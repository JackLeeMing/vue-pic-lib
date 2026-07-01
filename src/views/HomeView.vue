<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ElMessage, type UploadFile } from 'element-plus'

import {
  createLocalPhoto,
  createUrlPhoto,
  deletePhoto,
  exportPhotoLibraryBackup,
  importPhotoLibraryBackup,
  listPhotosPage,
  resolvePhotoImageSrc,
  revokeResolvedPhoto,
  type PhotoRecord,
  type ResolvedPhotoSrc,
} from '@/services/photoLibrary'

type CreateMode = 'url' | 'local'

interface PhotoCard {
  photo: PhotoRecord
  resolved?: ResolvedPhotoSrc
  imageError?: string
}

const PAGE_SIZE = 12

const mode = ref<CreateMode>('url')
const name = ref('')
const imageUrl = ref('')
const selectedFile = ref<File | undefined>()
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

const canSubmit = computed(() => {
  if (!name.value.trim()) return false
  if (mode.value === 'url') return Boolean(imageUrl.value.trim())
  return Boolean(selectedFile.value)
})

const previewCards = computed(() =>
  cards.value.filter((card) => card.resolved?.src && !card.imageError),
)

const previewUrls = computed(() => previewCards.value.map((card) => card.resolved?.src ?? ''))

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

async function submitPhoto() {
  if (!canSubmit.value || isSaving.value) return

  isSaving.value = true
  errorMessage.value = ''

  try {
    if (mode.value === 'url') {
      await createUrlPhoto({ name: name.value, url: imageUrl.value })
      imageUrl.value = ''
    } else if (selectedFile.value) {
      await createLocalPhoto({ name: name.value, file: selectedFile.value })
      selectedFile.value = undefined
    }

    name.value = ''
    ElMessage.success('图片已保存')
    await refreshWall()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '新增图片失败'
    ElMessage.error(errorMessage.value)
  } finally {
    isSaving.value = false
  }
}

function handleUploadChange(uploadFile: UploadFile) {
  selectedFile.value = uploadFile.raw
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
  void refreshWall()
  window.addEventListener('scroll', handleScroll, { passive: true })
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', handleScroll)
  clearResolvedCards()
})
</script>

<template>
  <main class="photo-page">
    <section class="hero-panel">
      <ElCard class="hero-copy" shadow="never">
        <p class="eyebrow">IndexedDB Photo Wall</p>
        <h1>照片墙</h1>
        <p class="subtitle">支持图片链接和本地上传，两类图片记录都保存在浏览器 IndexedDB 中。</p>
      </ElCard>

      <ElCard class="create-card" shadow="never">
        <ElForm label-position="top" @submit.prevent="submitPhoto">
          <ElFormItem label="新增模式">
            <ElRadioGroup v-model="mode">
              <ElRadioButton label="url">图片链接</ElRadioButton>
              <ElRadioButton label="local">本地上传</ElRadioButton>
            </ElRadioGroup>
          </ElFormItem>

          <ElFormItem label="图片名称">
            <ElInput v-model="name" placeholder="例如：秋日街角" clearable />
          </ElFormItem>

          <ElFormItem v-if="mode === 'url'" label="图片 URL">
            <ElInput v-model="imageUrl" placeholder="https://example.com/photo.jpg" clearable />
          </ElFormItem>

          <ElFormItem v-else label="选择图片">
            <ElUpload
              accept="image/*"
              :auto-upload="false"
              :limit="1"
              :show-file-list="Boolean(selectedFile)"
              @change="handleUploadChange"
            >
              <ElButton>选择本地图片</ElButton>
            </ElUpload>
          </ElFormItem>

          <ElButton
            class="submit-button"
            type="primary"
            native-type="submit"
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

        <div class="backup-tools">
          <div>
            <h2>数据管理</h2>
            <p>导出会包含链接图片记录和本地上传图片的完整 Blob 数据。</p>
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
        </div>
      </ElCard>
    </section>

    <section class="wall-section" aria-label="图片墙">
      <ElEmpty
        v-if="cards.length === 0 && !isLoading"
        class="empty-state"
        description="先在上方添加一个图片链接，或上传一张本地图片。"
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
  width: min(1180px, calc(100vw - 32px));
  margin: 0 auto;
  padding: 48px 0 72px;
}

.hero-panel {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 420px;
  gap: 28px;
  align-items: stretch;
  margin-bottom: 34px;
}

.hero-copy,
.create-card,
.photo-card {
  border: 1px solid var(--color-border);
  border-radius: 28px;
  background: rgba(255, 255, 255, 0.82);
  box-shadow: 0 24px 70px rgba(37, 31, 21, 0.12);
  backdrop-filter: blur(18px);
}

.hero-copy {
  min-height: 280px;
  background:
    radial-gradient(circle at 18% 10%, rgba(250, 204, 21, 0.32), transparent 34%),
    linear-gradient(135deg, rgba(255, 255, 255, 0.92), rgba(255, 246, 223, 0.72));
}

.hero-copy :deep(.el-card__body) {
  padding: 42px;
}

.eyebrow {
  margin-bottom: 18px;
  color: var(--color-accent);
  font-size: 0.78rem;
  font-weight: 800;
  letter-spacing: 0.18em;
  text-transform: uppercase;
}

h1 {
  margin: 0;
  color: var(--color-heading);
  font-family: Georgia, 'Times New Roman', serif;
  font-size: clamp(3.4rem, 8vw, 7.5rem);
  font-weight: 700;
  line-height: 0.88;
}

.subtitle {
  max-width: 560px;
  margin-top: 24px;
  color: var(--color-muted);
  font-size: 1.08rem;
}

.create-card :deep(.el-card__body) {
  padding: 24px;
}

.create-card :deep(.el-form-item__label) {
  color: var(--color-heading);
  font-weight: 800;
}

.create-card :deep(.el-radio-group) {
  display: grid;
  grid-template-columns: 1fr 1fr;
  width: 100%;
}

.create-card :deep(.el-radio-button__inner) {
  width: 100%;
}

.submit-button {
  width: 100%;
}

.form-error {
  margin-top: 16px;
}

.backup-tools {
  display: grid;
  gap: 14px;
  margin-top: 22px;
  padding-top: 20px;
  border-top: 1px solid var(--color-border);
}

.backup-tools h2 {
  margin: 0 0 6px;
  color: var(--color-heading);
  font-size: 1rem;
  font-weight: 900;
}

.backup-tools p {
  margin: 0;
  color: var(--color-muted);
  font-size: 0.9rem;
}

.backup-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.wall-section {
  min-height: 320px;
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

.empty-state {
  padding: 42px;
  border: 1px solid var(--color-border);
  border-radius: 28px;
  background: rgba(255, 255, 255, 0.72);
}

.load-state {
  min-height: 38px;
  padding: 18px;
  text-align: center;
}

@media (max-width: 980px) {
  .hero-panel {
    grid-template-columns: 1fr;
  }

  .masonry-wall {
    column-count: 3;
  }
}

@media (max-width: 680px) {
  .photo-page {
    width: min(100vw - 20px, 460px);
    padding-top: 18px;
  }

  .hero-copy,
  .create-card,
  .empty-state {
    border-radius: 22px;
  }

  .hero-copy :deep(.el-card__body),
  .create-card :deep(.el-card__body) {
    padding: 22px;
  }

  .masonry-wall {
    column-count: 1;
  }
}
</style>
