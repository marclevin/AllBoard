//! AllBoard backend entry point. Wires up persistence + asset store as managed
//! state, seeds default boards on first run, and exposes the IPC command surface.

mod assets;
mod clipboard;
mod db;
mod error;
mod ipc;
mod models;

use tauri::Manager;

use assets::AssetStore;
use db::Db;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            // App-specific data dir (e.g. %APPDATA%/com.allboard.desktop on Windows).
            let data_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&data_dir)?;

            let db = Db::open(&data_dir.join("allboard.db"))?;
            db.ensure_default_boards()?;
            app.manage(db);

            let assets = AssetStore::new(data_dir.join("blobs"))?;
            app.manage(assets);

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            ipc::list_boards,
            ipc::create_board,
            ipc::get_board,
            ipc::clear_board,
            ipc::get_asset_url,
            ipc::paste_from_clipboard,
            ipc::update_item,
            ipc::delete_item,
            ipc::update_item_text,
            ipc::crop_image,
            ipc::restore_item,
            ipc::add_annotation,
            ipc::update_annotation,
            ipc::delete_annotation,
            ipc::restore_annotation,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
