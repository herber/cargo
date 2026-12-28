'use strict';
// The work done on every key press and every message, with a year of history.
// Profile it with: npx fast-anything scan --script bench
const { resolve } = require('../src/utils/address');
const { search } = require('../src/utils/rank');
const tree = require('../src/view/chat/tree');

const time = (name, runs, f) => {
  for (let i = 0; i < runs / 5; i++) f(i);
  const start = process.hrtime.bigint();
  for (let i = 0; i < runs; i++) f(i);
  console.log(`${name.padEnd(34)} ${(Number(process.hrtime.bigint() - start) / 1e6 / runs).toFixed(4)} ms`);
};

const words =
  'train station news weather music video paper recipe travel map code review garden history science'.split(
    ' '
  );
const history = [...Array(10000)].map((_, i) => ({
  title: `${words[i % 15]} ${words[(i * 7) % 15]} ${i}`,
  url: `https://www.${words[(i * 3) % 15]}${i % 400}.com/${words[(i * 11) % 15]}/${i}`
}));

const chat = tree.create('bench');
let parent = null;
for (let i = 0; i < 2000; i++) {
  const thread = i % 40 == 39 ? tree.branch(chat, `t${i}`, parent).id : null;
  const from = thread ? parent : (tree.last(chat, null) || {}).id || null;
  tree.add(chat, {
    id: `m${i}`,
    parent: from,
    thread,
    role: i % 2 ? 'assistant' : 'user',
    text: 'x',
    content: [{ type: 'text', text: 'x' }]
  });
  if (!thread) parent = `m${i}`;
}

const typed = ['t', 'tr', 'tra', 'train', 'train st', 'weather 12', 'nothing at all'];
time('search 10,000 visits', 300, i => search(typed[i % typed.length], history));
time('understand an address', 50000, i =>
  resolve(['example.com', 'what is a train', 'localhost:3000', 'a.b.co.uk/x?y'][i % 4])
);
time('collect a 2,000 message branch', 1000, () => tree.messages(chat, parent));
time('lay out 2,000 messages', 20, () => {
  for (const id of tree.inThread(chat, null))
    for (const t of tree.threadsAt(chat, id)) tree.count(chat, t.id);
});
