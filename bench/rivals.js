'use strict';
// Cargo beside another Chromium browser, measured the same way:
//   node bench/rivals.js "/path/to/Browser.app/Contents/MacOS/Browser"
// Both get an empty profile and the same local pages. All ten tabs are opened
// and loaded. macOS only, because it uses `footprint` to count memory the way
// Activity Monitor does.
const http = require('http');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { launch, sleep } = require('../tests/driver');

const rival = process.argv[2];
if (!rival) {
  console.error('Which browser? Give the path of its program.');
  process.exit(1);
}
const RUNS = 9;
const median = a => [...a].sort((x, y) => x - y)[a.length >> 1];

const tree = pid => {
  const rows = execFileSync('ps', ['-axo', 'pid=,ppid=,time='])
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
  const seconds = t => t.split(':').reduce((a, b) => a * 60 + parseFloat(b), 0);
  return { ids: [...ids], cpu: rows.filter(r => ids.has(r[0])).reduce((a, r) => a + seconds(r[2]), 0) };
};
const memory = ids => {
  const sizes = [
    ...execFileSync('footprint', ids)
      .toString()
      .matchAll(/phys_footprint:\s*([\d.]+)\s*(B|KB|MB|GB)/g)
  ];
  if (sizes.length != ids.length)
    throw new Error(`Read the memory of ${sizes.length} of ${ids.length} programs`);
  return Math.round(
    sizes.reduce((a, [, size, unit]) => a + size * { B: 1 / 1048576, KB: 1 / 1024, MB: 1, GB: 1024 }[unit], 0)
  );
};

(async () => {
  const loaded = new Map();
  const server = http.createServer((q, s) => {
    if (q.url.startsWith('/ready')) loaded.set(q.url.slice(6), Date.now());
    s.setHeader('content-type', 'text/html');
    s.end(
      `<title>Page ${q.url}</title><p>${'text '.repeat(2000)}<script>onload = () => fetch('/ready' + location.pathname)</script>`
    );
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const until = async (key, ms = 20000) => {
    for (const end = Date.now() + ms; !loaded.has(key);) {
      if (Date.now() > end) throw new Error(`${key} never loaded`);
      await sleep(5);
    }
    return loaded.get(key);
  };

  const browsers = {
    cargo: {
      options: {},
      open: (app, url) =>
        app.inMain(`electron.BrowserWindow.getAllWindows()[0].webContents.send('open', { url: '${url}' }); 1`)
    },
    rival: {
      options: { binary: rival, args: ['--no-first-run', '--no-default-browser-check'] },
      open: (app, url) =>
        fetch(
          `http://127.0.0.1:${app.child.spawnargs.find(a => a.startsWith('--remote-debugging-port')).split('=')[1]}/json/new?${url}`,
          { method: 'PUT' }
        )
    }
  };
  for (const b of Object.values(browsers))
    Object.assign(b, { profile: fs.mkdtempSync(path.join(os.tmpdir(), 'cargo-rivals-')), starts: [] });

  // From starting the program until a page has loaded. They take turns, and the first run of each does not count.
  for (let i = 0; i <= RUNS; i++) {
    for (const [name, b] of Object.entries(browsers)) {
      const key = `/${name}-${i}`;
      const app = await launch({
        ...b.options,
        profile: b.profile,
        args: [...(b.options.args || []), base + key]
      });
      const at = await until(key);
      if (i) b.starts.push(at - app.started);
      await sleep(300);
      await app.quit();
    }
  }

  const results = {};
  for (const [name, b] of Object.entries(browsers)) {
    fs.rmSync(b.profile, { recursive: true, force: true });
    const app = await launch({ ...b.options, args: [...(b.options.args || []), `${base}/${name}-tab-0`] });
    await until(`/${name}-tab-0`);
    for (let i = 1; i < 10; i++) {
      await b.open(app, `${base}/${name}-tab-${i}`);
      await until(`/${name}-tab-${i}`);
    }
    await sleep(5000);
    const before = tree(app.child.pid);
    await sleep(10000);
    const after = tree(app.child.pid);
    results[name] = {
      startMs: median(b.starts),
      slowest: Math.max(...b.starts),
      fastest: Math.min(...b.starts),
      tenTabsMB: memory(after.ids),
      processes: after.ids.length,
      idleCpuPercent: +((after.cpu - before.cpu) * 10).toFixed(1)
    };
    await app.quit();
  }
  server.close();
  console.log(JSON.stringify(results, null, 2));
  process.exit();
})().catch(err => {
  console.error(err);
  process.exit(1);
});
