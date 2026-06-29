// Tauri Isolation hook (§13). Runs in a sandboxed iframe; every IPC payload
// from the frontend passes through here before it reaches the Rust backend.
// For M0 we pass payloads through untouched — this is the seam where future
// validation/inspection (e.g. rejecting unexpected commands) will live.
window.__TAURI_ISOLATION_HOOK__ = (payload) => {
  return payload;
};
