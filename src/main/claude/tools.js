'use strict';
// The tools Claude gets.
const window = require('../../window');
const { find } = require('../guests');
const desk = require('./desk');
const pages = require('./page');
const hands = require('./act');

const contentsOf = async (what, args) => {
  const { contents: id, tab } = await desk.tabs(what, args);
  const contents = window
    .all()
    .map(w => find(id, w.webContents))
    .find(Boolean);
  if (!contents) throw new Error('This tab has no website open.');
  return { contents, tab };
};
const web = url => {
  const full =
    /^[a-z][\w+.-]*:/i.test(url) && !/^localhost:/i.test(url)
      ? url
      : `${/^(localhost|127\.)/.test(url) ? 'http' : 'https'}://${url}`;
  if (!/^https?:\/\//i.test(full)) throw new Error('Only http and https addresses can be opened.');
  return new URL(full).href;
};
const text = value => [{ type: 'text', text: value }];
const list = async () =>
  (await desk.tabs('list'))
    .map(t => `${t.active ? '*' : ' '} tab ${t.tab}: ${t.title} ${t.url}${t.asleep ? ' (asleep)' : ''}`)
    .join('\n') || 'No tabs.';

const tools = {
  async tabs({ close, show }) {
    if (close) await desk.tabs('close', { tab: close });
    if (show) await desk.tabs('use', { tab: show });
    return text(await list());
  },
  async open({ url, tab, new_tab: fresh }) {
    const { contents, tab: n } = await contentsOf('open', { url: web(url), tab, fresh });
    await pages.settle(contents);
    return text(await hands.look(contents, n));
  },
  async read({ tab, max_chars: most }) {
    const { contents, tab: n } = await contentsOf('find', { tab });
    if (contents.isLoadingMainFrame()) await pages.settle(contents);
    return text(await hands.look(contents, n, { most: Math.min(Number(most) || 24000, 200000) }));
  },
  async act({ tab, steps: plan }) {
    if (!Array.isArray(plan) || !plan.length) throw new Error('Give at least one step.');
    const { contents, tab: n } = await contentsOf('use', { tab });
    if (contents.isLoadingMainFrame()) await pages.settle(contents);
    let done = 0;
    let problem = '';
    for (const step of plan.slice(0, 50)) {
      try {
        if (!Object.hasOwn(hands.steps, step.do)) throw new Error(`Unknown step "${step.do}".`);
        await pages.run(contents, 'cargo.watch()');
        await hands.steps[step.do](contents, step);
        // Typing shows at once. What a last click sets off may need the network.
        const acts = step.do == 'click' || step.do == 'key' || step.enter;
        await pages.settle(contents, !acts ? 12 : step == plan[plan.length - 1] ? 400 : 60);
        done++;
      } catch (err) {
        problem = `Step ${done + 1} (${step.do}) failed: ${err.message}\nThe steps before it were done, the ones after it were not.\n\n`;
        break;
      }
      if (contents.isDestroyed()) return text(`The tab was closed.\n${await list()}`);
    }
    // A click may have opened another tab.
    const now = await desk.tabs('current');
    const other = now.tab != n ? `Now showing tab ${now.tab}: ${now.title} ${now.url}\n\n` : '';
    return {
      content: text(problem + other + (await hands.look(contents, n, { full: false }))),
      isError: Boolean(problem)
    };
  },
  async screenshot({ tab }) {
    const { contents } = await contentsOf('use', { tab });
    await pages.settle(contents, 16);
    let image = await contents.capturePage();
    const { width } = image.getSize();
    if (width > 1280) image = image.resize({ width: 1280, quality: 'good' });
    return [{ type: 'image', data: image.toJPEG(70).toString('base64'), mimeType: 'image/jpeg' }];
  }
};

Object.assign(exports, { text, tools });
