import {
  STORAGE_KEY,
  SAVE_DEBOUNCE_MS,
  HISTORY_CAP,
  LEVEL_V_GAP,
  LEVEL_H_GAP,
  ZOOM_MIN,
  ZOOM_MAX,
  DEFAULT_NODE_W,
  DEFAULT_NODE_H,
  MIN_NODE_GAP,
} from './constants.js';

import {
  uid,
  $,
  clamp,
  deepClone,
  escapeHtml,
  loadImage,
  roundRectPath,
  triggerBlobDownload,
  sanitizeFilename,
  uniqueFilename,
} from './utils.js';

import { COLOR_PRESETS, COLOR_NAME_TO_HEX, resolveNodeColor } from './colors.js';

import { computeLayout, visibleNodeIds, levelOf, nodeSpan, subtreeSpan } from './layout.js';

import { state, ui, history, loadState, persistNow, scheduleSave } from './state.js';

import {
  createNode,
  createMap,
  getMap,
  getActiveMap,
  addChildNode,
  addSiblingNode,
  collectSubtreeIds,
  deleteNodeOrphanChildren,
  deleteNodeBranch,
} from './model.js';

import {
  snapshotMap,
  pushHistory,
  resetHistoryForActiveMap,
  applySnapshot,
  undoStep,
  redoStep,
} from './history.js';

import {
  els,
  cacheEls,
  setRenderHandlers,
  renderAll,
  renderCanvas,
  renderSidebar,
  renderTopbar,
  applyTransform,
  updateToolbarState,
  centerOnRoot,
} from './render.js';

import {
  exportMapJson,
  importMapJson,
  importZipFile,
  exportFolderAsZip,
  exportUnfiledAsZip,
  exportPng,
} from './export.js';

import {
  openNotesDrawer,
  closeNotesDrawer,
  showWriteTab,
  showPreviewTab,
  saveNotesFromDrawer,
  openCodeModal,
  closeCodeModal,
  saveCodeModal,
  openLinkModal,
} from './notes.js';

import { showModal, hideModal } from './modals.js';

import { startTour, shouldAutoStartTour, promptForTour } from './tour.js';

import { openExportMenu, closeExportMenu, isExportMenuOpen } from './export-menu.js';

import { computeLayout as computePdfLayout } from './export/pdf/layout.js';

(function () {
  'use strict';

  function undo() {
    if (!undoStep()) {
      return;
    }
    ui.selectedIds = [];
    renderAll();
    scheduleSave();
  }
  function redo() {
    if (!redoStep()) {
      return;
    }
    ui.selectedIds = [];
    renderAll();
    scheduleSave();
  }

  function quickCreateMapInFolder(folderId) {
    var map = createMap('New Mind Map', folderId);
    state.maps.push(map);
    state.activeMapId = map.id;
    if (folderId) {
      ui.openFolders[folderId] = true;
    }
    persistNow();
    ui.selectedIds = [];
    ui.pan = { x: 0, y: 0 };
    ui.zoom = 1;
    resetHistoryForActiveMap();
    centerOnRoot();
    renderAll();
    renameMap(map); // immediately prompt for a real name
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
    if (idx > -1) {
      ui.selectedIds.splice(idx, 1);
    } else {
      ui.selectedIds.push(id);
    }
    renderCanvas();
    updateToolbarState();
  }

  /* ---------------- EDITING ---------------- */
  function startEdit(id) {
    var map = getActiveMap();
    var node = map && map.nodes[id];
    if (node && node.isCode) {
      openCodeModal(id);
      return;
    }
    ui.editingId = id;
    renderCanvas();
  }
  function commitEdit(id, text) {
    var map = getActiveMap();
    if (!map || !map.nodes[id]) {
      ui.editingId = null;
      return;
    }
    map.nodes[id].text = text.trim();
    ui.editingId = null;
    ui.pendingNewNodeId = null; // ← clear the flag
    pushHistory(); // ← the only push for the whole add+type action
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
        ui.selectedIds = ui.selectedIds.filter(function (x) {
          return x !== n.id;
        });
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
    if (!map || !ui.selectedIds.length) {
      return;
    }
    var parentId = ui.selectedIds[ui.selectedIds.length - 1];
    if (map.nodes[parentId] && map.nodes[parentId].collapsed) {
      map.nodes[parentId].collapsed = false;
    }
    var node = addChildNode(map, parentId, '');
    ui.selectedIds = [node.id];
    ui.pendingNewNodeId = node.id; // ← track so commitEdit pushes history once
    renderCanvas();
    startEdit(node.id);
    scheduleSave();
    // NOTE: no pushHistory() here — commitEdit will push the single history entry
  }
  function addSiblingAction() {
    var map = getActiveMap();
    if (!map || !ui.selectedIds.length) {
      return;
    }
    var refId = ui.selectedIds[ui.selectedIds.length - 1];
    var node = addSiblingNode(map, refId, '');
    ui.selectedIds = [node.id];
    ui.pendingNewNodeId = node.id; // ← track
    renderCanvas();
    startEdit(node.id);
    scheduleSave();
    // NOTE: no pushHistory() here either
  }
  function deleteAction() {
    var map = getActiveMap();
    if (!map || !ui.selectedIds.length) {
      return;
    }
    // Filter out root node so it can never be deleted
    ui.selectedIds = ui.selectedIds.filter(function (id) {
      return id !== map.rootId;
    });
    if (!ui.selectedIds.length) {
      return;
    }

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
      if (map.nodes[id]) {
        deleteNodeBranch(map, id);
      }
    });
    ui.selectedIds = [];
    pushHistory();
    renderCanvas();
    scheduleSave();
  }

  function applyColorToSelection(color) {
    var map = getActiveMap();
    if (!map || !ui.selectedIds.length) {
      return;
    }
    ui.selectedIds.forEach(function (id) {
      if (map.nodes[id]) {
        map.nodes[id].color = color;
      }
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
    if (!confirm('Delete this folder? Its maps and subfolders will move up one level.')) {
      return;
    }
    var folder = state.folders.find(function (f) {
      return f.id === id;
    });
    var upTo = folder ? folder.parentId : null;

    state.maps.forEach(function (m) {
      if (m.folderId === id) {
        m.folderId = upTo;
      }
    });
    state.folders.forEach(function (f) {
      if (f.parentId === id) {
        f.parentId = upTo;
      }
    });
    state.folders = state.folders.filter(function (f) {
      return f.id !== id;
    });

    renderSidebar();
    scheduleSave();
  }
  function moveMapToFolder(mapId, folderId) {
    var m = getMap(mapId);
    if (m) {
      m.folderId = folderId;
    }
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
    if (nameInput) {
      nameInput.value = 'Map ' + (state.maps.length + 1);
    }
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
    if (!folder) {
      return;
    }
    var title = $('renameModalTitle');
    var input = $('renameInput');
    var saveBtn = $('renameSaveBtn');
    var cancelBtn = $('renameCancelBtn');
    if (title) {
      title.textContent = 'Rename Folder';
    }
    if (input) {
      input.value = folder.name;
    }
    showModal('renameModal');
    setTimeout(function () {
      if (input) {
        input.focus();
        input.select();
      }
    }, 0);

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
      if (saveBtn) {
        saveBtn.removeEventListener('click', onSave);
      }
      if (cancelBtn) {
        cancelBtn.removeEventListener('click', cleanup);
      }
      hideModal('renameModal');
    }
    if (saveBtn) {
      saveBtn.addEventListener('click', onSave);
    }
    if (cancelBtn) {
      cancelBtn.addEventListener('click', cleanup);
    }
  }

  function renameMap(map) {
    if (!map) {
      return;
    }
    var title = $('renameModalTitle');
    var input = $('renameInput');
    var saveBtn = $('renameSaveBtn');
    var cancelBtn = $('renameCancelBtn');
    if (title) {
      title.textContent = 'Rename Mind Map';
    }
    if (input) {
      input.value = map.name;
    }
    showModal('renameModal');
    setTimeout(function () {
      if (input) {
        input.focus();
        input.select();
      }
    }, 0);

    function onSave() {
      var name = input ? input.value.trim() : '';
      if (name) {
        map.name = name;
        var root = map.nodes[map.rootId];
        if (root) {
          root.text = name;
        }
        renderAll();
        scheduleSave();
      }
      cleanup();
    }
    function cleanup() {
      if (saveBtn) {
        saveBtn.removeEventListener('click', onSave);
      }
      if (cancelBtn) {
        cancelBtn.removeEventListener('click', cleanup);
      }
      hideModal('renameModal');
    }
    if (saveBtn) {
      saveBtn.addEventListener('click', onSave);
    }
    if (cancelBtn) {
      cancelBtn.addEventListener('click', cleanup);
    }
  }

  function switchToMap(id) {
    var map = getMap(id);
    if (!map) {
      return;
    }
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
    if (!confirm('Delete this mind map? This cannot be undone.')) {
      return;
    }
    state.maps = state.maps.filter(function (m) {
      return m.id !== id;
    });
    if (state.activeMapId === id) {
      state.activeMapId = state.maps[0].id;
      resetHistoryForActiveMap();
    }
    renderAll();
    scheduleSave();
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
    if (!viewport) {
      return;
    }

    viewport.addEventListener('mousedown', function (e) {
      var nodeEl = e.target.closest ? e.target.closest('.mm-node') : null;
      if (nodeEl) {
        return;
      } // handled by node listener
      if (
        e.target !== viewport &&
        e.target !== els.canvasWorld &&
        e.target.id !== 'nodesLayer' &&
        e.target.id !== 'connectionsLayer'
      ) {
        return;
      }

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
        if (!e.ctrlKey && !e.metaKey) {
          ui.selectedIds = [];
          ui.expandedNodes.clear();
          renderCanvas();
          updateToolbarState();
        }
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
        if (Math.abs(dxScreen) > 3 || Math.abs(dyScreen) > 3) {
          ui.dragMoved = true;
        }
        var dxWorld = dxScreen / ui.zoom;
        var dyWorld = dyScreen / ui.zoom;
        var map = getActiveMap();
        if (map && ui.dragMoved) {
          ui.dragNodeIds.forEach(function (id) {
            var orig = ui.dragOrigPositions[id];
            if (!orig) {
              return;
            }
            var base = orig.basePos;
            map.offsets[id] = { dx: orig.offset.dx + dxWorld, dy: orig.offset.dy + dyWorld };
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
        if (els.marqueeBox) {
          els.marqueeBox.hidden = true;
        }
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

    viewport.addEventListener(
      'wheel',
      function (e) {
        e.preventDefault();
        var rect = viewport.getBoundingClientRect();
        var mx = e.clientX - rect.left,
          my = e.clientY - rect.top;
        var worldX = (mx - ui.pan.x) / ui.zoom;
        var worldY = (my - ui.pan.y) / ui.zoom;
        var delta = -e.deltaY * 0.0015;
        var newZoom = clamp(ui.zoom * (1 + delta), ZOOM_MIN, ZOOM_MAX);
        ui.pan.x = mx - worldX * newZoom;
        ui.pan.y = my - worldY * newZoom;
        ui.zoom = newZoom;
        applyTransform();
        persistViewport();
      },
      { passive: false }
    );

    viewport.addEventListener('dblclick', function (e) {
      var nodeEl = e.target.closest ? e.target.closest('.mm-node') : null;
      if (nodeEl) {
        return;
      }
      centerOnRoot();
      persistViewport();
    });
  }

  function persistViewport() {
    var map = getActiveMap();
    if (!map) {
      return;
    }
    map.viewport = { pan: { x: ui.pan.x, y: ui.pan.y }, zoom: ui.zoom };
    scheduleSave();
  }

  function selectNodesInMarquee(box) {
    var map = getActiveMap();
    if (!map) {
      return;
    }
    var rect = els.canvasViewport.getBoundingClientRect();
    var visible = visibleNodeIds(map);
    var selected = [];
    visible.forEach(function (id) {
      var nodeEl = els.nodesLayer.querySelector('.mm-node[data-id="' + id + '"]');
      if (!nodeEl) {
        return;
      }
      var r = nodeEl.getBoundingClientRect();
      var nx = r.left - rect.left,
        ny = r.top - rect.top;
      var overlap = !(
        nx > box.x + box.w ||
        nx + r.width < box.x ||
        ny > box.y + box.h ||
        ny + r.height < box.y
      );
      if (overlap) {
        selected.push(id);
      }
    });
    ui.selectedIds = selected;
    ui.expandedNodes.clear();
    renderCanvas();
    updateToolbarState();
  }

  function startNodeResize(id, el, e) {
    var map = getActiveMap();
    var node = map && map.nodes[id];
    if (!node) {
      return;
    }

    var startX = e.clientX,
      startY = e.clientY;
    var startW = el.offsetWidth,
      startH = el.offsetHeight;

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
      renderCanvas(); // re-layout so spacing/connections account for the new size
      scheduleSave();
    }
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }
  /* ---------------- NODE INTERACTION ---------------- */
  function setupNodeInteraction() {
    els.nodesLayer.addEventListener('mousedown', function (e) {
      var nodeEl = e.target.closest ? e.target.closest('.mm-node') : null;
      if (!nodeEl) {
        return;
      }
      if (e.target.classList.contains('node-edit-input')) {
        return;
      }
      e.stopPropagation();
      var id = nodeEl.dataset.id;
      var map = getActiveMap();
      if (!map) {
        return;
      }

      ui.isDraggingNode = true;
      ui.dragMoved = false;
      ui.dragStart = { x: e.clientX, y: e.clientY };
      var idsToMove = ui.selectedIds.indexOf(id) > -1 ? ui.selectedIds.slice() : [id];
      ui.dragNodeIds = idsToMove;
      ui.dragOrigPositions = {};
      idsToMove.forEach(function (nid) {
        var off = map.offsets[nid] || { dx: 0, dy: 0 };
        ui.dragOrigPositions[nid] = {
          offset: { dx: off.dx, dy: off.dy },
          basePos: ui.lastPositions[nid],
        };
      });
    });

    els.nodesLayer.addEventListener('click', function (e) {
      var nodeEl = e.target.closest ? e.target.closest('.mm-node') : null;
      if (!nodeEl) {
        return;
      }
      if (e.target.classList.contains('node-edit-input')) {
        return;
      }
      if (ui.dragMoved) {
        return;
      }
      var id = nodeEl.dataset.id;
      var map = getActiveMap();
      if (!map) {
        return;
      }
      var node = map.nodes[id];
      if (!node) {
        return;
      }

      if (node.linkedMapId && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        var target = getMap(node.linkedMapId);
        if (target) {
          switchToMap(node.linkedMapId);
          return;
        }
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
      if (!nodeEl) {
        return;
      }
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
        if ((map.nodes[id].text || '').toLowerCase().indexOf(q) > -1) {
          ui.searchMatches.push(id);
        }
      });
      if (ui.searchMatches.length) {
        ui.searchIndex = 0;
      }
    }
    updateSearchCount();
    renderCanvas();
    if (ui.searchIndex > -1) {
      focusSearchMatch();
    }
  }
  function updateSearchCount() {
    if (!els.searchCount) {
      return;
    }
    els.searchCount.textContent = ui.searchMatches.length
      ? ui.searchIndex + 1 + '/' + ui.searchMatches.length
      : '';
  }
  function cycleSearch() {
    if (!ui.searchMatches.length) {
      return;
    }
    ui.searchIndex = (ui.searchIndex + 1) % ui.searchMatches.length;
    updateSearchCount();
    focusSearchMatch();
  }
  function focusSearchMatch() {
    var id = ui.searchMatches[ui.searchIndex];
    var pos = ui.lastPositions[id];
    if (!pos || !els.canvasViewport) {
      return;
    }
    var rect = els.canvasViewport.getBoundingClientRect();
    ui.pan.x = rect.width / 2 - pos.x * ui.zoom;
    ui.pan.y = rect.height / 2 - pos.y * ui.zoom;
    applyTransform();
  }

  /* ---------------- KEYBOARD ---------------- */
  function isTypingTarget(e) {
    var t = e.target;
    return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
  }

  function setupKeyboard() {
    window.addEventListener('keydown', function (e) {
      if (isTypingTarget(e)) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        openNewMapModal();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        if (els.searchInput) {
          els.searchInput.focus();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        if (ui.selectedIds.length) {
          startEdit(ui.selectedIds[ui.selectedIds.length - 1]);
        }
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        addSubtopicAction();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        addSiblingAction();
        return;
      }
      if (e.key === ' ' || e.key === 'F2') {
        e.preventDefault();
        if (ui.selectedIds.length) {
          startEdit(ui.selectedIds[ui.selectedIds.length - 1]);
        }
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteAction();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        toggleCodeNode();
        return;
      }
    });
  }

  /* ---------------- WIRE UP UI ---------------- */
  function wireUI() {
    var newMapBtn = $('newMapBtn');
    if (newMapBtn) {
      newMapBtn.addEventListener('click', openNewMapModal);
    }

    var newMapCreateBtn = $('newMapCreateBtn');
    if (newMapCreateBtn) {
      newMapCreateBtn.addEventListener('click', createMapWithDetails);
    }
    var newMapCancelBtn = $('newMapCancelBtn');
    if (newMapCancelBtn) {
      newMapCancelBtn.addEventListener('click', function () {
        hideModal('newMapModal');
      });
    }

    var newFolderBtn = $('newFolderBtn');
    if (newFolderBtn) {
      newFolderBtn.addEventListener('click', function () {
        ui.pendingFolderParentId = null; // top-level toolbar button always creates a top-level folder
        var t = $('folderModalTitle');
        if (t) {
          t.textContent = 'New Folder';
        }
        if (els.folderNameInput) {
          els.folderNameInput.value = '';
        }
        showModal('folderModal');
        setTimeout(function () {
          if (els.folderNameInput) {
            els.folderNameInput.focus();
          }
        }, 0);
      });
    }
    var folderCreateBtn = $('folderCreateBtn');
    if (folderCreateBtn) {
      folderCreateBtn.addEventListener('click', function () {
        var name = els.folderNameInput ? els.folderNameInput.value.trim() : '';
        if (name) {
          createFolder(name, ui.pendingFolderParentId);
        }
        ui.pendingFolderParentId = null;
        hideModal('folderModal');
      });
    }
    var folderCancelBtn = $('folderCancelBtn');
    if (folderCancelBtn) {
      folderCancelBtn.addEventListener('click', function () {
        hideModal('folderModal');
      });
    }

    var sidebarToggle = $('sidebarToggle');
    if (sidebarToggle) {
      sidebarToggle.addEventListener('click', function () {
        if (els.sidebar) {
          els.sidebar.classList.toggle('collapsed');
        }
      });
    }

    var importBtn = $('importBtn'),
      importFile = $('importFile');
    if (importBtn && importFile) {
      importBtn.addEventListener('click', function () {
        importFile.click();
      });
      importFile.addEventListener('change', function () {
        var f = importFile.files && importFile.files[0];
        if (!f) {
          importFile.value = '';
          return;
        }
        if (f.name.toLowerCase().endsWith('.zip')) {
          importZipFile(f);
        } else {
          importMapJson(f);
        }
        importFile.value = '';
      });
    }
    var exportBtn = $('exportBtn');
    if (exportBtn) {
      exportBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (isExportMenuOpen()) {
          closeExportMenu();
        } else {
          openExportMenu();
        }
      });
    }

    document.querySelectorAll('.export-menu-item').forEach(function (el) {
      el.addEventListener('click', function () {
        var kind = el.dataset.export;
        closeExportMenu();
        if (kind === 'json') {
          exportMapJson();
        } else if (kind === 'png') {
          exportPng();
        } else if (kind === 'pdf') {
          var params = new URLSearchParams(location.search);
          var isTest = params.has('test');
          var url = 'export.html?map=' + encodeURIComponent(state.activeMapId);
          if (isTest) url += '&test=1';
          window.open(url, '_blank', 'noopener');
        }
      });
    });

    document.addEventListener('click', function (e) {
      if (!isExportMenuOpen()) return;
      var menu = document.getElementById('exportMenu');
      var trigger = document.getElementById('exportBtn');
      if (menu && menu.contains(e.target)) return;
      if (trigger && trigger.contains(e.target)) return;
      closeExportMenu();
    });

    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && isExportMenuOpen()) {
        closeExportMenu();
      }
    });

    var undoBtn = $('undoBtn'),
      redoBtn = $('redoBtn');
    if (undoBtn) {
      undoBtn.addEventListener('click', undo);
    }
    if (redoBtn) {
      redoBtn.addEventListener('click', redo);
    }

    if (els.searchInput) {
      els.searchInput.addEventListener('input', function () {
        runSearch(els.searchInput.value);
      });
      els.searchInput.addEventListener('keydown', function (e) {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          cycleSearch();
        }
        if (e.key === 'Escape') {
          els.searchInput.value = '';
          runSearch('');
          els.searchInput.blur();
        }
      });
    }

    var tourBtn = $('tourBtn');
    if (tourBtn) {
      tourBtn.addEventListener('click', function () {
        startTour();
      });
    }

    var tbAddSub = $('tbAddSub');
    if (tbAddSub) {
      tbAddSub.addEventListener('click', addSubtopicAction);
    }
    var tbAddSibling = $('tbAddSibling');
    if (tbAddSibling) {
      tbAddSibling.addEventListener('click', addSiblingAction);
    }
    var tbDelete = $('tbDelete');
    if (tbDelete) {
      tbDelete.addEventListener('click', deleteAction);
    }
    var tbNotes = $('tbNotes');
    if (tbNotes) {
      tbNotes.addEventListener('click', openNotesDrawer);
    }
    var tbLink = $('tbLink');
    if (tbLink) {
      tbLink.addEventListener('click', openLinkModal);
    }
    var tbCode = $('tbCode');
    if (tbCode) {
      tbCode.addEventListener('click', toggleCodeNode);
    }
    var tbRename = $('tbRename');
    if (tbRename) {
      tbRename.addEventListener('click', function () {
        if (ui.selectedIds.length) {
          startEdit(ui.selectedIds[ui.selectedIds.length - 1]);
        }
      });
    }

    if (els.layoutSelect) {
      els.layoutSelect.addEventListener('change', function () {
        var map = getActiveMap();
        if (!map) {
          return;
        }
        map.layout = els.layoutSelect.value;
        pushHistory();
        renderCanvas();
        scheduleSave();
      });
    }

    function buildColorGrid() {
      if (!els.colorGrid) {
        return;
      }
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
      if (!els.colorPopover) {
        return;
      }
      els.colorPopover.hidden = false;

      // Position above the toolbar button
      var btn = $('tbColor');
      if (!btn) {
        return;
      }
      var r = btn.getBoundingClientRect();
      var popW = 254;
      var left = r.left + r.width / 2 - popW / 2;
      left = Math.max(8, Math.min(left, window.innerWidth - popW - 8));
      els.colorPopover.style.left = left + 'px';
      els.colorPopover.style.bottom = window.innerHeight - r.top + 10 + 'px';
    }

    function hideColorPopover() {
      if (els.colorPopover) {
        els.colorPopover.hidden = true;
      }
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
        if (ui.selectedIds.length) {
          applyColorToSelection(els.colorCustomInput.value);
        }
      });
      els.colorCustomInput.addEventListener('click', function (e) {
        e.stopPropagation();
      });
    }

    document.addEventListener('click', function (e) {
      if (!els.colorPopover || els.colorPopover.hidden) {
        return;
      }
      if (els.colorPopover.contains(e.target)) {
        return;
      }
      if (e.target === tbColorBtn || tbColorBtn.contains(e.target)) {
        return;
      }
      hideColorPopover();
    });

    // Also hide when Escape is pressed and no node is being edited
    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && els.colorPopover && !els.colorPopover.hidden) {
        hideColorPopover();
      }
    });

    var notesCloseBtn = $('notesCloseBtn');
    if (notesCloseBtn) {
      notesCloseBtn.addEventListener('click', function () {
        saveNotesFromDrawer();
        closeNotesDrawer();
      });
    }
    var notesWriteTab = $('notesWriteTab');
    if (notesWriteTab) {
      notesWriteTab.addEventListener('click', showWriteTab);
    }
    var notesPreviewTab = $('notesPreviewTab');
    if (notesPreviewTab) {
      notesPreviewTab.addEventListener('click', function () {
        saveNotesFromDrawer();
        showPreviewTab();
      });
    }
    if (els.notesTextarea) {
      els.notesTextarea.addEventListener('keydown', function (e) {
        e.stopPropagation();
      });
      els.notesTextarea.addEventListener('blur', saveNotesFromDrawer);
    }
    if (els.notesTitleInput) {
      els.notesTitleInput.addEventListener('keydown', function (e) {
        e.stopPropagation();
      });
      els.notesTitleInput.addEventListener('blur', saveNotesFromDrawer);
    }

    var linkCancelBtn = $('linkCancelBtn');
    if (linkCancelBtn) {
      linkCancelBtn.addEventListener('click', function () {
        hideModal('linkModal');
      });
    }
    var unlinkBtn = $('unlinkBtn');
    if (unlinkBtn) {
      unlinkBtn.addEventListener('click', function () {
        var map = getActiveMap();
        if (map && ui.linkTargetNodeId && map.nodes[ui.linkTargetNodeId]) {
          map.nodes[ui.linkTargetNodeId].linkedMapId = null;
          pushHistory();
          renderCanvas();
          scheduleSave();
        }
        hideModal('linkModal');
      });
    }

    var codeModalSaveBtn = $('codeModalSaveBtn');
    if (codeModalSaveBtn) {
      codeModalSaveBtn.addEventListener('click', saveCodeModal);
    }
    var codeModalCancelBtn = $('codeModalCancelBtn');
    if (codeModalCancelBtn) {
      codeModalCancelBtn.addEventListener('click', closeCodeModal);
    }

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
        var s = ta.selectionStart,
          en = ta.selectionEnd;

        // ---------- Escape ----------
        if (e.key === 'Escape') {
          closeCodeModal();
          return;
        }

        // ---------- Tab: insert 2 spaces (selection-aware for multi-line indent) ----------
        if (e.key === 'Tab') {
          e.preventDefault();
          if (s !== en && val.slice(s, en).indexOf('\n') > -1) {
            // multi-line selection: indent/outdent every selected line
            var startLine = getLineStart(val, s);
            var endLine = val.indexOf('\n', en);
            if (endLine === -1) {
              endLine = val.length;
            }
            var block = val.slice(startLine, endLine);
            var lines = block.split('\n');
            if (e.shiftKey) {
              lines = lines.map(function (l) {
                return l.replace(/^ {1,2}/, '');
              });
            } else {
              lines = lines.map(function (l) {
                return '  ' + l;
              });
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
          var open = e.key,
            close = BRACKET_PAIRS[e.key];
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
          var before = val[s - 1],
            after = val[s];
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
    if (deleteSingleNodeBtn) {
      deleteSingleNodeBtn.addEventListener('click', function () {
        var map = getActiveMap();
        if (map && ui.deleteTargetNodeId) {
          deleteNodeOrphanChildren(map, ui.deleteTargetNodeId);
          ui.selectedIds = [];
          pushHistory();
          renderCanvas();
          scheduleSave();
        }
        hideModal('deleteModal');
      });
    }
    var deleteBranchBtn = $('deleteBranchBtn');
    if (deleteBranchBtn) {
      deleteBranchBtn.addEventListener('click', function () {
        var map = getActiveMap();
        if (map && ui.deleteTargetNodeId) {
          deleteNodeBranch(map, ui.deleteTargetNodeId);
          ui.selectedIds = [];
          pushHistory();
          renderCanvas();
          scheduleSave();
        }
        hideModal('deleteModal');
      });
    }
    var deleteCancelBtn = $('deleteCancelBtn');
    if (deleteCancelBtn) {
      deleteCancelBtn.addEventListener('click', function () {
        hideModal('deleteModal');
      });
    }

    window.addEventListener('resize', function () {
      /* no-op, viewport-relative */
    });
  }

  /* ---------------- INIT ---------------- */
  function seedStarterMap() {
    var map = createMap('My First Mind Map', null);
    var root = map.nodes[map.rootId];
    root.text = 'My First Mind Map';
    var c1 = addChildNode(map, root.id, 'Getting Started');
    var c2 = addChildNode(map, root.id, 'Ideas');
    c1.notes =
      'Double-click a node to edit it. Press Tab to add a subtopic, Enter to add a sibling.';
    c2.notes = 'Use the toolbar to color, add notes, or link nodes to other mind maps.';
    state.maps.push(map);
    state.activeMapId = map.id;
    persistNow();
  }

  function toggleCodeNode() {
    var map = getActiveMap();
    if (!map || !ui.selectedIds.length) {
      return;
    }
    ui.selectedIds.forEach(function (id) {
      var node = map.nodes[id];
      if (node) {
        node.isCode = !node.isCode;
      }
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
        getState: () => state,
        setState: (s) => {
          state.folders = s.folders || [];
          state.maps = s.maps || [];
          state.activeMapId = s.activeMapId ?? null;
        },
        getActiveMap: () => getActiveMap(),
        getMap: (id) => getMap(id),
        // pure functions
        computeLayout,
        visibleNodeIds,
        collectSubtreeIds,
        deleteNodeBranch,
        deleteNodeOrphanChildren,
        snapshotMap,
        applySnapshot,
        subtreeSpan,
        levelOf,
        clamp,
        escapeHtml,
        uid,
        computePdfLayout,
        // history
        getHistory: () => ({ stack: history.stack.slice(), index: history.index }),
        pushHistory: () => pushHistory(),
        // ui internals
        getUi: () => ui,
        resolveNodeColor,
      };
    }

    if (loadState()) {
      state.maps.forEach(function (m) {
        m.offsets = m.offsets || {};
        m.layout = m.layout || 'star';
        m.viewport = m.viewport || { pan: { x: 0, y: 0 }, zoom: 1 };
        m.description = m.description || '';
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

    setRenderHandlers({
      showModal,
      moveMapToFolder,
      quickCreateMapInFolder,
      renameFolder,
      deleteFolder,
      exportFolderAsZip,
      exportUnfiledAsZip,
      switchToMap,
      renameMap,
      deleteMap,
      commitEdit,
      cancelEdit,
      startNodeResize,
      openCodeModal,
    });

    resetHistoryForActiveMap();
    setupCanvasInteraction();
    setupNodeInteraction();
    setupKeyboard();
    wireUI();
    renderAll();

    if (shouldAutoStartTour()) {
      setTimeout(promptForTour, 500);
    }

    if (window.lucide) {
      lucide.createIcons();
    }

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
