export function renderMarkdown(markdown, target) {
  var tokens = window.marked ? window.marked.lexer(markdown) : [];
  for (var i = 0; i < tokens.length; i++) {
    renderToken(tokens[i], target);
  }
}

function renderToken(token, target) {
  switch (token.type) {
    case 'html':
      return;
    case 'space':
      target.blank();
      return;
    case 'paragraph':
      target.paragraph(flattenInline(token.tokens));
      return;
    case 'heading':
      target.inlineHeading(flattenInline(token.tokens), token.depth);
      return;
    case 'code':
      target.codeBlock(token.text, token.lang || '');
      return;
    case 'blockquote':
      token.tokens.forEach(function (t) {
        renderToken(t, target);
      });
      return;
    case 'list':
      token.items.forEach(function (item) {
        if (item.tokens && item.tokens[0] && item.tokens[0].tokens) {
          target.listItem(flattenInline(item.tokens[0].tokens), token.ordered);
        }
        for (var i = 1; i < item.tokens.length; i++) {
          renderToken(item.tokens[i], target);
        }
      });
      return;
    case 'hr':
      target.hr();
      return;
    default:
      return;
  }
}

function flattenInline(tokens, state) {
  state = state || {};
  var out = [];
  if (!tokens) return out;

  tokens.forEach(function (t) {
    var s = {
      bold: state.bold || t.type === 'strong',
      italic: state.italic || t.type === 'em',
      code: state.code || t.type === 'codespan',
      link: t.href || state.link || null,
    };

    if (t.type === 'text' || t.type === 'codespan') {
      out.push({ text: t.text || '', bold: s.bold, italic: s.italic, code: s.code, link: s.link });
    } else if (t.type === 'strong' || t.type === 'em' || t.type === 'link') {
      out = out.concat(flattenInline(t.tokens || [], s));
    } else if (t.type === 'br') {
      out.push({ text: '\n', bold: s.bold, italic: s.italic, code: s.code, link: s.link });
    } else if (t.tokens) {
      out = out.concat(flattenInline(t.tokens, s));
    } else if (t.text) {
      out.push({ text: t.text, bold: s.bold, italic: s.italic, code: s.code, link: s.link });
    }
  });

  return out;
}
