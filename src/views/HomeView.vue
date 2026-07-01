<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import {
  createLocalPhoto,
  createUrlPhoto,
  deletePhoto,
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
const errorMessage = ref('')

const canSubmit = computed(() => {
  if (!name.value.trim()) return false
  if (mode.value === 'url') return Boolean(imageUrl.value.trim())
  return Boolean(selectedFile.value)
})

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
      clearResolvedCards()
      cards.value = nextCards
    } else {
      cards.value = [...cards.value, ...nextCards]
    }

    page.value = nextPage
    hasMore.value = result.hasMore
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '读取图片记录失败'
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
    await refreshWall()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '新增图片失败'
  } finally {
    isSaving.value = false
  }
}

function handleFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  selectedFile.value = input.files?.[0]
}

async function removePhoto(card: PhotoCard) {
  errorMessage.value = ''

  try {
    await deletePhoto(card.photo)

    if (card.resolved) {
      revokeResolvedPhoto(card.resolved)
    }

    cards.value = cards.value.filter((item) => item.photo.id !== card.photo.id)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '删除图片失败'
  }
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
      <div class="hero-copy">
        <p class="eyebrow">IndexedDB Photo Wall</p>
        <h1>照片墙</h1>
        <p class="subtitle">支持图片链接和本地上传，两类图片记录都保存在浏览器 IndexedDB 中。</p>
      </div>

      <form class="create-card" @submit.prevent="submitPhoto">
        <div class="mode-tabs" aria-label="新增图片模式">
          <button
            type="button"
            :class="{ active: mode === 'url' }"
            @click="mode = 'url'"
          >
            图片链接
          </button>
          <button
            type="button"
            :class="{ active: mode === 'local' }"
            @click="mode = 'local'"
          >
            本地上传
          </button>
        </div>

        <label>
          图片名称
          <input v-model="name" type="text" placeholder="例如：秋日街角" />
        </label>

        <label v-if="mode === 'url'">
          图片 URL
          <input v-model="imageUrl" type="url" placeholder="https://example.com/photo.jpg" />
        </label>

        <label v-else>
          选择图片
          <input type="file" accept="image/*" @change="handleFileChange" />
        </label>

        <button class="submit-button" type="submit" :disabled="!canSubmit || isSaving">
          {{ isSaving ? '保存中...' : '新增图片' }}
        </button>

        <p v-if="errorMessage" class="form-error">{{ errorMessage }}</p>
      </form>
    </section>

    <section class="wall-section" aria-label="图片墙">
      <div v-if="cards.length === 0 && !isLoading" class="empty-state">
        <h2>还没有图片</h2>
        <p>先在上方添加一个图片链接，或上传一张本地图片。</p>
      </div>

      <div v-else class="masonry-wall">
        <article v-for="card in cards" :key="card.photo.id" class="photo-card">
          <div class="image-frame">
            <img
              v-if="card.resolved && !card.imageError"
              :src="card.resolved.src"
              :alt="card.photo.name"
              loading="lazy"
              @error="card.imageError = '图片加载失败'"
            />
            <div v-else class="image-fallback">
              {{ card.imageError || '图片不可用' }}
            </div>
          </div>

          <div class="card-body">
            <div>
              <h2>{{ card.photo.name }}</h2>
              <p>{{ card.photo.sourceType === 'url' ? '链接图片' : '本地图片' }}</p>
            </div>
            <button type="button" @click="removePhoto(card)">删除</button>
          </div>
        </article>
      </div>

      <p v-if="isLoading" class="load-state">正在加载...</p>
      <p v-else-if="cards.length > 0 && !hasMore" class="load-state">已经到底了</p>
    </section>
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
.empty-state,
.photo-card {
  border: 1px solid var(--color-border);
  border-radius: 28px;
  background: rgba(255, 255, 255, 0.82);
  box-shadow: 0 24px 70px rgba(37, 31, 21, 0.12);
  backdrop-filter: blur(18px);
}

.hero-copy {
  min-height: 280px;
  padding: 42px;
  background:
    radial-gradient(circle at 18% 10%, rgba(250, 204, 21, 0.32), transparent 34%),
    linear-gradient(135deg, rgba(255, 255, 255, 0.92), rgba(255, 246, 223, 0.72));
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

.create-card {
  display: grid;
  gap: 18px;
  padding: 24px;
}

.mode-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  padding: 6px;
  border-radius: 18px;
  background: #efe6d5;
}

.mode-tabs button,
.submit-button,
.card-body button {
  border: 0;
  border-radius: 14px;
  cursor: pointer;
  font-weight: 800;
}

.mode-tabs button {
  padding: 12px;
  color: var(--color-muted);
  background: transparent;
}

.mode-tabs button.active {
  color: #fffaf0;
  background: var(--color-heading);
}

label {
  display: grid;
  gap: 8px;
  color: var(--color-heading);
  font-weight: 800;
}

input {
  width: 100%;
  border: 1px solid var(--color-border);
  border-radius: 16px;
  padding: 13px 14px;
  color: var(--color-heading);
  background: rgba(255, 255, 255, 0.78);
  font: inherit;
}

.submit-button {
  padding: 14px 18px;
  color: #fffaf0;
  background: linear-gradient(135deg, #1f2a24, #7a4d22);
}

.submit-button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.form-error {
  color: #a93226;
  font-weight: 700;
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

.image-frame {
  min-height: 170px;
  background: #e7dcc9;
}

.image-frame img {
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
}

.card-body {
  display: flex;
  gap: 16px;
  align-items: center;
  justify-content: space-between;
  padding: 16px;
}

.card-body h2 {
  margin: 0;
  color: var(--color-heading);
  font-size: 1.02rem;
  font-weight: 900;
}

.card-body p {
  margin: 4px 0 0;
  color: var(--color-muted);
  font-size: 0.86rem;
}

.card-body button {
  flex: 0 0 auto;
  padding: 8px 11px;
  color: #7a2f20;
  background: #f7d8c7;
}

.empty-state,
.load-state {
  padding: 42px;
  color: var(--color-muted);
  text-align: center;
}

.empty-state h2 {
  margin-bottom: 8px;
  color: var(--color-heading);
  font-size: 1.5rem;
  font-weight: 900;
}

.load-state {
  font-weight: 800;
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
  .create-card {
    border-radius: 22px;
    padding: 22px;
  }

  .masonry-wall {
    column-count: 1;
  }
}
</style>
