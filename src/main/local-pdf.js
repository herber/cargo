'use strict';
// Local PDFs get copied into Cargo's private data folder before a webview sees
// them. That lets the Chromium reader load them while websites stay unable to
// browse arbitrary files on this Mac.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { fileURLToPath, pathToFileURL } = require('url');
const { app, dialog } = require('electron');

const folder = () => path.join(app.getPath('userData'), 'pdfs');
const safeName = file =>
  path
    .basename(file)
    .replace(/[^\w. -]/g, '_')
    .slice(-100) || 'document.pdf';

const isLocalPDF = url => {
  try {
    const file = fileURLToPath(url);
    return (
      path.extname(file).toLowerCase() == '.pdf' &&
      file.startsWith(folder() + path.sep) &&
      fs.existsSync(file)
    );
  } catch (err) {
    return false;
  }
};

const copy = async file => {
  const stat = await fs.promises.stat(file);
  if (!stat.isFile() || path.extname(file).toLowerCase() != '.pdf') throw new Error('Choose a PDF file.');
  const header = Buffer.alloc(1024);
  const handle = await fs.promises.open(file, 'r');
  try {
    await handle.read(header, 0, header.length, 0);
  } finally {
    await handle.close();
  }
  if (!header.includes(Buffer.from('%PDF-'))) throw new Error('This file is not a readable PDF.');
  await fs.promises.mkdir(folder(), { recursive: true, mode: 0o700 });
  const title = safeName(file);
  const destination = path.join(folder(), `${crypto.randomUUID()}-${title}`);
  await fs.promises.copyFile(file, destination);
  await fs.promises.chmod(destination, 0o600);
  return { url: pathToFileURL(destination).href, title };
};

const choose = async win => {
  const { filePaths } = await dialog.showOpenDialog(win, {
    properties: ['openFile'],
    filters: [{ name: 'PDF documents', extensions: ['pdf'] }]
  });
  return filePaths[0] ? copy(filePaths[0]) : null;
};

module.exports = { choose, copy, isLocalPDF };
