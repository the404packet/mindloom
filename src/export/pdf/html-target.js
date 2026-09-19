import { headingScale, hexToRgb } from './styles.js';
import { renderMarkdown } from './markdown.js';

/**
 * Render the document into `container` for on-screen preview.
 * Uses the same layout logic and same markdown tokens as the PDF.
 */
export function renderPreview(container, map, style, plan) {
  container.innerHTML = '';
  container.style.fontFamily = "'" + style.font + "', system-ui, sans-serif";
  container.style.fontSize = style.baseFontSize + 'pt';
  container.style.lineHeight = String(style.lineHeight);
  container.style.color = style.textColor;
  if (style.bodyItalic) container.style.fontStyle = 'italic';

  // Cover
  var cover = document.createElement('div');
  cover.style.marginBottom = '40px';
  cover.innerHTML =
    '<h1 style="font-size:32px;margin:0 0 12px;">' +
    escapeHtml(map.name || 'Untitled') +
    '</h1>' +
    (map.description
      ? '<p style="color:#666;margin:0 0 8px;">' + escapeHtml(map.description) + '</p>'
      : '') +
    (style.includeMetadata
      ? '<p style="color:#999;font-size:0.85em;">' +
        Object.keys(map.nodes).length +
        ' nodes • ' +
        new Date().toLocaleDateString(undefined, {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        }) +
        '</p>'
      : '');
  container.appendChild(cover);

  // Index
  if (style.includeIndex) {
    container.appendChild(buildIndexPage(map, style, plan));
  }

  // Body
  var order = buildOrder(map);
  var visible = filterEmpty(order, map, style);
  visible.forEach(function (id) {
    container.appendChild(buildBodyNode(map, id, style));
  });
}

function buildIndexPage(map, style, plan) {
  var wrap = document.createElement('div');
  wrap.className = 'index-page';
  var h = document.createElement('div');
  h.className = 'index-title';
  h.textContent = 'Index';
  wrap.appendChild(h);

  plan.outline.forEach(function (entry) {
    if (style.indexLevels.indexOf(entry.depth + 1) === -1) return;
    var row = document.createElement('div');
    row.className = 'index-entry';
    row.style.paddingLeft = entry.depth * 14 + 'px';
    row.innerHTML =
      '<a href="#pdf-node-' +
      entry.id +
      '">' +
      escapeHtml(entry.text || '(untitled)') +
      '</a>' +
      '<span class="dots"></span>' +
      '<span class="page-num">' +
      entry.page +
      '</span>';
    wrap.appendChild(row);
  });

  return wrap;
}

function buildBodyNode(map, id, style) {
  var node = map.nodes[id];
  var depth = levelOf(map, id);
  var wrap = document.createElement('div');
  wrap.id = 'pdf-node-' + id;

  var tag = depth <= 5 ? 'h' + (depth + 1) : 'p';
  var h = document.createElement(tag);
  if (depth > 5) h.className = 'deep-heading';
  h.textContent = node.text || '(untitled)';
  if (style.headingsBold) h.style.fontWeight = String(style.headingWeight);
  wrap.appendChild(h);

  if (node.isCode && node.text) {
    var pre = document.createElement('pre');
    var code = document.createElement('code');
    code.textContent = node.text;
    pre.appendChild(code);
    wrap.appendChild(pre);
  }

  if (node.notes && node.notes.trim()) {
    var body = document.createElement('div');
    renderMarkdown(node.notes, makeHtmlMarkdownTarget(body));
    wrap.appendChild(body);
  }

  return wrap;
}

function makeHtmlMarkdownTarget(root) {
  return {
    paragraph: function (runs) {
      var p = document.createElement('p');
      appendRuns(p, runs);
      root.appendChild(p);
    },
    inlineHeading: function (runs) {
      var strong = document.createElement('strong');
      appendRuns(strong, runs);
      var p = document.createElement('p');
      p.appendChild(strong);
      root.appendChild(p);
    },
    codeBlock: function (text) {
      var pre = document.createElement('pre');
      var code = document.createElement('code');
      code.textContent = text;
      pre.appendChild(code);
      root.appendChild(pre);
    },
    listItem: function (runs) {
      var li = document.createElement('div');
      li.style.paddingLeft = '20px';
      var bullet = document.createTextNode('• ');
      li.appendChild(bullet);
      appendRuns(li, runs);
      root.appendChild(li);
    },
    blank: function () {
      /* preview handles spacing via CSS */
    },
    hr: function () {
      root.appendChild(document.createElement('hr'));
    },
  };
}

function appendRuns(parent, runs) {
  runs.forEach(function (r) {
    var el = document.createTextNode(r.text);
    var wrap = el;
    if (r.bold) {
      var b = document.createElement('strong');
      b.appendChild(el);
      wrap = b;
    }
    if (r.italic) {
      var i = document.createElement('em');
      i.appendChild(wrap);
      wrap = i;
    }
    if (r.code) {
      var c = document.createElement('code');
      c.appendChild(wrap);
      wrap = c;
    }
    if (r.link) {
      var a = document.createElement('a');
      a.href = r.link;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.appendChild(wrap);
      wrap = a;
    }
    parent.appendChild(wrap);
  });
}

/* ---------------- Utils (mirror pdf-target) ---------------- */

function buildOrder(map) {
  var out = [];
  (function walk(id) {
    out.push(id);
    var node = map.nodes[id];
    if (node) node.children.forEach(walk);
  })(map.rootId);
  return out;
}

function filterEmpty(ids, map, style) {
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

function levelOf(map, id) {
  var depth = 0;
  var node = map.nodes[id];
  while (node && node.parentId) {
    depth++;
    node = map.nodes[node.parentId];
  }
  return depth;
}

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
