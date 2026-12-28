'use strict';
// Looking at a page, and using it.
const pages = require('./page');

const last = new Map(); // what Claude saw of each tab, to answer with changes only

const look = async (contents, tab, { most = 24000, full = true } = {}) => {
  const page = await pages.run(contents, `cargo.read(${most})`);
  const head = `${page.title || 'Untitled'}\n${page.url} (tab ${tab})`;
  const before = last.get(contents.id);
  if (!before) contents.once('destroyed', () => last.delete(contents.id));
  last.set(contents.id, page);
  const place = `${page.above ? `${page.above}px above, ` : ''}${page.below}px below the screen`;
  const tail = page.cut ? '\n(cut short: ask for more characters, or scroll)' : '';

  if (!full && before && before.url == page.url) {
    const old = new Map();
    for (const l of before.lines) old.set(l, (old.get(l) || 0) + 1);
    const fresh = page.lines.filter(l => {
      const n = old.get(l);
      if (n) old.set(l, n - 1);
      return !n;
    });
    const gone = [...old.values()].reduce((a, b) => a + b, 0);
    if (fresh.length + gone < page.lines.length * 0.6) {
      return `${head}\n${fresh.length || gone ? `Changed (${gone} lines gone, everything else is as before):\n${fresh.join('\n') || '(nothing new)'}` : 'Nothing changed on the page.'}\n${place}${tail}`;
    }
  }
  return `${head}\n\n${page.lines.join('\n')}\n\n${place}${tail}`;
};

const KEYS = {
  enter: ['Return', '\r'],
  tab: ['Tab'],
  escape: ['Escape'],
  backspace: ['Backspace'],
  delete: ['Delete'],
  space: ['Space', ' '],
  up: ['Up'],
  down: ['Down'],
  left: ['Left'],
  right: ['Right'],
  pageup: ['PageUp'],
  pagedown: ['PageDown'],
  home: ['Home'],
  end: ['End']
};
const press = (contents, name) => {
  const key =
    KEYS[
      String(name)
        .toLowerCase()
        .replace(/^arrow/, '')
    ];
  if (!key) throw new Error(`Unknown key "${name}". Known: ${Object.keys(KEYS).join(', ')}.`);
  contents.sendInputEvent({ type: 'keyDown', keyCode: key[0] });
  if (key[1]) contents.sendInputEvent({ type: 'char', keyCode: key[1] });
  contents.sendInputEvent({ type: 'keyUp', keyCode: key[0] });
};

const steps = {
  async click(contents, { ref, double }) {
    const at = await pages.run(contents, `cargo.spot(${Number(ref)})`);
    const zoom = contents.getZoomFactor();
    const x = Math.round(at.x * zoom);
    const y = Math.round(at.y * zoom);
    contents.sendInputEvent({ type: 'mouseMove', x, y });
    for (let i = 1; i <= (double ? 2 : 1); i++) {
      contents.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: i });
      contents.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: i });
    }
  },
  async type(contents, { ref, text, keep, enter }) {
    const field = await pages.run(contents, `cargo.focus(${Number(ref)}, ${!keep})`);
    if (field.direct) await pages.run(contents, `cargo.set(${Number(ref)}, ${JSON.stringify(String(text))})`);
    else if (text) await contents.insertText(String(text));
    else if (!field.empty && !keep) press(contents, 'backspace');
    if (enter) press(contents, 'enter');
  },
  choose: (contents, { ref, text }) =>
    pages.run(contents, `cargo.choose(${Number(ref)}, ${JSON.stringify(String(text))})`),
  key: async (contents, { key }) => press(contents, key),
  scroll: (contents, { ref, by = 1 }) =>
    pages.run(contents, `cargo.scroll(${Number(ref) || 0}, ${Number(by)})`),
  async wait(contents, { text, ms = 5000 }) {
    const end = Date.now() + Math.min(Number(ms), 20000);
    if (!text) return pages.sleep(Math.min(Number(ms), 20000));
    while (!(await pages.run(contents, `cargo.has(${JSON.stringify(String(text))})`).catch(() => false))) {
      if (Date.now() > end) throw new Error(`"${text}" did not appear.`);
      await pages.sleep(40);
    }
  },
  back: async contents => {
    if (!contents.navigationHistory.canGoBack()) throw new Error('There is nothing to go back to.');
    contents.navigationHistory.goBack();
  }
};

Object.assign(exports, { look, steps });
