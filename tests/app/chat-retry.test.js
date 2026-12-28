'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./start');

test('an assistant answer can be retried', { timeout: 120000 }, async () => {
  const t = await start();
  try {
    await t.click('.chat-button');
    await t.say('Retry this answer');
    const count = t.ai.requests.length;
    t.ai.state.reply = 'Replayed answer';
    const retry = '.message.assistant .message-actions [title="Retry this answer"]';
    await t.ui.until(`document.querySelector(${JSON.stringify(retry)})`);
    await t.click(retry);
    await t.ui.until(
      `document.querySelector('.message.assistant .answer').textContent.trim() == 'Replayed answer' && !document.querySelector('.message.busy')`
    );
    assert.equal(t.ai.requests.length, count + 1);
    assert.deepEqual(t.ai.requests.at(-1).body.messages.at(-1).content, [
      { type: 'text', text: 'Retry this answer' }
    ]);
  } finally {
    await t.stop();
  }
});
