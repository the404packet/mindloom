export function computeLayout(map, style) {
  var order = buildOrder(map);
  var visible = filterEmpty(order, map, style);

  var nodePages = {};
  var outline = [];
  var page = 0;
  var pages = [{}];

  var usedHeight = 0;
  var pageHeight = 720;
  var headingHeight = 40;

  visible.forEach(function (id, i) {
    var node = map.nodes[id];
    var depth = levelOf(map, id);

    if (style.pageBreakPerH1 && depth === 0 && i > 0 && usedHeight > 0) {
      page++;
      pages.push({});
      usedHeight = 0;
    }

    if (usedHeight + headingHeight > pageHeight) {
      page++;
      pages.push({});
      usedHeight = 0;
    }

    nodePages[id] = page + 1;
    pages[page][id] = true;
    outline.push({ id: id, text: node.text, depth: depth, page: page + 1 });
    usedHeight += headingHeight;

    if (node.isCode && node.text) {
      var codeLines = node.text.split('\n').length;
      usedHeight += codeLines * 14;
    }
    if (node.notes && node.notes.trim()) {
      var noteLines = Math.ceil(node.notes.length / 80);
      usedHeight += noteLines * 16 + 20;
    }
  });

  return {
    pages: pages,
    outline: outline,
    nodePages: nodePages,
    totalPages: page + 1,
  };
}

export function buildOrder(map) {
  var out = [];
  (function walk(id) {
    out.push(id);
    var node = map.nodes[id];
    if (node) node.children.forEach(walk);
  })(map.rootId);
  return out;
}

export function filterEmpty(ids, map, style) {
  if (style.emptyLeaves === 'include') return ids;

  return ids.filter(function (id) {
    var node = map.nodes[id];
    if (!node) return false;
    if (node.isCode) return true;
    if (node.children.length > 0) return true;
    if (node.notes && node.notes.trim()) return true;
    if (style.emptyLeaves === 'custom') {
      return style.emptyLeavesIncluded.indexOf(id) > -1;
    }
    return false;
  });
}

export function levelOf(map, id) {
  var depth = 0;
  var node = map.nodes[id];
  while (node && node.parentId) {
    depth++;
    node = map.nodes[node.parentId];
  }
  return depth;
}
