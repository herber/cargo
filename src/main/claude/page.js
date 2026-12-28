'use strict';
// Runs code in a page, and waits until it has settled.
const reader = require('../reader');

const WORLD = 7001;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/*
  Using a page
*/
const source = `(${reader})();`;
const run = async (contents, code) => {
  const result = await Promise.race([
    contents.executeJavaScriptInIsolatedWorld(WORLD, [{ code: `${source}${code}` }]),
    sleep(10000).then(() => {
      throw new Error('The page does not respond.');
    })
  ]);
  if (result && result.error) throw new Error(result.error);
  return result;
};

// Waits until the page is there and has stopped changing, and no longer.
// `patience` is how long to wait for a first change.
const settle = async (contents, patience = 40) => {
  await sleep(5);
  for (let i = 0; i < 6; i++) {
    const end = Date.now() + 15000;
    while (contents.isLoadingMainFrame() && Date.now() < end) {
      await new Promise(resolve => {
        const done = () => {
          clearTimeout(timer);
          contents.off('dom-ready', done);
          contents.off('did-stop-loading', done);
          contents.off('did-fail-load', done);
          resolve();
        };
        const timer = setTimeout(done, end - Date.now());
        contents.once('dom-ready', done);
        contents.once('did-stop-loading', done);
        contents.once('did-fail-load', done);
      });
      if (await ready(contents)) break;
    }
    let left = false;
    const leaving = new Promise(resolve => {
      const go = (ev, url, inPage, main) => {
        if ((ev.isMainFrame ?? main) && !(ev.isSameDocument ?? inPage)) {
          left = true;
          resolve();
        }
      };
      contents.on('did-start-navigation', go);
      setTimeout(() => {
        contents.off('did-start-navigation', go);
      }, 1600);
    });
    await Promise.race([
      run(contents, `cargo.calm(40, ${i ? 40 : patience}, 1200)`).catch(() => {}),
      leaving
    ]);
    if (!left) return;
  }
};
const ready = contents =>
  Promise.race([
    contents
      .executeJavaScriptInIsolatedWorld(WORLD, [
        { code: `document.readyState != 'loading' && location.href != 'about:blank'` }
      ])
      .catch(() => false),
    sleep(300)
  ]);

Object.assign(exports, { sleep, run, settle });
