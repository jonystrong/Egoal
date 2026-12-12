# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Eagoal-EMS is a Vue 3 + TypeScript + Vite SPA (from the create-vue template) for an energy management system, with two top-level modules reached from the fixed header nav in `src/App.vue`:

- **EMS** — `src/views/EMS/index.vue` (energy management)
- **ESS** — `src/views/ESS/index.vue` (energy storage)

The project is early-stage: the routes in `src/router/index.ts` are still commented out even though `App.vue` links to `/ems` and `/ess`. There is no git repository yet.

## Commands

Package manager is **pnpm**; Node `^22.18.0 || >=24.12.0` required.

```sh
pnpm install                # install
pnpm dev                    # dev server with HMR
pnpm build                  # type-check + production build, in parallel
pnpm type-check             # vue-tsc --build
pnpm test:unit              # vitest in watch mode
pnpm vitest run <file>      # run a single test file once
pnpm lint                   # oxlint --fix, then eslint --fix --cache
pnpm format                 # prettier on src/
```

- Lint runs **oxlint first, then ESLint**; `eslint-plugin-oxlint` disables rules oxlint already covers. Rules live in `.oxlintrc.json` + `eslint.config.ts` (Vue `flat/essential` + TS recommended; `vue/multi-word-component-names` is off).
- Prettier: no semicolons, single quotes, print width 100 (`.prettierrc.json`).

## Architecture

### Element Plus auto-import

Element Plus components and APIs (`ElMessage`, `ElMessageBox`, …) are **auto-imported** — do not write manual imports from `element-plus`. `vite.config.ts` wires `unplugin-auto-import` + `unplugin-vue-components` with `ElementPlusResolver`; the full Element Plus stylesheet is imported globally in `src/main.ts`.

### rem-based responsive scaling

All CSS sizes use **rem**, not px. The scheme (`src/utils/pxToRem.ts`):

- `BaseFontSize = 20` → 1rem corresponds to 20px at design width.
- `pxToRem()` sets `html { font-size: (body.clientWidth / 20)% }`, called once at startup in `App.vue` (it does not currently re-run on window resize).

New styling must use rem (design px ÷ 20) so the UI keeps scaling with viewport width.

### Global dark theme overrides

`src/index.css` globally restyles Element Plus components in a dark "big-screen" theme — deep-blue backgrounds, cyan `#29f7f4` accents, white text — and defines shared utility classes (`.head`, `.title`, `.right-btn`, `.export`, `.self-scroll`, …). Element Plus components get this theme by default; only re-style per-component when deviating from it. Note some rules reference assets that don't exist yet (`./assets/img/monitor/*`) — leftovers from an earlier project.

### WebSocket utility

`src/utils/websocket.ts` exports `SocketClient` / `createSocket`: a WebSocket manager with full lifecycle control (`connect`/`close`/`destroy`, state machine), heartbeat with dead-connection detection, exponential-backoff reconnect with jitter (immediate retry on browser `online` event), nanoid-matched `request()` promise API, and a ready-to-use polling API (`startPolling(key, payload, { interval, onData, onError })` / `stopPolling(key)`) that pauses while disconnected and resumes automatically on reconnect. See the file header comment for the message conventions and usage example. Tests: `src/utils/__tests__/websocket.spec.ts` (MockWebSocket + fake timers).

### Other conventions

- Path alias `@` → `src/` (set in both `vite.config.ts` and `tsconfig.app.json`).
- Pinia stores in `src/stores/` use **setup-store syntax**.
- Views follow the `src/views/<Module>/index.vue` layout; `.vue` files use `<script setup lang="ts">` and scoped SCSS.
- Code comments and UI text are written in **Chinese** — follow suit.
- Tests live in `src/**/__tests__/*.spec.ts` (jsdom environment, `@vue/test-utils`).
