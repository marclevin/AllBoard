// Shared annotation/tool constants (§4). Imported by the store, Toolbar and canvas.

// Color-blind-safe annotation palette. `currentColor` defaults to PALETTE[0];
// the server-side `add_annotation` default is the same hex ("#E5484D").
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

// The single source of truth for the active tool (held in `board.tool`).
export type Tool = "select" | "ellipse" | "rect" | "crop";
