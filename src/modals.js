import { $ } from './utils.js';

export function showModal(id) {
  var m = $(id);
  if (m) {
    m.hidden = false;
  }
}

export function hideModal(id) {
  var m = $(id);
  if (m) {
    m.hidden = true;
  }
}
