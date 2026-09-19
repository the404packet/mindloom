import { uid } from './utils.js';
import { state } from './state.js';

/* ---------------- NODE / MAP CREATION ---------------- */

export function createNode(text, parentId) {
  return {
    id: uid(),
    text: text || '',
    parentId: parentId || null,
    children: [],
    collapsed: false,
    color: 'default',
    notes: '',
    linkedMapId: null,
  };
}

export function createMap(name, folderId) {
  var root = createNode(name || 'New Mind Map', null);
  var map = {
    id: uid(),
    name: name || 'New Mind Map',
    folderId: folderId || null,
    rootId: root.id,
    nodes: {},
    offsets: {},
    layout: 'star',
    viewport: { pan: { x: 0, y: 0 }, zoom: 1 },
    description: '',
  };
  map.nodes[root.id] = root;
  return map;
}

/* ---------------- LOOKUP ---------------- */

export function getMap(id) {
  for (var i = 0; i < state.maps.length; i++) {
    if (state.maps[i].id === id) {
      return state.maps[i];
    }
  }
  return null;
}

export function getActiveMap() {
  return getMap(state.activeMapId);
}

/* ---------------- MUTATION ---------------- */

export function addChildNode(map, parentId, text) {
  var node = createNode(text || '', parentId);
  map.nodes[node.id] = node;
  var parent = map.nodes[parentId];
  if (parent) {
    parent.children.push(node.id);
  }
  return node;
}

export function addSiblingNode(map, siblingId, text) {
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

export function collectSubtreeIds(map, nodeId, out) {
  out = out || [];
  out.push(nodeId);
  var node = map.nodes[nodeId];
  if (node) {
    node.children.forEach(function (c) {
      collectSubtreeIds(map, c, out);
    });
  }
  return out;
}

export function deleteNodeOrphanChildren(map, nodeId) {
  var node = map.nodes[nodeId];
  if (!node) {
    return;
  }
  var parentId = node.parentId;
  var parent = parentId ? map.nodes[parentId] : null;
  if (parent) {
    var idx = parent.children.indexOf(nodeId);
    var childIds = node.children.slice();
    var args = [idx, 1].concat(childIds);
    Array.prototype.splice.apply(parent.children, args);
    childIds.forEach(function (cid) {
      var c = map.nodes[cid];
      if (c) {
        c.parentId = parentId;
      }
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

export function deleteNodeBranch(map, nodeId) {
  if (!map || map.rootId === nodeId) {
    return;
  } // NEVER allow root node deletion
  var node = map.nodes[nodeId];
  if (!node) {
    return;
  }
  var parentId = node.parentId;
  var parent = parentId ? map.nodes[parentId] : null;
  if (parent) {
    var idx = parent.children.indexOf(nodeId);
    if (idx > -1) {
      parent.children.splice(idx, 1);
    }
  }
  var ids = collectSubtreeIds(map, nodeId);
  ids.forEach(function (id) {
    delete map.nodes[id];
    delete map.offsets[id];
  });
}
