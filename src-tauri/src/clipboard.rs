//! Clipboard ingestion (§11). Reads the Windows clipboard via `arboard` and
//! normalizes it into a typed `PastePayload`.
//!
//! Sanitization (DEC-102 / §13.4): we only ever read the plain-text and bitmap
//! clipboard formats — never CF_HTML — so rich content is reduced to plain text
//! by construction, and links are stored as inert strings (no network fetch).

use crate::error::{AppError, AppResult};

/// A normalized, ready-to-persist piece of pasted content.
pub enum PastePayload {
    Image { png: Vec<u8>, width: u32, height: u32 },
    Text { content: String },
    Link { url: String },
}

/// Hard reject ceiling (DEC-004). Display-proxy downscaling + tiling for very
/// large images is a later refinement; M1 rejects anything beyond this.
const MAX_MEGAPIXELS: u64 = 40_000_000;

fn looks_like_url(s: &str) -> bool {
    let s = s.trim();
    (s.starts_with("http://") || s.starts_with("https://"))
        && s.len() <= 2048
        && !s.chars().any(char::is_whitespace)
}

/// Read the clipboard, preferring an image, then falling back to text/URL.
pub fn read_clipboard() -> AppResult<PastePayload> {
    let mut clipboard =
        arboard::Clipboard::new().map_err(|e| AppError::Other(format!("clipboard init: {e}")))?;

    match clipboard.get_image() {
        Ok(img) => {
            let width = img.width as u32;
            let height = img.height as u32;
            if width as u64 * height as u64 > MAX_MEGAPIXELS {
                return Err(AppError::Other(format!(
                    "image too large: {width}x{height} exceeds the 40 MP paste limit"
                )));
            }
            let rgba = img.bytes.into_owned();
            let buffer = image::RgbaImage::from_raw(width, height, rgba)
                .ok_or_else(|| AppError::Other("clipboard image buffer was malformed".into()))?;
            let mut png = Vec::new();
            image::DynamicImage::ImageRgba8(buffer)
                .write_to(&mut std::io::Cursor::new(&mut png), image::ImageFormat::Png)
                .map_err(|e| AppError::Other(format!("png encode: {e}")))?;
            return Ok(PastePayload::Image { png, width, height });
        }
        Err(arboard::Error::ContentNotAvailable) => { /* no image — try text next */ }
        Err(e) => return Err(AppError::Other(format!("clipboard image read: {e}"))),
    }

    match clipboard.get_text() {
        Ok(text) => {
            let trimmed = text.trim();
            if trimmed.is_empty() {
                Err(AppError::Other("clipboard is empty".into()))
            } else if looks_like_url(trimmed) {
                Ok(PastePayload::Link {
                    url: trimmed.to_string(),
                })
            } else {
                Ok(PastePayload::Text { content: text })
            }
        }
        Err(arboard::Error::ContentNotAvailable) => Err(AppError::Other(
            "clipboard has no image or text to paste".into(),
        )),
        Err(e) => Err(AppError::Other(format!("clipboard text read: {e}"))),
    }
}
