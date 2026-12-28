'use strict';
const { match } = require('../utils/shortcuts');

const mac = process.platform == 'darwin';

// Websites get the keyboard first in a <webview>, so the interface never sees
// those keys. Catching them here makes every shortcut work everywhere.
let paused = false; // while Settings records new keys

// `only` limits which shortcuts are taken from the page.
module.exports = (contents, send, only) => {
  let alt = false;
  let switching = false;

  // Holding the command key, and nothing else, shows what it can do.
  const MOD = mac ? 'Meta' : 'Control';
  let holding = null;
  let showing = false;
  const release = () => {
    clearTimeout(holding);
    holding = null;
    if (showing) {
      showing = false;
      send('shortcut', 'keys-hide');
    }
  };
  if (!only) contents.on('blur', release);

  contents.on('before-input-event', (ev, input) => {
    if (paused) {
      alt = false;
      return;
    }
    if (input.type == 'keyUp') {
      release();
      if (input.key == 'Alt' && alt && !only) send('shortcut', 'menu-toggle');
      if (input.key == 'Control' && switching) {
        switching = false;
        send('shortcut', 'tabs-switch-commit');
      }
      alt = false;
      return;
    }

    if (input.type != 'keyDown' && input.type != 'rawKeyDown') return;

    if (!only && input.key == MOD && !input.shift && !input.alt) {
      if (!holding)
        holding = setTimeout(() => {
          showing = true;
          send('shortcut', 'keys-show');
        }, 900);
    } else release();

    // Alt opens the menu, but only when it is tapped on its own.
    alt = input.key == 'Alt' && !input.control && !input.meta && !input.shift && !input.isAutoRepeat;

    const found = match(input, mac);
    if (!found || found.soft || (only && !only.test(found.id))) return;

    ev.preventDefault();
    if (found.id.startsWith('tabs-switch')) switching = true;
    send('shortcut', found.id, found.value);
  });

  contents.on('input-event', (ev, input) => {
    if (input.type == 'mouseDown') {
      alt = false;
      release();
    }
  });
};
module.exports.pause = yes => {
  paused = yes;
};
