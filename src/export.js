import { state } from './state.js';
import { scheduleSave } from './state.js';
import { getActiveMap, getMap } from './model.js';
import { computeLayout, visibleNodeIds, levelOf } from './layout.js';
import { resolveNodeColor } from './colors.js';
import { resetHistoryForActiveMap } from './history.js';
import { renderAll, centerOnRoot } from './render.js';
import {
  uid,
  loadImage,
  roundRectPath,
  triggerBlobDownload,
  sanitizeFilename,
  uniqueFilename,
} from './utils.js';

/* ---------------- JSON EXPORT / IMPORT ---------------- */

export async function exportMapJson() {
  var map = getActiveMap();
  if (!map) {
    return;
  }
  var closure = collectLinkedMapsClosure([map.id]);
  var allMaps = Object.keys(closure).map(function (id) {
    return closure[id];
  });

  if (allMaps.length === 1) {
    var blob = new Blob([JSON.stringify(map, null, 2)], { type: 'application/json' });
    triggerBlobDownload(blob, sanitizeFilename(map.name) + '.json');
    return;
  }

  await buildAndDownloadZip([], [map], map.name, map.id);
}

export function importMapJson(file) {
  var reader = new FileReader();
  reader.onload = function () {
    try {
      var data = JSON.parse(reader.result);
      if (!data || !data.nodes || !data.rootId) {
        throw new Error('Invalid mindmap file');
      }
      data.id = uid();
      data.folderId = null;
      data.name = data.name || 'Imported Map';
      data.viewport = data.viewport || { pan: { x: 0, y: 0 }, zoom: 1 };
      data.offsets = data.offsets || {};
      state.maps.push(data);
      state.activeMapId = data.id;
      resetHistoryForActiveMap();
      centerOnRoot();
      renderAll();
      scheduleSave();
    } catch (e) {
      alert('Could not import file: ' + e.message);
    }
  };
  reader.readAsText(file);
}

export async function importZipFile(file) {
  if (!window.JSZip) {
    alert('Zip library not loaded');
    return;
  }
  try {
    var zip = await JSZip.loadAsync(file);
    var manifestFile = zip.file('manifest.json');
    if (!manifestFile) {
      alert('Invalid myMind zip: missing manifest.json');
      return;
    }
    var manifest = JSON.parse(await manifestFile.async('string'));

    var folderIdMap = {};
    (manifest.folders || []).forEach(function (f) {
      folderIdMap[f.id] = uid();
    });
    var newFolders = (manifest.folders || []).map(function (f) {
      return {
        id: folderIdMap[f.id],
        name: f.name,
        parentId: f.parentId ? folderIdMap[f.parentId] || null : null,
      };
    });

    var mapIdMap = {};
    (manifest.maps || []).forEach(function (mm) {
      mapIdMap[mm.id] = uid();
    });

    var newMaps = [];
    for (var i = 0; i < (manifest.maps || []).length; i++) {
      var mm = manifest.maps[i];
      var entry = zip.file(mm.filename);
      if (!entry) {
        continue;
      }
      var raw = JSON.parse(await entry.async('string'));
      raw.id = mapIdMap[mm.id];
      raw.folderId = mm.folderId ? folderIdMap[mm.folderId] || null : null;
      raw.offsets = raw.offsets || {};
      raw.layout = raw.layout || 'star';
      raw.viewport = raw.viewport || { pan: { x: 0, y: 0 }, zoom: 1 };
      Object.keys(raw.nodes || {}).forEach(function (nid) {
        var n = raw.nodes[nid];
        n.color = n.color || 'default';
        n.notes = n.notes || '';
        n.children = n.children || [];
        if (n.linkedMapId) {
          n.linkedMapId = mapIdMap[n.linkedMapId] || null;
        }
      });
      newMaps.push(raw);
    }

    var rootEntry = (manifest.maps || []).find(function (mm) {
      return mm.isRoot;
    });
    var rootImportedMapId = rootEntry
      ? mapIdMap[rootEntry.id]
      : (function () {
          var nonExternal = (manifest.maps || []).find(function (mm) {
            return !mm.external;
          });
          return nonExternal ? mapIdMap[nonExternal.id] : newMaps[0] ? newMaps[0].id : null;
        })();

    state.folders = state.folders.concat(newFolders);
    state.maps = state.maps.concat(newMaps);

    if (rootImportedMapId) {
      state.activeMapId = rootImportedMapId;
      resetHistoryForActiveMap();
      centerOnRoot();
    }
    renderAll();
    scheduleSave();
  } catch (e) {
    alert('Could not import zip: ' + e.message);
  }
}

/* ---------------- ZIP EXPORT ---------------- */

export function collectFolderIds(rootFolderId) {
  var ids = [rootFolderId];
  var queue = [rootFolderId];
  while (queue.length) {
    var cur = queue.shift();
    state.folders.forEach(function (f) {
      if (f.parentId === cur) {
        ids.push(f.id);
        queue.push(f.id);
      }
    });
  }
  return ids;
}

export function collectLinkedMapsClosure(startMapIds) {
  var result = {};
  var queue = startMapIds.slice();
  while (queue.length) {
    var id = queue.shift();
    if (result[id]) {
      continue;
    }
    var m = getMap(id);
    if (!m) {
      continue;
    }
    result[id] = m;
    Object.keys(m.nodes || {}).forEach(function (nid) {
      var n = m.nodes[nid];
      if (n.linkedMapId && !result[n.linkedMapId]) {
        queue.push(n.linkedMapId);
      }
    });
  }
  return result;
}

export async function buildAndDownloadZip(scopedFolders, scopedMaps, zipBaseName, rootMapId) {
  if (!window.JSZip) {
    alert('Zip library not loaded');
    return;
  }
  var mapIds = scopedMaps.map(function (m) {
    return m.id;
  });
  var closureMap = collectLinkedMapsClosure(mapIds);
  var allMaps = Object.keys(closureMap).map(function (id) {
    return closureMap[id];
  });
  var scopedIds = mapIds;

  var zip = new JSZip();
  var usedNames = {};
  var filenameById = {};

  allMaps.forEach(function (m) {
    filenameById[m.id] = 'maps/' + uniqueFilename(m.name, usedNames) + '.json';
  });

  var folderManifest = scopedFolders.map(function (f) {
    return { id: f.id, name: f.name, parentId: f.parentId };
  });
  var mapManifest = allMaps.map(function (m) {
    var inScope = scopedIds.indexOf(m.id) > -1;
    return {
      id: m.id,
      filename: filenameById[m.id],
      folderId: inScope ? m.folderId : null,
      external: !inScope,
      isRoot: rootMapId ? m.id === rootMapId : false,
    };
  });

  zip.file(
    'manifest.json',
    JSON.stringify({ folders: folderManifest, maps: mapManifest }, null, 2)
  );
  allMaps.forEach(function (m) {
    zip.file(filenameById[m.id], JSON.stringify(m, null, 2));
  });

  var blob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(blob, sanitizeFilename(zipBaseName) + '.zip');
}

export async function exportFolderAsZip(folder) {
  var folderIds = collectFolderIds(folder.id);
  var scopedFolders = state.folders.filter(function (f) {
    return folderIds.indexOf(f.id) > -1;
  });
  var scopedMaps = state.maps.filter(function (m) {
    return folderIds.indexOf(m.folderId) > -1;
  });
  await buildAndDownloadZip(scopedFolders, scopedMaps, folder.name, null);
}

export async function exportUnfiledAsZip() {
  var scopedMaps = state.maps.filter(function (m) {
    return !m.folderId;
  });
  await buildAndDownloadZip([], scopedMaps, 'Unfiled', null);
}

/* ---------------- PNG EXPORT ---------------- */

export function exportPng() {
  var map = getActiveMap();
  if (!map || !map.rootId) {
    return;
  }

  var positions = computeLayout(map);
  var visible = visibleNodeIds(map);
  var visibleSet = {};
  visible.forEach(function (id) {
    visibleSet[id] = true;
  });

  var minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  visible.forEach(function (id) {
    var p = positions[id];
    if (!p) {
      return;
    }
    var w = 140,
      h = 50;
    minX = Math.min(minX, p.x - w);
    maxX = Math.max(maxX, p.x + w);
    minY = Math.min(minY, p.y - h);
    maxY = Math.max(maxY, p.y + h);
  });
  if (!isFinite(minX)) {
    return;
  }

  var PAD = 60;
  var HEADER_H = 80;
  var mapW = maxX - minX;
  var mapH = maxY - minY;
  var width = mapW + PAD * 2;
  var height = HEADER_H + PAD + mapH + PAD;
  var offX = -minX + PAD;
  var offY = HEADER_H + PAD - minY;

  var logoPromise = loadImage('banner.png').catch(function () {
    return null;
  });
  var fontsPromise =
    document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();

  Promise.all([logoPromise, fontsPromise]).then(function (results) {
    drawPng(results[0]);
  });

  function drawPng(logoImg) {
    var canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    var ctx = canvas.getContext('2d');

    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, width, height);

    var headerGrad = ctx.createLinearGradient(0, 0, 0, HEADER_H);
    headerGrad.addColorStop(0, 'rgba(139,92,246,0.14)');
    headerGrad.addColorStop(1, 'rgba(139,92,246,0.0)');
    ctx.fillStyle = headerGrad;
    ctx.fillRect(0, 0, width, HEADER_H);
    ctx.strokeStyle = 'rgba(139,92,246,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, HEADER_H + 0.5);
    ctx.lineTo(width, HEADER_H + 0.5);
    ctx.stroke();

    var logoPadX = 28;
    var logoPadY = 18;
    var logoMaxH = HEADER_H - logoPadY * 2;
    var logoRightEdge = logoPadX;

    if (logoImg) {
      var aspect = logoImg.width / logoImg.height;
      var lh = logoMaxH;
      var lw = lh * aspect;
      var maxLogoW = Math.min(width * 0.42, 320);
      if (lw > maxLogoW) {
        lw = maxLogoW;
        lh = lw / aspect;
        logoPadY = (HEADER_H - lh) / 2;
      }
      ctx.drawImage(logoImg, logoPadX, logoPadY, lw, lh);
      logoRightEdge = logoPadX + lw;
    }

    var textX = logoRightEdge + 22;
    if (textX > width - 220) {
      textX = logoPadX;
    }

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f4f4f5';
    ctx.font = '700 26px Outfit, system-ui, -apple-system, sans-serif';
    ctx.fillText(map.name || 'Untitled Map', textX, HEADER_H / 2);

    ctx.strokeStyle = 'rgba(139,92,246,0.55)';
    visible.forEach(function (id) {
      var node = map.nodes[id];
      if (!node || !node.parentId || !visibleSet[node.parentId]) {
        return;
      }
      var p1 = positions[node.parentId],
        p2 = positions[id];
      if (!p1 || !p2) {
        return;
      }
      var x1 = p1.x + offX,
        y1 = p1.y + offY,
        x2 = p2.x + offX,
        y2 = p2.y + offY;
      var lvl = levelOf(map, id);
      ctx.lineWidth = lvl === 1 ? 2.6 : lvl === 2 ? 1.8 : 1.3;
      ctx.setLineDash(lvl >= 3 ? [5, 4] : []);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      var c1x, c1y, c2x, c2y;
      if (map.layout === 'down') {
        c1x = x1;
        c1y = y1 + (y2 - y1) * 0.5;
        c2x = x2;
        c2y = y1 + (y2 - y1) * 0.5;
      } else {
        var dx = x2 - x1;
        c1x = x1 + dx * 0.5;
        c1y = y1;
        c2x = x1 + dx * 0.5;
        c2y = y2;
      }
      ctx.bezierCurveTo(c1x, c1y, c2x, c2y, x2, y2);
      ctx.stroke();
    });
    ctx.setLineDash([]);

    visible.forEach(function (id) {
      var node = map.nodes[id];
      var p = positions[id];
      if (!node || !p) {
        return;
      }
      var lvl = Math.min(levelOf(map, id), 4);
      var x = p.x + offX,
        y = p.y + offY;
      ctx.font =
        (lvl === 0 ? 'bold 18px' : lvl === 1 ? '600 15px' : '13px') + ' Outfit, sans-serif';
      var textW = ctx.measureText(node.text || '').width;
      var boxW = Math.max(70, textW + 32);
      var boxH = lvl === 0 ? 52 : 40;
      var rx = x - boxW / 2,
        ry = y - boxH / 2;
      var radius = lvl === 0 ? boxH / 2 : 12;
      var nodeHex = resolveNodeColor(node);

      ctx.beginPath();
      roundRectPath(ctx, rx, ry, boxW, boxH, radius);
      if (lvl === 0) {
        var grad = ctx.createLinearGradient(rx, ry, rx + boxW, ry + boxH);
        grad.addColorStop(0, '#7c3aed');
        grad.addColorStop(1, '#a855f7');
        ctx.fillStyle = grad;
      } else if (nodeHex) {
        ctx.fillStyle = 'rgba(24,24,27,0.9)';
      } else {
        ctx.fillStyle = '#18181b';
      }
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = nodeHex || (lvl === 0 ? 'transparent' : '#27272a');
      if (ctx.strokeStyle !== 'transparent') {
        ctx.stroke();
      }

      ctx.fillStyle = lvl === 0 ? '#ffffff' : '#f4f4f5';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(node.text || '', x, y);
    });

    canvas.toBlob(function (blob) {
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = (map.name || 'mindmap').replace(/[^a-z0-9\-_ ]/gi, '_') + '.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 1000);
    });
  }
}
