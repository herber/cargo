'use strict';
// Looks for new versions once a day.
const fs = require('fs');
const path = require('path');
const packages = require('../packages');
const catalog = require('./catalog');
const runner = require('./runner');
const shop = require('./shop');

const DAY = 86400000;

const newer = (a, b) => {
  const [x, y] = [a, b].map(v => v.split('.').map(n => parseInt(n, 10) || 0));
  for (let i = 0; i < Math.max(x.length, y.length); i++)
    if ((x[i] || 0) != (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};

// Once a day. A new version starts with the next start of Cargo, and one that
// wants to do more than before asks first.
const update = async () => {
  for (const entry of [...catalog.all()]) {
    if (entry.path) continue;
    if (Date.now() - (entry.checked || 0) < DAY) continue;
    try {
      const got = await shop.download[entry.store](entry.slug, entry);
      entry.checked = Date.now();
      if (got.files) {
        const next = shop.describe(got, entry.store, entry.slug);
        const more = next.powers.filter(p => !entry.powers.includes(p));
        if (
          newer(next.version, entry.version) &&
          (!more.length ||
            (await shop.ask(
              runner.cargoWindow(),
              `Update “${entry.name}”?`,
              `The new version can also:\n${more.map(p => `• ${p}`).join('\n')}`,
              'Update'
            )))
        ) {
          await packages.write(got.files, catalog.folder(next));
          Object.assign(entry, next, { on: entry.on, checked: Date.now() });
        }
      }
      catalog.save();
    } catch (err) {
      console.warn(`${entry.name} was not updated: ${err.message}`);
    }
  }
};

// Versions that were replaced while Cargo was running.
const tidy = () => {
  for (const entry of catalog.all()) {
    const dir = path.join(catalog.root(), entry.id);
    if (!entry.dir || !fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir))
      if (name != entry.dir) fs.rmSync(path.join(dir, name), { recursive: true, force: true });
  }
};

const start = () => {
  if (!catalog.all().length) return;
  setTimeout(() => {
    tidy();
    update();
  }, 20000).unref();
};

Object.assign(exports, { update, start });
