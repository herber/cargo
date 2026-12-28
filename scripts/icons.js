// Every icon of Cargo, made from brand/mark.svg and brand/mark-small.svg.
// Run with `npm run icons` after changing one of them. The .icns needs macOS.
const { app, BrowserWindow } = require('electron');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..');
const shape = name =>
  fs.readFileSync(path.join(root, 'brand', `${name}.svg`), 'utf8').match(/ d="([^"]+)"/)[1];
// Light falls from above, on the tile and on the mark.
const light = `<defs>
  <linearGradient id="tile" x2="0" y2="1"><stop stop-color="#e2364f"/><stop offset=".5" stop-color="#be1931"/><stop offset="1" stop-color="#8a0d20"/></linearGradient>
  <linearGradient id="mark" x2="0" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#ecd3d7"/></linearGradient>
  <linearGradient id="rim" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".55"/><stop offset=".3" stop-color="#fff" stop-opacity=".06"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient>
  <radialGradient id="glow" cx=".5" cy="0" r=".8"><stop stop-color="#fff" stop-opacity=".28"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
  <filter id="under" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dy="14" stdDeviation="14" flood-color="#4a0410" flood-opacity=".5"/></filter>
</defs>`;

// A square with corners that bend like Apple's, `side` wide in the middle of 1024.
const tile = side => {
  const points = [];
  for (let i = 0; i < 360; i++) {
    const a = (i * Math.PI) / 180,
      bend = v => (Math.sign(v) * Math.abs(v) ** (2 / 5) * side) / 2 + 512;
    points.push(`${bend(Math.cos(a)).toFixed(1)} ${bend(Math.sin(a)).toFixed(1)}`);
  }
  const d = `M${points.join('L')}Z`;
  return `${light}<path fill="url(#tile)" d="${d}"/><path fill="url(#glow)" d="${d}"/><path fill="none" stroke="url(#rim)" stroke-width="8" d="${d}" transform="translate(512 512) scale(${1 - 8 / side}) translate(-512 -512)"/>`;
};
const mark = (name, size, color) =>
  `<g${color == '#000' ? '' : ' filter="url(#under)"'}><path fill="${color}" transform="translate(${512 - size / 2} ${512 - size / 2}) scale(${size / 256})" d="${shape(name)}"/></g>`;
const svg = inner => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">${inner}</svg>`;

// macOS wants room around the tile, Windows and Linux do not.
const drawings = {
  mac: size =>
    svg(
      tile(size <= 32 ? 928 : 824) +
        mark(size <= 32 ? 'mark-small' : 'mark', size <= 32 ? 800 : 640, 'url(#mark)')
    ),
  full: size =>
    svg(tile(1008) + mark(size <= 48 ? 'mark-small' : 'mark', size <= 48 ? 880 : 780, 'url(#mark)')),
  // The menu bar colors it itself.
  menu: () => svg(mark('mark-small', 1160, '#000'))
};

const ico = images => {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let at = head.length;
  images.forEach(({ size, png }, i) => {
    const o = 6 + 16 * i;
    head[o] = head[o + 1] = size % 256;
    head.writeUInt16LE(1, o + 4);
    head.writeUInt16LE(32, o + 6);
    head.writeUInt32LE(png.length, o + 8);
    head.writeUInt32LE(at, o + 12);
    at += png.length;
  });
  return Buffer.concat([head, ...images.map(i => i.png)]);
};

app
  .whenReady()
  .then(async () => {
    const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
    await win.loadURL('about:blank');
    const png = async (kind, size) => {
      const url = `data:image/svg+xml;base64,${Buffer.from(drawings[kind](size)).toString('base64')}`;
      const data = await win.webContents.executeJavaScript(`(async () => {
      const image = new Image(${size}, ${size}); image.src = '${url}'; await image.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: ${size}, height: ${size} });
      canvas.getContext('2d').drawImage(image, 0, 0, ${size}, ${size});
      return canvas.toDataURL('image/png');
    })()`);
      return Buffer.from(data.split(',')[1], 'base64');
    };
    const write = (file, data) => {
      fs.writeFileSync(path.join(root, file), data);
      console.log(file);
    };
    const many = sizes => Promise.all(sizes.map(async size => ({ size, png: await png('full', size) })));

    write('src/static/icon.png', await png('full', 512));
    write('src/static/icon.ico', ico(await many([16, 24, 32, 48, 64, 128, 256])));
    write('docs/favicon.ico', ico(await many([16, 32, 48])));
    write('src/static/menubar.png', await png('menu', 18));
    write('src/static/menubar@2x.png', await png('menu', 36));

    if (process.platform == 'darwin') {
      const set = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cargo-')), 'icon.iconset');
      fs.mkdirSync(set);
      for (const size of [16, 32, 128, 256, 512]) {
        fs.writeFileSync(path.join(set, `icon_${size}x${size}.png`), await png('mac', size));
        fs.writeFileSync(path.join(set, `icon_${size}x${size}@2x.png`), await png('mac', size * 2));
      }
      execFileSync('iconutil', ['-c', 'icns', set, '-o', path.join(root, 'src/static/icon.icns')]);
      fs.rmSync(path.dirname(set), { recursive: true });
      console.log('src/static/icon.icns');
    }
    app.quit();
  })
  .catch(err => {
    console.error(err);
    app.exit(1);
  });
