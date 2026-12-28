const html = require('xou');
const icon = require('./icons');

// Layers above the page. Only one is open at a time, Escape or a click next to
// it closes it, and focus returns to the page.
let open = null;
let watcher = () => {};

const layer = (element, { onClose = () => {}, dim = false, emitter } = {}) => {
  if (open) open();
  const root = html`<div class="layer ${dim ? 'dim' : ''}" tabindex="-1"></div>`;
  root.appendChild(element);
  document.body.appendChild(root);
  // Take the keyboard from the website, or Escape would never get here.
  root.focus();

  const close = ({ focus = true } = {}) => {
    if (open != close) return;
    open = null;
    root.remove();
    setTimeout(() => watcher(Boolean(open)));
    onClose();
    // Focusing a website takes effect late, and would take the keyboard from a
    // layer that opens right after this one.
    if (focus && emitter)
      setTimeout(() => {
        if (!open) emitter.emit('webview-set-focus');
      });
  };

  root.addEventListener('mousedown', ev => {
    if (ev.target == root) close();
  });
  root.addEventListener('keydown', ev => {
    if (ev.key == 'Escape' && !ev.defaultPrevented) {
      ev.preventDefault();
      close();
    }
  });
  open = close;
  watcher(true);
  return close;
};

const toasts = html`<div id="toasts" role="status"></div>`;

const toast = ({ text, action, run, time = 3500 }) => {
  if (!toasts.isConnected) document.body.appendChild(toasts);
  const element = html`<div class="toast"><span>${text}</span></div>`;
  const close = () => {
    element.classList.add('leaving');
    setTimeout(() => element.remove(), 180);
  };
  if (action)
    element.appendChild(
      html`<button onclick=${() => {
        run();
        close();
      }}>${action}</button>`
    );
  toasts.appendChild(element);
  while (toasts.children.length > 3) toasts.firstChild.remove();
  // It waits while you point at it, so there is time to read or press Undo.
  let timer = setTimeout(close, action ? 7000 : time);
  element.addEventListener('mouseenter', () => clearTimeout(timer));
  element.addEventListener('mouseleave', () => {
    timer = setTimeout(close, 1500);
  });
};

// A panel with a title, used by history, downloads and settings.
const panel = (title, body, options = {}) => {
  let close;
  const element = html`<div class="panel ${options.className || ''}" role="dialog" aria-label="${title}">
    <header><h1>${title}</h1><button class="tool" title="Close" onclick=${() => close()}>${icon('close')}</button></header>
  </div>`;
  element.appendChild(body);
  close = layer(element, { dim: true, ...options });
  return close;
};

module.exports = {
  watch: fn => {
    watcher = fn;
  },
  layer,
  toast,
  panel,
  close: () => open && open(),
  isOpen: () => Boolean(open)
};
