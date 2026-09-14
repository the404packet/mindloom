import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);

let loaded = false;

export async function loadApp(): Promise<any> {
  if (loaded) return (globalThis as any).window.__ml;

  // minimal DOM with all IDs app.js expects
  const ids = [
    'sidebar','folderList','mapTitle','canvasViewport','canvasWorld','nodesLayer',
    'connectionsLayer','marqueeBox','toolbar','layoutSelect','notesDrawer',
    'notesTitleInput','notesTextarea','notesPreview','searchInput','searchCount',
    'linkModal','linkMapList','deleteModal','folderModal','folderNameInput',
  ];
  document.body.innerHTML = ids.map(id => `<div id="${id}"></div>`).join('');
  // required buttons
  ['tbAddSub','tbAddSibling','tbNotes','tbLink','tbDelete','tbRename','tbCode','undoBtn','redoBtn']
    .forEach(id => {
      const b = document.createElement('button');
      b.id = id; document.body.appendChild(b);
    });

  (window as any).location = new URL('http://localhost/?test=1') as any;
  Object.defineProperty(window, 'localStorage', {
    value: (() => {
      let store: Record<string, string> = {};
      return {
        getItem: (k: string) => store[k] ?? null,
        setItem: (k: string, v: string) => { store[k] = String(v); },
        removeItem: (k: string) => { delete store[k]; },
        clear: () => { store = {}; },
      };
    })(),
    writable: true,
  });

  const src = readFileSync(path.resolve(__dirname, '../../../app.js'), 'utf8');
  // eslint-disable-next-line no-new-func
  new Function(src)();
  // app is IIFE; fires init because readyState !== 'loading'
  loaded = true;
  return (globalThis as any).window.__ml;
}