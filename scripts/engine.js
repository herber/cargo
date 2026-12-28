'use strict';
// Moves Cargo to the newest browser engine, and back again if the tests fail.
//   npm run engine          newest Electron
//   npm run engine -- 45    newest Electron 45
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const files = ['package.json', 'package-lock.json'].map(f => path.join(root, f));
const npm = process.platform == 'win32' ? 'npm.cmd' : 'npm';
const run = (cmd, args, options = {}) =>
  execFileSync(cmd, args, { cwd: root, stdio: 'inherit', shell: process.platform == 'win32', ...options });
const ask = (cmd, args, env) =>
  String(run(cmd, args, { stdio: 'pipe', env: { ...process.env, ...env } })).trim();
const installed = () =>
  JSON.parse(fs.readFileSync(path.join(root, 'node_modules/electron/package.json'), 'utf8')).version;

const wanted = process.argv[2] || 'latest';
if (!/^(latest|\d+(\.\d+){0,2})$/.test(wanted))
  throw new Error('Give a version number, or nothing for the newest.');

const before = files.map(f => fs.readFileSync(f));
const old = installed();
try {
  run(npm, ['install', '--save-dev', `electron@${wanted}`]);
  const now = installed();
  if (now == old && wanted == 'latest') console.log(`Electron ${now} is the newest.`);
  // The bundler has to know which Chromium and Node.js it writes for.
  const versions = JSON.parse(
    ask(require(path.join(root, 'node_modules/electron')), ['-p', 'JSON.stringify(process.versions)'], {
      ELECTRON_RUN_AS_NODE: '1'
    })
      .split('\n')
      .pop()
  );
  const text = fs.readFileSync(files[0], 'utf8');
  fs.writeFileSync(
    files[0],
    text
      .replace(/--target=chrome\d+/g, `--target=chrome${versions.chrome.split('.')[0]}`)
      .replace(/--target=node\d+/g, `--target=node${versions.node.split('.')[0]}`)
  );
  run(npm, ['test']);
  console.log(`Electron ${old} is now ${now}, with Chromium ${versions.chrome}.`);
} catch (err) {
  files.forEach((f, i) => fs.writeFileSync(f, before[i]));
  run(npm, ['install']);
  console.error(`The tests failed, so Cargo stays on Electron ${old}.`);
  process.exit(1);
}
