'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parse } = require('../src/utils/tab-plan');

test('tab plans only expose bounded, reviewable group and rename changes', () => {
  const plan = parse(
    '```cargo-tabs\n{"groups":[{"name":"Research","tabs":["tab-one","tab-two","tab-one"]}],"renames":[{"id":"tab-one","name":"Project brief"}]}\n```'
  );
  assert.deepEqual(plan, {
    groups: [{ name: 'Research', tabs: ['tab-one', 'tab-two'] }],
    renames: [{ id: 'tab-one', name: 'Project brief' }]
  });
  assert.equal(parse('```cargo-tabs\nnot json\n```'), null);
});
