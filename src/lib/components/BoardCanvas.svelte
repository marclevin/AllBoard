<script lang="ts">
  // Board surface (§8.3): HTML5 Canvas 2D with a world→screen transform.
  // M2 adds: editable text/link DOM overlay, non-destructive crop overlay,
  // ellipse/rect annotations (a layer above items), and unified undo/redo keys.
  // Reads everything from the board store.
  import { onMount } from "svelte";
  import { board } from "$lib/stores/board.svelte";
  import type { Annotation, Item, ShapeKind } from "$lib/types";

  let wrapper: HTMLDivElement;
  let canvas: HTMLCanvasElement;
  let ctx: CanvasRenderingContext2D | null = null;

  // Text/link edit overlay element + draft + style (recomputed each frame).
  let textArea = $state<HTMLTextAreaElement | null>(null);
  let linkInput = $state<HTMLInputElement | null>(null);
  let editDraft = $state("");
  let overlayStyle = $state("");
  let lastEditingId: string | null = null;

  let dpr = 1;
  let centered = false;
  let raf = 0;

  const imgCache = new Map<string, HTMLImageElement>();

  const GRID_STEP = 50; // world px
  const HANDLE = 9; // screen px
  const MIN_SIZE = 24; // world px
  const PAD = 12; // card padding, world px
  const LINE_H = 20; // text line height, world px
  const ANNOT_STROKE = 4; // annotation stroke, screen px (scaled by 1/scale)

  type Corner = "nw" | "ne" | "sw" | "se";
  type EdgeMid = "n" | "s" | "e" | "w";
  type Handle = Corner | EdgeMid;
  type Mode =
    | "none"
    | "pan"
    | "move"
    | "resize"
    | "ann-create"
    | "ann-move"
    | "ann-resize"
    | "crop-move"
    | "crop-resize";
  let mode: Mode = "none";
  let resizeCorner: Corner = "se";
  let annHandle: Handle = "se";
  let cropHandle: Handle = "se";
  let startWorld = { x: 0, y: 0 };
  let origGeom = { x: 0, y: 0, w: 0, h: 0, z: 0 };
  let origAnn = { x: 0, y: 0, w: 0, h: 0, z: 0, color: "" };
  let lastClientX = 0;
  let lastClientY = 0;

  // Annotation draw-create session.
  let createShape: ShapeKind = "rect";
  let createStart = { x: 0, y: 0 };
  let createCur = { x: 0, y: 0 };

  // --- Crop session (ephemeral; world space) ---------------------------------
  type CropSession = {
    id: string;
    img: HTMLImageElement;
    NW: number; // natural width
    NH: number; // natural height
    Av: { ax: number; ay: number; aw: number; ah: number }; // visible asset rect (px)
    B: { x: number; y: number; w: number; h: number }; // box at entry (world)
    kx: number; // asset-px per world-px
    ky: number;
    fullDst: { x: number; y: number; w: number; h: number }; // full image in world
    F: { x: number; y: number; w: number; h: number }; // current crop frame (world)
  };
  let crop = $state<CropSession | null>(null);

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

  function sortedAnnotations(): Annotation[] {
    return [...board.annotations].sort((a, b) => a.z - b.z);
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

  // Filled-bbox hit test for annotations (front-to-back). Ellipse uses the
  // ellipse equation; rect uses the bbox (§5).
  function hitAnnotation(wx: number, wy: number): Annotation | null {
    const anns = sortedAnnotations();
    for (let i = anns.length - 1; i >= 0; i--) {
      const a = anns[i];
      if (a.shape === "rect") {
        if (wx >= a.x && wx <= a.x + a.w && wy >= a.y && wy <= a.y + a.h) return a;
      } else {
        const cx = a.x + a.w / 2;
        const cy = a.y + a.h / 2;
        const rx = a.w / 2;
        const ry = a.h / 2;
        if (rx <= 0 || ry <= 0) continue;
        const nx = (wx - cx) / rx;
        const ny = (wy - cy) / ry;
        if (nx * nx + ny * ny <= 1) return a;
      }
    }
    return null;
  }

  // Corner handle test for items (resize).
  function handleAt(wx: number, wy: number, b: { x: number; y: number; w: number; h: number }): Corner | null {
    const tol = HANDLE / board.camera.scale;
    const corners: Record<Corner, [number, number]> = {
      nw: [b.x, b.y],
      ne: [b.x + b.w, b.y],
      sw: [b.x, b.y + b.h],
      se: [b.x + b.w, b.y + b.h],
    };
    for (const [name, [cx, cy]] of Object.entries(corners) as [Corner, [number, number]][]) {
      if (Math.abs(wx - cx) <= tol && Math.abs(wy - cy) <= tol) return name;
    }
    return null;
  }

  // 8-handle test (corners + edge midpoints) for annotations / crop frame.
  function handle8At(
    wx: number,
    wy: number,
    b: { x: number; y: number; w: number; h: number },
  ): Handle | null {
    const tol = HANDLE / board.camera.scale;
    const mx = b.x + b.w / 2;
    const my = b.y + b.h / 2;
    const pts: Record<Handle, [number, number]> = {
      nw: [b.x, b.y],
      ne: [b.x + b.w, b.y],
      sw: [b.x, b.y + b.h],
      se: [b.x + b.w, b.y + b.h],
      n: [mx, b.y],
      s: [mx, b.y + b.h],
      w: [b.x, my],
      e: [b.x + b.w, my],
    };
    for (const [name, [cx, cy]] of Object.entries(pts) as [Handle, [number, number]][]) {
      if (Math.abs(wx - cx) <= tol && Math.abs(wy - cy) <= tol) return name;
    }
    return null;
  }

  // Resize a box by dragging `h` from origin geom `o` by (dx,dy). Clamp >= min.
  function resizeBox(
    o: { x: number; y: number; w: number; h: number },
    h: Handle,
    dx: number,
    dy: number,
    min: number,
  ): { x: number; y: number; w: number; h: number } {
    let x = o.x;
    let y = o.y;
    let w = o.w;
    let hh = o.h;
    const west = h === "nw" || h === "sw" || h === "w";
    const east = h === "ne" || h === "se" || h === "e";
    const north = h === "nw" || h === "ne" || h === "n";
    const south = h === "sw" || h === "se" || h === "s";
    if (east) w = o.w + dx;
    if (west) {
      x = o.x + dx;
      w = o.w - dx;
    }
    if (south) hh = o.h + dy;
    if (north) {
      y = o.y + dy;
      hh = o.h - dy;
    }
    if (w < min) {
      if (west) x = o.x + o.w - min;
      w = min;
    }
    if (hh < min) {
      if (north) y = o.y + o.h - min;
      hh = min;
    }
    return { x, y, w, h: hh };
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

    // The DOM overlay renders the text while editing — skip canvas text then.
    if (board.editingId === it.id) return;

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

  function getImage(it: Item): HTMLImageElement | undefined {
    const url = it.asset_id ? board.assetUrls[it.asset_id] : undefined;
    if (!url || !it.asset_id) return undefined;
    let img = imgCache.get(it.asset_id);
    if (!img) {
      img = new Image();
      img.src = url;
      imgCache.set(it.asset_id, img);
    }
    return img;
  }

  function drawImageItem(c: CanvasRenderingContext2D, it: Item) {
    const img = getImage(it);
    if (img && img.complete && img.naturalWidth > 0) {
      // Non-destructive crop: source sub-rect in asset px (NULL = full image).
      const sx = it.crop_x ?? 0;
      const sy = it.crop_y ?? 0;
      const sw = it.crop_w ?? img.naturalWidth;
      const sh = it.crop_h ?? img.naturalHeight;
      c.drawImage(img, sx, sy, sw, sh, it.x, it.y, it.w, it.h);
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

  function drawAnnotation(c: CanvasRenderingContext2D, a: Annotation) {
    const s = board.camera.scale;
    c.lineWidth = ANNOT_STROKE / s;
    c.strokeStyle = a.color;
    if (a.shape === "rect") {
      c.beginPath();
      c.rect(a.x, a.y, a.w, a.h);
      c.stroke();
    } else {
      const cx = a.x + a.w / 2;
      const cy = a.y + a.h / 2;
      const rx = Math.max(0, a.w / 2);
      const ry = Math.max(0, a.h / 2);
      c.beginPath();
      c.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      c.stroke();
    }
  }

  // 4-corner selection handles (items + crop-frame corners reuse this).
  function drawCornerHandles(
    c: CanvasRenderingContext2D,
    b: { x: number; y: number; w: number; h: number },
  ) {
    const s = board.camera.scale;
    const hs = HANDLE / s;
    const corners = [
      [b.x, b.y],
      [b.x + b.w, b.y],
      [b.x, b.y + b.h],
      [b.x + b.w, b.y + b.h],
    ];
    for (const [cx, cy] of corners) {
      c.fillStyle = cssVar("--accent");
      c.fillRect(cx - hs / 2, cy - hs / 2, hs, hs);
      c.lineWidth = 1 / s;
      c.strokeStyle = "#fff";
      c.strokeRect(cx - hs / 2, cy - hs / 2, hs, hs);
    }
  }

  // 8 handles (corners + edge midpoints) for annotations / crop frame.
  function drawHandles(
    c: CanvasRenderingContext2D,
    b: { x: number; y: number; w: number; h: number },
  ) {
    const s = board.camera.scale;
    const hs = HANDLE / s;
    const mx = b.x + b.w / 2;
    const my = b.y + b.h / 2;
    const pts = [
      [b.x, b.y],
      [b.x + b.w, b.y],
      [b.x, b.y + b.h],
      [b.x + b.w, b.y + b.h],
      [mx, b.y],
      [mx, b.y + b.h],
      [b.x, my],
      [b.x + b.w, my],
    ];
    for (const [cx, cy] of pts) {
      c.fillStyle = cssVar("--accent");
      c.fillRect(cx - hs / 2, cy - hs / 2, hs, hs);
      c.lineWidth = 1 / s;
      c.strokeStyle = "#fff";
      c.strokeRect(cx - hs / 2, cy - hs / 2, hs, hs);
    }
  }

  function drawSelection(c: CanvasRenderingContext2D) {
    if (crop) return; // crop overlay owns the selection visuals.
    const s = board.camera.scale;
    if (board.selectedKind === "item" && board.selectedId) {
      const it = board.items.find((i) => i.id === board.selectedId);
      if (!it) return;
      c.lineWidth = 1.5 / s;
      c.strokeStyle = cssVar("--accent");
      roundRectPath(c, it.x, it.y, it.w, it.h, 2);
      c.stroke();
      drawCornerHandles(c, it);
    } else if (board.selectedKind === "annotation" && board.selectedId) {
      const a = board.annotations.find((x) => x.id === board.selectedId);
      if (!a) return;
      c.lineWidth = 1.5 / s;
      c.strokeStyle = cssVar("--accent");
      c.beginPath();
      c.rect(a.x, a.y, a.w, a.h);
      c.stroke();
      drawHandles(c, a);
    }
  }

  // Live annotation draw-create preview.
  function drawCreatePreview(c: CanvasRenderingContext2D) {
    if (mode !== "ann-create") return;
    const x = Math.min(createStart.x, createCur.x);
    const y = Math.min(createStart.y, createCur.y);
    const w = Math.abs(createCur.x - createStart.x);
    const h = Math.abs(createCur.y - createStart.y);
    const s = board.camera.scale;
    c.lineWidth = ANNOT_STROKE / s;
    c.strokeStyle = board.currentColor;
    if (createShape === "rect") {
      c.beginPath();
      c.rect(x, y, w, h);
      c.stroke();
    } else {
      c.beginPath();
      c.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
      c.stroke();
    }
  }

  function drawCropOverlay(c: CanvasRenderingContext2D) {
    if (!crop) return;
    // If the cropped item disappeared (deleted elsewhere / board switch / reload),
    // tear the session down instead of stranding the overlay (review #3).
    if (!board.items.find((i) => i.id === crop!.id)) {
      cancelCrop();
      return;
    }
    const s = board.camera.scale;
    const { img, fullDst, F } = crop;
    // Faint full image (so the frame can be dragged outward).
    c.save();
    c.globalAlpha = 0.28;
    c.drawImage(
      img,
      0,
      0,
      crop.NW,
      crop.NH,
      fullDst.x,
      fullDst.y,
      fullDst.w,
      fullDst.h,
    );
    c.restore();
    // Dim everything, then punch the frame back to full opacity.
    c.save();
    c.fillStyle = "rgba(0,0,0,0.45)";
    c.fillRect(fullDst.x, fullDst.y, fullDst.w, fullDst.h);
    c.restore();
    // The selected (kept) region at full opacity.
    const ax = crop.Av.ax + (F.x - crop.B.x) * crop.kx;
    const ay = crop.Av.ay + (F.y - crop.B.y) * crop.ky;
    const aw = F.w * crop.kx;
    const ah = F.h * crop.ky;
    c.save();
    c.beginPath();
    c.rect(F.x, F.y, F.w, F.h);
    c.clip();
    c.drawImage(img, ax, ay, aw, ah, F.x, F.y, F.w, F.h);
    c.restore();
    // Frame outline + handles.
    c.lineWidth = 1.5 / s;
    c.strokeStyle = cssVar("--accent");
    c.beginPath();
    c.rect(F.x, F.y, F.w, F.h);
    c.stroke();
    drawHandles(c, F);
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
    // Annotations always render in a later loop (a layer above items).
    for (const a of sortedAnnotations()) drawAnnotation(ctx, a);
    drawCreatePreview(ctx);
    drawSelection(ctx);
    drawCropOverlay(ctx);

    // Keep the text/link overlay glued to canvas coordinates.
    placeOverlay();

    if (board.items.length === 0 && board.annotations.length === 0) {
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

  // --- text/link overlay (§5) -----------------------------------------------

  function placeOverlay() {
    const id = board.editingId;
    if (!id) {
      lastEditingId = null;
      return;
    }
    const it = board.items.find((i) => i.id === id);
    if (!it) {
      // Item vanished mid-edit (deleted / board switch) — drop the overlay.
      board.cancelEdit();
      lastEditingId = null;
      return;
    }
    const { x, y, scale } = board.camera;
    // Canvas fills the wrapper at (0,0), so canvas-rel == wrapper-rel.
    const left = it.x * scale + x;
    const top = it.y * scale + y;
    const width = it.w * scale;
    const height = it.h * scale;
    const isLink = it.type === "link";
    const color = isLink ? cssVar("--accent") : cssVar("--text");
    overlayStyle =
      `left:${left}px;top:${top}px;width:${width}px;height:${height}px;` +
      `padding:${PAD * scale}px;font-size:${14 * scale}px;` +
      `line-height:${LINE_H * scale}px;border-radius:${8 * scale}px;` +
      `color:${color};`;

    // First frame of a new edit: seed the draft and focus.
    if (lastEditingId !== id) {
      lastEditingId = id;
      editDraft = it.text_content ?? "";
      queueMicrotask(() => {
        const el = isLink ? linkInput : textArea;
        if (el) {
          el.focus();
          el.select();
        }
      });
    }
  }

  function commitOverlay() {
    if (board.editingId == null) return; // Esc/blur double-fire guard (§6).
    board.commitEdit(editDraft);
  }

  function onOverlayKey(e: KeyboardEvent, isLink: boolean) {
    // Block global undo/redo so the textbox keeps native undo (§6).
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      board.cancelEdit();
      canvas.focus();
      return;
    }
    if (e.key === "Enter") {
      if (isLink) {
        e.preventDefault();
        commitOverlay();
        canvas.focus();
      } else if (!e.shiftKey) {
        // textarea: plain Enter commits, Shift+Enter = newline,
        // Ctrl/Cmd+Enter always commits (newline branch never reached here).
        e.preventDefault();
        commitOverlay();
        canvas.focus();
      } else if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        commitOverlay();
        canvas.focus();
      }
    }
  }

  // --- crop session ----------------------------------------------------------

  function beginCrop() {
    if (!board.isImageSelected || !board.selectedId) return;
    const it = board.items.find((i) => i.id === board.selectedId);
    if (!it) return;
    const img = getImage(it);
    if (!img || !img.complete || img.naturalWidth <= 0) return;
    const NW = img.naturalWidth;
    const NH = img.naturalHeight;
    const Av = {
      ax: it.crop_x ?? 0,
      ay: it.crop_y ?? 0,
      aw: it.crop_w ?? NW,
      ah: it.crop_h ?? NH,
    };
    const B = { x: it.x, y: it.y, w: it.w, h: it.h };
    const kx = Av.aw / B.w;
    const ky = Av.ah / B.h;
    // World rect covering the full natural image (frame may exceed B to undo a crop).
    const fullDst = {
      x: B.x + (0 - Av.ax) / kx,
      y: B.y + (0 - Av.ay) / ky,
      w: NW / kx,
      h: NH / ky,
    };
    crop = { id: it.id, img, NW, NH, Av, B, kx, ky, fullDst, F: { ...B } };
    board.setTool("crop");
  }

  function clampFrameToFull(f: { x: number; y: number; w: number; h: number }) {
    if (!crop) return f;
    const fd = crop.fullDst;
    let { x, y, w, h } = f;
    if (w < MIN_SIZE) w = MIN_SIZE;
    if (h < MIN_SIZE) h = MIN_SIZE;
    if (x < fd.x) x = fd.x;
    if (y < fd.y) y = fd.y;
    if (x + w > fd.x + fd.w) x = fd.x + fd.w - w;
    if (y + h > fd.y + fd.h) y = fd.y + fd.h - h;
    // If the image is smaller than MIN_SIZE in world units, just pin to full.
    if (w > fd.w) {
      x = fd.x;
      w = fd.w;
    }
    if (h > fd.h) {
      y = fd.y;
      h = fd.h;
    }
    return { x, y, w, h };
  }

  function confirmCrop() {
    if (!crop) return;
    const { F, Av, B, kx, ky, NW, NH } = crop;
    let apx = Av.ax + (F.x - B.x) * kx;
    let apy = Av.ay + (F.y - B.y) * ky;
    let apw = F.w * kx;
    let aph = F.h * ky;
    apx = Math.max(0, Math.min(NW, Math.round(apx)));
    apy = Math.max(0, Math.min(NH, Math.round(apy)));
    apw = Math.round(apw);
    aph = Math.round(aph);
    if (apx + apw > NW) apw = NW - apx;
    if (apy + aph > NH) aph = NH - apy;
    apw = Math.max(1, apw);
    aph = Math.max(1, aph);
    // Frame ≈ full image → store NULL (canonical uncropped).
    const isFull = apx === 0 && apy === 0 && apw === NW && aph === NH;
    const newCrop = isFull ? null : { x: apx, y: apy, w: apw, h: aph };
    const newBox = { x: F.x, y: F.y, w: F.w, h: F.h };
    const id = crop.id;
    crop = null;
    board.setTool("select");
    board.applyCrop(id, newCrop, newBox);
  }

  function cancelCrop() {
    crop = null;
    board.setTool("select");
  }

  // --- interaction ----------------------------------------------------------

  function isEditing(): boolean {
    return board.editingId != null;
  }

  function onPointerDown(e: PointerEvent) {
    if (isEditing()) return; // overlay owns input while editing (§6).
    canvas.setPointerCapture(e.pointerId);
    canvas.focus();
    const w = toWorld(e.clientX, e.clientY);

    // Crop session intercepts all pointer input.
    if (crop) {
      const h = handle8At(w.x, w.y, crop.F);
      if (h) {
        mode = "crop-resize";
        cropHandle = h;
        origGeom = { ...crop.F, z: 0 };
        startWorld = w;
        return;
      }
      const inside =
        w.x >= crop.F.x &&
        w.x <= crop.F.x + crop.F.w &&
        w.y >= crop.F.y &&
        w.y <= crop.F.y + crop.F.h;
      if (inside) {
        mode = "crop-move";
        origGeom = { ...crop.F, z: 0 };
        startWorld = w;
      }
      return;
    }

    // Drawing tools: start a draw-create gesture.
    if (board.tool === "ellipse" || board.tool === "rect") {
      mode = "ann-create";
      createShape = board.tool;
      createStart = w;
      createCur = w;
      return;
    }

    // Annotation handle/move (when an annotation is selected).
    if (board.selectedKind === "annotation" && board.selectedId) {
      const a = board.annotations.find((x) => x.id === board.selectedId);
      if (a) {
        const h = handle8At(w.x, w.y, a);
        if (h) {
          mode = "ann-resize";
          annHandle = h;
          origAnn = { x: a.x, y: a.y, w: a.w, h: a.h, z: a.z, color: a.color };
          startWorld = w;
          return;
        }
      }
    }

    // Item resize (when an item is selected).
    if (board.selectedKind === "item" && board.selectedId) {
      const sel = board.items.find((i) => i.id === board.selectedId);
      if (sel) {
        const corner = handleAt(w.x, w.y, sel);
        if (corner) {
          mode = "resize";
          resizeCorner = corner;
          origGeom = { x: sel.x, y: sel.y, w: sel.w, h: sel.h, z: sel.z };
          startWorld = w;
          return;
        }
      }
    }

    // Annotations sit above items: hit-test them first.
    const annHit = hitAnnotation(w.x, w.y);
    if (annHit) {
      board.selectAnnotation(annHit.id);
      mode = "ann-move";
      origAnn = {
        x: annHit.x,
        y: annHit.y,
        w: annHit.w,
        h: annHit.h,
        z: annHit.z,
        color: annHit.color,
      };
      startWorld = w;
      return;
    }

    const hit = hitItem(w.x, w.y);
    if (hit) {
      board.select(hit.id);
      // Capture the OLD z. The raise is deferred to the first real move (see
      // onPointerMove) so a pure select-click records nothing and never wipes
      // the redo stack (review #1); move + raise still fold into one command.
      origGeom = { x: hit.x, y: hit.y, w: hit.w, h: hit.h, z: hit.z };
      mode = "move";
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
    const w = toWorld(e.clientX, e.clientY);
    const dx = w.x - startWorld.x;
    const dy = w.y - startWorld.y;

    if (mode === "ann-create") {
      createCur = w;
      return;
    }

    if (mode === "crop-move" && crop) {
      crop.F = clampFrameToFull({
        x: origGeom.x + dx,
        y: origGeom.y + dy,
        w: origGeom.w,
        h: origGeom.h,
      });
      return;
    }
    if (mode === "crop-resize" && crop) {
      crop.F = clampFrameToFull(resizeBox(origGeom, cropHandle, dx, dy, MIN_SIZE));
      return;
    }

    if (mode === "ann-move" && board.selectedId) {
      board.patchAnnotation(board.selectedId, {
        x: origAnn.x + dx,
        y: origAnn.y + dy,
      });
      return;
    }
    if (mode === "ann-resize" && board.selectedId) {
      const b = resizeBox(origAnn, annHandle, dx, dy, MIN_SIZE);
      board.patchAnnotation(board.selectedId, b);
      return;
    }

    if (!board.selectedId) return;
    if (mode === "move") {
      // Raise z only once a real move begins (idempotent, local-only, not
      // recorded on its own); commitGeometry folds it into the one move
      // command on pointer-up (review #1).
      if (dx !== 0 || dy !== 0) board.bringToFront(board.selectedId);
      board.patchItem(board.selectedId, { x: origGeom.x + dx, y: origGeom.y + dy });
      return;
    }
    if (mode === "resize") {
      const b = resizeBox(origGeom, resizeCorner, dx, dy, MIN_SIZE);
      board.patchItem(board.selectedId, b);
    }
  }

  function onPointerUp(e: PointerEvent) {
    const finishedMode = mode;
    mode = "none";
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }

    if (finishedMode === "ann-create") {
      const x = Math.min(createStart.x, createCur.x);
      const y = Math.min(createStart.y, createCur.y);
      const ww = Math.abs(createCur.x - createStart.x);
      const hh = Math.abs(createCur.y - createStart.y);
      // Reset to select after a single-use draw (tool-lock deferred).
      board.setTool("select");
      if (ww >= MIN_SIZE && hh >= MIN_SIZE) {
        board.addAnnotationAt(createShape, { x, y, w: ww, h: hh });
      }
      return;
    }

    if ((finishedMode === "move" || finishedMode === "resize") && board.selectedId) {
      board.commitGeometry(board.selectedId, origGeom);
      return;
    }

    if (
      (finishedMode === "ann-move" || finishedMode === "ann-resize") &&
      board.selectedId
    ) {
      board.commitAnnotationGeometry(board.selectedId, origAnn);
    }
    // crop-move / crop-resize: no commit on pointer-up (confirmed via Enter/C).
  }

  function onDblClick(e: MouseEvent) {
    if (isEditing() || crop) return;
    const w = toWorld(e.clientX, e.clientY);
    const hit = hitItem(w.x, w.y);
    if (hit && (hit.type === "text" || hit.type === "link")) {
      board.beginEdit(hit.id);
    }
  }

  function onWheel(e: WheelEvent) {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    board.zoomAround(factor, e.clientX - r.left, e.clientY - r.top);
  }

  function onKey(e: KeyboardEvent) {
    // While the text overlay is focused, let it handle keys (incl. native undo).
    if (isEditing()) return;

    // Undo / redo (block WebView native undo).
    const meta = e.ctrlKey || e.metaKey;
    if (meta && (e.key === "z" || e.key === "Z")) {
      e.preventDefault();
      if (e.shiftKey) board.history.redo();
      else board.history.undo();
      return;
    }
    if (meta && (e.key === "y" || e.key === "Y")) {
      e.preventDefault();
      board.history.redo();
      return;
    }

    if (meta && (e.key === "v" || e.key === "V")) {
      e.preventDefault();
      board.paste();
      return;
    }

    if (e.key === "Delete") {
      // Delete during a crop session cancels the crop, not the item (review #3).
      if (crop) {
        cancelCrop();
        return;
      }
      board.removeSelected();
      return;
    }

    if (e.key === "Enter") {
      if (crop) {
        e.preventDefault();
        confirmCrop();
      }
      return;
    }

    if (e.key === "Escape") {
      // Precedence: crop → tool→select → deselect.
      if (crop) {
        cancelCrop();
      } else if (board.tool !== "select") {
        board.setTool("select");
      } else {
        board.select(null);
      }
      return;
    }

    // Tool shortcuts (only when not typing in the overlay).
    if (!meta) {
      if (e.key === "v" || e.key === "V") board.setTool("select");
      else if (e.key === "o" || e.key === "O") board.setTool("ellipse");
      else if (e.key === "r" || e.key === "R") board.setTool("rect");
      else if (e.key === "c" || e.key === "C") {
        if (crop) confirmCrop();
        else if (board.isImageSelected) beginCrop();
      }
    }
  }

  // Selecting the crop tool (toolbar button OR the 'c' shortcut) enters a crop
  // session on the selected image. Without this the button only set board.tool
  // and nothing happened (review #4). Guarded by `!crop` so it runs once.
  $effect(() => {
    if (board.tool === "crop" && !crop && board.isImageSelected) beginCrop();
  });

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

  // Cursor reflects the active tool.
  const cursorClass = $derived(
    crop
      ? "crop"
      : board.tool === "ellipse" || board.tool === "rect"
        ? "crosshair"
        : "",
  );
</script>

<div class="canvas-wrapper" bind:this={wrapper}>
  <canvas
    bind:this={canvas}
    tabindex="-1"
    class={cursorClass}
    ondblclick={onDblClick}
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={onPointerUp}
    onpointerleave={onPointerUp}
  ></canvas>

  {#if board.editingId}
    {#if board.items.find((i) => i.id === board.editingId)?.type === "link"}
      <input
        class="edit-overlay link"
        style={overlayStyle}
        bind:this={linkInput}
        bind:value={editDraft}
        onkeydown={(e) => onOverlayKey(e, true)}
        onblur={commitOverlay}
      />
    {:else}
      <textarea
        class="edit-overlay"
        style={overlayStyle}
        bind:this={textArea}
        bind:value={editDraft}
        onkeydown={(e) => onOverlayKey(e, false)}
        onblur={commitOverlay}
      ></textarea>
    {/if}
  {/if}
</div>

<style>
  .canvas-wrapper {
    position: relative;
    width: 100%;
    height: 100%;
    background: var(--canvas-bg);
    overflow: hidden;
  }
  canvas {
    display: block;
    touch-action: none;
    cursor: grab;
    outline: none;
  }
  canvas:active {
    cursor: grabbing;
  }
  canvas.crosshair {
    cursor: crosshair;
  }
  canvas.crop {
    cursor: crosshair;
  }
  .edit-overlay {
    position: absolute;
    box-sizing: border-box;
    margin: 0;
    background: var(--surface);
    border: 1.5px solid var(--accent);
    font-family: Inter, "Segoe UI", sans-serif;
    resize: none;
    overflow: hidden;
    outline: none;
    z-index: 3;
  }
</style>
