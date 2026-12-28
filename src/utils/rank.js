// Scores how well `text` matches what was typed. 0 means it does not.
// `words` is the lowercased query split on spaces; every word has to match.
const score = (words, title, url) => {
  let total = 0;
  for (const word of words) {
    let best = 0;
    const t = title.indexOf(word);
    if (t == 0) best = 10;
    else if (t > 0) best = /[\p{L}\p{N}]/u.test(title[t - 1]) ? 3 : 7;
    if (best < 9) {
      const u = url.indexOf(word);
      if (u == 0) best = 9;
      else if (u > 0) best = Math.max(best, url[u - 1] == '.' || url[u - 1] == '/' ? 5 : 2);
    }
    if (!best) return 0;
    total += best;
  }
  return total;
};

const plain = url => url.replace(/^https?:\/\/(www\.)?/, '');

// Lowercasing every entry on every key press is what makes searching a long
// history slow, so each entry is prepared once and remembered.
const prepared = new WeakMap();
const prepare = entry => {
  let p = prepared.get(entry);
  if (!p || p.source != entry.title) {
    p = {
      source: entry.title,
      title: (entry.title || '').toLowerCase(),
      url: plain(entry.url || '').toLowerCase()
    };
    prepared.set(entry, p);
  }
  return p;
};

// Best `limit` entries for a query. Entries are {title, url}; among equally
// good matches the earlier one wins, and each address appears once.
const search = (query, entries, limit = 5) => {
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w, i, all) => (all.length == 1 ? plain(w) || w : w));
  if (!words.length) return [];
  const top = [];
  const seen = new Set();
  for (const entry of entries) {
    const p = prepare(entry);
    const value = score(words, p.title, p.url);
    if (!value) continue;
    const id = entry.url || entry.title;
    if (top.length == limit && value <= top[limit - 1].value) continue;
    if (seen.has(id)) {
      const old = top.find(t => t.id == id);
      if (!old || old.value >= value) continue;
      top.splice(top.indexOf(old), 1);
    }
    let i = top.length;
    while (i > 0 && top[i - 1].value < value) i--;
    top.splice(i, 0, { id, value, entry });
    seen.add(id);
    if (top.length > limit) seen.delete(top.pop().id);
  }
  return top.map(t => t.entry);
};

module.exports = { search, score };
