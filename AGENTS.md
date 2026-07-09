# Repository Guidelines

## Project Structure & Module Organization
Application code lives in `src/`. Use `src/views/` for route-level pages, `src/components/` for reusable UI, `src/services/` for browser-side data logic such as `photoLibrary.ts`, and `src/router/` and `src/stores/` for navigation and Pinia state. Shared styles are in `src/assets/`. Tests are colocated with the code they cover, for example `src/services/photoLibrary.spec.ts` and `src/components/__tests__/HelloWorld.spec.ts`.

## Build, Test, and Development Commands
Use `pnpm install` to match the committed `pnpm-lock.yaml`. Start local development with `pnpm dev`; Vite is configured to listen on `0.0.0.0`. Run `pnpm build` for the production build plus TypeScript checks, or `pnpm build-only` if you only need the Vite bundle. Run `pnpm type-check` before submitting changes that touch `.ts` or `.vue` files. Use `pnpm test:unit` to run the Vitest suite in `jsdom`.

## Coding Style & Naming Conventions
Write Vue 3 single-file components with `<script setup lang="ts">` and TypeScript-first APIs. Follow the existing style: no semicolons, single quotes, and 2-space indentation in Vue templates with concise guard clauses in TS. Name components and views in PascalCase (`HomeView.vue`), composable service functions in camelCase (`createUrlPhoto`), and keep route aliases using `@` for `src/`.

## Testing Guidelines
Vitest with `@vue/test-utils` is the current test stack. Add `*.spec.ts` files next to the feature they verify, and prefer focused unit tests around service behavior and view interactions. Mock browser APIs and service boundaries when needed, as shown in `HomeView.spec.ts`. Cover both success paths and error handling for storage, import/export, and user-triggered flows.

## Commit & Pull Request Guidelines
Recent history favors short, imperative commit subjects such as `fix new`, `add export and import`, and `chore: ignore local worktrees`. Keep commits scoped to one change and use a prefix like `fix:`, `chore:`, or `feat:` when it improves clarity. For pull requests, include a brief summary, test evidence (`pnpm test:unit`, `pnpm build`), and screenshots or screen recordings for UI changes.

## Environment Notes
Target the Node version declared in `package.json`: `^22.18.0 || >=24.12.0`. This app stores photo data in IndexedDB, so changes in `src/services/photoLibrary.ts` should be reviewed for migration, backup compatibility, and browser API behavior.
