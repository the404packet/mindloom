import {
  LEVEL_V_GAP,
  LEVEL_H_GAP,
  DEFAULT_NODE_W,
  DEFAULT_NODE_H,
  MIN_NODE_GAP,
} from './constants.js';

/* ---------------- SPAN HELPERS ---------------- */

export function nodeSpan(map, id, axis) {
  var node = map.nodes[id];
  var size = node
    ? axis === 'h'
      ? node.width || DEFAULT_NODE_W
      : node.height || DEFAULT_NODE_H
    : axis === 'h'
      ? DEFAULT_NODE_W
      : DEFAULT_NODE_H;
  return size + MIN_NODE_GAP;
}

export function subtreeSpan(map, id, axis) {
  var node = map.nodes[id];
  if (!node) {
    return nodeSpan(map, id, axis);
  }
  var own = nodeSpan(map, id, axis);
  if (node.collapsed || !node.children.length) {
    return own;
  }
  var sum = 0;
  node.children.forEach(function (cid) {
    sum += subtreeSpan(map, cid, axis);
  });
  return Math.max(own, sum);
}

/* ---------------- MAIN LAYOUT ---------------- */

export function computeLayout(map) {
  var positions = {};
  if (!map.rootId || !map.nodes[map.rootId]) {
    return positions;
  }

  if (map.layout === 'down') {
    (function place(id, depth, xStart, xEnd) {
      var node = map.nodes[id];
      if (!node) {
        return;
      }
      positions[id] = { x: (xStart + xEnd) / 2, y: depth * LEVEL_V_GAP };
      if (node.collapsed || !node.children.length) {
        return;
      }
      var cursor = xStart;
      node.children.forEach(function (cid) {
        var w = subtreeSpan(map, cid, 'h');
        place(cid, depth + 1, cursor, cursor + w);
        cursor += w;
      });
    })(
      map.rootId,
      0,
      -subtreeSpan(map, map.rootId, 'h') / 2,
      subtreeSpan(map, map.rootId, 'h') / 2
    );
  } else if (map.layout === 'right') {
    (function place(id, depth, yStart, yEnd) {
      var node = map.nodes[id];
      if (!node) {
        return;
      }
      positions[id] = { x: depth * LEVEL_H_GAP, y: (yStart + yEnd) / 2 };
      if (node.collapsed || !node.children.length) {
        return;
      }
      var cursor = yStart;
      node.children.forEach(function (cid) {
        var h = subtreeSpan(map, cid, 'v');
        place(cid, depth + 1, cursor, cursor + h);
        cursor += h;
      });
    })(
      map.rootId,
      0,
      -subtreeSpan(map, map.rootId, 'v') / 2,
      subtreeSpan(map, map.rootId, 'v') / 2
    );
  } else {
    // star
    positions[map.rootId] = { x: 0, y: 0 };
    var rootNode = map.nodes[map.rootId];
    var leftKids = [],
      rightKids = [];
    rootNode.children.forEach(function (c, i) {
      (i % 2 === 0 ? rightKids : leftKids).push(c);
    });

    function placeBranch(id, depth, yStart, yEnd, sign) {
      var node = map.nodes[id];
      if (!node) {
        return;
      }
      positions[id] = { x: sign * depth * LEVEL_H_GAP, y: (yStart + yEnd) / 2 };
      if (node.collapsed || !node.children.length) {
        return;
      }
      var cursor = yStart;
      node.children.forEach(function (cid) {
        var h = subtreeSpan(map, cid, 'v');
        placeBranch(cid, depth + 1, cursor, cursor + h, sign);
        cursor += h;
      });
    }
    function layoutSide(kids, sign) {
      var heights = kids.map(function (c) {
        return subtreeSpan(map, c, 'v');
      });
      var total = heights.reduce(function (a, b) {
        return a + b;
      }, 0);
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

/* ---------------- VISIBILITY & DEPTH ---------------- */

export function visibleNodeIds(map) {
  var out = [];
  if (!map.rootId) {
    return out;
  }
  (function walk(id) {
    var node = map.nodes[id];
    if (!node) {
      return;
    }
    out.push(id);
    if (!node.collapsed) {
      node.children.forEach(walk);
    }
  })(map.rootId);
  return out;
}

export function levelOf(map, nodeId) {
  var depth = 0;
  var node = map.nodes[nodeId];
  while (node && node.parentId) {
    depth++;
    node = map.nodes[node.parentId];
  }
  return depth;
}
