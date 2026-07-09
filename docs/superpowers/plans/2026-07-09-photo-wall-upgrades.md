# Photo Wall Upgrades Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move all photo-wall controls into a drawer, support batch local uploads into IndexedDB, and auto-load paged results while scrolling.

**Architecture:** Keep the existing page and IndexedDB model, but extend the service layer with a batch local-create API and refactor `HomeView.vue` into a wall-first layout with drawer-based controls. Pagination remains page-number based, with scroll-triggered loading guarded by existing `isLoading` and `hasMore` state.

**Tech Stack:** Vue 3, Element Plus, Vitest, Vue Test Utils, IndexedDB

---

### Task 1: Extend the photo library for batch local uploads

**Files:**
- Modify: `src/services/photoLibrary.ts`
- Test: `src/services/photoLibrary.spec.ts`

- [ ] **Step 1: Write the failing test**

```ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test:unit --run src/services/photoLibrary.spec.ts`
Expected: FAIL because `createLocalPhotos` is not exported yet.

- [ ] **Step 3: Write minimal implementation**

```ts
export async function createLocalPhotos(input: { namePrefix: string; files: File[] }) {
  const namePrefix = input.namePrefix.trim()

  if (!namePrefix) {
    throw new Error('Photo name prefix is required')
  }

  if (!input.files.length) {
    throw new Error('At least one photo file is required')
  }

  const db = await openPhotoDatabase()
  const transaction = db.transaction([PHOTO_STORE, BLOB_STORE], 'readwrite')
  const photoStore = transaction.objectStore(PHOTO_STORE)
  const blobStore = transaction.objectStore(BLOB_STORE)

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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test:unit --run src/services/photoLibrary.spec.ts`
Expected: PASS for the new batch-upload test and existing service tests.

- [ ] **Step 5: Commit**

```bash
git add src/services/photoLibrary.ts src/services/photoLibrary.spec.ts
git commit -m "feat: support batch local photo uploads"
```

### Task 2: Update HomeView tests for drawer UI and infinite loading

**Files:**
- Modify: `src/views/HomeView.spec.ts`
- Test: `src/views/HomeView.spec.ts`

- [ ] **Step 1: Write the failing tests**

```ts
it('opens the drawer from the floating action button', async () => {
  const wrapper = mount(HomeView, { global: { stubs } })

  await flushPromises()
  await wrapper.get('[data-test="open-drawer"]').trigger('click')

  expect(wrapper.get('[data-test="control-drawer"]').attributes('data-model-value')).toBe('true')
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test:unit --run src/views/HomeView.spec.ts`
Expected: FAIL because the drawer button, drawer binding, or scroll-driven paging behavior are not exposed as expected.

- [ ] **Step 3: Write minimal implementation**

```ts
const drawerVisible = ref(false)

function openDrawer() {
  drawerVisible.value = true
}
```

```vue
<ElButton data-test="open-drawer" class="floating-trigger" circle type="primary" @click="openDrawer">
  管理
</ElButton>

<ElDrawer v-model="drawerVisible" data-test="control-drawer" title="图片管理">
  <!-- existing form and backup tools moved here -->
</ElDrawer>
```

Keep the existing scroll listener and make sure `loadPage(page.value + 1)` still runs when the bottom threshold is crossed.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test:unit --run src/views/HomeView.spec.ts`
Expected: PASS for the drawer-open and next-page-loading behaviors.

- [ ] **Step 5: Commit**

```bash
git add src/views/HomeView.vue src/views/HomeView.spec.ts
git commit -m "test: cover drawer controls and infinite loading"
```

### Task 3: Implement the wall-first HomeView and batch upload flow

**Files:**
- Modify: `src/views/HomeView.vue`
- Modify: `src/services/photoLibrary.ts`
- Test: `src/views/HomeView.spec.ts`
- Test: `src/services/photoLibrary.spec.ts`

- [ ] **Step 1: Write the failing integration test**

```ts
it('submits multiple local files with generated names', async () => {
  const wrapper = mount(HomeView, { global: { stubs } })
  const files = [
    new File(['a'], 'a.png', { type: 'image/png' }),
    new File(['b'], 'b.png', { type: 'image/png' }),
  ]

  await flushPromises()
  await wrapper.get('[data-test="open-drawer"]').trigger('click')
  await wrapper.get('[data-test="mode-local"]').trigger('click')
  await wrapper.get('[data-test="name-input"]').setValue('Album')

  wrapper.vm.handleUploadChange([
    { raw: files[0], name: 'a.png' },
    { raw: files[1], name: 'b.png' },
  ])

  await wrapper.get('form').trigger('submit.prevent')

  expect(createLocalPhotos).toHaveBeenCalledWith({
    namePrefix: 'Album',
    files,
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test:unit --run src/views/HomeView.spec.ts src/services/photoLibrary.spec.ts`
Expected: FAIL because the view still uses single-file local submission.

- [ ] **Step 3: Write minimal implementation**

```ts
const selectedFiles = ref<File[]>([])

const canSubmit = computed(() => {
  if (!name.value.trim()) return false
  if (mode.value === 'url') return Boolean(imageUrl.value.trim())
  return selectedFiles.value.length > 0
})

function handleUploadChange(_uploadFile: UploadFile, uploadFiles: UploadFile[]) {
  selectedFiles.value = uploadFiles
    .map((file) => file.raw)
    .filter((file): file is File => Boolean(file))
}

async function submitPhoto() {
  if (mode.value === 'url') {
    await createUrlPhoto({ name: name.value, url: imageUrl.value })
  } else {
    await createLocalPhotos({ namePrefix: name.value, files: selectedFiles.value })
    selectedFiles.value = []
  }

  name.value = ''
  imageUrl.value = ''
  await refreshWall()
}
```

```vue
<ElUpload
  accept="image/*"
  :auto-upload="false"
  multiple
  :show-file-list="true"
  @change="handleUploadChange"
  @remove="handleUploadChange"
>
  <ElButton>选择本地图片</ElButton>
</ElUpload>
```

Also remove the old hero section, keep only the wall, and move create/backup sections into the drawer content.

- [ ] **Step 4: Run verification**

Run:
- `pnpm test:unit --run src/services/photoLibrary.spec.ts`
- `pnpm test:unit --run src/views/HomeView.spec.ts`
- `pnpm build`

Expected:
- All targeted tests PASS.
- Build exits with code 0.

- [ ] **Step 5: Commit**

```bash
git add src/views/HomeView.vue src/views/HomeView.spec.ts src/services/photoLibrary.ts src/services/photoLibrary.spec.ts
git commit -m "feat: upgrade photo wall controls and paging"
```
