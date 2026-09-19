import { $ } from './utils.js';
import { persistNow } from './state.js';
import { DEFAULT_STYLE } from './export/pdf/styles.js';
import { computeLayout } from './export/pdf/layout.js';
import { renderPreview } from './export/pdf/html-target.js';
import { exportPdf } from './export/pdf/pdf-target.js';

var style = null;
var currentMap = null;
var isDirty = false;

export function openExportPage(map) {
  currentMap = map;
  style = Object.assign({}, DEFAULT_STYLE);
  style.description = map.description || '';

  var nameEl = $('exportPageMapName');
  if (nameEl) nameEl.textContent = map.name || 'Untitled';

  wireControls();
  renderEmptyLeavesList();
  renderOrderTree();
  updatePreview();
  clearDirty();
}

function wireControls() {
  bind('#optIncludeIndex', 'checked', 'includeIndex', 'checkbox', toggleIndexLevels);
  bindLevels();
  bind('#optIncludeMetadata', 'checked', 'includeMetadata', 'checkbox');
  bind('#optPageBreakPerH1', 'checked', 'pageBreakPerH1', 'checkbox');

  document.querySelectorAll('input[name="emptyLeaves"]').forEach(function (el) {
    el.addEventListener('change', function () {
      style.emptyLeaves = el.value;
      markDirty();
    });
  });

  bind('#optFont', 'value', 'font', 'string');
  bind('#optFontSize', 'value', 'baseFontSize', 'number', updateFontSizeLabel);
  bind('#optLineHeight', 'value', 'lineHeight', 'number', updateLineHeightLabel);
  bind('#optTextColor', 'value', 'textColor', 'string');
  bind('#optHeadingWeight', 'value', 'headingWeight', 'string');
  bind('#optHeadingsBold', 'checked', 'headingsBold', 'checkbox');
  bind('#optBodyItalic', 'checked', 'bodyItalic', 'checkbox');
  bind('#optCodeSize', 'value', 'codeFontSize', 'number', updateCodeSizeLabel);
  bind('#optCodeBorder', 'checked', 'codeBorder', 'checkbox');

  var desc = $('optDescription');
  if (desc) {
    desc.value = style.description || '';
    desc.addEventListener('input', function () {
      style.description = desc.value;
      markDirty();
    });
  }

  var refreshBtn = $('previewRefreshBtn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', function () {
      updatePreview();
      clearDirty();
    });
  }

  var back = $('exportPageBack');
  if (back) {
    back.addEventListener('click', function (e) {
      e.preventDefault();
      currentMap.description = style.description;
      persistNow();

      var params = new URLSearchParams(location.search);
      var isTest = params.has('test');
      var url = 'index.html?map=' + encodeURIComponent(currentMap.id);
      if (isTest) url += '&test=1';
      location.href = url;
    });
  }

  var gen = $('exportPageGenerate');
  if (gen) gen.addEventListener('click', onGenerate);
}

function bind(sel, prop, key, type, extra) {
  var el = document.querySelector(sel);
  if (!el) return;

  function update() {
    style[key] =
      type === 'checkbox' ? el.checked : type === 'number' ? parseFloat(el.value) : el.value;
    if (extra) extra();
    markDirty();
  }

  el.addEventListener('input', update);
  el.addEventListener('change', update);
}

function markDirty() {
  isDirty = true;
  var badge = document.getElementById('previewStale');
  var btn = document.getElementById('previewRefreshBtn');
  if (badge) badge.hidden = false;
  if (btn) btn.classList.add('dirty');
}

function clearDirty() {
  isDirty = false;
  var badge = document.getElementById('previewStale');
  var btn = document.getElementById('previewRefreshBtn');
  if (badge) badge.hidden = true;
  if (btn) btn.classList.remove('dirty');
}

function bindLevels() {
  document.querySelectorAll('[data-index-level]').forEach(function (el) {
    el.addEventListener('change', function () {
      var level = parseInt(el.dataset.indexLevel, 10);
      var idx = style.indexLevels.indexOf(level);
      if (el.checked && idx === -1) style.indexLevels.push(level);
      if (!el.checked && idx > -1) style.indexLevels.splice(idx, 1);
      style.indexLevels.sort();
      markDirty();
    });
  });
}

function updateFontSizeLabel() {
  var el = $('optFontSizeVal');
  if (el) el.textContent = style.baseFontSize + 'pt';
}
function updateLineHeightLabel() {
  var el = $('optLineHeightVal');
  if (el) el.textContent = String(style.lineHeight);
}
function updateCodeSizeLabel() {
  var el = $('optCodeSizeVal');
  if (el) el.textContent = style.codeFontSize + 'pt';
}

function toggleIndexLevels() {
  var row = $('indexLevelsRow');
  if (row) row.style.display = style.includeIndex ? '' : 'none';
}

function renderEmptyLeavesList() {
  var list = $('emptyLeavesList');
  if (!list || !currentMap) return;
  list.innerHTML = '';

  var empties = [];
  Object.keys(currentMap.nodes).forEach(function (id) {
    var n = currentMap.nodes[id];
    if (n.children.length === 0 && !n.isCode && (!n.notes || !n.notes.trim())) {
      empties.push(n);
    }
  });

  if (!empties.length) {
    list.innerHTML =
      '<span style="font-size:11.5px;color:var(--text-muted);">No empty leaves</span>';
    return;
  }

  empties.forEach(function (n) {
    var label = document.createElement('label');
    label.className = 'export-check';
    label.innerHTML =
      '<input type="checkbox" data-empty-id="' +
      n.id +
      '">' +
      '<span class="' +
      (n.text ? '' : 'empty') +
      '">' +
      escapeHtml(n.text || '(untitled)') +
      '</span>';
    label.querySelector('input').addEventListener('change', function () {
      var idx = style.emptyLeavesIncluded.indexOf(n.id);
      if (this.checked && idx === -1) style.emptyLeavesIncluded.push(n.id);
      if (!this.checked && idx > -1) style.emptyLeavesIncluded.splice(idx, 1);
      style.emptyLeaves = 'custom';
      markDirty();
    });
    list.appendChild(label);
  });
}

function renderOrderTree() {
  var tree = $('exportOrderTree');
  if (!tree || !currentMap) return;
  tree.innerHTML = '';

  (function walk(id, depth) {
    var node = currentMap.nodes[id];
    if (!node) return;
    var row = document.createElement('div');
    row.className = 'order-node level-' + Math.min(depth, 4);
    row.draggable = true;
    row.dataset.id = id;

    var isEmpty = !node.isCode && node.children.length === 0 && (!node.notes || !node.notes.trim());

    row.innerHTML =
      '<span class="grip">⋮⋮</span>' +
      '<span class="label">' +
      escapeHtml(node.text || '(untitled)') +
      '</span>' +
      (isEmpty ? '<span class="empty-tag">empty</span>' : '');
    tree.appendChild(row);

    node.children.forEach(function (cid) {
      walk(cid, depth + 1);
    });
  })(currentMap.rootId, 0);
}

function updatePreview() {
  var container = $('exportPreview');
  if (!container || !currentMap) return;
  var plan = computeLayout(currentMap, style);
  renderPreview(container, currentMap, style, plan);
}

async function onGenerate() {
  if (!currentMap) return;

  var btn = $('exportPageGenerate');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Generating…';
  }

  currentMap.description = style.description;
  persistNow();

  try {
    await exportPdf(currentMap, style);
    setTimeout(function () {
      location.href = 'index.html?map=' + encodeURIComponent(currentMap.id);
    }, 400);
  } catch (e) {
    alert('PDF generation failed: ' + e.message);
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i data-lucide="download"></i> Generate PDF';
      if (window.lucide) lucide.createIcons();
    }
  }
}

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
