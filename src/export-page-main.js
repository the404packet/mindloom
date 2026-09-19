import { loadState } from './state.js';
import { getMap, getActiveMap } from './model.js';
import { openExportPage } from './export-page.js';

function boot() {
  var params = new URLSearchParams(location.search);
  var mapId = params.get('map');

  loadState();

  var map = mapId ? getMap(mapId) : getActiveMap();
  if (!map) {
    location.replace('index.html');
    return;
  }

  if (!mapId) {
    var url = new URL(location.href);
    url.searchParams.set('map', map.id);
    history.replaceState(null, '', url.toString());
  }

  openExportPage(map);

  if (window.lucide) lucide.createIcons();
}

if (document.readyState === 'complete') {
  boot();
} else {
  window.addEventListener('load', boot);
}
