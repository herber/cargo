'use strict';
// Chat, its threads, and other providers.
const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./start');
const chatPrompt = require('../../src/utils/chat-prompt');

describe('chat', { concurrency: 1, timeout: 300000 }, () => {
  describe('chat', { concurrency: 1 }, () => {
    let t;
    before(async () => {
      t = await start();
      await t.go(`${t.site.base}/lisbon`, 'Station lisbon');
    });
    after(() => t.stop());
    const reply = n =>
      t.ui.eval(
        `document.querySelectorAll('.message')[${n}].querySelector('.message-actions button').click()`
      );
    const sent = () => t.ai.requests[t.ai.requests.length - 1].body;
    const asked = () =>
      sent()
        .messages.filter(m => m.role == 'user')
        .map(m => m.content[m.content.length - 1].text);

    test('asks about the current page', async () => {
      await t.click('.chat-button');
      await t.say('When?');
      const { body, headers } = t.ai.requests[0];
      assert.ok(headers['x-api-key'] == 'test-key' || headers.authorization == 'Bearer test-key');
      assert.equal(body.model, 'claude-opus-5-6');
      assert.equal(body.system, chatPrompt({ search: true }));
      assert.match(body.messages[0].content[0].text, /leaves at 10:42 from platform 7/);
      assert.equal(await t.ui.eval(`document.querySelector('.answer strong').textContent`), 'When?');
      assert.equal(
        await t.ui.eval(`document.querySelector('.thinking p').textContent`),
        'Checking the timetable.'
      );
    });

    test('the buttons of a message do not cover its text', async () => {
      const over = await t.ui.eval(
        `[...document.querySelectorAll('.message')].filter(m => m.querySelector('.message-actions').getBoundingClientRect().top < m.querySelector('.body').getBoundingClientRect().bottom).length`
      );
      assert.equal(over, 0);
    });

    test('replies become threads with their own context, drawn below their message', async () => {
      await reply(1);
      await t.say('Side');
      await t.say('Side again');
      assert.deepEqual(asked(), ['When?', 'Side', 'Side again']);
      // Answers go back exactly as they came, thinking included.
      assert.deepEqual(
        sent().messages[1].content.map(b => b.type),
        ['thinking', 'text']
      );
      assert.equal(sent().messages[1].content[0].signature, 'sig1');
      await t.ui.eval(`document.querySelector('.thread .message.assistant .message-actions button').click()`);
      await t.say('Deeper');
      assert.deepEqual(asked(), ['When?', 'Side', 'Deeper']);
      assert.equal(await t.ui.eval(`document.querySelectorAll('.thread .thread').length`), 1);
      await t.click('.where button');
      await t.say('Main');
      assert.deepEqual(asked(), ['When?', 'Main']);
      const x = await t.ui.eval(
        `['.messages > .node > .message', '.thread .message', '.thread .thread .message'].map(s => document.querySelector(s).getBoundingClientRect().left)`
      );
      assert.ok(x[0] < x[1] && x[1] < x[2], 'threads are indented');
      assert.notEqual(
        await t.ui.eval(
          `getComputedStyle(document.querySelector('.thread'), '::before').borderBottomLeftRadius`
        ),
        '0px'
      );
    });

    test('threads fold', async () => {
      await t.click('.thread .fold');
      await t.ui.until(
        `document.querySelector('.thread.collapsed') && !document.querySelector('.thread .message')`
      );
      assert.match(await t.ui.eval(`document.querySelector('.fold').textContent`), /6/);
      await t.click('.thread .fold');
    });

    test('a page is only attached once per branch', () =>
      assert.equal(
        sent()
          .messages.flatMap(m => m.content)
          .filter(b => /^<page/.test(b.text)).length,
        1
      ));

    test('answers cannot inject HTML or unsafe links', async () => {
      t.ai.state.reply =
        '<img src=x onerror="window.pwned=1"> [x](javascript:alert(1)) `<b>`\n\n| a | b |\n|---|---|\n| 1 | 2 |';
      await t.say('html');
      t.ai.state.reply = null;
      assert.equal(
        await t.ui.eval(
          `window.pwned || document.querySelectorAll('.answer img, .answer a[href^=javascript]').length`
        ),
        0
      );
      assert.equal(await t.ui.eval(`document.querySelectorAll('.answer td').length`), 2);
    });

    test('messages sent while Claude is writing wait their turn, and answers can be stopped', async () => {
      Object.assign(t.ai.state, { delay: 60, reply: 'slow '.repeat(200) });
      const count = t.ai.requests.length;
      const size = () =>
        t.ui.eval(
          `(({ width, height, top }) => [width, height, top].join())(document.querySelector('.send').getBoundingClientRect())`
        );
      const still = await size();
      await t.type('.composer textarea', 'first');
      await t.key('Enter');
      await t.ui.until(
        `/slow/.test(document.querySelector('.message.busy .answer') && document.querySelector('.message.busy .answer').textContent)`
      );
      assert.equal(await size(), still, 'the button stays in place while an answer is written');
      await t.type('.composer textarea', 'second');
      await t.key('Enter');
      await t.ui.until(`/Waiting/.test(document.querySelector('.messages').textContent)`);
      assert.equal(t.ai.requests.length, count + 1);
      Object.assign(t.ai.state, { delay: 0, reply: null });
      await t.click('.send.stop');
      await t.ui.until(`!document.querySelector('.message.busy')`);
      assert.equal(t.ai.requests.length, count + 2);
      assert.deepEqual(asked().slice(-2), ['first', 'second']);
    });

    test('skills and mentions', async () => {
      await t.type('.composer textarea', '/summarize for a child');
      await t.key('Enter');
      await t.ui.until(
        `document.querySelector('.composer textarea').value == '' && !document.querySelector('.message.busy')`
      );
      assert.match(asked().pop(), /^Summarize the attached[\s\S]*for a child$/);
      await t.type('.composer textarea', 'see @lis');
      await t.ui.until(`!document.querySelector('.picker').hidden`);
      await t.key('Enter');
      await t.ui.until(`document.querySelector('.composer .chip')`);
      await t.say('this');
      assert.match(sent().messages.pop().content[0].text, /^<page title="Station lisbon"/);
    });

    test('chats are saved, listed, found and reopened', async () => {
      await t.click('#chat [title="New chat"]');
      await t.say('Another');
      await t.click('.chat-title');
      await t.ui.until(`document.querySelectorAll('.chat-list .row').length == 2`);
      await t.type('.messages .field', 'deeper');
      await t.ui.until(`document.querySelectorAll('.chat-list .row').length == 1`);
      await t.click('.chat-list .main');
      await t.ui.until(`document.querySelectorAll('.thread .thread').length == 1`);
    });

    test('chat moves into a tab of its own and back', async () => {
      const messages = () => t.ui.eval(`document.querySelectorAll('.message').length`);
      const before = await messages();
      await t.click('#chat [title="Chat in a full tab"]');
      await t.ui.until(`document.querySelector('.pane.shown .chat-page #chat .composer')`);
      const tabs = titles =>
        t.ui.until(
          `[...document.querySelectorAll('.tab .title')].map(n => n.textContent).join() == '${titles}'`
        );
      await tabs('Station lisbon,Chat');
      assert.equal(await messages(), before);
      assert.ok(
        await t.ui.eval(
          `document.querySelector('#chat').offsetWidth == document.querySelector('#stage').offsetWidth`
        )
      );
      // It is still about the page you came from.
      await t.click('#chat [title="New chat"]');
      await t.say('From the tab');
      assert.match(sent().messages[0].content[0].text, /^<page title="Station lisbon"/);
      await t.click('#chat [title="Chat beside the page"]');
      await t.ui.until(`document.querySelector('#frame.chatting > #chat')`);
      await tabs('Station lisbon');
      assert.equal(await messages(), 2);
    });

    test('errors explain themselves and can be retried', async () => {
      t.ai.state.fail = { status: 400, type: 'invalid_request_error' };
      await t.say('fails');
      assert.match(await t.ui.eval(`document.querySelector('.problem').textContent`), /mock failure/);
      t.ai.state.fail = null;
      await t.ui.eval(`[...document.querySelectorAll('.problem .btn')].pop().click()`);
      await t.ui.until(`!document.querySelector('.problem') && !document.querySelector('.message.busy')`);
    });
  });

  test('chat knows who you are and what you have to do, until you say otherwise', async () => {
    const t = await start();
    const blocks = () =>
      t.ai.requests
        .at(-1)
        .body.messages.at(-1)
        .content.map(b => b.text);
    await t.settings('chat');
    await t.type('.settings-page [aria-label="What you do"]', 'I drive <night> trains');
    await t.key('Escape');
    await t.click('.chat-button');

    // The list
    await t.click('#chat [title="To-dos"]');
    for (const text of ['Buy a ticket', 'Pack']) {
      await t.type('#chat [aria-label="Add a to-do"]', text);
      await t.key('Enter');
    }
    await t.ui.until(`document.querySelectorAll('.todo').length == 2`);
    await t.ui.eval(`document.querySelectorAll('.todo .check')[1].click()`);
    await t.ui.until(`document.querySelector('.todo.done .todo-text').value == 'Pack'`);
    await t.click('.chat-title');

    // Both go along once, and again after a change.
    await t.ui.until(`document.querySelectorAll('.composer .chip').length == 2`);
    t.ai.state.reply = 'Two things:\n\n- [ ] Buy a ticket\n- [ ] Charge the phone';
    await t.say('Plan my trip');
    assert.deepEqual(blocks(), [
      '<about_me>\nWhat you do: I drive &lt;night&gt; trains\n</about_me>',
      '<todos>\n- [ ] Buy a ticket\n- [x] Pack\n</todos>',
      'Plan my trip'
    ]);
    t.ai.state.reply = null;
    await t.say('Again');
    assert.deepEqual(blocks(), ['Again']);

    // Only what is not on the list yet is offered.
    assert.equal(
      await t.ui.eval(`document.querySelectorAll('.answer').length`),
      2,
      'no answer is lost, however quick it is'
    );
    const offered = await t.ui.eval(
      `(document.querySelector(".add-todos") || document.querySelector(".messages")).outerHTML`
    );
    assert.match(offered, /Add to to-dos/);
    await t.click('.add-todos');
    await t.say('Now');
    assert.deepEqual(blocks(), [
      '<todos>\n- [ ] Buy a ticket\n- [x] Pack\n- [ ] Charge the phone\n</todos>',
      'Now'
    ]);

    // A to-do leads back to its chat.
    await t.click('#chat [title="New chat"]');
    await t.click('#chat [title="To-dos"]');
    await t.click('.todo-chat');
    await t.ui.until(`document.querySelectorAll('.message').length == 6`);

    // Removed from a chat, it stays out of it.
    await t.click('#chat [title="New chat"]');
    await t.ui.until(`document.querySelectorAll('.composer .chip').length == 2`);
    await t.click('.composer .chip button');
    await t.say('Hi');
    assert.equal(blocks().length, 2);
    assert.match(blocks()[0], /^<todos>/);
    await t.stop();
  });

  test('without a key, chat asks for one', async () => {
    const t = await start({ noKey: true });
    await t.click('.chat-button');
    await t.say('hello');
    await t.ui.until(`document.querySelector('.problem input[type=password]')`);
    assert.equal(t.ai.requests.length, 0);
    await t.stop();
  });
});
