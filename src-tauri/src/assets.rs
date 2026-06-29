//! Content-addressed blob store (§8.2). Binary assets (images, original GIF
//! bytes) are written to disk under a sharded path keyed by their BLAKE3 hash
//! (DEC-002), which also gives free deduplication of identical pastes.
//!
//! M0 establishes the store and path resolution; the paste pipeline that writes
//! blobs lands in M1.

use std::fs;
use std::path::{Path, PathBuf};

use crate::error::AppResult;

pub struct AssetStore {
    root: PathBuf,
}

// `store`/`rel_path`/`root` are exercised by the M1 paste pipeline.
#[allow(dead_code)]
impl AssetStore {
    /// Create the blob root (e.g. `<app_data>/blobs`) if it doesn't exist.
    pub fn new(root: PathBuf) -> AppResult<Self> {
        fs::create_dir_all(&root)?;
        Ok(Self { root })
    }

    /// Content-addressed relative path for a hash: `<first-2-hex>/<hash>`.
    fn rel_path(hash: &str) -> String {
        let shard = &hash[..2.min(hash.len())];
        format!("{shard}/{hash}")
    }

    /// Store bytes (idempotent — identical content dedupes to the same path).
    /// Returns `(hash, rel_path, byte_len)` for the caller to persist in the DB.
    pub fn store(&self, bytes: &[u8]) -> AppResult<(String, String, i64)> {
        let hash = blake3::hash(bytes).to_hex().to_string();
        let rel = Self::rel_path(&hash);
        let abs = self.root.join(&rel);
        if !abs.exists() {
            if let Some(parent) = abs.parent() {
                fs::create_dir_all(parent)?;
            }
            fs::write(&abs, bytes)?;
        }
        Ok((hash, rel, bytes.len() as i64))
    }

    /// Absolute path for a stored asset's relative path (frontend wraps this with `convertFileSrc`).
    pub fn abs_path(&self, rel_path: &str) -> PathBuf {
        self.root.join(rel_path)
    }

    pub fn root(&self) -> &Path {
        &self.root
    }
}
