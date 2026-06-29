//! Persistence layer (DEC-001: rusqlite). Owns the schema, a simple
//! `user_version`-based migration runner, and board CRUD used by the IPC layer.
//!
//! The connection lives behind a `Mutex` and is shared as Tauri managed state.

use std::path::Path;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection, OptionalExtension};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{Annotation, Board, BoardContents, BoardKind, Item};

/// Ordered, append-only list of schema migrations. Index 0 takes the DB from
/// `user_version = 0` to `1`, and so on. Never edit a past entry — add a new one.
const MIGRATIONS: &[&str] = &[
    // v1 — initial schema (§9). `file` is intentionally excluded from item.type
    // until P1 (DEC-101).
    r#"
    CREATE TABLE boards (
        id          TEXT PRIMARY KEY,
        name        TEXT NOT NULL,
        kind        TEXT NOT NULL CHECK (kind IN ('persistent','scratch')),
        created_at  INTEGER NOT NULL,
        updated_at  INTEGER NOT NULL
    );

    CREATE TABLE assets (
        id        TEXT PRIMARY KEY,
        hash      TEXT NOT NULL UNIQUE,
        mime      TEXT NOT NULL,
        byte_len  INTEGER NOT NULL,
        rel_path  TEXT NOT NULL
    );

    CREATE TABLE items (
        id            TEXT PRIMARY KEY,
        board_id      TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
        type          TEXT NOT NULL CHECK (type IN ('image','gif','text','link')),
        x             REAL NOT NULL,
        y             REAL NOT NULL,
        w             REAL NOT NULL,
        h             REAL NOT NULL,
        z             INTEGER NOT NULL DEFAULT 0,
        asset_id      TEXT REFERENCES assets(id),
        text_content  TEXT
    );

    CREATE TABLE annotations (
        id        TEXT PRIMARY KEY,
        board_id  TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
        shape     TEXT NOT NULL CHECK (shape IN ('ellipse','rect')),
        x         REAL NOT NULL,
        y         REAL NOT NULL,
        w         REAL NOT NULL,
        h         REAL NOT NULL,
        color     TEXT NOT NULL,
        z         INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX idx_items_board ON items(board_id);
    CREATE INDEX idx_annotations_board ON annotations(board_id);
    "#,
];

pub struct Db(Mutex<Connection>);

fn now_millis() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn insert_board(conn: &Connection, name: &str, kind: BoardKind) -> AppResult<Board> {
    let id = Uuid::new_v4().to_string();
    let now = now_millis();
    conn.execute(
        "INSERT INTO boards (id, name, kind, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![id, name, kind.as_str(), now, now],
    )?;
    Ok(Board {
        id,
        name: name.to_string(),
        kind,
        created_at: now,
        updated_at: now,
    })
}

impl Db {
    /// Open (or create) the database at `path`, enable WAL + foreign keys, and migrate.
    pub fn open(path: &Path) -> AppResult<Self> {
        let conn = Connection::open(path)?;
        // WAL returns a row, so use query_row rather than execute.
        let _: String = conn.query_row("PRAGMA journal_mode = WAL", [], |row| row.get(0))?;
        conn.pragma_update(None, "foreign_keys", "ON")?;
        let db = Db(Mutex::new(conn));
        db.migrate()?;
        Ok(db)
    }

    fn lock(&self) -> AppResult<std::sync::MutexGuard<'_, Connection>> {
        self.0
            .lock()
            .map_err(|_| AppError::Other("database mutex poisoned".into()))
    }

    fn migrate(&self) -> AppResult<()> {
        let conn = self.lock()?;
        let mut version: usize =
            conn.pragma_query_value(None, "user_version", |row| row.get::<_, i64>(0))? as usize;
        while version < MIGRATIONS.len() {
            conn.execute_batch(MIGRATIONS[version])?;
            version += 1;
        }
        conn.pragma_update(None, "user_version", version as i64)?;
        Ok(())
    }

    /// Seed a default persistent board and a scratch board on first run.
    pub fn ensure_default_boards(&self) -> AppResult<()> {
        let conn = self.lock()?;
        let count: i64 = conn.query_row("SELECT COUNT(*) FROM boards", [], |row| row.get(0))?;
        if count == 0 {
            insert_board(&conn, "My Board", BoardKind::Persistent)?;
            insert_board(&conn, "Scratch", BoardKind::Scratch)?;
        }
        Ok(())
    }

    pub fn create_board(&self, name: &str, kind: BoardKind) -> AppResult<Board> {
        let conn = self.lock()?;
        insert_board(&conn, name, kind)
    }

    pub fn list_boards(&self) -> AppResult<Vec<Board>> {
        let conn = self.lock()?;
        let mut stmt = conn.prepare(
            "SELECT id, name, kind, created_at, updated_at FROM boards ORDER BY created_at ASC",
        )?;
        let rows = stmt
            .query_map([], |row| {
                Ok(Board {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    kind: BoardKind::parse(&row.get::<_, String>(2)?),
                    created_at: row.get(3)?,
                    updated_at: row.get(4)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn get_board(&self, board_id: &str) -> AppResult<BoardContents> {
        let conn = self.lock()?;

        let board = conn
            .query_row(
                "SELECT id, name, kind, created_at, updated_at FROM boards WHERE id = ?1",
                [board_id],
                |row| {
                    Ok(Board {
                        id: row.get(0)?,
                        name: row.get(1)?,
                        kind: BoardKind::parse(&row.get::<_, String>(2)?),
                        created_at: row.get(3)?,
                        updated_at: row.get(4)?,
                    })
                },
            )
            .map_err(|e| match e {
                rusqlite::Error::QueryReturnedNoRows => {
                    AppError::NotFound(format!("board {board_id}"))
                }
                other => AppError::Db(other),
            })?;

        let mut items_stmt = conn.prepare(
            "SELECT id, board_id, type, x, y, w, h, z, asset_id, text_content
             FROM items WHERE board_id = ?1 ORDER BY z ASC",
        )?;
        let items = items_stmt
            .query_map([board_id], |row| {
                Ok(Item {
                    id: row.get(0)?,
                    board_id: row.get(1)?,
                    item_type: row.get(2)?,
                    x: row.get(3)?,
                    y: row.get(4)?,
                    w: row.get(5)?,
                    h: row.get(6)?,
                    z: row.get(7)?,
                    asset_id: row.get(8)?,
                    text_content: row.get(9)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;

        let mut ann_stmt = conn.prepare(
            "SELECT id, board_id, shape, x, y, w, h, color, z
             FROM annotations WHERE board_id = ?1 ORDER BY z ASC",
        )?;
        let annotations = ann_stmt
            .query_map([board_id], |row| {
                Ok(Annotation {
                    id: row.get(0)?,
                    board_id: row.get(1)?,
                    shape: row.get(2)?,
                    x: row.get(3)?,
                    y: row.get(4)?,
                    w: row.get(5)?,
                    h: row.get(6)?,
                    color: row.get(7)?,
                    z: row.get(8)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;

        Ok(BoardContents {
            board,
            items,
            annotations,
        })
    }

    /// Wipe a board's contents (the one-action scratch clear, §9.7).
    pub fn clear_board(&self, board_id: &str) -> AppResult<()> {
        let conn = self.lock()?;
        conn.execute("DELETE FROM items WHERE board_id = ?1", [board_id])?;
        conn.execute("DELETE FROM annotations WHERE board_id = ?1", [board_id])?;
        conn.execute(
            "UPDATE boards SET updated_at = ?2 WHERE id = ?1",
            params![board_id, now_millis()],
        )?;
        Ok(())
    }

    /// Resolve an asset id to its content-addressed relative path (used by `get_asset_url`).
    pub fn asset_rel_path(&self, asset_id: &str) -> AppResult<String> {
        let conn = self.lock()?;
        conn.query_row(
            "SELECT rel_path FROM assets WHERE id = ?1",
            [asset_id],
            |row| row.get(0),
        )
        .map_err(|e| match e {
            rusqlite::Error::QueryReturnedNoRows => AppError::NotFound(format!("asset {asset_id}")),
            other => AppError::Db(other),
        })
    }

    // --- M1: paste pipeline + item CRUD --------------------------------------

    /// Insert (or reuse, by content hash) a content-addressed asset row.
    fn upsert_asset(
        conn: &Connection,
        hash: &str,
        mime: &str,
        byte_len: i64,
        rel_path: &str,
    ) -> AppResult<String> {
        if let Some(id) = conn
            .query_row("SELECT id FROM assets WHERE hash = ?1", [hash], |r| {
                r.get::<_, String>(0)
            })
            .optional()?
        {
            return Ok(id);
        }
        let id = Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO assets (id, hash, mime, byte_len, rel_path) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![id, hash, mime, byte_len, rel_path],
        )?;
        Ok(id)
    }

    /// Small cascade offset so consecutive pastes don't stack exactly.
    fn place_offset(conn: &Connection, board_id: &str) -> AppResult<f64> {
        let count: i64 =
            conn.query_row("SELECT COUNT(*) FROM items WHERE board_id = ?1", [board_id], |r| {
                r.get(0)
            })?;
        Ok((count % 8) as f64 * 24.0)
    }

    fn next_z(conn: &Connection, board_id: &str) -> AppResult<i64> {
        Ok(conn.query_row(
            "SELECT COALESCE(MAX(z), 0) + 1 FROM items WHERE board_id = ?1",
            [board_id],
            |r| r.get(0),
        )?)
    }

    fn touch_board(conn: &Connection, board_id: &str) -> AppResult<()> {
        conn.execute(
            "UPDATE boards SET updated_at = ?2 WHERE id = ?1",
            params![board_id, now_millis()],
        )?;
        Ok(())
    }

    /// Persist a pasted image as a content-addressed asset + an `image`/`gif` item,
    /// centred on the world origin with a cascade offset.
    #[allow(clippy::too_many_arguments)]
    pub fn add_image_item(
        &self,
        board_id: &str,
        item_type: &str,
        hash: &str,
        rel_path: &str,
        byte_len: i64,
        mime: &str,
        w: f64,
        h: f64,
    ) -> AppResult<Item> {
        let conn = self.lock()?;
        let asset_id = Self::upsert_asset(&conn, hash, mime, byte_len, rel_path)?;
        let off = Self::place_offset(&conn, board_id)?;
        let z = Self::next_z(&conn, board_id)?;
        let (x, y) = (-w / 2.0 + off, -h / 2.0 + off);
        let id = Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO items (id, board_id, type, x, y, w, h, z, asset_id, text_content)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, NULL)",
            params![id, board_id, item_type, x, y, w, h, z, asset_id],
        )?;
        Self::touch_board(&conn, board_id)?;
        Ok(Item {
            id,
            board_id: board_id.to_string(),
            item_type: item_type.to_string(),
            x,
            y,
            w,
            h,
            z,
            asset_id: Some(asset_id),
            text_content: None,
        })
    }

    /// Persist a pasted text or link item.
    pub fn add_text_item(&self, board_id: &str, item_type: &str, text: &str) -> AppResult<Item> {
        let conn = self.lock()?;
        let off = Self::place_offset(&conn, board_id)?;
        let z = Self::next_z(&conn, board_id)?;
        let (w, h) = if item_type == "link" {
            (320.0, 48.0)
        } else {
            (280.0, 140.0)
        };
        let (x, y) = (-w / 2.0 + off, -h / 2.0 + off);
        let id = Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO items (id, board_id, type, x, y, w, h, z, asset_id, text_content)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, NULL, ?9)",
            params![id, board_id, item_type, x, y, w, h, z, text],
        )?;
        Self::touch_board(&conn, board_id)?;
        Ok(Item {
            id,
            board_id: board_id.to_string(),
            item_type: item_type.to_string(),
            x,
            y,
            w,
            h,
            z,
            asset_id: None,
            text_content: Some(text.to_string()),
        })
    }

    /// Persist a move/resize/z-order change (debounced on the frontend).
    pub fn update_item_geometry(
        &self,
        item_id: &str,
        x: f64,
        y: f64,
        w: f64,
        h: f64,
        z: i64,
    ) -> AppResult<()> {
        let conn = self.lock()?;
        let n = conn.execute(
            "UPDATE items SET x = ?2, y = ?3, w = ?4, h = ?5, z = ?6 WHERE id = ?1",
            params![item_id, x, y, w, h, z],
        )?;
        if n == 0 {
            return Err(AppError::NotFound(format!("item {item_id}")));
        }
        Ok(())
    }

    pub fn delete_item(&self, item_id: &str) -> AppResult<()> {
        let conn = self.lock()?;
        conn.execute("DELETE FROM items WHERE id = ?1", [item_id])?;
        Ok(())
    }
}
