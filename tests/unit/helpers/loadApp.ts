import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let loaded = false;
let cached: any = null;

export async function loadApp(): Promise<any> {
  if (loaded) return cached;

  // ---- DOM setup ----
  const ids = [
    'sidebar',
    'folderList',
    'mapTitle',
    'canvasViewport',
    'canvasWorld',
    'nodesLayer',
    'connectionsLayer',
    'marqueeBox',
    'toolbar',
    'layoutSelect',
    'notesDrawer',
    'notesTitleInput',
    'notesTextarea',
    'notesPreview',
    'searchInput',
    'searchCount',
    'linkModal',
    'linkMapList',
    'deleteModal',
    'folderModal',
    'folderNameInput',
    'colorPopover',
    'colorGrid',
    'colorCustomInput',
  ];
  document.body.innerHTML = ids.map((id) => `<div id="${id}"></div>`).join('');

  [
    'tbAddSub',
    'tbAddSibling',
    'tbNotes',
    'tbLink',
    'tbDelete',
    'tbRename',
    'tbCode',
    'tbColor',
    'undoBtn',
    'redoBtn',
  ].forEach((id) => {
    const b = document.createElement('button');
    b.id = id;
    document.body.appendChild(b);
  });

  // ---- localStorage stub (jsdom's is fine, but this keeps tests isolated) ----
  Object.defineProperty(window, 'localStorage', {
    value: (() => {
      let store: Record<string, string> = {};
      return {
        getItem: (k: string) => store[k] ?? null,
        setItem: (k: string, v: string) => {
          store[k] = String(v);
        },
        removeItem: (k: string) => {
          delete store[k];
        },
        clear: () => {
          store = {};
        },
      };
    })(),
    writable: true,
  });

  // ---- import the app; its init() runs synchronously on import ----
  // jsdom's document.readyState is 'complete' by the time we're here,
  // so app.js calls init() immediately and sets window.__ml.
  await import(path.resolve(__dirname, '../../../src/main.js'));

  // give any microtasks a chance
  await Promise.resolve();

  cached = (globalThis as any).window.__ml;
  if (!cached) {
    throw new Error('app.js did not set window.__ml — check that the URL has ?test=1');
  }
  loaded = true;
  return cached;
}
