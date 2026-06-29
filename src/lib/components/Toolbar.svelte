<script lang="ts">
  // Tool strip (§10). M1 ships Paste + Select/pan + Delete + zoom controls.
  // Crop/Ellipse/Rectangle are placeholders enabled in M2.
  import { board } from "$lib/stores/board.svelte";

  const tools = [
    { id: "select", label: "Select", enabled: true, hint: "Select / move / pan" },
    { id: "crop", label: "Crop", enabled: false, hint: "Crop — M2" },
    { id: "ellipse", label: "Ellipse", enabled: false, hint: "Highlight ellipse — M2" },
    { id: "rect", label: "Rectangle", enabled: false, hint: "Highlight rectangle — M2" },
  ];

  let activeTool = $state("select");

  const center = () => ({ cx: board.viewport.w / 2, cy: board.viewport.h / 2 });
  function zoomIn() {
    const { cx, cy } = center();
    board.zoomAround(1.2, cx, cy);
  }
  function zoomOut() {
    const { cx, cy } = center();
    board.zoomAround(1 / 1.2, cx, cy);
  }
</script>

<div class="toolbar">
  <div class="group">
    <button class="primary" onclick={() => board.paste()} title="Paste clipboard (Ctrl+V)">
      Paste
    </button>
    <button
      disabled={!board.selectedId}
      onclick={() => board.removeSelected()}
      title="Delete selected (Del)"
    >
      Delete
    </button>
  </div>

  <div class="divider"></div>

  <div class="group">
    {#each tools as t (t.id)}
      <button
        class:active={activeTool === t.id}
        disabled={!t.enabled}
        title={t.hint}
        onclick={() => (activeTool = t.id)}
      >
        {t.label}
      </button>
    {/each}
  </div>

  <div class="spacer"></div>

  <div class="group zoom">
    <button onclick={zoomOut} title="Zoom out">−</button>
    <span class="zoom-label">{Math.round(board.camera.scale * 100)}%</span>
    <button onclick={zoomIn} title="Zoom in">+</button>
    <button onclick={() => board.resetView()} title="Reset view">Reset</button>
  </div>
</div>

<style>
  .toolbar {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 10px;
    background: var(--surface);
    border-bottom: 1px solid var(--border);
  }
  .group {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .divider {
    width: 1px;
    align-self: stretch;
    background: var(--border);
    margin: 2px 0;
  }
  .spacer {
    flex: 1;
  }
  button.primary {
    border-color: var(--accent);
    color: var(--accent);
    font-weight: 600;
  }
  button.active {
    border-color: var(--accent);
    color: var(--accent);
  }
  .zoom-label {
    min-width: 48px;
    text-align: center;
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
  }
</style>
