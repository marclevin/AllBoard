# AllBoard

Paste anything from your clipboard onto a freeform canvas board, annotate it, and keep it — local-first and offline. Windows desktop, built with **Tauri v2** (Rust) + **SvelteKit** (HTML5 Canvas 2D UI).

See [DESIGN_SPEC.md](DESIGN_SPEC.md) for the full design and [BUILD_PLAN.md](BUILD_PLAN.md) for the milestone plan.

## Status — M2 Annotate & Edit

M0 (shell + persistence), M1 (paste & place), and **M2 (annotate & edit)** are implemented and build/type-check clean (`cargo check` + `svelte-check`), with M2 hardened by an adversarial code-review pass (6 confirmed findings fixed). Next: M3 (scratch-board polish + data-integrity).

**M0 — Foundation:**
- ✅ Tauri v2 + SvelteKit (static SPA) skeleton
- ✅ Strict CSP, least-privilege capabilities (`core:default` only), and the Tauri **Isolation Pattern** (`isolation-dist/`)
- ✅ Embedded **SQLite** via `rusqlite` with a `user_version` migration runner and the §9 schema (boards / items / assets / annotations), multi-board from day one
- ✅ Default persistent board + scratch board seeded on first run
- ✅ AppShell + Toolbar + `BoardCanvas` with a world→screen pan/zoom transform (10–800%)

**M1 — Paste & Place:**
- ✅ Clipboard ingestion (`arboard`): image (→ PNG), plain text, and URL detection; rich/HTML reduced to plain text; 40 MP reject ceiling
- ✅ Paste pipeline: clipboard → BLAKE3 blob → asset + item rows → rendered on canvas; identical pastes dedupe
- ✅ Image display via the Tauri **asset protocol** (scoped to `blobs/`)
- ✅ Item interaction: select, drag-move, corner-resize, click-to-front z-order, delete
- ✅ `Ctrl+V` paste · `Del` delete · `Esc` deselect, plus Paste/Delete toolbar buttons

**M2 — Annotate & Edit:**
- ✅ Editable text/link items (double-click → inline overlay; Enter commits, empty deletes)
- ✅ Non-destructive image crop (asset-pixel crop rect; original preserved; `Crop` tool / `C`)
- ✅ Ellipse & rectangle highlight annotations in a color-blind-safe palette (`O` / `R`), with select/move/resize/recolor/delete
- ✅ Unified undo/redo across every action — serialized command queue, `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`
- ✅ Toolbar: tools, color swatches, Undo/Redo

## Prerequisites

- [Rust](https://rustup.rs/) (MSVC toolchain) + Microsoft C++ Build Tools
- [Node.js](https://nodejs.org/) 20+
- WebView2 runtime (preinstalled on Windows 11)

## Develop

```sh
npm install
npm run tauri dev      # launches the desktop app with HMR
```

> First run compiles the Rust deps (Tauri, bundled SQLite) and may take a few minutes.

## Build / verify

```sh
npm run build          # frontend → build/
npm run check          # svelte-check (TS/Svelte type gate)
cd src-tauri && cargo check
npm run tauri build    # production bundle
```

## Layout

```
src/                       SvelteKit frontend
  routes/+page.svelte      AppShell (title bar · toolbar · canvas · status)
  lib/components/          BoardCanvas (pan/zoom), Toolbar
  lib/stores/board.svelte.ts   reactive board + camera store
  lib/ipc.ts, lib/types.ts     typed IPC client + model mirrors
src-tauri/src/             Rust backend
  lib.rs                   builder, managed state, command registration
  db.rs                    rusqlite: schema, migrations, board CRUD
  assets.rs                BLAKE3 content-addressed blob store
  ipc.rs                   #[tauri::command] handlers
  models.rs, error.rs      domain models + stable IPC error type
isolation-dist/            Tauri Isolation Pattern hook (IPC sandbox)
```

## Notes

- **Data location:** `%APPDATA%/com.allboard.desktop/` (SQLite `allboard.db` + `blobs/`).
- The app window can't be launched headlessly; run `npm run tauri dev` once to confirm the shell renders. If the WebView is blank, the strict CSP or Isolation Pattern is the first thing to check (both are in `src-tauri/tauri.conf.json`).
