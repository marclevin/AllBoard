// Thin, typed wrapper over the Tauri command surface (§8.4 / src-tauri/src/ipc.rs).
// Tauri v2 maps camelCase JS args to snake_case Rust params automatically.

import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import type { Board, BoardContents, Item } from "./types";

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

/** Resolve an asset id to a WebView-loadable URL (via the asset protocol). */
export async function assetSrc(assetId: string): Promise<string> {
  return convertFileSrc(await getAssetUrl(assetId));
}
