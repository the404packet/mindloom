(function () {
  'use strict';

  /* ---------------- CONSTANTS ---------------- */
  var STORAGE_KEY = 'mindloom_state_v1';
  var SAVE_DEBOUNCE_MS = 400;
  var HISTORY_CAP = 30;
  var LEVEL_V_GAP = 120;
  var LEVEL_H_GAP = 190;
  var ZOOM_MIN = 0.15;
  var ZOOM_MAX = 3.5;

  /* ---------------- STATE ---------------- */
  var state = {
    folders: [],   // {id, name}
    maps: [],      // {id, name, folderId, rootId, nodes:{}, offsets:{}, layout, viewport:{pan,zoom}}
    activeMapId: null
  };

  var ui = {
    selectedIds: [],
    editingId: null,
    activeColorTool: null,
    searchMatches: [],
    searchIndex: -1,
    pan: { x: 0, y: 0 },
    zoom: 1,
    isPanning: false,
    panStart: null,
    isDraggingNode: false,
    dragMoved: false,
    dragNodeIds: [],
    dragStart: null,
    dragOrigPositions: null,
    isMarquee: false,
    marqueeStart: null,
    openFolders: {},
    linkTargetNodeId: null,
    deleteTargetNodeId: null,
    draggedMapId: null,
    expandedNodes: new Set(),
    pendingNewNodeId: null,
  };

  var history = { stack: [], index: -1 };
  var saveTimer = null;
  var COLOR_PRESETS = [
  '#f43f5e', '#ef4444', '#f97316', '#f59e0b', '#eab308', '#84cc16',
  '#22c55e', '#10b981', '#14b8a6', '#06b6d4', '#0ea5e9', '#3b82f6',
  '#6366f1', '#8b5cf6', '#a855f7', '#d946ef', '#ec4899', '#64748b'
];

// Backward compatibility: old saved maps use named colors.
var COLOR_NAME_TO_HEX = {
  red: '#ef4444', orange: '#f97316', green: '#22c55e', slate: '#64748b'
};

function resolveNodeColor(node) {
  if (!node || !node.color || node.color === 'default') { return null; }
  return COLOR_NAME_TO_HEX[node.color] || node.color;
}

  /* ---------------- UTIL ---------------- */
  function uid() {
    return 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  function $(id) { return document.getElementById(id); }
  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
  function deepClone(obj) { return JSON.parse(JSON.stringify(obj)); }
  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  /* ---------------- STORAGE ---------------- */
  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) { return null; }
      var parsed = JSON.parse(raw);
      if (!parsed || !parsed.maps) { return null; }
      return parsed;
    } catch (e) {
      console.warn('mindloom: failed to parse saved state, starting fresh.', e);
      return null;
    }
  }

  function persistNow() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('mindloom: failed to save state.', e);
    }
  }

  function scheduleSave() {
    if (saveTimer) { clearTimeout(saveTimer); }
    saveTimer = setTimeout(function () {
      saveTimer = null;
      persistNow();
    }, SAVE_DEBOUNCE_MS);
  }

  /* ---------------- MODEL ---------------- */
  function createNode(text, parentId) {
    return {
      id: uid(),
      text: text || '',
      parentId: parentId || null,
      children: [],
      collapsed: false,
      color: 'default',
      notes: '',
      linkedMapId: null
    };
  }

  function createMap(name, folderId) {
    var root = createNode(name || 'New Mind Map', null);
    var map = {
      id: uid(),
      name: name || 'New Mind Map',
      folderId: folderId || null,
      rootId: root.id,
      nodes: {},
      offsets: {},
      layout: 'star',
      viewport: { pan: { x: 0, y: 0 }, zoom: 1 }
    };
    map.nodes[root.id] = root;
    return map;
  }

  function getMap(id) {
    for (var i = 0; i < state.maps.length; i++) {
      if (state.maps[i].id === id) { return state.maps[i]; }
    }
    return null;
  }
  function getActiveMap() { return getMap(state.activeMapId); }

  function addChildNode(map, parentId, text) {
    var node = createNode(text || '', parentId);
    map.nodes[node.id] = node;
    var parent = map.nodes[parentId];
    if (parent) { parent.children.push(node.id); }
    return node;
  }

  function addSiblingNode(map, siblingId, text) {
    var sib = map.nodes[siblingId];
    if (!sib || !sib.parentId) {
      // root has no siblings; add as child instead
      return addChildNode(map, siblingId, text);
    }
    var node = createNode(text || '', sib.parentId);
    map.nodes[node.id] = node;
    var parent = map.nodes[sib.parentId];
    if (parent) {
      var idx = parent.children.indexOf(siblingId);
      parent.children.splice(idx + 1, 0, node.id);
    }
    return node;
  }

  function collectSubtreeIds(map, nodeId, out) {
    out = out || [];
    out.push(nodeId);
    var node = map.nodes[nodeId];
    if (node) {
      node.children.forEach(function (c) { collectSubtreeIds(map, c, out); });
    }
    return out;
  }

  function deleteNodeOrphanChildren(map, nodeId) {
    var node = map.nodes[nodeId];
    if (!node) { return; }
    var parentId = node.parentId;
    var parent = parentId ? map.nodes[parentId] : null;
    if (parent) {
      var idx = parent.children.indexOf(nodeId);
      var childIds = node.children.slice();
      var args = [idx, 1].concat(childIds);
      Array.prototype.splice.apply(parent.children, args);
      childIds.forEach(function (cid) {
        var c = map.nodes[cid];
        if (c) { c.parentId = parentId; }
      });
    } else {
      // deleting root with orphan option: promote first child as new root if exists
      if (node.children.length) {
        var newRootId = node.children[0];
        map.nodes[newRootId].parentId = null;
        node.children.slice(1).forEach(function (cid) {
          map.nodes[cid].parentId = newRootId;
          map.nodes[newRootId].children.push(cid);
        });
        map.rootId = newRootId;
      }
    }
    delete map.nodes[nodeId];
    delete map.offsets[nodeId];
  }

  function deleteNodeBranch(map, nodeId) {
    if (!map || map.rootId === nodeId) { return; } // NEVER allow root node deletion
    var node = map.nodes[nodeId];
    if (!node) { return; }
    var parentId = node.parentId;
    var parent = parentId ? map.nodes[parentId] : null;
    if (parent) {
      var idx = parent.children.indexOf(nodeId);
      if (idx > -1) { parent.children.splice(idx, 1); }
    }
    var ids = collectSubtreeIds(map, nodeId);
    ids.forEach(function (id) {
      delete map.nodes[id];
      delete map.offsets[id];
    });
  }

  /* ---------------- HISTORY (undo/redo) ---------------- */
  function snapshotMap(map) {
    return JSON.stringify({ rootId: map.rootId, nodes: map.nodes, offsets: map.offsets, layout: map.layout });
  }

  function pushHistory() {
    var map = getActiveMap();
    if (!map) { return; }
    var snap = snapshotMap(map);
    if (history.index >= 0 && history.stack[history.index] === snap) { return; }
    history.stack = history.stack.slice(0, history.index + 1);
    history.stack.push(snap);
    if (history.stack.length > HISTORY_CAP) { history.stack.shift(); }
    history.index = history.stack.length - 1;
  }

  function resetHistoryForActiveMap() {
    var map = getActiveMap();
    history.stack = map ? [snapshotMap(map)] : [];
    history.index = 0;
  }

  function applySnapshot(snap) {
    var map = getActiveMap();
    if (!map || !snap) { return; }
    var data = JSON.parse(snap);
    map.rootId = data.rootId;
    map.nodes = data.nodes;
    map.offsets = data.offsets;
    map.layout = data.layout;
  }

  function undo() {
    if (history.index <= 0) { return; }
    history.index--;
    applySnapshot(history.stack[history.index]);
    ui.selectedIds = [];
    renderAll();
    scheduleSave();
  }
  function redo() {
    if (history.index >= history.stack.length - 1) { return; }
    history.index++;
    applySnapshot(history.stack[history.index]);
    ui.selectedIds = [];
    renderAll();
    scheduleSave();
  }

  /* ---------------- LAYOUT ---------------- */
  var DEFAULT_NODE_W = 140;
  var DEFAULT_NODE_H = 46;
  var MIN_NODE_GAP = 28;

  function nodeSpan(map, id, axis) {
    var node = map.nodes[id];
    var size = node
      ? (axis === 'h' ? (node.width || DEFAULT_NODE_W) : (node.height || DEFAULT_NODE_H))
      : (axis === 'h' ? DEFAULT_NODE_W : DEFAULT_NODE_H);
    return size + MIN_NODE_GAP;
  }

  function subtreeSpan(map, id, axis) {
    var node = map.nodes[id];
    if (!node) { return nodeSpan(map, id, axis); }
    var own = nodeSpan(map, id, axis);
    if (node.collapsed || !node.children.length) { return own; }
    var sum = 0;
    node.children.forEach(function (cid) { sum += subtreeSpan(map, cid, axis); });
    return Math.max(own, sum);
  }

  function computeLayout(map) {
    var positions = {};
    if (!map.rootId || !map.nodes[map.rootId]) { return positions; }

    if (map.layout === 'down') {
      (function place(id, depth, xStart, xEnd) {
        var node = map.nodes[id];
        if (!node) { return; }
        positions[id] = { x: (xStart + xEnd) / 2, y: depth * LEVEL_V_GAP };
        if (node.collapsed || !node.children.length) { return; }
        var cursor = xStart;
        node.children.forEach(function (cid) {
          var w = subtreeSpan(map, cid, 'h');
          place(cid, depth + 1, cursor, cursor + w);
          cursor += w;
        });
      })(map.rootId, 0, -subtreeSpan(map, map.rootId, 'h') / 2, subtreeSpan(map, map.rootId, 'h') / 2);
    } else if (map.layout === 'right') {
      (function place(id, depth, yStart, yEnd) {
        var node = map.nodes[id];
        if (!node) { return; }
        positions[id] = { x: depth * LEVEL_H_GAP, y: (yStart + yEnd) / 2 };
        if (node.collapsed || !node.children.length) { return; }
        var cursor = yStart;
        node.children.forEach(function (cid) {
          var h = subtreeSpan(map, cid, 'v');
          place(cid, depth + 1, cursor, cursor + h);
          cursor += h;
        });
      })(map.rootId, 0, -subtreeSpan(map, map.rootId, 'v') / 2, subtreeSpan(map, map.rootId, 'v') / 2);
    } else {
      // star
      positions[map.rootId] = { x: 0, y: 0 };
      var rootNode = map.nodes[map.rootId];
      var leftKids = [], rightKids = [];
      rootNode.children.forEach(function (c, i) {
        (i % 2 === 0 ? rightKids : leftKids).push(c);
      });

      function placeBranch(id, depth, yStart, yEnd, sign) {
        var node = map.nodes[id];
        if (!node) { return; }
        positions[id] = { x: sign * depth * LEVEL_H_GAP, y: (yStart + yEnd) / 2 };
        if (node.collapsed || !node.children.length) { return; }
        var cursor = yStart;
        node.children.forEach(function (cid) {
          var h = subtreeSpan(map, cid, 'v');
          placeBranch(cid, depth + 1, cursor, cursor + h, sign);
          cursor += h;
        });
      }
      function layoutSide(kids, sign) {
        var heights = kids.map(function (c) { return subtreeSpan(map, c, 'v'); });
        var total = heights.reduce(function (a, b) { return a + b; }, 0);
        var cursor = -total / 2;
        kids.forEach(function (c, i) {
          placeBranch(c, 1, cursor, cursor + heights[i], sign);
          cursor += heights[i];
        });
      }
      layoutSide(rightKids, 1);
      layoutSide(leftKids, -1);
    }

    // apply manual per-node offsets
    Object.keys(map.offsets || {}).forEach(function (id) {
      if (positions[id]) {
        positions[id].x += map.offsets[id].dx;
        positions[id].y += map.offsets[id].dy;
      }
    });
    return positions;
  }

  function visibleNodeIds(map) {
    var out = [];
    if (!map.rootId) { return out; }
    (function walk(id) {
      var node = map.nodes[id];
      if (!node) { return; }
      out.push(id);
      if (!node.collapsed) { node.children.forEach(walk); }
    })(map.rootId);
    return out;
  }

  /* ---------------- RENDERING ---------------- */
  var els = {};
  function cacheEls() {
    els.sidebar = $('sidebar');
    els.folderList = $('folderList');
    els.mapTitle = $('mapTitle');
    els.canvasViewport = $('canvasViewport');
    els.canvasWorld = $('canvasWorld');
    els.nodesLayer = $('nodesLayer');
    els.connectionsLayer = $('connectionsLayer');
    els.marqueeBox = $('marqueeBox');
    els.toolbar = $('toolbar');
    els.layoutSelect = $('layoutSelect');
    els.notesDrawer = $('notesDrawer');
    els.notesTitleInput = $('notesTitleInput');
    els.notesTextarea = $('notesTextarea');
    els.notesPreview = $('notesPreview');
    els.searchInput = $('searchInput');
    els.searchCount = $('searchCount');
    els.linkModal = $('linkModal');
    els.linkMapList = $('linkMapList');
    els.deleteModal = $('deleteModal');
    els.folderModal = $('folderModal');
    els.folderNameInput = $('folderNameInput');
    els.colorPopover = $('colorPopover');
    els.colorGrid = $('colorGrid');
    els.colorCustomInput = $('colorCustomInput');
  }

  function renderAll() {
    renderSidebar();
    renderTopbar();
    renderCanvas();
    updateToolbarState();
  }

  var pendingFolderParentId = null;

function renderSidebar() {
  if (!els.folderList) { return; }
  els.folderList.innerHTML = '';

  var topLevel = state.folders.filter(function (f) { return !f.parentId; });
  topLevel.forEach(function (f) {
    els.folderList.appendChild(buildFolderNode(f, 0));
  });
  els.folderList.appendChild(buildUnfiledNode());

  if (window.lucide) {
    lucide.createIcons({ attrs: { width: 13, height: 13, 'stroke-width': 2 } });
  }
}

function buildFolderNode(folder, depth) {
  var groupEl = document.createElement('div');
  groupEl.className = 'folder-group' + (depth > 0 ? ' nested' : '');

  var isOpen = ui.openFolders[folder.id] !== false;
  var head = document.createElement('div');
  head.className = 'folder-head' + (isOpen ? ' open' : '');
  head.style.paddingLeft = (8 + depth * 4) + 'px';

  head.innerHTML =
  '<span class="chevron">▶</span>' +
  '<span class="folder-name-label">' + escapeHtml(folder.name) + '</span>' +
  '<span class="folder-head-actions">' +
    '<span class="item-add-icon" data-action="add-folder" title="New subfolder"><i data-lucide="folder-plus"></i></span>' +
    '<span class="item-add-icon" data-action="add-map" title="New map here"><i data-lucide="file-plus"></i></span>' +
    '<span class="item-add-icon" data-action="download" title="Download folder as ZIP"><i data-lucide="download"></i></span>' +
    '<span class="item-rename-icon" data-action="rename" title="Rename folder"><i data-lucide="pencil"></i></span>' +
    '<span class="folder-del" data-action="delete" title="Delete folder"><i data-lucide="x"></i></span>' +
  '</span>';

  head.addEventListener('click', function (e) {
    var action = e.target.closest('[data-action]');
    if (action) {
      e.stopPropagation();
      var act = action.dataset.action;
      if (act === 'add-folder') {
        pendingFolderParentId = folder.id;
        var t = $('folderModalTitle'); if (t) { t.textContent = 'New Subfolder'; }
        if (els.folderNameInput) { els.folderNameInput.value = ''; }
        showModal('folderModal');
        setTimeout(function () { if (els.folderNameInput) { els.folderNameInput.focus(); } }, 0);
      } else if (act === 'add-map') {
        quickCreateMapInFolder(folder.id);
      } else if (act === 'rename') {
        renameFolder(folder);
      } else if (act === 'delete') {
        deleteFolder(folder.id);
      } else if (act === 'download') {
        exportFolderAsZip(folder);
      }
      return;
    }
    ui.openFolders[folder.id] = !(ui.openFolders[folder.id] !== false);
    renderSidebar();
  });

  head.addEventListener('dragover', function (e) { e.preventDefault(); head.classList.add('drag-over'); });
  head.addEventListener('dragleave', function () { head.classList.remove('drag-over'); });
  head.addEventListener('drop', function (e) {
    e.preventDefault();
    head.classList.remove('drag-over');
    if (ui.draggedMapId) { moveMapToFolder(ui.draggedMapId, folder.id); }
  });

  groupEl.appendChild(head);

  if (isOpen) {
    var childFolders = state.folders.filter(function (f) { return f.parentId === folder.id; });
    childFolders.forEach(function (cf) {
      groupEl.appendChild(buildFolderNode(cf, depth + 1));
    });

    var mapsWrap = document.createElement('div');
    mapsWrap.className = 'folder-maps mindmaps-list';
    mapsWrap.style.paddingLeft = (depth * 4) + 'px';
    var mapsInFolder = state.maps.filter(function (m) { return m.folderId === folder.id; });
    mapsInFolder.forEach(function (m) { mapsWrap.appendChild(buildMapItem(m)); });
    groupEl.appendChild(mapsWrap);
  }

  return groupEl;
}

function buildUnfiledNode() {
  var groupEl = document.createElement('div');
  groupEl.className = 'folder-group';

  var isOpen = ui.openFolders['__unfiled__'] !== false;
  var head = document.createElement('div');
  head.className = 'folder-head' + (isOpen ? ' open' : '');
  head.innerHTML =
    '<span class="chevron">▶</span>' +
    '<span class="folder-name-label">Unfiled</span>' +
    '<span class="folder-head-actions">' +
      '<span class="item-add-icon" data-action="add-folder" title="New folder"><i data-lucide="folder-plus"></i></span>' +
      '<span class="item-add-icon" data-action="add-map" title="New map here"><i data-lucide="file-plus"></i></span>' +
      '<span class="item-add-icon" data-action="download" title="Download Unfiled as ZIP"><i data-lucide="download"></i></span>' +
    '</span>';

  head.addEventListener('click', function (e) {
    var action = e.target.closest('[data-action]');
    if (action) {
      e.stopPropagation();
      var act = action.dataset.action;
      if (act === 'add-folder') {
        pendingFolderParentId = null;
        var t = $('folderModalTitle'); if (t) { t.textContent = 'New Folder'; }
        if (els.folderNameInput) { els.folderNameInput.value = ''; }
        showModal('folderModal');
        setTimeout(function () { if (els.folderNameInput) { els.folderNameInput.focus(); } }, 0);
      } else if (act === 'add-map') {
        quickCreateMapInFolder(null);
      }  else if (act === 'download') {
        exportUnfiledAsZip();
      }
      return;
    }
    ui.openFolders['__unfiled__'] = !(ui.openFolders['__unfiled__'] !== false);
    renderSidebar();
  });

  head.addEventListener('dragover', function (e) { e.preventDefault(); head.classList.add('drag-over'); });
  head.addEventListener('dragleave', function () { head.classList.remove('drag-over'); });
  head.addEventListener('drop', function (e) {
    e.preventDefault();
    head.classList.remove('drag-over');
    if (ui.draggedMapId) { moveMapToFolder(ui.draggedMapId, null); }
  });

  groupEl.appendChild(head);

  if (isOpen) {
    var mapsWrap = document.createElement('div');
    mapsWrap.className = 'folder-maps mindmaps-list';
    var mapsInFolder = state.maps.filter(function (m) { return !m.folderId; });
    mapsInFolder.forEach(function (m) { mapsWrap.appendChild(buildMapItem(m)); });
    groupEl.appendChild(mapsWrap);
  }

  return groupEl;
}

function buildMapItem(m) {
  var item = document.createElement('div');
  item.className = 'map-item' + (m.id === state.activeMapId ? ' active' : '');
  item.draggable = true;
  item.dataset.mapId = m.id;
  item.innerHTML =
    '<span class="map-name-label">' + escapeHtml(m.name) + '</span>' +
    '<span class="item-rename-icon" title="Rename map"><i data-lucide="pencil"></i></span>' +
    '<span class="map-del" title="Delete map"><i data-lucide="x"></i></span>';
  item.addEventListener('click', function (e) {
    if (e.target.closest('.map-del') || e.target.closest('.item-rename-icon')) { return; }
    switchToMap(m.id);
  });
  item.querySelector('.item-rename-icon').addEventListener('click', function (e) {
    e.stopPropagation();
    renameMap(m);
  });
  item.querySelector('.map-del').addEventListener('click', function (e) {
    e.stopPropagation();
    deleteMap(m.id);
  });
  item.addEventListener('dragstart', function () { ui.draggedMapId = m.id; });
  item.addEventListener('dragend', function () { ui.draggedMapId = null; });
  return item;
}

function quickCreateMapInFolder(folderId) {
  var map = createMap('New Mind Map', folderId);
  state.maps.push(map);
  state.activeMapId = map.id;
  if (folderId) { ui.openFolders[folderId] = true; }
  persistNow();
  ui.selectedIds = [];
  ui.pan = { x: 0, y: 0 };
  ui.zoom = 1;
  resetHistoryForActiveMap();
  centerOnRoot();
  renderAll();
  renameMap(map); // immediately prompt for a real name
}

  function renderTopbar() {
    var map = getActiveMap();
    if (els.mapTitle) { els.mapTitle.textContent = map ? map.name : 'No map'; }
    if (els.layoutSelect && map) { els.layoutSelect.value = map.layout; }
  }

  function levelOf(map, nodeId) {
    var depth = 0;
    var node = map.nodes[nodeId];
    while (node && node.parentId) {
      depth++;
      node = map.nodes[node.parentId];
    }
    return depth;
  }

  var lastPositions = {};

  function renderCanvas() {
    var map = getActiveMap();
    if (!els.nodesLayer || !els.connectionsLayer) { return; }
    els.nodesLayer.innerHTML = '';
    els.connectionsLayer.innerHTML = '';
    if (!map || !map.rootId) { return; }

    var positions = computeLayout(map);
    lastPositions = positions;
    var visible = visibleNodeIds(map);
    var visibleSet = {};
    visible.forEach(function (id) { visibleSet[id] = true; });

    // ---------- connections ----------
    var svgParts = [];
    visible.forEach(function (id) {
      var node = map.nodes[id];
      if (!node || !node.parentId) { return; }
      if (!visibleSet[node.parentId]) { return; }
      var p1 = positions[node.parentId], p2 = positions[id];
      if (!p1 || !p2) { return; }
      var lvl = levelOf(map, id);
      var strokeW = lvl === 1 ? 2.6 : (lvl === 2 ? 1.8 : 1.3);
      var dash = lvl >= 3 ? ' stroke-dasharray="5,4"' : '';
      var dx = p2.x - p1.x;
      var c1x, c1y, c2x, c2y;
      if (map.layout === 'down') {
        c1x = p1.x; c1y = p1.y + (p2.y - p1.y) * 0.5;
        c2x = p2.x; c2y = p1.y + (p2.y - p1.y) * 0.5;
      } else {
        c1x = p1.x + dx * 0.5; c1y = p1.y;
        c2x = p1.x + dx * 0.5; c2y = p2.y;
      }
      var d = 'M ' + p1.x + ' ' + p1.y + ' C ' + c1x + ' ' + c1y + ', ' + c2x + ' ' + c2y + ', ' + p2.x + ' ' + p2.y;
      svgParts.push('<path d="' + d + '" fill="none" stroke="var(--accent)" stroke-opacity="0.55" stroke-width="' + strokeW + '"' + dash + '/>');
    });
    els.connectionsLayer.innerHTML = svgParts.join('');

    // ---------- nodes ----------
    var CLAMP_THRESHOLD = 140;

    visible.forEach(function (id) {
      var node = map.nodes[id];
      var pos = positions[id];
      if (!node || !pos) { return; }
      var lvl = levelOf(map, id);
      var levelClamped = Math.min(lvl, 4);

      var el = document.createElement('div');
      el.className = 'mm-node level-' + levelClamped + (node.isCode ? ' code-node' : '');
      el.dataset.id = id;
      el.style.left = pos.x + 'px';
      el.style.top = pos.y + 'px';
      var hex = resolveNodeColor(node);
      if (hex) {
        el.dataset.color = '1';
        el.style.setProperty('--node-color', hex);
      }
      if (node.linkedMapId) { el.classList.add('linked'); }
      if (ui.selectedIds.indexOf(id) > -1) { el.classList.add('selected'); }
      if (ui.searchMatches.indexOf(id) > -1) { el.classList.add('match-pulse'); }

      if (node.notes && node.notes.trim()) {
        var notesDot = document.createElement('span');
        notesDot.className = 'node-notes-indicator';
        notesDot.title = 'This node has notes';
        el.appendChild(notesDot);
      }

      if (node.width) { el.style.width = node.width + 'px'; }
      if (node.height) { el.style.height = node.height + 'px'; }

      if (ui.editingId === id && !node.isCode) {
        // ---------- EDIT MODE (plain text nodes only; code nodes use the modal) ----------
        var ta = document.createElement('textarea');
        ta.className = 'node-edit-input';
        ta.value = node.text;
        ta.rows = 1;
        el.appendChild(ta);
        els.nodesLayer.appendChild(el);
        setTimeout(function () {
          ta.focus();
          ta.select();
          autoGrow(ta);
        }, 0);
        ta.addEventListener('input', function () { autoGrow(ta); });
        ta.addEventListener('keydown', function (e) {
          e.stopPropagation();
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            commitEdit(id, ta.value);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            cancelEdit();
          }
        });
        ta.addEventListener('blur', function () {
          if (ui.editingId === id) { commitEdit(id, ta.value); }
        });

      } else {
        // ---------- DISPLAY MODE ----------
        var textSpan = document.createElement('span');

        if (node.isCode) {
          var badge = document.createElement('span');
          badge.className = 'code-node-badge';
          badge.textContent = '</> Code';
          el.appendChild(badge);

          textSpan.className = 'node-text';
          textSpan.textContent = node.text || '// empty';
          el.appendChild(textSpan);
          els.nodesLayer.appendChild(el);

          var viewBtn = document.createElement('span');
          viewBtn.className = 'node-expand-btn';
          viewBtn.textContent = 'View full code';
          viewBtn.addEventListener('mousedown', function (e) { e.stopPropagation(); });
          viewBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            openCodeModal(id);
          });
          el.appendChild(viewBtn);

        } else {
          var isLong = (node.text || '').length > CLAMP_THRESHOLD;
          var isExpanded = ui.expandedNodes.has(id);

          textSpan.className = 'node-text' + (isLong && !isExpanded ? ' clamped' : '');
          textSpan.textContent = node.text || '(untitled)';
          el.appendChild(textSpan);
          els.nodesLayer.appendChild(el);

          if (isLong) {
            var expandBtn = document.createElement('span');
            expandBtn.className = 'node-expand-btn';
            expandBtn.textContent = isExpanded ? 'Show less' : 'Show more';
            expandBtn.addEventListener('mousedown', function (e) { e.stopPropagation(); });
            expandBtn.addEventListener('click', function (e) {
              e.stopPropagation();
              if (ui.expandedNodes.has(id)) { ui.expandedNodes.delete(id); }
              else { ui.expandedNodes.add(id); }
              renderCanvas();
            });
            el.appendChild(expandBtn);
          }
        }
      }

      // ---------- collapse toggle ----------
      if (node.children.length && ui.editingId !== id) {
        var toggle = document.createElement('div');
        toggle.className = 'node-toggle';
        toggle.textContent = node.collapsed ? '+' : '\u2212';
        toggle.title = node.collapsed ? 'Expand Subtree' : 'Collapse Subtree';
        toggle.addEventListener('mousedown', function (e) { e.stopPropagation(); });
        toggle.addEventListener('click', function (e) {
          e.stopPropagation();
          node.collapsed = !node.collapsed;
          pushHistory();
          renderCanvas();
          scheduleSave();
        });
        el.appendChild(toggle);
      }

      // ---------- resize handle ----------
      if (ui.editingId !== id) {
        var handle = document.createElement('div');
        handle.className = 'node-resize-handle';
        handle.addEventListener('mousedown', function (e) {
          e.stopPropagation();
          e.preventDefault();
          startNodeResize(id, el, e);
        });
        el.appendChild(handle);
      }
    });

    applyTransform();
  }

  function autoGrow(ta) {
    ta.style.height = 'auto';
    ta.style.height = ta.scrollHeight + 'px';
  }

  function applyTransform() {
    if (!els.canvasWorld) { return; }
    els.canvasWorld.style.transform =
      'translate(' + ui.pan.x + 'px, ' + ui.pan.y + 'px) scale(' + ui.zoom + ')';
  }

  function updateToolbarState() {
    var hasSel = ui.selectedIds.length > 0;
    ['tbAddSub', 'tbAddSibling', 'tbNotes', 'tbLink', 'tbDelete', 'tbRename', 'tbCode'].forEach(function (id) {
      var b = $(id);
      if (b) { b.disabled = !hasSel; b.style.opacity = hasSel ? '1' : '0.4'; }
    });
    var undoBtn = $('undoBtn'), redoBtn = $('redoBtn');
    if (undoBtn) { undoBtn.style.opacity = history.index > 0 ? '1' : '0.4'; }
    if (redoBtn) { redoBtn.style.opacity = history.index < history.stack.length - 1 ? '1' : '0.4'; }
  }

  /* ---------------- SELECTION ---------------- */
  function selectOnly(id) {
    // Already the sole selection and nothing else to reset → skip
    if (ui.selectedIds.length === 1 && ui.selectedIds[0] === id && ui.expandedNodes.size === 0) {
      return;
    }
    ui.expandedNodes.clear();
    ui.selectedIds = id ? [id] : [];
    renderCanvas();
    updateToolbarState();
  }
  function toggleSelect(id) {
    ui.expandedNodes.clear();
    var idx = ui.selectedIds.indexOf(id);
    if (idx > -1) { ui.selectedIds.splice(idx, 1); } else { ui.selectedIds.push(id); }
    renderCanvas(); updateToolbarState();
  }

  /* ---------------- EDITING ---------------- */
  function startEdit(id) {
    var map = getActiveMap();
    var node = map && map.nodes[id];
    if (node && node.isCode) { openCodeModal(id); return; }
    ui.editingId = id;
    renderCanvas();
  }
  function commitEdit(id, text) {
    var map = getActiveMap();
    if (!map || !map.nodes[id]) { ui.editingId = null; return; }
    map.nodes[id].text = text.trim();
    ui.editingId = null;
    ui.pendingNewNodeId = null;       // ← clear the flag
    pushHistory();                    // ← the only push for the whole add+type action
    renderCanvas();
    scheduleSave();
  }

  function cancelEdit() {
    var map = getActiveMap();
    // If we were editing a freshly-created node, remove it so Escape doesn't
    // leave an orphan empty node behind.
    if (ui.pendingNewNodeId && map && map.nodes[ui.pendingNewNodeId]) {
      var n = map.nodes[ui.pendingNewNodeId];
      if (n.id !== map.rootId) {
        deleteNodeBranch(map, n.id);
        ui.selectedIds = ui.selectedIds.filter(function (x) { return x !== n.id; });
      }
    }
    ui.pendingNewNodeId = null;
    ui.editingId = null;
    renderCanvas();
    updateToolbarState();
    scheduleSave();
  }

  /* ---------------- ACTIONS ---------------- */
  function addSubtopicAction() {
    var map = getActiveMap();
    if (!map || !ui.selectedIds.length) { return; }
    var parentId = ui.selectedIds[ui.selectedIds.length - 1];
    if (map.nodes[parentId] && map.nodes[parentId].collapsed) { map.nodes[parentId].collapsed = false; }
    var node = addChildNode(map, parentId, '');
    ui.selectedIds = [node.id];
    ui.pendingNewNodeId = node.id;    // ← track so commitEdit pushes history once
    renderCanvas();
    startEdit(node.id);
    scheduleSave();
    // NOTE: no pushHistory() here — commitEdit will push the single history entry
  }
  function addSiblingAction() {
    var map = getActiveMap();
    if (!map || !ui.selectedIds.length) { return; }
    var refId = ui.selectedIds[ui.selectedIds.length - 1];
    var node = addSiblingNode(map, refId, '');
    ui.selectedIds = [node.id];
    ui.pendingNewNodeId = node.id;    // ← track
    renderCanvas();
    startEdit(node.id);
    scheduleSave();
    // NOTE: no pushHistory() here either
  }
  function deleteAction() {
    var map = getActiveMap();
    if (!map || !ui.selectedIds.length) { return; }
    // Filter out root node so it can never be deleted
    ui.selectedIds = ui.selectedIds.filter(function (id) { return id !== map.rootId; });
    if (!ui.selectedIds.length) { return; }

    var hasChildrenAny = ui.selectedIds.some(function (id) {
      var n = map.nodes[id];
      return n && n.children.length > 0;
    });
    if (hasChildrenAny && ui.selectedIds.length === 1) {
      ui.deleteTargetNodeId = ui.selectedIds[0];
      showModal('deleteModal');
      return;
    }
    ui.selectedIds.forEach(function (id) {
      if (map.nodes[id]) { deleteNodeBranch(map, id); }
    });
    ui.selectedIds = [];
    pushHistory();
    renderCanvas();
    scheduleSave();
  }

  function applyColorToSelection(color) {
    var map = getActiveMap();
    if (!map || !ui.selectedIds.length) { return; }
    ui.selectedIds.forEach(function (id) {
      if (map.nodes[id]) { map.nodes[id].color = color; }
    });
    pushHistory();
    renderCanvas();
    scheduleSave();
  }

  /* ---------------- FOLDERS / MAPS MGMT ---------------- */
  function createFolder(name, parentId) {
    state.folders.push({ id: uid(), name: name, parentId: parentId || null });
    renderSidebar();
    scheduleSave();
  }
  function deleteFolder(id) {
    if (!confirm('Delete this folder? Its maps and subfolders will move up one level.')) { return; }
    var folder = state.folders.find(function (f) { return f.id === id; });
    var upTo = folder ? folder.parentId : null;

    state.maps.forEach(function (m) { if (m.folderId === id) { m.folderId = upTo; } });
    state.folders.forEach(function (f) { if (f.parentId === id) { f.parentId = upTo; } });
    state.folders = state.folders.filter(function (f) { return f.id !== id; });

    renderSidebar();
    scheduleSave();
  }
  function moveMapToFolder(mapId, folderId) {
    var m = getMap(mapId);
    if (m) { m.folderId = folderId; }
    renderSidebar();
    scheduleSave();
  }

  function openNewMapModal() {
    var folderSelect = $('newMapFolderSelect');
    if (folderSelect) {
      folderSelect.innerHTML = '<option value="">Unfiled</option>';
      state.folders.forEach(function (f) {
        var opt = document.createElement('option');
        opt.value = f.id;
        opt.textContent = f.name;
        folderSelect.appendChild(opt);
      });
    }
    var nameInput = $('newMapNameInput');
    if (nameInput) { nameInput.value = 'Map ' + (state.maps.length + 1); }
    showModal('newMapModal');
  }

  function createMapWithDetails() {
    var nameInput = $('newMapNameInput');
    var folderSelect = $('newMapFolderSelect');
    var layoutSelect = $('newMapLayoutSelect');

    var name = nameInput ? nameInput.value.trim() : '';
    var folderId = folderSelect ? folderSelect.value : null;
    var layout = layoutSelect ? layoutSelect.value : 'star';

    var map = createMap(name || 'New Mind Map', folderId || null);
    map.layout = layout || 'star';
    state.maps.push(map);
    state.activeMapId = map.id;
    persistNow();
    ui.selectedIds = [];
    ui.pan = { x: 0, y: 0 };
    ui.zoom = 1;
    resetHistoryForActiveMap();
    centerOnRoot();
    renderAll();
    hideModal('newMapModal');
  }

  function renameFolder(folder) {
    if (!folder) { return; }
    var title = $('renameModalTitle');
    var input = $('renameInput');
    var saveBtn = $('renameSaveBtn');
    var cancelBtn = $('renameCancelBtn');
    if (title) { title.textContent = 'Rename Folder'; }
    if (input) { input.value = folder.name; }
    showModal('renameModal');
    setTimeout(function () { if (input) { input.focus(); input.select(); } }, 0);

    function onSave() {
      var name = input ? input.value.trim() : '';
      if (name) {
        folder.name = name;
        renderSidebar();
        scheduleSave();
      }
      cleanup();
    }
    function cleanup() {
      if (saveBtn) { saveBtn.removeEventListener('click', onSave); }
      if (cancelBtn) { cancelBtn.removeEventListener('click', cleanup); }
      hideModal('renameModal');
    }
    if (saveBtn) { saveBtn.addEventListener('click', onSave); }
    if (cancelBtn) { cancelBtn.addEventListener('click', cleanup); }
  }

  function renameMap(map) {
    if (!map) { return; }
    var title = $('renameModalTitle');
    var input = $('renameInput');
    var saveBtn = $('renameSaveBtn');
    var cancelBtn = $('renameCancelBtn');
    if (title) { title.textContent = 'Rename Mind Map'; }
    if (input) { input.value = map.name; }
    showModal('renameModal');
    setTimeout(function () { if (input) { input.focus(); input.select(); } }, 0);

    function onSave() {
      var name = input ? input.value.trim() : '';
      if (name) {
        map.name = name;
        var root = map.nodes[map.rootId];
        if (root) { root.text = name; }
        renderAll();
        scheduleSave();
      }
      cleanup();
    }
    function cleanup() {
      if (saveBtn) { saveBtn.removeEventListener('click', onSave); }
      if (cancelBtn) { cancelBtn.removeEventListener('click', cleanup); }
      hideModal('renameModal');
    }
    if (saveBtn) { saveBtn.addEventListener('click', onSave); }
    if (cancelBtn) { cancelBtn.addEventListener('click', cleanup); }
  }

  function switchToMap(id) {
    var map = getMap(id);
    if (!map) { return; }
    state.activeMapId = id;
    ui.selectedIds = [];
    ui.editingId = null;
    ui.pan = map.viewport ? map.viewport.pan : { x: 0, y: 0 };
    ui.zoom = map.viewport ? map.viewport.zoom : 1;
    resetHistoryForActiveMap();
    renderAll();
    scheduleSave();
  }

  function deleteMap(id) {
    if (state.maps.length <= 1) {
      alert('At least one mind map must exist.');
      return;
    }
    if (!confirm('Delete this mind map? This cannot be undone.')) { return; }
    state.maps = state.maps.filter(function (m) { return m.id !== id; });
    if (state.activeMapId === id) {
      state.activeMapId = state.maps[0].id;
      resetHistoryForActiveMap();
    }
    renderAll();
    scheduleSave();
  }

  function centerOnRoot() {
    var viewport = els.canvasViewport;
    if (!viewport) { return; }
    var rect = viewport.getBoundingClientRect();
    ui.pan.x = rect.width / 2;
    ui.pan.y = rect.height / 2;
    ui.zoom = 1;
    applyTransform();
  }

  /* ---------------- PAN / ZOOM ---------------- */
  function screenToWorld(clientX, clientY) {
    var rect = els.canvasViewport.getBoundingClientRect();
    var x = (clientX - rect.left - ui.pan.x) / ui.zoom;
    var y = (clientY - rect.top - ui.pan.y) / ui.zoom;
    return { x: x, y: y };
  }

  function setupCanvasInteraction() {
    var viewport = els.canvasViewport;
    if (!viewport) { return; }

    viewport.addEventListener('mousedown', function (e) {
      var nodeEl = e.target.closest ? e.target.closest('.mm-node') : null;
      if (nodeEl) { return; } // handled by node listener
      if (e.target !== viewport && e.target !== els.canvasWorld && e.target.id !== 'nodesLayer' && e.target.id !== 'connectionsLayer') { return; }

      if (e.shiftKey) {
        ui.isMarquee = true;
        var rect = viewport.getBoundingClientRect();
        ui.marqueeStart = { x: e.clientX - rect.left, y: e.clientY - rect.top };
        if (els.marqueeBox) {
          els.marqueeBox.hidden = false;
          els.marqueeBox.style.left = ui.marqueeStart.x + 'px';
          els.marqueeBox.style.top = ui.marqueeStart.y + 'px';
          els.marqueeBox.style.width = '0px';
          els.marqueeBox.style.height = '0px';
        }
      } else {
        ui.isPanning = true;
        ui.panStart = { x: e.clientX, y: e.clientY, panX: ui.pan.x, panY: ui.pan.y };
        viewport.classList.add('panning');
        if (!e.ctrlKey && !e.metaKey) { ui.selectedIds = []; ui.expandedNodes.clear(); renderCanvas(); updateToolbarState(); }
      }
    });

    window.addEventListener('mousemove', function (e) {
      if (ui.isPanning && ui.panStart) {
        ui.pan.x = ui.panStart.panX + (e.clientX - ui.panStart.x);
        ui.pan.y = ui.panStart.panY + (e.clientY - ui.panStart.y);
        applyTransform();
      } else if (ui.isMarquee && ui.marqueeStart) {
        var rect = viewport.getBoundingClientRect();
        var cur = { x: e.clientX - rect.left, y: e.clientY - rect.top };
        var x = Math.min(cur.x, ui.marqueeStart.x);
        var y = Math.min(cur.y, ui.marqueeStart.y);
        var w = Math.abs(cur.x - ui.marqueeStart.x);
        var h = Math.abs(cur.y - ui.marqueeStart.y);
        if (els.marqueeBox) {
          els.marqueeBox.style.left = x + 'px';
          els.marqueeBox.style.top = y + 'px';
          els.marqueeBox.style.width = w + 'px';
          els.marqueeBox.style.height = h + 'px';
        }
        ui._marqueeCurrent = { x: x, y: y, w: w, h: h };
      } else if (ui.isDraggingNode && ui.dragStart) {
        var dxScreen = e.clientX - ui.dragStart.x;
        var dyScreen = e.clientY - ui.dragStart.y;
        if (Math.abs(dxScreen) > 3 || Math.abs(dyScreen) > 3) { ui.dragMoved = true; }
        var dxWorld = dxScreen / ui.zoom;
        var dyWorld = dyScreen / ui.zoom;
        var map = getActiveMap();
        if (map && ui.dragMoved) {
          ui.dragNodeIds.forEach(function (id) {
            var orig = ui.dragOrigPositions[id];
            if (!orig) { return; }
            var base = orig.basePos;
            map.offsets[id] = { dx: (orig.offset.dx + dxWorld), dy: (orig.offset.dy + dyWorld) };
          });
          renderCanvas();
        }
      }
    });

    window.addEventListener('mouseup', function (e) {
      if (ui.isPanning) {
        ui.isPanning = false;
        viewport.classList.remove('panning');
      }
      if (ui.isMarquee) {
        ui.isMarquee = false;
        if (els.marqueeBox) { els.marqueeBox.hidden = true; }
        var box = ui._marqueeCurrent;
        if (box && (box.w > 3 || box.h > 3)) {
          selectNodesInMarquee(box);
        }
        ui._marqueeCurrent = null;
      }
      if (ui.isDraggingNode) {
        ui.isDraggingNode = false;
        if (ui.dragMoved) {
          pushHistory();
          scheduleSave();
        }
        ui.dragMoved = false;
        ui.dragNodeIds = [];
        ui.dragOrigPositions = null;
      }
    });

    viewport.addEventListener('wheel', function (e) {
      e.preventDefault();
      var rect = viewport.getBoundingClientRect();
      var mx = e.clientX - rect.left, my = e.clientY - rect.top;
      var worldX = (mx - ui.pan.x) / ui.zoom;
      var worldY = (my - ui.pan.y) / ui.zoom;
      var delta = -e.deltaY * 0.0015;
      var newZoom = clamp(ui.zoom * (1 + delta), ZOOM_MIN, ZOOM_MAX);
      ui.pan.x = mx - worldX * newZoom;
      ui.pan.y = my - worldY * newZoom;
      ui.zoom = newZoom;
      applyTransform();
      persistViewport();
    }, { passive: false });

    viewport.addEventListener('dblclick', function (e) {
      var nodeEl = e.target.closest ? e.target.closest('.mm-node') : null;
      if (nodeEl) { return; }
      centerOnRoot();
      persistViewport();
    });
  }

  function persistViewport() {
    var map = getActiveMap();
    if (!map) { return; }
    map.viewport = { pan: { x: ui.pan.x, y: ui.pan.y }, zoom: ui.zoom };
    scheduleSave();
  }

  function selectNodesInMarquee(box) {
    var map = getActiveMap();
    if (!map) { return; }
    var rect = els.canvasViewport.getBoundingClientRect();
    var visible = visibleNodeIds(map);
    var selected = [];
    visible.forEach(function (id) {
      var nodeEl = els.nodesLayer.querySelector('.mm-node[data-id="' + id + '"]');
      if (!nodeEl) { return; }
      var r = nodeEl.getBoundingClientRect();
      var nx = r.left - rect.left, ny = r.top - rect.top;
      var overlap = !(nx > box.x + box.w || nx + r.width < box.x || ny > box.y + box.h || ny + r.height < box.y);
      if (overlap) { selected.push(id); }
    });
    ui.selectedIds = selected;
    ui.expandedNodes.clear();
    renderCanvas();
    updateToolbarState();
  }

  function startNodeResize(id, el, e) {
    var map = getActiveMap();
    var node = map && map.nodes[id];
    if (!node) { return; }

    var startX = e.clientX, startY = e.clientY;
    var startW = el.offsetWidth, startH = el.offsetHeight;

    function onMove(ev) {
      var dw = (ev.clientX - startX) / ui.zoom;
      var dh = (ev.clientY - startY) / ui.zoom;
      node.width = Math.round(Math.max(90, startW + dw));
      node.height = Math.round(Math.max(40, startH + dh));
      el.style.width = node.width + 'px';
      el.style.height = node.height + 'px';
    }
    function onUp() {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      pushHistory();
      renderCanvas();   // re-layout so spacing/connections account for the new size
      scheduleSave();
    }
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }
  /* ---------------- NODE INTERACTION ---------------- */
  function setupNodeInteraction() {
    els.nodesLayer.addEventListener('mousedown', function (e) {
      var nodeEl = e.target.closest ? e.target.closest('.mm-node') : null;
      if (!nodeEl) { return; }
      if (e.target.classList.contains('node-edit-input')) { return; }
      e.stopPropagation();
      var id = nodeEl.dataset.id;
      var map = getActiveMap();
      if (!map) { return; }

      ui.isDraggingNode = true;
      ui.dragMoved = false;
      ui.dragStart = { x: e.clientX, y: e.clientY };
      var idsToMove = ui.selectedIds.indexOf(id) > -1 ? ui.selectedIds.slice() : [id];
      ui.dragNodeIds = idsToMove;
      ui.dragOrigPositions = {};
      idsToMove.forEach(function (nid) {
        var off = map.offsets[nid] || { dx: 0, dy: 0 };
        ui.dragOrigPositions[nid] = { offset: { dx: off.dx, dy: off.dy }, basePos: lastPositions[nid] };
      });
    });

    els.nodesLayer.addEventListener('click', function (e) {
      var nodeEl = e.target.closest ? e.target.closest('.mm-node') : null;
      if (!nodeEl) { return; }
      if (e.target.classList.contains('node-edit-input')) { return; }
      if (ui.dragMoved) { return; }
      var id = nodeEl.dataset.id;
      var map = getActiveMap();
      if (!map) { return; }
      var node = map.nodes[id];
      if (!node) { return; }

      if (node.linkedMapId && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        var target = getMap(node.linkedMapId);
        if (target) { switchToMap(node.linkedMapId); return; }
      }

      if (e.ctrlKey || e.metaKey) {
        toggleSelect(id);
      } else if (e.shiftKey) {
        toggleSelect(id);
      } else {
        selectOnly(id);
      }
    });

    els.nodesLayer.addEventListener('dblclick', function (e) {
      var nodeEl = e.target.closest ? e.target.closest('.mm-node') : null;
      if (!nodeEl) { return; }
      e.stopPropagation();
      startEdit(nodeEl.dataset.id);
    });
  }

  /* ---------------- SEARCH ---------------- */
  function runSearch(query) {
    var map = getActiveMap();
    ui.searchMatches = [];
    ui.searchIndex = -1;
    if (map && query && query.trim()) {
      var q = query.trim().toLowerCase();
      Object.keys(map.nodes).forEach(function (id) {
        if ((map.nodes[id].text || '').toLowerCase().indexOf(q) > -1) { ui.searchMatches.push(id); }
      });
      if (ui.searchMatches.length) { ui.searchIndex = 0; }
    }
    updateSearchCount();
    renderCanvas();
    if (ui.searchIndex > -1) { focusSearchMatch(); }
  }
  function updateSearchCount() {
    if (!els.searchCount) { return; }
    els.searchCount.textContent = ui.searchMatches.length ? (ui.searchIndex + 1) + '/' + ui.searchMatches.length : '';
  }
  function cycleSearch() {
    if (!ui.searchMatches.length) { return; }
    ui.searchIndex = (ui.searchIndex + 1) % ui.searchMatches.length;
    updateSearchCount();
    focusSearchMatch();
  }
  function focusSearchMatch() {
    var id = ui.searchMatches[ui.searchIndex];
    var pos = lastPositions[id];
    if (!pos || !els.canvasViewport) { return; }
    var rect = els.canvasViewport.getBoundingClientRect();
    ui.pan.x = rect.width / 2 - pos.x * ui.zoom;
    ui.pan.y = rect.height / 2 - pos.y * ui.zoom;
    applyTransform();
  }

  /* ---------------- NOTES DRAWER ---------------- */
  function openNotesDrawer() {
    var map = getActiveMap();
    if (!map || !ui.selectedIds.length) { return; }
    var id = ui.selectedIds[ui.selectedIds.length - 1];
    var node = map.nodes[id];
    if (!node) { return; }
    ui.notesNodeId = id;
    if (els.notesTitleInput) { els.notesTitleInput.value = node.text; }
    if (els.notesTextarea) { els.notesTextarea.value = node.notes || ''; }
    if (node.notes && node.notes.trim()) {
      showPreviewTab();                 // has content → show rendered
    } else {
      showWriteTab();                   // empty → show editor (the fix)
    }
    if (els.notesDrawer) { els.notesDrawer.classList.add('open'); }
  }
  function closeNotesDrawer() {
    if (els.notesDrawer) { els.notesDrawer.classList.remove('open'); }
    ui.notesNodeId = null;
  }
  function showWriteTab() {
    var wt = $('notesWriteTab'), pt = $('notesPreviewTab');
    if (wt) { wt.classList.add('active'); }
    if (pt) { pt.classList.remove('active'); }
    if (els.notesTextarea) { els.notesTextarea.hidden = false; }
    if (els.notesPreview) { els.notesPreview.hidden = true; }
  }
  function showPreviewTab() {
    var wt = $('notesWriteTab'), pt = $('notesPreviewTab');
    if (wt) { wt.classList.remove('active'); }
    if (pt) { pt.classList.add('active'); }
    if (els.notesTextarea) { els.notesTextarea.hidden = true; }
    if (els.notesPreview) {
      els.notesPreview.hidden = false;
      var raw = els.notesTextarea ? els.notesTextarea.value : '';
      var html;
      try {
        html = (window.marked && window.marked.parse) ? window.marked.parse(raw) : escapeHtml(raw);
      } catch (e) {
        html = escapeHtml(raw);
      }
      if (window.DOMPurify && window.DOMPurify.sanitize) {
        els.notesPreview.innerHTML = window.DOMPurify.sanitize(html);
      } else {
        // No sanitizer available — refuse to render HTML at all rather than risk XSS.
        els.notesPreview.textContent = raw;
      }
    }
  }
  function saveNotesFromDrawer() {
    var map = getActiveMap();
    if (!map || !ui.notesNodeId) { return; }
    var node = map.nodes[ui.notesNodeId];
    if (!node) { return; }
    node.notes = els.notesTextarea ? els.notesTextarea.value : node.notes;
    if (els.notesTitleInput) { node.text = els.notesTitleInput.value; }
    pushHistory();
    renderCanvas();
    scheduleSave();
  }

  var codeModalNodeId = null;

  function openCodeModal(id) {
    var map = getActiveMap();
    var node = map && map.nodes[id];
    if (!node) { return; }
    codeModalNodeId = id;
    var ta = $('codeModalTextarea');
    if (ta) { ta.value = node.text || ''; }
    showModal('codeModal');
    setTimeout(function () { if (ta) { ta.focus(); } }, 0);
  }

  function closeCodeModal() {
    hideModal('codeModal');
    codeModalNodeId = null;
  }

  function saveCodeModal() {
    var map = getActiveMap();
    if (!map || !codeModalNodeId) { closeCodeModal(); return; }
    var node = map.nodes[codeModalNodeId];
    var ta = $('codeModalTextarea');
    if (node && ta) {
      node.text = ta.value;
      pushHistory();
      renderCanvas();
      scheduleSave();
    }
    closeCodeModal();
  }

  /* ---------------- LINK MODAL ---------------- */
  function openLinkModal() {
    var map = getActiveMap();
    if (!map || !ui.selectedIds.length) { return; }
    ui.linkTargetNodeId = ui.selectedIds[ui.selectedIds.length - 1];
    var node = map.nodes[ui.linkTargetNodeId];
    if (!els.linkMapList) { return; }
    els.linkMapList.innerHTML = '';
    state.maps.forEach(function (m) {
      if (m.id === map.id) { return; }
      var opt = document.createElement('div');
      opt.className = 'link-map-option' + (node.linkedMapId === m.id ? ' current' : '');
      opt.textContent = m.name;
      opt.addEventListener('click', function () {
        node.linkedMapId = m.id;
        pushHistory();
        renderCanvas();
        scheduleSave();
        hideModal('linkModal');
      });
      els.linkMapList.appendChild(opt);
    });
    showModal('linkModal');
  }

  /* ---------------- MODAL HELPERS ---------------- */
  function showModal(id) { var m = $(id); if (m) { m.hidden = false; } }
  function hideModal(id) { var m = $(id); if (m) { m.hidden = true; } }

  /* ---------------- IMPORT / EXPORT ---------------- */
  async function exportMapJson() {
    var map = getActiveMap();
    if (!map) { return; }
    var closure = collectLinkedMapsClosure([map.id]);
    var allMaps = Object.keys(closure).map(function (id) { return closure[id]; });

    if (allMaps.length === 1) {
      // no links — keep it a plain single .json, same as before
      var blob = new Blob([JSON.stringify(map, null, 2)], { type: 'application/json' });
      triggerBlobDownload(blob, sanitizeFilename(map.name) + '.json');
      return;
    }

    await buildAndDownloadZip([], [map], map.name, map.id);
  }

  function importMapJson(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(reader.result);
        if (!data || !data.nodes || !data.rootId) { throw new Error('Invalid mindmap file'); }
        data.id = uid();
        data.folderId = null;
        data.name = (data.name || 'Imported Map');
        data.viewport = data.viewport || { pan: { x: 0, y: 0 }, zoom: 1 };
        data.offsets = data.offsets || {};
        state.maps.push(data);
        state.activeMapId = data.id;
        resetHistoryForActiveMap();
        centerOnRoot();
        renderAll();
        scheduleSave();
      } catch (e) {
        alert('Could not import file: ' + e.message);
      }
    };
    reader.readAsText(file);
  }

  async function importZipFile(file) {
  if (!window.JSZip) { alert('Zip library not loaded'); return; }
  try {
    var zip = await JSZip.loadAsync(file);
    var manifestFile = zip.file('manifest.json');
    if (!manifestFile) { alert('Invalid myMind zip: missing manifest.json'); return; }
    var manifest = JSON.parse(await manifestFile.async('string'));

    var folderIdMap = {};
    (manifest.folders || []).forEach(function (f) { folderIdMap[f.id] = uid(); });
    var newFolders = (manifest.folders || []).map(function (f) {
      return { id: folderIdMap[f.id], name: f.name, parentId: f.parentId ? (folderIdMap[f.parentId] || null) : null };
    });

    var mapIdMap = {};
    (manifest.maps || []).forEach(function (mm) { mapIdMap[mm.id] = uid(); });

    var newMaps = [];
    for (var i = 0; i < (manifest.maps || []).length; i++) {
      var mm = manifest.maps[i];
      var entry = zip.file(mm.filename);
      if (!entry) { continue; }
      var raw = JSON.parse(await entry.async('string'));
      raw.id = mapIdMap[mm.id];
      raw.folderId = mm.folderId ? (folderIdMap[mm.folderId] || null) : null;
      raw.offsets = raw.offsets || {};
      raw.layout = raw.layout || 'star';
      raw.viewport = raw.viewport || { pan: { x: 0, y: 0 }, zoom: 1 };
      Object.keys(raw.nodes || {}).forEach(function (nid) {
        var n = raw.nodes[nid];
        n.color = n.color || 'default';
        n.notes = n.notes || '';
        n.children = n.children || [];
        if (n.linkedMapId) { n.linkedMapId = mapIdMap[n.linkedMapId] || null; }
      });
      newMaps.push(raw);
    }

    var rootEntry = (manifest.maps || []).find(function (mm) { return mm.isRoot; });
    var rootImportedMapId = rootEntry
      ? mapIdMap[rootEntry.id]
      : (function () {
          var nonExternal = (manifest.maps || []).find(function (mm) { return !mm.external; });
          return nonExternal ? mapIdMap[nonExternal.id] : (newMaps[0] ? newMaps[0].id : null);
        })();

    state.folders = state.folders.concat(newFolders);
    state.maps = state.maps.concat(newMaps);

    if (rootImportedMapId) {
      state.activeMapId = rootImportedMapId;
      resetHistoryForActiveMap();
      centerOnRoot();
    }
    renderAll();
    scheduleSave();
  } catch (e) {
    alert('Could not import zip: ' + e.message);
  }
}

  function collectFolderIds(rootFolderId) {
  var ids = [rootFolderId];
  var queue = [rootFolderId];
  while (queue.length) {
    var cur = queue.shift();
    state.folders.forEach(function (f) {
      if (f.parentId === cur) { ids.push(f.id); queue.push(f.id); }
    });
  }
  return ids;
}

function collectLinkedMapsClosure(startMapIds) {
  var result = {};
  var queue = startMapIds.slice();
  while (queue.length) {
    var id = queue.shift();
    if (result[id]) { continue; }
    var m = getMap(id);
    if (!m) { continue; }
    result[id] = m;
    Object.keys(m.nodes || {}).forEach(function (nid) {
      var n = m.nodes[nid];
      if (n.linkedMapId && !result[n.linkedMapId]) { queue.push(n.linkedMapId); }
    });
  }
  return result;
}

function triggerBlobDownload(blob, filename) {
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
}

function sanitizeFilename(name) {
  return (name || 'Untitled').replace(/[^a-z0-9\-_ ]/gi, '_').trim() || 'Untitled';
}

function uniqueFilename(baseName, usedNames) {
  var safe = sanitizeFilename(baseName);
  var candidate = safe;
  var n = 2;
  while (usedNames[candidate.toLowerCase()]) {
    candidate = safe + ' (' + n + ')';
    n++;
  }
  usedNames[candidate.toLowerCase()] = true;
  return candidate;
}

async function buildAndDownloadZip(scopedFolders, scopedMaps, zipBaseName, rootMapId) {
  if (!window.JSZip) { alert('Zip library not loaded'); return; }
  var mapIds = scopedMaps.map(function (m) { return m.id; });
  var closureMap = collectLinkedMapsClosure(mapIds);
  var allMaps = Object.keys(closureMap).map(function (id) { return closureMap[id]; });
  var scopedIds = mapIds;

  var zip = new JSZip();
  var usedNames = {};
  var filenameById = {};

  allMaps.forEach(function (m) {
    filenameById[m.id] = 'maps/' + uniqueFilename(m.name, usedNames) + '.json';
  });

  var folderManifest = scopedFolders.map(function (f) {
    return { id: f.id, name: f.name, parentId: f.parentId };
  });
  var mapManifest = allMaps.map(function (m) {
    var inScope = scopedIds.indexOf(m.id) > -1;
    return {
      id: m.id,
      filename: filenameById[m.id],
      folderId: inScope ? m.folderId : null,
      external: !inScope,
      isRoot: rootMapId ? (m.id === rootMapId) : false
    };
  });

  zip.file('manifest.json', JSON.stringify({ folders: folderManifest, maps: mapManifest }, null, 2));
  allMaps.forEach(function (m) {
    zip.file(filenameById[m.id], JSON.stringify(m, null, 2));
  });

  var blob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(blob, sanitizeFilename(zipBaseName) + '.zip');
}

async function exportFolderAsZip(folder) {
  var folderIds = collectFolderIds(folder.id);
  var scopedFolders = state.folders.filter(function (f) { return folderIds.indexOf(f.id) > -1; });
  var scopedMaps = state.maps.filter(function (m) { return folderIds.indexOf(m.folderId) > -1; });
  await buildAndDownloadZip(scopedFolders, scopedMaps, folder.name, null);
}

async function exportUnfiledAsZip() {
  var scopedMaps = state.maps.filter(function (m) { return !m.folderId; });
  await buildAndDownloadZip([], scopedMaps, 'Unfiled', null);
}

  function loadImage(src) {
  return new Promise(function (resolve, reject) {
    var img = new Image();
    img.onload = function () { resolve(img); };
    img.onerror = function () { reject(new Error('Failed to load ' + src)); };
    img.src = src;
  });
}

function exportPng() {
  var map = getActiveMap();
  if (!map || !map.rootId) { return; }

  // ---- compute map bounds ----
  var positions = computeLayout(map);
  var visible = visibleNodeIds(map);
  var visibleSet = {};
  visible.forEach(function (id) { visibleSet[id] = true; });

  var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  visible.forEach(function (id) {
    var p = positions[id];
    if (!p) { return; }
    var w = 140, h = 50;
    minX = Math.min(minX, p.x - w); maxX = Math.max(maxX, p.x + w);
    minY = Math.min(minY, p.y - h); maxY = Math.max(maxY, p.y + h);
  });
  if (!isFinite(minX)) { return; }

  // ---- canvas geometry: header + map ----
  var PAD = 60;
  var HEADER_H = 80;
  var mapW = maxX - minX;
  var mapH = maxY - minY;
  var width  = mapW + PAD * 2;
  var height = HEADER_H + PAD + mapH + PAD;
  var offX = -minX + PAD;
  var offY = HEADER_H + PAD - minY;

  // ---- load logo + fonts, then draw ----
  var logoPromise  = loadImage('banner.png').catch(function () { return null; });
  var fontsPromise = (document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve();

  Promise.all([logoPromise, fontsPromise]).then(function (results) {
    drawPng(results[0]);
  });

  function drawPng(logoImg) {
    var canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    var ctx = canvas.getContext('2d');

    // ---- background ----
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, width, height);

    // ---- header band ----
    var headerGrad = ctx.createLinearGradient(0, 0, 0, HEADER_H);
    headerGrad.addColorStop(0, 'rgba(139,92,246,0.14)');
    headerGrad.addColorStop(1, 'rgba(139,92,246,0.0)');
    ctx.fillStyle = headerGrad;
    ctx.fillRect(0, 0, width, HEADER_H);
    ctx.strokeStyle = 'rgba(139,92,246,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, HEADER_H + 0.5);
    ctx.lineTo(width, HEADER_H + 0.5);
    ctx.stroke();

    // ---- logo (top-left) ----
    var logoPadX = 28;
    var logoPadY = 18;
    var logoMaxH = HEADER_H - logoPadY * 2;
    var logoRightEdge = logoPadX;

    if (logoImg) {
      var aspect = logoImg.width / logoImg.height;
      var lh = logoMaxH;
      var lw = lh * aspect;
      var maxLogoW = Math.min(width * 0.42, 320);
      if (lw > maxLogoW) {
        lw = maxLogoW;
        lh = lw / aspect;
        logoPadY = (HEADER_H - lh) / 2;
      }
      ctx.drawImage(logoImg, logoPadX, logoPadY, lw, lh);
      logoRightEdge = logoPadX + lw;
    }

    // ---- map name (right of logo) ----
    var textX = logoRightEdge + 22;
    if (textX > width - 220) { textX = logoPadX; }

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f4f4f5';
    ctx.font = '700 26px Outfit, system-ui, -apple-system, sans-serif';
    ctx.fillText(map.name || 'Untitled Map', textX, HEADER_H / 2);

    // ---- connections ----
    ctx.strokeStyle = 'rgba(139,92,246,0.55)';
    visible.forEach(function (id) {
      var node = map.nodes[id];
      if (!node || !node.parentId || !visibleSet[node.parentId]) { return; }
      var p1 = positions[node.parentId], p2 = positions[id];
      if (!p1 || !p2) { return; }
      var x1 = p1.x + offX, y1 = p1.y + offY, x2 = p2.x + offX, y2 = p2.y + offY;
      var lvl = levelOf(map, id);
      ctx.lineWidth = lvl === 1 ? 2.6 : (lvl === 2 ? 1.8 : 1.3);
      ctx.setLineDash(lvl >= 3 ? [5, 4] : []);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      var c1x, c1y, c2x, c2y;
      if (map.layout === 'down') {
        c1x = x1; c1y = y1 + (y2 - y1) * 0.5; c2x = x2; c2y = y1 + (y2 - y1) * 0.5;
      } else {
        var dx = x2 - x1;
        c1x = x1 + dx * 0.5; c1y = y1; c2x = x1 + dx * 0.5; c2y = y2;
      }
      ctx.bezierCurveTo(c1x, c1y, c2x, c2y, x2, y2);
      ctx.stroke();
    });
    ctx.setLineDash([]);

    visible.forEach(function (id) {
      var node = map.nodes[id];
      var p = positions[id];
      if (!node || !p) { return; }
      var lvl = Math.min(levelOf(map, id), 4);
      var x = p.x + offX, y = p.y + offY;
      ctx.font = (lvl === 0 ? 'bold 18px' : lvl === 1 ? '600 15px' : '13px') + ' Outfit, sans-serif';
      var textW = ctx.measureText(node.text || '').width;
      var boxW = Math.max(70, textW + 32);
      var boxH = lvl === 0 ? 52 : 40;
      var rx = x - boxW / 2, ry = y - boxH / 2;
      var radius = lvl === 0 ? boxH / 2 : 12;

      ctx.beginPath();
      roundRectPath(ctx, rx, ry, boxW, boxH, radius);
      if (lvl === 0) {
        var grad = ctx.createLinearGradient(rx, ry, rx + boxW, ry + boxH);
        grad.addColorStop(0, '#7c3aed');
        grad.addColorStop(1, '#a855f7');
        ctx.fillStyle = grad;
      } else if (nodeHex) {
  ctx.fillStyle = 'rgba(24,24,27,0.9)';
} else {
  ctx.fillStyle = '#18181b';
}
      ctx.fill();
      ctx.lineWidth = 1.5;
      var nodeHex = resolveNodeColor(node);
ctx.strokeStyle = nodeHex || (lvl === 0 ? 'transparent' : '#27272a');
      if (ctx.strokeStyle !== 'transparent') { ctx.stroke(); }

      ctx.fillStyle = lvl === 0 ? '#ffffff' : '#f4f4f5';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(node.text || '', x, y);
    });

    // ---- download ----
    canvas.toBlob(function (blob) {
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = (map.name || 'mindmap').replace(/[^a-z0-9\-_ ]/gi, '_') + '.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    });
  }
}

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* ---------------- KEYBOARD ---------------- */
  function isTypingTarget(e) {
    var t = e.target;
    return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
  }

  function setupKeyboard() {
    window.addEventListener('keydown', function (e) {
      if (isTypingTarget(e)) { return; }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault(); openNewMapModal(); return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        if (els.searchInput) { els.searchInput.focus(); }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault(); undo(); return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault(); redo(); return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        if (ui.selectedIds.length) { startEdit(ui.selectedIds[ui.selectedIds.length - 1]); }
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault(); addSubtopicAction(); return;
      }
      if (e.key === 'Enter') {
        e.preventDefault(); addSiblingAction(); return;
      }
      if (e.key === ' ' || e.key === 'F2') {
        e.preventDefault();
        if (ui.selectedIds.length) { startEdit(ui.selectedIds[ui.selectedIds.length - 1]); }
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault(); deleteAction(); return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault(); toggleCodeNode(); return;
      }
    });
  }

  /* ---------------- WIRE UP UI ---------------- */
  function wireUI() {
    var newMapBtn = $('newMapBtn');
    if (newMapBtn) { newMapBtn.addEventListener('click', openNewMapModal); }

    var newMapCreateBtn = $('newMapCreateBtn');
    if (newMapCreateBtn) { newMapCreateBtn.addEventListener('click', createMapWithDetails); }
    var newMapCancelBtn = $('newMapCancelBtn');
    if (newMapCancelBtn) { newMapCancelBtn.addEventListener('click', function () { hideModal('newMapModal'); }); }

    var newFolderBtn = $('newFolderBtn');
    if (newFolderBtn) { newFolderBtn.addEventListener('click', function () {
      pendingFolderParentId = null; // top-level toolbar button always creates a top-level folder
      var t = $('folderModalTitle'); if (t) { t.textContent = 'New Folder'; }
      if (els.folderNameInput) { els.folderNameInput.value = ''; }
      showModal('folderModal');
      setTimeout(function () { if (els.folderNameInput) { els.folderNameInput.focus(); } }, 0);
    }); }
    var folderCreateBtn = $('folderCreateBtn');
    if (folderCreateBtn) { folderCreateBtn.addEventListener('click', function () {
      var name = els.folderNameInput ? els.folderNameInput.value.trim() : '';
      if (name) { createFolder(name, pendingFolderParentId); }
      pendingFolderParentId = null;
      hideModal('folderModal');
    }); }
    var folderCancelBtn = $('folderCancelBtn');
    if (folderCancelBtn) { folderCancelBtn.addEventListener('click', function () { hideModal('folderModal'); }); }

    var sidebarToggle = $('sidebarToggle');
    if (sidebarToggle) { sidebarToggle.addEventListener('click', function () {
      if (els.sidebar) { els.sidebar.classList.toggle('collapsed'); }
    }); }

    var importBtn = $('importBtn'), importFile = $('importFile');
    if (importBtn && importFile) {
      importBtn.addEventListener('click', function () { importFile.click(); });
      importFile.addEventListener('change', function () {
        var f = importFile.files && importFile.files[0];
        if (!f) { importFile.value = ''; return; }
        if (f.name.toLowerCase().endsWith('.zip')) { importZipFile(f); }
        else { importMapJson(f); }
        importFile.value = '';
      });
    }
    var exportBtn = $('exportBtn');
    if (exportBtn) { exportBtn.addEventListener('click', exportMapJson); }
    var exportPngBtn = $('exportPngBtn');
    if (exportPngBtn) { exportPngBtn.addEventListener('click', exportPng); }

    var undoBtn = $('undoBtn'), redoBtn = $('redoBtn');
    if (undoBtn) { undoBtn.addEventListener('click', undo); }
    if (redoBtn) { redoBtn.addEventListener('click', redo); }

    if (els.searchInput) {
      els.searchInput.addEventListener('input', function () { runSearch(els.searchInput.value); });
      els.searchInput.addEventListener('keydown', function (e) {
        e.stopPropagation();
        if (e.key === 'Enter') { e.preventDefault(); cycleSearch(); }
        if (e.key === 'Escape') { els.searchInput.value = ''; runSearch(''); els.searchInput.blur(); }
      });
    }

    var tbAddSub = $('tbAddSub');
    if (tbAddSub) { tbAddSub.addEventListener('click', addSubtopicAction); }
    var tbAddSibling = $('tbAddSibling');
    if (tbAddSibling) { tbAddSibling.addEventListener('click', addSiblingAction); }
    var tbDelete = $('tbDelete');
    if (tbDelete) { tbDelete.addEventListener('click', deleteAction); }
    var tbNotes = $('tbNotes');
    if (tbNotes) { tbNotes.addEventListener('click', openNotesDrawer); }
    var tbLink = $('tbLink');
    if (tbLink) { tbLink.addEventListener('click', openLinkModal); }
    var tbCode = $('tbCode');
    if (tbCode) { tbCode.addEventListener('click', toggleCodeNode); }
    var tbRename = $('tbRename');
    if (tbRename) { tbRename.addEventListener('click', function () {
      if (ui.selectedIds.length) { startEdit(ui.selectedIds[ui.selectedIds.length - 1]); }
    }); }

    if (els.layoutSelect) {
      els.layoutSelect.addEventListener('change', function () {
        var map = getActiveMap();
        if (!map) { return; }
        map.layout = els.layoutSelect.value;
        pushHistory();
        renderCanvas();
        scheduleSave();
      });
    }

    function buildColorGrid() {
  if (!els.colorGrid) { return; }
  els.colorGrid.innerHTML = '';
  COLOR_PRESETS.forEach(function (hex) {
    var b = document.createElement('button');
    b.className = 'color-swatch';
    b.type = 'button';
    b.style.background = hex;
    b.title = hex;
    b.addEventListener('click', function () {
      applyColorToSelection(hex);
      hideColorPopover();
    });
    els.colorGrid.appendChild(b);
  });

  var def = document.createElement('button');
  def.className = 'color-swatch color-swatch-default';
  def.type = 'button';
  def.title = 'Reset to default';
  def.textContent = '×';
  def.addEventListener('click', function () {
    applyColorToSelection('default');
    hideColorPopover();
  });
  els.colorGrid.appendChild(def);
}

function showColorPopover() {
  if (!els.colorPopover) { return; }
  els.colorPopover.hidden = false;

  // Position above the toolbar button
  var btn = $('tbColor');
  if (!btn) { return; }
  var r = btn.getBoundingClientRect();
  var popW = 254;
  var left = r.left + r.width / 2 - popW / 2;
  left = Math.max(8, Math.min(left, window.innerWidth - popW - 8));
  els.colorPopover.style.left = left + 'px';
  els.colorPopover.style.bottom = (window.innerHeight - r.top + 10) + 'px';
}

function hideColorPopover() {
  if (els.colorPopover) { els.colorPopover.hidden = true; }
}

buildColorGrid();

var tbColorBtn = $('tbColor');
if (tbColorBtn) {
  tbColorBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    if (els.colorPopover && els.colorPopover.hidden) {
      showColorPopover();
    } else {
      hideColorPopover();
    }
  });
}

if (els.colorCustomInput) {
  els.colorCustomInput.addEventListener('input', function () {
    if (ui.selectedIds.length) { applyColorToSelection(els.colorCustomInput.value); }
  });
  els.colorCustomInput.addEventListener('click', function (e) { e.stopPropagation(); });
}

document.addEventListener('click', function (e) {
  if (!els.colorPopover || els.colorPopover.hidden) { return; }
  if (els.colorPopover.contains(e.target)) { return; }
  if (e.target === tbColorBtn || tbColorBtn.contains(e.target)) { return; }
  hideColorPopover();
});

// Also hide when Escape is pressed and no node is being edited
window.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && els.colorPopover && !els.colorPopover.hidden) {
    hideColorPopover();
  }
});

    var notesCloseBtn = $('notesCloseBtn');
    if (notesCloseBtn) { notesCloseBtn.addEventListener('click', function () { saveNotesFromDrawer(); closeNotesDrawer(); }); }
    var notesWriteTab = $('notesWriteTab');
    if (notesWriteTab) { notesWriteTab.addEventListener('click', showWriteTab); }
    var notesPreviewTab = $('notesPreviewTab');
    if (notesPreviewTab) { notesPreviewTab.addEventListener('click', function () { saveNotesFromDrawer(); showPreviewTab(); }); }
    if (els.notesTextarea) {
      els.notesTextarea.addEventListener('keydown', function (e) { e.stopPropagation(); });
      els.notesTextarea.addEventListener('blur', saveNotesFromDrawer);
    }
    if (els.notesTitleInput) {
      els.notesTitleInput.addEventListener('keydown', function (e) { e.stopPropagation(); });
      els.notesTitleInput.addEventListener('blur', saveNotesFromDrawer);
    }

    var linkCancelBtn = $('linkCancelBtn');
    if (linkCancelBtn) { linkCancelBtn.addEventListener('click', function () { hideModal('linkModal'); }); }
    var unlinkBtn = $('unlinkBtn');
    if (unlinkBtn) { unlinkBtn.addEventListener('click', function () {
      var map = getActiveMap();
      if (map && ui.linkTargetNodeId && map.nodes[ui.linkTargetNodeId]) {
        map.nodes[ui.linkTargetNodeId].linkedMapId = null;
        pushHistory();
        renderCanvas();
        scheduleSave();
      }
      hideModal('linkModal');
    }); }

    var codeModalSaveBtn = $('codeModalSaveBtn');
    if (codeModalSaveBtn) { codeModalSaveBtn.addEventListener('click', saveCodeModal); }
    var codeModalCancelBtn = $('codeModalCancelBtn');
    if (codeModalCancelBtn) { codeModalCancelBtn.addEventListener('click', closeCodeModal); }

    var BRACKET_PAIRS = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'", '`': '`' };
    var CLOSERS = { ')': '(', ']': '[', '}': '{' };

    function getLineStart(text, pos) {
      var idx = text.lastIndexOf('\n', pos - 1);
      return idx === -1 ? 0 : idx + 1;
    }
    function getIndentOf(text, pos) {
      var lineStart = getLineStart(text, pos);
      var match = /^[ \t]*/.exec(text.slice(lineStart));
      return match ? match[0] : '';
    }

    var codeModalTextareaEl = $('codeModalTextarea');
    if (codeModalTextareaEl) {
      codeModalTextareaEl.addEventListener('keydown', function (e) {
        e.stopPropagation();
        var ta = this;
        var val = ta.value;
        var s = ta.selectionStart, en = ta.selectionEnd;

        // ---------- Escape ----------
        if (e.key === 'Escape') { closeCodeModal(); return; }

        // ---------- Tab: insert 2 spaces (selection-aware for multi-line indent) ----------
        if (e.key === 'Tab') {
          e.preventDefault();
          if (s !== en && val.slice(s, en).indexOf('\n') > -1) {
            // multi-line selection: indent/outdent every selected line
            var startLine = getLineStart(val, s);
            var endLine = val.indexOf('\n', en);
            if (endLine === -1) { endLine = val.length; }
            var block = val.slice(startLine, endLine);
            var lines = block.split('\n');
            if (e.shiftKey) {
              lines = lines.map(function (l) { return l.replace(/^ {1,2}/, ''); });
            } else {
              lines = lines.map(function (l) { return '  ' + l; });
            }
            var newBlock = lines.join('\n');
            ta.value = val.slice(0, startLine) + newBlock + val.slice(endLine);
            ta.selectionStart = startLine;
            ta.selectionEnd = startLine + newBlock.length;
          } else {
            ta.value = val.slice(0, s) + '  ' + val.slice(en);
            ta.selectionStart = ta.selectionEnd = s + 2;
          }
          return;
        }

        // ---------- Enter: auto-continue indentation ----------
        if (e.key === 'Enter') {
          e.preventDefault();
          var indent = getIndentOf(val, s);
          var charBefore = val[s - 1];
          var charAfter = val[en];
          var insert = '\n' + indent;

          // if right after an opening bracket, add one extra indent level
          if (charBefore === '{' || charBefore === '[' || charBefore === '(') {
            insert += '  ';
            // if the matching closer is immediately after cursor, push it to its own dedented line
            if (charAfter === '}' || charAfter === ']' || charAfter === ')') {
              var afterInsert = '\n' + indent;
              ta.value = val.slice(0, s) + insert + afterInsert + val.slice(en);
              var newPos = s + insert.length;
              ta.selectionStart = ta.selectionEnd = newPos;
              autoGrowModalTextarea(ta);
              return;
            }
          }

          ta.value = val.slice(0, s) + insert + val.slice(en);
          var pos2 = s + insert.length;
          ta.selectionStart = ta.selectionEnd = pos2;
          autoGrowModalTextarea(ta);
          return;
        }

        // ---------- Auto-close brackets/quotes ----------
        if (BRACKET_PAIRS[e.key] && s === en) {
          e.preventDefault();
          var open = e.key, close = BRACKET_PAIRS[e.key];
          ta.value = val.slice(0, s) + open + close + val.slice(en);
          ta.selectionStart = ta.selectionEnd = s + 1;
          return;
        }

        // ---------- Typing a closing bracket that's already auto-inserted: skip over it ----------
        if ((e.key === ')' || e.key === ']' || e.key === '}') && s === en && val[s] === e.key) {
          e.preventDefault();
          ta.selectionStart = ta.selectionEnd = s + 1;
          return;
        }

        // ---------- Backspace: delete matching empty pair together ----------
        if (e.key === 'Backspace' && s === en && s > 0) {
          var before = val[s - 1], after = val[s];
          if (BRACKET_PAIRS[before] === after) {
            e.preventDefault();
            ta.value = val.slice(0, s - 1) + val.slice(s + 1);
            ta.selectionStart = ta.selectionEnd = s - 1;
            return;
          }
        }
      });
    }

    function autoGrowModalTextarea(ta) {
      // keep scroll position sane after programmatic edits; textarea itself has resize:vertical so no forced height logic needed
    }

    var deleteSingleNodeBtn = $('deleteSingleNodeBtn');
    if (deleteSingleNodeBtn) { deleteSingleNodeBtn.addEventListener('click', function () {
      var map = getActiveMap();
      if (map && ui.deleteTargetNodeId) {
        deleteNodeOrphanChildren(map, ui.deleteTargetNodeId);
        ui.selectedIds = [];
        pushHistory();
        renderCanvas();
        scheduleSave();
      }
      hideModal('deleteModal');
    }); }
    var deleteBranchBtn = $('deleteBranchBtn');
    if (deleteBranchBtn) { deleteBranchBtn.addEventListener('click', function () {
      var map = getActiveMap();
      if (map && ui.deleteTargetNodeId) {
        deleteNodeBranch(map, ui.deleteTargetNodeId);
        ui.selectedIds = [];
        pushHistory();
        renderCanvas();
        scheduleSave();
      }
      hideModal('deleteModal');
    }); }
    var deleteCancelBtn = $('deleteCancelBtn');
    if (deleteCancelBtn) { deleteCancelBtn.addEventListener('click', function () { hideModal('deleteModal'); }); }

    window.addEventListener('resize', function () { /* no-op, viewport-relative */ });
  }

  /* ---------------- INIT ---------------- */
  function seedStarterMap() {
    var map = createMap('My First Mind Map', null);
    var root = map.nodes[map.rootId];
    root.text = 'My First Mind Map';
    var c1 = addChildNode(map, root.id, 'Getting Started');
    var c2 = addChildNode(map, root.id, 'Ideas');
    c1.notes = 'Double-click a node to edit it. Press Tab to add a subtopic, Enter to add a sibling.';
    c2.notes = 'Use the toolbar to color, add notes, or link nodes to other mind maps.';
    state.maps.push(map);
    state.activeMapId = map.id;
    persistNow();
  }

  function toggleCodeNode() {
    var map = getActiveMap();
    if (!map || !ui.selectedIds.length) { return; }
    ui.selectedIds.forEach(function (id) {
      var node = map.nodes[id];
      if (node) { node.isCode = !node.isCode; }
    });
    pushHistory();
    renderCanvas();
    scheduleSave();
  }

  function init() {
    cacheEls();

    if (new URLSearchParams(location.search).has('test')) {
      window.__ml = {
        // state
        getState:        () => state,
        setState:        (s) => { state = s; },
        getActiveMap:    () => getActiveMap(),
        getMap:          (id) => getMap(id),
        // pure functions
        computeLayout:   (m) => computeLayout(m),
        visibleNodeIds:  (m) => visibleNodeIds(m),
        collectSubtreeIds,
        deleteNodeBranch,
        deleteNodeOrphanChildren,
        snapshotMap,
        applySnapshot,
        subtreeSpan,
        levelOf,
        clamp, escapeHtml, uid,
        // history
        getHistory:      () => ({ stack: history.stack.slice(), index: history.index }),
        pushHistory:     () => pushHistory(),  
        // ui internals
        getUi:           () => ui,
        resolveNodeColor,   
      };
    }

    var saved = loadState();
    if (saved) {
      state = saved;
      state.folders = state.folders || [];
      state.maps = state.maps || [];
      state.maps.forEach(function (m) {
        m.offsets = m.offsets || {};
        m.layout = m.layout || 'star';
        m.viewport = m.viewport || { pan: { x: 0, y: 0 }, zoom: 1 };
        Object.keys(m.nodes || {}).forEach(function (id) {
          var n = m.nodes[id];
          n.color = n.color || 'default';
          n.notes = n.notes || '';
          n.children = n.children || [];
        });
      });
      if (!state.activeMapId || !getMap(state.activeMapId)) {
        state.activeMapId = state.maps.length ? state.maps[0].id : null;
      }
    }
    if (!state.maps.length) {
      seedStarterMap();
    }

    var activeMap = getActiveMap();
    ui.pan = activeMap && activeMap.viewport ? activeMap.viewport.pan : { x: 0, y: 0 };
    ui.zoom = activeMap && activeMap.viewport ? activeMap.viewport.zoom : 1;

    resetHistoryForActiveMap();
    setupCanvasInteraction();
    setupNodeInteraction();
    setupKeyboard();
    wireUI();
    renderAll();

    if (window.lucide) { lucide.createIcons(); }

    if (!ui.pan.x && !ui.pan.y) {
      centerOnRoot();
    } else {
      applyTransform();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();