# Element Plus Preview Design

## Goal

Update the photo wall UI to use Element Plus components and add click-to-preview fullscreen image viewing with previous/next navigation.

## UI Changes

Element Plus is installed as an application dependency. `main.ts` registers the plugin and imports the Element Plus base stylesheet.

`HomeView.vue` keeps the same data and pagination behavior, but replaces native UI controls with Element Plus components:

- `ElCard` for the hero panel, form panel, and image cards.
- `ElRadioGroup` and `ElRadioButton` for source mode selection.
- `ElForm`, `ElFormItem`, `ElInput`, and `ElUpload` for image creation.
- `ElButton`, `ElTag`, `ElAlert`, `ElEmpty`, and `ElText` for actions and states.

## Fullscreen Preview

Clicking a successfully loaded image opens Element Plus `ElImageViewer`.

The viewer receives a `url-list` made from currently loaded, successfully resolved photo URLs. It uses `initial-index` based on the clicked card, so users can switch to previous and next loaded images inside the viewer.

Local uploads continue to use object URLs from the existing IndexedDB service. These URLs are revoked only when the card list is refreshed or the page unmounts.

## Testing

The existing IndexedDB service tests remain unchanged.

A new `HomeView` component test stubs the photo service, renders one resolved image, clicks it, and verifies that the Element Plus image viewer is opened with the expected image list.
