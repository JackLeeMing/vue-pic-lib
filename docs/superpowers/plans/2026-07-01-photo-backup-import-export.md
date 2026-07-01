# Photo Backup Import Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add JSON backup export and import that fully preserves local uploaded IndexedDB images.

**Architecture:** Extend `photoLibrary.ts` with pure backup APIs that read/write both `photos` and `photoBlobs`. Keep file download/upload orchestration in `HomeView.vue`, while persistence and validation stay in the service.

**Tech Stack:** Vue 3, TypeScript, IndexedDB, Element Plus, Vitest, fake-indexeddb.

---

## File Structure

- `src/services/photoLibrary.ts`: Add backup types, `exportPhotoLibraryBackup`, and `importPhotoLibraryBackup`.
- `src/services/photoLibrary.spec.ts`: Add export/import tests for local Blob round-trip and overwrite behavior.
- `src/views/HomeView.vue`: Add Element Plus data management UI and file download/import handlers.

## Tasks

### Task 1: Service tests

- [ ] Extend `src/services/photoLibrary.spec.ts` imports with `exportPhotoLibraryBackup` and `importPhotoLibraryBackup`.
- [ ] Add a test that creates a local photo, exports a backup, and verifies the backup contains one Blob with base64 data.
- [ ] Add a test that imports a backup, resolves the local photo image, and verifies an object URL is created.
- [ ] Add a test that importing an existing photo id overwrites the old record.
- [ ] Run `pnpm test:unit src/services/photoLibrary.spec.ts`.
- [ ] Expected before implementation: tests fail because backup APIs do not exist.

### Task 2: Service implementation

- [ ] Add backup interfaces to `src/services/photoLibrary.ts`.
- [ ] Implement Blob to base64 and base64 to Blob helpers.
- [ ] Implement `exportPhotoLibraryBackup` to read all records and local blobs.
- [ ] Implement `importPhotoLibraryBackup` to validate version 1 backups and overwrite imported Blob/photo ids.
- [ ] Run `pnpm test:unit src/services/photoLibrary.spec.ts`.
- [ ] Expected after implementation: all service tests pass.

### Task 3: UI integration

- [ ] Import `exportPhotoLibraryBackup` and `importPhotoLibraryBackup` in `HomeView.vue`.
- [ ] Add `isExporting` and `isImporting` state.
- [ ] Add `exportBackup` that creates a JSON Blob, downloads it, and revokes the object URL.
- [ ] Add `handleBackupImport` that reads an uploaded JSON file, imports it, and refreshes the wall.
- [ ] Add an Element Plus data management section with export and import buttons.

### Task 4: Verification

- [ ] Run `pnpm test:unit`.
- [ ] Run `pnpm build`.
- [ ] Fix any failures before reporting completion.

## Self-Review

The plan covers complete export/import of local uploaded images, URL-only records, conflict overwrite behavior, UI access, and verification. It does not change the existing IndexedDB schema.
