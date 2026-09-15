import { state, ui, history, scheduleSave } from './state.js';
import { pushHistory } from './history.js';
import { computeLayout, visibleNodeIds, levelOf } from './layout.js';
import { getActiveMap } from './model.js';
import { resolveNodeColor } from './colors.js';
import { $, escapeHtml } from './utils.js';

/* ---------------- DOM ELEMENT CACHE ---------------- */

export const els = {};

export function cacheEls() {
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

/* ---------------- HANDLERS (dependency injection) ----------------
 *
 * The render layer needs to call into the interaction layer
 * (rename / delete / switch / edit / resize / etc). Rather than
 * importing those — which would create a cycle — the entry point
 * injects them at startup via setRenderHandlers().
 *
 * Every key in here MUST be populated before the first render.
 */

const handlers = {};

export function setRenderHandlers(h) {
  Object.assign(handlers, h);
}

/* ---------------- COMBINED ---------------- */

export function renderAll() {
  renderSidebar();
  renderTopbar();
  renderCanvas();
  updateToolbarState();
}

/* ---------------- SIDEBAR ---------------- */

export function renderSidebar() {
  if (!els.folderList) {
    return;
  }
  els.folderList.innerHTML = '';

  var topLevel = state.folders.filter(function (f) {
    return !f.parentId;
  });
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
  head.style.paddingLeft = 8 + depth * 4 + 'px';

  head.innerHTML =
    '<span class="chevron">▶</span>' +
    '<span class="folder-name-label">' +
    escapeHtml(folder.name) +
    '</span>' +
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
        ui.pendingFolderParentId = folder.id;
        var t = $('folderModalTitle');
        if (t) {
          t.textContent = 'New Subfolder';
        }
        if (els.folderNameInput) {
          els.folderNameInput.value = '';
        }
        handlers.showModal('folderModal');
        setTimeout(function () {
          if (els.folderNameInput) {
            els.folderNameInput.focus();
          }
        }, 0);
      } else if (act === 'add-map') {
        handlers.quickCreateMapInFolder(folder.id);
      } else if (act === 'rename') {
        handlers.renameFolder(folder);
      } else if (act === 'delete') {
        handlers.deleteFolder(folder.id);
      } else if (act === 'download') {
        handlers.exportFolderAsZip(folder);
      }
      return;
    }
    ui.openFolders[folder.id] = !(ui.openFolders[folder.id] !== false);
    renderSidebar();
  });

  head.addEventListener('dragover', function (e) {
    e.preventDefault();
    head.classList.add('drag-over');
  });
  head.addEventListener('dragleave', function () {
    head.classList.remove('drag-over');
  });
  head.addEventListener('drop', function (e) {
    e.preventDefault();
    head.classList.remove('drag-over');
    if (ui.draggedMapId) {
      handlers.moveMapToFolder(ui.draggedMapId, folder.id);
    }
  });

  groupEl.appendChild(head);

  if (isOpen) {
    var childFolders = state.folders.filter(function (f) {
      return f.parentId === folder.id;
    });
    childFolders.forEach(function (cf) {
      groupEl.appendChild(buildFolderNode(cf, depth + 1));
    });

    var mapsWrap = document.createElement('div');
    mapsWrap.className = 'folder-maps mindmaps-list';
    mapsWrap.style.paddingLeft = depth * 4 + 'px';
    var mapsInFolder = state.maps.filter(function (m) {
      return m.folderId === folder.id;
    });
    mapsInFolder.forEach(function (m) {
      mapsWrap.appendChild(buildMapItem(m));
    });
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
        ui.pendingFolderParentId = null;
        var t = $('folderModalTitle');
        if (t) {
          t.textContent = 'New Folder';
        }
        if (els.folderNameInput) {
          els.folderNameInput.value = '';
        }
        handlers.showModal('folderModal');
        setTimeout(function () {
          if (els.folderNameInput) {
            els.folderNameInput.focus();
          }
        }, 0);
      } else if (act === 'add-map') {
        handlers.quickCreateMapInFolder(null);
      } else if (act === 'download') {
        handlers.exportUnfiledAsZip();
      }
      return;
    }
    ui.openFolders['__unfiled__'] = !(ui.openFolders['__unfiled__'] !== false);
    renderSidebar();
  });

  head.addEventListener('dragover', function (e) {
    e.preventDefault();
    head.classList.add('drag-over');
  });
  head.addEventListener('dragleave', function () {
    head.classList.remove('drag-over');
  });
  head.addEventListener('drop', function (e) {
    e.preventDefault();
    head.classList.remove('drag-over');
    if (ui.draggedMapId) {
      handlers.moveMapToFolder(ui.draggedMapId, null);
    }
  });

  groupEl.appendChild(head);

  if (isOpen) {
    var mapsWrap = document.createElement('div');
    mapsWrap.className = 'folder-maps mindmaps-list';
    var mapsInFolder = state.maps.filter(function (m) {
      return !m.folderId;
    });
    mapsInFolder.forEach(function (m) {
      mapsWrap.appendChild(buildMapItem(m));
    });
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
    '<span class="map-name-label">' +
    escapeHtml(m.name) +
    '</span>' +
    '<span class="item-rename-icon" title="Rename map"><i data-lucide="pencil"></i></span>' +
    '<span class="map-del" title="Delete map"><i data-lucide="x"></i></span>';
  item.addEventListener('click', function (e) {
    if (e.target.closest('.map-del') || e.target.closest('.item-rename-icon')) {
      return;
    }
    handlers.switchToMap(m.id);
  });
  item.querySelector('.item-rename-icon').addEventListener('click', function (e) {
    e.stopPropagation();
    handlers.renameMap(m);
  });
  item.querySelector('.map-del').addEventListener('click', function (e) {
    e.stopPropagation();
    handlers.deleteMap(m.id);
  });
  item.addEventListener('dragstart', function () {
    ui.draggedMapId = m.id;
  });
  item.addEventListener('dragend', function () {
    ui.draggedMapId = null;
  });
  return item;
}

/* ---------------- TOPBAR ---------------- */

export function renderTopbar() {
  var map = getActiveMap();
  if (els.mapTitle) {
    els.mapTitle.textContent = map ? map.name : 'No map';
  }
  if (els.layoutSelect && map) {
    els.layoutSelect.value = map.layout;
  }
}

/* ---------------- CANVAS ---------------- */

export function renderCanvas() {
  var map = getActiveMap();
  if (!els.nodesLayer || !els.connectionsLayer) {
    return;
  }
  els.nodesLayer.innerHTML = '';
  els.connectionsLayer.innerHTML = '';
  if (!map || !map.rootId) {
    return;
  }

  var positions = computeLayout(map);
  ui.lastPositions = positions;
  var visible = visibleNodeIds(map);
  var visibleSet = {};
  visible.forEach(function (id) {
    visibleSet[id] = true;
  });

  // ---------- connections ----------
  var svgParts = [];
  visible.forEach(function (id) {
    var node = map.nodes[id];
    if (!node || !node.parentId) {
      return;
    }
    if (!visibleSet[node.parentId]) {
      return;
    }
    var p1 = positions[node.parentId],
      p2 = positions[id];
    if (!p1 || !p2) {
      return;
    }
    var lvl = levelOf(map, id);
    var strokeW = lvl === 1 ? 2.6 : lvl === 2 ? 1.8 : 1.3;
    var dash = lvl >= 3 ? ' stroke-dasharray="5,4"' : '';
    var dx = p2.x - p1.x;
    var c1x, c1y, c2x, c2y;
    if (map.layout === 'down') {
      c1x = p1.x;
      c1y = p1.y + (p2.y - p1.y) * 0.5;
      c2x = p2.x;
      c2y = p1.y + (p2.y - p1.y) * 0.5;
    } else {
      c1x = p1.x + dx * 0.5;
      c1y = p1.y;
      c2x = p1.x + dx * 0.5;
      c2y = p2.y;
    }
    var d =
      'M ' +
      p1.x +
      ' ' +
      p1.y +
      ' C ' +
      c1x +
      ' ' +
      c1y +
      ', ' +
      c2x +
      ' ' +
      c2y +
      ', ' +
      p2.x +
      ' ' +
      p2.y;
    svgParts.push(
      '<path d="' +
        d +
        '" fill="none" stroke="var(--accent)" stroke-opacity="0.55" stroke-width="' +
        strokeW +
        '"' +
        dash +
        '/>'
    );
  });
  els.connectionsLayer.innerHTML = svgParts.join('');

  // ---------- nodes ----------
  var CLAMP_THRESHOLD = 140;

  visible.forEach(function (id) {
    var node = map.nodes[id];
    var pos = positions[id];
    if (!node || !pos) {
      return;
    }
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
    if (node.linkedMapId) {
      el.classList.add('linked');
    }
    if (ui.selectedIds.indexOf(id) > -1) {
      el.classList.add('selected');
    }
    if (ui.searchMatches.indexOf(id) > -1) {
      el.classList.add('match-pulse');
    }

    if (node.notes && node.notes.trim()) {
      var notesDot = document.createElement('span');
      notesDot.className = 'node-notes-indicator';
      notesDot.title = 'This node has notes';
      el.appendChild(notesDot);
    }

    if (node.width) {
      el.style.width = node.width + 'px';
    }
    if (node.height) {
      el.style.height = node.height + 'px';
    }

    if (ui.editingId === id && !node.isCode) {
      // ---------- EDIT MODE ----------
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
      ta.addEventListener('input', function () {
        autoGrow(ta);
      });
      ta.addEventListener('keydown', function (e) {
        e.stopPropagation();
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          handlers.commitEdit(id, ta.value);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          handlers.cancelEdit();
        }
      });
      ta.addEventListener('blur', function () {
        if (ui.editingId === id) {
          handlers.commitEdit(id, ta.value);
        }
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
        viewBtn.addEventListener('mousedown', function (e) {
          e.stopPropagation();
        });
        viewBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          handlers.openCodeModal(id);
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
          expandBtn.addEventListener('mousedown', function (e) {
            e.stopPropagation();
          });
          expandBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            if (ui.expandedNodes.has(id)) {
              ui.expandedNodes.delete(id);
            } else {
              ui.expandedNodes.add(id);
            }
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
      toggle.addEventListener('mousedown', function (e) {
        e.stopPropagation();
      });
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
        handlers.startNodeResize(id, el, e);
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

export function applyTransform() {
  if (!els.canvasWorld) {
    return;
  }
  els.canvasWorld.style.transform =
    'translate(' + ui.pan.x + 'px, ' + ui.pan.y + 'px) scale(' + ui.zoom + ')';
}

export function updateToolbarState() {
  var hasSel = ui.selectedIds.length > 0;
  ['tbAddSub', 'tbAddSibling', 'tbNotes', 'tbLink', 'tbDelete', 'tbRename', 'tbCode'].forEach(
    function (id) {
      var b = $(id);
      if (b) {
        b.disabled = !hasSel;
        b.style.opacity = hasSel ? '1' : '0.4';
      }
    }
  );
  var undoBtn = $('undoBtn'),
    redoBtn = $('redoBtn');
  if (undoBtn) {
    undoBtn.style.opacity = history.index > 0 ? '1' : '0.4';
  }
  if (redoBtn) {
    redoBtn.style.opacity = history.index < history.stack.length - 1 ? '1' : '0.4';
  }
}

export function centerOnRoot() {
  var viewport = els.canvasViewport;
  if (!viewport) {
    return;
  }
  var rect = viewport.getBoundingClientRect();
  ui.pan.x = rect.width / 2;
  ui.pan.y = rect.height / 2;
  ui.zoom = 1;
  applyTransform();
}
