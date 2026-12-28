'use strict';
// Chats are plain JSON files, one per chat, in Cargo's own data folder.
const fs = require('fs').promises;
const path = require('path');
const { app } = require('electron');

const dir = () => path.join(app.getPath('userData'), 'chats');
const file = id => {
  if (!/^[\w-]{1,64}$/.test(id)) throw new Error('Invalid chat id');
  return path.join(dir(), `${id}.json`);
};

let writes = Promise.resolve();

const text = chat =>
  Object.values(chat.nodes || {})
    .map(n => n.text || '')
    .join('\n');

module.exports = {
  async list(query = '') {
    // The one you just wrote in may still be on its way to the disk.
    await writes.catch(() => {});
    const names = await fs.readdir(dir()).catch(() => []);
    const q = String(query).toLowerCase();
    const chats = await Promise.all(
      names
        .filter(n => n.endsWith('.json'))
        .map(async n => {
          try {
            const chat = JSON.parse(await fs.readFile(path.join(dir(), n), 'utf8'));
            if (q && !(chat.title + '\n' + text(chat)).toLowerCase().includes(q)) return null;
            return {
              id: chat.id,
              title: chat.title,
              updated: chat.updated,
              count: Object.keys(chat.nodes).length
            };
          } catch (err) {
            return null;
          }
        })
    );
    return chats.filter(Boolean).sort((a, b) => b.updated - a.updated);
  },

  load: async id => JSON.parse(await fs.readFile(file(id), 'utf8')),

  save(chat) {
    const target = file(chat.id);
    const data = JSON.stringify(chat);
    writes = writes
      .catch(() => {})
      .then(async () => {
        await fs.mkdir(dir(), { recursive: true });
        await fs.writeFile(target + '.tmp', data, { mode: 0o600 });
        await fs.rename(target + '.tmp', target);
      });
    return writes;
  },

  remove: id => (writes = writes.catch(() => {}).then(() => fs.rm(file(id), { force: true })))
};
