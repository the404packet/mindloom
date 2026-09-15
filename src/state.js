import { STORAGE_KEY, SAVE_DEBOUNCE_MS } from './constants.js';

/* ---------------- MODULE-LEVEL SINGLETONS ---------------- */

export const state = {
  folders: [], // {id, name, parentId}
  maps: [], // {id, name, folderId, rootId, nodes:{}, offsets:{}, layout, viewport:{pan,zoom}}
  activeMapId: null,
};

export const ui = {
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
  lastPositions: {},
  pendingFolderParentId: null,
};

export const history = { stack: [], index: -1 };

let saveTimer = null;

/* ---------------- STORAGE ---------------- */

/**
 * Loads persisted state and mutates `state` in place.
 * Returns true if something was loaded, false otherwise.
 *
 * NOTE: mutates `state` — does NOT return a replacement object.
 * This is because `state` is an imported binding and cannot be reassigned.
 */
export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return false;
    }
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.maps) {
      return false;
    }

    state.folders = parsed.folders || [];
    state.maps = parsed.maps || [];
    state.activeMapId = parsed.activeMapId || null;
    return true;
  } catch (e) {
    console.warn('mindloom: failed to parse saved state, starting fresh.', e);
    return false;
  }
}

export function persistNow() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('mindloom: failed to save state.', e);
  }
}

export function scheduleSave() {
  if (saveTimer) {
    clearTimeout(saveTimer);
  }
  saveTimer = setTimeout(function () {
    saveTimer = null;
    persistNow();
  }, SAVE_DEBOUNCE_MS);
}
