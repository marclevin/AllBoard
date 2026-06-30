All facts verified. Now producing the unified plan.

# AllBoard M2 Implementation Plan — Authoritative

Milestone scope: editable text/link, non-destructive image crop, ellipse/rect highlight annotations, and a unified undo/redo stack. Two tracks build in parallel isolated worktrees against the **Fixed Interface Contract** in §1; they share only that contract plus the explicitly-listed shared files.

---

## 0. Top-Level Decisions (resolving the four plans)

| Topic | Decision | Loser / why |
|---|---|---|
| Schema migration | **ONE `MIGRATIONS[1]` (v2)** adding the four crop columns. Text and annotations need no columns. | Plan 1/Plan 3 "no migration"; correct for their slices, but crop forces v2. We ship exactly one v2. |
| Crop storage | **Asset pixels** (`crop_x..crop_h`), NULL = uncropped. | Normalized 0..1 — diverges from §9.5/§12.5 and the `drawImage` formula. |
| Crop confirm box | **Box becomes the world crop frame `F`** (no visual jump, framed aspect preserved). | Keep-box-fixed (distorts). |
| Crop persistence command | **Combined `crop_image(item_id, crop, box)`** updating crop + geometry atomically under one lock. | Split commands (desync risk). Undo stores before/after of both. |
| Text commit key | Text `<textarea>`: **Enter (no Shift) commits, Shift+Enter newline, Ctrl/Cmd+Enter always commits**. Link `<input>`: **Enter commits**. | Ctrl+Enter-only commit. |
| Empty text commit | **Empty text item is deleted** (routed through undo as a DeleteCommand so it is undoable). Empty link **reverts (cancel)**. | Keep-blank-card. |
| Annotation model | **Existing bbox model** `{shape,x,y,w,h,color,z}`, world-space, unanchored, outline-only. | §12.2/12.3 anchored `{cx,cy,rx,ry}`/fill/stroke-width model (deferred). |
| Annotation z-space | **Separate z sequence** from items (`MAX(z)+1` over `annotations`); annotations always render in a later loop. | Shared z-space. |
| Selection model | **Single `selectedId` + `selectedKind: 'item'|'annotation'|null`** discriminator. | Two id fields (churns every `selectedId` reference). |
| Tool state | **`board.tool` in the store is the single source of truth**; Toolbar's local `activeTool` is removed. | Toolbar-local state (two competing sources). |
| Undo/redo | **One `Command` interface + `HistoryStack` in `board.svelte.ts`**. Continuous gestures collapse to ONE command on pointer-up. IPC runs on both do/undo/redo. | Per-frame recording. |
| `restore_item` insert | **`INSERT ... ON CONFLICT(id) DO UPDATE`** (idempotent, avoids future cascade side-effects). | `INSERT OR REPLACE` (delete+reinsert fires cascades). |
| bring-to-front on click | A pure select-click that raises z is **NOT recorded**; z is folded into the drag command only when a real move/resize occurs. | Orphan z-only command. |

---

## 1. FIXED INTERFACE CONTRACT (both tracks code against this)

### 1.1 SQLite migration v2 (append to `MIGRATIONS` in `db.rs` as index `[1]`)

Append-only. The existing `migrate()` runner (`while version < MIGRATIONS.len()`) bumps `user_version` to 2 automatically — **no runner change**. SQLite `ALTER TABLE ADD COLUMN` is one column per statement; `execute_batch` runs all four.

```rust
// v2 — non-destructive crop rect in ORIGINAL ASSET PIXELS (§9.5/§12.5).
// All NULL == uncropped / non-image. No DEFAULT; no table-level CHECK (ALTER can't add one).
r#"
ALTER TABLE items ADD COLUMN crop_x REAL;
ALTER TABLE items ADD COLUMN crop_y REAL;
ALTER TABLE items ADD COLUMN crop_w REAL;
ALTER TABLE items ADD COLUMN crop_h REAL;
"#,
```

This is the **only** schema change in M2. Text and annotations need none.

### 1.2 `models.rs` — `Item` gains four fields (after `text_content`)

```rust
pub struct Item {
    // ... existing fields ...
    pub asset_id: Option<String>,
    pub text_content: Option<String>,
    pub crop_x: Option<f64>,
    pub crop_y: Option<f64>,
    pub crop_w: Option<f64>,
    pub crop_h: Option<f64>,
}
```

These serialize as snake_case (no `serde(rename)` needed). `Annotation` is **unchanged**.

**Ripple (must compile together):** `db.rs` `get_board` items SELECT + row mapping, and the `Item` literals in `add_image_item` / `add_text_item` (set all four to `None`).

### 1.3 `db.rs` SELECT/row-map change (lockstep with §1.2)

```sql
SELECT id, board_id, type, x, y, w, h, z, asset_id, text_content,
       crop_x, crop_y, crop_w, crop_h
FROM items WHERE board_id = ?1 ORDER BY z ASC
```
Map `row.get(10..=13)` into the four `Option<f64>` fields.

### 1.4 New Rust DB methods (`db.rs`)

```rust
// Text edit (text/link only). Re-SELECTs the canonical row and returns it.
pub fn update_item_text(&self, item_id: &str, text: &str) -> AppResult<Item>;
//   UPDATE items SET text_content=?2 WHERE id=?1 AND type IN ('text','link')
//   rows==0 -> AppError::NotFound; then re-SELECT (full 14-col list) + touch_board.

// Atomic crop + box. Pass all-None crop to clear (uncropped). Always sets x,y,w,h.
pub fn crop_image(
    &self, item_id: &str,
    crop_x: Option<f64>, crop_y: Option<f64>, crop_w: Option<f64>, crop_h: Option<f64>,
    x: f64, y: f64, w: f64, h: f64,
) -> AppResult<()>;
//   UPDATE items SET crop_x=?2,crop_y=?3,crop_w=?4,crop_h=?5,x=?6,y=?7,w=?8,h=?9 WHERE id=?1
//   rows==0 -> NotFound; touch_board.

// Idempotent re-insert of a full item row (undo of delete, redo of paste).
pub fn restore_item(&self, item: &Item) -> AppResult<()>;
//   INSERT INTO items (...14 cols...) VALUES (...) ON CONFLICT(id) DO UPDATE SET
//   (all non-id cols = excluded.*); touch_board. Never deletes/recreates the asset row.

// Annotations.
pub fn add_annotation(&self, board_id: &str, shape: &str) -> AppResult<Annotation>;
//   shape must be 'ellipse'|'rect' (CHECK also guards). z = MAX(z)+1 over annotations.
//   default box x=-90+off, y=-60+off, w=180, h=120 (off = (count%8)*24 over annotations);
//   color = PALETTE[0] '#E5484D'; touch_board; return constructed Annotation.

pub fn update_annotation(
    &self, annotation_id: &str, x: f64, y: f64, w: f64, h: f64, color: &str, z: i64,
) -> AppResult<()>;
//   UPDATE annotations SET x,y,w,h,color,z WHERE id=?1; rows==0 -> NotFound; touch_board.

pub fn delete_annotation(&self, annotation_id: &str) -> AppResult<()>;
//   DELETE FROM annotations WHERE id=?1 (idempotent, mirrors delete_item).

pub fn restore_annotation(&self, ann: &Annotation) -> AppResult<()>;
//   INSERT ... ON CONFLICT(id) DO UPDATE (mirror restore_item); touch_board.
```

`update_item_geometry` and `delete_item` are **unchanged** (reused by undo).

### 1.5 New `#[tauri::command]` signatures (`ipc.rs`) — EXACT

```rust
#[tauri::command]
pub fn update_item_text(db: State<'_, Db>, item_id: String, text: String) -> AppResult<Item>;

#[tauri::command]
pub fn crop_image(
    db: State<'_, Db>, item_id: String,
    crop_x: Option<f64>, crop_y: Option<f64>, crop_w: Option<f64>, crop_h: Option<f64>,
    x: f64, y: f64, w: f64, h: f64,
) -> AppResult<()>;

#[tauri::command]
pub fn restore_item(db: State<'_, Db>, item: Item) -> AppResult<()>;

#[tauri::command]
pub fn add_annotation(db: State<'_, Db>, board_id: String, shape: String) -> AppResult<Annotation>;

#[tauri::command]
pub fn update_annotation(
    db: State<'_, Db>, annotation_id: String,
    x: f64, y: f64, w: f64, h: f64, color: String, z: i64,
) -> AppResult<()>;

#[tauri::command]
pub fn delete_annotation(db: State<'_, Db>, annotation_id: String) -> AppResult<()>;

#[tauri::command]
pub fn restore_annotation(db: State<'_, Db>, annotation: Annotation) -> AppResult<()>;
```
Add `Annotation` to the `use crate::models::{...}` import in `ipc.rs`.

### 1.6 `lib.rs` `generate_handler!` additions (SHARED, append after existing)

```rust
ipc::update_item_text,
ipc::crop_image,
ipc::restore_item,
ipc::add_annotation,
ipc::update_annotation,
ipc::delete_annotation,
ipc::restore_annotation,
```

### 1.7 `src/lib/ipc.ts` wrappers — EXACT signatures

```ts
export const updateItemText = (itemId: string, text: string): Promise<Item> =>
  invoke("update_item_text", { itemId, text });

export const cropImage = (
  itemId: string,
  crop: { x: number; y: number; w: number; h: number } | null,
  box: { x: number; y: number; w: number; h: number },
): Promise<void> =>
  invoke("crop_image", {
    itemId,
    cropX: crop?.x ?? null, cropY: crop?.y ?? null,
    cropW: crop?.w ?? null, cropH: crop?.h ?? null,
    x: box.x, y: box.y, w: box.w, h: box.h,
  });

export const restoreItem = (item: Item): Promise<void> =>
  invoke("restore_item", { item });

export const addAnnotation = (boardId: string, shape: ShapeKind): Promise<Annotation> =>
  invoke("add_annotation", { boardId, shape });

export const updateAnnotation = (
  annotationId: string, x: number, y: number, w: number, h: number, color: string, z: number,
): Promise<void> =>
  invoke("update_annotation", { annotationId, x, y, w, h, color, z });

export const deleteAnnotation = (annotationId: string): Promise<void> =>
  invoke("delete_annotation", { annotationId });

export const restoreAnnotation = (annotation: Annotation): Promise<void> =>
  invoke("restore_annotation", { annotation });
```
Extend the import to `import type { Annotation, Board, BoardContents, Item, ShapeKind } from "./types";`.

### 1.8 `src/lib/types.ts` change

```ts
export interface Item {
  // ... existing ...
  text_content: string | null;
  crop_x: number | null;
  crop_y: number | null;
  crop_w: number | null;
  crop_h: number | null;
}
```
`Annotation` unchanged. Export the palette constant (see §4) from a shared module `src/lib/palette.ts` so both Toolbar and store import it.

### 1.9 `board.svelte.ts` public API (the store contract)

New state:
```ts
editingId   = $state<string | null>(null);
tool        = $state<"select" | "ellipse" | "rect" | "crop">("select");
currentColor= $state<string>(PALETTE[0]);          // "#E5484D"
selectedKind= $state<"item" | "annotation" | null>(null);
history     = new HistoryStack();                   // §2
get annotations(): Annotation[];
get canUndo(): boolean;  get canRedo(): boolean;    // proxy history
get isImageSelected(): boolean;                      // selected item is image|gif
```

New / changed methods (signatures are the contract):
```ts
// selection
select(id: string | null): void;                    // also sets selectedKind='item'|null, clears editingId
selectAnnotation(id: string | null): void;          // selectedKind='annotation'
setTool(t: Tool): void;

// text edit
beginEdit(id: string): void;
cancelEdit(): void;
commitEdit(text: string): Promise<void>;            // routes empty-text delete through history
patchItemText(id: string, text: string): void;      // local optimistic

// geometry (unchanged local patch; history collapse on commit)
patchItem(id: string, patch: Partial<Pick<Item,"x"|"y"|"w"|"h"|"z"|"crop_x"|"crop_y"|"crop_w"|"crop_h">>): void;
commitGeometry(id: string, before: {x:number;y:number;w:number;h:number;z:number}): Promise<void>;

// crop
applyCrop(id: string,
  crop: {x:number;y:number;w:number;h:number} | null,
  box:  {x:number;y:number;w:number;h:number}): Promise<void>;   // builds CropCommand

// annotations
addAnnotationAt(shape: ShapeKind, box: {x:number;y:number;w:number;h:number}): Promise<void>; // AddAnnotationCommand
patchAnnotation(id: string, patch: Partial<Pick<Annotation,"x"|"y"|"w"|"h"|"color"|"z">>): void;
commitAnnotationGeometry(id: string, before: {x:number;y:number;w:number;h:number;z:number;color:string}): Promise<void>;
recolorSelectedAnnotation(color: string): Promise<void>;

// delete / paste / undo (history-aware)
paste(): Promise<void>;                              // unchanged signature; wraps via history.pushAlreadyDone
removeSelected(): Promise<void>;                     // branches on selectedKind; runs through history

// low-level, history-bypassing helpers used by Command classes (private convention `_`):
// _addItemLocal, _removeItemLocal(id), _applyGeometry(id, geom),
// _addAnnotationLocal, _removeAnnotationLocal(id), _applyAnnGeometry(id, geom)
```
`load()` must call `this.history.clear()` and reset `selectedKind`, `editingId`, `tool`.

---

## 2. Unified Undo/Redo Design (one Command, all actions)

```ts
interface Command {
  label: string;
  redo(): Promise<void>;   // also used as the initial "do"
  undo(): Promise<void>;
}
```

`HistoryStack`:
- `undoStack = $state<Command[]>([])`, `redoStack = $state<Command[]>([])`, `running = false`, `limit = 200`.
- `run(cmd)`: `await cmd.redo()`; on success push to `undoStack`, clear `redoStack`. Trim to `limit`.
- `pushAlreadyDone(cmd)`: effect already applied (paste) — push, clear `redoStack`.
- `undo()` / `redo()`: early-return if `running` (Ctrl+Z autorepeat guard); set `running=true`; move command between stacks; `finally running=false`.
- `clear()`: empties both stacks (on board switch / load).
- `canUndo`/`canRedo`: derived from stack lengths (reactive for Toolbar buttons).

**Failure rule (central correctness invariant):** every command method does **IPC first, then local mutation**. If IPC throws, set `board.error`, do NOT mutate local, leave the command on its original stack — store and DB never diverge.

**Selection is part of each command's effect** (predictable UX): undo-delete reselects the restored entity; undo-paste clears selection; geometry undo keeps selection.

### Command catalogue

| Command | Captures | do/redo | undo | Created by |
|---|---|---|---|---|
| `PasteCommand` | the returned `Item` (full row) | (already done by real clipboard read) `restoreItem(item)` + `_addItemLocal` | `deleteItem(id)` + `_removeItemLocal` (blob retained) | `paste()` via `pushAlreadyDone` |
| `DeleteItemCommand` | full `Item` snapshot `{...it}` | `deleteItem(id)` + `_removeItemLocal` | `restoreItem(snap)` + `_addItemLocal` (re-sort z), reselect | `removeSelected()` (item), empty-text commit |
| `MoveResizeCommand` | `id`, `before{x,y,w,h,z}`, `after{...}` | `updateItem(after)` + `_applyGeometry` | `updateItem(before)` + `_applyGeometry` | `commitGeometry` (no-op if before==after) |
| `TextEditCommand` | `id`, `before: string\|null`, `after: string` | `updateItemText(id, after)` + patch local from canonical Item | `updateItemText(id, before ?? "")` + patch | `commitEdit` (non-empty) |
| `CropCommand` | `id`, `beforeCrop`,`afterCrop` (rect\|null), `beforeBox`,`afterBox` | `cropImage(id, afterCrop, afterBox)` + patch | `cropImage(id, beforeCrop, beforeBox)` + patch | `applyCrop` |
| `AddAnnotationCommand` | created `Annotation` (full) | `restoreAnnotation(ann)` (redo) / first do = `addAnnotation`+patch geom | `deleteAnnotation(id)` + `_removeAnnotationLocal` | `addAnnotationAt` |
| `DeleteAnnotationCommand` | full `Annotation` snapshot | `deleteAnnotation(id)` + local remove | `restoreAnnotation(snap)` + local add, reselect | `removeSelected()` (annotation) |
| `AnnotationEditCommand` | `id`, `before{x,y,w,h,z,color}`, `after{...}` | `updateAnnotation(after)` + patch | `updateAnnotation(before)` + patch | `commitAnnotationGeometry`, `recolorSelectedAnnotation` |

Notes:
- **Gesture collapse:** per-frame `patchItem`/`patchAnnotation` are local-only and never recorded. Pointer-up emits exactly one command; a gesture returning to start records nothing.
- **z folding:** `onPointerDown` snapshots z into `before` *before* `bringToFront` mutates it, so one undo reverts move + raise together. A select-click with no movement records nothing.
- **AddAnnotation first-do special case:** creation happens on pointer-up via `addAnnotation` (returns row) then a geometry patch+persist; wrap as `pushAlreadyDone(AddAnnotationCommand)` whose `redo()` thereafter uses `restoreAnnotation`.
- **Empty-text delete** is implemented as `commitEdit` constructing a `DeleteItemCommand` and `history.run`-ning it, so it is undoable.

---

## 3. Ordered Implementation Plan (two parallel tracks)

### Shared-file touches (unavoidable — schedule a brief merge sync)
- `src-tauri/src/lib.rs` — handler registrations (BACKEND only; FRONTEND never edits it).
- `src/lib/types.ts` — `Item` crop fields (BACKEND track owns it as part of the contract; land first).
- `src/lib/palette.ts` — new shared constant (create once, either track).
- No file is edited by both tracks except via the frozen contract above. `board.svelte.ts`, `BoardCanvas.svelte`, `Toolbar.svelte`, `+page.svelte` are **FRONTEND-only**.

### BACKEND TRACK (Rust + ipc.ts + types.ts) — ordered

1. `src-tauri/src/db.rs` — append `MIGRATIONS[1]` (v2 crop); update `get_board` SELECT + row map; set crop `None` in `add_image_item`/`add_text_item` literals.
2. `src-tauri/src/models.rs` — add four crop fields to `Item`.
3. `src-tauri/src/db.rs` — add methods: `update_item_text`, `crop_image`, `restore_item`, `add_annotation`, `update_annotation`, `delete_annotation`, `restore_annotation` (§1.4).
4. `src-tauri/src/ipc.rs` — add the seven commands (§1.5); import `Annotation`.
5. `src-tauri/src/lib.rs` — register all seven (§1.6).
6. `src/lib/types.ts` — add crop fields to `Item` (§1.8).
7. `src/lib/ipc.ts` — add the eight wrappers + import `Annotation, ShapeKind` (§1.7).
8. Backend smoke test: `cargo build`; manual invoke of each command via a temp board (verify NotFound paths, idempotent restore, crop NULL-clears).

### FRONTEND TRACK (Svelte) — ordered

1. `src/lib/palette.ts` — export `PALETTE` (§4) + `type Tool`.
2. `src/lib/stores/board.svelte.ts` —
   a. Add `HistoryStack` + `Command` interface + all command classes (§2).
   b. Add new state and low-level `_`-helpers; refactor `paste`/`removeSelected` through history; add `commitGeometry`.
   c. Add text-edit API (`editingId`, `beginEdit/cancelEdit/commitEdit/patchItemText`).
   d. Add crop API (`applyCrop`, `isImageSelected`, widen `patchItem` Pick).
   e. Add annotation API (`tool`, `currentColor`, `selectedKind`, `annotations` getter, `selectAnnotation`, `addAnnotationAt`, `patchAnnotation`, `commitAnnotationGeometry`, `recolorSelectedAnnotation`); extend `select`/`removeSelected` to branch on `selectedKind`; `load()` resets + `history.clear()`.
3. `src/lib/components/BoardCanvas.svelte` —
   a. `.canvas-wrapper { position: relative }`; mount text overlay (`{#if board.editingId}` → `<textarea>`/`<input>`), `placeOverlay()` in draw loop (§5), `ondblclick`, suppress canvas text for `editingId`, guard `onPointerDown`/`onKey` while editing.
   b. Crop-aware `drawImageItem` (9-arg `drawImage`, §5); ephemeral crop session state + overlay (faint full image, dim, frame, 8 handles); crop pointer interception; `C`/Enter/Esc handling; `confirmCrop`/`cancelCrop` → `board.applyCrop`.
   c. Annotation render loop after items (`drawAnnotation`, stroke `ANNOT_STROKE/scale`, ANNOT_STROKE=4); `hitAnnotation` (ellipse equation); factor `drawHandles(c,x,y,w,h)` reused for item/annotation; tool-mode `create` gesture → `addAnnotationAt`; extend pointer handlers to route annotation move/resize via `patchAnnotation`+`commitAnnotationGeometry`; crosshair cursor; key bindings `v/o/r`, Esc precedence (crop → tool→select → deselect).
   d. Geometry pointer-up: snapshot z into `origGeom`; replace `persistItem` call with `board.commitGeometry(id, origGeomWithZ)`. Add `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y` to `onKey` (preventDefault; skip when overlay focused).
4. `src/lib/components/Toolbar.svelte` — remove local `activeTool`; bind tool buttons to `board.tool`/`board.setTool`; enable crop/ellipse/rect (crop `disabled={!board.isImageSelected}`); add Undo/Redo buttons (`disabled={!board.canUndo}` / `canRedo`); add contextual 8-swatch color row (visible when drawing tool active or annotation selected) → sets `currentColor` / `recolorSelectedAnnotation`.
5. `src/routes/+page.svelte` (or wherever the layout lives) — no contract changes; only if Undo/Redo/crop affordances need surfacing. Touch lightly.

---

## 4. Color-Blind-Safe Annotation Palette (`src/lib/palette.ts`)

```ts
export const PALETTE = [
  "#E5484D", // Red
  "#F76B15", // Orange
  "#F5D90A", // Yellow
  "#30A46C", // Green
  "#0091FF", // Blue
  "#8E4EC6", // Purple
  "#1A1A1A", // Black
  "#FFFFFF", // White
] as const;
```
`currentColor` defaults to `PALETTE[0]`; `add_annotation` server-side default is the same hex.

---

## 5. Coordinate-Math Notes

**Text overlay (screen/CSS px, no DPR).** Overlay is a CSS-positioned DOM element inside `.canvas-wrapper` (which becomes `position:relative`); the canvas fills the wrapper at (0,0), so canvas-relative == wrapper-relative.
```
left  = it.x * scale + cam.x
top   = it.y * scale + cam.y
width = it.w * scale
height= it.h * scale
```
Match card visuals: `padding = PAD*scale`, `font-size = 14*scale`, `line-height = LINE_H*scale`, `border-radius = 8*scale`. Recompute every frame in `placeOverlay()` so pan/zoom/resize stay aligned. DPR is irrelevant (CSS px). Do not round (sub-px keeps it glued to canvas text).

**Crop sub-rect drawing.** Stored crop is asset pixels; default NULL = full image.
```
sx = crop_x ?? 0;  sy = crop_y ?? 0;
sw = crop_w ?? img.naturalWidth;  sh = crop_h ?? img.naturalHeight;
c.drawImage(img, sx, sy, sw, sh, it.x, it.y, it.w, it.h);
```
Crop session (world space): `NW/NH = naturalW/H`; current visible asset rect `Av = {crop_x??0, crop_y??0, crop_w??NW, crop_h??NH}`; box `B = {it.x,it.y,it.w,it.h}` shows exactly `Av`. Asset-px-per-world `kx = Av.aw/B.w`, `ky = Av.ah/B.h`. World↔asset: `worldX(apx) = B.x + (apx-Av.ax)/kx`. Full image occupies `fullDst = {worldX(0), worldY(0), NW/kx, NH/ky}` — draw it faint so the frame can be dragged outward (reversibility, §12.5); **clamp the frame to `fullDst`, never to `B`**. Confirm: `apx = Av.ax + (F.x-B.x)*kx`, `apw = F.w*kx` (same for y/h); round, clamp to `[0,NW]×[0,NH]`, enforce `apw,aph >= 1`; if frame ≈ full image store NULL (canonical uncropped). New box `:= F`. Handles drawn at constant screen size `HANDLE/scale` (8 handles: 4 corners + 4 edge midpoints).

**Annotation hit-testing (world space, front-to-back, annotations layer first).**
- Rect: bbox `wx>=x && wx<=x+w && wy>=y && wy<=y+h`.
- Ellipse: `cx=x+w/2, cy=y+h/2, rx=w/2, ry=h/2`; inside iff `((wx-cx)/rx)^2 + ((wy-cy)/ry)^2 <= 1`. **Decision: whole-bbox (filled) hit-test for v1** (simpler, recommended) — interior of the ring is selectable. Handles still sit on the bbox corners; `handleAt` is reused unchanged. Stroke width `ANNOT_STROKE/scale` (scales with zoom).
- Draw-create normalization: `x=min(startX,curX), y=min(startY,curY), w=abs(dx), h=abs(dy)`; commit only if `w>=MIN_SIZE && h>=MIN_SIZE`.

---

## 6. Edge-Case + Risk Checklist (for the reviewer)

**Cross-cutting / sequencing**
- `Item` struct, `types.ts`, `get_board` SELECT+row indices, the two `add_*_item` literals, and `restore_item`'s INSERT column list must all carry the four crop fields or it won't compile / will round-trip-drop crop on undo.
- Every new command must be in `lib.rs generate_handler!` or it 404s at runtime; `ipc.ts` names must match the snake_case command exactly.
- `migrate()` is append-only — never edit `MIGRATIONS[0]`; a dev DB already at v2 from a manual run skips the entry safely.

**Undo/redo**
- IPC-first-then-local in every command (the divergence guard). Verify a forced IPC throw leaves store and DB consistent.
- One command per gesture; gesture-returns-to-start records nothing; z folded into the drag command (capture before `bringToFront`); pure select-click records nothing.
- `restore_item`/`restore_annotation` idempotent (`ON CONFLICT DO UPDATE`) across undo→redo→undo.
- `history.clear()` on board switch/`load()` (commands hold ids valid only on the active board).
- Re-entrancy: `running` flag blocks Ctrl+Z autorepeat interleaving IPC.
- Paste-undo retains the blob/asset row (§9.8 grace window must outlast an undo session — flag for the GC slice); redo re-points to surviving `asset_id`.
- `Ctrl+Z` must `preventDefault` (block WebView native undo); ignore Ctrl+Z/Y while the text overlay is focused so the textbox gets native undo.

**Text edit**
- Esc-then-blur double-fire: `commitEdit`/`commit()` bail if `editingId` is already null (cancel nulled it first).
- No-op commit (draft == existing) skips IPC. Whitespace-only text → treated as empty for the delete rule, but non-empty content saved untrimmed.
- `onDblClick` ignores image/gif; `onPointerDown` early-returns while editing (no stray drag/resize); window `onKey` early-returns while editing.
- Item deleted / board switched mid-edit clears `editingId`; `commitEdit` captures `id` at entry (async concurrency).
- `update_item_text` SQL `AND type IN ('text','link')` prevents writing text onto an image with a stale id.

**Crop**
- Block crop entry unless selection is image|gif AND `img.complete && naturalWidth>0`.
- Frame clamps to `fullDst` (full natural image), not the item box — else reversibility breaks (§12.5).
- Frame ≈ full image stores NULL (canonical uncropped); enforce min `apw,aph >= 1` and frame `>= MIN_SIZE`.
- Crop + box persist atomically in one `crop_image` (no partial state).
- Esc while cropping cancels the session (not `select(null)`); Enter confirms only when `cropping`.
- Item deleted mid-crop cancels the session.
- Resize-after-crop just stretches the same sub-rect (correct, no crop change).

**Annotations**
- Tiny/aborted draw (< MIN_SIZE) creates no DB row (creation deferred to pointer-up).
- `selectedKind` audited at every `selectedId` consumer (`drawSelection`, `removeSelected`, Toolbar Delete disabled-state, `bringToFront` stays item-only).
- Tool single-use: reset to `select` on pointer-up after create (tool-lock deferred).
- `clear_board` already deletes annotations server-side; store must reset local annotations + selection (reload via `get_board`).
- Recolor with nothing selected only affects the next-drawn shape; recolor with an annotation selected persists + is undoable.
- Annotation z-space independent of items; `[ / ]` reorder and bring-to-front deferred.

**Toolbar / general**
- Moving tool state to `board.tool` requires Toolbar and BoardCanvas to land together (no competing `activeTool`).
- Overlay alignment assumes canvas origin == wrapper origin; a future layout offset breaks the `left/top` math.
- `patchItem` Pick widened to include crop fields or TS rejects local crop patches.

Relevant files (absolute):
`c:/Users/marcl/OneDrive/Desktop/Code/AllBoard/src-tauri/src/db.rs`, `.../models.rs`, `.../ipc.rs`, `.../lib.rs`, `c:/Users/marcl/OneDrive/Desktop/Code/AllBoard/src/lib/ipc.ts`, `.../types.ts`, `.../palette.ts` (new), `c:/Users/marcl/OneDrive/Desktop/Code/AllBoard/src/lib/stores/board.svelte.ts`, `.../components/BoardCanvas.svelte`, `.../components/Toolbar.svelte`.