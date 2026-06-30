<script lang="ts">
  // Tool strip (§10 / M2). Paste + Select + Crop + Ellipse + Rectangle, Undo/Redo,
  // a contextual color-swatch row, and zoom controls. The active tool lives in
  // the store (`board.tool`) — there is no Toolbar-local tool state.
  import { board } from "$lib/stores/board.svelte";
  import { PALETTE, type Tool } from "$lib/palette";

  const tools: { id: Tool; label: string; hint: string }[] = [
    { id: "select", label: "Select", hint: "Select / move / pan (V)" },
    { id: "crop", label: "Crop", hint: "Crop selected image (C)" },
    { id: "ellipse", label: "Ellipse", hint: "Highlight ellipse (O)" },
    { id: "rect", label: "Rectangle", hint: "Highlight rectangle (R)" },
  ];

  // The swatch row is visible while a drawing tool is active or an annotation
  // is selected (so it can be recolored).
  const showSwatches = $derived(
    board.tool === "ellipse" ||
      board.tool === "rect" ||
      board.selectedKind === "annotation",
  );

  function pickTool(id: Tool) {
    if (id === "crop" && !board.isImageSelected) return;
    board.setTool(id);
  }

  function pickColor(hex: string) {
    // Recolors the selected annotation (undoable) and sets the next-draw color.
    board.recolorSelectedAnnotation(hex);
  }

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
    <button
      disabled={!board.canUndo}
      onclick={() => board.history.undo()}
      title="Undo (Ctrl+Z)"
    >
      Undo
    </button>
    <button
      disabled={!board.canRedo}
      onclick={() => board.history.redo()}
      title="Redo (Ctrl+Shift+Z / Ctrl+Y)"
    >
      Redo
    </button>
  </div>

  <div class="divider"></div>

  <div class="group">
    {#each tools as t (t.id)}
      <button
        class:active={board.tool === t.id}
        disabled={t.id === "crop" && !board.isImageSelected}
        title={t.hint}
        onclick={() => pickTool(t.id)}
      >
        {t.label}
      </button>
    {/each}
  </div>

  {#if showSwatches}
    <div class="divider"></div>
    <div class="group swatches">
      {#each PALETTE as hex (hex)}
        <button
          class="swatch"
          class:active={board.currentColor === hex}
          style="--swatch: {hex}"
          title={hex}
          aria-label={`Color ${hex}`}
          onclick={() => pickColor(hex)}
        ></button>
      {/each}
    </div>
  {/if}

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
  .swatches {
    gap: 3px;
  }
  button.swatch {
    width: 20px;
    height: 20px;
    padding: 0;
    border-radius: 50%;
    background: var(--swatch);
    border: 1px solid var(--border);
    cursor: pointer;
  }
  button.swatch.active {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .zoom-label {
    min-width: 48px;
    text-align: center;
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
  }
</style>
