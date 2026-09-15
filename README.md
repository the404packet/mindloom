<div align="center">

<img src="banner.png" alt="mindloom" width="420" />

### Think in trees. Ship in browser.

A mind-mapping app that runs entirely in your browser — no backend, no
account, no build step. Just ideas, connected.

[**Live demo**](https://your-demo-url) · [**Docs**](./docs) · [**Roadmap**](./docs/ROADMAP.md)

</div>

---

## What it is

**mindloom** is a lightweight, dark-mode-first mind-mapping tool built for
people who think in branches. It sits somewhere between the loose,
pen-and-paper feel of Excalidraw and the structural rigor of XMind — but
without the signup wall or the cloud bill.

Everything happens on your machine. Your maps live in `localStorage`, not
on someone's server. You can close the tab, come back a month later, and
your work is exactly where you left it.

## Why it exists

Most mind-mapping apps make you choose:

- **Simple tools** (Excalidraw) — great for sketching, terrible for structure.
- **Structured tools** (XMind, MindMeister) — great for structure, but they own your data.

mindloom is the missing third option: structured enough to be serious,
lightweight enough to be fun, and honest enough to keep your data on your device.

## Features

**Canvas**

- Star, downward-tree, and right-facing-tree layouts — switch anytime without losing content
- Organically curved bezier connections
- Pan (drag), zoom (wheel, 0.15×–3.5×), recentre (double-click empty space)
- Marquee selection (`Shift` + drag) and multi-select (`Ctrl`/`Cmd` + click)
- Per-node manual offsets and resizing

**Nodes**

- Inline editing (double-click, `F2`, or `Space`)
- 18 colour presets + custom hex picker
- Collapsible subtrees with a per-node toggle
- Long-text clamping with "Show more"
- **Code nodes** — a full code editor with bracket auto-close, indent-aware Enter, and Tab handling
- **Notes drawer** — markdown notes per node, sanitised with DOMPurify, with a live preview tab
- **Cross-map linking** — link a node to another map; click to jump

**Organisation**

- Sidebar folders with drag-and-drop
- Nested folders to any depth
- Search across every node (`Ctrl+F`), with match cycling
- Full undo / redo (`Ctrl+Z` / `Ctrl+Y`), 30-step history

**Import / Export**

- **JSON** — single map, human-readable, re-importable
- **ZIP** — a whole folder, with a manifest and cross-linked maps included
- **PNG** — canvas-rendered image with a branded header

**Polish**

- Guided first-visit tour (via Driver.js) with skip / step-through
- Themed scrollbars, Lucide icons throughout
- XSS-safe markdown rendering
