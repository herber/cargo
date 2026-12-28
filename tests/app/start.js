'use strict';
// Uses the real app like a person would, against a local website and a stand-in
// for the Claude API.
const os = require('os');
const assert = require('node:assert/strict');
const { launch } = require('../driver');
const servers = require('../servers');

const mac = process.platform == 'darwin';
const MOD = mac ? 'meta' : 'control';

const start = async (options = {}) => {
  const site = await servers.site();
  const ai = await servers.claude();
  const env = {
    ANTHROPIC_BASE_URL: ai.base,
    HOME: os.homedir(),
    ...(options.noKey ? { ANTHROPIC_CONFIG_DIR: '/nonexistent' } : { ANTHROPIC_API_KEY: 'test-key' })
  };
  // The windows cover each other, and the system stops drawing covered ones.
  const app = await launch({
    ...options,
    env,
    args: [
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      ...(options.args || [])
    ]
  });
  const ui = await app.ui();
  await ui.until(`document.querySelector('.tab')`);
  await ui.eval(`(() => { const b = document.querySelector('#onboarding button'); if (b) b.click(); })()`);
  const t = {
    site,
    ai,
    app,
    ui,
    key: (key, mods = '') =>
      ui.eval(
        `document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, bubbles: true, cancelable: true ${mods} }))`
      ),
    type: (selector, text) =>
      ui.eval(
        `(() => { const i = [...document.querySelectorAll(${JSON.stringify(selector)})].pop(); i.focus(); i.value = ${JSON.stringify(text)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`
      ),
    click: selector => ui.eval(`document.querySelector(${JSON.stringify(selector)}).click()`),
    go: async (text, title) => {
      await t.type('.pane.shown .command-input, .command-layer .command-input', text);
      await t.key('Enter');
      if (title)
        await t.ui.until(
          `document.querySelector('.tab.active .title').textContent == ${JSON.stringify(title)}`
        );
    },
    menu: async label => {
      await t.click('#menu-button');
      await ui.eval(
        `[...document.querySelectorAll('.menu button')].find(b => b.textContent.includes(${JSON.stringify(label)})).click()`
      );
    },
    settings: async section => {
      await t.menu('Settings');
      await ui.until(`document.querySelector('.pane.shown .settings-page nav')`);
      await t.click(`.pane.shown [data-section=${section}]`);
    },
    tabMenu: (index, label) =>
      ui.eval(`(() => {
      document.querySelectorAll('.tab')[${index}].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 100, clientY: 30 }));
      [...document.querySelectorAll('.menu button')].find(b => b.textContent.includes(${JSON.stringify(label)})).click();
    })()`),
    say: async text => {
      const seen = await ui.eval(`document.querySelectorAll('.message').length`);
      await t.type('.composer textarea', text);
      await t.key('Enter');
      await ui.until(
        `document.querySelector('.composer textarea').value == '' && document.querySelectorAll('.message').length > ${seen} && !document.querySelector('.message.busy')`
      );
    },
    tabs: () => ui.eval(`[...document.querySelectorAll('.tab .title')].map(n => n.textContent)`),
    page: name => app.target(x => x.type == 'webview' && x.url.endsWith(name)),
    stop: async () => {
      const { logs } = ui;
      ui.close();
      await app.quit();
      site.close();
      ai.close();
      assert.deepEqual(logs, [], 'the interface never throws');
    }
  };
  return t;
};

module.exports = { start, mac, MOD };
