// Runs next to every website, isolated from it. It gives the page nothing to
// use, and only reports soft shortcuts, swipes and unsaved typing.
const { ipcRenderer } = require('electron');

const mac = process.platform == 'darwin';

const typing = el => {
  while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
  return Boolean(el) && (el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName));
};

// A link lives inside an untrusted page, so identify it from the actual event
// path and only report normal web addresses to the Cargo interface.
const linkAt = ev => {
  const anchor = ev
    .composedPath()
    .find(node => node && node.nodeType == 1 && node.tagName == 'A' && node.href);
  return anchor && /^https?:/i.test(anchor.href) ? anchor : null;
};

// Shift-click is the quick way to look at a link without changing the tab.
// Catch it here because a webview receives the click before Cargo's interface.
window.addEventListener(
  'click',
  ev => {
    if (!ev.isTrusted || ev.defaultPrevented || ev.button || !ev.shiftKey) return;
    const link = linkAt(ev);
    if (!link) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    ipcRenderer.sendToHost('peek', link.href);
  },
  { capture: true }
);

// Dragging a link across a webview boundary does not expose its data to Cargo's
// renderer. Report the trusted drag here, then the sidebar can accept it.
window.addEventListener(
  'dragstart',
  ev => {
    if (!ev.isTrusted) return;
    const link = linkAt(ev);
    if (link)
      ipcRenderer.sendToHost('link-drag', { url: link.href, title: link.textContent.trim() || link.href });
  },
  { capture: true }
);
window.addEventListener('dragend', () => ipcRenderer.sendToHost('link-drag'), { capture: true });

window.addEventListener('keydown', ev => {
  if (!ev.isTrusted || ev.defaultPrevented || typing(document.activeElement)) return;
  if (!(mac ? ev.metaKey && !ev.ctrlKey : ev.ctrlKey && !ev.metaKey) || ev.altKey) return;
  const side = { ArrowLeft: ['webview-back', 'tabs-prev'], ArrowRight: ['webview-forward', 'tabs-next'] }[
    ev.key
  ];
  if (!side) return;
  ev.preventDefault();
  ipcRenderer.sendToHost('shortcut', side[ev.shiftKey ? 1 : 0]);
});

// Two fingers sideways, where the page itself has nothing to scroll. It counts
// when the fingers slow down or stop far enough out, not while they move.
if (mac && window == window.top) {
  const FAR = 240;
  let pull = 0,
    peak = 0,
    last = 0,
    mode = '',
    timer = null;
  const tell = done => ipcRenderer.sendToHost('swipe', { at: pull / FAR, done });
  const scrolls = (el, by) => {
    for (; el && el.nodeType == 1; el = el.parentElement || el.getRootNode().host) {
      const style = getComputedStyle(el);
      const root = el == document.documentElement || el == document.body;
      if (style.overscrollBehaviorX != 'auto') return true;
      if (
        el.scrollWidth <= el.clientWidth + 1 ||
        !(root ? style.overflowX != 'hidden' : /auto|scroll/.test(style.overflowX))
      )
        continue;
      if (by < 0 ? el.scrollLeft > 0 : el.scrollLeft + el.clientWidth < el.scrollWidth - 1) return true;
    }
    return false;
  };
  const end = () => {
    if (mode == 'pull') {
      const done = Math.abs(pull) >= FAR;
      if (!done) pull = 0;
      tell(done);
    }
    mode = '';
  };
  window.addEventListener(
    'wheel',
    ev => {
      if (!ev.isTrusted || ev.ctrlKey) return;
      if (ev.timeStamp - last > 180) {
        mode = '';
        pull = peak = 0;
      }
      last = ev.timeStamp;
      if (!mode)
        mode =
          !ev.defaultPrevented &&
          Math.abs(ev.deltaX) > 2 * Math.abs(ev.deltaY) &&
          !scrolls(ev.target, ev.deltaX)
            ? 'pull'
            : 'off';
      if (mode != 'pull') return;
      if (ev.defaultPrevented) {
        pull = 0;
        tell(false);
        mode = 'off';
        return;
      }
      pull += ev.deltaX;
      peak = Math.max(peak, Math.abs(ev.deltaX));
      clearTimeout(timer);
      if (Math.abs(pull) >= FAR && Math.abs(ev.deltaX) < peak / 2) {
        tell(true);
        mode = 'off';
        return;
      }
      tell(false);
      timer = setTimeout(end, 160);
    },
    { passive: true }
  );
}

// A tab somebody typed into is never put to sleep.
window.addEventListener(
  'input',
  ev => {
    if (ev.isTrusted) ipcRenderer.sendToHost('typed');
  },
  { capture: true, once: true }
);

// Data instead of a website: JSON becomes a tree you can fold.
const tree = text => {
  // Numbers keep the digits they were written with, however long.
  class Digits {
    constructor(source) {
      this.source = source;
    }
  }
  const data = JSON.parse(text, (key, value, context) =>
    typeof value == 'number' && context && context.source ? new Digits(context.source) : value
  );
  const make = (name, className, content) => {
    const el = document.createElement(name);
    el.className = className;
    if (content !== undefined) el.textContent = content;
    return el;
  };
  const nested = value => value && typeof value == 'object' && !(value instanceof Digits);

  const node = (key, value, depth) => {
    const name = key === null ? [] : [make('b', '', key), ': '];
    if (!nested(value)) {
      const line = make('div', 'line');
      const kind = value instanceof Digits ? 'number' : value === null ? 'null' : typeof value;
      line.append(
        ...name,
        make('span', kind, value instanceof Digits ? value.source : JSON.stringify(value))
      );
      return line;
    }
    const list = Array.isArray(value);
    const entries = Object.entries(value);
    const fold = make('details', '');
    const head = make('summary', '');
    head.append(...name, make('i', '', list ? `[${entries.length}]` : `{${entries.length}}`));
    fold.append(head);
    // Children are made when they are first shown, so large files open fast.
    const fill = () => {
      if (fold.childElementCount > 1) return;
      let at = 0;
      const more = () => {
        fold.append(...entries.slice(at, (at += 500)).map(([k, v]) => node(k, v, depth + 1)));
        if (at < entries.length) {
          const next = make('button', '', `${entries.length - at} more`);
          next.onclick = () => {
            next.remove();
            more();
          };
          fold.append(next);
        }
      };
      more();
    };
    fold.addEventListener('toggle', () => {
      if (fold.open) fill();
    });
    if (depth < 3 && entries.length <= 500) {
      fill();
      fold.open = true;
    }
    return fold;
  };

  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`:root { color-scheme: light dark; } body { margin: 0; font: 12px/20px ui-monospace, monospace; }
    header { position: sticky; top: 0; padding: 8px 16px; background: Canvas; border-bottom: 1px solid #8883; font: 12px system-ui; } main { padding: 12px 16px 48px; overflow-wrap: anywhere; }
    button { font: 12px system-ui; padding: 4px 12px; border: 0; border-radius: 8px; background: #8882; color: inherit; } b { font-weight: 500; } i { font-style: normal; color: #8a8a90; }
    details > :not(summary) { margin-left: 20px; } .line { padding-left: 14px; } summary { cursor: default; } .string { color: light-dark(#2b8056, #7ccfa2); } .number { color: light-dark(#1f6fb2, #7db8ea); } .boolean, .null { color: light-dark(#be1931, #f0808b); } pre { white-space: pre-wrap; }`);
  const main = make('main', '');
  const raw = document.querySelector('pre') || make('pre', '', text);
  const swap = make('button', '', 'Raw');
  let plain = false;
  swap.onclick = () => {
    plain = !plain;
    swap.textContent = plain ? 'Tree' : 'Raw';
    main.replaceChildren(plain ? raw : shown);
  };
  const shown = node(null, data, 0);
  const bar = make('header', '');
  bar.append(swap);
  main.append(shown);
  document.adoptedStyleSheets = [sheet];
  document.body.replaceChildren(bar, main);
};
window.addEventListener('DOMContentLoaded', () => {
  if (window != window.top || !/^application\/([\w.-]+\+)?json$|^text\/json$/.test(document.contentType))
    return;
  const text = document.body.textContent;
  // Anything that is not valid stays as it is.
  if (text.length < 10e6)
    try {
      tree(text);
    } catch (err) {
      /* shown as text */
    }
});
