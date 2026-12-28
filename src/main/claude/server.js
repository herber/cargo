'use strict';
// The socket that bridge/ talks to.
const fs = require('fs');
const net = require('net');
const path = require('path');
const { app } = require('electron');
const desk = require('./desk');
const kit = require('./tools');
const { named } = require('../../utils/agents');

// Sockets have short names, and only you may open this one.
const socket = () => path.join(app.getPath('userData'), 'claude.sock');
const program = () =>
  app.isPackaged
    ? path.join(process.resourcesPath, 'cargo-mcp')
    : path.join(__dirname, '../../../bridge/target/release/cargo-mcp');

/*
  The socket
*/
let server = null;
const open = new Set();

const answer = async request => {
  if (!Object.hasOwn(kit.tools, request.tool)) throw new Error(`Unknown tool "${request.tool}".`);
  const result = await desk.agent.run(named(request.who), () => kit.tools[request.tool](request.args || {}));
  return Array.isArray(result) ? { content: result } : result;
};

const connected = client => {
  open.add(client);
  client.setEncoding('utf8');
  client.setNoDelay();
  let rest = '';
  let turn = Promise.resolve();
  client.on('data', piece => {
    const lines = (rest + piece).split('\n');
    rest = lines.pop();
    if (rest.length > 4e6) return client.destroy();
    for (const line of lines) {
      if (!line) continue;
      // One after the other: two clicks at once would get in each other's way.
      turn = turn.then(async () => {
        let result;
        try {
          result = await answer(JSON.parse(line));
        } catch (err) {
          result = { content: kit.text(err.message), isError: true };
        }
        if (!client.destroyed) client.write(`${JSON.stringify(result)}\n`);
      });
    }
  });
  client.on('error', () => {});
  client.on('close', () => open.delete(client));
};

const stop = () => {
  if (!server) return;
  server.close();
  for (const client of open) client.destroy();
  server = null;
};

const start = () => {
  if (server || process.platform == 'win32') return;
  fs.rmSync(socket(), { force: true });
  server = net.createServer(connected);
  server.on('error', err => {
    console.warn('AI apps cannot connect:', err.message);
    server = null;
  });
  const mask = process.umask(0o177);
  try {
    server.listen(socket());
  } finally {
    process.umask(mask);
  }
};

app.on('will-quit', () => {
  if (server) {
    stop();
    fs.rmSync(socket(), { force: true });
  }
});

module.exports = {
  on: () => Boolean(server),
  set: on => (on ? start() : stop()),
  tabs: desk.tabs,
  program: () => (fs.existsSync(program()) ? program() : null)
};
