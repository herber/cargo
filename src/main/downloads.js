'use strict';
const fs = require('fs');
const path = require('path');
const { app, shell } = require('electron');
const pdf = require('./local-pdf');

const items = new Map();
let next = 0;

const free = name => {
  const dir = app.getPath('downloads');
  const { name: base, ext } = path.parse(path.basename(name) || 'download');
  const taken = file =>
    fs.existsSync(file) || [...items.values()].some(i => i.state == 'progressing' && i.file == file);
  let file = path.join(dir, base + ext);
  for (let i = 1; taken(file); i++) file = path.join(dir, `${base} (${i})${ext}`);
  return file;
};

module.exports = ses => {
  ses.on('will-download', (event, item, contents) => {
    const id = ++next;
    const file = free(item.getFilename());
    const host = contents && (contents.hostWebContents || contents);
    const entry = {
      item,
      file,
      state: 'progressing',
      pdf: item.getMimeType() == 'application/pdf' || /\.pdf$/i.test(item.getFilename())
    };
    items.set(id, entry);
    item.setSavePath(file);

    let last = 0;
    const report = force => {
      if (!force && Date.now() - last < 200) return;
      last = Date.now();
      if (host && !host.isDestroyed()) {
        host.send('download', {
          id,
          name: path.basename(file),
          state: entry.state,
          received: item.getReceivedBytes(),
          total: item.getTotalBytes(),
          pdf: entry.pdf
        });
      }
    };

    item.on('updated', (ev, state) => {
      entry.state = state;
      report();
    });
    item.once('done', (ev, state) => {
      entry.state = state;
      report(true);
      entry.item = null;
    });
    report(true);
  });
};

module.exports.cancel = id => {
  const e = items.get(id);
  if (e && e.item) e.item.cancel();
};
// Shown in its folder, never opened: running a download stays your decision.
module.exports.show = id => {
  const e = items.get(id);
  if (e && e.state == 'completed') shell.showItemInFolder(e.file);
};
module.exports.pdf = id => {
  const e = items.get(id);
  return e && e.state == 'completed' && e.pdf ? pdf.copy(e.file) : null;
};
