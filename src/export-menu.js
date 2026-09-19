import { $ } from './utils.js';

var menuEl = null;
var triggerEl = null;

function getMenu() {
  if (!menuEl) {
    menuEl = $('exportMenu');
  }
  return menuEl;
}

function getTrigger() {
  if (!triggerEl) {
    triggerEl = $('exportBtn');
  }
  return triggerEl;
}

export function openExportMenu() {
  var menu = getMenu();
  var trigger = getTrigger();
  if (!menu || !trigger) return;

  var r = trigger.getBoundingClientRect();
  menu.hidden = false;
  menu.style.left = r.left + 'px';
  menu.style.bottom = window.innerHeight - r.top + 8 + 'px';
}

export function closeExportMenu() {
  var menu = getMenu();
  if (menu) menu.hidden = true;
}

export function isExportMenuOpen() {
  var menu = getMenu();
  return menu && !menu.hidden;
}
