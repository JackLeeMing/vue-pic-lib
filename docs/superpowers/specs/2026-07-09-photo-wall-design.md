# Photo Wall Drawer And Infinite Loading Design

## Summary

Replace the current top control area in `src/views/HomeView.vue` with a full-screen photo wall. Move image creation and backup management into an `element-plus` drawer opened from a floating action button. Extend local uploads from single-file to multi-file storage in IndexedDB, using a shared prefix and numeric suffixes for generated names. Keep the existing paged data API and load additional pages automatically when the user scrolls near the bottom.

## Goals

- Show the photo wall as the primary full-screen view with no persistent top hero or form area.
- Open all create/import/export controls from a drawer using Element Plus components.
- Allow selecting multiple local files in one submission and persist every file into IndexedDB.
- Generate local upload names as `<prefix>-1`, `<prefix>-2`, and so on.
- Load additional pages automatically when the wall nears the bottom of the viewport.

## Non-Goals

- Editing photo names after creation.
- Changing the existing IndexedDB schema or backup file format version.
- Introducing virtualization or server-backed pagination.

## View Changes

`HomeView.vue` becomes a wall-first screen:

- The page root contains only the masonry wall, load-state area, image preview, the floating action button, and the drawer.
- The floating action button stays fixed near the lower-right corner and opens the drawer.
- The drawer contains two sections:
  - Image creation
  - Backup import/export
- URL creation keeps the current single-record behavior.
- Local creation uses a multi-file `ElUpload` selection and a single prefix input for generated names.

## Data Model And Storage

The photo and blob stores remain unchanged:

- `photos` store holds `PhotoRecord`.
- `photoBlobs` store holds `PhotoBlobRecord`.

Service changes:

- Keep `createUrlPhoto` unchanged.
- Extend local creation with a batch entry point that writes all selected files within a single IndexedDB transaction.
- Preserve the current backup import/export format so existing backups still work.

For each selected local file:

- Create a blob record with a new blob id.
- Create a photo record with a new photo id.
- Assign the photo name as `${prefix}-${index + 1}`.
- Store the photo url field as the blob id, matching the existing local-photo model.

## Pagination And Scroll Loading

The view keeps page-based loading via `listPhotosPage({ page, pageSize })`.

- First render loads page 1.
- Scrolling within a bottom threshold requests the next page when `hasMore` is true and `isLoading` is false.
- Newly loaded pages append to the current wall.
- After add/import operations, the wall resets to page 1 and reloads from scratch.
- Deleting a card removes it locally without forcing an immediate page rebalancing fetch.

## Error Handling

- Reuse existing toast and inline error messaging.
- Prevent submit while saving or while no valid input is present.
- Ignore repeated bottom-load triggers while a page request is in flight.
- If one batch local upload fails, the entire IndexedDB transaction should fail so partial writes are not persisted.

## Testing

- Service tests cover multi-file local creation, generated names, persisted order visibility, and local blob resolution.
- View tests cover drawer visibility, multi-file upload submission behavior, and auto-loading the next page when the bottom threshold is reached.
