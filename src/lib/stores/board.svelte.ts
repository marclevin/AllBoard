// Reactive board store (§8.3) — the single source of truth the renderer reads.
// Holds the active board + items, the camera (pan/zoom), viewport size, the
// current selection, and resolved asset URLs. Zoom is clamped to 10%–800% (DEC-003).

import type { Board, BoardContents, Item } from "$lib/types";
import {
  assetSrc,
  deleteItem,
  getBoard,
  listBoards,
  pasteFromClipboard,
  updateItem,
} from "$lib/ipc";

export interface Camera {
  x: number; // screen-space translation (CSS px)
  y: number;
  scale: number;
}

class BoardStore {
  boards = $state<Board[]>([]);
  active = $state<BoardContents | null>(null);
  loading = $state(false);
  error = $state<string | null>(null);
  pasteError = $state<string | null>(null);

  selectedId = $state<string | null>(null);
  /** assetId -> WebView-loadable URL (asset protocol). */
  assetUrls = $state<Record<string, string>>({});

  camera = $state<Camera>({ x: 0, y: 0, scale: 1 });
  viewport = $state({ w: 0, h: 0 });

  readonly minScale = 0.1;
  readonly maxScale = 8;

  get items(): Item[] {
    return this.active?.items ?? [];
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

  /** Paste clipboard content onto the active board. */
  async paste() {
    if (!this.active) return;
    this.pasteError = null;
    try {
      const item = await pasteFromClipboard(this.active.board.id);
      this.active.items = [...this.active.items, item];
      this.selectedId = item.id;
      await this.ensureAssets();
    } catch (e) {
      this.pasteError = String(e);
    }
  }

  select(id: string | null) {
    this.selectedId = id;
  }

  /** Apply a geometry patch locally (during a drag/resize) without persisting. */
  patchItem(id: string, patch: Partial<Pick<Item, "x" | "y" | "w" | "h" | "z">>) {
    if (!this.active) return;
    this.active.items = this.active.items.map((it) =>
      it.id === id ? { ...it, ...patch } : it,
    );
  }

  /** Persist the current geometry of an item (call on drag/resize end). */
  async persistItem(id: string) {
    const it = this.items.find((i) => i.id === id);
    if (!it) return;
    try {
      await updateItem(it.id, it.x, it.y, it.w, it.h, it.z);
    } catch (e) {
      this.error = String(e);
    }
  }

  /** Raise an item to the top of the z-order and persist. */
  async bringToFront(id: string) {
    if (!this.active) return;
    const maxZ = this.items.reduce((m, i) => Math.max(m, i.z), 0);
    const it = this.items.find((i) => i.id === id);
    if (!it || it.z === maxZ) return;
    this.patchItem(id, { z: maxZ + 1 });
    await this.persistItem(id);
  }

  async removeSelected() {
    if (!this.active || !this.selectedId) return;
    const id = this.selectedId;
    this.active.items = this.active.items.filter((i) => i.id !== id);
    this.selectedId = null;
    try {
      await deleteItem(id);
    } catch (e) {
      this.error = String(e);
    }
  }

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

export const board = new BoardStore();
