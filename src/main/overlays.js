'use strict';
// Drawn on top of a page: rulers, a measuring tool and the outline of every
// element. It runs in a world of its own, so the page cannot reach it.
/* global cargoTools */
const tools = () => {
  if (window.cargoTools) return;
  const make = (name, style, parent) => {
    const el = document.createElement(name);
    Object.assign(el.style, style);
    if (parent) parent.appendChild(el);
    return el;
  };
  const layer = (style = {}) => {
    const host = make(
      'div',
      {
        all: 'initial',
        position: 'fixed',
        inset: '0',
        zIndex: '2147483647',
        pointerEvents: 'none',
        ...style
      },
      document.documentElement
    );
    return { host, root: host.attachShadow({ mode: 'closed' }) };
  };
  const label = root =>
    make(
      'div',
      {
        position: 'absolute',
        padding: '2px 6px',
        borderRadius: '4px',
        background: '#1a1a1b',
        color: '#fff',
        font: '11px/16px system-ui',
        whiteSpace: 'nowrap'
      },
      root
    );

  const start = {
    rulers() {
      const { host, root } = layer();
      const canvas = make('canvas', { position: 'absolute', inset: '0' }, root);
      const draw = () => {
        const { innerWidth: w, innerHeight: h, devicePixelRatio: d } = window;
        canvas.width = w * d;
        canvas.height = h * d;
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
        const c = canvas.getContext('2d');
        c.scale(d, d);
        c.fillStyle = '#fffffff0';
        c.fillRect(0, 0, w, 18);
        c.fillRect(0, 0, 18, h);
        c.fillStyle = '#333';
        c.font = '9px system-ui';
        const line = (length, offset, put, text) => {
          for (let at = Math.ceil(offset / 10) * 10; at < offset + length; at += 10) {
            const size = at % 100 == 0 ? 18 : at % 50 == 0 ? 9 : 5;
            if (at - offset < 18) continue;
            put(at - offset, size);
            if (at % 100 == 0) text(String(at), at - offset);
          }
        };
        line(
          w,
          Math.round(scrollX),
          (at, size) => c.fillRect(at, 18 - size, 0.5, size),
          (t, at) => c.fillText(t, at + 3, 9)
        );
        line(
          h,
          Math.round(scrollY),
          (at, size) => c.fillRect(18 - size, at, size, 0.5),
          (t, at) => {
            c.save();
            c.translate(9, at + 3);
            c.rotate(Math.PI / 2);
            c.fillText(t, 0, 0);
            c.restore();
          }
        );
      };
      draw();
      addEventListener('scroll', draw, { passive: true });
      addEventListener('resize', draw);
      return () => {
        host.remove();
        removeEventListener('scroll', draw);
        removeEventListener('resize', draw);
      };
    },

    measure() {
      const { host, root } = layer({ pointerEvents: 'auto', cursor: 'crosshair' });
      const box = make(
        'div',
        { position: 'absolute', outline: '1px solid #be1931', background: '#be193122' },
        root
      );
      const text = label(root);
      let from = null;
      const show = ev => {
        const a = from || { x: ev.clientX, y: ev.clientY };
        const x = Math.min(a.x, ev.clientX),
          y = Math.min(a.y, ev.clientY),
          w = Math.abs(a.x - ev.clientX),
          h = Math.abs(a.y - ev.clientY);
        Object.assign(box.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
        text.textContent = from ? `${w} × ${h}` : `${ev.clientX}, ${ev.clientY}`;
        text.style.left = `${Math.min(ev.clientX + 12, innerWidth - 90)}px`;
        text.style.top = `${Math.min(ev.clientY + 12, innerHeight - 24)}px`;
        host.dataset.size = text.textContent;
      };
      host.addEventListener('pointerdown', ev => {
        from = { x: ev.clientX, y: ev.clientY };
        host.setPointerCapture(ev.pointerId);
        show(ev);
        ev.preventDefault();
      });
      let still = false;
      host.addEventListener('pointermove', ev => {
        if (!still) show(ev);
      });
      host.addEventListener('pointerup', () => {
        from = null;
        still = true;
      });
      host.addEventListener(
        'pointerdown',
        () => {
          still = false;
        },
        true
      );
      const key = ev => {
        if (ev.key == 'Escape') {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          cargoTools.toggle('measure');
        }
      };
      addEventListener('keydown', key, true);
      return () => {
        host.remove();
        removeEventListener('keydown', key, true);
      };
    },

    outline() {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(
        '* { outline: 1px solid #1f6fb288 !important; } * * * * { outline-color: #be193188 !important; } * * * * * * { outline-color: #2b805688 !important; } * * * * * * * * { outline-color: #b8720f88 !important; }'
      );
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      return () => {
        document.adoptedStyleSheets = document.adoptedStyleSheets.filter(s => s != sheet);
      };
    }
  };

  const running = new Map();
  window.cargoTools = {
    toggle(name) {
      if (running.has(name)) {
        running.get(name)();
        running.delete(name);
        return false;
      }
      running.set(name, start[name]());
      return true;
    },
    on: () => [...running.keys()]
  };
};

const WORLD = 997;
const run = (contents, code) =>
  contents.executeJavaScriptInIsolatedWorld(WORLD, [{ code: `(${tools})(); ${code}` }]);

module.exports = {
  toggle: (contents, name) => {
    if (!['rulers', 'measure', 'outline'].includes(name)) throw new Error('Unknown tool');
    return run(contents, `cargoTools.toggle('${name}')`);
  },
  on: contents => run(contents, 'cargoTools.on()')
};
