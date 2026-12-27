'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { start } = require('./start');

test(
  'FreeLLMAPI supplies both a chat model and sourced local web research',
  { timeout: 300000 },
  async () => {
    const requests = [];
    const server = http.createServer((req, res) => {
      let raw = '';
      req.on('data', part => {
        raw += part;
      });
      req.on('end', () => {
        const body = raw ? JSON.parse(raw) : {};
        requests.push({ url: req.url, body, headers: req.headers });
        if (req.url == '/v1/models') return res.end(JSON.stringify({ data: [{ id: 'free-answer' }] }));
        if (req.url == '/v1/search')
          return res.end(
            JSON.stringify({
              results: [
                {
                  title: 'Rail facts',
                  url: 'https://example.com/rail',
                  content: 'The current rail briefing.'
                }
              ]
            })
          );
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.end(
          `data: ${JSON.stringify({ choices: [{ delta: { content: 'Free research ready.' } }] })}\n\ndata: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`
        );
      });
    });
    await new Promise(resolve => server.listen(3001, '127.0.0.1', resolve));
    const t = await start();
    try {
      const change = (label, value) =>
        t.ui.eval(
          `(() => { const field = document.querySelector(${JSON.stringify(`.settings-page [aria-label="${label}"]`)}); field.value = ${JSON.stringify(value)}; field.dispatchEvent(new Event('change')); })()`
        );
      await t.settings('chat');
      await change('Chat with', 'freellmapi');
      await t.ui.until(`document.querySelector('.settings-page [aria-label="FreeLLMAPI API key"]')`);
      await t.type('.settings-page [aria-label="FreeLLMAPI API key"]', 'free-key');
      await t.ui.eval(
        `document.querySelector('.settings-page [aria-label="FreeLLMAPI API key"]').parentElement.querySelector('button').click()`
      );
      await t.ui.until(
        `[...document.querySelector('.settings-page [aria-label="Model"]').options].some(option => option.value == 'free-answer')`
      );
      await change('Model', 'free-answer');
      await t.key('Escape');
      await t.click('.chat-button');
      await t.say('Latest rail');
      await t.ui.until(`document.querySelector('.answer').textContent.trim() == 'Free research ready.'`);
      const search = requests.find(request => request.url == '/v1/search');
      assert.equal(search.headers.authorization, 'Bearer free-key');
      assert.equal(search.body.query, 'Latest rail');
      const answer = requests.find(request => request.url == '/v1/chat/completions');
      assert.equal(answer.body.model, 'free-answer');
      assert.match(answer.body.messages.at(-1).content, /<web_research[\s\S]*current rail briefing/i);
      await t.ui.until(`document.querySelector('.sources').textContent.includes('Rail facts')`);
    } finally {
      await t.stop();
      server.closeAllConnections();
      server.close();
    }
  }
);
