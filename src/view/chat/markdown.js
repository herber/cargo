// A small Markdown renderer. It builds elements and text nodes directly, so
// nothing an answer contains can ever turn into live HTML.
const el = (tag, className, children = []) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
};

const token =
  /(`+)([^`]|[^`].*?[^`])\1(?!`)|\*\*(.+?)\*\*|(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])|(?<!\w)_(?!\s)(.+?)(?<!\s)_(?!\w)|~~(.+?)~~|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>()\]]+[^\s<>()\].,;:!?'"])/;

const inline = (text, open) => {
  const out = [];
  let rest = text;
  for (let m; (m = token.exec(rest));) {
    if (m.index) out.push(rest.slice(0, m.index));
    if (m[2] !== undefined) out.push(el('code', '', [m[2]]));
    else if (m[3] !== undefined) out.push(el('strong', '', inline(m[3], open)));
    else if (m[4] !== undefined || m[5] !== undefined) out.push(el('em', '', inline(m[4] || m[5], open)));
    else if (m[6] !== undefined) out.push(el('s', '', inline(m[6], open)));
    else {
      const url = m[8] || m[9];
      const a = el('a', '', m[7] ? inline(m[7], open) : [url]);
      a.title = url;
      a.href = url;
      a.addEventListener('click', ev => {
        ev.preventDefault();
        open(url, ev);
      });
      out.push(a);
    }
    rest = rest.slice(m.index + m[0].length);
  }
  if (rest) out.push(rest);
  return out;
};

const item = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const cells = line =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map(c => c.trim().replace(/\\\|/g, '|'));

const render = (source, { open = () => {}, copy = () => {} } = {}) => {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const out = document.createDocumentFragment();
  let i = 0;

  const list = indent => {
    const first = item.exec(lines[i]);
    const ordered = /\d/.test(first[2]);
    const node = el(ordered ? 'ol' : 'ul');
    if (ordered) node.start = parseInt(first[2], 10);
    while (i < lines.length) {
      const m = item.exec(lines[i]);
      if (!m || m[1].length < indent) {
        // A wrapped line still belongs to the item above it.
        if (!m && lines[i].trim() && /^\s+/.test(lines[i]) && node.lastChild) {
          node.lastChild.append(' ', ...inline(lines[i++].trim(), open));
          continue;
        }
        if (
          !m &&
          !lines[i].trim() &&
          lines[i + 1] &&
          item.test(lines[i + 1]) &&
          item.exec(lines[i + 1])[1].length >= indent
        ) {
          i++;
          continue;
        }
        break;
      }
      if (m[1].length > indent && node.lastChild) node.lastChild.append(list(m[1].length));
      else {
        const task = /^\[([ xX])\] (.*)$/.exec(m[3]);
        node.append(
          el('li', task ? `task ${task[1] == ' ' ? '' : 'done'}` : '', inline(task ? task[2] : m[3], open))
        );
        i++;
      }
    }
    return node;
  };

  while (i < lines.length) {
    const line = lines[i];
    let m;
    if (!line.trim()) {
      i++;
      continue;
    }

    if ((m = /^\s*(```+|~~~+)\s*([\w+#.-]*)/.exec(line))) {
      const body = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith(m[1]); i++) body.push(lines[i]);
      i++;
      const text = body.join('\n');
      const button = el('button', 'code-copy', ['Copy']);
      button.addEventListener('click', () => {
        copy(text);
        button.textContent = 'Copied';
      });
      out.append(
        el('div', 'code', [
          el('div', 'code-head', [el('span', '', [m[2] || 'text']), button]),
          el('pre', '', [el('code', '', [text])])
        ])
      );
    } else if ((m = /^!\[([^\]]*)\]\((https:\/\/[^\s)]+)\)\s*$/.exec(line))) {
      const image = el('img', 'generated-image');
      image.alt = m[1];
      image.src = m[2];
      image.loading = 'lazy';
      image.referrerPolicy = 'no-referrer';
      out.append(el('figure', 'generated-image-frame', [image, m[1] ? el('figcaption', '', [m[1]]) : '']));
      i++;
    } else if ((m = /^(#{1,6})\s+(.*)$/.exec(line))) {
      out.append(el(`h${Math.min(6, m[1].length + 2)}`, '', inline(m[2].replace(/\s+#+$/, ''), open)));
      i++;
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      out.append(el('hr'));
      i++;
    } else if (/^\s*>/.test(line)) {
      const body = [];
      for (; i < lines.length && /^\s*>/.test(lines[i]); i++) body.push(lines[i].replace(/^\s*>\s?/, ''));
      out.append(el('blockquote', '', [render(body.join('\n'), { open, copy })]));
    } else if (item.test(line)) {
      out.append(list(item.exec(line)[1].length));
    } else if (
      line.includes('|') &&
      /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1] || '') &&
      lines[i + 1].includes('-')
    ) {
      const head = el(
        'tr',
        '',
        cells(line).map(c => el('th', '', inline(c, open)))
      );
      const body = [];
      for (i += 2; i < lines.length && lines[i].includes('|'); i++)
        body.push(
          el(
            'tr',
            '',
            cells(lines[i]).map(c => el('td', '', inline(c, open)))
          )
        );
      out.append(el('div', 'table', [el('table', '', [el('thead', '', [head]), el('tbody', '', body)])]));
    } else {
      const body = [];
      do body.push(lines[i++]);
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^\s*(```|~~~|#{1,6}\s|>)/.test(lines[i]) &&
        !item.test(lines[i])
      );
      const p = el('p');
      body.forEach((text, n) => {
        if (n) p.append(el('br'));
        p.append(...inline(text, open));
      });
      out.append(p);
    }
  }
  return out;
};

module.exports = render;
