// TypeScript mirrors of the Rust domain models (src-tauri/src/models.rs / §9).

export type BoardKind = "persistent" | "scratch";
export type ItemType = "image" | "gif" | "text" | "link";
export type ShapeKind = "ellipse" | "rect";

export interface Board {
  id: string;
  name: string;
  kind: BoardKind;
  created_at: number;
  updated_at: number;
}

export interface Item {
  id: string;
  board_id: string;
  type: ItemType;
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  asset_id: string | null;
  text_content: string | null;
  crop_x: number | null;
  crop_y: number | null;
  crop_w: number | null;
  crop_h: number | null;
}

export interface Annotation {
  id: string;
  board_id: string;
  shape: ShapeKind;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  z: number;
}

export interface BoardContents {
  board: Board;
  items: Item[];
  annotations: Annotation[];
}
