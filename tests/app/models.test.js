'use strict';
// Whoever answers in the chat, you get the same kind of answer, and a clear word
// when a model cannot do something.
const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { start } = require('./start');

describe('models', { concurrency: 1, timeout: 300000 }, () => {
  let t, server, reply;
  const asked = [];
  before(async () => {
    server = http.createServer((req, res) => {
      let raw = '';
      req.on('data', d => {
        raw += d;
      });
      req.on('end', () => {
        if (req.url == '/v1/models')
          return res.end(
            JSON.stringify({
              data: [
                { id: 'plain-1', context_length: 1000, architecture: { input_modalities: ['text'] } },
                { id: 'plain-2', context_length: 9000, architecture: { input_modalities: ['text'] } },
                { id: 'eyes-1', context_length: 1000, architecture: { input_modalities: ['text', 'image'] } },
                { id: 'text-embed', architecture: { input_modalities: ['text', 'image'] } }
              ]
            })
          );
        const body = JSON.parse(raw);
        asked.push(body);
        reply(res, body);
      });
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t = await start();
    const change = async (label, value) => {
      const field = `document.querySelector('.settings-page [aria-label="${label}"]')`;
      await t.ui.until(field);
      await t.ui.eval(
        `(() => { const i = ${field}; i.value = ${JSON.stringify(value)}; i.dispatchEvent(new Event('change')); })()`
      );
    };
    await t.settings('chat');
    await change('Chat with', 'custom');
    await change('Address', `http://127.0.0.1:${server.address().port}/v1`);
    await t.ui.until(`document.querySelectorAll('.settings-page [aria-label="Model"] option').length == 5`);
    await change('Model', 'plain-1');
    await t.click('.chat-button');
  });
  after(async () => {
    await t.stop();
    server.closeAllConnections();
    server.close();
  });

  const stream =
    (...deltas) =>
    res => {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      for (const delta of deltas) res.write(`data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`);
      res.end(`data: {broken\n\ndata: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n`);
    };
  const fail = (status, message) => res => {
    res.writeHead(status, { 'content-type': 'application/json', 'retry-after': '7' });
    res.end(JSON.stringify({ error: { message } }));
  };
  const last = `[...document.querySelectorAll('.message.assistant')].at(-1)`;
  const ask = async how => {
    reply = how;
    await t.say('Hello');
  };
  const problem = () => t.ui.eval(`${last}.querySelector('.problem').innerText`);

  test('thoughts, parts, whole answers and other kinds of lists read the same', async () => {
    const same = async how => {
      await ask(how);
      assert.equal(await t.ui.eval(`${last}.querySelector('.thinking p').textContent.trim()`), 'Hm.');
      const check = await t.ui.eval(`${last}.querySelector('.compatibility').textContent`);
      assert.match(check, /Prompt support: (Supported|Limited)/);
      if (/Web search is unavailable/.test(check)) assert.match(check, /Warning[\s\S]*Suggestion/);
      assert.equal(await t.ui.eval(`${last}.querySelectorAll('.answer .task').length`), 2);
      assert.match(await t.ui.eval(`${last}.querySelector('.answer').textContent`), /^\s*Go\s*One\s*Two\s*$/);
    };
    await same(
      stream(
        { content: '<thi' },
        { content: 'nk>Hm.</thi' },
        { content: 'nk>Go\n\n* [ ] One\n☐ Two<|im_end|>' }
      )
    );
    await same(
      stream(
        { content: [{ type: 'thinking', thinking: [{ type: 'text', text: 'Hm.' }] }] },
        { content: [{ type: 'text', text: '```markdown\nGo\n\n1. [ ] One\n2. [ ] Two\n```' }] }
      )
    );
    await same(res => {
      res.writeHead(200, { 'content-type': 'application/json' });
      const message = { reasoning: 'Hm.', content: 'Go\n\n- [ ] One\n- [ ] Two' };
      res.end(JSON.stringify({ choices: [{ message, finish_reason: 'stop' }] }));
    });
    // Someone who takes no instructions gets them with the question.
    await same((res, body) =>
      body.messages[0].role == 'system'
        ? fail(400, 'System role not supported')(res)
        : stream({ reasoning: 'Hm.' }, { content: 'Go\n\n- [ ] One\n- [ ] Two' })(res)
    );
    assert.match(asked.at(-1).messages[0].content, /^You are the assistant inside Cargo/);
  });

  test('what goes wrong is said plainly, with what to do', async () => {
    await ask(fail(402, 'Insufficient credits'));
    assert.match(await problem(), /^Error/);
    assert.match(await problem(), /Suggestion/);
    assert.match(await problem(), /no credit left[\s\S]*Add some/);
    await ask(fail(429, ''));
    assert.match(await problem(), /too many requests[\s\S]*in 7 seconds/);
    await ask(fail(503, 'overloaded'));
    assert.match(await problem(), /has trouble right now \(503\)[\s\S]*It said: overloaded/);
    await ask(fail(400, 'This model has a maximum context length of 1000 tokens'));
    assert.match(await problem(), /more than plain-1 can read at once[\s\S]*plain-2/);
    await ask(stream({ tool_calls: [{ index: 0 }] }));
    assert.match(await problem(), /tried to use a tool/);
    await ask(stream({ content: '<think>Hm.</think>' }));
    assert.match(await problem(), /wrote no answer/);
  });

  test('a model that cannot see is not asked to, and one that can is a click away', async () => {
    await t.click('#chat [title="New chat"]');
    await t.app.inMain(
      `electron.dialog.showOpenDialog = async () => { const f = process.getBuiltinModule('path').join(electron.app.getPath('userData'), 'a.png'); process.getBuiltinModule('fs').writeFileSync(f, Buffer.from('iVBORw0KGgo=', 'base64')); return { filePaths: [f] }; }; 1`
    );
    await t.click('#chat [title="Attach files"]');
    await t.ui.until(`document.querySelector('.composer .chip')`);
    const before = asked.length;
    await ask(stream({ content: 'A train.' }));
    assert.match(await problem(), /plain-1 cannot look at images/);
    assert.match(await problem(), /^Error[\s\S]*Suggestion/);
    assert.match(
      await t.ui.eval(`${last}.querySelector('.compatibility').textContent`),
      /Prompt support: Unsupported/
    );
    assert.equal(asked.length, before, 'the image stays here');
    assert.deepEqual(
      await t.ui.eval(`[...document.querySelectorAll('.others button')].map(b => b.textContent)`),
      ['eyes-1']
    );
    if (process.env.CARGO_SHOT) await t.ui.shot(process.env.CARGO_SHOT);
    await t.click('.others button');
    await t.ui.until(`(${last}.querySelector('.answer') || {}).textContent == 'A train.'`);
    assert.equal(asked.at(-1).model, 'eyes-1');
    await t.ui.until(`JSON.parse(localStorage.settings).chatModels.custom == 'eyes-1'`);
  });
});
