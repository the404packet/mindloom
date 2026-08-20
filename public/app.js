// ─── State ────────────────────────────────────────────────
let mindmaps = [];
let folders = []; // Array of folder objects: { id, name, mapIds: [] }
let activeMap = null;
let selectedNodeIds = new Set();
let editingNodeId = null;

// Undo / Redo Stacks
let undoStack = [];
let redoStack = [];
let maxHistory = 30;

// Node Dragging State
let draggedNode = null;
let dragStartX = 0;
let dragStartY = 0;
let nodeOriginalX = 0;
let nodeOriginalY = 0;

// Pan / Zoom
let scale = 1.0;
let panX = 0;
let panY = 0;
let isPanning = false;
let startPanX = 0;
let startPanY = 0;

// Rectangular Area Selection State
let isSelecting = false;
let selectStartX = 0;
let selectStartY = 0;
let selectionBoxEl = null;

// Search matches tracker
let searchMatches = [];
let searchMatchIndex = -1;

// ─── DOM refs ─────────────────────────────────────────────
const workspace       = document.getElementById('workspace');
const canvasContainer = document.getElementById('canvas-container');
const svgEl           = document.getElementById('svg-connections');
const nodesEl         = document.getElementById('mindmap-nodes');
const newMapBtn       = document.getElementById('new-map-btn');
const importBtn       = document.getElementById('import-btn');
const exportBtn       = document.getElementById('export-btn');
const exportPngBtn    = document.getElementById('export-png-btn');
const importFile      = document.getElementById('import-file');
const mapTitleInput   = document.getElementById('map-title');
const appSidebar      = document.getElementById('app-sidebar');
const btnAddChild    = document.getElementById('btn-add-child');
const btnAddSibling  = document.getElementById('btn-add-sibling');
const btnDeleteNode  = document.getElementById('btn-delete-node');
const btnLinkMap     = document.getElementById('btn-link-map');

const toolbarLayoutSelect = document.getElementById('toolbar-layout-select');

// Color picker strip
const colorDots = document.querySelectorAll('.color-dot');


// Search input
const mapSearchInput           = document.getElementById('map-search');
const searchResultsIndicator   = document.getElementById('search-results-indicator');

// Notes Panel
const notesPanel         = document.getElementById('notes-panel');
const btnCloseNotes      = document.getElementById('btn-close-notes');
const btnToggleNotes     = document.getElementById('btn-toggle-notes');
const nodeNotesTextarea  = document.getElementById('node-notes-textarea');
const nodeNotesPreview   = document.getElementById('node-notes-preview');
const nodeTitleInput     = document.getElementById('node-title-input');
const tabWrite           = document.getElementById('tab-write');
const tabPreview         = document.getElementById('tab-preview');

// Folders
const foldersContainer = document.getElementById('folders-container');
const btnNewFolder     = document.getElementById('btn-new-folder');

// New Folder Modal
const newFolderModal         = document.getElementById('new-folder-modal');
const folderInputText        = document.getElementById('folder-input-text');
const btnFolderModalCancel   = document.getElementById('btn-folder-modal-cancel');
const btnFolderModalCreate   = document.getElementById('btn-folder-modal-create');

// Delete Folder Modal
const deleteFolderModal         = document.getElementById('delete-folder-modal');
const deleteFolderDescription   = document.getElementById('delete-folder-description');
const btnDeleteFolderCancel     = document.getElementById('btn-delete-folder-cancel');
const btnDeleteFolderConfirm    = document.getElementById('btn-delete-folder-confirm');
let folderToDeleteId            = null;

// Delete Mindmap Modal
const deleteMapModal         = document.getElementById('delete-map-modal');
const deleteMapDescription   = document.getElementById('delete-map-description');
const btnDeleteMapCancel     = document.getElementById('btn-delete-map-cancel');
const btnDeleteMapConfirm    = document.getElementById('btn-delete-map-confirm');
let mapToDeleteId            = null;

// Delete node modal
const deleteModal      = document.getElementById('delete-modal');
const btnDeleteSingle  = document.getElementById('btn-delete-single');
const btnDeleteTree    = document.getElementById('btn-delete-tree');
const btnDeleteCancel  = document.getElementById('btn-delete-cancel');
let pendingDeleteId    = null;

// Link modal
const linkMapModal    = document.getElementById('link-map-modal');
const linkMapSelect   = document.getElementById('link-map-select');
const btnLinkSave     = document.getElementById('btn-link-save');
const btnLinkCancel   = document.getElementById('btn-link-cancel');
const btnLinkRemove   = document.getElementById('btn-link-remove');
let pendingLinkId     = null;

// New Mindmap Modal
const newMapModal           = document.getElementById('new-map-modal');
const btnNewMapCancel       = document.getElementById('btn-new-map-cancel');
const btnNewMapCreate       = document.getElementById('btn-new-map-create');
const newMapFolderSelect    = document.getElementById('new-map-folder-select');
let selectedLayoutType      = 'star';

let saveTimeout = null;

// ─── Utilities ────────────────────────────────────────────
const uid = () => 'n_' + Math.random().toString(36).slice(2, 10);

function createNewMap(name = 'New Mindmap', layoutType = 'star') {
    const id = 'map_' + Date.now();
    return {
        id, name, layoutType,
        customOffsets: {}, 
        root: {
            id: 'root_' + id,
            text: 'Central Topic',
            children: [
                { id: uid(), text: 'Main Topic 1', children: [] },
                { id: uid(), text: 'Main Topic 2', children: [] },
            ]
        }
    };
}

// ─── History State Management (Undo/Redo) ─────────────────
function recordHistory() {
    if (!activeMap) return;
    redoStack = [];
    const snapshot = JSON.stringify(activeMap);
    if (undoStack.length > 0 && undoStack[undoStack.length - 1] === snapshot) return;
    undoStack.push(snapshot);
    if (undoStack.length > maxHistory) {
        undoStack.shift();
    }
}

function undo() {
    if (undoStack.length <= 1) return;
    const current = undoStack.pop();
    redoStack.push(current);
    const prev = undoStack[undoStack.length - 1];
    restoreFromSnapshot(prev);
}

function redo() {
    if (redoStack.length === 0) return;
    const next = redoStack.pop();
    undoStack.push(next);
    restoreFromSnapshot(next);
}

function restoreFromSnapshot(snapshotStr) {
    const restored = JSON.parse(snapshotStr);
    const idx = mindmaps.findIndex(m => m.id === restored.id);
    if (idx !== -1) {
        mindmaps[idx] = restored;
        activeMap = restored;
    }
    selectedNodeIds = new Set([activeMap.root.id]);
    renderSidebar();
    renderMindmap();
    syncMap(activeMap);
}

// ─── API / Storage ────────────────────────────────────────
async function loadMindmaps() {
    const rawMaps = localStorage.getItem('mindmaps');
    if (rawMaps) {
        try { mindmaps = JSON.parse(rawMaps); } catch { mindmaps = []; }
    }

    // Only hit the backend if localStorage had nothing at all
    if (!mindmaps.length) {
        try {
            const r = await fetch('/api/mindmaps');
            if (r.ok) {
                const fromServer = await r.json();
                if (Array.isArray(fromServer) && fromServer.length) mindmaps = fromServer;
            }
        } catch { /* offline — fine, we just start fresh */ }
    }

    const rawFolders = localStorage.getItem('folders');
    if (rawFolders) {
        try { folders = JSON.parse(rawFolders); } catch { folders = []; }
    }
    if (!Array.isArray(folders) || !folders.length) {
        folders = [{ id: 'f_default', name: 'General Maps', mapIds: [] }];
    }

    if (!mindmaps.length) {
        const m = createNewMap('My First Mindmap', 'star');
        mindmaps = [m];
        activeMap = m;              // set BEFORE syncMap so it doesn't throw
    }

    mindmaps.forEach(m => {
        if (!m.layoutType) m.layoutType = 'star';
        if (!m.customOffsets) m.customOffsets = {};
        const exists = folders.some(f => f.mapIds.includes(m.id));
        if (!exists) folders[0].mapIds.push(m.id);
    });

    const savedId = localStorage.getItem('activeMapId');
    activeMap = mindmaps.find(m => m.id === savedId) || mindmaps[0];
    selectedNodeIds = new Set([activeMap.root.id]);

    // Persist immediately so a refresh right after first load doesn't lose anything
    localStorage.setItem('mindmaps', JSON.stringify(mindmaps));
    localStorage.setItem('folders', JSON.stringify(folders));
    localStorage.setItem('activeMapId', activeMap.id);

    if (toolbarLayoutSelect) toolbarLayoutSelect.value = activeMap.layoutType;
    undoStack = [JSON.stringify(activeMap)];
    redoStack = [];

    renderSidebar();
    renderMindmap();
    zoomToFit();
}

function triggerSave() {
    clearTimeout(saveTimeout);
    saveTimeout = setTimeout(() => syncMap(activeMap), 450);
}

async function syncMap(map) {
    if (!map) return;
    // localStorage write always happens first and always succeeds
    localStorage.setItem('mindmaps', JSON.stringify(mindmaps));
    localStorage.setItem('activeMapId', activeMap.id);
    localStorage.setItem('folders', JSON.stringify(folders));
    // Backend sync is optional — never let it block/break local persistence
    try {
        await fetch(`/api/mindmaps/${map.id}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(map)
        });
    } catch { /* offline is fine */ }
}   

// ─── Tree helpers ─────────────────────────────────────────
function findNode(node, id) {
    if (node.id === id) return node;
    for (const c of node.children) { const f = findNode(c, id); if (f) return f; }
    return null;
}

function findParent(root, id) {
    for (const c of root.children) {
        if (c.id === id) return root;
        const f = findParent(c, id);
        if (f) return f;
    }
    return null;
}

// ─── Layout Engine ────────────────────────────────────────
const H_GAP = 230;
const V_GAP = 36;
const DEF_H = 44;

function calcHeight(node, isVertical = false) {
    if (!node._h) node._h = {};
    const h = isVertical ? (node.width || 120) : (node.height || DEF_H);
    // Treat collapsed nodes as leaves for layout purposes
    if (!node.children.length || node.collapsed) return (node._h.total = h);
    let sum = node.children.reduce((a, c) => a + calcHeight(c, isVertical), 0)
              + (node.children.length - 1) * V_GAP;
    return (node._h.total = Math.max(h, sum));
}

function layout(root, type = 'star') {
    const isVertical = (type === 'tree');
    calcHeight(root, isVertical);
    const pos = {};
    
    pos[root.id] = { x: 0, y: 0, level: 0 };

    if (type === 'right-facing') {
        placeHorizontal(root.children, H_GAP, 'r', 1);
    } else if (type === 'tree') {
        placeVertical(root.children, H_GAP, 'd', 1);
    } else {
        const rights = root.children.filter((_, i) => i % 2 === 0);
        const lefts  = root.children.filter((_, i) => i % 2 === 1);
        placeHorizontal(rights,  H_GAP, 'r', 1);
        placeHorizontal(lefts,  -H_GAP, 'l', 1);
    }

    function placeHorizontal(list, x, dir, level) {
        if (!list.length) return;
        const total = list.reduce((a, n) => a + n._h.total, 0) + (list.length - 1) * V_GAP;
        let y = -total / 2;
        for (const n of list) {
            const cy = y + n._h.total / 2;
            pos[n.id] = { x, y: cy, level };
            const nx = dir === 'r' ? x + H_GAP : x - H_GAP;
            if (!n.collapsed) placeHorizontal(n.children, nx, dir, level + 1);
            y += n._h.total + V_GAP;
        }
    }

    function placeVertical(list, y, dir, level) {
        if (!list.length) return;
        const total = list.reduce((a, n) => a + n._h.total, 0) + (list.length - 1) * V_GAP;
        let x = -total / 2;
        for (const n of list) {
            const cx = x + n._h.total / 2;
            pos[n.id] = { x: cx, y, level };
            const ny = y + H_GAP;
            if (!n.collapsed) placeVertical(n.children, ny, 'd', level + 1);
            x += n._h.total + V_GAP;
        }
    }

    const offsets = activeMap.customOffsets || {};
    for (const nid in pos) {
        if (offsets[nid]) {
            pos[nid].x += offsets[nid].dx;
            pos[nid].y += offsets[nid].dy;
        }
    }

    return pos;
}

// ─── Render ───────────────────────────────────────────────
const OFFSET = 3000;

function renderMindmap() {
    if (!activeMap) return;
    nodesEl.innerHTML = '';
    svgEl.innerHTML = '';

    const pos = layout(activeMap.root, activeMap.layoutType);
    renderNode(activeMap.root, null, pos);

    mapTitleInput.value = activeMap.name;
    applyTransform();
    evaluateSearch();
}

function renderNode(node, parent, pos) {
    const p = pos[node.id];
    if (!p) return;

    const lv = Math.min(p.level, 4);

    const el = document.createElement('div');
    el.id = node.id;
    el.className = `mindmap-node level-${lv}`;
    if (node.linkedMapId) el.classList.add('linked-map-node');
    if (selectedNodeIds.has(node.id)) el.classList.add('selected');

    if (node.customColor) {
        el.style.backgroundColor = node.customColor;
        el.style.borderColor = 'rgba(255,255,255,0.2)';
    }

    if (node.linkedMapId) {
        const icon = document.createElement('span');
        icon.className = 'link-icon';
        icon.textContent = '🔗';
        el.appendChild(icon);
    }
    const txt = document.createTextNode(node.text);
    el.appendChild(txt);

    el.style.left = `${p.x + OFFSET}px`;
    el.style.top  = `${p.y + OFFSET}px`;
    el.style.transform = 'translate(-50%, -50%)';

    if (node.width)  el.style.width  = node.width  + 'px';
    if (node.height) el.style.height = node.height + 'px';

    if (node.children.length > 0 || node.collapsed) {
        const dot = document.createElement('div');
        dot.className = 'node-collapse-dot';
        dot.textContent = node.collapsed ? '+' : '−';
        dot.title = node.collapsed ? 'Expand Subtree' : 'Collapse Subtree';
        dot.addEventListener('mousedown', e => e.stopPropagation());
        dot.addEventListener('click', e => {
            e.stopPropagation();
            node.collapsed = !node.collapsed;
            recordHistory();
            renderMindmap();
            triggerSave();
        });
        el.appendChild(dot);
    }

    // Events
    el.addEventListener('click', e => {
        if (e.target.closest('.node-collapse-dot')) return;
        e.stopPropagation();
        if (node.linkedMapId && !e.ctrlKey && !e.shiftKey) {
            switchMindmap(node.linkedMapId);
            return;
        }
        selectNode(node.id, e.ctrlKey || e.shiftKey);
    });



    // Dragging
    el.addEventListener('mousedown', e => {
        if (e.target.closest('.link-icon') || editingNodeId || e.button !== 0) return;
        e.stopPropagation();
        draggedNode = node;
        dragStartX = e.clientX;
        dragStartY = e.clientY;
        
        if (!activeMap.customOffsets) activeMap.customOffsets = {};
        if (!activeMap.customOffsets[node.id]) {
            activeMap.customOffsets[node.id] = { dx: 0, dy: 0 };
        }
        
        nodeOriginalX = activeMap.customOffsets[node.id].dx;
        nodeOriginalY = activeMap.customOffsets[node.id].dy;
        document.body.style.cursor = 'grabbing';
    });

    let resizeTimer;
    const ro = new ResizeObserver(() => {
        const w = Math.round(el.offsetWidth);
        const h = Math.round(el.offsetHeight);
        if (w > 0 && h > 0 && (node.width !== w || node.height !== h)) {
            node.width  = w;
            node.height = h;
            recordHistory();
            triggerSave();
            redrawConnections();
        }
    });
    ro.observe(el);

    nodesEl.appendChild(el);

    if (parent) {
        const pp = pos[parent.id];
        const x1 = pp.x + OFFSET, y1 = pp.y + OFFSET;
        const x2 = p.x  + OFFSET, y2 = p.y  + OFFSET;
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', drawCurvedConnection(x1, y1, x2, y2, activeMap.layoutType));
        path.setAttribute('stroke-width', p.level === 1 ? '2.5' : '1.6');
        if (p.level > 1) path.setAttribute('stroke-dasharray', '5 3');
        svgEl.appendChild(path);
    }

    // Skip rendering children if collapsed
    if (node.collapsed) return;
    for (const c of node.children) renderNode(c, node, pos);
}

// ─── Drag Move Window Listener ────────────────────────────
window.addEventListener('mousemove', e => {
    if (!draggedNode) return;
    const deltaX = (e.clientX - dragStartX) / scale;
    const deltaY = (e.clientY - dragStartY) / scale;

    activeMap.customOffsets[draggedNode.id].dx = nodeOriginalX + deltaX;
    activeMap.customOffsets[draggedNode.id].dy = nodeOriginalY + deltaY;

    const el = document.getElementById(draggedNode.id);
    const posMap = layout(activeMap.root, activeMap.layoutType);
    const newPos = posMap[draggedNode.id];
    if (newPos && el) {
        el.style.left = `${newPos.x + OFFSET}px`;
        el.style.top  = `${newPos.y + OFFSET}px`;
    }
    redrawConnections();
});

window.addEventListener('mouseup', () => {
    if (draggedNode) {
        const offset = activeMap.customOffsets[draggedNode.id];
        const moved = offset.dx !== nodeOriginalX || offset.dy !== nodeOriginalY;

        draggedNode = null;
        document.body.style.cursor = '';

        if (moved) {
            recordHistory();
            renderMindmap();
            triggerSave();
        }
    }
});

function drawCurvedConnection(x1, y1, x2, y2, layoutType) {
    if (layoutType === 'tree') {
        const my = (y1 + y2) / 2;
        return `M ${x1} ${y1} C ${x1} ${my}, ${x2} ${my}, ${x2} ${y2}`;
    } else {
        const mx = (x1 + x2) / 2;
        return `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;
    }
}

function redrawConnections() {
    svgEl.innerHTML = '';
    const pos = layout(activeMap.root, activeMap.layoutType);
    drawConnections(activeMap.root, null, pos);
}

function drawConnections(node, parent, pos) {
    if (parent) {
        const pp = pos[parent.id], p = pos[node.id];
        if (!pp || !p) return;
        const x1 = pp.x+OFFSET, y1 = pp.y+OFFSET;
        const x2 = p.x+OFFSET,  y2 = p.y+OFFSET;
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', drawCurvedConnection(x1, y1, x2, y2, activeMap.layoutType));
        path.setAttribute('stroke-width', p.level === 1 ? '2.5' : '1.6');
        if (p.level > 1) path.setAttribute('stroke-dasharray', '5 3');
        svgEl.appendChild(path);
    }
    if (node.collapsed) return;
    for (const c of node.children) drawConnections(c, node, pos);
}



// ─── Selection / Notes Panel Binding ──────────────────────
function selectNode(id, multi = false) {
    if (editingNodeId) finishEditing();
    if (multi) {
        if (selectedNodeIds.has(id) && selectedNodeIds.size > 1)
            selectedNodeIds.delete(id);
        else selectedNodeIds.add(id);
    } else {
        selectedNodeIds = new Set([id]);
    }
    
    document.querySelectorAll('.mindmap-node').forEach(el => {
        el.classList.toggle('selected', selectedNodeIds.has(el.id));
    });

    const lastId = lastSelected();
    if (lastId && selectedNodeIds.size === 1) {
        const node = findNode(activeMap.root, lastId);
        if (node) {
            if (nodeTitleInput) nodeTitleInput.value = node.text || '';
            nodeNotesTextarea.value = node.notes || '';
            // Only update contents if notes panel is already open
            if (notesPanel.classList.contains('open') && tabPreview.classList.contains('active')) {
                renderNotesPreview();
            }
        }
    }
}

nodeNotesTextarea.addEventListener('input', () => {
    const lastId = lastSelected();
    if (lastId && selectedNodeIds.size === 1) {
        const node = findNode(activeMap.root, lastId);
        if (node) {
            node.notes = nodeNotesTextarea.value;
            triggerSave();
        }
    }
});

if (nodeTitleInput) {
    nodeTitleInput.addEventListener('input', () => {
        const lastId = lastSelected();
        if (lastId && selectedNodeIds.size === 1) {
            const node = findNode(activeMap.root, lastId);
            if (node) {
                node.text = nodeTitleInput.value;
                const nodeEl = document.getElementById(node.id);
                if (nodeEl) {
                    // Update text node inside element without replacing collapse dot
                    const firstChild = nodeEl.firstChild;
                    if (firstChild && firstChild.nodeType === Node.TEXT_NODE) {
                        firstChild.nodeValue = node.text;
                    } else {
                        renderMindmap();
                    }
                }
                triggerSave();
            }
        }
    });
}

// ─── Markdown Notes Tab Logic ─────────────────────────────
function renderNotesPreview() {
    const md = nodeNotesTextarea.value || '*No notes yet.*';
    nodeNotesPreview.innerHTML = marked.parse(md);
}

tabWrite.addEventListener('click', () => {
    tabWrite.classList.add('active');
    tabPreview.classList.remove('active');
    nodeNotesTextarea.style.display = '';
    nodeNotesPreview.style.display = 'none';
    nodeNotesTextarea.focus();
});

tabPreview.addEventListener('click', () => {
    tabPreview.classList.add('active');
    tabWrite.classList.remove('active');
    nodeNotesTextarea.style.display = 'none';
    nodeNotesPreview.style.display = '';
    renderNotesPreview();
});

btnCloseNotes.addEventListener('click', () => {
    notesPanel.classList.remove('open');
});

if (btnToggleNotes) {
    btnToggleNotes.addEventListener('click', () => {
        notesPanel.classList.toggle('open');
        if (notesPanel.classList.contains('open')) {
            const lastId = lastSelected();
            if (lastId) {
                const node = findNode(activeMap.root, lastId);
                if (node) {
                    if (nodeTitleInput) nodeTitleInput.value = node.text || '';
                    nodeNotesTextarea.value = node.notes || '';
                    if (tabPreview.classList.contains('active')) renderNotesPreview();
                }
            }
        }
    });
}

// ─── Custom Coloring Event Listener ───────────────────────
colorDots.forEach(dot => {
    dot.addEventListener('click', () => {
        const color = dot.getAttribute('data-color');
        selectedNodeIds.forEach(id => {
            const node = findNode(activeMap.root, id);
            if (node) {
                if (color === 'default') {
                    delete node.customColor;
                } else {
                    node.customColor = color;
                }
            }
        });
        recordHistory();
        renderMindmap();
        triggerSave();
    });
});


// ─── Search Bar Operations ────────────────────────────────
mapSearchInput.addEventListener('input', evaluateSearch);
mapSearchInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
        e.preventDefault();
        focusNextSearchMatch();
    }
});

function evaluateSearch() {
    const val = mapSearchInput.value.trim().toLowerCase();
    
    document.querySelectorAll('.mindmap-node').forEach(el => el.classList.remove('search-match'));
    searchMatches = [];
    searchResultsIndicator.textContent = '';

    if (!val || !activeMap) return;

    function scan(node) {
        if (node.text.toLowerCase().includes(val)) {
            searchMatches.push(node.id);
        }
        node.children.forEach(scan);
    }
    scan(activeMap.root);

    if (searchMatches.length > 0) {
        searchMatches.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.classList.add('search-match');
        });
        searchMatchIndex = 0;
        searchResultsIndicator.textContent = `1/${searchMatches.length}`;
        focusSearchMatch(searchMatches[0]);
    } else {
        searchResultsIndicator.textContent = '0/0';
    }
}

function focusNextSearchMatch() {
    if (searchMatches.length === 0) return;
    searchMatchIndex = (searchMatchIndex + 1) % searchMatches.length;
    searchResultsIndicator.textContent = `${searchMatchIndex + 1}/${searchMatches.length}`;
    focusSearchMatch(searchMatches[searchMatchIndex]);
}

function focusSearchMatch(nodeId) {
    const el = document.getElementById(nodeId);
    if (!el) return;
    
    const x = parseFloat(el.style.left);
    const y = parseFloat(el.style.top);
    
    scale = 1.0;
    panX = workspace.offsetWidth/2 - x;
    panY = workspace.offsetHeight/2 - y;
    applyTransform();
    selectNode(nodeId);
}

// ─── Editing ──────────────────────────────────────────────
function startEditing(id) {
    const el = document.getElementById(id);
    if (!el) return;
    editingNodeId = id;

    const node = findNode(activeMap.root, id);
    const text = node.text;

    const ed = document.createElement('textarea');
    ed.className = 'mindmap-node-editor ' + el.className;
    ed.value = text;
    ed.style.left      = el.style.left;
    ed.style.top       = el.style.top;
    ed.style.transform = 'translate(-50%, -50%)';
    ed.style.width     = el.offsetWidth  + 'px';
    ed.style.height    = el.offsetHeight + 'px';

    el.style.visibility = 'hidden';
    nodesEl.appendChild(ed);
    ed.focus(); ed.select();

    ed.addEventListener('input', () => {
        ed.style.height = 'auto';
        ed.style.height = ed.scrollHeight + 'px';
    });
    ed.addEventListener('blur', () => finishEditing(ed.value));
    ed.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ed.blur(); }
        if (e.key === 'Escape') { e.preventDefault(); finishEditing(text); }
    });
}

function finishEditing(newVal) {
    if (!editingNodeId) return;
    const id = editingNodeId;
    editingNodeId = null;

    document.querySelectorAll('.mindmap-node-editor').forEach(e => e.remove());
    const el = document.getElementById(id);
    if (el) el.style.visibility = 'visible';

    if (newVal !== undefined && newVal.trim()) {
        const node = findNode(activeMap.root, id);
        if (node && node.text !== newVal.trim()) {
            node.text = newVal.trim();
            recordHistory();
            renderMindmap();
            triggerSave();
        }
    }
}

// ─── Node Actions ─────────────────────────────────────────
function lastSelected() { return [...selectedNodeIds].at(-1); }

function addChild() {
    const pid = lastSelected();
    if (!pid) return;
    const parent = findNode(activeMap.root, pid);
    if (!parent) return;
    const nid = uid();
    parent.children.push({ id: nid, text: 'New Subtopic', children: [] });
    recordHistory();
    renderMindmap(); selectNode(nid); startEditing(nid); triggerSave();
}

function addSibling() {
    const id = lastSelected();
    if (!id) return;
    if (id === activeMap.root.id) { addChild(); return; }
    const par = findParent(activeMap.root, id);
    if (!par) return;
    const nid = uid();
    const idx = par.children.findIndex(c => c.id === id);
    par.children.splice(idx + 1, 0, { id: nid, text: 'New Topic', children: [] });
    recordHistory();
    renderMindmap(); selectNode(nid); startEditing(nid); triggerSave();
}

function deleteSelected() {
    const id = [...selectedNodeIds][0];
    if (!id || id === activeMap.root.id) return;
    const node = findNode(activeMap.root, id);
    if (!node) return;
    if (node.children.length) {
        pendingDeleteId = id;
        deleteModal.style.display = 'flex';
    } else { execDelete(id, 'tree'); }
}

function execDelete(id, mode) {
    const par = findParent(activeMap.root, id);
    if (!par) return;
    const nd = findNode(activeMap.root, id);
    const idx = par.children.findIndex(c => c.id === id);
    if (mode === 'single') {
        par.children.splice(idx, 1, ...(nd.children || []));
    } else {
        par.children.splice(idx, 1);
    }
    selectedNodeIds = new Set([par.id]);
    recordHistory();
    renderMindmap(); triggerSave();
}

// ─── Delete node modal ─────────────────────────────────────────
btnDeleteSingle.addEventListener('click', () => {
    if (pendingDeleteId) { execDelete(pendingDeleteId, 'single'); pendingDeleteId = null; }
    deleteModal.style.display = 'none';
});
btnDeleteTree.addEventListener('click', () => {
    if (pendingDeleteId) { execDelete(pendingDeleteId, 'tree'); pendingDeleteId = null; }
    deleteModal.style.display = 'none';
});
btnDeleteCancel.addEventListener('click', () => {
    pendingDeleteId = null; deleteModal.style.display = 'none';
});

// ─── Link modal ───────────────────────────────────────────
btnLinkMap.addEventListener('click', () => {
    const id = lastSelected();
    if (!id) return;
    const node = findNode(activeMap.root, id);
    if (!node) return;
    pendingLinkId = id;

    linkMapSelect.innerHTML = '';
    const others = mindmaps.filter(m => m.id !== activeMap.id);
    if (!others.length) {
        const o = document.createElement('option');
        o.textContent = 'No other mindmaps — create one first!';
        o.disabled = true;
        linkMapSelect.appendChild(o);
        btnLinkSave.disabled = true;
    } else {
        btnLinkSave.disabled = false;
        others.forEach(m => {
            const o = document.createElement('option');
            o.value = m.id; o.textContent = m.name;
            if (node.linkedMapId === m.id) o.selected = true;
            linkMapSelect.appendChild(o);
        });
    }
    linkMapModal.style.display = 'flex';
});

btnLinkSave.addEventListener('click', () => {
    if (pendingLinkId && linkMapSelect.value) {
        const node = findNode(activeMap.root, pendingLinkId);
        if (node) { node.linkedMapId = linkMapSelect.value; recordHistory(); renderMindmap(); triggerSave(); }
    }
    linkMapModal.style.display = 'none'; pendingLinkId = null;
});
btnLinkCancel.addEventListener('click', () => {
    linkMapModal.style.display = 'none'; pendingLinkId = null;
});
btnLinkRemove.addEventListener('click', () => {
    if (pendingLinkId) {
        const node = findNode(activeMap.root, pendingLinkId);
        if (node) { delete node.linkedMapId; recordHistory(); renderMindmap(); triggerSave(); }
    }
    linkMapModal.style.display = 'none'; pendingLinkId = null;
});

// ─── Navigation ───────────────────────────────────────────
function navigate(dir) {
    const id = lastSelected();
    if (!id) return;
    const root = activeMap.root;
    if (id === root.id) {
        if ((dir === 'ArrowRight' || dir === 'ArrowLeft') && root.children.length)
            selectNode(root.children[0].id);
        return;
    }
    const par  = findParent(root, id);
    const self = findNode(root, id);
    if (!par || !self) return;
    const sibs = par.children;
    const idx  = sibs.findIndex(c => c.id === id);
    if (dir === 'ArrowUp'    && idx > 0)                selectNode(sibs[idx-1].id);
    if (dir === 'ArrowDown'  && idx < sibs.length-1)    selectNode(sibs[idx+1].id);
    if (dir === 'ArrowLeft')                             selectNode(par.id);
    if (dir === 'ArrowRight' && self.children.length)    selectNode(self.children[0].id);
}

// ─── Zoom / Pan ───────────────────────────────────────────
function applyTransform() {
    canvasContainer.style.transform = `translate(${panX}px,${panY}px) scale(${scale})`;
    zoomIndicator.textContent = Math.round(scale * 100) + '%';
}

function zoom(f) {
    const ns = Math.min(Math.max(scale * f, 0.15), 3.5);
    const cx = workspace.offsetWidth  / 2;
    const cy = workspace.offsetHeight / 2;
    panX = cx - (cx - panX) * (ns / scale);
    panY = cy - (cy - panY) * (ns / scale);
    scale = ns;
    applyTransform();
}

function zoomToFit() {
    scale = 1;
    panX = workspace.offsetWidth  / 2 - OFFSET;
    panY = workspace.offsetHeight / 2 - OFFSET;
    applyTransform();
}

// ─── Drag, Pan and Box Selection Handlers ─────────────────
workspace.addEventListener('mousedown', e => {
    if (e.target.closest('.mindmap-node,.mindmap-node-editor,.map-title-overlay,.operations-overlay,.zoom-overlay') || editingNodeId) return;

    if (e.shiftKey) {
        isSelecting = true;
        const rect = workspace.getBoundingClientRect();
        selectStartX = e.clientX - rect.left;
        selectStartY = e.clientY - rect.top;

        if (!e.ctrlKey) {
            selectedNodeIds.clear();
            document.querySelectorAll('.mindmap-node').forEach(el => el.classList.remove('selected'));
        }

        selectionBoxEl = document.createElement('div');
        selectionBoxEl.className = 'selection-box';
        selectionBoxEl.style.left = `${selectStartX}px`;
        selectionBoxEl.style.top = `${selectStartY}px`;
        selectionBoxEl.style.width = '0px';
        selectionBoxEl.style.height = '0px';
        workspace.appendChild(selectionBoxEl);
    } else {
        isPanning = true;
        startPanX = e.clientX - panX;
        startPanY = e.clientY - panY;
        workspace.style.cursor = 'grabbing';
    }
});

window.addEventListener('mousemove', e => {
    if (isSelecting && selectionBoxEl) {
        const rect = workspace.getBoundingClientRect();
        const currentX = e.clientX - rect.left;
        const currentY = e.clientY - rect.top;

        const x = Math.min(selectStartX, currentX);
        const y = Math.min(selectStartY, currentY);
        const w = Math.abs(selectStartX - currentX);
        const h = Math.abs(selectStartY - currentY);

        selectionBoxEl.style.left = `${x}px`;
        selectionBoxEl.style.top = `${y}px`;
        selectionBoxEl.style.width = `${w}px`;
        selectionBoxEl.style.height = `${h}px`;

        const boxLeft   = (x - panX) / scale;
        const boxTop    = (y - panY) / scale;
        const boxRight  = boxLeft + w / scale;
        const boxBottom = boxTop + h / scale;

        const nodes = document.querySelectorAll('.mindmap-node');
        nodes.forEach(el => {
            const nx = parseFloat(el.style.left);
            const ny = parseFloat(el.style.top);
            const nw = el.offsetWidth;
            const nh = el.offsetHeight;

            const nLeft   = nx - nw/2;
            const nRight  = nx + nw/2;
            const nTop    = ny - nh/2;
            const nBottom = ny + nh/2;

            const overlaps = !(nRight < boxLeft || nLeft > boxRight || nBottom < boxTop || nTop > boxBottom);
            
            if (overlaps) {
                selectedNodeIds.add(el.id);
                el.classList.add('selected');
            } else if (!e.ctrlKey) {
                selectedNodeIds.delete(el.id);
                el.classList.remove('selected');
            }
        });
    } else if (isPanning) {
        panX = e.clientX - startPanX;
        panY = e.clientY - startPanY;
        applyTransform();
    }
});

window.addEventListener('mouseup', () => {
    if (isSelecting) {
        isSelecting = false;
        if (selectionBoxEl) {
            selectionBoxEl.remove();
            selectionBoxEl = null;
        }
    }
    if (isPanning) {
        isPanning = false;
        workspace.style.cursor = '';
    }
});

workspace.addEventListener('dblclick', e => {
    if (e.target.closest('.mindmap-node,.map-title-overlay,.operations-overlay,.zoom-overlay')) return;
    zoomToFit();
});
workspace.addEventListener('wheel', e => {
    e.preventDefault();
    zoom(e.deltaY < 0 ? 1.08 : 0.92);
}, { passive: false });
window.addEventListener('resize', applyTransform);

// ─── Sidebar & Folders Operations ─────────────────────────
btnNewFolder.addEventListener('click', () => {
    folderInputText.value = '';
    newFolderModal.style.display = 'flex';
    folderInputText.focus();
});

btnFolderModalCancel.addEventListener('click', () => {
    newFolderModal.style.display = 'none';
});

btnFolderModalCreate.addEventListener('click', () => {
    const name = folderInputText.value.trim();
    if (!name) return;
    const f = {
        id: 'f_' + Date.now(),
        name: name,
        mapIds: []
    };
    folders.push(f);
    localStorage.setItem('folders', JSON.stringify(folders));
    newFolderModal.style.display = 'none';
    renderSidebar();
});

function renderSidebar() {
    foldersContainer.innerHTML = '';
    
    folders.forEach(folder => {
        const folderDiv = document.createElement('div');
        folderDiv.className = 'folder-item';

        const row = document.createElement('div');
        row.className = 'folder-title-row';

        const icon = document.createElement('span');
        icon.textContent = '📁';

        const title = document.createElement('span');
        title.className = 'folder-title';
        title.textContent = folder.name;

        row.appendChild(icon);
        row.appendChild(title);

        if (folders.length > 1) {
            const fDel = document.createElement('button');
            fDel.className = 'icon-btn-small';
            fDel.title = 'Delete Folder';
            fDel.innerHTML = '✕';
            fDel.addEventListener('click', e => {
                e.stopPropagation();
                // Trigger customized Delete Folder modal
                folderToDeleteId = folder.id;
                deleteFolderDescription.textContent = `Are you sure you want to delete the folder "${folder.name}"? Mindmaps inside will be preserved and moved to General maps.`;
                deleteFolderModal.style.display = 'flex';
            });
            row.appendChild(fDel);
        }

        folderDiv.appendChild(row);

        const mapsContainer = document.createElement('ul');
        mapsContainer.className = 'folder-maps mindmaps-list';

        folder.mapIds.forEach(mapId => {
            const map = mindmaps.find(m => m.id === mapId);
            if (!map) return;

            const li = document.createElement('li');
            li.className = 'mindmap-item' + (map.id === activeMap.id ? ' active' : '');

            const dot = document.createElement('span');
            dot.className = 'map-dot';

            const name = document.createElement('span');
            name.className = 'map-name';
            name.textContent = map.name;
            name.addEventListener('click', () => switchMindmap(map.id));

            li.appendChild(dot);
            li.appendChild(name);

            if (mindmaps.length > 1) {
                const del = document.createElement('button');
                del.className = 'delete-map-btn';
                del.title = 'Delete mindmap';
                del.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>`;
                del.addEventListener('click', e => { 
                    e.stopPropagation(); 
                    // Trigger customized Delete Mindmap modal
                    mapToDeleteId = map.id;
                    deleteMapDescription.textContent = `Are you sure you want to delete the mindmap "${map.name}"? This action cannot be undone.`;
                    deleteMapModal.style.display = 'flex';
                });
                li.appendChild(del);
            }

            li.addEventListener('dragstart', e => {
                e.dataTransfer.setData('text/plain', map.id);
            });
            li.setAttribute('draggable', 'true');

            mapsContainer.appendChild(li);
        });

        folderDiv.appendChild(mapsContainer);
        foldersContainer.appendChild(folderDiv);
    });
}

// Folder Delete Confirm handlers
btnDeleteFolderCancel.addEventListener('click', () => {
    deleteFolderModal.style.display = 'none';
    folderToDeleteId = null;
});

btnDeleteFolderConfirm.addEventListener('click', () => {
    if (folderToDeleteId) {
        const folder = folders.find(f => f.id === folderToDeleteId);
        if (folder) {
            folders[0].mapIds.push(...folder.mapIds);
            folders.splice(folders.indexOf(folder), 1);
            localStorage.setItem('folders', JSON.stringify(folders));
            renderSidebar();
        }
    }
    deleteFolderModal.style.display = 'none';
    folderToDeleteId = null;
});

// Map Delete Confirm handlers
btnDeleteMapCancel.addEventListener('click', () => {
    deleteMapModal.style.display = 'none';
    mapToDeleteId = null;
});

btnDeleteMapConfirm.addEventListener('click', () => {
    if (mapToDeleteId) {
        // Remove from folder lists
        folders.forEach(f => {
            const i = f.mapIds.indexOf(mapToDeleteId);
            if (i !== -1) f.mapIds.splice(i, 1);
        });

        mindmaps.splice(mindmaps.findIndex(m => m.id === mapToDeleteId), 1);
        try { fetch(`/api/mindmaps/${mapToDeleteId}`, { method: 'DELETE' }); } catch {}
        if (activeMap.id === mapToDeleteId) {
            activeMap = mindmaps[0];
            selectedNodeIds = new Set([activeMap.root.id]);
        }
        localStorage.setItem('mindmaps', JSON.stringify(mindmaps));
        localStorage.setItem('folders', JSON.stringify(folders));
        renderSidebar(); renderMindmap(); zoomToFit();
    }
    deleteMapModal.style.display = 'none';
    mapToDeleteId = null;
});

function switchMindmap(id) {
    if (editingNodeId) finishEditing();
    const m = mindmaps.find(m => m.id === id);
    if (!m) return;
    activeMap = m;
    selectedNodeIds = new Set([m.root.id]);
    if (toolbarLayoutSelect) toolbarLayoutSelect.value = m.layoutType;
    
    undoStack = [JSON.stringify(activeMap)];
    redoStack = [];

    renderSidebar(); renderMindmap(); zoomToFit();
    localStorage.setItem('activeMapId', id);
}

mapTitleInput.addEventListener('input', () => {
    if (!activeMap) return;
    activeMap.name = mapTitleInput.value || 'Untitled';
    const nm = document.querySelector('.mindmap-item.active .map-name');
    if (nm) nm.textContent = activeMap.name;
    triggerSave();
});

// ─── New Mindmap Layout Options Logic ─────────────────────
newMapBtn.addEventListener('click', () => {
    selectedLayoutType = 'star';
    document.querySelectorAll('.layout-option-btn').forEach(btn => {
        btn.classList.toggle('selected', btn.getAttribute('data-layout') === 'star');
    });
    // Populate folder dropdown
    newMapFolderSelect.innerHTML = '';
    folders.forEach(f => {
        const opt = document.createElement('option');
        opt.value = f.id;
        opt.textContent = f.name;
        newMapFolderSelect.appendChild(opt);
    });
    newMapModal.style.display = 'flex';
});

document.querySelectorAll('.layout-option-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        selectedLayoutType = btn.getAttribute('data-layout');
        document.querySelectorAll('.layout-option-btn').forEach(b => {
            b.classList.toggle('selected', b === btn);
        });
    });
});

btnNewMapCancel.addEventListener('click', () => {
    newMapModal.style.display = 'none';
});

btnNewMapCreate.addEventListener('click', () => {
    newMapModal.style.display = 'none';
    const m = createNewMap(`Map ${mindmaps.length + 1}`, selectedLayoutType);
    mindmaps.push(m);
    const targetFolderId = newMapFolderSelect.value;
    const targetFolder = folders.find(f => f.id === targetFolderId) || folders[0];
    targetFolder.mapIds.push(m.id);
    switchMindmap(m.id);
    syncMap(m);
});

// ─── Dynamic Layout / Orientation Changer ──────────────────
if (toolbarLayoutSelect) {
    toolbarLayoutSelect.addEventListener('change', () => {
        if (!activeMap) return;
        activeMap.layoutType = toolbarLayoutSelect.value;
        recordHistory();
        renderMindmap();
        triggerSave();
    });
}

// ─── Import / Export ──────────────────────────────────────
exportBtn.addEventListener('click', () => {
    if (!activeMap) return;
    const a = document.createElement('a');
    a.href = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(activeMap, null, 2));
    a.download = activeMap.name.toLowerCase().replace(/\s+/g, '_') + '.json';
    a.click();
});
importBtn.addEventListener('click', () => importFile.click());
importFile.addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const r = new FileReader();
    r.onload = ev => {
        try {
            const d = JSON.parse(ev.target.result);
            if (!d.id || !d.root || !d.name) { alert('Invalid mindmap JSON'); return; }
            d.id = 'map_' + Date.now();
            if (!d.layoutType) d.layoutType = 'star';
            if (!d.customOffsets) d.customOffsets = {};
            mindmaps.push(d);
            folders[0].mapIds.push(d.id);
            switchMindmap(d.id);
            syncMap(d);
        } catch { alert('Could not parse JSON'); }
    };
    r.readAsText(file);
    e.target.value = '';
});

// ─── Export PNG image ──────────────────────────────────────
exportPngBtn.addEventListener('click', () => {
    if (!activeMap) return;

    const nodes = document.querySelectorAll('.mindmap-node');
    if (!nodes.length) return;

    let minX = Infinity, minY = Infinity;
    let maxX = -Infinity, maxY = -Infinity;

    nodes.forEach(el => {
        const x = parseFloat(el.style.left);
        const y = parseFloat(el.style.top);
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        
        const left = x - w/2;
        const right = x + w/2;
        const top = y - h/2;
        const bottom = y + h/2;

        if (left < minX) minX = left;
        if (right > maxX) maxX = right;
        if (top < minY) minY = top;
        if (bottom > maxY) maxY = bottom;
    });

    const pad = 40;
    minX -= pad; minY -= pad;
    maxX += pad; maxY += pad;

    const width = maxX - minX;
    const height = maxY - minY;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, width, height);

    const paths = svgEl.querySelectorAll('path');
    ctx.strokeStyle = '#8b5cf6'; 
    ctx.lineCap = 'round';

    paths.forEach(p => {
        const d = p.getAttribute('d');
        const isDash = p.getAttribute('stroke-dasharray');
        const strokeW = parseFloat(p.getAttribute('stroke-width') || '1.6');
        
        ctx.lineWidth = strokeW;
        ctx.globalAlpha = 0.55;
        if (isDash) ctx.setLineDash([5, 3]);
        else ctx.setLineDash([]);

        ctx.beginPath();
        const tokens = d.split(/\s+/);
        let i = 0;
        while (i < tokens.length) {
            const cmd = tokens[i];
            if (cmd === 'M') {
                ctx.moveTo(parseFloat(tokens[i+1]) - minX, parseFloat(tokens[i+2]) - minY);
                i += 3;
            } else if (cmd === 'C') {
                ctx.bezierCurveTo(
                    parseFloat(tokens[i+1]) - minX, parseFloat(tokens[i+2]) - minY,
                    parseFloat(tokens[i+3]) - minX, parseFloat(tokens[i+4]) - minY,
                    parseFloat(tokens[i+5]) - minX, parseFloat(tokens[i+6]) - minY
                );
                i += 7;
            } else {
                i++;
            }
        }
        ctx.stroke();
    });

    ctx.globalAlpha = 1.0;
    ctx.setLineDash([]);

    const nodeDataList = Array.from(nodes).map(el => {
        const text = el.innerText || '';
        const x = parseFloat(el.style.left) - minX;
        const y = parseFloat(el.style.top) - minY;
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        
        const styles = window.getComputedStyle(el);
        const bg = styles.backgroundColor || '#1e293b';
        const border = styles.border || 'none';
        const borderColor = styles.borderColor || '#3b82f6';
        const borderW = parseFloat(styles.borderWidth || '0');
        const textC = styles.color || '#fff';
        const font = styles.fontWeight + ' ' + styles.fontSize + ' ' + styles.fontFamily;
        const radius = parseFloat(styles.borderRadius || '12px');

        const isLinked = el.classList.contains('linked-map-node');

        return { text, x, y, w, h, bg, borderW, borderColor, textC, font, radius, isLinked };
    });

    nodeDataList.forEach(nd => {
        ctx.save();
        ctx.translate(nd.x, nd.y);

        ctx.beginPath();
        ctx.roundRect(-nd.w/2, -nd.h/2, nd.w, nd.h, nd.radius);
        ctx.fillStyle = nd.bg;
        ctx.fill();

        if (nd.borderW > 0) {
            ctx.lineWidth = nd.borderW;
            ctx.strokeStyle = nd.borderColor;
            ctx.stroke();
        }

        ctx.fillStyle = nd.textC;
        ctx.font = nd.font;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        const lines = nd.text.split('\n');
        const lineHeight = 18;
        const startY = -((lines.length - 1) * lineHeight) / 2;

        lines.forEach((line, idx) => {
            ctx.fillText(line, 0, startY + (idx * lineHeight));
        });

        ctx.restore();
    });

    const link = document.createElement('a');
    link.download = activeMap.name.toLowerCase().replace(/\s+/g, '_') + '.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
});

// ─── Keyboard ─────────────────────────────────────────────
window.addEventListener('keydown', e => {
    const ctrl = e.ctrlKey || e.metaKey;
    // If focus is inside the notes panel or search box, allow normal typing
    const active = document.activeElement;
    const inNotes = active === nodeNotesTextarea || active === nodeTitleInput;
    const inSearch = active === mapSearchInput;

    if (ctrl && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        mapSearchInput.focus();
        mapSearchInput.select();
        return;
    }

    // Allow undo/redo globally except when typing in notes
    if (ctrl && e.key.toLowerCase() === 'z' && !inNotes) {
        e.preventDefault();
        undo();
        return;
    }
    if (ctrl && e.key.toLowerCase() === 'y' && !inNotes) {
        e.preventDefault();
        redo();
        return;
    }

    // Block all other shortcuts when typing in notes or search
    if (inNotes || inSearch) return;
    if (editingNodeId) return;

    if (e.key === 'Tab')   { e.preventDefault(); addChild(); }
    else if (e.key === 'Enter') { e.preventDefault(); addSibling(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelected(); }
    else if (e.key === ' ' || e.key === 'F2') { e.preventDefault(); const id = lastSelected(); if (id) startEditing(id); }
    else if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)) { e.preventDefault(); navigate(e.key); }
    else if (ctrl && e.key.toLowerCase() === 'n') { e.preventDefault(); newMapBtn.click(); }
});

// applyTransform() — guard the indicator
function applyTransform() {
    canvasContainer.style.transform = `translate(${panX}px,${panY}px) scale(${scale})`;
    if (zoomIndicator) zoomIndicator.textContent = Math.round(scale * 100) + '%';
}

// ─── Wire toolbar ─────────────────────────────────────────
if (btnZoomIn)  btnZoomIn.addEventListener('click',  () => zoom(1.15));
if (btnZoomOut) btnZoomOut.addEventListener('click', () => zoom(0.87));
btnAddChild.addEventListener('click',   addChild);
btnAddSibling.addEventListener('click', addSibling);
btnDeleteNode.addEventListener('click', deleteSelected);

// ─── Boot ─────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', loadMindmaps);
