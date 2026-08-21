![mindloom Banner](banner.png)

**mindloom** is a premium, lightweight, dark-mode-first mind mapping application built to match the simplicity and speed of Excalidraw, with the structural power of XMind.

---

## 🚀 Key Features

* **✨ Organically Curved Connections**: Connected nodes curve organically, flowing beautifully between parent and subtopics.
* **🖱️ Shift + Drag Select**: Hold `Shift` and drag the mouse on the canvas to draw a box select marquee to select multiple nodes instantly.
* **📁 Sidebar Folders & Drag-and-Drop**: Easily create folder groups in the sidebar and categorize your mindmaps by dragging and dropping them into folders.
* **🎨 Custom Node Highlighting**: Color-code individual nodes (Red, Orange, Green, Slate) to track item priorities or state.
* **🏷️ Tags**: Add tag labels to nodes (e.g. `TODO`, `IDEA`) for quick referencing.
* **🔍 Search & Navigate (Ctrl + F)**: Quickly search nodes; press Enter to auto-pan and cycle focus directly onto matching nodes.
* **📝 Notes Drawer**: Write detailed notes or markdown descriptions in a dedicated side-drawer when selecting any node.
* **⏳ Undo / Redo (Ctrl + Z / Ctrl + Y)**: Complete local state undo/redo manager so you never lose work.
* **🖼️ PNG & JSON Exports**: Export your map as a high-quality Canvas-rendered PNG image or import/export it as a JSON file.
* **📂 Automated Saving**: Automatically syncs and exports all mindmap data as JSON files to the local `./mindmaps/` directory.

---

## 🛠️ Tech Stack & Architecture

* **Frontend**: HTML5, Vanilla CSS3 (Custom Properties, Grid & Flexbox), and Vanilla JS.
* **Backend**: Node.js & Express server serving files and managing CRUD operations on the local file system.
* **Storage**: Local Storage (instant client availability) + File System (automated exports in the `./mindmaps` directory).

---

## 📦 Getting Started

1. Clone or navigate to the project directory.
2. Install Node.js dependencies:
   ```bash
   npm install
   ```
3. Run the development server:
   ```bash
   npm start
   ```
4. Open the application:
   * **[http://localhost:3000](http://localhost:3000)**

---

## 🔑 Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Tab` | Add Subtopic (Child node) |
| `Enter` | Add Sibling Topic |
| `Space` / `F2` | Edit active node text |
| `Delete` / `Backspace` | Delete selected node (choose to Orphan or Delete Tree) |
| `Ctrl + N` | Create a new mindmap |
| `Ctrl + F` | Focus Search Bar |
| `Ctrl + Z` | Undo last action |
| `Ctrl + Y` | Redo action |
| `Shift + Mouse Drag` | Rectangular box selection |
| `Mouse Wheel` | Zoom in / Zoom out |
| `Mouse Drag` | Pan canvas |
