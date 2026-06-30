//! Domain models shared across the IPC boundary.
//!
//! These mirror the §9 data model and serialize to the TypeScript types in
//! `src/lib/types.ts`. Multi-board from day one (the management UI is P1).

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum BoardKind {
    Persistent,
    Scratch,
}

impl BoardKind {
    pub fn as_str(&self) -> &'static str {
        match self {
            BoardKind::Persistent => "persistent",
            BoardKind::Scratch => "scratch",
        }
    }

    pub fn parse(s: &str) -> Self {
        match s {
            "scratch" => BoardKind::Scratch,
            _ => BoardKind::Persistent,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Board {
    pub id: String,
    pub name: String,
    pub kind: BoardKind,
    pub created_at: i64,
    pub updated_at: i64,
}

/// A piece of content placed on a board. `item_type` is one of
/// `image | gif | text | link` (DEC-101 reserves `file` for P1).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Item {
    pub id: String,
    pub board_id: String,
    #[serde(rename = "type")]
    pub item_type: String,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub z: i64,
    pub asset_id: Option<String>,
    pub text_content: Option<String>,
    pub crop_x: Option<f64>,
    pub crop_y: Option<f64>,
    pub crop_w: Option<f64>,
    pub crop_h: Option<f64>,
}

/// A highlight overlay (`ellipse | rect`) drawn above content.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Annotation {
    pub id: String,
    pub board_id: String,
    pub shape: String,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub color: String,
    pub z: i64,
}

/// Content-addressed binary asset (image/GIF bytes live on disk; the row points to them).
/// Constructed by the M1 paste pipeline.
#[allow(dead_code)]
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Asset {
    pub id: String,
    pub hash: String,
    pub mime: String,
    pub byte_len: i64,
    pub rel_path: String,
}

/// Full board payload returned by `get_board`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BoardContents {
    pub board: Board,
    pub items: Vec<Item>,
    pub annotations: Vec<Annotation>,
}
