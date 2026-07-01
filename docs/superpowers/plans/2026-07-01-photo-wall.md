# Photo Wall Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Vue 3 photo wall with IndexedDB-backed URL and local-upload image records.

**Architecture:** Add a focused IndexedDB service in `src/services/photoLibrary.ts`, unit-test it against fake IndexedDB behavior, and replace the starter home page with a photo wall UI. The UI keeps form state in `HomeView.vue`, delegates persistence to the service, and uses CSS columns for responsive masonry pagination.

**Tech Stack:** Vue 3 Composition API, TypeScript, IndexedDB, Vitest, Vite.

---

## File Structure

- `src/services/photoLibrary.ts`: IndexedDB schema, CRUD helpers, pagination, local Blob URL resolution.
- `src/services/photoLibrary.spec.ts`: Unit tests for URL record creation, local upload storage, pagination, and cascading delete.
- `src/views/HomeView.vue`: Single-page photo wall interface.
- `src/App.vue`: Remove starter navigation/header and render the routed app.
- `src/router/index.ts`: Keep only the home route.
- `src/assets/base.css`: Replace generated theme defaults with app variables.
- `src/assets/main.css`: Global app layout and reset.

## Tasks

### Task 1: IndexedDB Service Tests

- [ ] Create `src/services/photoLibrary.spec.ts` with a minimal in-memory IndexedDB fake and tests for creating URL photos, creating local photos, paginating records, and deleting local Blob data.
- [ ] Run `pnpm test:unit src/services/photoLibrary.spec.ts`.
- [ ] Confirm the tests fail because `src/services/photoLibrary.ts` does not exist.

### Task 2: IndexedDB Service Implementation

- [ ] Create `src/services/photoLibrary.ts`.
- [ ] Implement database open/upgrade with `photos` and `photoBlobs` stores.
- [ ] Implement `createUrlPhoto`, `createLocalPhoto`, `listPhotosPage`, `resolvePhotoImageSrc`, `deletePhoto`, and `revokeResolvedPhoto`.
- [ ] Run `pnpm test:unit src/services/photoLibrary.spec.ts`.
- [ ] Confirm all service tests pass.

### Task 3: Vue UI

- [ ] Replace `HomeView.vue` with the top form, masonry grid, pagination state, scroll listener, and delete action.
- [ ] Update `App.vue` to render only the current route.
- [ ] Remove the unused `/about` route from `src/router/index.ts`.

### Task 4: Styling

- [ ] Replace starter `base.css` variables with photo-wall-specific variables.
- [ ] Replace starter `main.css` layout with full-width app styling.
- [ ] Add component-scoped styles in `HomeView.vue` for the form, cards, masonry columns, empty state, and mobile layout.

### Task 5: Verification

- [ ] Run `pnpm test:unit`.
- [ ] Run `pnpm build`.
- [ ] Fix any failures before reporting completion.

## Self-Review

The plan covers both storage modes, source type distinction, IndexedDB-only local uploads, paginated loading, infinite scroll, and cascade deletion. There are no placeholder tasks and the named service API is consistent across test, implementation, and UI steps.
