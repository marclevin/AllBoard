//! The typed IPC command surface (§8.4). All handlers return `AppResult<T>` so
//! the frontend gets a stable success/error contract. Custom app commands are
//! not gated by the permission system; capabilities stay least-privilege.

use tauri::State;

use crate::assets::AssetStore;
use crate::clipboard::{self, PastePayload};
use crate::db::Db;
use crate::error::AppResult;
use crate::models::{Annotation, Board, BoardContents, BoardKind, Item};

/// Clamp an image's initial on-board size to a sensible default box (world px).
fn fit_size(w: f64, h: f64, max_w: f64, max_h: f64) -> (f64, f64) {
    if w <= max_w && h <= max_h {
        return (w, h);
    }
    let s = (max_w / w).min(max_h / h);
    (w * s, h * s)
}

#[tauri::command]
pub fn list_boards(db: State<'_, Db>) -> AppResult<Vec<Board>> {
    db.list_boards()
}

#[tauri::command]
pub fn create_board(db: State<'_, Db>, name: String, kind: String) -> AppResult<Board> {
    db.create_board(&name, BoardKind::parse(&kind))
}

#[tauri::command]
pub fn get_board(db: State<'_, Db>, board_id: String) -> AppResult<BoardContents> {
    db.get_board(&board_id)
}

#[tauri::command]
pub fn clear_board(db: State<'_, Db>, board_id: String) -> AppResult<()> {
    db.clear_board(&board_id)
}

#[tauri::command]
pub fn get_asset_url(
    db: State<'_, Db>,
    assets: State<'_, AssetStore>,
    asset_id: String,
) -> AppResult<String> {
    let rel = db.asset_rel_path(&asset_id)?;
    Ok(assets.abs_path(&rel).to_string_lossy().into_owned())
}

/// Read the clipboard, persist the content (blob + asset + item rows), and
/// return the created item (§11 paste pipeline).
#[tauri::command]
pub fn paste_from_clipboard(
    db: State<'_, Db>,
    assets: State<'_, AssetStore>,
    board_id: String,
) -> AppResult<Item> {
    match clipboard::read_clipboard()? {
        PastePayload::Image { png, width, height } => {
            let (hash, rel, len) = assets.store(&png)?;
            let (w, h) = fit_size(width as f64, height as f64, 800.0, 600.0);
            db.add_image_item(&board_id, "image", &hash, &rel, len, "image/png", w, h)
        }
        PastePayload::Text { content } => db.add_text_item(&board_id, "text", &content),
        PastePayload::Link { url } => db.add_text_item(&board_id, "link", &url),
    }
}

#[tauri::command]
pub fn update_item(
    db: State<'_, Db>,
    item_id: String,
    x: f64,
    y: f64,
    w: f64,
    h: f64,
    z: i64,
) -> AppResult<()> {
    db.update_item_geometry(&item_id, x, y, w, h, z)
}

#[tauri::command]
pub fn delete_item(db: State<'_, Db>, item_id: String) -> AppResult<()> {
    db.delete_item(&item_id)
}

// --- M2: text edit, crop, restore, annotations -------------------------------

#[tauri::command]
pub fn update_item_text(db: State<'_, Db>, item_id: String, text: String) -> AppResult<Item> {
    db.update_item_text(&item_id, &text)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn crop_image(
    db: State<'_, Db>,
    item_id: String,
    crop_x: Option<f64>,
    crop_y: Option<f64>,
    crop_w: Option<f64>,
    crop_h: Option<f64>,
    x: f64,
    y: f64,
    w: f64,
    h: f64,
) -> AppResult<()> {
    db.crop_image(&item_id, crop_x, crop_y, crop_w, crop_h, x, y, w, h)
}

#[tauri::command]
pub fn restore_item(db: State<'_, Db>, item: Item) -> AppResult<()> {
    db.restore_item(&item)
}

#[tauri::command]
pub fn add_annotation(db: State<'_, Db>, board_id: String, shape: String) -> AppResult<Annotation> {
    db.add_annotation(&board_id, &shape)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn update_annotation(
    db: State<'_, Db>,
    annotation_id: String,
    x: f64,
    y: f64,
    w: f64,
    h: f64,
    color: String,
    z: i64,
) -> AppResult<()> {
    db.update_annotation(&annotation_id, x, y, w, h, &color, z)
}

#[tauri::command]
pub fn delete_annotation(db: State<'_, Db>, annotation_id: String) -> AppResult<()> {
    db.delete_annotation(&annotation_id)
}

#[tauri::command]
pub fn restore_annotation(db: State<'_, Db>, annotation: Annotation) -> AppResult<()> {
    db.restore_annotation(&annotation)
}
