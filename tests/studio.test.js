'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const studio = require('../src/utils/studio');
const exporter = require('../src/main/studio');

const answer = `Here is the deck.

\`\`\`cargo-slides
{"title":"Cargo launch","subtitle":"A focused browser","theme":{"background":"0F172A","foreground":"F8FAFC","accent":"38BDF8"},"slides":[{"title":"Cargo launch","body":["A focused browser"]},{"title":"Why now","body":["People need less browser chrome","A faster way to research"]}]}
\`\`\``;

test('Studio identifies requested artifact types and only accepts structured decks', () => {
  assert.equal(studio.intent('Create a landing page for Cargo'), 'landing');
  assert.equal(studio.intent('Make a PPT pitch deck'), 'deck');
  assert.equal(studio.intent('Design an image of a train'), 'image');
  assert.equal(studio.intent('Explain this website'), null);
  assert.equal(studio.deck('```cargo-slides\nnot json\n```'), null);
  assert.deepEqual(studio.deck(answer).slides[1].body, [
    'People need less browser chrome',
    'A faster way to research'
  ]);
  assert.match(studio.landing('```html\n<h1>Hello</h1>\n```'), /Hello/);
});

test('Studio exports a valid editable PowerPoint package', async () => {
  const output = await exporter.presentation(studio.deck(answer));
  assert.equal(output.name, 'Cargo launch.pptx');
  assert.ok(Buffer.isBuffer(output.data));
  assert.equal(output.data.subarray(0, 2).toString(), 'PK');
  assert.ok(output.data.length > 10000);
});
