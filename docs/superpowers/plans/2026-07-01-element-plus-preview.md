# Element Plus Preview Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace native photo wall UI controls with Element Plus and add fullscreen image preview navigation.

**Architecture:** Register Element Plus globally in `main.ts`, keep persistence logic in `photoLibrary.ts`, and update `HomeView.vue` to use Element Plus components. The fullscreen viewer is local UI state in `HomeView.vue`, derived from the currently loaded `cards` array.

**Tech Stack:** Vue 3 Composition API, TypeScript, Element Plus, Vue Test Utils, Vitest.

---

## File Structure

- `package.json`: Add `element-plus`.
- `src/main.ts`: Import Element Plus plugin and stylesheet.
- `src/views/HomeView.vue`: Replace native controls with Element Plus components and add image viewer state.
- `src/views/HomeView.spec.ts`: Component test for clicking an image and opening viewer navigation.

## Tasks

### Task 1: Install dependency

- [ ] Run `pnpm add element-plus`.
- [ ] Confirm `package.json` and `pnpm-lock.yaml` update.

### Task 2: Write failing preview test

- [ ] Create `src/views/HomeView.spec.ts`.
- [ ] Mock `src/services/photoLibrary.ts` to return one resolved URL photo.
- [ ] Mount `HomeView.vue`, click the image, and assert the viewer receives `url-list` and `initial-index`.
- [ ] Run `pnpm test:unit src/views/HomeView.spec.ts`.
- [ ] Expected result before implementation: test fails because the viewer does not exist.

### Task 3: Register Element Plus

- [ ] Modify `src/main.ts` to import `ElementPlus` and `element-plus/dist/index.css`.
- [ ] Call `app.use(ElementPlus)` before mounting.

### Task 4: Update HomeView

- [ ] Replace the top form with `ElCard`, `ElForm`, `ElRadioGroup`, `ElInput`, `ElUpload`, `ElButton`, and `ElAlert`.
- [ ] Replace empty/loading/card UI with `ElEmpty`, `ElText`, `ElCard`, `ElTag`, and `ElButton`.
- [ ] Add `previewVisible`, `previewInitialIndex`, `previewUrls`, `openPreview`, and `closePreview` logic.
- [ ] Render `ElImageViewer` when `previewVisible` is true.
- [ ] Keep existing IndexedDB creation, delete, pagination, and object URL cleanup behavior.

### Task 5: Verify

- [ ] Run `pnpm test:unit`.
- [ ] Run `pnpm build`.
- [ ] Fix any failures before reporting completion.

## Self-Review

This plan covers Element Plus installation, global registration, UI component replacement, fullscreen preview with previous/next navigation, local object URL lifecycle, and automated verification. There are no data model changes.
