import { state, ui, scheduleSave } from './state.js';
import { getActiveMap } from './model.js';
import { pushHistory } from './history.js';
import { els, renderCanvas } from './render.js';
import { $, escapeHtml } from './utils.js';
import { showModal, hideModal } from './modals.js';

/* ---------------- NOTES DRAWER ---------------- */

export function openNotesDrawer() {
  var map = getActiveMap();
  if (!map || !ui.selectedIds.length) {
    return;
  }
  var id = ui.selectedIds[ui.selectedIds.length - 1];
  var node = map.nodes[id];
  if (!node) {
    return;
  }
  ui.notesNodeId = id;
  if (els.notesTitleInput) {
    els.notesTitleInput.value = node.text;
  }
  if (els.notesTextarea) {
    els.notesTextarea.value = node.notes || '';
  }
  if (node.notes && node.notes.trim()) {
    showPreviewTab();
  } else {
    showWriteTab();
  }
  if (els.notesDrawer) {
    els.notesDrawer.classList.add('open');
  }
}

export function closeNotesDrawer() {
  if (els.notesDrawer) {
    els.notesDrawer.classList.remove('open');
  }
  ui.notesNodeId = null;
}

export function showWriteTab() {
  var wt = $('notesWriteTab'),
    pt = $('notesPreviewTab');
  if (wt) {
    wt.classList.add('active');
  }
  if (pt) {
    pt.classList.remove('active');
  }
  if (els.notesTextarea) {
    els.notesTextarea.hidden = false;
  }
  if (els.notesPreview) {
    els.notesPreview.hidden = true;
  }
}

export function showPreviewTab() {
  var wt = $('notesWriteTab'),
    pt = $('notesPreviewTab');
  if (wt) {
    wt.classList.remove('active');
  }
  if (pt) {
    pt.classList.add('active');
  }
  if (els.notesTextarea) {
    els.notesTextarea.hidden = true;
  }
  if (els.notesPreview) {
    els.notesPreview.hidden = false;
    var raw = els.notesTextarea ? els.notesTextarea.value : '';
    var html;
    try {
      html = window.marked && window.marked.parse ? window.marked.parse(raw) : escapeHtml(raw);
    } catch (e) {
      html = escapeHtml(raw);
    }
    if (window.DOMPurify && window.DOMPurify.sanitize) {
      els.notesPreview.innerHTML = window.DOMPurify.sanitize(html);
    } else {
      els.notesPreview.textContent = raw;
    }
  }
}

export function saveNotesFromDrawer() {
  var map = getActiveMap();
  if (!map || !ui.notesNodeId) {
    return;
  }
  var node = map.nodes[ui.notesNodeId];
  if (!node) {
    return;
  }
  node.notes = els.notesTextarea ? els.notesTextarea.value : node.notes;
  if (els.notesTitleInput) {
    node.text = els.notesTitleInput.value;
  }
  pushHistory();
  renderCanvas();
  scheduleSave();
}

/* ---------------- CODE MODAL ---------------- */

var codeModalNodeId = null;

export function openCodeModal(id) {
  var map = getActiveMap();
  var node = map && map.nodes[id];
  if (!node) {
    return;
  }
  codeModalNodeId = id;
  var ta = $('codeModalTextarea');
  if (ta) {
    ta.value = node.text || '';
  }
  showModal('codeModal');
  setTimeout(function () {
    if (ta) {
      ta.focus();
    }
  }, 0);
}

export function closeCodeModal() {
  hideModal('codeModal');
  codeModalNodeId = null;
}

export function saveCodeModal() {
  var map = getActiveMap();
  if (!map || !codeModalNodeId) {
    closeCodeModal();
    return;
  }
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

export function openLinkModal() {
  var map = getActiveMap();
  if (!map || !ui.selectedIds.length) {
    return;
  }
  ui.linkTargetNodeId = ui.selectedIds[ui.selectedIds.length - 1];
  var node = map.nodes[ui.linkTargetNodeId];
  if (!els.linkMapList) {
    return;
  }
  els.linkMapList.innerHTML = '';
  state.maps.forEach(function (m) {
    if (m.id === map.id) {
      return;
    }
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
