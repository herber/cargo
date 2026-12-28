'use strict';
// How current the browser engine is. Old engines have publicly known holes, so
// Cargo looks once a week and tells you.
const { app, session } = require('electron');

const source = { url: 'https://registry.npmjs.org/-/package/electron/dist-tags', test: false };
const number = v => v.split('.').map(Number);
const newer = (a, b) => {
  const [x, y] = [number(a), number(b)];
  for (let i = 0; i < 3; i++) if (x[i] != y[i]) return x[i] > y[i];
  return false;
};

// Electron looks after its three newest major versions.
const judge = (mine, tags) => {
  const stable = v => typeof v == 'string' && /^\d+\.\d+\.\d+$/.test(v);
  if (!stable(tags.latest)) throw new Error('The answer could not be read.');
  const [major] = number(mine);
  const patch = stable(tags[`${major}-x-y`]) ? tags[`${major}-x-y`] : mine;
  return {
    latest: newer(tags.latest, mine) ? tags.latest : mine,
    patch: newer(patch, mine) ? patch : null,
    supported: major > number(tags.latest)[0] - 3
  };
};

const look = async check => {
  const { chrome, electron, v8 } = process.versions;
  const now = { chrome, electron, v8, packaged: app.isPackaged };
  if (!check || (process.env.CARGO_OFFLINE && !source.test)) return now;
  const answer = await session.fromPartition('cargo-stores').fetch(source.url, { credentials: 'omit' });
  if (!answer.ok) throw new Error(`The registry answered with an error (${answer.status}).`);
  return { ...now, ...judge(electron, await answer.json()) };
};

module.exports = { look, judge, source };
