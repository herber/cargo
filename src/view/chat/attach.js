// Turns pages, files and quotes into what is sent.
const store = require('../utils/store');
const tree = require('./tree');

const LIMIT = 100000; // characters of a page that are sent

module.exports = (emitter, state, ui) => {
  const extract = async view => {
    state.wake(view);
    for (let i = 0; i < 100; i++) {
      try {
        if (!view.webview.isLoading() || i > 40) {
          const text = await view.webview.executeJavaScript('document.body ? document.body.innerText : ""');
          return text.trim();
        }
      } catch (err) {
        /* not ready yet */
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return '';
  };

  const safe = text =>
    String(text).replace(/[<>"&]/g, c => ({ '<': '&lt;', '>': '&gt;', '"': '&quot;', '&': '&amp;' })[c]);

  // Turns attachments into what Claude reads. The text of a page is taken once,
  // when you send, and stays part of that message.
  const blocks = async list => {
    const out = [];
    for (const a of list) {
      if (a.is !== undefined) out.push({ type: 'text', text: a.text });
      else if (a.kind == 'tab') {
        const text = await extract(a.view);
        a.cut = text.length > LIMIT;
        out.push({
          type: 'text',
          text: `<page title="${safe(a.title)}" url="${safe(a.url)}"${a.cut ? ' note="cut short, only the start is included"' : ''}>\n${text.slice(0, LIMIT) || '(this page has no readable text)'}\n</page>`
        });
      } else if (a.kind == 'quote') {
        out.push({ type: 'text', text: `<selection from="${safe(a.url)}">\n${a.text}\n</selection>` });
      } else if (a.file.type == 'text/plain') {
        out.push({
          type: 'document',
          source: { type: 'text', media_type: 'text/plain', data: a.file.data },
          title: a.title
        });
      } else {
        const source = { type: 'base64', media_type: a.file.type, data: a.file.data };
        out.push(
          a.file.type == 'application/pdf'
            ? { type: 'document', source, title: a.title }
            : { type: 'image', source }
        );
      }
    }
    return out;
  };

  // In a tab of its own, chat is about the page you came from.
  const beside = () => {
    const view = state.current();
    return view && view.page == 'chat' ? state.find(view.from) : view;
  };

  // The message the next one answers.
  const above = () =>
    ui.target && ui.target.parent !== undefined
      ? ui.target.parent
      : (tree.last(ui.chat, ui.target ? ui.target.thread : null) || {}).id;

  const page = () => {
    const view = beside();
    if (
      !state.settings.chatPage ||
      store.incognito ||
      !view ||
      !view.webview ||
      view.page ||
      view.url == ui.dismissed
    )
      return null;
    if (ui.attached.some(a => a.view == view)) return null;
    // Once per branch is enough.
    const from = above();
    if (from && tree.path(ui.chat, from).some(n => (n.attachments || []).some(a => a.url == view.url)))
      return null;
    return { kind: 'tab', title: view.title, url: view.url, view, auto: true };
  };

  Object.assign(ui, { blocks, beside, above, page });
};
