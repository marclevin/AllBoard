# AllBoard — Design Specification

> **Status:** Draft v1.0
> **Date:** 2026-06-29
> **Owner:** marclevin.sa@gmail.com
> **Primary platform:** Windows 11 desktop (cross-platform deferred to P2)
> **Stack:** Tauri v2 — Rust backend + web-technology frontend
> **Persistence:** Local-first, offline, persistent boards with disposable scratch boards
>
> _Assembled from the parallel section drafts and consistency-critic pass. Priority labels: **P0** = v1 MVP, **P1** = next, **P2** = later. Requirements use RFC 2119 keywords (MUST/SHOULD/MAY)._

## Table of Contents

- [1. Introduction & Overview](#1-introduction-overview)
- [2. Goals, Non-Goals & Scope](#2-goals-nongoals-scope)
- [3. Glossary & Base Truths / Assumptions](#3-glossary-base-truths-assumptions)
- [4. Personas & User Stories](#4-personas-user-stories)
- [5. Use Cases & Primary Flows](#5-use-cases-primary-flows)
- [6. Functional Requirements](#6-functional-requirements)
- [7. Non-Functional Requirements](#7-nonfunctional-requirements)
- [8. System Architecture](#8-system-architecture)
- [9. Data Model & Persistence](#9-data-model-persistence)
- [10. UI/UX Design & Interaction](#10-uiux-design-interaction)
- [11. Clipboard & Content Ingestion](#11-clipboard-content-ingestion)
- [12. Annotation & Editing Engine](#12-annotation-editing-engine)
- [13. Security & Privacy](#13-security-privacy)
- [14. Accessibility](#14-accessibility)
- [15. Testing & QA Strategy](#15-testing-qa-strategy)
- [16. Risks, Open Questions & Roadmap](#16-risks-open-questions-roadmap)
- [17. Decision Log & Canonical Values](#17-decision-log--canonical-values)

---

## 1. Introduction & Overview

AllBoard is a Windows-first, local-first desktop application that turns the clipboard into a freeform visual workspace. Built on Tauri v2 (a Rust backend with a web-technology frontend), it lets a user paste anything graphically representable — images, animated GIFs, plain text, and links — directly onto a canvas-like board, then freely place, move, resize, and arrange those items against a neutral backdrop. On top of capture, AllBoard provides lightweight annotation: zoom and pan, image cropping, and resizable circle and rectangle highlight shapes in a selection of colors. It solves the everyday friction of having no fast, durable place to "park" copied visual content: instead of dumping screenshots into chat drafts, scratch documents, or throwaway folders, the user gets an instant clipboard-to-canvas capture surface that is fully offline and persists across app close and device restart. AllBoard is built for a single primary power user on Windows 11 — someone who copies images and text constantly while researching, designing, debugging, or collecting reference material — and who wants to capture now, annotate lightly, and fetch later, without cloud accounts, sync, or the overhead of a full image editor.

## 2. Goals, Non-Goals & Scope

### Goals

- **Instant clipboard capture:** Paste images, animated GIFs, plain text, and links from the clipboard onto a board in a single action, with minimal friction.
- **Freeform canvas workspace:** Provide a canvas-like surface supporting freeform placement, drag-to-move, handle-resize, and basic z-order/arrange of items.
- **Lightweight annotation:** Support zoom and pan, image cropping, and resizable circle (ellipse) and rectangle highlight shapes in a selection of colors layered over content.
- **Durable local persistence:** Persist boards by default in a local embedded database that survives app close and device restart, while also offering a visually distinct temporary/scratch board that is easy to clear or discard.
- **Offline-first operation:** Function fully without any network connection; all capture, rendering, editing, and storage happen locally.
- **Performance and responsiveness:** Leverage a Rust backend for clipboard access, filesystem I/O, persistence, and image/GIF decoding to keep the UI fast and responsive.
- **Future-ready data model:** Design the data model to support many boards from day one, even though the full multi-board management UI ships later.

### Non-Goals

- **No cloud sync or accounts:** AllBoard does not provide cloud storage, account systems, or cross-device synchronization.
- **No real-time collaboration:** There is no multi-user, shared-cursor, or live co-editing capability.
- **No mobile or web client in v1:** The v1 target is exclusively the Windows 11 desktop; macOS, Linux, mobile, and browser-based clients are out of scope.
- **Not a full image editor:** AllBoard offers lightweight annotation only (crop, highlight shapes, zoom/pan). It is not a replacement for Photoshop/GIMP-class tools — no layers beyond simple z-order, no filters, no painting/brush engine, no color correction.

### Scope Table

| Capability Area | Description | Phase |
|---|---|---|
| Paste & display content | Paste and render images, GIFs, animated GIFs, text, and links onto a board | P0 |
| Freeform placement & arrange | Drag-to-move, handle-resize, basic z-order/arrange of items | P0 |
| Zoom & pan | Zoom and pan across the board and items | P0 |
| Image cropping | Crop pasted images | P0 |
| Highlight annotations | Resizable circle/ellipse and rectangle shapes in selectable colors | P0 |
| Persistence foundation | Local embedded database; at least one persistent board | P0 |
| Scratch board | Visually distinct temporary board that is easy to clear/discard | P0 |
| Multi-board management UI | Create, name/label, switch, list, and delete many boards | P1 |
| Save item to file | Save a selected text/image item to a standalone file | P1 |
| Export | Export to PDF, image, and unified `.allboard` board file | P2 |
| Search | Built-in search plus Everything (voidtools) integration | P2 |
| Cross-platform | macOS / Linux support | P2 |

## 3. Glossary & Base Truths / Assumptions

### Glossary

- **Board:** A canvas-like workspace that holds a collection of freely placed items against a neutral background. Each board has a unique identifier and (in P1) a user-editable name/label. Boards are persistent by default.
- **Scratch Board:** A special, visually distinct board intended for temporary/throwaway content. It behaves like a board for capture and editing but is easy to clear or discard wholesale; it resolves the original notes' tension between a "temporary context window" and content that is "preserved when closed."
- **Item:** A single positioned object on a board — an image, animated GIF, text block, link, or annotation shape. An item carries layout state (position, size, z-order) and references its underlying asset where applicable.
- **Asset:** The raw underlying content backing an item (e.g., decoded image/GIF bytes, text string, or URL). Assets are owned and stored by the Rust backend in the local database; multiple items conceptually map to their asset data.
- **Annotation:** A non-content overlay layered over board content for emphasis — specifically resizable circle (ellipse) and rectangle highlight shapes in selectable colors. Annotations are themselves items with their own layout and style state.
- **Canvas:** The interactive rendering surface that displays a board and its items, supporting freeform placement, drag, resize, zoom, and pan. Implemented in the web frontend using an HTML5 Canvas / WebGL-capable 2D rendering approach.
- **Paste:** The action of bringing clipboard content (image, GIF, text, or link) onto the active board as a new item, initiated by the user (e.g., via keyboard shortcut or UI control).
- **Tauri command / IPC:** The inter-process communication boundary between the web frontend and the Rust backend in Tauri v2. The frontend invokes Rust-implemented "commands" (clipboard access, filesystem I/O, persistence, image/GIF decoding, global hotkeys) over this IPC channel; the backend returns results or streams data back.

### Base Truths

1. **Windows-first:** Windows 11 desktop is the single primary target for v1; cross-platform support is explicitly deferred to P2.
2. **Tauri v2 stack:** The application is built on Tauri v2 — a Rust backend paired with a web-technology frontend.
3. **Backend ownership:** The Rust backend owns clipboard access, filesystem I/O, the local database/persistence layer, image/GIF decoding and processing, global hotkeys, and (later) Everything integration. The frontend owns canvas rendering and UI.
4. **Local-first and offline:** All functionality works offline; there is no network dependency for capture, editing, rendering, or storage.
5. **Persistent by default, with scratch:** Boards persist across app close and device restart in a local embedded database; a visually distinct scratch board provides easy-to-discard temporary workspace.
6. **Single primary user:** AllBoard is designed for a single primary user on one device; there is no multi-user, account, or collaboration model.
7. **Many-board data model from day one:** The data model is designed to support many boards immediately, even though the full multi-board management UI ships in P1.
8. **Canvas-like UI:** The board surface is a canvas-like, freeform 2D rendering surface in the web frontend, not a document/list layout.
9. **Phase discipline:** P0 = v1 MVP, P1 = next, P2 = later; requirement statements use RFC 2119 keywords (MUST/SHOULD/MAY).

### Assumptions

1. The user has Windows 11 with WebView2 (the runtime Tauri v2 relies on for the frontend) available or installable.
2. The system clipboard reliably exposes pasted content in standard formats (bitmap/PNG for images, GIF for animated GIFs, Unicode text, and text URLs for links) that the Rust backend can read.
3. The device has sufficient local disk space to store board databases and decoded image/GIF assets; large captures are bounded by available storage.
4. The "Everything" (voidtools) integration is a Windows-only enhancement and is only relevant once the P2 Search phase is reached; its absence does not block any P0/P1 functionality.
5. A single primary user implies no concurrent multi-process write access to the same database is required for v1.
6. Links are captured and stored as text/URL items; AllBoard is not required to fetch, preview, or render remote link content offline in v1.

## 4. Personas & User Stories

### 4.1 Personas

**Persona A — Dana, the Developer / Knowledge Worker.**
Dana builds software and constantly collects references while working: error screenshots, code snippets copied from terminals, documentation links, and design mockups. Dana works almost entirely on a Windows 11 laptop, often offline on the train, and wants a frictionless place to dump clipboard content and retrieve it later without it cluttering the desktop or a chat thread. Dana values keyboard-driven speed and expects pasted content to survive an app restart.

**Persona B — Sam, the Support / QA Engineer.**
Sam triages bugs and writes reproduction reports. Sam captures screenshots of broken UI, needs to circle the offending element in red, draw a box around an error dialog, and crop out irrelevant chrome before sharing. Sam often handles several investigations at once and needs throwaway space for a single ticket that can be wiped clean once the report is filed. Annotation clarity and quick capture matter more than polish.

**Persona C — Riley, the Researcher / Content Curator.**
Riley assembles visual and textual research: pasting an image, a quote, and a source link side by side, then rearranging them into a coherent layout. Riley thinks spatially and wants a freeform canvas where mixed content types coexist against a neutral background. Riley accumulates many topic boards over time and needs them to persist reliably for long-term reference.

### 4.2 User Stories

| ID | User Story | Phase |
|----|-----------|-------|
| US-01 | As a developer, I want to paste an image from my clipboard directly onto a board, so that I can capture a reference without saving a file first. | P0 |
| US-02 | As a developer, I want to paste plain text and links onto a board, so that snippets and sources live alongside my visual references. | P0 |
| US-03 | As a researcher, I want to paste animated GIFs that keep playing on the board, so that motion captures (e.g. UI interactions) stay intact. | P0 |
| US-04 | As a researcher, I want to freely drag, resize, and re-layer items on a canvas, so that I can arrange mixed content into a meaningful layout. | P0 |
| US-05 | As a support engineer, I want to draw resizable circle and rectangle highlights in several colors over a screenshot, so that I can call out the exact problem area. | P0 |
| US-06 | As a support engineer, I want to crop an image down to the relevant region, so that I can remove irrelevant screen chrome before sharing. | P0 |
| US-07 | As a knowledge worker, I want to zoom and pan the board, so that I can inspect detail or see the whole layout at once. | P0 |
| US-08 | As a developer, I want my boards to persist after I close the app or restart my machine, so that my captured references are never lost. | P0 |
| US-09 | As a support engineer, I want a clearly marked scratch board that I can wipe in one action, so that I have disposable space per investigation without polluting my saved boards. | P0 |
| US-10 | As a knowledge worker, I want to use keyboard shortcuts for paste, save, and common actions, so that capture stays fast and hands-on-keyboard. | P0 |
| US-11 | As a developer, I want to work fully offline, so that I can capture and review content with no network connection. | P0 |
| US-12 | As a researcher, I want to create, name, and switch between many boards from a management view, so that I can organize work by topic. | P1 |
| US-13 | As a researcher, I want to delete boards I no longer need, so that my board list stays relevant. | P1 |
| US-14 | As a developer, I want to save a selected item (an image or a text block) to a standalone file, so that I can hand it off outside the app. | P1 |
| US-15 | As a support engineer, I want to export a board to PDF or an image, so that I can attach the annotated result to a ticket. | P2 |
| US-16 | As a researcher, I want to export and share a board as a unified `.allboard` file, so that I can back it up or send the full board to a colleague. | P2 |
| US-17 | As a knowledge worker, I want to search across boards and their contents, optionally using Everything when installed, so that I can quickly find a specific capture. | P2 |

## 5. Use Cases & Primary Flows

### 5.1 Paste an image and annotate it (P0)

1. Dana copies a screenshot to the Windows clipboard.
2. Dana focuses AllBoard (or triggers it via the global hotkey) and presses the paste shortcut.
3. The Rust backend reads the clipboard, decodes the image, and the frontend places it on the active board's canvas at a default position against the neutral background.
4. Dana drags the image to position it and resizes it using a corner handle.
5. Dana selects the circle highlight tool, picks red, and draws an ellipse over the area of interest; the highlight renders as a layer above the image.
6. Dana resizes and repositions the highlight using its handles.
7. The board change is autosaved to the local database; the annotated image remains on the persistent board.

### 5.2 Paste mixed text, image, and link onto one board and rearrange (P0)

1. Riley pastes an image onto a board (as in 5.1, steps 1-3).
2. Riley copies a block of plain text and pastes it; the text appears as a movable text item on the canvas.
3. Riley copies a URL and pastes it; the backend recognizes it as a link and the frontend places it as a link item.
4. Riley drags the three items into a deliberate layout (image left, text right, link below).
5. Riley adjusts z-order so the text sits above an overlapping edge of the image.
6. The composed board autosaves; all three item types persist together against the neutral background.

### 5.3 Crop and zoom an image (P0)

1. Sam selects an image item already on the board.
2. Sam activates the crop tool; a crop rectangle appears over the image.
3. Sam drags the crop handles to enclose only the relevant region and confirms; the image item updates to the cropped result.
4. Sam zooms into the board to inspect fine detail using the zoom shortcut or controls, then pans to reframe.
5. Sam zooms back out to fit the whole board.
6. The cropped image and current view state are preserved on the persistent board.

### 5.4 Use a scratch board, then clear it (P0)

1. Sam opens (or switches to) the scratch board, which is visually distinct from persistent boards.
2. Sam pastes screenshots and quick notes related to a single ticket and annotates them.
3. Sam finishes the report and triggers the clear/discard action on the scratch board.
4. AllBoard confirms and wipes the scratch board's contents in one action.
5. The scratch board returns to an empty state, ready for the next investigation; persistent boards are unaffected.

### 5.5 Reopen the app and find boards persisted (P0)

1. Dana closes AllBoard (or restarts the machine).
2. Dana later relaunches AllBoard while offline.
3. The Rust backend loads boards from the local embedded database.
4. The previously active persistent board reopens with all items, positions, sizes, z-order, and annotations intact.
5. The scratch board reopens in its last state (or empty if previously cleared), still marked as temporary.

### 5.6 Save an item to a file (P1)

1. Dana selects a single item on a board (an image or a text block).
2. Dana triggers the "save item to file" action.
3. The Rust backend offers a native Windows save dialog with a sensible default filename and format (e.g. PNG for an image, `.txt` for text).
4. Dana confirms the location; the backend writes the standalone file to disk.
5. The original item remains unchanged on the board.

## 6. Functional Requirements

This section enumerates the functional requirements for AllBoard. Requirements use RFC 2119 keywords (MUST, SHOULD, MAY). Priorities follow the confirmed roadmap: **P0** = v1 MVP (must ship), **P1** = next release, **P2** = later. All FR-* identifiers are defined and owned here. Although multiple-board management UI is P1, the data model (see FR-PERSIST-* and FR-BOARD-*) is designed from day one to support an arbitrary number of uniquely identified boards.

### 6.1 FR-PASTE — Clipboard Paste & Content Display

| ID | Requirement (RFC 2119) | Priority | Acceptance Criteria |
|----|------------------------|----------|---------------------|
| FR-PASTE-001 | The system MUST detect the content type(s) present on the Windows clipboard on paste and route each to the correct handler (raster image, animated GIF, plain text, URL/link). Detection MUST be based on clipboard format inspection, not file-extension guessing. | P0 | Pasting an image, an animated GIF, a text string, and a URL each produces the correct item type on the board without manual type selection. Ambiguous clipboards (e.g. both text and image) resolve to the richest available type per a documented precedence (image/GIF > link > text). |
| FR-PASTE-002 | The system MUST paste a static raster image (PNG, JPEG, BMP, and other formats decodable by the Rust backend) from the clipboard onto the active board as a movable, resizable item. | P0 | Copying an image in any common Windows app and invoking paste places that image on the board at its native resolution; the rendered pixels match the source. |
| FR-PASTE-003 | The system MUST paste an animated GIF from the clipboard (or from a copied GIF file reference) and display it animated on the board, looping per the GIF's own loop metadata. | P0 | An animated GIF plays its frames on the board at correct timing; a non-looping GIF stops on its final frame; looping GIFs loop continuously. |
| FR-PASTE-004 | The system MUST paste plain text from the clipboard as a text item with a legible default style against the neutral board background. | P0 | Pasting text creates a text item whose content equals the clipboard text exactly, including line breaks and Unicode characters. |
| FR-PASTE-005 | When the clipboard contains a URL (or text that parses as a single well-formed URL), the system MUST create a link item that displays the URL and is visually distinguishable from plain text. The system SHOULD enrich the link with available metadata (title, favicon) when online; enrichment MUST degrade gracefully to a plain URL display when offline. | P0 | Pasting a URL creates a link item showing the address; clicking/activating it opens the default browser. Offline, the link still renders as an actionable URL without error. |
| FR-PASTE-006 | The board MUST render all items against a neutral, uniform background that provides consistent contrast for images, GIFs, text, and links. | P0 | All item types are clearly legible against the default board background; the background color is uniform across the board surface. |
| FR-PASTE-007 | A single board MUST support multiple pasted items of mixed types simultaneously, each independently placed and manipulable. | P0 | A board can hold images, GIFs, text, and links together; manipulating one item does not move or alter others. |
| FR-PASTE-008 | The system MUST handle large images gracefully: it MUST NOT crash or freeze the UI when pasting high-resolution images, and SHOULD downscale the on-canvas render while preserving the original full-resolution data for export and crop operations. | P0 | Pasting a large image (e.g. >= 8000x8000 px or a multi-MB payload) completes without crashing; the UI remains responsive; subsequent export/crop uses original-resolution source data. |
| FR-PASTE-009 | The system MUST support pasting via a keyboard shortcut that targets the active board (see FR-SHORTCUT-*). | P0 | Pressing the paste shortcut while a board is focused places clipboard content onto that board identically to a menu/UI paste. |
| FR-PASTE-010 | Each pasted item MUST be placed at a sensible default location (e.g. near the viewport center or a non-overlapping cascade) so consecutive pastes do not fully occlude one another. | P0 | Pasting three items in succession yields three independently visible, non-fully-overlapping items. |

### 6.2 FR-CANVAS — Canvas Surface, Placement & Manipulation

| ID | Requirement (RFC 2119) | Priority | Acceptance Criteria |
|----|------------------------|----------|---------------------|
| FR-CANVAS-001 | The board MUST be a canvas-like surface supporting freeform placement of items at arbitrary x/y positions. | P0 | Items can be positioned anywhere on the board surface, not constrained to a grid or list. |
| FR-CANVAS-002 | The system MUST allow an item to be moved by dragging it with the pointer. | P0 | Click-dragging an item moves it; releasing drops it at the cursor location; the stored position updates accordingly. |
| FR-CANVAS-003 | The system MUST provide resize handles on a selected item allowing the user to change its size by dragging a handle. Image and GIF resizing SHOULD preserve aspect ratio by default, with a modifier to override. | P0 | Dragging a corner handle resizes the item; for images/GIFs the aspect ratio is preserved by default and the displayed content scales smoothly. |
| FR-CANVAS-004 | The system MUST maintain an explicit z-order for items and MUST allow the user to arrange items (bring forward/backward, to front/back). | P0 | Overlapping items respect z-order; arrange commands change stacking and the change persists. |
| FR-CANVAS-005 | The system MUST support panning the board surface independent of moving items. | P0 | The user can pan the viewport (e.g. space-drag, middle-drag, or scroll) without changing any item's board coordinates. |
| FR-CANVAS-006 | The system MUST support selecting a single item by clicking it, with a clear visual selection indicator. | P0 | Clicking an item selects it and shows selection chrome; clicking empty board area clears the selection. |
| FR-CANVAS-007 | The system MUST support multi-selection of items (e.g. shift-click to add/remove, and rubber-band marquee selection), and MUST allow move and delete to operate on the whole selection. | P0 | Multiple items can be selected and moved or deleted together as a group. |
| FR-CANVAS-008 | The system MAY provide snapping/alignment aids (snap to other items' edges/centers or to an optional grid), toggleable by the user. | P1 | When snapping is enabled, dragged items snap to alignment guides; when disabled, movement is fully freeform. |
| FR-CANVAS-009 | The system MUST allow deleting one or more selected items from the board. | P0 | Selecting items and invoking delete removes them from the board and from persisted state. |

### 6.3 FR-ANNOTATE — Zoom, Crop & Annotation

| ID | Requirement (RFC 2119) | Priority | Acceptance Criteria |
|----|------------------------|----------|---------------------|
| FR-ANNOTATE-001 | The system MUST support zooming the board view in and out about the cursor or viewport center, across a usable zoom range. | P0 | Zoom in/out changes the rendered scale smoothly; item board coordinates are unchanged; a reset-to-100% control is available. |
| FR-ANNOTATE-002 | The system MUST support cropping an image item to a user-defined rectangular region. Cropping MUST be non-destructive: the original full-resolution image MUST be retained so the crop can be adjusted or reverted. | P0 | Defining a crop region updates the displayed image to that region; the crop can later be widened back to the original bounds with no quality loss. |
| FR-ANNOTATE-003 | The system MUST provide a resizable ellipse/circle highlight shape that can be drawn over board content as an overlay annotation. | P0 | The user can draw an ellipse, then move and resize it via handles; it renders above the content it annotates. |
| FR-ANNOTATE-004 | The system MUST provide a resizable rectangle highlight shape that can be drawn over board content as an overlay annotation. | P0 | The user can draw a rectangle, then move and resize it via handles; it renders above the content it annotates. |
| FR-ANNOTATE-005 | The system MUST offer a palette of selectable colors for highlight shapes (stroke, and where applicable fill), with at least a small fixed set of distinct colors. | P0 | A new or selected shape can be assigned a color from the palette; the change is reflected immediately and persisted. |
| FR-ANNOTATE-006 | Highlight shapes MUST be independently selectable, movable, resizable, and deletable like other items, and MUST be layered non-destructively over the content they annotate (they MUST NOT alter the underlying image/text pixels). | P0 | Deleting or moving a shape leaves the underlying content unchanged; shapes maintain their relative layering over annotated content. |
| FR-ANNOTATE-007 | The system MUST provide undo and redo for editing actions, covering at minimum paste, move, resize, crop, shape creation/edit/delete, color change, and item delete. | P0 | After any covered action, undo reverts it and redo reapplies it; multiple sequential actions can be undone/redone in order. |
| FR-ANNOTATE-008 | Annotation shapes SHOULD support an adjustable stroke width and MAY support adjustable opacity. | P1 | Where supported, changing stroke width/opacity updates the shape rendering and persists. |

### 6.4 FR-BOARD — Boards, Identity & Scratch Board

| ID | Requirement (RFC 2119) | Priority | Acceptance Criteria |
|----|------------------------|----------|---------------------|
| FR-BOARD-001 | Every board MUST have a unique, stable identifier assigned at creation and MUST carry a user-facing label/name (with a sensible default). The data model MUST support an arbitrary number of boards from v1, even though full management UI is P1. | P0 | Each board has a distinct persisted ID; the schema permits many boards; a board's ID never changes across edits, saves, and restarts. |
| FR-BOARD-002 | In v1 the system MUST provide at least one persistent default board that loads on startup. | P0 | On first launch a default persistent board exists; on subsequent launches the same default board reloads with its content intact. |
| FR-BOARD-003 | The system MUST provide a scratch (temporary) board that is visually distinct from persistent boards and is easy to clear/discard in one obvious action. | P0 | The scratch board is clearly marked as temporary in the UI; a single clear/discard action empties it; clearing it does not affect persistent boards. |
| FR-BOARD-004 | The scratch board's transient nature MUST be unambiguous: it MUST be clearable without affecting persistent data, and the UI MUST communicate that its contents are not intended for long-term retention. | P0 | The UI labels the scratch board as temporary; clearing it requires only one straightforward action and shows appropriate confirmation for destructive loss. |
| FR-BOARD-005 | The system MUST allow the user to create a new board. | P1 | Invoking "new board" produces a fresh persistent board with a unique ID and default name, selectable immediately. |
| FR-BOARD-006 | The system MUST allow the user to rename/label an existing board. | P1 | Editing a board's name persists the new label and reflects it in all board listings. |
| FR-BOARD-007 | The system MUST allow the user to switch between boards and MUST list all existing boards for selection. | P1 | A board list/switcher shows every board by name; selecting one loads it as the active board. |
| FR-BOARD-008 | The system MUST allow the user to delete a persistent board, with confirmation to prevent accidental loss. | P1 | Deleting a board removes it and its content from storage after confirmation; remaining boards are unaffected. |

### 6.5 FR-PERSIST — Persistence & Data Integrity

| ID | Requirement (RFC 2119) | Priority | Acceptance Criteria |
|----|------------------------|----------|---------------------|
| FR-PERSIST-001 | Persistent boards and all their items (content, positions, sizes, z-order, crops, annotations, colors) MUST be stored in a local embedded database that survives application close and device restart. | P0 | After closing and reopening the app (and after a device reboot), every persistent board reloads with all items and edits exactly as left. |
| FR-PERSIST-002 | The system MUST autosave changes to persistent boards so that no explicit "save" action is required to retain work. | P0 | Making changes and then closing the app (without a manual save) preserves those changes on next launch; autosave occurs without blocking the UI. |
| FR-PERSIST-003 | The system MUST fully function offline; no network connection may be required for paste, edit, persistence, or board management. | P0 | With networking disabled, all P0 features operate normally (link metadata enrichment may be the only degraded feature, per FR-PASTE-005). |
| FR-PERSIST-004 | The system MUST preserve data integrity across writes: a crash or forced termination mid-save MUST NOT corrupt previously saved boards. | P0 | Simulated interruption during a save leaves the prior committed state intact and loadable; no board becomes unreadable. |
| FR-PERSIST-005 | The system MUST retain the original full-resolution source data for image and GIF items independently of their on-canvas display transforms (scale, crop), to guarantee lossless crop adjustment and export. | P0 | After resizing/cropping and restarting, an item can be restored to original resolution/extent with no quality degradation. |
| FR-PERSIST-006 | Scratch board contents MAY be persisted for in-session convenience but MUST be treated as discardable and MUST NOT be presented as retained long-term storage. | P0 | The scratch board behaves per FR-BOARD-003/004; it is never surfaced alongside persistent boards as durable data. |

### 6.6 FR-FILE — Save Item to Standalone File

| ID | Requirement (RFC 2119) | Priority | Acceptance Criteria |
|----|------------------------|----------|---------------------|
| FR-FILE-001 | The system MUST allow the user to save a selected image item to a standalone image file (e.g. PNG/JPEG) at a user-chosen location, using the original full-resolution source data with applied crop. | P1 | Saving a selected image writes a valid image file matching the item's current cropped content at full available resolution. |
| FR-FILE-002 | The system MUST allow the user to save a selected text item to a standalone text file. | P1 | Saving a selected text item writes a file whose contents equal the item's text exactly. |
| FR-FILE-003 | The system SHOULD allow saving a selected GIF item to a standalone .gif file preserving animation. | P1 | Saving a selected animated GIF produces a valid animated .gif that plays identically. |
| FR-FILE-004 | The save operation MUST use a native Windows save dialog and MUST report success or failure to the user. | P1 | Invoking save opens the OS file picker; on completion a clear success/failure indication is shown. |

### 6.7 FR-EXPORT — Board Export & Sharing

| ID | Requirement (RFC 2119) | Priority | Acceptance Criteria |
|----|------------------------|----------|---------------------|
| FR-EXPORT-001 | The system MUST export a board to a single image file (e.g. PNG) that visually reproduces the board layout, items, and annotations. | P2 | Exporting produces an image whose layout matches the on-screen board, including item positions, z-order, and shapes. |
| FR-EXPORT-002 | The system MUST export a board to a PDF document representing the board content. | P2 | Exporting produces a valid PDF that reproduces the board's visual content and is openable in standard PDF viewers. |
| FR-EXPORT-003 | The system MUST export a board to a unified, self-contained `.allboard` file suitable for backup and sharing, containing all items, transforms, annotations, and original source data needed to fully reconstruct the board. | P2 | An exported `.allboard` file imported on another AllBoard installation reconstructs the board faithfully, including original-resolution images and all annotations. |
| FR-EXPORT-004 | The system MUST support importing a `.allboard` file, recreating it as a board with a new unique ID without overwriting existing boards. | P2 | Importing an `.allboard` file adds a new board reproducing the original; pre-existing boards are unchanged. |

### 6.8 FR-SEARCH — Search Boards & Content

| ID | Requirement (RFC 2119) | Priority | Acceptance Criteria |
|----|------------------------|----------|---------------------|
| FR-SEARCH-001 | The system MUST provide a search bar that finds boards by name/label and finds text content within boards using a built-in local index. | P2 | Entering a query returns matching boards and text items; selecting a result navigates to the board (and highlights the item where applicable). |
| FR-SEARCH-002 | The built-in search index MUST be maintained locally and MUST function fully offline. | P2 | Search returns correct results with networking disabled; newly added/edited text is findable after indexing. |
| FR-SEARCH-003 | When "Everything" (voidtools) is detected on the Windows system, the system SHOULD offer Everything-backed file search as an enhanced option for locating saved/exported AllBoard files. | P2 | If Everything is installed and available, the search UI exposes an Everything-powered mode; if absent, the system falls back to built-in search with no error. |
| FR-SEARCH-004 | Search results MUST distinguish match types (board-name match vs in-board content match vs file match) so the user understands each result. | P2 | Each result is labeled/grouped by its source type and is individually actionable. |

### 6.9 FR-SHORTCUT — Keyboard Shortcuts

| ID | Requirement (RFC 2119) | Priority | Acceptance Criteria |
|----|------------------------|----------|---------------------|
| FR-SHORTCUT-001 | The system MUST provide keyboard shortcuts for core actions, at minimum those listed in the table below, and MUST keep them consistent across the app. | P0 | Each listed P0 shortcut performs its action when the board surface is focused; shortcuts are discoverable (e.g. in menus/tooltips). |
| FR-SHORTCUT-002 | Standard editing shortcuts (paste, undo, redo, delete, select-all, copy) MUST follow Windows conventions. | P0 | The Windows-standard key combinations perform their conventional actions. |
| FR-SHORTCUT-003 | The system SHOULD register a global hotkey (active even when the app is not focused) to bring AllBoard forward and paste the clipboard into the active or scratch board. | P1 | With AllBoard in the background, the global hotkey foregrounds the app and pastes clipboard content; the hotkey is configurable or documented. |
| FR-SHORTCUT-004 | Board-switching shortcuts MUST be available once multiple-board management ships. | P1 | The defined switch shortcuts cycle/select boards once the P1 board management is present. |

**Default shortcut map** (Windows conventions; the global hotkey is P1, all others P0):

| Action | Shortcut | Priority |
|--------|----------|----------|
| Paste clipboard onto active board | `Ctrl+V` | P0 |
| Undo | `Ctrl+Z` | P0 |
| Redo | `Ctrl+Y` / `Ctrl+Shift+Z` | P0 |
| Copy selected item | `Ctrl+C` | P0 |
| Delete selected item(s) | `Delete` | P0 |
| Select all items | `Ctrl+A` | P0 |
| Zoom in / out | `Ctrl++` / `Ctrl+-` | P0 |
| Reset zoom to 100% | `Ctrl+0` | P0 |
| Pan board | `Space`+drag | P0 |
| Bring forward / send backward | `Ctrl+]` / `Ctrl+[` | P0 |
| Bring to front / send to back | `Ctrl+Shift+]` / `Ctrl+Shift+[` | P0 |
| Save selected item to file | `Ctrl+S` | P1 |
| New board | `Ctrl+N` | P1 |
| Switch to next / previous board | `Ctrl+Tab` / `Ctrl+Shift+Tab` | P1 |
| Global summon + paste | `Ctrl+Shift+V` (global) | P1 |

## 7. Non-Functional Requirements

This section defines the quality attributes and measurable engineering targets for AllBoard v1 and beyond. All targets are grounded in the confirmed stack (Tauri v2: Rust backend + web frontend, HTML5 Canvas/WebGL board surface) and the Windows 11 desktop primary target. NFRs use RFC 2119 keywords and carry `NFR-<AREA>-NNN` IDs. Unless stated otherwise, performance targets assume a baseline reference machine: a 4-core x86-64 CPU, 8 GB RAM, integrated GPU, SSD, running Windows 11 at 1080p with 100% display scaling.

### 7.1 Performance

| ID | Requirement | Priority | Acceptance / Target |
|----|-------------|----------|---------------------|
| NFR-PERF-001 | The board canvas MUST sustain a smooth interactive frame rate during drag, resize, pan, and zoom of items. | P0 | ≥ 60 FPS (≤ 16.7 ms/frame) on the reference machine with a board of up to 30 items including 3 animated GIFs; no frame exceeding 33 ms (no perceptible stutter) during continuous drag. |
| NFR-PERF-002 | Paste-to-display latency: the interval from the paste action (Ctrl+V or hotkey) to the pasted content being rendered on the board MUST be low. | P0 | ≤ 150 ms for text/links and clipboard images ≤ 4 MP; ≤ 400 ms for images up to 24 MP. Decoding occurs off the UI thread in Rust so the frontend never blocks. |
| NFR-PERF-003 | Large-image memory budget: the app MUST handle large pasted images without exhausting memory, using downscaled display proxies while retaining source fidelity for crop/export. | P0 | Per-image display proxy capped so total decoded canvas texture memory stays ≤ 512 MB for a typical board; original source bytes retained on disk/DB, not duplicated in RAM. Images > 24 MP MUST be proxy-downsampled for rendering. |
| NFR-PERF-004 | Cold startup time: from process launch to an interactive, restored board. | P0 | ≤ 1.5 s cold start, ≤ 0.8 s warm start on the reference machine, with the last-active board fully rendered and accepting input. |
| NFR-PERF-005 | Zoom and pan MUST remain responsive and visually stable across the full zoom range. | P0 | Zoom range 10%–800%; each zoom/pan input reflected within one frame (≤ 16.7 ms); no full-board re-decode on zoom (proxies/mip levels reused). |
| NFR-PERF-006 | Annotation operations (drawing/moving/resizing circle and rectangle highlights) MUST feel immediate. | P0 | New shape appears and tracks the cursor with ≤ 16.7 ms input-to-render latency; no measurable degradation up to 50 annotation shapes on a board. |
| NFR-PERF-007 | Crop commit and other in-place image edits SHOULD complete quickly. | P1 | Crop preview live at interactive frame rate; committing a crop on a 24 MP image completes in ≤ 500 ms with the edit persisted. |
| NFR-PERF-008 | Board switch (selecting a different persisted board) SHOULD render the target board quickly. | P1 | ≤ 300 ms to first interactive render of a board with ≤ 30 items already in the local DB. |

### 7.2 Offline Operation

| ID | Requirement | Priority | Acceptance / Target |
|----|-------------|----------|---------------------|
| NFR-OFF-001 | The application MUST be 100% functional with no network connectivity. All P0 capabilities (paste, display, drag, resize, zoom, pan, crop, annotate, persistence, scratch board) MUST work fully offline. | P0 | With all network adapters disabled, every P0 feature passes its acceptance test; no feature is degraded, gated, or delayed by a network call. |
| NFR-OFF-002 | The app MUST NOT make any outbound network request as part of normal operation. No telemetry, no remote fonts/assets, no license/auth phone-home. | P0 | A network monitor observes zero outbound connections across a full P0 workflow. All assets (fonts, icons, scripts) are bundled in the binary. |
| NFR-OFF-003 | Pasted links MUST be stored and displayed as data (URL text plus any clipboard-provided preview) without the app fetching remote content. Any future link-preview enrichment MUST be opt-in and clearly network-using. | P0 | Pasting a URL with no network produces a persisted link item with no fetch attempt; the item survives restart. |

### 7.3 Reliability & Data Integrity

| ID | Requirement | Priority | Acceptance / Target |
|----|-------------|----------|---------------------|
| NFR-REL-001 | No data loss on crash: a board's committed content MUST survive an abrupt process termination (crash, kill, power loss). | P0 | After killing the process at any time, on relaunch the board reflects all state committed ≥ 2 s before the kill, with no DB corruption. |
| NFR-REL-002 | Autosave cadence: user edits (add/move/resize/annotate/crop) MUST be persisted automatically without an explicit save action. | P0 | Changes flushed to the local DB within ≤ 2 s of the edit (debounced), and immediately on board switch, window blur, and app close. No "unsaved changes" concept exposed to the user. |
| NFR-REL-003 | DB durability: the embedded database MUST use transactional, crash-safe writes (e.g., SQLite WAL mode or equivalent) so a partial write cannot corrupt the store. | P0 | Each autosave is an atomic transaction; simulated crash mid-write leaves the DB in the last consistent committed state (verified via fault-injection test). |
| NFR-REL-004 | Binary asset integrity: large binary blobs (images/GIFs) MUST be stored such that a torn write of one item cannot corrupt others or the board index. | P0 | Each blob written atomically (temp-file + rename, or DB BLOB in a transaction); checksum/length validated on load; a corrupt blob fails gracefully to a placeholder rather than crashing the board. |
| NFR-REL-005 | The scratch/temporary board MUST persist across normal app restarts but be clearable in one explicit action; clearing MUST be confirmable and not affect persistent boards. | P0 | Scratch board content is restored after restart; "Clear scratch board" empties only the scratch board after confirmation. |
| NFR-REL-006 | Crash resilience: an error decoding or rendering a single item MUST NOT crash the app or lose the rest of the board. | P0 | A malformed image yields an inline error placeholder; the board and all other items remain interactive. |
| NFR-REL-007 | The data model and on-disk schema MUST be versioned to support forward migration as features (multi-board UI, export) ship. | P0 | A schema-version field is present from v1; startup runs idempotent migrations; opening a v1 DB in a later build migrates without data loss. |

### 7.4 Security & Privacy

Security is specified in depth in a later section; the following NFRs establish the baseline targets that section elaborates.

| ID | Requirement | Priority | Acceptance / Target |
|----|-------------|----------|---------------------|
| NFR-SEC-001 | All user data (boards, images, text, links) MUST be stored locally on the user's device only; nothing leaves the device without an explicit, user-initiated action. | P0 | Verified by NFR-OFF-002 (zero outbound traffic) plus storage audit showing data resides only under the app's local data directory. |
| NFR-SEC-002 | The Tauri frontend MUST run under a least-privilege capability/permission set: only the specific Rust commands required are exposed to the webview; no broad filesystem or shell access. | P0 | Tauri capabilities allowlist enumerates exactly the needed commands; no `shell`/arbitrary-FS capabilities granted; reviewed in security audit. |
| NFR-SEC-003 | A strict Content Security Policy MUST be enforced in the webview, disallowing remote script/style/connect sources, to prevent injection via pasted content. | P0 | CSP forbids `connect-src`/`script-src` to remote origins; pasted text/HTML is treated as data and never executed; verified with a malicious-paste test. |
| NFR-SEC-004 | Pasted content MUST be sanitized/neutralized so that no clipboard payload (e.g., HTML, SVG, script) can execute within the app. | P0 | HTML/SVG clipboard payloads are rendered as inert content or rasterized; an embedded `<script>`/`onload` payload does not execute. |
| NFR-SEC-005 | The app MUST be built without introducing new vulnerabilities; dependencies MUST be tracked and auditable. | P1 | CI runs `cargo audit` and an npm/JS dependency audit; no known high/critical advisories ship in a release. |
| NFR-SEC-006 | Local data MAY be protected at rest via OS-level mechanisms; full at-rest encryption is deferred but the design MUST NOT preclude it. | P2 | Storage layer abstracts blob/DB access so an encryption layer can be added without schema change. |

### 7.5 Usability & Simplicity

| ID | Requirement | Priority | Acceptance / Target |
|----|-------------|----------|---------------------|
| NFR-USA-001 | The core loop (paste → see content → arrange) MUST be immediately usable with no setup, configuration, or account. | P0 | A first-time user can launch and paste content onto a board within 5 s of first launch, with no onboarding required. |
| NFR-USA-002 | Primary actions MUST be reachable via discoverable on-canvas controls AND keyboard shortcuts; the interface MUST avoid clutter (no required toolbars beyond essentials). | P0 | All P0 actions have both a visible affordance and a shortcut (see shortcut table); default UI presents no more than the essential controls. |
| NFR-USA-003 | The scratch/temporary board MUST be visually distinct from persistent boards. | P0 | Scratch board uses a distinct background/banner styling identifiable at a glance; usability-tested as unambiguous. |
| NFR-USA-004 | Destructive actions (clear scratch, delete item/board) MUST require confirmation or be undoable. | P0 | Each destructive action is either confirmed or reversible via Undo within the session. |
| NFR-USA-005 | Keyboard shortcuts MUST cover common actions and follow Windows conventions. | P0 | The shortcut set below is implemented and consistent with platform norms. |

**Core keyboard shortcuts (v1):**

| Action | Shortcut |
|--------|----------|
| Paste from clipboard onto board | `Ctrl+V` |
| Copy selected item | `Ctrl+C` |
| Undo / Redo | `Ctrl+Z` / `Ctrl+Y` |
| Delete selected item | `Delete` |
| Zoom in / out | `Ctrl++` / `Ctrl+-` |
| Reset zoom to 100% | `Ctrl+0` |
| Pan board | `Space`+drag, or middle-mouse drag |
| Select all items | `Ctrl+A` |
| Crop selected image (enter/commit) | `C` / `Enter` |
| Add rectangle / ellipse highlight | `R` / `O` |
| Bring forward / send backward | `Ctrl+]` / `Ctrl+[` |
| Global show/hide AllBoard (system hotkey) | `Ctrl+Alt+V` (configurable) |

### 7.6 Accessibility

| ID | Requirement | Priority | Acceptance / Target |
|----|-------------|----------|---------------------|
| NFR-A11Y-001 | All primary functions MUST be operable via keyboard alone, including selecting, moving, resizing, and arranging items on the canvas. | P0 | Every P0 action is keyboard-reachable; canvas items are focusable and can be moved/resized via arrow keys with modifiers; no action is mouse-only. |
| NFR-A11Y-002 | A visible focus indicator MUST be present on all interactive elements and the currently selected canvas item. | P0 | Focus ring meets a ≥ 3:1 contrast against adjacent colors and is never suppressed. |
| NFR-A11Y-003 | Non-canvas UI (menus, dialogs, controls) MUST expose accessible names/roles to Windows screen readers (Narrator/NVDA) via the webview accessibility tree; canvas items MUST have text alternatives where meaningful. | P1 | Controls announce role + name in Narrator and NVDA; image/link items expose a label (filename/URL/alt) to assistive tech. |
| NFR-A11Y-004 | UI text and essential controls MUST meet WCAG 2.1 AA contrast. | P0 | Text contrast ≥ 4.5:1 (≥ 3:1 for large text and UI graphics); verified with a contrast checker. |
| NFR-A11Y-005 | The app MUST respect OS settings for reduced motion and honor system display scaling. | P1 | With "reduce motion" set, non-essential animations are disabled; UI remains correct and legible at 100%–250% Windows display scaling. |

### 7.7 Responsiveness Across Window Sizes

| ID | Requirement | Priority | Acceptance / Target |
|----|-------------|----------|---------------------|
| NFR-RESP-001 | The UI MUST adapt fluidly to resizing of the desktop window without layout breakage or loss of canvas state. | P0 | At any window size from the minimum to maximized/multi-monitor, controls remain usable and the canvas viewport adjusts without clipping controls or resetting pan/zoom. |
| NFR-RESP-002 | A sensible minimum window size MUST be enforced so controls never overlap or become unusable. | P0 | Minimum window size ≥ 800×600; below this the layout gracefully collapses non-essential chrome rather than breaking. |
| NFR-RESP-003 | The app MUST render correctly across common DPI/scaling configurations and on monitor moves. | P1 | Crisp rendering at 100%, 125%, 150%, 200% scaling; dragging the window between monitors of differing DPI re-renders without blur or misplacement. |

### 7.8 Resource Footprint

| ID | Requirement | Priority | Acceptance / Target |
|----|-------------|----------|---------------------|
| NFR-RES-001 | Installed binary/footprint MUST stay small by leveraging Tauri's system WebView2 (no bundled browser engine). | P0 | Release installer ≤ 15 MB; on-disk installed footprint ≤ 40 MB (excluding user data and the OS-provided WebView2 runtime). |
| NFR-RES-002 | Idle memory footprint MUST be modest. | P0 | ≤ 200 MB resident with one small board open and idle on the reference machine; memory returns toward idle after large items are removed (no unbounded growth). |
| NFR-RES-003 | Idle CPU usage MUST be negligible when the user is not interacting and no GIF is animating. | P0 | < 1% average CPU when idle with no animated content; animated GIFs throttled to their native frame rate and paused when off-screen/occluded. |
| NFR-RES-004 | The app MUST NOT leak memory across extended sessions of paste/edit/delete cycles. | P0 | Over a 1-hour soak of repeated paste/edit/delete, resident memory returns to within 10% of the post-warmup baseline. |

### 7.9 Maintainability & Observability

| ID | Requirement | Priority | Acceptance / Target |
|----|-------------|----------|---------------------|
| NFR-MNT-001 | The app MUST emit structured local logs (leveled: error/warn/info/debug) to a rotating log file in the app data directory to aid diagnosis, with no PII or content payloads logged. | P0 | A log file exists with leveled, timestamped entries; image/text content is never written to logs; log rotation caps total log size (e.g., ≤ 10 MB). |
| NFR-MNT-002 | A clear Rust/frontend boundary MUST be maintained: all clipboard, filesystem, DB, decoding, and hotkey logic resides in Rust commands; the frontend handles only rendering/interaction. | P0 | Architecture review confirms no privileged operations in the webview; the command surface is the sole interop boundary. |
| NFR-MNT-003 | The app SHOULD provide a user-accessible way to locate logs and the data directory (e.g., "Open data folder" / "Open logs") to support troubleshooting. | P1 | Menu actions reveal the data and log directories in Explorer. |
| NFR-MNT-004 | Telemetry, if ever added, MUST be off by default and opt-in, consistent with the offline guarantee. | P1 | No telemetry ships enabled; any future telemetry requires explicit user opt-in. |

### 7.10 Localization-Readiness

| ID | Requirement | Priority | Acceptance / Target |
|----|-------------|----------|---------------------|
| NFR-L10N-001 | UI strings MAY be externalized into resource files rather than hard-coded, to enable future localization without code changes. | P2 | User-facing strings live in a single resource catalog; swapping the catalog changes all UI text. |
| NFR-L10N-002 | The UI layout MAY accommodate text expansion and Unicode input/display for future locales. | P2 | Layout tolerates ~30% string-length growth without truncation; canvas text items render arbitrary Unicode correctly. |

## 8. System Architecture

AllBoard is a Tauri v2 desktop application: a native Rust core process paired with a single WebView frontend. The Rust side owns all privileged operations (clipboard, filesystem, database, decoding, OS hotkeys); the WebView owns only presentation and interaction. This split keeps the trust boundary clean, lets the performance-sensitive work run in compiled Rust per the optimization goal in the notes, and isolates the canvas renderer from any direct OS access.

### 8.1 Process Model

Tauri v2 runs two cooperating processes:

- **Core process (Rust):** The application entry point. Hosts every backend module, registers IPC command handlers and global hotkeys, manages the embedded database and blob store, and supervises the WebView window. This is the only process with OS-level privileges (clipboard, filesystem, registry/process probing for the P2 Everything integration).
- **WebView process (frontend):** A Windows WebView2 (Chromium/Edge) instance rendering the HTML/CSS/JS board UI. It has no direct OS access; every privileged action is a typed IPC call into the core. Heavy data (image/GIF bytes) is never marshalled as JSON — it is served to the WebView through Tauri asset URLs (see 8.4).

```
+-----------------------------------------------------------+
|                      WebView2 (Frontend)                  |
|                                                           |
|   +-------------------+      +-------------------------+   |
|   |  Board Renderer   |      |   UI Shell / Toolbars   |   |
|   |  (Canvas 2D)      |      |   (DOM/CSS components)   |   |
|   +---------^---------+      +------------^------------+   |
|             |   state store (reactive)    |               |
+-------------|-----------------------------|---------------+
              |  IPC commands  ^  events     | asset:// URLs
              v                |             v
+-------------|----------------|-------------|---------------+
|                    Rust Core Process                      |
|                                                           |
|  +-----------+  +-----------+  +-----------+  +---------+  |
|  | Clipboard |  |  Image /  |  | Hotkey    |  |  IPC    |  |
|  | Service   |  |  GIF Proc |  | Registrar |  | Command |  |
|  +-----+-----+  +-----+-----+  +-----+-----+  | Surface |  |
|        |              |              |        +----+----+  |
|        v              v              |             |       |
|  +-----------------------------+     |             |       |
|  |     Asset / Blob Store      |<----+-------------+       |
|  +--------------+--------------+                           |
|                 |                                          |
|  +--------------v--------------+   +-------------------+   |
|  |   Persistence (DB) Layer    |   | (P2) Everything   |   |
|  |   SQLite via sqlx           |   | + Search Index    |   |
|  +-----------------------------+   +-------------------+   |
|                 |                                          |
+-----------------|----------------------------------------+
                  v
        %APPDATA%\AllBoard\  (allboard.db + blobs\)
```

### 8.2 Rust Backend Modules

| Module | Responsibility | Phase |
| --- | --- | --- |
| `clipboard` | Read the Windows clipboard on paste, detect format (bitmap, DIB, text, HTML/URL), and normalize into a typed `PastePayload`. Decodes CF_BITMAP/CF_DIB to RGBA, captures CF_HTML and CF_UNICODETEXT, and recognizes URLs in text. | P0 |
| `assets` (blob store) | Content-addressed storage of binary assets (images, original GIF bytes) on disk under `blobs\`, keyed by BLAKE3 hash for dedup. Hands the WebView stable `asset://` / convertFileSrc URLs rather than base64. | P0 |
| `image` (image/GIF proc) | Decode, crop, and resize images; preserve animated GIFs intact (store original bytes for animation, plus a decoded first-frame for thumbnails/crop preview). Uses the Rust `image` crate; never blocks the IPC thread (runs on a Tokio blocking pool). | P0 |
| `persistence` (DB) | Embedded SQLite (via `sqlx`) holding boards, items, geometry/z-order, annotations, and asset references. Owns migrations and transactional writes. Multi-board schema from day one. | P0 |
| `hotkey` | Register and dispatch Windows global hotkeys (e.g. paste-to-active-board, focus app). Emits events into the frontend. | P0 |
| `ipc` (command surface) | The typed boundary: all `#[tauri::command]` handlers and the event emitters. Validates inputs, maps domain errors to a stable error enum. | P0 |
| `search` (+ Everything) | Built-in board/content search over the DB; optional acceleration via the Everything (voidtools) IPC when its service is detected on Windows. | P2 |

#### Persistence and the multi-board data model

Even though the multi-board management UI is P1, the schema is multi-board from day one per the confirmed decisions. SQLite is chosen over a key-value store because boards, items, and annotations are relational and benefit from transactional integrity, indexed queries (the basis for P2 search), and a single-file database that trivially satisfies the offline requirement.

| Table | Key columns | Notes |
| --- | --- | --- |
| `boards` | `id` (UUID), `name`, `kind` (`persistent` \| `scratch`), `created_at`, `updated_at` | `kind` drives the visually-distinct scratch board and easy-clear behavior. |
| `items` | `id`, `board_id` (FK), `type` (`image`\|`gif`\|`text`\|`link`), `x`, `y`, `w`, `h`, `z`, `asset_id` (nullable), `text_content` (nullable) | Freeform geometry + z-order. Binary content lives in the blob store, referenced by `asset_id`. |
| `assets` | `id`, `hash` (BLAKE3), `mime`, `byte_len`, `rel_path` | Content-addressed; dedups identical pastes. |
| `annotations` | `id`, `board_id` (FK), `shape` (`ellipse`\|`rect`), `x`, `y`, `w`, `h`, `color`, `z` | Highlight overlays, resizable, layered above items. |

Blobs are stored on the filesystem rather than as DB BLOBs so the WebView can stream large images directly via asset URLs and so the database file stays small and fast to back up (the P2 `.allboard` export bundles `db` rows + referenced blobs).

### 8.3 Frontend Architecture

#### Rendering approach — HTML5 Canvas 2D (decision)

The board surface uses a single **HTML5 Canvas 2D** rendering context, not raw WebGL and not a heavyweight scene-graph library.

Rationale, weighed against the P0 workload (large images, a moderate number of items per board, smooth zoom/pan, and ellipse/rect annotations):

- **Canvas 2D vs DOM elements:** A canvas avoids per-item DOM layout/compositing cost and gives one coherent coordinate space for zoom/pan (a single transform matrix), hit-testing, and annotation layering. DOM-per-item degrades quickly once items, drag, and continuous zoom are combined.
- **Canvas 2D vs WebGL:** WebGL wins only at thousands of simultaneous sprites or per-pixel shader effects. AllBoard v1 has neither; its item counts are modest and its primitives (images, strokes, ellipses, rectangles, text) map directly onto fast Canvas 2D calls (`drawImage`, `ellipse`, `strokeRect`). Canvas 2D removes WebGL's texture-management and shader complexity, ships less code, and is easier to keep accessible and maintainable. Large images are handled by decoding off-thread to `ImageBitmap` in the core/asset pipeline and drawing downscaled copies at the current zoom (mip-style), which keeps `drawImage` cheap without WebGL.
- **Animated GIFs** are rendered as an `<img>`/`ImageBitmap`-fed sequence composited onto the canvas, with original bytes preserved by the backend for export fidelity.

If a future board demands tens of thousands of items or GPU effects, the renderer is isolated behind a `BoardRenderer` interface so a WebGL backend can be added without touching state or IPC — a deliberate seam, not built now.

The renderer maintains two layers in draw order: the **content layer** (items, sorted by `z`) and the **annotation layer** (highlight shapes, always above content). A single world-to-screen transform implements pan/zoom; hit-testing converts pointer coordinates back into world space.

#### State management

A single reactive store holds the authoritative in-memory view of the active board: items, annotations, selection, camera (pan/zoom), and tool mode. Mutations follow a unidirectional flow — UI/interaction dispatches an intent, the store updates optimistically and schedules a debounced persist IPC call, and the renderer re-draws from the store on each animation frame. The store is the only thing the renderer reads, which keeps draw logic stateless and testable.

#### Component breakdown

| Component | Role |
| --- | --- |
| `AppShell` | Window chrome, board tab/title bar, global keyboard-shortcut dispatch. |
| `BoardCanvas` | Owns the `<canvas>`, the render loop, transform, and pointer hit-testing. |
| `BoardRenderer` | Pure draw routines for content + annotation layers (interface-isolated). |
| `Toolbar` | Tool selection: select/move, crop, ellipse, rectangle, color picker, zoom controls. |
| `SelectionLayer` | Resize/move handles for the selected item or annotation. |
| `CropOverlay` | Interactive crop rectangle for image items. |
| `BoardStore` | Reactive state + persistence orchestration. |
| `IpcClient` | Thin typed wrapper over Tauri `invoke`/`listen`. |

### 8.4 IPC Command and Event Contract

All frontend-to-backend calls are typed Tauri commands; backend-to-frontend signals are events. Binary assets are never returned inline — commands return an `asset_id`/URL the WebView loads via `convertFileSrc`.

**Commands (frontend → core):**

| Command | Purpose |
| --- | --- |
| `paste_from_clipboard(board_id)` | Read + normalize clipboard, persist the new item(s) and any blob, return the created item record(s). |
| `list_boards()` | Return board summaries (P1 management UI; available P0 for the single board + scratch). |
| `create_board(name, kind)` | Create a persistent or scratch board. |
| `rename_board(board_id, name)` | Rename/label a board (P1). |
| `delete_board(board_id)` / `clear_board(board_id)` | Delete a board or wipe a scratch board's contents. |
| `get_board(board_id)` | Load full board state: items, annotations, geometry, z-order. |
| `update_item(item_id, patch)` | Persist move/resize/z-order/text changes (debounced). |
| `delete_item(item_id)` | Remove an item. |
| `crop_image(item_id, rect)` | Crop an image item; writes a new blob, returns updated item. |
| `add_annotation(board_id, shape)` / `update_annotation` / `delete_annotation` | CRUD for highlight shapes. |
| `save_item_to_file(item_id, path)` | Export a single text/image item to a standalone file (P1). |
| `get_asset_url(asset_id)` | Resolve an asset to a WebView-loadable URL. |
| `search(query)` | Built-in (and, if detected, Everything-accelerated) search (P2). |

**Events (core → frontend):**

| Event | Purpose |
| --- | --- |
| `hotkey://paste` | Global hotkey fired requesting a paste into the active board. |
| `board://updated` | Backend-side change (e.g. external clipboard paste) to refresh state. |
| `asset://ready` | A long-running decode/processing job finished; the asset URL is now serveable. |
| `error://backend` | Surfaced backend error for non-blocking UI notification. |

### 8.5 Windows-Specific APIs and Cross-Platform Seams

v1 targets Windows 11 only. Windows-specific surfaces are confined to two backend modules:

- **Clipboard** (`clipboard` module): uses the Win32 clipboard formats (CF_DIB/CF_BITMAP, CF_UNICODETEXT, CF_HTML) via Tauri's clipboard plus the `windows`/`clipboard-win` crates for richer formats than the cross-platform plugin exposes.
- **Global hotkeys** (`hotkey` module): registered through `RegisterHotKey` (via Tauri's global-shortcut plugin), with Windows-native modifier handling.
- **(P2) Everything integration** (`search` module): Windows-only IPC to the voidtools Everything service when its named pipe/IPC window is detected.

Each of these sits behind a trait (`ClipboardProvider`, `HotkeyProvider`, `SearchProvider`) so a macOS/Linux implementation (P2) can be dropped in without touching the IPC surface, persistence, or renderer. No cross-platform code is written in v1, but the seams exist so cross-platform work is additive rather than a rewrite.

## 9. Data Model & Persistence

This section defines the durable state of AllBoard: how boards, items, annotations, and binary assets are modeled, stored, and evolved over time. The design satisfies the confirmed persistence decision (persistent-by-default boards plus distinct scratch boards), is sized for many boards from day one even though the management UI is a P1 deliverable, and keeps all binary data out of the database itself for performance and integrity.

### 9.1 Store Selection & Rationale

AllBoard uses **SQLite** as its embedded relational store, accessed from the Rust/Tauri backend via **`rusqlite`** (bundled SQLite, no external runtime dependency). Binary content — pasted images, GIFs, and generated thumbnails — is stored as **files on disk**, referenced from the database by a content hash and relative path. Plain text and link content is small and structured, so it is stored inline in the database.

| Decision | Choice | Justification |
|---|---|---|
| Store type | Embedded SQLite | Single-file, zero-administration, fully offline, ACID transactions, broad tooling. Matches the offline-first NFR and the "inner DB or local storage" note. |
| Rust crate | `rusqlite` with the `bundled` feature | Compiles SQLite directly into the Tauri binary — no system SQLite dependency, deterministic version. Synchronous API maps cleanly onto Tauri command handlers running on a worker thread. `sqlx` is rejected for v1: its async/compile-time-checked model adds complexity with no benefit for a single-process desktop app with a small connection count. |
| Binary assets | Files on disk, DB stores metadata + path | Keeps the DB file small and fast to open/back up; avoids SQLite blob bloat that degrades vacuum and page-cache behavior; lets the OS and image decoders memory-map large files directly. |
| Text / links | Inline in DB | Small, queryable (needed for P2 search), no dedup benefit from externalizing. |
| Concurrency | Single writer connection, WAL mode | Desktop app has one writer (the backend). WAL gives non-blocking reads and crash-safe commits, which underpins the autosave strategy in 9.7. |

SQLite is configured at open time with: `PRAGMA journal_mode = WAL;`, `PRAGMA synchronous = NORMAL;` (durable under WAL, faster than `FULL`), `PRAGMA foreign_keys = ON;`, and `PRAGMA busy_timeout = 5000;`.

### 9.2 On-Disk Application Data Layout

All persistent state lives under the Tauri app-data directory resolved on Windows 11 to `%APPDATA%\AllBoard\` (i.e. `C:\Users\<user>\AppData\Roaming\AllBoard\`):

```
%APPDATA%\AllBoard\
├─ allboard.db            # SQLite database (metadata, boards, items, annotations, asset records)
├─ allboard.db-wal        # SQLite write-ahead log (transient)
├─ allboard.db-shm        # SQLite shared-memory index (transient)
├─ assets\                # Content-addressed binary originals
│   ├─ 3f\
│   │   └─ 3fa9c2e1…d4.png      # filename = <full sha256>.<ext>; first 2 hex chars = subdir
│   └─ a1\
│       └─ a1b0ff34…9e.gif
├─ thumbnails\            # Derived previews, mirrors the asset sharding
│   ├─ 3f\
│   │   └─ 3fa9c2e1…d4_256.webp
│   └─ a1\
│       └─ a1b0ff34…9e_256.webp
└─ exports\               # Default output dir for P1/P2 file saves & .allboard exports
```

Rules:
- Asset and thumbnail files are sharded into 256 subdirectories by the first two hex characters of the SHA-256 hash to keep any single directory small.
- The database stores **relative** paths (`assets/3f/3fa9…d4.png`) so the entire `%APPDATA%\AllBoard` tree is relocatable and backup-friendly.
- `.db-wal` / `.db-shm` are SQLite-managed and excluded from any export or copy-based backup that is taken while the app is running (a checkpoint precedes backup — see 9.7).

### 9.3 Entities

Five core entities, plus a `schema_meta` table for migrations:

- **Board** — a canvas surface. `kind` distinguishes a normal persistent board from a scratch board.
- **Item** — a positioned object on a board: an image, GIF, text, or link.
- **Annotation** — a highlight shape (ellipse/rectangle) layered over an item or the board.
- **Asset** — a content-addressed binary file (image/GIF) with a thumbnail reference; shared/deduplicated across items.
- **schema_meta** — single-row table holding the schema version for migrations.

### 9.4 ERD (ASCII)

```
┌──────────────────────────┐
│          Board           │
│──────────────────────────│
│ id            TEXT  PK    │
│ name          TEXT        │
│ kind          TEXT  (P|S) │
│ pan_x,pan_y   REAL        │
│ zoom          REAL        │
│ created_at    INTEGER     │
│ updated_at    INTEGER     │
└─────────────┬────────────┘
              │ 1
              │
              │ N
┌─────────────┴────────────┐        N         ┌──────────────────────────┐
│          Item            │─────────────────▶│          Asset           │
│──────────────────────────│   asset_id (opt) │──────────────────────────│
│ id            TEXT  PK    │                  │ id          TEXT  PK      │
│ board_id      TEXT  FK ───┘                  │ hash        TEXT  UNIQUE  │
│ type  image|gif|text|link│                  │ mime        TEXT          │
│ x,y           REAL        │                  │ path        TEXT          │
│ w,h           REAL        │                  │ thumb_path  TEXT          │
│ z_index       INTEGER     │                  │ width       INTEGER       │
│ rotation      REAL        │                  │ height      INTEGER       │
│ asset_id      TEXT  FK    │                  │ byte_size   INTEGER       │
│ text_content  TEXT (null) │                  │ created_at  INTEGER       │
│ link_url      TEXT (null) │                  └──────────────────────────┘
│ crop_x..crop_h REAL(null) │
│ source_meta   TEXT(JSON)  │
│ created_at    INTEGER     │
│ updated_at    INTEGER     │
└─────────────┬────────────┘
              │ 1
              │ N
┌─────────────┴────────────┐
│       Annotation         │
│──────────────────────────│
│ id            TEXT  PK    │
│ board_id      TEXT  FK    │   ← always set (owning board)
│ item_id       TEXT  FK(n) │   ← set when attached to an item; null = board-level
│ shape   ellipse|rect      │
│ x,y,w,h       REAL        │
│ rotation      REAL        │
│ color         TEXT (#RGBA)│
│ stroke_width  REAL        │
│ fill          TEXT (null) │
│ z_index       INTEGER     │
│ created_at    INTEGER     │
│ updated_at    INTEGER     │
└──────────────────────────┘
```

Cardinality: a Board has many Items and many Annotations; an Item optionally references one Asset (text/link items have none); an Asset is referenced by zero-or-more Items (dedup); an Annotation belongs to exactly one Board and optionally to one Item.

### 9.5 SQL Schema Sketch

IDs are application-generated UUIDv4 strings (stable across export/import). Timestamps are Unix epoch milliseconds (`INTEGER`). Coordinates and sizes are board-space `REAL` values (device-independent; the frontend applies pan/zoom at render time).

```sql
PRAGMA foreign_keys = ON;

CREATE TABLE schema_meta (
    id           INTEGER PRIMARY KEY CHECK (id = 1),
    version      INTEGER NOT NULL
);

CREATE TABLE board (
    id           TEXT    PRIMARY KEY,
    name         TEXT    NOT NULL DEFAULT 'Untitled board',
    kind         TEXT    NOT NULL DEFAULT 'persistent'
                         CHECK (kind IN ('persistent','scratch')),
    pan_x        REAL    NOT NULL DEFAULT 0,
    pan_y        REAL    NOT NULL DEFAULT 0,
    zoom         REAL    NOT NULL DEFAULT 1.0,
    created_at   INTEGER NOT NULL,
    updated_at   INTEGER NOT NULL
);

CREATE TABLE asset (
    id           TEXT    PRIMARY KEY,
    hash         TEXT    NOT NULL UNIQUE,      -- sha256 hex of original bytes
    mime         TEXT    NOT NULL,             -- e.g. image/png, image/gif
    path         TEXT    NOT NULL,             -- relative: assets/3f/<hash>.png
    thumb_path   TEXT,                         -- relative: thumbnails/3f/<hash>_256.webp
    width        INTEGER NOT NULL,
    height       INTEGER NOT NULL,
    byte_size    INTEGER NOT NULL,
    created_at   INTEGER NOT NULL
);

CREATE TABLE item (
    id           TEXT    PRIMARY KEY,
    board_id     TEXT    NOT NULL REFERENCES board(id) ON DELETE CASCADE,
    type         TEXT    NOT NULL CHECK (type IN ('image','gif','text','link')),
    x            REAL    NOT NULL DEFAULT 0,
    y            REAL    NOT NULL DEFAULT 0,
    w            REAL    NOT NULL,
    h            REAL    NOT NULL,
    z_index      INTEGER NOT NULL DEFAULT 0,
    rotation     REAL    NOT NULL DEFAULT 0,   -- degrees
    asset_id     TEXT    REFERENCES asset(id) ON DELETE RESTRICT,
    text_content TEXT,                         -- non-null for type='text'
    link_url     TEXT,                         -- non-null for type='link'
    crop_x       REAL,                         -- crop rect in asset pixel space
    crop_y       REAL,
    crop_w       REAL,
    crop_h       REAL,
    source_meta  TEXT,                         -- JSON: { "origin":"clipboard", "captured_at":..., "title":... }
    created_at   INTEGER NOT NULL,
    updated_at   INTEGER NOT NULL,
    CHECK (
        (type IN ('image','gif') AND asset_id IS NOT NULL)
     OR (type = 'text'           AND text_content IS NOT NULL)
     OR (type = 'link'           AND link_url    IS NOT NULL)
    )
);

CREATE TABLE annotation (
    id           TEXT    PRIMARY KEY,
    board_id     TEXT    NOT NULL REFERENCES board(id)  ON DELETE CASCADE,
    item_id      TEXT             REFERENCES item(id)   ON DELETE CASCADE,
    shape        TEXT    NOT NULL CHECK (shape IN ('ellipse','rect')),
    x            REAL    NOT NULL,
    y            REAL    NOT NULL,
    w            REAL    NOT NULL,
    h            REAL    NOT NULL,
    rotation     REAL    NOT NULL DEFAULT 0,
    color        TEXT    NOT NULL DEFAULT '#FF3B30FF', -- stroke color, #RRGGBBAA
    stroke_width REAL    NOT NULL DEFAULT 3.0,
    fill         TEXT,                                 -- null = no fill (highlight outline)
    z_index      INTEGER NOT NULL DEFAULT 0,
    created_at   INTEGER NOT NULL,
    updated_at   INTEGER NOT NULL
);

CREATE INDEX idx_item_board        ON item(board_id);
CREATE INDEX idx_item_asset        ON item(asset_id);
CREATE INDEX idx_annotation_board  ON annotation(board_id);
CREATE INDEX idx_annotation_item   ON annotation(item_id);
CREATE INDEX idx_board_kind        ON board(kind);
```

Design notes:
- **`ON DELETE CASCADE`** from `board` removes its items and annotations atomically; **`ON DELETE RESTRICT`** from `item → asset` prevents orphaning an asset that is still referenced — asset deletion is handled by the GC pass in 9.8, not by item deletion.
- **Crop is non-destructive**: `crop_*` defines a rectangle in the asset's original pixel space, leaving the underlying file untouched so crops are reversible and the shared asset stays dedup-eligible.
- **`source_meta`** is opaque JSON for provenance (clipboard origin, capture time, link title/favicon) — additive fields here never require a schema migration.

### 9.6 Migrations

Schema evolution is governed by the single-row `schema_meta` table holding an integer `version`. On startup the backend runs an idempotent migration runner:

1. Open the DB; create it from the v1 schema if absent and set `version = 1`.
2. Read `schema_meta.version`. While `version < CURRENT_APP_SCHEMA`, apply the next ordered, hand-written migration step inside a single transaction, then increment `version` in the same transaction. A failed step rolls back fully — the app never runs against a half-migrated schema.
3. Migrations are **forward-only** and embedded in the binary as ordered SQL/Rust steps; there is no down-migration in v1 (a pre-migration copy of `allboard.db` is taken when a step would alter existing tables, enabling manual rollback if needed).

This keeps migrations deterministic, offline, and testable without an external migration framework.

### 9.7 Autosave & Write Strategy

AllBoard is autosave-only — there is no explicit "save" action for board state.

- **Debounced commits**: continuous UI gestures (drag, resize, pan, zoom) update in-memory state immediately and are flushed to SQLite on a trailing debounce (250 ms idle) so a drag produces one final `UPDATE`, not hundreds. Discrete actions (paste, delete, add annotation, crop confirm) commit immediately.
- **Transactional writes**: each logical change is a single transaction. A paste that creates an asset + thumbnail + item is committed atomically so the DB never references a missing file or vice versa (the asset/thumbnail files are written and fsync'd to disk *before* the DB row referencing them is committed).
- **WAL + `synchronous = NORMAL`** provides crash-safe durability: a power loss can lose at most the last uncommitted in-flight gesture, never corrupt the database.
- **Touch semantics**: any insert/update to an item or annotation also bumps the parent `board.updated_at`, which drives the P1 board list ordering ("recently used").
- **Checkpoint on idle/exit**: the app issues `PRAGMA wal_checkpoint(TRUNCATE)` on graceful shutdown and periodically while idle, keeping the WAL bounded and ensuring a clean single-file copy is available for backup/export.

Scratch boards use the identical write path; they are ordinary rows with `kind = 'scratch'`, so they survive a crash/restart but are visually flagged and offer a one-click "Clear scratch board" that deletes all child items/annotations in one transaction.

### 9.8 Integrity, Hashing & Deduplication

- **Content addressing**: every binary asset is identified by the SHA-256 of its original bytes. On paste, the backend hashes the incoming bytes, and if an `asset` row with that `hash` already exists it reuses it instead of writing a duplicate file — identical images pasted across boards share one file on disk and one row.
- **Write-then-record ordering**: the asset file (and its generated thumbnail) is written to `assets/`/`thumbnails/` and fsync'd *before* the `asset` row is inserted, so a crash can leave an unreferenced file (harmless, GC-collected) but never a DB row pointing at a missing file.
- **Thumbnails**: on asset creation the backend decodes the image (animated GIFs: first frame) and produces a 256 px max-dimension WebP thumbnail stored under `thumbnails/`. Thumbnails are regenerable from originals, so they are excluded from integrity-critical paths and can be rebuilt if missing.
- **Asset garbage collection**: because assets are shared, deleting an item never deletes its file. A periodic/idle GC pass (and an on-demand "Reclaim space" action) finds `asset` rows with zero referencing `item` rows, deletes their files, then deletes the rows — all transactionally, after a grace period to tolerate undo.
- **Startup integrity check**: on launch the backend runs `PRAGMA quick_check`; on failure it surfaces a recovery dialog rather than silently operating on a corrupt DB.

### 9.9 `.allboard` Export Container [P2]

The `.allboard` file is the unified, portable, offline board container for sharing and backup. At a high level:

- **Format**: a single ZIP archive with a fixed internal layout — a `manifest.json` (format version, app version, export timestamp, board IDs included), a `board.json` / `data.json` carrying the exported `board`, `item`, and `annotation` records (the relevant DB rows serialized to JSON), and an `assets/` directory holding only the binary originals referenced by the exported items (thumbnails are regenerated on import, not shipped).
- **Self-contained**: assets travel inside the archive keyed by their SHA-256, so an `.allboard` file opens with no external dependencies on another machine and import dedups against existing assets by hash.
- **Scope**: a single `.allboard` can contain one board or many, enabling both per-board sharing and full-library backup.
- **Versioning**: `manifest.json.format_version` is independent of the SQLite `schema_meta.version`; import maps the container's records onto the current schema, regenerating IDs only on collision to support merge-import.

This container layout is specified in detail in the P2 export section; the data model above is designed so that export is a straightforward, lossless serialization of existing rows plus their hashed asset files.

## 10. UI/UX Design & Interaction

AllBoard's interface is built around a single principle: **the board is the application**. Chrome is minimal, persistent UI is deferred to the edges of the window, and the neutral canvas dominates the viewport so pasted content is always the visual focus. The app is a native Windows 11 desktop window (Tauri v2) and follows Windows conventions for window controls, focus behavior, and keyboard idioms.

### 10.1 Layout & Window Structure

The main window is composed of four regions:

| Region | Position | Purpose | Phase |
|---|---|---|---|
| **Board canvas** | Fills the window (primary surface) | Neutral, infinite-feeling pannable surface holding all pasted items and annotations | P0 |
| **Top toolbar** | Pinned top, full width, low height | Tool selection, zoom controls, board identity/name, scratch indicator | P0 |
| **Board switcher rail** | Collapsible left edge | List/create/name/switch/delete boards | P1 (reserved space in P0) |
| **Status strip** | Pinned bottom, thin | Zoom %, selection count, scratch/clear affordance, coordinates | P0 |

The canvas uses a **neutral background** (light grey `#F4F4F5` in light theme, near-black `#1B1B1F` in dark theme) with an optional faint dot grid at 5% contrast to give spatial reference during pan/zoom without competing with content. The grid is purely visual, never exported, and can be toggled off.

#### Main window wireframe (P0, with P1 rail shown collapsed)

```
+----------------------------------------------------------------------+
| [≡] AllBoard — "Design Refs"  ●scratch     - □ x                      |  window titlebar
+----------------------------------------------------------------------+
| [↧Paste] | [▭][◯][✎ crop] | color:[■■■■■▾] | [-] 100% [+] [Fit][1:1] |  top toolbar
+--+-------------------------------------------------------------------+
|  |                                                                   |
|B |        +-----------+                                              |
|o |        |  image    |        "a pasted text note"                  |
|a |        |  (gif)    |                                              |
|r |        +-----------+        +------------------+                  |
|d |                             |  ◯ highlight     |                  |
|  |     https://example.com     |   (annotation)   |                  |
|R |                             +------------------+                  |
|a |                                                                   |
|i |                                                                   |
|l |                                                                   |
+--+-------------------------------------------------------------------+
| 100%  |  2 selected  |  ● Scratch — [Clear board]   |  x:420 y:180   |  status strip
+----------------------------------------------------------------------+
```

The left **board switcher rail** (`[≡]`) is rendered as a collapsed handle in P0 to reserve its position; it expands into a named-board list in P1. The data model supports many boards from day one, so the rail only adds presentation, not new persistence concepts.

### 10.2 Interaction Model

#### Paste placement behavior
- **Ctrl+V** pastes clipboard content (image, animated GIF, plain text, or URL/link) onto the active board as a new item. The Rust backend decodes the clipboard payload and hands the frontend a typed item; the canvas places it.
- Placement target priority: (1) the current **pointer position** if the pointer is over the canvas; otherwise (2) the **viewport center**. New items snap fully into view and become the selected item.
- Successive pastes that resolve to the same point are **cascaded** by a small offset (~24 px screen-space) so stacked pastes never fully occlude one another.
- Images and GIFs paste at native pixel size, downscaled to fit if they exceed 80% of the viewport. Text and links paste as auto-sized cards. Animated GIFs play immediately at native frame rate.

#### Selection & transform handles
- Click selects a single item; **Shift+Click** adds/removes from a multi-selection; click on empty canvas deselects. **Ctrl+A** selects all items on the board.
- A selected item shows a bounding box with **eight resize handles** (4 corners + 4 edges) and a selection outline. Corner handles resize proportionally; **Shift** while dragging a corner toggles to free aspect; edge handles resize one axis. A multi-selection shows a single combined bounding box that transforms all members together.
- Handles are screen-space constant size (they do not scale with board zoom) so they stay grabbable at any zoom level.

#### Drag, resize, z-order
- Drag the body of a selected item to move it. Dragging respects multi-selection (all move together).
- **Z-order** is controlled by `Ctrl+]` (bring forward), `Ctrl+[` (send backward), `Ctrl+Shift+]` (bring to front), `Ctrl+Shift+[` (send to back). Newly pasted items land on top.
- Annotation shapes (circles/rectangles) are ordinary z-ordered items and by default layer **above** content, since their purpose is to mark it up.

#### Zoom & pan controls
- **Mouse wheel** zooms the canvas, centered on the pointer (cursor-anchored zoom). Range 10%–800%.
- **Ctrl+Wheel** also zooms (for trackpads/mice without free scroll); **Shift+Wheel** pans horizontally; plain wheel with no modifier zooms (canvas zoom is the default wheel action since the board has no document scroll).
- **Space+Drag** or **Middle-mouse drag** pans the board. Two-finger trackpad drag pans.
- Keyboard: `Ctrl+=`/`Ctrl+-` zoom in/out, `Ctrl+0` reset to 100%, `F` fit all content to viewport.

#### Annotation tool affordances & color picker
- The toolbar exposes a **rectangle** tool `[▭]` and an **ellipse/circle** tool `[◯]`. Selecting a tool changes the cursor to a crosshair; click-drag on the canvas draws the shape; releasing creates a resizable annotation item and re-selects the **Select** tool (single-use), or stays active if the tool is "locked" by double-clicking it.
- Shapes are **outline-only by default** (transparent fill) so underlying content stays visible; fill can be toggled.
- The **color picker** `[■■■■■▾]` is a compact swatch row of high-contrast preset colors (red, orange, yellow, green, blue, magenta, white/black) plus a "more" chevron opening a full picker. The chosen color applies to the next-drawn shape and to the stroke of the current selection. Stroke width has a small stepper (thin/medium/thick).

#### Crop UX
- With an image selected, the crop tool `[✎ crop]` (or `C`) enters **crop mode**: the rest of the canvas dims, a crop rectangle with handles appears over the image, and the area outside the rectangle is shown as a darkened overlay.
- Drag the crop handles to define the region; **Enter** commits, **Esc** cancels. Crop is **non-destructive at the model level** — the original pixels are retained so crop can be re-edited or reset, while the board displays the cropped result. Crop applies to images only (not text/links); the tool is disabled when a non-image is selected.

#### Scratch-board visual treatment & clear action
- A board flagged as **scratch** is visually distinct: a colored accent bar in the toolbar, a `●scratch` chip next to the board name, and a subtly tinted canvas vignette at the edges. This signals impermanence without harming the neutral working area.
- The status strip surfaces a **`[Clear board]`** action only for scratch boards. Clearing prompts a single lightweight confirmation ("Clear all items from this scratch board?") and is **undoable**. Scratch boards persist in the DB like any board (per the persistence decision) but are designed to be discarded freely.

#### Empty states
- A brand-new empty board shows a centered, low-emphasis prompt: **"Paste anything — Ctrl+V"** with secondary hints (drag to arrange, wheel to zoom). The hint disappears on first paste.
- An empty scratch board reads **"Scratch board — paste freely, clear when done."** The empty-state text is never exported and never part of board content.

#### Undo/redo affordances
- **Ctrl+Z** undo, **Ctrl+Y** (and **Ctrl+Shift+Z**) redo. The history covers paste, move, resize, z-order changes, annotation create/edit, crop, delete, and clear-board.
- Undo/redo are reachable from the toolbar overflow menu with visible shortcut labels. A brief, non-blocking toast confirms large/irreversible-looking operations (e.g., "Board cleared — Undo").

### 10.3 Keyboard Shortcuts

All shortcuts follow Windows conventions. Shortcuts are active when the board canvas has focus; text-editing inside a text item captures typing and standard text-editing keys instead.

| Action | Shortcut | Notes | Phase |
|---|---|---|---|
| Paste content | `Ctrl+V` | Places at pointer, else viewport center | P0 |
| Save selected item to file | `Ctrl+S` | Exports selected text/image to a standalone file | P1 |
| Undo | `Ctrl+Z` | | P0 |
| Redo | `Ctrl+Y` / `Ctrl+Shift+Z` | | P0 |
| Delete selection | `Delete` / `Backspace` | Removes selected item(s) | P0 |
| Select all | `Ctrl+A` | All items on board | P0 |
| Zoom in | `Ctrl+=` (`Ctrl++`) | Cursor/viewport anchored | P0 |
| Zoom out | `Ctrl+-` | | P0 |
| Reset zoom (100%) | `Ctrl+0` | | P0 |
| Fit content to view | `F` | Frames all items | P0 |
| Pan board | `Space+Drag` / Middle-drag | Hold to pan | P0 |
| Select tool | `V` | Default pointer tool | P0 |
| Rectangle tool | `R` | Draw rectangle annotation | P0 |
| Ellipse/circle tool | `O` | Draw ellipse annotation | P0 |
| Crop tool | `C` | Image selected only | P0 |
| Commit crop | `Enter` | While in crop mode | P0 |
| Cancel crop / deselect / exit tool | `Esc` | Context-dependent escape | P0 |
| Bring forward / send backward | `Ctrl+]` / `Ctrl+[` | Z-order step | P0 |
| Bring to front / send to back | `Ctrl+Shift+]` / `Ctrl+Shift+[` | Z-order extreme | P0 |
| Duplicate selection | `Ctrl+D` | Offset copy | P0 |
| New scratch board | `Ctrl+Shift+N` | Creates and switches to scratch board | P0 |
| Next / previous board | `Ctrl+Tab` / `Ctrl+Shift+Tab` | Cycle boards via switcher | P1 |
| Toggle board switcher rail | `Ctrl+B` | Show/hide left rail | P1 |

`Esc` follows a clear precedence: cancel crop mode -> exit active annotation tool back to Select -> deselect current selection.

#### Annotation toolbar wireframe

```
+-----------------------------------------------------------------------+
| [V Select] | [R ▭ Rect] [O ◯ Ellipse] | [C ✎ Crop]                    |
|------------+---------------------------+-----------------------------  |
| Stroke:  ( • thin  |  ●● med  |  ●●● thick )                           |
| Fill:    [ off | on ]                                                  |
| Color:   [■red][■org][■yel][■grn][■blu][■mag][■wht/blk]  [▾ more…]     |
+-----------------------------------------------------------------------+
```

The annotation toolbar is contextual: stroke, fill, and color controls appear when an annotation tool is active or an annotation item is selected, and collapse otherwise to keep the chrome minimal.

### 10.4 Theming & Visual Simplicity Principles

- **Light & dark themes** are both supported and follow the **Windows 11 system theme** by default, with a manual override. The neutral canvas, toolbar surfaces, dot grid, and selection chrome each have paired light/dark values; pasted content is never recolored.
- **Selection and annotation chrome stay legible in both themes**: selection outlines and handles use a fixed accent (blue) with a contrasting halo so they read against any pasted image, light or dark.
- **Visual simplicity is enforced by rule**: (1) chrome lives only at the top, bottom, and a collapsible left edge — never floating over content except transient handles/overlays; (2) controls are icon-first with text labels on hover/tooltip; (3) no decorative gradients or shadows on the canvas; (4) color is reserved for meaning (selection, scratch accent, annotation colors), not decoration; (5) every interactive control exposes its keyboard shortcut in its tooltip.
- **Accessibility**: the full interaction set is keyboard-reachable, focus order is logical (toolbar -> canvas -> status strip), focus rings are always visible, and toolbar controls carry accessible names/roles for screen readers. Contrast for chrome and text meets WCAG AA in both themes.

## 11. Clipboard & Content Ingestion

This section defines how AllBoard detects, negotiates, sanitizes, and renders content arriving from the Windows clipboard. All clipboard interaction is owned exclusively by the Rust backend (per CONFIRMED DECISION 2); the web frontend never touches the system clipboard directly. The frontend requests a paste and receives a fully-processed, sanitized item descriptor over a Tauri command/event boundary.

### 11.1 Supported Content Types

AllBoard recognizes the following clipboard content categories on Windows 11. Each maps to a canonical internal `ItemKind` persisted in the local DB (CONFIRMED DECISION 3).

| ItemKind | Source clipboard formats (Win32) | Rendered on canvas? | Priority |
| --- | --- | --- | --- |
| `Image` | `CF_DIBV5`, `CF_DIB`, `CF_BITMAP`, registered `"PNG"` | Yes | P0 |
| `AnimatedGif` | registered `"GIF"` / `image/gif` file payload | Yes (animated) | P0 |
| `Text` | `CF_UNICODETEXT`, `CF_TEXT` | Yes | P0 |
| `RichText` | registered `"HTML Format"`, `CF_RTF` (RTF reduced to text in v1) | Yes (sanitized HTML subset) | P0 |
| `Link` | `CF_UNICODETEXT` that parses as a URL, `"HTML Format"` anchor, `CF_HDROP` `.url` | Yes (link card) | P0 |
| `File` | `CF_HDROP` (arbitrary files) | No — saved to temp/scratch context | P0 |

### 11.2 Format Negotiation & Priority Order

When the clipboard offers multiple representations of the same payload (the common case — e.g., a browser image copy exposes `PNG`, `CF_DIBV5`, and `"HTML Format"` simultaneously), the backend MUST select exactly one canonical representation using the deterministic priority order below. The first available format wins; lower-priority formats for the same paste are discarded.

| Order | Format probed | Resolves to | Rationale |
| --- | --- | --- | --- |
| 1 | registered `"PNG"` | `Image` | Lossless, alpha-correct, no DIB top-down/BGR ambiguity. |
| 2 | `CF_DIBV5` | `Image` | Carries alpha + color-space; preferred over legacy DIB. |
| 3 | `CF_DIB` / `CF_BITMAP` | `Image` | Legacy fallback; assume opaque, premultiply not applied. |
| 4 | registered `"GIF"` (or `CF_HDROP` of a single `.gif`) | `AnimatedGif` | Preserve animation frames rather than flatten to a still. |
| 5 | `CF_HDROP` (one or more non-image files) | `File` | Arbitrary files → temp/scratch context (see 11.6). |
| 6 | registered `"HTML Format"` | `RichText` or `Link` | Sanitized; collapses to `Link` if the fragment is a single anchor. |
| 7 | `CF_UNICODETEXT` / `CF_TEXT` | `Link` or `Text` | If the trimmed string parses as a valid `http(s)`/`mailto` URL → `Link`; else `Text`. |

Negotiation rules:

- **FR-CLIP-001 | P0** — When both an image format (orders 1–3) and `"HTML Format"`/text are present, the image MUST win. Acceptance: copying an image from a browser pastes the bitmap, not the surrounding HTML.
- **FR-CLIP-002 | P0** — `CF_HDROP` containing exactly one image/GIF file MUST be ingested as `Image`/`AnimatedGif` (decoded and rendered), not as a generic `File`. Acceptance: copying a single `.png` from Explorer renders it on the canvas.
- **FR-CLIP-003 | P0** — `CF_HDROP` containing any non-renderable file, or more than one file, MUST be ingested as `File` and routed to temp/scratch context. Acceptance: copying a `.zip` adds a file reference to scratch, nothing is drawn on the canvas.
- **FR-CLIP-004 | P0** — URL detection MUST run before plain-text fallback so a copied link becomes a `Link` card. Acceptance: copying `https://example.com` yields a link item, not a text block.

### 11.3 Image Ingestion, Size Limits & Thumbnailing

| ID | Statement | Priority | Acceptance criteria |
| --- | --- | --- | --- |
| FR-CLIP-010 | Bitmap clipboard formats MUST be decoded in Rust (`image` crate) and re-encoded to lossless PNG for the canonical stored blob. | P0 | A pasted `CF_DIBV5` produces a valid PNG byte blob in the DB. |
| FR-CLIP-011 | The backend MUST enforce a hard ingest ceiling of **128 MB decoded** and **40 megapixels**; payloads exceeding either are rejected with a user-facing error and not persisted. | P0 | A 50,000×50,000 paste is refused with a clear message; app does not OOM. |
| FR-CLIP-012 | Images exceeding **8,192 px** on the longest edge MUST be downscaled (Lanczos3) to fit 8,192 px for the rendered/displayed copy; the original full-resolution PNG is retained as the source blob. | P0 | A 12,000 px-wide paste displays a downscaled copy; export later can use the original. |
| FR-CLIP-013 | A thumbnail (max 256 px longest edge, PNG) MUST be generated for every image/GIF item for fast board/list rendering. | P0 | Each image item has an associated thumbnail blob ≤256 px. |
| FR-CLIP-014 | Decode work MUST run off the UI/event thread (Tauri async command / blocking task) so large pastes never freeze the board. | P0 | Pasting a 100 MB image keeps the UI responsive; a progress/pending state is shown. |

GIF handling (`AnimatedGif`): the GIF byte stream is stored verbatim as the canonical blob (frames preserved for animated playback in the frontend `<img>`/canvas layer). The first frame is decoded for thumbnail and dimension metadata. The 128 MB / 40 MP ceilings (FR-CLIP-011) apply to the GIF's logical canvas size.

### 11.4 Text, Rich Text & Link Ingestion

- **Plain text** (`Text`): `CF_UNICODETEXT` is read as UTF-16 and stored as UTF-8. A length cap of **1 MB** of text applies; longer pastes are truncated with a visible indicator and the full text retained in temp/scratch.
- **Rich text / HTML** (`RichText`): the Windows `"HTML Format"` payload is parsed, its `StartFragment`/`EndFragment` slice extracted, then **sanitized** (see 11.5) into a restricted HTML subset before storage. RTF (`CF_RTF`) is reduced to its plain-text content in v1 (full RTF styling is out of scope for P0).
- **Links** (`Link`): a `Link` item stores the canonical absolute URL, a display label (anchor text if from HTML, else the URL), and a reserved nullable `preview` field (title/description/favicon/og-image). **Preview/metadata generation requires a network fetch and is therefore DEFERRED (P2) and gated behind the offline policy in 11.5** — v1 renders a static link card from local data only.

| ID | Statement | Priority | Acceptance criteria |
| --- | --- | --- | --- |
| FR-CLIP-020 | A clipboard string parsing as a valid `http`/`https`/`mailto` URL MUST become a `Link` item with the absolute URL stored. | P0 | Copying a URL yields a link card showing the host/label. |
| FR-CLIP-021 | HTML pastes MUST be sanitized to a safe subset before being stored or rendered. | P0 | A pasted `<script>` tag is stripped; no script executes. |
| FR-CLIP-022 | Link preview/metadata fetching MUST NOT occur in v1 and MUST never occur while offline. | P2 | No outbound request is made on paste in v1. |

### 11.5 Security & Sanitization

Pasted content is untrusted input. The following are hard requirements (CONFIRMED DECISION: "no new vulnerabilities").

| ID | Statement | Priority | Acceptance criteria |
| --- | --- | --- | --- |
| NFR-CLIP-001 | Pasted content MUST NEVER be auto-executed or auto-navigated. No `javascript:`/`data:`/`vbscript:` URLs are honored; clicking a `Link` MUST open via the OS default browser through the Tauri shell opener with an explicit user click only. | P0 | A `javascript:` link is rendered inert; clicking does nothing harmful. |
| NFR-CLIP-002 | HTML MUST be sanitized server-side in Rust (e.g., `ammonia`) to an allowlist of structural/formatting tags (`p, br, b, i, u, em, strong, ul, ol, li, a, span, h1–h6, code, pre, blockquote`); `<script>`, `<style>`, `<iframe>`, `<object>`, event handler attributes (`on*`), and inline CSS that loads resources MUST be removed. | P0 | Sanitizer unit tests confirm dangerous tags/attrs are stripped. |
| NFR-CLIP-003 | Sanitized HTML rendered in the frontend MUST be constrained by a strict Content-Security-Policy that forbids inline scripts and remote subresource loads (no `img-src`/`connect-src` to remote origins while offline). | P0 | CSP blocks any remote resource referenced by pasted HTML. |
| NFR-CLIP-004 | No remote network fetch (favicons, og-images, link previews, remote `<img>` in HTML) MUST occur as a side effect of pasting, and none MUST occur while the app is offline. | P0 | Network monitor shows zero outbound requests on paste. |
| NFR-CLIP-005 | Remote `<img src="http…">` in pasted HTML MUST be neutralized (src stripped or replaced with a placeholder) so HTML cannot beacon the user's IP/activity. | P0 | A tracking-pixel `<img>` issues no request. |
| NFR-CLIP-006 | File payloads (`CF_HDROP`) MUST be referenced by path and copied into AllBoard's managed temp/scratch storage; original file contents are never executed and only opened on explicit user action. | P0 | A pasted `.exe` is stored as an inert reference, never launched. |

### 11.6 File Payload Policy (Arbitrary Files → Temp/Scratch)

Per the original notes ("files can be just saved to temp context") and CONFIRMED DECISION 3, arbitrary files are **not** rendered on the canvas. When `CF_HDROP` resolves to `File` (per 11.2 orders 5 and FR-CLIP-003):

1. Each file path is recorded as a `File` item (name, extension, size, source path) attached to the active board's **temp/scratch context**, not the canvas surface.
2. The file's bytes are copied into AllBoard's managed scratch storage directory so the reference survives the source being moved/deleted.
3. The scratch context is the visually-distinct area defined for temporary content; the user can clear/discard it in one action.
4. Single-image/single-GIF `CF_HDROP` is the explicit exception — it is decoded and rendered (FR-CLIP-002).

### 11.7 Deduplication via Content Hashing

| ID | Statement | Priority | Acceptance criteria |
| --- | --- | --- | --- |
| FR-CLIP-030 | The backend MUST compute a BLAKE3 content hash over the canonical normalized payload (decoded-then-PNG-encoded bytes for images; UTF-8 bytes for text; raw GIF bytes; normalized absolute URL for links) and store it on the item. | P0 | Identical pastes produce identical hashes. |
| FR-CLIP-031 | On paste, if an item with the same hash already exists **on the active board**, the backend MUST NOT create a duplicate blob; it SHOULD place a lightweight reference (new canvas instance) pointing at the existing blob, or focus the existing item per the dedup-mode setting. | P0 | Pasting the same image twice does not double DB blob storage. |
| FR-CLIP-032 | Blob storage MUST be content-addressed so a blob shared across boards/items is stored once and reference-counted. | P1 | The same image on two boards occupies one stored blob. |

Hashing is performed on the normalized canonical bytes (after image decode/re-encode and after URL normalization), so trivial format differences (DIB vs PNG of the same picture) deduplicate correctly.

### 11.8 Canvas Placement After Paste

| ID | Statement | Priority | Acceptance criteria |
| --- | --- | --- | --- |
| FR-CLIP-040 | A newly pasted renderable item MUST be placed at the current viewport center in board coordinates (accounting for active zoom/pan), at the top of the z-order, and auto-selected. | P0 | After paste, the item appears centered in view, on top, with selection handles. |
| FR-CLIP-041 | Successive pastes without moving the view MUST be cascade-offset (e.g., +24,+24 px each) so they do not perfectly stack and become invisible. | P0 | Three rapid pastes land in a visible diagonal cascade. |
| FR-CLIP-042 | Items MUST be placed at natural pixel size, clamped so the longest edge does not exceed ~80% of the current viewport; oversized items are scaled-to-fit on placement (the stored blob is unchanged). | P0 | A large image fits within the visible board on paste. |
| FR-CLIP-043 | Placement MUST be a single undoable action. | P1 | Ctrl+Z removes the just-pasted item. |

### 11.9 Paste Pipeline (Numbered Steps)

The end-to-end pipeline executed by the Rust backend when a paste is requested:

1. **Trigger** — User invokes paste (Ctrl+V, global hotkey, or toolbar button); frontend calls the `paste_from_clipboard` command with the current viewport transform.
2. **Open & enumerate** — Backend opens the Windows clipboard and enumerates all available formats.
3. **Negotiate** — Apply the priority order (11.2) to select one canonical format and resolve the target `ItemKind`.
4. **Read raw payload** — Read the selected format's bytes (or `CF_HDROP` paths) off the UI thread.
5. **Decode/normalize** — Decode images to pixels then re-encode to canonical PNG; extract HTML fragment; read text as UTF-8; collect file paths.
6. **Enforce limits** — Apply size/megapixel ceilings (FR-CLIP-011); reject or downscale per 11.3; truncate oversized text.
7. **Sanitize** — Run HTML/link through the sanitizer and URL-scheme allowlist (11.5); strip remote subresources.
8. **Hash & dedup** — Compute BLAKE3 over normalized bytes; check active board for an existing match (11.7).
9. **Persist** — Write the (content-addressed) blob + thumbnail + item metadata to the local DB; route `File` items to temp/scratch storage (11.6).
10. **Compute placement** — Determine viewport-center coordinates, cascade offset, fit-scale, and z-order (11.8).
11. **Return & render** — Return the item descriptor to the frontend and emit `item-added`; frontend renders it on the canvas, selected.
12. **Error path** — On rejection/failure, emit `paste-rejected` with a reason code; nothing is persisted.

### 11.10 Relevant Tauri Commands & Events

**Commands (frontend → Rust):**

| Command | Purpose |
| --- | --- |
| `paste_from_clipboard(board_id, viewport)` | Run the full pipeline; return the new item descriptor(s). |
| `peek_clipboard_formats()` | Enumerate available clipboard formats (for UI affordances/diagnostics). |
| `get_item_blob(item_id)` | Stream a stored blob (full-res image/GIF) to the frontend renderer. |
| `get_item_thumbnail(item_id)` | Return the thumbnail blob for fast list/board rendering. |
| `open_link(url)` | Open a sanitized, allowlisted `Link` URL via the OS default browser (explicit user action only). |
| `save_scratch_file(item_id)` / `clear_scratch(board_id)` | Manage temp/scratch file context (11.6). |

**Events (Rust → frontend):**

| Event | Payload / meaning |
| --- | --- |
| `item-added` | A new item was ingested and persisted; carries the item descriptor + placement. |
| `paste-pending` | A large paste is decoding/processing (drives the UI busy state, FR-CLIP-014). |
| `paste-rejected` | Paste failed/refused; carries a reason code (too-large, unsupported, empty-clipboard). |
| `scratch-updated` | A `File` item was added to or cleared from temp/scratch context. |

## 12. Annotation & Editing Engine

The Annotation & Editing Engine is the interactive layer that sits on top of every board item. It implements the P0 annotation and editing requirements — zoom & pan, crop, and resizable highlight shapes — under a strict **non-destructive** model: the original pasted asset (image, GIF, text, link) is never mutated by an edit. All edits are stored as separate, serializable state alongside the asset reference, so any edit can be re-rendered, re-edited, or removed without data loss. This is foundational to the persistence model (Section 3): what we persist is the *description* of edits, not a flattened pixel result.

### 12.1 Coordinate Model: World vs Screen

The board is an infinite 2D plane. Two coordinate spaces are defined and rigorously separated:

- **World space** — the canonical coordinate system in which every item's position, size, crop, and annotation geometry is stored. World coordinates are device- and zoom-independent. All persisted geometry is in world units (1 world unit = 1 logical pixel at zoom 1.0). Item-anchored annotations are stored in the item's **local space** (origin at the item's top-left, before crop), which is itself nested under world space.
- **Screen space** — pixels on the rendering surface, after applying the current viewport transform and the device pixel ratio (DPR).

The viewport is a single affine transform `T = translate(panX, panY) · scale(zoom)`. Conversion is:

```
screen = T · world          world = T⁻¹ · screen
```

| Concept | Space | Stored? | Notes |
|---|---|---|---|
| Item position/size | World | Yes | Top-left origin + width/height in world units |
| Crop rectangle | Item-local | Yes | Relative to uncropped asset; see 12.5 |
| Shape geometry (ellipse/rect) | Item-local (anchored) or world (free) | Yes | Anchoring rules in 12.7 |
| Pan offset, zoom factor | Viewport | Per-board (persisted) | Restored on board open |
| Selection handles, marquee | Screen | No | Derived each frame; never persisted |

**Zoom** ranges from `0.05` (5%) to `32.0` (3200%), clamped. Zoom is performed about the cursor (the world point under the cursor stays fixed). **Pan** is free in all directions (infinite canvas) with no hard bounds; a "fit to content" command (`Shift+1`) and "100%" command (`Ctrl+0`) re-center the viewport. Pan and zoom changes are **view state**, not document edits, and therefore are NOT recorded on the undo stack.

### 12.2 Non-Destructive Editing Model

Every item carries an `edits` record separate from its `asset` (the immutable decoded/stored bytes owned by the Rust backend). The conceptual item shape:

```ts
interface BoardItem {
  id: string;                 // stable UUID
  kind: 'image' | 'gif' | 'text' | 'link';
  assetRef: string;           // content-addressed handle into the Rust asset store
  transform: { x: number; y: number; w: number; h: number; rotation: 0 }; // world space; rotation reserved, fixed at 0 in v1
  z: number;                  // z-order index
  crop?: CropRect;            // item-local, non-destructive (images/gifs only)
  annotations: Shape[];       // ordered back-to-front within the item
}
```

The original asset is referenced, never overwritten. Crop and annotations are pure data. Rendering is a deterministic function of `(asset, edits, viewport)` — the same inputs always produce the same frame, which is what makes undo/redo and export (P2) reliable.

### 12.3 Shape Primitives

Two annotation primitives ship in v1, both vector-defined (resolution-independent, crisp at any zoom):

| Primitive | Geometry (item-local or world) | Description |
|---|---|---|
| `ellipse` | `{cx, cy, rx, ry}` | General ellipse; a circle is the constrained case `rx === ry` (hold `Shift` while drawing/resizing to constrain) |
| `rect` | `{x, y, w, h, cornerRadius}` | Axis-aligned rectangle; `cornerRadius` defaults to 0, optional rounded corners |

Common shape fields:

```ts
interface Shape {
  id: string;
  type: 'ellipse' | 'rect';
  geom: EllipseGeom | RectGeom;   // item-local when anchored to an item, else world
  anchorItemId: string | null;    // see 12.7
  stroke: { color: string; width: number; style: 'solid' | 'dashed' };
  fill: { color: string; alpha: number } | null; // null = no fill (outline highlight)
  z: number;
}
```

Shapes are **highlight/outline-first**: default `fill = null` so content underneath remains visible, matching the notes' "highlighting with circles" and "squares in various colors" intent. A translucent fill (alpha-blended) is available for emphasis.

#### Shape operations

| Operation | Trigger | Effect |
|---|---|---|
| Create | Select tool (Ellipse `O` / Rect `R`), drag on canvas | New shape with current palette color & stroke; pushes `AddShape` command |
| Move | Drag shape body | Translates `geom`; `MoveShape` command on drop |
| Resize | Drag one of 8 handles | Updates `geom`; `Shift` constrains aspect / forces circle; `TransformShape` command on drop |
| Recolor | Color swatch / property bar while selected | Sets `stroke.color` (and `fill.color`); `RecolorShape` command |
| Restyle | Stroke width / dashed toggle | `RestyleShape` command |
| Delete | `Delete` / `Backspace` | `DeleteShape` command |
| Reorder | `[` / `]` (back/forward), `Ctrl+[` / `Ctrl+]` (to back/front) | Adjusts `z`; `ReorderShape` command |

### 12.4 Color Palette & Stroke Options

A fixed, accessible default palette ships in v1 (high-contrast hues chosen to read against arbitrary content). Custom colors are P1.

| Name | Hex | Default use |
|---|---|---|
| Red | `#E5484D` | Default highlight |
| Orange | `#F76B15` | |
| Yellow | `#F5D90A` | |
| Green | `#30A46C` | |
| Blue | `#0091FF` | |
| Purple | `#8E4EC6` | |
| Black | `#1A1A1A` | |
| White | `#FFFFFF` | For dark content |

**Stroke width:** discrete steps `1, 2, 4, 6, 10` world px (default `4`). Stroke is rendered in **world units** so it scales with zoom along with the content it marks (a 4px stroke at 100% becomes 8 screen px at 200%), keeping the annotation visually anchored to its target. **Stroke style:** `solid` (default) or `dashed`. **Fill alpha:** `0` (none, default) through `0.4` in fixed steps.

### 12.5 Image Crop (Non-Destructive)

Crop is a stored **crop rectangle** in the asset's local pixel space, never a pixel operation on the asset:

```ts
interface CropRect { x: number; y: number; w: number; h: number; } // in original asset pixels
```

- Entering **Crop mode** (`C` with an image/GIF selected) overlays a crop frame initialized to the current crop (or full asset bounds). The frame has 8 resize handles plus a draggable interior; the area outside the frame is dimmed.
- Confirming (`Enter`) stores/updates `item.crop`; canceling (`Esc`) discards. Confirm pushes a `SetCrop` command (previous crop captured for undo).
- The original asset bytes are untouched. The item's on-board bounds reflect the cropped region; **re-cropping is always reversible** by re-entering crop mode and enlarging the frame back to original bounds, because the full asset is always available.
- Annotations anchored to the item are stored in **uncropped item-local space**, so a later crop change does not move annotations relative to the asset content — they stay pinned to the pixels they mark (see 12.7).
- For GIFs, the crop applies uniformly to every frame; animation continues to play within the crop window.

### 12.6 Undo/Redo Model

Editing uses the **command pattern** with a linear history stack per board.

- Each mutating edit is encapsulated as a `Command` with `apply()` and `invert()` (or a captured before/after state). Commands are the *only* way document state changes.
- Two stacks: `undoStack` and `redoStack`. Executing a new command clears `redoStack`. `Ctrl+Z` pops `undoStack` → invert → push to `redoStack`; `Ctrl+Y` / `Ctrl+Shift+Z` does the reverse.
- **Tracked on the stack (document edits):** add/move/resize/recolor/restyle/delete/reorder shape; set/clear crop; item add (paste), move, resize, z-order, delete. Each carries the minimal before/after geometry/state to invert cleanly.
- **NOT tracked (view/ephemeral state):** zoom, pan, current selection, current tool, active palette color, hover, in-progress drag (only the committed result on pointer-up is pushed).
- **Coalescing:** a continuous gesture (e.g. one drag-resize, or rapid stroke-width nudges within ~500 ms) collapses into a single command so one `Ctrl+Z` reverts the whole gesture, not each intermediate frame.
- **History bounds:** default cap of 200 commands per board (configurable), oldest dropped past the cap.
- **Persistence:** the undo stack is session-scoped and not persisted across app restart; the *resulting document state* is what persists to the local DB (Section 3). A board write is debounced and triggered on command commit.

| Action | Shortcut |
|---|---|
| Undo | `Ctrl+Z` |
| Redo | `Ctrl+Y` or `Ctrl+Shift+Z` |
| Delete selection | `Delete` / `Backspace` |
| Duplicate selection | `Ctrl+D` |
| Constrain (circle / square / aspect) | hold `Shift` |
| Crop mode (image selected) | `C`, confirm `Enter`, cancel `Esc` |
| Ellipse / Rectangle tool | `O` / `R` |
| Select / move tool | `V` |
| Zoom in / out | `Ctrl+=` / `Ctrl+-`, or `Ctrl`+wheel |
| 100% / Fit to content | `Ctrl+0` / `Shift+1` |
| Send back / bring forward | `[` / `]` |

### 12.7 Rendering Layering & Anchoring

The board is drawn with a layered pipeline. With the HTML5 Canvas 2D rendering approach (justified in the architecture section), the scene is composited each frame in strict back-to-front order:

1. **Board background** — neutral surface (scratch boards visually distinct, e.g. tinted background / hatched border per Section 3).
2. **Items** (ascending `z`): for each item —
   1. **Asset** drawn into the item's transform; for cropped images, only the `crop` sub-rectangle of the asset is blitted into the item bounds (`drawImage(asset, crop.x, crop.y, crop.w, crop.h, dstX, dstY, dstW, dstH)`), so crop is applied at draw time, not baked.
   2. **Annotations** for that item (ascending shape `z`), transformed by item-local → world → screen.
3. **Selection UI** — selection outlines, the 8 transform handles, crop frame, marquee. Drawn last, **in screen space at constant pixel size** (handles do not scale with zoom; they remain a fixed grab size), on a separate overlay so it never gets exported and never participates in hit-testing of content.

**Single world transform per frame:** the canvas context applies `T` once (`ctx.setTransform(zoom·DPR, 0, 0, zoom·DPR, panX·DPR, panY·DPR)`) so item and annotation geometry are drawn directly in world coordinates; the overlay layer resets to identity for screen-space UI.

**Anchoring under zoom/pan/resize.** Because annotation geometry is stored in **item-local space** and rendered through the item transform:

- **Zoom/pan** change only the viewport transform `T`; item-local geometry is unchanged, so annotations track their target pixel-for-pixel automatically.
- **Item move** changes only `item.transform.x/y`; nested local geometry rides along.
- **Item resize** scales the item-local→world mapping; anchored shapes scale proportionally with the item by default (a circle around a face stays around that face). A modifier (`Alt` during item resize) keeps annotation stroke widths constant if the user wants marks not to thicken.
- **Crop change** is invisible to anchored annotations because they live in uncropped item-local space; the crop only changes which asset pixels are visible, not the local coordinate origin.

Free (unanchored) shapes store world geometry and behave like independent board objects.

### 12.8 Hit-Testing

Hit-testing runs in **world space** (convert the pointer to world via `T⁻¹`, then into item-local for anchored shapes) and proceeds **front-to-back** (descending `z`), returning the first hit:

1. **Selection handles** of the current selection (screen-space, fixed pixel radius ~8 px) — highest priority so handles remain grabbable even when small in world terms.
2. **Selected shape / crop-frame interactions.**
3. **Shapes**, front-to-back: stroke hit = point within `strokeWidth/2 + tolerance` of the outline; fill hit = point inside geometry only when the shape has a non-null fill (outline-only shapes are click-through in their interior, so users can select content beneath a highlight ring).
4. **Items**, front-to-back: point inside the item's (cropped) world bounds.
5. **Empty canvas** → begins a marquee selection / pan.

Hit tolerance is defined in **screen pixels** (≈4 px) and converted to world units (`tolerance / zoom`) so targets stay equally easy to click at every zoom level. Ellipse hit-testing uses the normalized implicit equation `((px-cx)/rx)² + ((py-cy)/ry)² ≈ 1` for stroke, `≤ 1` for fill.

### 12.9 Performance Considerations

The engine must stay responsive with large pasted images and many annotations on modest Windows 11 hardware.

- **Decode in Rust, cache on GPU:** images/GIFs are decoded by the Rust backend (Section 2) and handed to the frontend as ready-to-draw bitmaps (`ImageBitmap`), avoiding main-thread decode jank.
- **Mipmap/downscale cache:** for each image, cache a downscaled `ImageBitmap` matched to the current zoom bucket. At low zoom, draw the small cached copy (faster, avoids browser downscaling artifacts); at high zoom, draw from the full-resolution bitmap. Caches are keyed by `(assetRef, zoomBucket)` and evicted LRU under a memory budget.
- **Tiling for very large images:** images exceeding a max-texture threshold (e.g. > 4096 px on a side) are split into tiles; only tiles intersecting the current viewport (after crop) are uploaded/drawn, keeping memory and per-frame cost bounded by what is visible.
- **Off-screen canvas for static content:** the asset+crop layer of an item that is not actively being edited is rasterized once into an off-screen canvas / cached bitmap and blitted as a unit; only the annotation and selection layers redraw during interaction. The off-screen cache invalidates on crop change, item resize past a scale threshold, or zoom-bucket change.
- **Dirty-rect & rAF rendering:** redraws are scheduled on `requestAnimationFrame` and limited to dirty regions during drags; pan/zoom inertia is throttled to one composite per frame.
- **GIF playback:** animated GIFs advance on their own frame timer; only on-screen, visible GIFs are ticked, and off-viewport GIFs are paused to save CPU.
- **Worker offload:** heavy operations (tile generation, downscale-cache builds, export rasterization in P2) run in a Web Worker / `OffscreenCanvas` so the interaction thread stays at 60 fps.

These measures keep zoom, pan, drag, and annotation interactions at interactive frame rates regardless of source asset size, while the non-destructive model guarantees the original bytes remain pristine for re-edit and export.

## 13. Security & Privacy

AllBoard is a **local-first, offline-by-design** Windows desktop application. Its security posture follows from a single guiding principle: **no board content, clipboard data, or telemetry ever leaves the user's device.** There are no accounts, no sync servers, and no network calls in the P0/P1 product. This section defines the concrete controls that enforce that principle and the threats they mitigate.

### 13.1 Local-First / Offline Posture

| Property | Control |
| --- | --- |
| No outbound network | The Tauri Rust backend makes **zero network requests**. The HTTP client capability is not enabled. The only "network-shaped" feature in the roadmap (Everything/voidtools, P2) is purely a local IPC/named-pipe query to a process on the same machine. |
| No telemetry / analytics | No analytics SDK, crash reporter, or phone-home is bundled. Any future opt-in diagnostics MUST be off by default and explicitly consented to. |
| Data residency | All persistent data (the embedded DB, decoded media blobs, exported files) lives under the user's local profile (`%APPDATA%\AllBoard\` for the DB/config and the OS user-chosen path for explicit exports). Nothing is written outside the user profile or a user-selected directory. |
| Works air-gapped | The full P0 feature set (paste, annotate, persist, scratch board) MUST function with networking fully disabled. This is an acceptance criterion, not an aspiration. |

> **NFR-SEC-001 | The application MUST make no outbound network connections in P0/P1. | P0 | Verified by a network-isolation E2E run (firewall-blocked / offline VM) with full feature exercise and a packet capture showing zero egress.**

### 13.2 Tauri v2 Security Model

AllBoard relies on Tauri v2's explicit-by-default security architecture. Unlike permissive desktop frameworks, **nothing in the Rust core is reachable from the WebView unless explicitly granted.**

- **Capabilities & permissions (least privilege).** Tauri v2 exposes core functionality to the frontend only through *permissions* mapped to *capabilities* scoped to specific windows. AllBoard enables the **minimum** set: clipboard read/write, scoped filesystem access (DB directory + user-chosen export targets only), the dialog plugin (open/save pickers), and global-shortcut registration. The broad `fs:default`/path-unrestricted permissions are **not** granted; filesystem permissions are constrained by explicit `scope` globs to the app data directory and to paths returned by the system file picker.
- **No unnecessary IPC.** Every exposed `#[tauri::command]` is justified against a P0/P1 requirement. The command surface is enumerated and reviewed (see §13.8 threat list). Commands validate every argument (path canonicalization, size limits, enum/type checks) and never `eval`/shell-out.
- **Content Security Policy (CSP).** A strict CSP is set in `tauri.conf.json`. Baseline: `default-src 'self'`; `script-src 'self'` (Tauri hashes local scripts and uses per-load nonces — **no `unsafe-inline`, no `unsafe-eval`**); `style-src 'self' 'nonce-…'`; `img-src 'self' asset: data: blob:` (to render pasted images/GIFs decoded by the backend); `connect-src 'self' ipc: asset:`; `object-src 'none'`; `frame-src 'none'`; `base-uri 'none'`; `form-action 'none'`. Remote origins are not permitted.
- **Isolation Pattern enabled.** AllBoard ships with Tauri's Isolation Pattern turned on, routing all IPC through a sandboxed isolation `<iframe>` that validates/encrypts messages (via `SubtleCrypto`) before they reach Tauri Core. This provides defense-in-depth: even if the main frontend is compromised by injected content (e.g., a malicious pasted SVG/HTML), forged IPC payloads can be inspected/rejected at the isolation boundary.
- **WebView hardening.** Devtools are disabled in release builds. The frontend never navigates to remote URLs; pasted *links* are stored/rendered as inert text/cards and are **never auto-loaded** into the WebView. Opening a link is an explicit user action that hands the URL to the OS default browser via the shell `open` permission (scoped to `http`/`https` schemes), never opened in-app.

> **NFR-SEC-002 | The Tauri capability set MUST be least-privilege with no path-unrestricted filesystem permission and a strict CSP (no `unsafe-inline`/`unsafe-eval`). | P0 | Config review + automated check of `tauri.conf.json` and capability files in CI.**

### 13.3 Clipboard Data Handling

The clipboard is the app's primary input and its most sensitive data path — clipboards frequently contain passwords, tokens, and PII.

- **Read only on explicit user intent.** AllBoard reads the clipboard **only** when the user actively pastes (in-app paste hotkey / paste button / focused-window paste). It does **not** poll or monitor the clipboard in the background, and it does not read the clipboard on launch.
- **Owned by the backend.** Clipboard access is performed in Rust, not via the WebView's `navigator.clipboard`, so the decoded payload and any sniffing surface stay in the trusted process.
- **No silent persistence of secrets.** Pasted content is persisted to disk **only** as part of a board the user is working in (which is the explicit purpose). Scratch boards (see §3/persistence decisions) are the recommended home for transient/sensitive pastes and offer one-action clearing.
- **Format selection.** When the clipboard offers multiple representations, AllBoard prefers the richest *safe* form: images/GIFs as decoded raster/animation, links/text as sanitized plain text. Rich HTML is sanitized before use (see §13.4) rather than rendered raw.

> **FR-SEC-003 | Clipboard MUST be read only on explicit paste, never polled or read in the background. | P0 | Code audit confirms no background clipboard timer/watch; runtime trace shows reads correlate 1:1 with paste actions.**

### 13.4 Sanitization of Pasted HTML & Links

Pasted content is **untrusted input** and is the most realistic injection vector in an offline app.

- **HTML clipboard payloads are never rendered as live markup.** AllBoard does not inject clipboard HTML into the DOM. Rich text is reduced to plain text (or a constrained, allowlist-sanitized subset if rich formatting is later supported), stripping `<script>`, event handlers (`on*`), `javascript:`/`data:` script URLs, `<iframe>`/`<object>`/`<embed>`, and external resource references.
- **SVG is treated as hostile.** Pasted SVG is either rasterized in the backend before display or sanitized to remove scripts/foreign objects; it is never embedded as inline live SVG in the trusted frontend.
- **Links are inert by default.** A pasted URL becomes a passive card/text item. It is not fetched, not previewed via network, and not auto-opened. Activation opens it in the external browser only after scheme validation (`http`/`https` allowed; `file:`, `javascript:`, `vbscript:`, UNC, and others rejected) and (SHOULD) a confirmation affordance for non-obvious or overlong URLs.
- **Images/GIFs are decoded in a hardened path.** Decoding happens in Rust using a memory-safe, actively maintained image/GIF library with strict bounds checking; decode is wrapped with size/dimension/frame-count limits to prevent decompression-bomb and OOM conditions. Decoded output is handed to the WebView as a sanitized blob/`asset:` reference, not as raw clipboard bytes.

> **FR-SEC-004 | Pasted HTML/SVG MUST be sanitized and never executed; pasted links MUST be inert until explicitly opened with scheme validation. | P0 | Test corpus of malicious clipboard payloads (XSS HTML, scripted SVG, `javascript:` links) yields no script execution and no navigation.**

### 13.5 Safe File Writes

- **Atomic, scoped writes.** DB and export writes use write-to-temp-then-rename within the same volume to avoid partial/corrupt files on crash. Writes are confined to the app data directory or a user-picked destination via the system dialog; arbitrary frontend-supplied paths are rejected (no path traversal — paths are canonicalized and verified to be inside an allowed root).
- **No path injection.** Export filenames derived from board names are sanitized (strip `..`, path separators, reserved Windows device names like `CON`/`PRN`, trailing dots/spaces) before being used.
- **No executable output.** Exports (P2: PDF/PNG/`.allboard`) are inert data formats. The `.allboard` container is a documented, versioned, non-executable archive (e.g., zip-of-assets + JSON manifest) — it MUST NOT support embedded macros, scripts, or auto-run payloads, and importing one MUST re-run the same sanitization as a fresh paste.
- **Permissions.** Files are created with the user's default profile ACLs; no world-readable temp files are used for sensitive content.

### 13.6 Where Data Lives

| Data | Location | Notes |
| --- | --- | --- |
| Boards, items, metadata | Embedded local DB under `%APPDATA%\AllBoard\` | Survives close/restart; never synced. |
| Decoded media blobs | App data directory (DB-managed or content-addressed blob store) | Tied to board lifecycle; deleted with the board/item. |
| Config / preferences | App config dir | No secrets stored. |
| User exports (P2) | User-chosen path via OS dialog | Only location data is ever written outside the app dir. |
| Scratch board content | Same DB, flagged `temporary`, visually distinct | One-action clear/discard; recommended for sensitive pastes. |

At-rest encryption is **not** in P0 (the app relies on the OS user account boundary and, optionally, BitLocker). An **optional** encrypted DB / app-lock is recorded as a P2 candidate (see §16 open questions).

### 13.7 Dependency & Supply-Chain Hygiene

- **Rust:** `cargo-audit` (RUSTSEC advisories) and `cargo-deny` (licenses, banned/duplicate crates, advisory gate) run in CI on every PR. Dependencies are pinned via `Cargo.lock`, which is committed.
- **Frontend:** lockfile committed; `npm audit`/equivalent and a vulnerability scanner run in CI. Minimize transitive dependencies; prefer well-maintained, audited libraries (especially for any HTML sanitizer).
- **Tauri/WebView2:** track Tauri security advisories; the app depends on the OS-updated Microsoft Edge WebView2 runtime, so it inherits browser-engine security patches without a manual update cycle.
- **Build integrity:** reproducible/locked builds; release artifacts are code-signed (Authenticode) so users can verify provenance. Third-party additions require review and an advisory check before merge.

> **NFR-SEC-005 | CI MUST fail on known-vulnerable dependencies (Rust + frontend) and on license/advisory violations. | P0 | `cargo-audit`, `cargo-deny`, and frontend audit gates are required checks.**

### 13.8 Threat List & Mitigations

| # | Threat | Vector | Impact | Mitigation |
| --- | --- | --- | --- | --- |
| T1 | XSS / script injection via pasted HTML or SVG | Clipboard rich content rendered in WebView | Code execution in frontend, IPC abuse, data exfiltration attempt | Strict CSP (no inline/eval); never render clipboard HTML live; sanitize/rasterize SVG; Isolation Pattern validates IPC (§13.2, §13.4) |
| T2 | Malicious link auto-activation | `javascript:`/`file:`/UNC URL pasted and opened | Local code/file access, navigation hijack | Links inert by default; scheme allowlist (`http`/`https`); open externally only on explicit user action (§13.4) |
| T3 | Path traversal / arbitrary file write | Frontend-supplied or board-name-derived paths | Overwrite/exfiltrate files outside app scope | Scoped FS capability; path canonicalization + allowed-root check; filename sanitization; atomic temp-then-rename (§13.5) |
| T4 | Decompression bomb / malformed media | Crafted GIF/PNG/SVG pasted | DoS (OOM/CPU), decoder memory corruption | Decode in Rust with size/dimension/frame limits; memory-safe maintained codecs; reject oversized inputs (§13.4) |
| T5 | Sensitive clipboard data leakage | Passwords/tokens pasted and silently persisted | PII/secret disclosure on disk | Read only on explicit paste; no background polling; scratch board for transients with one-action clear; no telemetry (§13.1, §13.3) |
| T6 | Over-broad IPC / capability surface | Unneeded commands or permissions exposed | Expanded attack surface | Least-privilege capabilities; enumerated, argument-validating commands; CI config check (§13.2) |
| T7 | Data exfiltration via network | Unexpected egress from app or a dependency | Privacy breach | No HTTP client capability; CSP `connect-src 'self' ipc:`; offline E2E + packet-capture verification (§13.1) |
| T8 | Supply-chain compromise | Malicious/vulnerable dependency or build | Backdoor, vuln in shipped binary | `cargo-audit`/`cargo-deny`, committed lockfiles, code-signed reproducible builds, WebView2 auto-patching (§13.7) |
| T9 | Malicious `.allboard` import (P2) | Crafted shared board file | Injection on import | Versioned inert container; no embedded scripts/macros; re-sanitize all imported content as untrusted (§13.5) |
| T10 | Local DB tampering / corruption | Direct file edits, crash mid-write | Data loss/integrity violation | Atomic writes, schema versioning + integrity checks on load; optional encrypted DB (P2) (§13.5, §13.6) |

---

## 14. Accessibility

AllBoard's core surface is a freeform canvas, which is historically hostile to assistive technology. The design treats accessibility as a first-class requirement: **every action achievable with the pointer MUST also be achievable by keyboard, and every item on the canvas MUST be perceivable by a screen reader.** Targets follow WCAG 2.1 AA where applicable to a native desktop app.

### 14.1 Keyboard-Only Operation

The entire P0 workflow — paste, place, select, move, resize, annotate, switch to/clear the scratch board — MUST be operable without a mouse.

| Action | Shortcut (default) | Notes |
| --- | --- | --- |
| Paste from clipboard onto board | `Ctrl+V` | Places item at a deterministic location (viewport center or last cursor); then keyboard-movable |
| Cycle item focus (next / previous) | `Tab` / `Shift+Tab` | Traverses items in a stable, documented order (e.g., z-order or creation order) |
| Move focused item | Arrow keys (`Shift+Arrow` = larger step) | Discrete, predictable nudge increments |
| Resize focused item | `Ctrl+Arrow` (`Ctrl+Shift+Arrow` = larger step) | Maintains handle semantics; aspect-lock modifier available |
| Z-order: bring forward / send back | `Ctrl+]` / `Ctrl+[` | |
| Zoom in / out / reset | `Ctrl++` / `Ctrl+-` / `Ctrl+0` | |
| Pan canvas | `Space`+Arrow or arrow when no item focused | |
| Add rectangle / ellipse highlight | `R` / `E` | Created focused and keyboard-editable |
| Cycle annotation color | `C` | Steps through the color-blind-safe palette (§14.4) |
| Crop focused image | `Ctrl+Shift+X` (enter crop mode) | Crop bounds adjustable by arrows; `Enter` confirms, `Esc` cancels |
| Delete focused item | `Delete` | |
| Switch board / open board list (P1) | `Ctrl+Tab` / `Ctrl+P` | |
| Toggle accessible **list view** (§14.2) | `Ctrl+Shift+L` | Linear, fully keyboard/SR-navigable item list |
| Open keyboard-shortcut help | `F1` / `?` | Discoverability requirement |

All shortcuts MUST be discoverable (help overlay) and SHOULD be remappable (P1). No action may be mouse-only.

> **NFR-A11Y-001 | The complete P0 workflow MUST be operable keyboard-only. | P0 | A scripted keyboard-only walkthrough completes paste→place→resize→annotate→crop→scratch-clear with no pointer events.**

### 14.2 Screen Reader Support in a Canvas App

A `<canvas>` is opaque to screen readers. AllBoard solves this with a **dual representation**: the visual canvas plus a synchronized, semantic accessibility layer.

- **Accessible names for every item.** Each board item carries an accessible name/description (e.g., "Image, 'screenshot', 640×480, top-left region"; "Text item: <first ~40 chars>"; "Link: example.com"; "Red rectangle highlight"). Names are derived automatically and (SHOULD, P1) be user-editable.
- **An a11y tree mirrors the canvas.** Items are exposed as focusable elements with appropriate ARIA roles/state (selected, position, size) kept in sync with the canvas model, so AT can enumerate and target each item. This is the canonical "alternative to pixels" mandated by accessible-canvas guidance.
- **Alternative list view.** A first-class **list view** (`Ctrl+Shift+L`) presents all items on the current board as a linear, screen-reader-friendly list with name, type, position, and per-item actions (move, resize, delete, open). This guarantees full functionality even when spatial canvas interaction is impractical for an AT user.
- **Live region announcements.** Paste success, selection changes, mode entry/exit (crop on/off), zoom level, and board switches are announced via an ARIA live region so non-visual users get state feedback.
- **Platform mapping.** Through WebView2, the ARIA semantics surface to Windows UI Automation / Narrator. Standard controls (toolbars, dialogs, board list) are built from semantic, labeled elements, not unlabeled canvas hit-targets.

> **NFR-A11Y-002 | Every board item MUST be reachable and identifiable by a screen reader via the a11y tree and the list view. | P0 | Narrator/NVDA can enumerate all items with meaningful names and invoke move/delete on each.**

### 14.3 Focus Management

- **Visible focus indicator.** The focused item and focused control MUST show a high-contrast focus ring meeting non-text contrast (≥ 3:1), distinct from the selection highlight.
- **Logical order & trapping.** Tab order is deterministic and documented. Modal surfaces (crop mode, dialogs, board list) trap focus and restore it to the triggering element on close. `Esc` consistently cancels/closes.
- **Focus follows action.** Newly pasted/created items receive focus immediately so they're keyboard-actionable without a hunt. Deleting an item moves focus to a sensible neighbor.
- **No focus loss.** Switching boards or toggling list/canvas views never strands focus on a detached element.

### 14.4 Color, Contrast & Color-Blind-Safe Annotation Palette

- **Palette design.** The annotation color set (for rectangles/ellipses) MUST be chosen for distinguishability across the common color-vision deficiencies (protan/deutan/tritan) — e.g., a curated qualitative palette with sufficient luminance separation — rather than relying on hue alone. Colors are never the *only* signal: shapes also differ by stroke style/label where meaning matters.
- **Contrast.** UI text and essential icons meet WCAG AA (4.5:1 normal text, 3:1 large text/UI components). Annotation strokes default to weights/contrast visible over arbitrary pasted backgrounds; a contrasting outline/halo (SHOULD) keeps shapes visible over busy or same-hued content.
- **Identifiable by name.** Each palette color exposes an accessible name ("Vermilion", "Blue") so the cycle-color action and list view are usable without seeing the swatch.
- **High-contrast / theme respect.** The UI SHOULD respect the OS high-contrast and light/dark settings.

### 14.5 Reduced Motion (Animated GIFs & UI)

- **Respect `prefers-reduced-motion`.** When the OS/WebView signals reduced motion, animated GIFs default to a **static first frame (paused)**, and UI transitions are minimized/disabled.
- **Per-item motion control.** Regardless of OS setting, each animated GIF item MUST offer a **play/pause** affordance (keyboard-accessible) and (SHOULD) honor a global "pause all animations" toggle. This is both an accessibility (vestibular/seizure safety) and a performance control.

> **NFR-A11Y-003 | When reduced-motion is requested, GIFs MUST default to paused and non-essential UI animation MUST be suppressed; per-GIF pause MUST always be available. | P0 | With reduced-motion on, pasted GIFs render static; play/pause toggles via keyboard.**

### 14.6 Scalable UI

- **Honor OS DPI/scaling.** The UI MUST render correctly at Windows display-scaling settings (100%–250%+) without clipping or overlap.
- **Independent zoom.** Canvas zoom (content) is separate from UI text scaling (chrome); both MUST remain usable. UI text SHOULD support enlargement (≥ 200%) without loss of function.
- **No fixed-pixel traps.** Layouts use relative sizing so controls and hit-targets (≥ 24×24 px effective) stay reachable when scaled.

---

## 15. Testing & QA Strategy

Testing spans the Rust core, the web frontend, the IPC boundary between them, and the real Windows clipboard — the highest-risk, hardest-to-mock surface. The strategy is layered so that fast unit tests catch logic regressions and slower E2E/manual tiers catch integration and platform issues.

### 15.1 Unit Testing

**Rust backend (`cargo test`):**
- Persistence/data-model logic: board & item CRUD, scratch-vs-persistent flag handling, schema migrations, serialization round-trips.
- Image/GIF decoding & processing: crop math, frame extraction, dimension/size/frame-limit enforcement, malformed-input rejection (§13.4 corpus reused as fixtures).
- Sanitization: HTML/SVG sanitizer and URL scheme validation against a malicious-payload corpus (positive + negative cases).
- Filesystem safety: path canonicalization/traversal rejection, filename sanitization, atomic write helper.
- Geometry: hit-testing, z-order, resize/zoom transforms.

**Frontend (component/unit, e.g., Vitest/Jest):**
- Canvas model state (item placement, selection, z-order, zoom/pan math) tested independently of pixels.
- A11y tree synchronization and list-view rendering from the model.
- Keyboard-shortcut dispatch and focus-management reducers.
- Annotation palette logic (color cycling, accessible names).

> **NFR-QA-001 | Core logic (persistence, decoding, sanitization, geometry) MUST have unit coverage with a defined minimum threshold (≥ 80% of those modules). | P0 | Coverage report in CI meets threshold; build fails below it.**

### 15.2 Integration Testing (IPC)

The Tauri command boundary is contract-tested:
- Each `#[tauri::command]` invoked with valid and **invalid/hostile** arguments to confirm validation, scoping, and error shapes.
- Round-trip flows through the real DB and blob store (paste → persist → reload → render model).
- Capability/permission enforcement: confirm denied operations (e.g., out-of-scope file path) actually fail at the boundary.
- Isolation Pattern path exercised so IPC still functions with isolation enabled.

### 15.3 End-to-End Testing

Driven via Tauri's WebDriver-based harness (`tauri-driver` + WebDriver) on Windows:
- Golden-path scenarios: launch → paste image → move/resize → add highlight → crop → close → reopen and verify persistence; create scratch board → paste → clear.
- Keyboard-only walkthrough (drives §14.1 acceptance).
- **Offline/network-isolation run** with egress blocked + packet capture (drives NFR-SEC-001).
- Reduced-motion run verifying paused GIFs (NFR-A11Y-003).
- Accessibility automation: axe-style checks on UI surfaces + an AT smoke test enumerating canvas items via the a11y tree.

### 15.4 Manual Test Matrix — Clipboard / Paste

Clipboard behavior is OS- and source-app-dependent and cannot be fully automated; a structured manual matrix is mandatory each release.

| Content type | Source applications (examples) | Expected result |
| --- | --- | --- |
| Static image (PNG/JPG/BMP) | Snipping Tool, browser "copy image", Paint, Photoshop | Renders correctly; movable/resizable/croppable |
| Animated GIF | Browser, GIF apps, file copy | Animates (or paused under reduced-motion); play/pause works |
| Plain text | Notepad, terminal, code editor | Inert text item; correct encoding/Unicode |
| Rich text / HTML | Word, browser selection, email | Sanitized to safe text; no script/markup execution (§13.4) |
| Link / URL | Browser address bar, chat apps | Inert card; opens externally only on explicit action; bad schemes rejected |
| SVG | Vector tools, browser | Rasterized/sanitized; no script execution |
| Large / high-res image | 4K screenshot, large export | Honors size limits; no OOM; acceptable performance |
| Empty / unsupported clipboard | — | Graceful no-op with user feedback, no crash |
| Multiple formats present | Office paste (text+image+HTML) | Richest safe representation chosen deterministically |

Matrix is run across Windows 11 light/dark, multiple DPI scales, and with a screen reader active for spot checks.

### 15.5 Performance Testing

Validates the "highly optimized" non-functional goal on the canvas hot path.

- **Rendering:** maintain a smooth frame rate (target ≥ 60 fps; degrade gracefully) while panning/zooming a board with many items and several concurrent animated GIFs.
- **Paste latency:** time from paste action to item visible for typical and large images (target: typical < 200 ms; large within a defined budget).
- **Memory:** bounded growth with many/large items and long-running GIF animation; verify decode limits prevent runaway usage.
- **Persistence throughput:** save/load time scales acceptably as boards/items grow (forward-looking to P1 multi-board).
- **Startup:** cold-start time budget on representative hardware.

Performance budgets are tracked in CI (benchmark harness / `criterion` for Rust hot paths) with regression alerts.

> **NFR-QA-002 | Canvas interaction MUST sustain the target frame rate with a defined item/GIF load, and regressions beyond budget MUST fail CI. | P0 | Benchmark suite reports within budget; regression gate enforced.**

### 15.6 Data-Integrity & Persistence Testing

Because boards are persistent by default, data loss is a top-severity defect.

- **Round-trip fidelity:** every item type and all geometry/z-order/annotation state survives save→close→reopen byte-for-byte (semantically).
- **Crash/atomicity:** simulate process kill mid-write; verify temp-then-rename leaves the DB consistent and recoverable (no partial/corrupt state).
- **Migration:** schema upgrade tests load prior-version DBs and migrate without data loss; downgrade/unknown-version handled safely.
- **Scratch semantics:** scratch boards persist within a session as designed, clear fully on the clear action, and are visually/structurally distinct from persistent boards.
- **Corruption resilience:** integrity check on load detects tampered/corrupt DB and fails safe (clear error, no silent data loss).
- **Multi-board scale (P1, design-validated now):** data model handles many boards/items without integrity loss even before the management UI ships.

> **NFR-QA-003 | No supported operation, crash, or upgrade may cause silent loss or corruption of persistent board data. | P0 | Kill-during-write and migration test suites pass with verified recovery.**

---

## 16. Risks, Open Questions & Roadmap

### 16.1 Risk Register

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Screen-reader accessibility on a canvas surface is hard and easy to under-deliver | A11Y goals (§14) missed; excludes AT users | Build the a11y tree + list view as P0 architecture, not a retrofit; AT smoke tests in CI; accessibility acceptance criteria gate v1 |
| Clipboard behavior varies wildly across source apps and formats | Paste bugs, security gaps, user frustration | Backend-owned clipboard reads; richest-safe-format policy; mandatory manual paste matrix (§15.4); robust sanitization (§13.4) |
| Performance with many items + multiple animated GIFs | Janky canvas, high memory, fails "highly optimized" goal | Choose GPU-capable 2D canvas/WebGL renderer (per architecture decision); decode limits + per-GIF pause; performance budgets in CI (§15.5) |
| Untrusted pasted content (HTML/SVG/links) as injection vector | XSS / local file access / code exec | Strict CSP, Isolation Pattern, never render clipboard HTML live, scheme allowlist, sanitize/rasterize SVG (§13) |
| Data loss / DB corruption (boards persistent by default) | Top-severity user harm, loss of trust | Atomic writes, integrity checks, migration tests, crash-during-write suite (§15.6) |
| Tauri v2 / WebView2 platform churn or advisories | Breakage or security exposure | Track Tauri advisories; rely on OS-patched WebView2; pinned deps + CI audit (§13.7) |
| Scope creep from rich notes into v1 | Slips MVP, dilutes focus | Authoritative P0/P1/P2 split; roadmap below delimits v1 strictly |
| Crop/zoom/annotation UX on freeform canvas is fiddly | Poor core experience | Prototype interactions early; keyboard + pointer parity; usability spot-checks |
| `.allboard` shared-file format becomes an attack/compat surface (P2) | Injection on import, version lock-in | Versioned inert container, re-sanitize on import, documented schema (§13.5) |

### 16.2 Open Questions (for the user)

1. **Embedded DB choice.** Preference between SQLite (relational, mature, easy queries — good for P2 search) vs. an embedded KV store (e.g., redb/sled) for board/item/blob persistence? This affects migration and the P2 search design.
2. **Blob storage.** Should decoded media be stored **inside** the DB (BLOBs) or as **content-addressed files** alongside a DB index? Trade-offs in size, backup, and export.
3. **Scratch board lifetime.** Does a scratch board persist across **app restarts** (until explicitly cleared) or auto-clear on app close? The notes' "temporary" framing allows either; please confirm the exact lifecycle.
4. **At-rest encryption / app-lock.** Is an optional encrypted DB / passcode lock desired (P2), or is the OS user boundary sufficient for v1's threat model?
5. **Link previews.** Should pasted links **ever** fetch a title/thumbnail (which requires network and breaks strict offline), or remain fully inert? Default assumption: fully inert, no network.
6. **Annotation palette.** Confirm the exact color-blind-safe palette and default colors/stroke weights, and whether free color picking is needed beyond the curated set.
7. **Keyboard shortcuts.** Are the defaults in §14.1 acceptable, and is user remapping required in P1?
8. **GIF resource ceiling.** Define concrete limits (max dimensions, frames, file size, simultaneous animating GIFs) for the performance/decode budgets.
9. **Multi-monitor / global hotkey.** Should a global (system-wide) hotkey trigger "paste into AllBoard" even when unfocused, and how should that interact with the focused board?

### 16.3 Roadmap & Milestones

Priorities use **P0 = v1 MVP**, **P1 = next**, **P2 = later**. The data model is designed for many boards from day one even though the management UI ships in P1.

| Milestone | Phase | Scope | Exit criteria |
| --- | --- | --- | --- |
| **M0 — Foundation** | P0 | Tauri v2 scaffold; least-privilege capabilities; strict CSP + Isolation Pattern; embedded DB + schema; canvas renderer chosen and spiked | App launches offline; one persistent board persists across restart; security config review passes |
| **M1 — Paste & Place** | P0 | Backend clipboard read on explicit paste; render images, GIFs (animated), text, links; freeform placement, drag-move, handle-resize, basic z-order; sanitization pipeline | Paste matrix (§15.4) passes; persisted items reload correctly; no script execution from hostile payloads |
| **M2 — Annotate & Edit** | P0 | Zoom & pan; image crop; resizable rectangle & ellipse highlights in color-blind-safe palette | Crop/zoom/annotate work via pointer **and** keyboard; annotations persist |
| **M3 — Persistence + Scratch** | P0 | Persistent-by-default boards + a visually distinct scratch board with one-action clear; atomic writes + integrity checks | Data-integrity suite (§15.6) passes incl. crash-during-write recovery |
| **M4 — Accessibility hardening** | P0 | A11y tree, list view, full keyboard ops, focus mgmt, reduced-motion GIF default, scalable UI | A11Y acceptance criteria (§14) pass with Narrator/NVDA |
| **◆ v1 MVP RELEASE** | **end of P0** | **M0–M4 combined** | **All P0 NFR/FR acceptance criteria met; offline E2E + packet-capture green; signed build** |
| **M5 — Multiple-board management UI** | P1 | Create / name-label / switch / list / delete many boards (data model already supports it) | Users manage many boards; switching/list performant at scale |
| **M6 — Save item to file** | P1 | Export a selected text/image item to a standalone file via OS dialog | Saved files open correctly in standard apps; path/filename sanitized |
| **M7 — Export & Share** | P2 | Board export to PDF / image / unified inert `.allboard` file; safe import with re-sanitization | Round-trip export/import preserves boards; import re-sanitizes content |
| **M8 — Search** | P2 | Built-in search across boards/content; **Everything (voidtools)** integration when detected (Windows-only enhancement) | Search returns correct results; gracefully degrades when Everything absent |
| **M9 — Cross-platform** | P2 | macOS / Linux targets | Core P0 feature parity on additional platforms |

**Sources:** [Tauri — Security](https://v2.tauri.app/security/), [Tauri — Capabilities](https://v2.tauri.app/security/capabilities/), [Tauri — Permissions](https://v2.tauri.app/security/permissions/), [Tauri — Content Security Policy](https://v2.tauri.app/security/csp/), [Tauri — Isolation Pattern](https://v2.tauri.app/concept/inter-process-communication/isolation/)


---

## 17. Decision Log & Canonical Values

This section is **authoritative** and supersedes any conflicting statement in the body above. It exists because sections 1–16 were drafted in parallel; where two sections specified the same thing differently, the canonical value is fixed here. Each entry is either **RESOLVED** (an engineering pick made for internal consistency) or **PENDING** (a genuine product decision awaiting the owner's sign-off — see the questions accompanying this document).

### 17.1 Resolved — canonical engineering choices

| ID | Topic | Canonical decision | Supersedes |
|----|-------|--------------------|------------|
| DEC-001 | SQLite Rust crate | **`rusqlite`** (synchronous, embedded, no async runtime required for a single-user local desktop app). | §8.2's mention of `sqlx` — treat as `rusqlite`. |
| DEC-002 | Content-hash algorithm (asset addressing & dedup) | **BLAKE3** everywhere. | §9's SHA-256 references — asset CAS sharding uses the first 2 hex of the **BLAKE3** digest. |
| DEC-003 | Canonical zoom range | **10% – 800%** (0.10×–8.0×). | §12.1's 5%–3200% outlier. |
| DEC-004 | Image size handling (single policy) | **Hard reject** paste if source > **40 MP** or > **128 MB**. Generate a downscaled **display proxy** when source > **24 MP**. **Tile/virtualize** rendering when either dimension > **8,192 px**, using **1,024 px tiles**. (The earlier "4096" referred to tile size and is replaced by this tile granularity.) | The mixed 24 MP / 40 MP / 8192 / 4096 figures in §7.1, §11.3, §12.9. |
| DEC-005 | Authoritative security requirements | **§13 (Security & Privacy) is the single source of truth.** The NFR-SEC items in §7.4 and the NFR-CLIP security items in §11.5 are non-normative summaries that defer to §13. | Duplicate/diverging security req sets in §7.4 and §11.5. |
| DEC-006 | Link enrichment vs offline mandate | **No network access in v1.** Pasted links are stored and displayed as plain URLs (with user-supplied label optional). Automatic title/favicon/preview enrichment is **P2** and gated behind an explicit, opt-in "allow network" setting. | FR-PASTE-005's "enrich when online (P0)" — downgraded to **P2, opt-in**. |
| DEC-007 | Copy/paste items between boards + Duplicate (Ctrl+D) | **Sanctioned as P1.** Added as a functional requirement in the P1 phase; the shortcut-table entries are valid but their FRs are P1, not P0. | Orphaned shortcut-table rows with no backing FR. |

### 17.2 Resolved — product decisions (confirmed by owner)

These were real scope decisions, now signed off. They are **authoritative** and override any conflicting body text.

| ID | Decision | Confirmed outcome | Affects |
|----|----------|-------------------|---------|
| DEC-101 | Arbitrary file paste → scratch storage. | **P1.** v1 stays focused on rendered content (image/GIF/text/link). A first-class *File* item (saved to scratch, not rendered) is added in **P1**; v1 does **not** include it. The §9 `item.type` enum reserves `file` for P1. | §2 scope, §6 FR-PASTE, §9 schema, §11 |
| DEC-102 | Rich text / HTML rendering. | **Plain text only in v1.** Pasted rich/HTML content is reduced to plain text on ingest (consistent with §13.4). A sanitized rich-text subset is **P2**. | §6, §11.1/§11.4, §13.4 |
| DEC-103 | Global system-wide hotkey (paste while AllBoard is unfocused). | **P1**, default binding **`Ctrl+Shift+V`**, user-rebindable. v1 capture works only when AllBoard is focused; the global hotkey arrives in P1. FR-SHORTCUT-003 is therefore **P1**. | §6 FR-SHORTCUT, §7.5, §14.1 |
| DEC-104 | At-rest encryption / app-lock. | **OS user-account boundary only for v1.** No DB/asset encryption or app lock in v1. Optional at-rest encryption remains a **P2 candidate** (not a commitment). | §13.6, §16.2 |

### 17.3 Closed questions

- **Scratch-board lifetime** (raised as an open question in §16.2): **CLOSED.** Per the confirmed persistence decision and §9.7/§13.6, a scratch board persists across restarts until the user explicitly clears/discards it; it is never auto-deleted. It differs from a persistent board only in its visual treatment and its one-action "clear" affordance.
