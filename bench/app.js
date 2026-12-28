'use strict';
// Compares the running app: `node bench/app.js [app directory]`
const http = require('http');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { launch, sleep } = require('../tests/driver');

const dir = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const median = a => [...a].sort((x, y) => x - y)[a.length >> 1];
// Our process tree only: main process plus its helpers.
const tree = pid => {
  const rows = execFileSync('ps', ['-axo', 'pid=,ppid=,rss=,time='])
    .toString()
    .trim()
    .split('\n')
    .map(l => l.trim().split(/\s+/));
  const ids = new Set([String(pid)]);
  for (let grew = true; grew;) {
    grew = false;
    for (const r of rows)
      if (ids.has(r[1]) && !ids.has(r[0])) {
        ids.add(r[0]);
        grew = true;
      }
  }
  const mine = rows.filter(r => ids.has(r[0]));
  const secs = t => t.split(':').reduce((a, b) => a * 60 + parseFloat(b), 0);
  return {
    count: mine.length,
    mb: mine.reduce((a, r) => a + r[2] / 1024, 0),
    cpu: mine.reduce((a, r) => a + secs(r[3]), 0)
  };
};

(async () => {
  const server = http.createServer((q, s) => {
    s.setHeader('content-type', 'text/html');
    s.end(`<title>Page ${q.url}</title><p>${'text '.repeat(2000)}`);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cargo-bench-'));
  const starts = [];
  for (let i = 0; i < 7; i++) {
    const app = await launch({ dir, profile });
    const ui = await app.ui();
    await ui.until(
      `!!(document.querySelector('.urlbar') && (document.querySelector('.home-page') || [...document.querySelectorAll('webview')].some(w => { try { return !w.isLoading() && w.getURL() } catch (e) { return false } })))`
    );
    if (i) starts.push(Date.now() - app.started); // the first run warms caches
    if (i == 6)
      await ui.eval(
        `(() => { const tabs = [...Array(10)].map((_, i) => '${base}/' + i); addEventListener('beforeunload', () => {}); window.__seed = tabs; Storage.prototype.setItem.call(localStorage, 'tabs', JSON.stringify(tabs)); Storage.prototype.setItem = () => {}; })()`
      );
    ui.close();
    await app.quit();
  }
  const app = await launch({ dir, profile });
  const ui = await app.ui();
  await sleep(6000);
  const a = tree(app.child.pid);
  await sleep(15000);
  const b = tree(app.child.pid);
  ui.close();
  await app.quit();
  server.close();
  fs.rmSync(profile, { recursive: true, force: true });
  console.log(
    JSON.stringify({
      startMs: median(starts),
      starts,
      tenTabsMB: Math.round(b.mb),
      processes: b.count,
      idleCpuPercent: +(((b.cpu - a.cpu) / 15) * 100).toFixed(2)
    })
  );
})().catch(e => {
  console.error(e);
  process.exit(1);
});
