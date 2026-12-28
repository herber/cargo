// Colors the source of a page. Everything is escaped, so the result can only
// ever be text inside <span> elements.
const escape = text =>
  text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const mark = (kind, text) => `<span class="${kind}">${escape(text)}</span>`;

const token = /(<!--[\s\S]*?(?:-->|$))|(<\/?[a-z][^\s/>]*)((?:"[^"]*"|'[^']*'|[^'">])*)(>?)/gi;
const attribute = /([^\s=/]+)(\s*=\s*)("[^"]*"|'[^']*'|[^\s"']+)|([^\s=]+)|(\s+)|(=)/g;

const color = text => {
  let out = '';
  let at = 0;
  for (const m of text.matchAll(token)) {
    out += escape(text.slice(at, m.index));
    if (m[1]) out += mark('c', m[1]);
    else {
      out += mark('t', m[2]);
      let done = 0;
      for (const a of m[3].matchAll(attribute)) {
        out += escape(m[3].slice(done, a.index));
        out += a[1]
          ? mark('a', a[1]) + escape(a[2]) + mark('s', a[3])
          : a[4]
            ? mark('a', a[4])
            : escape(a[0]);
        done = a.index + a[0].length;
      }
      out += escape(m[3].slice(done)) + mark('t', m[4]);
    }
    at = m.index + m[0].length;
  }
  return out + escape(text.slice(at));
};

module.exports = { color };
