'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { handle } = require('../src/main/github-profile');

test('GitHub personal context accepts only public profile handles', () => {
  assert.equal(handle('octocat'), 'octocat');
  assert.equal(handle('https://github.com/octocat'), 'octocat');
  assert.equal(handle('@octo-cat'), 'octo-cat');
  assert.throws(() => handle('https://github.com/octocat/repositories'), /valid public GitHub handle/);
  assert.throws(() => handle('../../private'), /valid public GitHub handle/);
});
