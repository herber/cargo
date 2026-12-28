'use strict';
// Provider and model selection, with the same request format as OpenAI.
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const servers = require('../servers');
const { sleep } = require('../driver');
const { start } = require('./start');
const chatPrompt = require('../../src/utils/chat-prompt');

describe('providers', { concurrency: 1, timeout: 300000 }, () => {
  test('models can change and saved identity reaches an OpenAI-compatible provider', async () => {
    const other = await servers.other();
    const t = await start();
    await t.go(`${t.site.base}/one`, 'Station one');
    const change = (selector, value) =>
      t.ui.eval(
        `(() => { const i = document.querySelector(${JSON.stringify(selector)}); i.value = ${JSON.stringify(value)}; i.dispatchEvent(new Event('change')); })()`
      );

    await t.settings('chat');
    await t.type('.settings-page [aria-label="Who you are"]', 'Prasad');
    await change('.settings-page [aria-label="Chat with"]', 'custom');
    await t.ui.until(`document.querySelector('.settings-page [aria-label="Address"]')`);
    await change('.settings-page [aria-label="Address"]', 'http://example.com/v1');
    await t.ui.until(
      `document.querySelector('.toast') && /https/.test(document.querySelector('.toast').textContent)`
    );
    await change('.settings-page [aria-label="Address"]', other.base);
    await t.ui.until(`JSON.parse(localStorage.settings).chatBase == '${other.base}'`);
    await sleep(150);
    await t.type('.settings-page [aria-label="Custom API key"]', 'other-key');
    await t.key('Enter');
    await t.ui.until(`document.querySelectorAll('.settings-page [aria-label="Model"] option').length == 4`);
    await change('.settings-page [aria-label="Model"]', 'big-1');
    await t.key('Escape');
    await t.click('.chat-button');
    await t.say('Hello');
    await t.ui.until(`document.querySelector('.answer').textContent.trim() == 'Via other ü'`);
    assert.equal(await t.ui.eval(`document.querySelector('.thinking p').textContent`), 'Hm.');

    const { body, headers } = other.requests.pop();
    assert.equal(headers.authorization, 'Bearer other-key');
    assert.equal(body.model, 'big-1');
    assert.deepEqual(body.messages[0], { role: 'system', content: chatPrompt() });
    assert.match(body.messages[1].content, /^<about_me>\nWho you are: Prasad\n<\/about_me>/);
    assert.match(body.messages[1].content, /<page[\s\S]*Hello$/);
    assert.equal(t.ai.requests.length, 0, 'nothing goes to Claude');
    const saved = fs.readFileSync(path.join(t.app.profile, 'chat-key-custom'));
    assert.equal(saved.includes('other-key'), false, 'the key is encrypted');

    await t.settings('chat');
    await t.ui.until(`document.querySelectorAll('.settings-page [aria-label="Model"] option').length == 4`);
    await change('.settings-page [aria-label="Model"]', 'small-1');
    await t.ui.until(`JSON.parse(localStorage.settings).chatModels.custom == 'small-1'`);
    await t.key('Escape');
    await t.say('Who am I?');
    assert.equal(other.requests.at(-1).body.model, 'small-1');
    assert.match(other.requests.at(-1).body.messages.at(-1).content, /Who am I\?/);

    await t.settings('chat');
    await change('.settings-page [aria-label="Chat with"]', 'claude');
    await t.key('Escape');
    await t.say('And you?');
    assert.deepEqual(t.ai.requests[0].body.messages[1].content, [{ type: 'text', text: 'Via **other** ü' }]);
    await t.stop();
    other.close();
  });
});
