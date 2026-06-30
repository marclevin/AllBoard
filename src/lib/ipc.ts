// Thin, typed wrapper over the Tauri command surface (§8.4 / src-tauri/src/ipc.rs).
// Tauri v2 maps camelCase JS args to snake_case Rust params automatically.

import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import type { Annotation, Board, BoardContents, Item, ShapeKind } from "./types";

export const listBoards = (): Promise<Board[]> => invoke("list_boards");

export const createBoard = (
  name: string,
  kind: "persistent" | "scratch",
): Promise<Board> => invoke("create_board", { name, kind });

export const getBoard = (boardId: string): Promise<BoardContents> =>
  invoke("get_board", { boardId });

export const clearBoard = (boardId: string): Promise<void> =>
  invoke("clear_board", { boardId });

export const getAssetUrl = (assetId: string): Promise<string> =>
  invoke("get_asset_url", { assetId });

/** Read the clipboard and persist the new item onto a board (§11). */
export const pasteFromClipboard = (boardId: string): Promise<Item> =>
  invoke("paste_from_clipboard", { boardId });

export const updateItem = (
  itemId: string,
  x: number,
  y: number,
  w: number,
  h: number,
  z: number,
): Promise<void> => invoke("update_item", { itemId, x, y, w, h, z });

export const deleteItem = (itemId: string): Promise<void> =>
  invoke("delete_item", { itemId });

// --- M2: editable text/link --------------------------------------------------

export const updateItemText = (itemId: string, text: string): Promise<Item> =>
  invoke("update_item_text", { itemId, text });

// --- M2: non-destructive crop ------------------------------------------------
// `crop` is in ORIGINAL ASSET PIXELS (null = uncropped); `box` is the world geom.

export const cropImage = (
  itemId: string,
  crop: { x: number; y: number; w: number; h: number } | null,
  box: { x: number; y: number; w: number; h: number },
): Promise<void> =>
  invoke("crop_image", {
    itemId,
    cropX: crop?.x ?? null,
    cropY: crop?.y ?? null,
    cropW: crop?.w ?? null,
    cropH: crop?.h ?? null,
    x: box.x,
    y: box.y,
    w: box.w,
    h: box.h,
  });

// Idempotent re-insert of a full item row (undo of delete / redo of paste).
export const restoreItem = (item: Item): Promise<void> =>
  invoke("restore_item", { item });

// --- M2: annotations ---------------------------------------------------------

export const addAnnotation = (
  boardId: string,
  shape: ShapeKind,
): Promise<Annotation> => invoke("add_annotation", { boardId, shape });

export const updateAnnotation = (
  annotationId: string,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  z: number,
): Promise<void> =>
  invoke("update_annotation", { annotationId, x, y, w, h, color, z });

export const deleteAnnotation = (annotationId: string): Promise<void> =>
  invoke("delete_annotation", { annotationId });

export const restoreAnnotation = (annotation: Annotation): Promise<void> =>
  invoke("restore_annotation", { annotation });

/** Resolve an asset id to a WebView-loadable URL (via the asset protocol). */
export async function assetSrc(assetId: string): Promise<string> {
  return convertFileSrc(await getAssetUrl(assetId));
}
