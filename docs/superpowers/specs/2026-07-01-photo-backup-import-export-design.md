# Photo Backup Import Export Design

## Goal

Add backup import and export for the photo wall, with complete preservation of locally uploaded IndexedDB images.

## Backup Format

The app exports one JSON file:

```json
{
  "version": 1,
  "exportedAt": 1782873600000,
  "photos": [],
  "blobs": []
}
```

`photos` contains `PhotoRecord` entries exactly as stored in IndexedDB.

`blobs` contains local image data:

- `id: string`
- `mimeType: string`
- `dataBase64: string`

Only local image blobs referenced by `sourceType: "local"` records are exported.

## Export Behavior

Export reads all photo records. URL records are exported as metadata only. Local records also export their related Blob by reading `photo.url` from `photoBlobs` and converting the Blob to base64.

If a local record references missing Blob data, export fails with an explicit error instead of creating a partial backup.

## Import Behavior

Import accepts a version 1 JSON backup file.

The conflict strategy is append with overwrite:

- If an imported photo id already exists, replace it.
- If an imported Blob id already exists, replace it.
- URL records require no Blob.
- Local records require a matching Blob entry in the backup.

Import writes blobs before photo records so local records are resolvable immediately after import.

## UI

The create panel adds a data management area with:

- Export backup button.
- Import backup upload button.

Import/export operations show loading states and Element Plus messages. After import, the wall refreshes and object URLs are recreated from the restored IndexedDB Blob data.

## Testing

Service tests cover:

- Exporting a locally uploaded image as base64.
- Importing a backup restores both the photo record and Blob.
- Re-importing with the same id overwrites the current record.
