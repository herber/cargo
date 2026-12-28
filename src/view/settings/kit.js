// Rows, cards and buttons every section uses.
const html = require('xou');
const pages = require('../pages');
const look = require('../look');
const { controls } = require('../controls');

const { mac } = pages;
const api = window.electronAPI;

module.exports = (emitter, state, kit) => {
  const { row, select, toggle, browser } = controls(emitter, state);
  const looks = look(emitter, state);
  const card = (...rows) => html`<div class="card">${rows}</div>`;
  const button = (label, run, name = label) =>
    html`<button class="btn" aria-label="${name}" onclick=${run}>${label}</button>`;

  Object.assign(kit, { row, select, toggle, browser, looks, card, button });
};
Object.assign(module.exports, { mac, api });
