# AllBoard — Build Plan (v1 / P0)

> Derived from [DESIGN_SPEC.md](DESIGN_SPEC.md) §8, §9, §16. Scope here = **v1 MVP (M0–M4)**. P1/P2 are a backlog at the end.
> Stack: **Tauri v2** · Rust backend (`rusqlite`, `blake3`, `image`) · web frontend (**HTML5 Canvas 2D**, reactive store).

## Tech baseline (decide once, in M0)
- **Frontend framework:** Svelte + TypeScript + Vite (minimal runtime, fits the "simplicity" principle). Swappable — only `BoardStore`/components touch it.
- **Key crates:** `rusqlite` (bundled SQLite, DEC-001), `blake3` (asset hashing, DEC-002), `image` (decode/crop/resize), `clipboard-win`/`windows` (rich clipboard), Tauri plugins `clipboard-manager`, `global-shortcut`, `dialog`.
- **Renderer contract:** one `<canvas>`, single world→screen transform, two draw layers (content sorted by `z`, annotations above). Isolated behind `BoardRenderer`.

---

## M0 — Foundation
**Goal:** secure, offline shell that persists one board across restart.
- [ ] Scaffold Tauri v2 app + Svelte/Vite frontend; verify offline launch.
- [ ] Lock down security: strict CSP, **Isolation Pattern**, least-privilege capabilities/permissions (no `http`/`shell`/`fs` beyond app data).
- [ ] `persistence` module: rusqlite open at app-data path, migration runner, v1 schema (`boards`, `items`, `assets`, `annotations` — multi-board from day one).
- [ ] `assets` blob store: content-addressed dir `blobs\` keyed by BLAKE3; `get_asset_url` via `convertFileSrc`.
- [ ] `ipc` skeleton: typed command/error enum; wire `get_board`, `create_board`, `list_boards`.
- [ ] Frontend `AppShell` + empty `BoardCanvas` with pan/zoom transform spike; `IpcClient` wrapper.
- **Exit:** app launches offline; one persistent board round-trips across restart; security config review passes.

## M1 — Paste & Place
**Goal:** paste real content onto the canvas and have it reload.
- [ ] `clipboard` module: read Win32 formats (CF_DIB/CF_BITMAP, CF_UNICODETEXT, CF_HTML), normalize to typed `PastePayload`; URL detection in text.
- [ ] **Sanitization on ingest:** rich/HTML → **plain text** (DEC-102); no remote fetch; links stored as inert URLs (DEC-006).
- [ ] `image` proc on Tokio blocking pool: decode to RGBA, keep original GIF bytes + first-frame thumbnail; size policy (reject >40 MP/128 MB; display proxy >24 MP; tile >8192 px @1024 px — DEC-004).
- [ ] `paste_from_clipboard(board_id)` → persist item(s)+blob, return records; dedup by BLAKE3.
- [ ] Renderer: draw image/GIF/text/link items on neutral background; animated GIF via `ImageBitmap` sequence.
- [ ] Interactions: freeform placement, drag-move, handle-resize, basic z-order; `update_item` (debounced) + `delete_item`.
- **Exit:** paste matrix (§15.4) passes; items reload correctly; no script execution from hostile payloads.

## M2 — Annotate & Edit
**Goal:** zoom/crop/highlight, non-destructively.
- [ ] Zoom (10–800%, DEC-003) + pan via wheel/modifiers/shortcuts; fit/reset.
- [ ] `crop_image(item_id, rect)`: non-destructive crop-rect on item; original asset preserved; writes new display blob.
- [ ] Annotation layer: resizable **ellipse** + **rectangle** in color-blind-safe palette; `add/update/delete_annotation`; `SelectionLayer` handles; `CropOverlay`.
- [ ] Undo/redo history stack (command pattern) for paste/move/resize/crop/annotate.
- **Exit:** crop/zoom/annotate work via pointer **and** keyboard; annotations persist.

## M3 — Persistence + Scratch
**Goal:** durable data + disposable scratch board.
- [ ] Scratch board: `kind='scratch'`, visually distinct, one-action `clear_board`; persists until cleared (never auto-deleted).
- [ ] Atomic writes (temp-file + rename / WAL), debounced autosave (§9.7), integrity checks on load.
- [ ] Crash-during-write recovery path.
- **Exit:** data-integrity suite (§15.6) passes incl. crash-during-write recovery.

## M4 — Accessibility hardening
**Goal:** usable without a mouse / with a screen reader.
- [ ] Accessible a11y tree + **list view** alternative to the canvas; accessible names per item.
- [ ] Full keyboard operability (all tools, selection, transform); focus management; visible focus.
- [ ] Reduced-motion GIF default; scalable UI; palette contrast check.
- **Exit:** §14 a11y acceptance criteria pass with Narrator/NVDA.

## ◆ v1 MVP Release (end of P0)
M0–M4 combined. **Gate:** all P0 FR/NFR acceptance criteria met · offline E2E + packet-capture green (zero network) · signed Windows build.

---

## Critical path & sequencing
`M0 → M1 → M2 → M3 → M4`, mostly linear. Safe parallelism within a milestone:
- **Backend track:** clipboard → image proc → assets → IPC.
- **Frontend track:** canvas transform + store → renderer → interactions → toolbar.
M3's atomic-write work can begin during M1 once the schema is stable. A11y (M4) is woven in continuously, hardened last.

## Test strategy (per §15, run throughout)
Rust unit (clipboard/image/persistence) · IPC integration · paste matrix across content types · perf (drag/zoom FPS, paste latency) · data-integrity/crash-recovery · offline E2E with packet capture.

## Backlog — P1 / P2 (not in v1)
| Milestone | Phase | Scope |
| --- | --- | --- |
| M5 Multi-board management UI | P1 | create/name/switch/list/delete; copy-paste items between boards + Duplicate `Ctrl+D` (DEC-007) |
| M6 Save item to file | P1 | export selected text/image via OS dialog (`save_item_to_file`) |
| — Global hotkey | P1 | system-wide paste, default `Ctrl+Shift+V`, rebindable (DEC-103) |
| M7 Export & Share | P2 | PDF / image / inert `.allboard` bundle; import re-sanitizes |
| M8 Search | P2 | built-in index + Everything (voidtools) when detected; link enrichment (opt-in network) |
| M9 Cross-platform | P2 | macOS/Linux via `ClipboardProvider`/`HotkeyProvider`/`SearchProvider` seams |
| — At-rest encryption | P2 (candidate) | optional DB/asset encryption / app-lock (DEC-104) |
