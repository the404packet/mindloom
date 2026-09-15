export function uid() {
  return 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function $(id) {
  return document.getElementById(id);
}

export function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function loadImage(src) {
  return new Promise(function (resolve, reject) {
    var img = new Image();
    img.onload = function () {
      resolve(img);
    };
    img.onerror = function () {
      reject(new Error('Failed to load ' + src));
    };
    img.src = src;
  });
}

export function roundRectPath(ctx, x, y, w, h, r) {
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function triggerBlobDownload(blob, filename) {
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(function () {
    URL.revokeObjectURL(url);
  }, 1000);
}

export function sanitizeFilename(name) {
  return (name || 'Untitled').replace(/[^a-z0-9\-_ ]/gi, '_').trim() || 'Untitled';
}

export function uniqueFilename(baseName, usedNames) {
  var safe = sanitizeFilename(baseName);
  var candidate = safe;
  var n = 2;
  while (usedNames[candidate.toLowerCase()]) {
    candidate = safe + ' (' + n + ')';
    n++;
  }
  usedNames[candidate.toLowerCase()] = true;
  return candidate;
}
// test
const x = 1;
