<script lang="ts">
  // M1 board surface: HTML5 Canvas 2D with a world→screen transform (§8.3).
  // Renders image / text / link items and supports select, drag-move,
  // corner-resize, z-order, pan, and zoom. Reads everything from the board store.
  import { onMount } from "svelte";
  import { board } from "$lib/stores/board.svelte";
  import type { Item } from "$lib/types";

  let wrapper: HTMLDivElement;
  let canvas: HTMLCanvasElement;
  let ctx: CanvasRenderingContext2D | null = null;

  let dpr = 1;
  let centered = false;
  let raf = 0;

  const imgCache = new Map<string, HTMLImageElement>();

  const GRID_STEP = 50; // world px
  const HANDLE = 9; // screen px
  const MIN_SIZE = 24; // world px
  const PAD = 12; // card padding, world px
  const LINE_H = 20; // text line height, world px

  type Corner = "nw" | "ne" | "sw" | "se";
  type Mode = "none" | "pan" | "move" | "resize";
  let mode: Mode = "none";
  let resizeCorner: Corner = "se";
  let startWorld = { x: 0, y: 0 };
  let origGeom = { x: 0, y: 0, w: 0, h: 0 };
  let lastClientX = 0;
  let lastClientY = 0;

  function cssVar(name: string): string {
    return (
      getComputedStyle(document.documentElement).getPropertyValue(name).trim() ||
      "#ccc"
    );
  }

  function resize() {
    if (!canvas || !wrapper) return;
    dpr = window.devicePixelRatio || 1;
    const rect = wrapper.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    canvas.style.width = `${rect.width}px`;
    canvas.style.height = `${rect.height}px`;
    board.viewport = { w: rect.width, h: rect.height };
    if (!centered && rect.width > 0) {
      board.resetView();
      centered = true;
    }
  }

  // --- coordinate helpers ---------------------------------------------------

  function toWorld(clientX: number, clientY: number) {
    const r = canvas.getBoundingClientRect();
    const { x, y, scale } = board.camera;
    return { x: (clientX - r.left - x) / scale, y: (clientY - r.top - y) / scale };
  }

  function sortedItems(): Item[] {
    return [...board.items].sort((a, b) => a.z - b.z);
  }

  function hitItem(wx: number, wy: number): Item | null {
    const items = sortedItems();
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      if (wx >= it.x && wx <= it.x + it.w && wy >= it.y && wy <= it.y + it.h) {
        return it;
      }
    }
    return null;
  }

  function handleAt(wx: number, wy: number, it: Item): Corner | null {
    const tol = HANDLE / board.camera.scale;
    const corners: Record<Corner, [number, number]> = {
      nw: [it.x, it.y],
      ne: [it.x + it.w, it.y],
      sw: [it.x, it.y + it.h],
      se: [it.x + it.w, it.y + it.h],
    };
    for (const [name, [cx, cy]] of Object.entries(corners) as [Corner, [number, number]][]) {
      if (Math.abs(wx - cx) <= tol && Math.abs(wy - cy) <= tol) return name;
    }
    return null;
  }

  // --- rendering ------------------------------------------------------------

  function roundRectPath(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    if (typeof c.roundRect === "function") {
      c.beginPath();
      c.roundRect(x, y, w, h, r);
    } else {
      c.beginPath();
      c.rect(x, y, w, h);
    }
  }

  function drawGrid(c: CanvasRenderingContext2D, cssW: number, cssH: number) {
    const { x, y, scale } = board.camera;
    const left = -x / scale;
    const top = -y / scale;
    const right = (cssW - x) / scale;
    const bottom = (cssH - y) / scale;

    c.lineWidth = 1 / scale;
    c.strokeStyle = cssVar("--grid");
    c.beginPath();
    for (let gx = Math.floor(left / GRID_STEP) * GRID_STEP; gx < right; gx += GRID_STEP) {
      c.moveTo(gx, top);
      c.lineTo(gx, bottom);
    }
    for (let gy = Math.floor(top / GRID_STEP) * GRID_STEP; gy < bottom; gy += GRID_STEP) {
      c.moveTo(left, gy);
      c.lineTo(right, gy);
    }
    c.stroke();
  }

  function wrapText(c: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
    const lines: string[] = [];
    for (const para of text.split(/\r?\n/)) {
      if (para === "") {
        lines.push("");
        continue;
      }
      let line = "";
      for (const word of para.split(/\s+/)) {
        const test = line ? `${line} ${word}` : word;
        if (c.measureText(test).width > maxWidth && line) {
          lines.push(line);
          line = word;
        } else {
          line = test;
        }
      }
      if (line) lines.push(line);
    }
    return lines;
  }

  function drawTextCard(c: CanvasRenderingContext2D, it: Item, isLink: boolean) {
    roundRectPath(c, it.x, it.y, it.w, it.h, 8);
    c.fillStyle = cssVar("--surface");
    c.fill();
    c.lineWidth = 1 / board.camera.scale;
    c.strokeStyle = cssVar("--border");
    c.stroke();

    const text = it.text_content ?? "";
    c.save();
    roundRectPath(c, it.x, it.y, it.w, it.h, 8);
    c.clip();
    c.font = "14px Inter, 'Segoe UI', sans-serif";
    c.textAlign = "left";
    c.textBaseline = "top";
    c.fillStyle = isLink ? cssVar("--accent") : cssVar("--text");

    const maxLines = Math.max(1, Math.floor((it.h - 2 * PAD) / LINE_H));
    const lines = wrapText(c, text, it.w - 2 * PAD);
    const shown = lines.slice(0, maxLines);
    if (lines.length > maxLines && shown.length) {
      shown[shown.length - 1] = `${shown[shown.length - 1].replace(/\s+\S*$/, "")} …`;
    }
    shown.forEach((ln, i) => c.fillText(ln, it.x + PAD, it.y + PAD + i * LINE_H));
    c.restore();
  }

  function drawImageItem(c: CanvasRenderingContext2D, it: Item) {
    const url = it.asset_id ? board.assetUrls[it.asset_id] : undefined;
    let img: HTMLImageElement | undefined;
    if (url && it.asset_id) {
      img = imgCache.get(it.asset_id);
      if (!img) {
        img = new Image();
        img.src = url;
        imgCache.set(it.asset_id, img);
      }
    }
    if (img && img.complete && img.naturalWidth > 0) {
      c.drawImage(img, it.x, it.y, it.w, it.h);
    } else {
      roundRectPath(c, it.x, it.y, it.w, it.h, 6);
      c.fillStyle = cssVar("--surface-2");
      c.fill();
      c.fillStyle = cssVar("--text-muted");
      c.font = "13px Inter, sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText("loading image…", it.x + it.w / 2, it.y + it.h / 2);
    }
  }

  function drawItem(c: CanvasRenderingContext2D, it: Item) {
    switch (it.type) {
      case "image":
      case "gif":
        drawImageItem(c, it);
        break;
      case "link":
        drawTextCard(c, it, true);
        break;
      default:
        drawTextCard(c, it, false);
    }
  }

  function drawSelection(c: CanvasRenderingContext2D) {
    const it = board.items.find((i) => i.id === board.selectedId);
    if (!it) return;
    const s = board.camera.scale;
    c.lineWidth = 1.5 / s;
    c.strokeStyle = cssVar("--accent");
    roundRectPath(c, it.x, it.y, it.w, it.h, 2);
    c.stroke();

    const hs = HANDLE / s;
    const corners = [
      [it.x, it.y],
      [it.x + it.w, it.y],
      [it.x, it.y + it.h],
      [it.x + it.w, it.y + it.h],
    ];
    for (const [cx, cy] of corners) {
      c.fillStyle = cssVar("--accent");
      c.fillRect(cx - hs / 2, cy - hs / 2, hs, hs);
      c.lineWidth = 1 / s;
      c.strokeStyle = "#fff";
      c.strokeRect(cx - hs / 2, cy - hs / 2, hs, hs);
    }
  }

  function draw() {
    raf = requestAnimationFrame(draw);
    if (!ctx) return;
    const cssW = canvas.width / dpr;
    const cssH = canvas.height / dpr;
    const { x, y, scale } = board.camera;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, x * dpr, y * dpr);
    drawGrid(ctx, cssW, cssH);
    for (const it of sortedItems()) drawItem(ctx, it);
    drawSelection(ctx);

    if (board.items.length === 0) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = cssVar("--text-muted");
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.font = "16px Inter, 'Segoe UI', sans-serif";
      ctx.fillText("Copy an image, text, or link — then press Ctrl+V", cssW / 2, cssH / 2 - 8);
      ctx.font = "12px Inter, 'Segoe UI', sans-serif";
      ctx.fillText("Scroll to zoom · drag to pan", cssW / 2, cssH / 2 + 14);
    }
  }

  // --- interaction ----------------------------------------------------------

  function onPointerDown(e: PointerEvent) {
    canvas.setPointerCapture(e.pointerId);
    const w = toWorld(e.clientX, e.clientY);

    const sel = board.items.find((i) => i.id === board.selectedId);
    if (sel) {
      const corner = handleAt(w.x, w.y, sel);
      if (corner) {
        mode = "resize";
        resizeCorner = corner;
        origGeom = { x: sel.x, y: sel.y, w: sel.w, h: sel.h };
        startWorld = w;
        return;
      }
    }

    const hit = hitItem(w.x, w.y);
    if (hit) {
      board.select(hit.id);
      board.bringToFront(hit.id);
      mode = "move";
      origGeom = { x: hit.x, y: hit.y, w: hit.w, h: hit.h };
      startWorld = w;
    } else {
      board.select(null);
      mode = "pan";
      lastClientX = e.clientX;
      lastClientY = e.clientY;
    }
  }

  function onPointerMove(e: PointerEvent) {
    if (mode === "none") return;
    if (mode === "pan") {
      board.pan(e.clientX - lastClientX, e.clientY - lastClientY);
      lastClientX = e.clientX;
      lastClientY = e.clientY;
      return;
    }
    if (!board.selectedId) return;
    const w = toWorld(e.clientX, e.clientY);
    const dx = w.x - startWorld.x;
    const dy = w.y - startWorld.y;

    if (mode === "move") {
      board.patchItem(board.selectedId, { x: origGeom.x + dx, y: origGeom.y + dy });
      return;
    }

    // resize
    let { x, y, w: nw, h: nh } = origGeom;
    if (resizeCorner === "se") {
      nw = origGeom.w + dx;
      nh = origGeom.h + dy;
    } else if (resizeCorner === "ne") {
      y = origGeom.y + dy;
      nw = origGeom.w + dx;
      nh = origGeom.h - dy;
    } else if (resizeCorner === "sw") {
      x = origGeom.x + dx;
      nw = origGeom.w - dx;
      nh = origGeom.h + dy;
    } else {
      x = origGeom.x + dx;
      y = origGeom.y + dy;
      nw = origGeom.w - dx;
      nh = origGeom.h - dy;
    }
    if (nw < MIN_SIZE) {
      if (resizeCorner === "nw" || resizeCorner === "sw") x = origGeom.x + origGeom.w - MIN_SIZE;
      nw = MIN_SIZE;
    }
    if (nh < MIN_SIZE) {
      if (resizeCorner === "nw" || resizeCorner === "ne") y = origGeom.y + origGeom.h - MIN_SIZE;
      nh = MIN_SIZE;
    }
    board.patchItem(board.selectedId, { x, y, w: nw, h: nh });
  }

  function onPointerUp(e: PointerEvent) {
    if ((mode === "move" || mode === "resize") && board.selectedId) {
      board.persistItem(board.selectedId);
    }
    mode = "none";
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  }

  function onWheel(e: WheelEvent) {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    board.zoomAround(factor, e.clientX - r.left, e.clientY - r.top);
  }

  function onKey(e: KeyboardEvent) {
    if (e.ctrlKey && (e.key === "v" || e.key === "V")) {
      e.preventDefault();
      board.paste();
    } else if (e.key === "Delete") {
      board.removeSelected();
    } else if (e.key === "Escape") {
      board.select(null);
    }
  }

  onMount(() => {
    ctx = canvas.getContext("2d");
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrapper);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
    };
  });
</script>

<div class="canvas-wrapper" bind:this={wrapper}>
  <canvas
    bind:this={canvas}
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={onPointerUp}
    onpointerleave={onPointerUp}
  ></canvas>
</div>

<style>
  .canvas-wrapper {
    width: 100%;
    height: 100%;
    background: var(--canvas-bg);
    overflow: hidden;
  }
  canvas {
    display: block;
    touch-action: none;
    cursor: grab;
  }
  canvas:active {
    cursor: grabbing;
  }
</style>
