import { DEFAULT_STYLE, headingScale, hexToRgb } from './styles.js';
import { renderMarkdown } from './markdown.js';
import { computeLayout, buildOrder, filterEmpty, levelOf } from './layout.js';

var PAGE_W = 595.28;
var PAGE_H = 841.89;
var MARGIN_X = 60;
var MARGIN_TOP = 80;
var MARGIN_BOTTOM = 60;
var FOOTER_Y = 30;

export async function exportPdf(map, style) {
  style = Object.assign({}, DEFAULT_STYLE, style);

  var PDFLib = window.PDFLib;
  if (!PDFLib) {
    alert('PDF library not loaded');
    return;
  }

  var pdf = await PDFLib.PDFDocument.create();
  pdf.registerFontkit(window.fontkit);

  var fontUrl = fontUrlFor(style.font);
  var regularFont, boldFont, italicFont, monoFont;
  try {
    var regBytes = await fetch(fontUrl.regular).then(function (r) {
      return r.arrayBuffer();
    });
    regularFont = await pdf.embedFont(regBytes, { subset: true });
    var boldBytes = await fetch(fontUrl.bold).then(function (r) {
      return r.arrayBuffer();
    });
    boldFont = await pdf.embedFont(boldBytes, { subset: true });
    var italicBytes = await fetch(fontUrl.italic).then(function (r) {
      return r.arrayBuffer();
    });
    italicFont = await pdf.embedFont(italicBytes, { subset: true });
  } catch (e) {
    regularFont = await pdf.embedFont(PDFLib.StandardFonts.Helvetica);
    boldFont = await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold);
    italicFont = await pdf.embedFont(PDFLib.StandardFonts.HelveticaOblique);
  }
  try {
    var monoBytes = await fetch(fontUrl.mono).then(function (r) {
      return r.arrayBuffer();
    });
    monoFont = await pdf.embedFont(monoBytes, { subset: true });
  } catch (e) {
    monoFont = await pdf.embedFont(PDFLib.StandardFonts.Courier);
  }

  var plan = computeLayout(map, style);

  var cover = pdf.addPage([PAGE_W, PAGE_H]);
  drawCover(cover, map, style, regularFont, boldFont);

  if (style.includeIndex) {
    var indexPage = pdf.addPage([PAGE_W, PAGE_H]);
    drawIndexPage(indexPage, map, style, plan, regularFont, boldFont, pdf, PDFLib);
  }

  var ctx = makePdfContext(pdf, style, regularFont, boldFont, italicFont, monoFont, PDFLib);
  renderBody(map, style, ctx);

  var allPages = pdf.getPages();
  allPages.forEach(function (p, i) {
    drawFooter(p, i + 1, allPages.length, regularFont, PDFLib);
  });

  attachOutline(pdf, plan, PDFLib);

  var bytes = await pdf.save();
  var blob = new Blob([bytes], { type: 'application/pdf' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = (map.name || 'mindmap').replace(/[^a-z0-9\-_ ]/gi, '_') + '.pdf';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(function () {
    URL.revokeObjectURL(url);
  }, 1000);
}

function makePdfContext(pdf, style, regular, bold, italic, mono, PDFLib) {
  var page = pdf.addPage([PAGE_W, PAGE_H]);
  var cursorY = PAGE_H - MARGIN_TOP;

  function newPageIfNeeded(needed) {
    if (cursorY - needed < MARGIN_BOTTOM) {
      page = pdf.addPage([PAGE_W, PAGE_H]);
      cursorY = PAGE_H - MARGIN_TOP;
    }
  }

  return {
    get page() {
      return page;
    },
    get y() {
      return cursorY;
    },
    set y(v) {
      cursorY = v;
    },
    newPageIfNeeded: newPageIfNeeded,
    regular: regular,
    bold: bold,
    italic: italic,
    mono: mono,
    style: style,
    pdf: pdf,
    PDFLib: PDFLib,
  };
}

function renderBody(map, style, ctx) {
  var order = buildOrder(map);
  var visible = filterEmpty(order, map, style);

  visible.forEach(function (id, i) {
    var node = map.nodes[id];
    if (!node) return;
    var depth = levelOf(map, id);

    if (style.pageBreakPerH1 && depth === 0 && i > 0) {
      ctx.newPageIfNeeded(1e9);
    }

    drawHeading(ctx, node.text, depth);

    if (node.isCode && node.text) {
      drawCodeBlock(ctx, node.text);
    }

    if (node.notes && node.notes.trim()) {
      renderMarkdown(node.notes, makeMarkdownTarget(ctx));
    }
  });
}

function drawCover(page, map, style, regular, bold) {
  var PDFLib = window.PDFLib;
  var rgb = hexToRgb(style.textColor);
  var color = PDFLib.rgb(rgb.r, rgb.g, rgb.b);

  page.drawText(map.name || 'Untitled', {
    x: MARGIN_X,
    y: PAGE_H - 180,
    size: 32,
    font: bold,
    color: color,
  });

  if (map.description) {
    page.drawText(map.description, {
      x: MARGIN_X,
      y: PAGE_H - 230,
      size: 12,
      font: regular,
      color: PDFLib.rgb(0.4, 0.4, 0.4),
      maxWidth: PAGE_W - MARGIN_X * 2,
      lineHeight: 16,
    });
  }

  if (style.includeMetadata) {
    var meta = new Date().toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    var nodeCount = Object.keys(map.nodes).length;
    page.drawText(nodeCount + ' nodes • ' + meta, {
      x: MARGIN_X,
      y: PAGE_H - 260,
      size: 9,
      font: regular,
      color: PDFLib.rgb(0.6, 0.6, 0.6),
    });
  }
}

function drawIndexPage(page, map, style, plan, regular, bold, pdf, PDFLib) {
  var rgb = hexToRgb(style.textColor);
  var color = PDFLib.rgb(rgb.r, rgb.g, rgb.b);

  page.drawText('Index', {
    x: MARGIN_X,
    y: PAGE_H - MARGIN_TOP,
    size: 22,
    font: bold,
    color: color,
  });

  var y = PAGE_H - MARGIN_TOP - 40;
  var levels = style.indexLevels;

  plan.outline.forEach(function (entry) {
    if (levels.indexOf(entry.depth + 1) === -1) return;

    var indent = MARGIN_X + entry.depth * 14;
    var label = entry.text || '(untitled)';

    page.drawText(label, {
      x: indent,
      y: y,
      size: 11,
      font: regular,
      color: color,
    });

    var labelW = regular.widthOfTextAtSize(label, 11);
    var pageLabel = String(entry.page);
    var pageLabelW = regular.widthOfTextAtSize(pageLabel, 11);
    var pageX = PAGE_W - MARGIN_X - pageLabelW;

    var dotsStart = indent + labelW + 6;
    var dotsEnd = pageX - 6;
    if (dotsEnd > dotsStart) {
      var dotW = regular.widthOfTextAtSize('· ', 11);
      var count = Math.floor((dotsEnd - dotsStart) / dotW);
      page.drawText(new Array(count + 1).join('· '), {
        x: dotsStart,
        y: y,
        size: 11,
        font: regular,
        color: PDFLib.rgb(0.7, 0.7, 0.7),
      });
    }

    page.drawText(pageLabel, {
      x: pageX,
      y: y,
      size: 11,
      font: regular,
      color: PDFLib.rgb(0.5, 0.5, 0.5),
    });

    var pages = pdf.getPages();
    var targetPageIndex = entry.page;
    var destPage = pages[targetPageIndex];
    if (destPage) {
      var annot = pdf.context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [indent, y - 3, PAGE_W - MARGIN_X, y + 13],
        Border: [0, 0, 0],
        Dest: [destPage.ref, 'XYZ', MARGIN_X, PAGE_H - MARGIN_TOP, 0],
      });
      page.node.addAnnot(pdf.context.register(annot));
    }

    y -= 20;
  });
}

function drawHeading(ctx, text, depth) {
  var style = ctx.style;
  var scale = headingScale(depth);
  var size = style.baseFontSize * scale;
  var font = style.headingsBold || depth <= 3 ? ctx.bold : ctx.regular;
  var lineHeight = size * 1.3;

  ctx.newPageIfNeeded(lineHeight + 20);

  if (depth > 5) {
    size = style.baseFontSize;
    font = ctx.bold;
  }

  var rgb = hexToRgb(style.textColor);
  ctx.page.drawText(text || '(untitled)', {
    x: MARGIN_X,
    y: ctx.y - size,
    size: size,
    font: font,
    color: ctx.PDFLib.rgb(rgb.r, rgb.g, rgb.b),
    maxWidth: PAGE_W - MARGIN_X * 2,
    lineHeight: lineHeight,
  });
  ctx.y -= lineHeight + 8;
}

function drawCodeBlock(ctx, code) {
  var style = ctx.style;
  var fontSize = style.codeFontSize;
  var lineHeight = fontSize * 1.5;
  var lines = code.split('\n');

  lines.forEach(function (line) {
    ctx.newPageIfNeeded(lineHeight + 8);
    var drawY = ctx.y - fontSize;

    if (style.codeBorder) {
      var w = ctx.mono.widthOfTextAtSize(line, fontSize) + 12;
      ctx.page.drawRectangle({
        x: MARGIN_X - 4,
        y: drawY - 4,
        width: Math.min(w, PAGE_W - MARGIN_X * 2 + 8),
        height: lineHeight + 4,
        color: ctx.PDFLib.rgb(0.97, 0.97, 0.97),
      });
    }

    ctx.page.drawText(line || ' ', {
      x: MARGIN_X + 4,
      y: drawY,
      size: fontSize,
      font: ctx.mono,
      color: ctx.PDFLib.rgb(0.1, 0.1, 0.1),
    });
    ctx.y -= lineHeight;
  });

  ctx.y -= 8;
}

function makeMarkdownTarget(ctx) {
  return {
    paragraph: function (runs) {
      var text = runs
        .map(function (r) {
          return r.text;
        })
        .join('');
      var style = ctx.style;
      var size = style.baseFontSize;
      var font = style.bodyItalic ? ctx.italic : ctx.regular;
      var lineHeight = size * style.lineHeight;
      var lines = wrapText(text, font, size, PAGE_W - MARGIN_X * 2);

      lines.forEach(function (line) {
        ctx.newPageIfNeeded(lineHeight);
        var rgb = hexToRgb(style.textColor);
        ctx.page.drawText(line, {
          x: MARGIN_X,
          y: ctx.y - size,
          size: size,
          font: font,
          color: ctx.PDFLib.rgb(rgb.r, rgb.g, rgb.b),
        });
        ctx.y -= lineHeight;
      });
      ctx.y -= 6;
    },
    inlineHeading: function (runs) {
      var text = runs
        .map(function (r) {
          return r.text;
        })
        .join('');
      var size = ctx.style.baseFontSize + 1;
      ctx.newPageIfNeeded(size * 1.4);
      ctx.page.drawText(text, {
        x: MARGIN_X,
        y: ctx.y - size,
        size: size,
        font: ctx.bold,
        color: ctx.PDFLib.rgb(0.1, 0.1, 0.1),
      });
      ctx.y -= size * 1.4 + 4;
    },
    codeBlock: function (text) {
      drawCodeBlock(ctx, text);
    },
    listItem: function (runs) {
      var text =
        '•  ' +
        runs
          .map(function (r) {
            return r.text;
          })
          .join('');
      var size = ctx.style.baseFontSize;
      var lineHeight = size * ctx.style.lineHeight;
      ctx.newPageIfNeeded(lineHeight);
      ctx.page.drawText(text, {
        x: MARGIN_X + 12,
        y: ctx.y - size,
        size: size,
        font: ctx.regular,
        color: ctx.PDFLib.rgb(0.1, 0.1, 0.1),
      });
      ctx.y -= lineHeight;
    },
    blank: function () {
      ctx.y -= 6;
    },
    hr: function () {
      ctx.newPageIfNeeded(10);
      ctx.page.drawLine({
        start: { x: MARGIN_X, y: ctx.y - 4 },
        end: { x: PAGE_W - MARGIN_X, y: ctx.y - 4 },
        thickness: 0.5,
        color: ctx.PDFLib.rgb(0.85, 0.85, 0.85),
      });
      ctx.y -= 12;
    },
  };
}

function drawFooter(page, pageNum, totalPages, font, PDFLib) {
  page.drawText('mindloom', {
    x: MARGIN_X,
    y: FOOTER_Y,
    size: 8,
    font: font,
    color: PDFLib.rgb(0.6, 0.6, 0.6),
  });
  var label = pageNum + ' / ' + totalPages;
  var w = font.widthOfTextAtSize(label, 8);
  page.drawText(label, {
    x: PAGE_W - MARGIN_X - w,
    y: FOOTER_Y,
    size: 8,
    font: font,
    color: PDFLib.rgb(0.6, 0.6, 0.6),
  });
}

function attachOutline(pdf, plan, PDFLib) {
  var outlines = pdf.context.obj({
    Type: 'Outlines',
    Count: plan.outline.length,
  });
  var outlinesRef = pdf.context.register(outlines);
  var pages = pdf.getPages();

  var prevRef = null;
  plan.outline.forEach(function (entry) {
    var targetPage = pages[entry.page];
    if (!targetPage) return;
    var item = pdf.context.obj({
      Title: PDFLib.PDFString.of(entry.text || '(untitled)'),
      Parent: outlinesRef,
      Dest: [targetPage.ref, 'XYZ', MARGIN_X, PAGE_H - MARGIN_TOP, 0],
      Prev: prevRef || undefined,
    });
    var ref = pdf.context.register(item);
    if (prevRef) {
      var prevItem = pdf.context.lookup(prevRef);
      prevItem.set(PDFLib.PDFName.of('Next'), ref);
    }
    if (!outlines.get(PDFLib.PDFName.of('First'))) {
      outlines.set(PDFLib.PDFName.of('First'), ref);
    }
    outlines.set(PDFLib.PDFName.of('Last'), ref);
    prevRef = ref;
  });

  pdf.catalog.set(PDFLib.PDFName.of('Outlines'), outlinesRef);
}

function wrapText(text, font, size, maxWidth) {
  var words = text.split(/\s+/);
  var lines = [];
  var line = '';
  words.forEach(function (w) {
    var test = line ? line + ' ' + w : w;
    if (font.widthOfTextAtSize(test, size) > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  });
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

function fontUrlFor(family) {
  var map = {
    Outfit: {
      regular: 'https://cdn.jsdelivr.net/fontsource/fonts/outfit@latest/latin-400-normal.ttf',
      bold: 'https://cdn.jsdelivr.net/fontsource/fonts/outfit@latest/latin-700-normal.ttf',
      italic: 'https://cdn.jsdelivr.net/fontsource/fonts/outfit@latest/latin-400-italic.ttf',
      mono: 'https://cdn.jsdelivr.net/fontsource/fonts/jetbrains-mono@latest/latin-400-normal.ttf',
    },
    Inter: {
      regular: 'https://cdn.jsdelivr.net/fontsource/fonts/inter@latest/latin-400-normal.ttf',
      bold: 'https://cdn.jsdelivr.net/fontsource/fonts/inter@latest/latin-700-normal.ttf',
      italic: 'https://cdn.jsdelivr.net/fontsource/fonts/inter@latest/latin-400-italic.ttf',
      mono: 'https://cdn.jsdelivr.net/fontsource/fonts/jetbrains-mono@latest/latin-400-normal.ttf',
    },
    'Source Serif': {
      regular:
        'https://cdn.jsdelivr.net/fontsource/fonts/source-serif-4@latest/latin-400-normal.ttf',
      bold: 'https://cdn.jsdelivr.net/fontsource/fonts/source-serif-4@latest/latin-700-normal.ttf',
      italic:
        'https://cdn.jsdelivr.net/fontsource/fonts/source-serif-4@latest/latin-400-italic.ttf',
      mono: 'https://cdn.jsdelivr.net/fontsource/fonts/jetbrains-mono@latest/latin-400-normal.ttf',
    },
    'IBM Plex Mono': {
      regular:
        'https://cdn.jsdelivr.net/fontsource/fonts/ibm-plex-mono@latest/latin-400-normal.ttf',
      bold: 'https://cdn.jsdelivr.net/fontsource/fonts/ibm-plex-mono@latest/latin-700-normal.ttf',
      italic: 'https://cdn.jsdelivr.net/fontsource/fonts/ibm-plex-mono@latest/latin-400-italic.ttf',
      mono: 'https://cdn.jsdelivr.net/fontsource/fonts/ibm-plex-mono@latest/latin-400-normal.ttf',
    },
    'JetBrains Mono': {
      regular:
        'https://cdn.jsdelivr.net/fontsource/fonts/jetbrains-mono@latest/latin-400-normal.ttf',
      bold: 'https://cdn.jsdelivr.net/fontsource/fonts/jetbrains-mono@latest/latin-700-normal.ttf',
      italic:
        'https://cdn.jsdelivr.net/fontsource/fonts/jetbrains-mono@latest/latin-400-italic.ttf',
      mono: 'https://cdn.jsdelivr.net/fontsource/fonts/jetbrains-mono@latest/latin-400-normal.ttf',
    },
  };
  return map[family] || map.Outfit;
}
