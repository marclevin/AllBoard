<script lang="ts">
  // AppShell (§8.3): title bar + toolbar + board canvas + status bar.
  import { onMount } from "svelte";
  import { board } from "$lib/stores/board.svelte";
  import Toolbar from "$lib/components/Toolbar.svelte";
  import BoardCanvas from "$lib/components/BoardCanvas.svelte";

  onMount(() => {
    board.load();
  });
</script>

<div class="shell">
  <header class="titlebar">
    <span class="brand">AllBoard</span>
    {#if board.active}
      <span class="board-name">{board.active.board.name}</span>
      {#if board.active.board.kind === "scratch"}
        <span class="badge scratch">scratch</span>
      {/if}
    {/if}
    <span class="spacer"></span>
    <select class="board-switcher" disabled title="Multiple-board switching arrives in P1">
      <option>Boards (P1)</option>
    </select>
  </header>

  <Toolbar />

  <main class="stage">
    {#if board.loading}
      <div class="overlay">Loading…</div>
    {:else if board.error}
      <div class="overlay error">Backend error: {board.error}</div>
    {/if}
    <BoardCanvas />
  </main>

  <footer class="statusbar">
    <span>{board.active ? `${board.active.items.length} item(s)` : "—"}</span>
    {#if board.pasteError}
      <span class="paste-error" title={board.pasteError}>⚠ {board.pasteError}</span>
    {/if}
    <span class="spacer"></span>
    <span>Windows · offline · Tauri v2</span>
  </footer>
</div>

<style>
  .shell {
    display: grid;
    grid-template-rows: auto auto 1fr auto;
    height: 100vh;
    width: 100vw;
  }
  .titlebar {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 12px;
    background: var(--surface);
    border-bottom: 1px solid var(--border);
  }
  .brand {
    font-weight: 700;
    letter-spacing: 0.2px;
  }
  .board-name {
    color: var(--text-muted);
  }
  .badge.scratch {
    font-size: 11px;
    color: #fff;
    background: var(--scratch);
    border-radius: 4px;
    padding: 1px 6px;
    text-transform: uppercase;
    letter-spacing: 0.4px;
  }
  .spacer {
    flex: 1;
  }
  .board-switcher {
    background: var(--surface-2);
    color: var(--text-muted);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 3px 8px;
  }
  .stage {
    position: relative;
    overflow: hidden;
  }
  .overlay {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: color-mix(in srgb, var(--bg) 70%, transparent);
    z-index: 2;
    pointer-events: none;
  }
  .overlay.error {
    color: #ef4444;
  }
  .statusbar {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 4px 12px;
    font-size: 12px;
    color: var(--text-muted);
    background: var(--surface);
    border-top: 1px solid var(--border);
  }
  .paste-error {
    color: #ef4444;
    max-width: 60%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
