import { HISTORY_CAP } from './constants.js';
import { history } from './state.js';
import { getActiveMap } from './model.js';

/* ---------------- SNAPSHOTS ---------------- */

export function snapshotMap(map) {
  return JSON.stringify({
    rootId: map.rootId,
    nodes: map.nodes,
    offsets: map.offsets,
    layout: map.layout,
  });
}

export function pushHistory() {
  var map = getActiveMap();
  if (!map) {
    return;
  }
  var snap = snapshotMap(map);
  if (history.index >= 0 && history.stack[history.index] === snap) {
    return;
  }
  history.stack = history.stack.slice(0, history.index + 1);
  history.stack.push(snap);
  if (history.stack.length > HISTORY_CAP) {
    history.stack.shift();
  }
  history.index = history.stack.length - 1;
}

export function resetHistoryForActiveMap() {
  var map = getActiveMap();
  history.stack = map ? [snapshotMap(map)] : [];
  history.index = 0;
}

export function applySnapshot(snap) {
  var map = getActiveMap();
  if (!map || !snap) {
    return;
  }
  var data = JSON.parse(snap);
  map.rootId = data.rootId;
  map.nodes = data.nodes;
  map.offsets = data.offsets;
  map.layout = data.layout;
}

/* ---------------- STEPS (no rendering) ----------------
 * These only mutate state. The caller (app.js) is responsible
 * for re-rendering and persisting. Keeps history.js free of
 * upward dependencies on the render layer.
 */

export function undoStep() {
  if (history.index <= 0) {
    return false;
  }
  history.index--;
  applySnapshot(history.stack[history.index]);
  return true;
}

export function redoStep() {
  if (history.index >= history.stack.length - 1) {
    return false;
  }
  history.index++;
  applySnapshot(history.stack[history.index]);
  return true;
}
