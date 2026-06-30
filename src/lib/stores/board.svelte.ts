// Reactive board store (§8.3) — the single source of truth the renderer reads.
// Holds the active board + items + annotations, the camera (pan/zoom), viewport
// size, the current selection, resolved asset URLs, the active tool, and a
// unified undo/redo HistoryStack (§2). Zoom is clamped to 10%–800% (DEC-003).

import type { Annotation, Board, BoardContents, Item, ShapeKind } from "$lib/types";
import { PALETTE, type Tool } from "$lib/palette";
import {
  assetSrc,
  cropImage,
  deleteAnnotation,
  deleteItem,
  getBoard,
  listBoards,
  pasteFromClipboard,
  restoreAnnotation,
  restoreItem,
  updateAnnotation,
  updateItem,
  updateItemText,
} from "$lib/ipc";

export interface Camera {
  x: number; // screen-space translation (CSS px)
  y: number;
  scale: number;
}

// --- Unified undo/redo (§2) --------------------------------------------------

export interface Command {
  label: string;
  redo(): Promise<void>; // also used as the initial "do"
  undo(): Promise<void>;
}

/** Geometry snapshot used by move/resize commands. */
type Geom = { x: number; y: number; w: number; h: number; z: number };
/** Geometry + color snapshot used by annotation edit commands. */
type AnnGeom = Geom & { color: string };
/** Asset-pixel crop rect (null = uncropped). */
type CropRect = { x: number; y: number; w: number; h: number } | null;

export class HistoryStack {
  undoStack = $state<Command[]>([]);
  redoStack = $state<Command[]>([]);
  readonly limit = 200;
  // Operations are serialized through a promise tail rather than dropped when
  // busy — a commit whose effect is already applied locally must never be
  // silently skipped, or the store and DB diverge (review #2).
  private tail: Promise<void> = Promise.resolve();

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }
  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  /** Queue `fn` to run after any in-flight operation settles (never dropped). */
  private enqueue(fn: () => Promise<void>): Promise<void> {
    const next = this.tail.then(fn, fn);
    // Swallow rejections on the tail so the chain keeps flowing; the real
    // result/rejection is returned to the caller via `next`.
    this.tail = next.then(
      () => {},
      () => {},
    );
    return next;
  }

  /** Run a fresh command: do it, then record it. IPC-first lives in redo(). */
  run(cmd: Command): Promise<void> {
    return this.enqueue(async () => {
      await cmd.redo();
      this.undoStack = [...this.undoStack, cmd].slice(-this.limit);
      this.redoStack = [];
    });
  }

  /** The effect was already applied (e.g. paste); just record it. */
  pushAlreadyDone(cmd: Command): void {
    this.undoStack = [...this.undoStack, cmd].slice(-this.limit);
    this.redoStack = [];
  }

  undo(): Promise<void> {
    return this.enqueue(async () => {
      const cmd = this.undoStack[this.undoStack.length - 1];
      if (!cmd) return;
      await cmd.undo();
      this.undoStack = this.undoStack.slice(0, -1);
      this.redoStack = [...this.redoStack, cmd];
    });
  }

  redo(): Promise<void> {
    return this.enqueue(async () => {
      const cmd = this.redoStack[this.redoStack.length - 1];
      if (!cmd) return;
      await cmd.redo();
      this.redoStack = this.redoStack.slice(0, -1);
      this.undoStack = [...this.undoStack, cmd];
    });
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
  }
}

class BoardStore {
  boards = $state<Board[]>([]);
  active = $state<BoardContents | null>(null);
  loading = $state(false);
  error = $state<string | null>(null);
  pasteError = $state<string | null>(null);

  selectedId = $state<string | null>(null);
  selectedKind = $state<"item" | "annotation" | null>(null);
  editingId = $state<string | null>(null);
  tool = $state<Tool>("select");
  currentColor = $state<string>(PALETTE[0]); // "#E5484D"
  history = new HistoryStack();

  /** assetId -> WebView-loadable URL (asset protocol). */
  assetUrls = $state<Record<string, string>>({});

  camera = $state<Camera>({ x: 0, y: 0, scale: 1 });
  viewport = $state({ w: 0, h: 0 });

  readonly minScale = 0.1;
  readonly maxScale = 8;

  get items(): Item[] {
    return this.active?.items ?? [];
  }

  get annotations(): Annotation[] {
    return this.active?.annotations ?? [];
  }

  get canUndo(): boolean {
    return this.history.canUndo;
  }
  get canRedo(): boolean {
    return this.history.canRedo;
  }

  /** True when the current selection is an image|gif item (gates crop). */
  get isImageSelected(): boolean {
    if (this.selectedKind !== "item" || !this.selectedId) return false;
    const it = this.items.find((i) => i.id === this.selectedId);
    return !!it && (it.type === "image" || it.type === "gif");
  }

  /** Load board list and open the first persistent board (or whatever exists). */
  async load() {
    this.loading = true;
    this.error = null;
    try {
      this.boards = await listBoards();
      const first =
        this.boards.find((b) => b.kind === "persistent") ?? this.boards[0];
      if (first) {
        this.active = await getBoard(first.id);
        await this.ensureAssets();
      }
    } catch (e) {
      this.error = String(e);
    } finally {
      this.loading = false;
      // Commands hold ids valid only on the active board (§6).
      this.history.clear();
      this.selectedId = null;
      this.selectedKind = null;
      this.editingId = null;
      this.tool = "select";
    }
  }

  /** Resolve asset URLs for any image items that don't have one yet. */
  async ensureAssets() {
    if (!this.active) return;
    const updates: Record<string, string> = {};
    for (const it of this.active.items) {
      if (it.asset_id && !this.assetUrls[it.asset_id]) {
        try {
          updates[it.asset_id] = await assetSrc(it.asset_id);
        } catch {
          /* leave unresolved; renderer shows a placeholder */
        }
      }
    }
    if (Object.keys(updates).length) {
      this.assetUrls = { ...this.assetUrls, ...updates };
    }
  }

  // --- selection -------------------------------------------------------------

  select(id: string | null) {
    this.selectedId = id;
    this.selectedKind = id ? "item" : null;
    this.editingId = null;
  }

  selectAnnotation(id: string | null) {
    this.selectedId = id;
    this.selectedKind = id ? "annotation" : null;
    this.editingId = null;
  }

  setTool(t: Tool) {
    this.tool = t;
  }

  // --- text edit -------------------------------------------------------------

  beginEdit(id: string) {
    const it = this.items.find((i) => i.id === id);
    if (!it || (it.type !== "text" && it.type !== "link")) return;
    this.select(id);
    this.editingId = id;
  }

  cancelEdit() {
    this.editingId = null;
  }

  /** Local optimistic text patch (used by the overlay). */
  patchItemText(id: string, text: string) {
    if (!this.active) return;
    this.active.items = this.active.items.map((it) =>
      it.id === id ? { ...it, text_content: text } : it,
    );
  }

  /**
   * Commit an in-progress text edit. Empty text -> delete (undoable). No-op
   * commit (unchanged) skips IPC. Captures `id` at entry for async safety.
   */
  async commitEdit(text: string): Promise<void> {
    const id = this.editingId;
    if (!id) return; // Esc nulled it first (double-fire guard, §6).
    const it = this.items.find((i) => i.id === id);
    if (!it) {
      this.editingId = null;
      return;
    }
    const before = it.text_content;
    this.editingId = null;

    // Empty (incl. whitespace-only) -> delete via DeleteItemCommand.
    if (text.trim() === "") {
      const snap = { ...it };
      await this.history.run(new DeleteItemCommand(this, snap));
      return;
    }

    if (before === text) return; // no-op commit, skip IPC.
    await this.history.run(new TextEditCommand(this, id, before, text));
  }

  // --- geometry --------------------------------------------------------------

  /** Apply a geometry patch locally (during a drag/resize) without persisting. */
  patchItem(
    id: string,
    patch: Partial<
      Pick<Item, "x" | "y" | "w" | "h" | "z" | "crop_x" | "crop_y" | "crop_w" | "crop_h">
    >,
  ) {
    if (!this.active) return;
    this.active.items = this.active.items.map((it) =>
      it.id === id ? { ...it, ...patch } : it,
    );
  }

  /** Commit a move/resize gesture as one undoable command (no-op if unchanged). */
  async commitGeometry(id: string, before: Geom): Promise<void> {
    const it = this.items.find((i) => i.id === id);
    if (!it) return;
    const after: Geom = { x: it.x, y: it.y, w: it.w, h: it.h, z: it.z };
    if (
      before.x === after.x &&
      before.y === after.y &&
      before.w === after.w &&
      before.h === after.h &&
      before.z === after.z
    ) {
      return; // gesture returned to start — record nothing.
    }
    await this.history.run(new MoveResizeCommand(this, id, before, after));
  }

  /** Raise an item to the top of the z-order locally (NOT recorded on its own). */
  bringToFront(id: string) {
    if (!this.active) return;
    const maxZ = this.items.reduce((m, i) => Math.max(m, i.z), 0);
    const it = this.items.find((i) => i.id === id);
    if (!it || it.z === maxZ) return;
    this.patchItem(id, { z: maxZ + 1 });
  }

  // --- crop ------------------------------------------------------------------

  async applyCrop(
    id: string,
    crop: { x: number; y: number; w: number; h: number } | null,
    box: { x: number; y: number; w: number; h: number },
  ): Promise<void> {
    const it = this.items.find((i) => i.id === id);
    if (!it) return;
    const beforeCrop: CropRect =
      it.crop_x != null && it.crop_y != null && it.crop_w != null && it.crop_h != null
        ? { x: it.crop_x, y: it.crop_y, w: it.crop_w, h: it.crop_h }
        : null;
    const beforeBox = { x: it.x, y: it.y, w: it.w, h: it.h };
    await this.history.run(
      new CropCommand(this, id, beforeCrop, crop, beforeBox, box),
    );
  }

  // --- annotations -----------------------------------------------------------

  /** Local optimistic annotation patch. */
  patchAnnotation(
    id: string,
    patch: Partial<Pick<Annotation, "x" | "y" | "w" | "h" | "color" | "z">>,
  ) {
    if (!this.active) return;
    this.active.annotations = this.active.annotations.map((a) =>
      a.id === id ? { ...a, ...patch } : a,
    );
  }

  /**
   * Create an annotation of `shape` at `box`. First-do calls add_annotation
   * (returns the row) then persists the geometry; recorded via pushAlreadyDone.
   */
  async addAnnotationAt(
    shape: ShapeKind,
    box: { x: number; y: number; w: number; h: number },
  ): Promise<void> {
    if (!this.active) return;
    // Build the full row client-side and persist it with ONE idempotent IPC
    // (restoreAnnotation = upsert). The previous add+update two-step could
    // strand an orphan row in the DB if the second call failed (review #5).
    const z = this.annotations.reduce((m, a) => Math.max(m, a.z), 0) + 1;
    const placed: Annotation = {
      id: crypto.randomUUID(),
      board_id: this.active.board.id,
      shape,
      x: box.x,
      y: box.y,
      w: box.w,
      h: box.h,
      color: this.currentColor,
      z,
    };
    try {
      await restoreAnnotation(placed);
      this._addAnnotationLocal(placed);
      this.selectAnnotation(placed.id);
      this.history.pushAlreadyDone(new AddAnnotationCommand(this, placed));
    } catch (e) {
      this.error = String(e); // nothing committed — store and DB stay in sync
    }
  }

  /** Commit an annotation move/resize gesture as one undoable command. */
  async commitAnnotationGeometry(id: string, before: AnnGeom): Promise<void> {
    const a = this.annotations.find((x) => x.id === id);
    if (!a) return;
    const after: AnnGeom = { x: a.x, y: a.y, w: a.w, h: a.h, z: a.z, color: a.color };
    if (
      before.x === after.x &&
      before.y === after.y &&
      before.w === after.w &&
      before.h === after.h &&
      before.z === after.z &&
      before.color === after.color
    ) {
      return;
    }
    await this.history.run(new AnnotationEditCommand(this, id, before, after));
  }

  /** Recolor the selected annotation (undoable). With nothing selected, only
   * updates currentColor for the next-drawn shape. */
  async recolorSelectedAnnotation(color: string): Promise<void> {
    // No annotation selected: this only sets the next-draw color.
    if (this.selectedKind !== "annotation" || !this.selectedId) {
      this.currentColor = color;
      return;
    }
    const a = this.annotations.find((x) => x.id === this.selectedId);
    if (!a || a.color === color) {
      this.currentColor = color;
      return;
    }
    const before: AnnGeom = { x: a.x, y: a.y, w: a.w, h: a.h, z: a.z, color: a.color };
    const after: AnnGeom = { ...before, color };
    // Only adopt the new swatch colour once the recolor actually persists, so
    // the toolbar swatch and the selected annotation never disagree (review #6).
    try {
      await this.history.run(new AnnotationEditCommand(this, a.id, before, after));
      this.currentColor = color;
    } catch {
      /* command set board.error; leave currentColor matching the annotation */
    }
  }

  // --- paste / delete (history-aware) ----------------------------------------

  /** Paste clipboard content onto the active board (recorded for undo). */
  async paste() {
    if (!this.active) return;
    this.pasteError = null;
    try {
      const item = await pasteFromClipboard(this.active.board.id);
      this._addItemLocal(item);
      this.select(item.id);
      await this.ensureAssets();
      this.history.pushAlreadyDone(new PasteCommand(this, item));
    } catch (e) {
      this.pasteError = String(e);
    }
  }

  /** Delete the current selection (branches on selectedKind; undoable). */
  async removeSelected() {
    if (!this.active || !this.selectedId) return;
    const id = this.selectedId;
    if (this.selectedKind === "annotation") {
      const a = this.annotations.find((x) => x.id === id);
      if (!a) return;
      await this.history.run(new DeleteAnnotationCommand(this, { ...a }));
    } else {
      const it = this.items.find((i) => i.id === id);
      if (!it) return;
      await this.history.run(new DeleteItemCommand(this, { ...it }));
    }
  }

  // --- low-level, history-bypassing helpers used by Command classes ----------

  _addItemLocal(item: Item) {
    if (!this.active) return;
    this.active.items = [...this.active.items, item].sort((a, b) => a.z - b.z);
  }

  _removeItemLocal(id: string) {
    if (!this.active) return;
    this.active.items = this.active.items.filter((i) => i.id !== id);
    if (this.selectedId === id) {
      this.selectedId = null;
      this.selectedKind = null;
    }
  }

  _applyGeometry(id: string, geom: Geom) {
    this.patchItem(id, geom);
  }

  _patchItemFields(id: string, patch: Partial<Item>) {
    if (!this.active) return;
    this.active.items = this.active.items.map((it) =>
      it.id === id ? { ...it, ...patch } : it,
    );
  }

  _addAnnotationLocal(ann: Annotation) {
    if (!this.active) return;
    this.active.annotations = [...this.active.annotations, ann].sort(
      (a, b) => a.z - b.z,
    );
  }

  _removeAnnotationLocal(id: string) {
    if (!this.active) return;
    this.active.annotations = this.active.annotations.filter((a) => a.id !== id);
    if (this.selectedId === id) {
      this.selectedId = null;
      this.selectedKind = null;
    }
  }

  _applyAnnGeometry(id: string, geom: AnnGeom) {
    this.patchAnnotation(id, geom);
  }

  // --- camera ----------------------------------------------------------------

  /** Zoom by `factor` keeping the world point under (cx, cy) screen px fixed. */
  zoomAround(factor: number, cx: number, cy: number) {
    const next = Math.min(
      this.maxScale,
      Math.max(this.minScale, this.camera.scale * factor),
    );
    const wx = (cx - this.camera.x) / this.camera.scale;
    const wy = (cy - this.camera.y) / this.camera.scale;
    this.camera = { scale: next, x: cx - wx * next, y: cy - wy * next };
  }

  pan(dx: number, dy: number) {
    this.camera = {
      ...this.camera,
      x: this.camera.x + dx,
      y: this.camera.y + dy,
    };
  }

  /** Reset to 100% with the world origin centred in the viewport. */
  resetView() {
    this.camera = { x: this.viewport.w / 2, y: this.viewport.h / 2, scale: 1 };
  }
}

// --- Command implementations (§2) -------------------------------------------
// Invariant: IPC FIRST, then local mutation. If IPC throws, set board.error,
// do NOT mutate local, and re-throw so the stacks are not disturbed.

class PasteCommand implements Command {
  label = "Paste";
  constructor(private s: BoardStore, private item: Item) {}
  async redo() {
    try {
      await restoreItem(this.item);
    } catch (e) {
      this.s.error = String(e);
      throw e;
    }
    this.s._addItemLocal(this.item);
    this.s.select(this.item.id);
  }
  async undo() {
    try {
      await deleteItem(this.item.id);
    } catch (e) {
      this.s.error = String(e);
      throw e;
    }
    this.s._removeItemLocal(this.item.id);
    this.s.select(null);
  }
}

class DeleteItemCommand implements Command {
  label = "Delete item";
  constructor(private s: BoardStore, private snap: Item) {}
  async redo() {
    try {
      await deleteItem(this.snap.id);
    } catch (e) {
      this.s.error = String(e);
      throw e;
    }
    this.s._removeItemLocal(this.snap.id);
  }
  async undo() {
    try {
      await restoreItem(this.snap);
    } catch (e) {
      this.s.error = String(e);
      throw e;
    }
    this.s._addItemLocal(this.snap);
    this.s.select(this.snap.id);
  }
}

class MoveResizeCommand implements Command {
  label = "Move/Resize";
  constructor(
    private s: BoardStore,
    private id: string,
    private before: Geom,
    private after: Geom,
  ) {}
  private async apply(g: Geom) {
    try {
      await updateItem(this.id, g.x, g.y, g.w, g.h, g.z);
    } catch (e) {
      this.s.error = String(e);
      throw e;
    }
    this.s._applyGeometry(this.id, g);
  }
  async redo() {
    await this.apply(this.after);
  }
  async undo() {
    await this.apply(this.before);
  }
}

class TextEditCommand implements Command {
  label = "Edit text";
  constructor(
    private s: BoardStore,
    private id: string,
    private before: string | null,
    private after: string,
  ) {}
  private async apply(text: string) {
    let canonical: Item;
    try {
      canonical = await updateItemText(this.id, text);
    } catch (e) {
      this.s.error = String(e);
      throw e;
    }
    this.s._patchItemFields(this.id, { text_content: canonical.text_content });
    this.s.select(this.id);
  }
  async redo() {
    await this.apply(this.after);
  }
  async undo() {
    await this.apply(this.before ?? "");
  }
}

class CropCommand implements Command {
  label = "Crop";
  constructor(
    private s: BoardStore,
    private id: string,
    private beforeCrop: CropRect,
    private afterCrop: CropRect,
    private beforeBox: { x: number; y: number; w: number; h: number },
    private afterBox: { x: number; y: number; w: number; h: number },
  ) {}
  private async apply(
    crop: CropRect,
    box: { x: number; y: number; w: number; h: number },
  ) {
    try {
      await cropImage(this.id, crop, box);
    } catch (e) {
      this.s.error = String(e);
      throw e;
    }
    this.s._patchItemFields(this.id, {
      crop_x: crop?.x ?? null,
      crop_y: crop?.y ?? null,
      crop_w: crop?.w ?? null,
      crop_h: crop?.h ?? null,
      x: box.x,
      y: box.y,
      w: box.w,
      h: box.h,
    });
    this.s.select(this.id);
  }
  async redo() {
    await this.apply(this.afterCrop, this.afterBox);
  }
  async undo() {
    await this.apply(this.beforeCrop, this.beforeBox);
  }
}

class AddAnnotationCommand implements Command {
  label = "Add annotation";
  constructor(private s: BoardStore, private ann: Annotation) {}
  async redo() {
    // First-do is handled by addAnnotationAt (pushAlreadyDone). This runs on
    // subsequent redos and re-inserts the same row idempotently.
    try {
      await restoreAnnotation(this.ann);
    } catch (e) {
      this.s.error = String(e);
      throw e;
    }
    this.s._addAnnotationLocal(this.ann);
    this.s.selectAnnotation(this.ann.id);
  }
  async undo() {
    try {
      await deleteAnnotation(this.ann.id);
    } catch (e) {
      this.s.error = String(e);
      throw e;
    }
    this.s._removeAnnotationLocal(this.ann.id);
  }
}

class DeleteAnnotationCommand implements Command {
  label = "Delete annotation";
  constructor(private s: BoardStore, private snap: Annotation) {}
  async redo() {
    try {
      await deleteAnnotation(this.snap.id);
    } catch (e) {
      this.s.error = String(e);
      throw e;
    }
    this.s._removeAnnotationLocal(this.snap.id);
  }
  async undo() {
    try {
      await restoreAnnotation(this.snap);
    } catch (e) {
      this.s.error = String(e);
      throw e;
    }
    this.s._addAnnotationLocal(this.snap);
    this.s.selectAnnotation(this.snap.id);
  }
}

class AnnotationEditCommand implements Command {
  label = "Edit annotation";
  constructor(
    private s: BoardStore,
    private id: string,
    private before: AnnGeom,
    private after: AnnGeom,
  ) {}
  private async apply(g: AnnGeom) {
    try {
      await updateAnnotation(this.id, g.x, g.y, g.w, g.h, g.color, g.z);
    } catch (e) {
      this.s.error = String(e);
      throw e;
    }
    this.s._applyAnnGeometry(this.id, g);
    this.s.selectAnnotation(this.id);
  }
  async redo() {
    await this.apply(this.after);
  }
  async undo() {
    await this.apply(this.before);
  }
}

export const board = new BoardStore();
