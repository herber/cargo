'use strict';
// Every model writes differently. What you see should not.
const test = require('node:test');
const assert = require('node:assert/strict');

test('answers look the same whoever wrote them', () => {
  const { splitter, tidy } = require('../src/utils/tidy');
  const read = (text, size) => {
    let said = '';
    let thought = '';
    const split = splitter(e => {
      if (e.type == 'rethink') {
        thought += said;
        said = '';
      } else if (e.type == 'thinking') thought += e.text;
      else said += e.text;
    });
    for (let i = 0; i < text.length; i += size) split.add(text.slice(i, i + size));
    split.end();
    return [said.trim(), thought.trim()];
  };
  for (const size of [1, 3, 7, 1000]) {
    assert.deepEqual(read('<think>\nHm < 3.\n</think>\n\nYes, 1 < 2 <b>', size), [
      'Yes, 1 < 2 <b>',
      'Hm < 3.'
    ]);
    assert.deepEqual(read('Hm.\n</think>\nYes.', size), ['Yes.', 'Hm.'], 'without the first tag');
    assert.deepEqual(read('Just an answer <', size), ['Just an answer <', '']);
    assert.deepEqual(read('<thinking>never done', size), ['', 'never done']);
    assert.deepEqual(read('<table> is a tag', size), ['<table> is a tag', '']);
  }
  assert.equal(tidy('```markdown\n# Hi\n\n* [ ] One\n```'), '# Hi\n\n- [ ] One');
  assert.equal(
    tidy('1. [ ] One\n☐ Two\n• [x] Three\n- [] Four\n• Five<|im_end|>\n</s>'),
    '- [ ] One\n- [ ] Two\n- [x] Three\n- [ ] Four\n- Five'
  );
  const code = 'So:\n\n```md\n* [ ] kept </s>\n```\n\n```js\nx\n```';
  assert.equal(tidy(code), code, 'code stays as it is');
});

test('an app that uses the browser is shown by its name', () => {
  const { named } = require('../src/utils/agents');
  assert.deepEqual(
    ['claude-code', 'codex-mcp-client', 'opencode', 'dsh-mcp-client', undefined, 'My <b>app</b>', '<>'].map(
      named
    ),
    ['Claude', 'Codex', 'OpenCode', 'DeepSeek Harness', 'Claude', 'My bappb', 'An app']
  );
});
