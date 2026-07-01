# Photo Wall Design

## Goal

Build a Vue 3 single-page photo wall that stores photo records in IndexedDB, supports URL photos and local uploaded photos, and loads records in pages as the user scrolls.

## User Interface

The home page uses a top input panel and a masonry photo wall below it.

The input panel has two modes:

- URL mode: user enters a photo name and image URL.
- Local mode: user enters a photo name and selects an image file.

The wall displays image cards with the photo, name, source type, and creation date. Local images are read from IndexedDB Blob storage and rendered through `URL.createObjectURL()`.

## Data Model

`photos` object store:

- `id: string`
- `name: string`
- `sourceType: "url" | "local"`
- `url: string`
- `createdAt: number`

For URL records, `url` is the external image URL.

For local records, `url` stores the related Blob record id.

`photoBlobs` object store:

- `id: string`
- `blob: Blob`
- `mimeType: string`

## Behavior

Creating a URL photo validates that both name and URL are present, then stores a record in `photos`.

Creating a local photo validates that both name and file are present, stores the file in `photoBlobs`, then stores a `local` record in `photos`.

The photo wall loads the first page on mount. When the user scrolls near the bottom of the viewport, it loads the next page from `photos`.

Deleting a photo removes the `photos` record. If it is a local photo, the matching Blob in `photoBlobs` is also deleted.

## Error Handling

Input validation errors are shown in the form.

Image load failures are shown on the card without removing the record.

IndexedDB errors are surfaced as friendly messages in the page.

## Testing

Unit tests cover the IndexedDB service using fake IndexedDB APIs.

Build verification covers Vue type-checking and production bundling with the existing `pnpm build` script.
