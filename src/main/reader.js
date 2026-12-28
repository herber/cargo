'use strict';
// Runs inside a website, in a world of its own that the website cannot see or
// change. Turns the page into short lines of text, with a number for
// everything that can be used, and finds those things again by number.
module.exports = () => {
  if (globalThis.cargo) return;
  const numbers = new WeakMap();
  const things = new Map();
  let next = 1;

  const number = el => {
    let n = numbers.get(el);
    if (!n) {
      n = next++;
      numbers.set(el, n);
      things.set(n, new WeakRef(el));
    }
    return n;
  };
  const get = n => {
    const ref = things.get(n);
    const el = ref && ref.deref();
    return el && el.isConnected ? el : null;
  };

  const ROLES = { A: 'link', BUTTON: 'button', SELECT: 'choice', TEXTAREA: 'field', SUMMARY: 'button' };
  const USABLE =
    /^(button|link|checkbox|radio|switch|tab|menuitem|menuitemcheckbox|menuitemradio|option|combobox|textbox|searchbox|slider|spinbutton|treeitem)$/;
  const SKIP = /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|HEAD|META|LINK)$/;
  const clean = text => (text || '').replace(/\s+/g, ' ').trim();
  const short = (text, most = 120) => {
    const t = clean(text);
    return t.length > most ? `${t.slice(0, most)}…` : t;
  };

  const kind = el => {
    const role = el.getAttribute('role');
    if (role && USABLE.test(role)) return role;
    if (el.tagName == 'INPUT') {
      if (el.type == 'hidden') return null;
      if (/^(button|submit|reset|image)$/.test(el.type)) return 'button';
      return /^(checkbox|radio|file|range|color)$/.test(el.type) ? el.type : 'field';
    }
    if (el.tagName == 'A') return el.hasAttribute('href') ? 'link' : null;
    if (ROLES[el.tagName]) return ROLES[el.tagName];
    if (el.isContentEditable && !(el.parentElement && el.parentElement.isContentEditable)) return 'field';
    return el.hasAttribute('onclick') || (el.tabIndex >= 0 && el.hasAttribute('tabindex')) ? 'button' : null;
  };

  const name = el => {
    const by = el.getAttribute('aria-labelledby');
    const label =
      by &&
      by
        .split(/\s+/)
        .map(id => (el.getRootNode().getElementById(id) || {}).textContent)
        .join(' ');
    const image = el.querySelector && el.querySelector('img[alt], svg[aria-label], svg title');
    const own = /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable ? '' : el.innerText;
    return short(
      label ||
        el.getAttribute('aria-label') ||
        (el.labels && el.labels[0] && el.labels[0].innerText) ||
        own ||
        el.placeholder ||
        (/^(button|submit|reset)$/.test(el.type) && el.value) ||
        el.title ||
        (image && (image.getAttribute('alt') || image.getAttribute('aria-label') || image.textContent)) ||
        el.name ||
        (el.pathname && `to ${el.pathname}`) ||
        ''
    );
  };

  const state = (el, what) => {
    const out = [];
    const aria = k => el.getAttribute(`aria-${k}`);
    if (what == 'field' || what == 'combobox' || what == 'textbox' || what == 'searchbox') {
      // ✅ SECURITY: passwords stay in the page.
      const value =
        el.type == 'password' ? (el.value ? '(hidden)' : '') : el.isContentEditable ? el.innerText : el.value;
      if (value) out.push(`= "${short(value, 200)}"`);
      if (el.type == 'password') out.push('password');
    }
    if (what == 'choice')
      out.push(
        `= "${short(el.selectedOptions[0] && el.selectedOptions[0].text)}" of ${[...el.options]
          .slice(0, 30)
          .map(o => `"${short(o.text, 40)}"`)
          .join(', ')}${el.options.length > 30 ? ` and ${el.options.length - 30} more` : ''}`
      );
    if (el.checked || aria('checked') == 'true') out.push('checked');
    if (aria('selected') == 'true' || (aria('current') && aria('current') != 'false')) out.push('selected');
    if (aria('expanded')) out.push(aria('expanded') == 'true' ? 'open' : 'closed');
    if (el.disabled || aria('disabled') == 'true') out.push('disabled');
    return out.length ? ` ${out.join(' ')}` : '';
  };

  const visible = el =>
    el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: false });

  const read = most => {
    const lines = [];
    let size = 0;
    let line = '';
    let cut = false;
    const flush = () => {
      const text = clean(line);
      line = '';
      // Nothing but the mark of a list, cell or heading.
      if (!text || /^([-|]|#+)$/.test(text)) return;
      if (size + text.length > most) {
        cut = true;
        return;
      }
      size += text.length + 1;
      lines.push(text);
    };
    const walk = node => {
      if (cut) return;
      if (node.nodeType == 3) {
        line += node.data;
        return;
      }
      if (node.nodeType != 1 || SKIP.test(node.tagName) || node.getAttribute('aria-hidden') == 'true') return;
      const contents = getComputedStyle(node).display == 'contents';
      if (!contents && !visible(node)) return;

      const what = kind(node);
      if (what) {
        const text = name(node);
        const inline = what == 'link' && line;
        if (!inline) flush();
        line += ` [${number(node)}] ${what} "${text}"${state(node, what)}`;
        if (!inline) flush();
        // Cards are often one big link: what is usable inside still counts.
        if (
          !/^(SELECT|TEXTAREA|INPUT)$/.test(node.tagName) &&
          node.querySelector('a[href], button, input, select, textarea')
        ) {
          for (const inner of node.querySelectorAll('a[href], button, input, select, textarea'))
            if (visible(inner) && kind(inner)) {
              flush();
              line = `[${number(inner)}] ${kind(inner)} "${name(inner)}"${state(inner, kind(inner))}`;
              flush();
            }
        }
        return;
      }
      if (node.tagName == 'IMG') {
        if (node.alt) line += ` (picture: ${short(node.alt)})`;
        return;
      }
      if (node.tagName == 'IFRAME') {
        flush();
        line = `(frame: ${short(node.title || node.src, 80)}, not read)`;
        flush();
        return;
      }
      if (node.tagName == 'BR') return flush();
      const block = !contents && !/^inline/.test(getComputedStyle(node).display);
      const heading = /^H([1-6])$/.exec(node.tagName);
      if (block) flush();
      if (heading) line = `${'#'.repeat(heading[1])} `;
      if (node.tagName == 'LI') line = '- ';
      if (/^T[DH]$/.test(node.tagName) && node.previousElementSibling) line = '| ';
      for (const child of (node.shadowRoot || node).childNodes) walk(child);
      if (node.tagName == 'SLOT') for (const child of node.assignedNodes()) walk(child);
      if (block) {
        if (/^#+ $|^- $|^\| $/.test(line)) line = '';
        flush();
      }
    };
    if (document.body) walk(document.body);
    flush();
    const above = Math.round(scrollY);
    const below = Math.max(0, Math.round(document.documentElement.scrollHeight - scrollY - innerHeight));
    return { title: document.title, url: location.href, lines, cut, above, below };
  };

  // Where to click for a number, after making sure nothing lies on top of it.
  const spot = n => {
    const el = get(n);
    if (!el) return { error: `[${n}] is no longer on the page. Read it again.` };
    if (el.disabled) return { error: `[${n}] is disabled.` };
    const shown = r =>
      r.width && r.height && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
    if (!shown(el.getBoundingClientRect()))
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const boxes = [...el.getClientRects()].filter(r => r.width && r.height);
    if (!boxes.length) return { error: `[${n}] is not visible.` };
    let top = null;
    for (const r of boxes) {
      for (const [fx, fy] of [
        [0.5, 0.5],
        [0.2, 0.5],
        [0.8, 0.5]
      ]) {
        const x = Math.max(0, r.left) + (Math.min(innerWidth, r.right) - Math.max(0, r.left)) * fx;
        const y = Math.max(0, r.top) + (Math.min(innerHeight, r.bottom) - Math.max(0, r.top)) * fy;
        top = document.elementFromPoint(x, y);
        while (
          top &&
          top.shadowRoot &&
          top.shadowRoot.elementFromPoint(x, y) &&
          top.shadowRoot.elementFromPoint(x, y) != top
        )
          top = top.shadowRoot.elementFromPoint(x, y);
        let up = top;
        while (up && up != el) up = up.parentNode || up.host;
        if (up || (top && el.labels && [...el.labels].some(l => l.contains(top)))) return { x, y };
      }
    }
    return {
      error: `[${n}] is covered by ${top ? `${top.tagName.toLowerCase()} "${short(top.innerText, 60)}"` : 'something else'}. Close that first.`
    };
  };

  const focus = (n, clear) => {
    const el = get(n);
    if (!el) return { error: `[${n}] is no longer on the page. Read it again.` };
    if (el.disabled || el.readOnly) return { error: `[${n}] cannot be changed.` };
    if (!el.isContentEditable && !/^(INPUT|TEXTAREA)$/.test(el.tagName))
      return { error: `[${n}] is not a text field.` };
    el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    el.focus();
    if (clear) {
      if (el.select) el.select();
      else getSelection().selectAllChildren(el);
    }
    // Dates, colors and the like take a value, not letters.
    return {
      direct: /^(date|time|datetime-local|month|week|color|range)$/.test(el.type),
      empty: !(el.isContentEditable ? el.innerText.trim() : el.value)
    };
  };

  const fire = el => {
    for (const type of ['input', 'change']) el.dispatchEvent(new Event(type, { bubbles: true }));
  };
  const set = (n, value) => {
    const el = get(n);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value);
    fire(el);
    return el.value == value ? {} : { error: `[${n}] does not accept "${value}".` };
  };
  const choose = (n, value) => {
    const el = get(n);
    if (!el || el.tagName != 'SELECT') return { error: `[${n}] is not a list of choices.` };
    const same = text => clean(text).toLowerCase() == clean(value).toLowerCase();
    const option = [...el.options].find(o => same(o.text) || same(o.value));
    if (!option) return { error: `"${value}" is not one of the choices of [${n}].` };
    el.value = option.value;
    fire(el);
    return {};
  };
  const scroll = (n, by) => {
    if (n) {
      const el = get(n);
      if (!el) return { error: `[${n}] is no longer on the page. Read it again.` };
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
    } else scrollBy({ top: by * innerHeight * 0.85, behavior: 'instant' });
    return {};
  };

  // Watching starts before a step, so that even an instant reaction is seen.
  let changed = 0;
  let onChange = null;
  const observer = new MutationObserver(() => {
    changed = performance.now();
    if (onChange) onChange();
  });
  const watch = () => {
    changed = 0;
    observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  };
  // Resolves once the page stopped changing for a moment. When nothing changes
  // at all, it gives up after `patience`.
  const calm = (quiet, patience, most) =>
    new Promise(resolve => {
      if (!onChange)
        observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
      let timer;
      const end = () => {
        clearTimeout(timer);
        clearTimeout(limit);
        observer.disconnect();
        onChange = null;
        changed = 0;
        resolve(true);
      };
      const limit = setTimeout(end, most);
      onChange = () => {
        clearTimeout(timer);
        timer = setTimeout(end, quiet);
      };
      timer = setTimeout(end, changed ? Math.max(0, quiet - (performance.now() - changed)) : patience);
    });
  const has = text =>
    clean(document.body ? document.body.innerText : '')
      .toLowerCase()
      .includes(clean(text).toLowerCase());

  globalThis.cargo = { read, spot, focus, set, choose, scroll, watch, calm, has };
};
