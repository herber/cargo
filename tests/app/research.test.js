'use strict';
// Every answer model can receive Cargo's web research without Cargo opening a tab.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { start } = require('./start');

test('shared research and matching history reach the selected provider', { timeout: 300000 }, async () => {
  const requests = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
    });
    req.on('end', () => {
      const body = raw ? JSON.parse(raw) : {};
      requests.push({ url: req.url, body, headers: req.headers });
      if (req.url == '/v1/models')
        return res.end(JSON.stringify({ data: [{ id: 'answer-1', context_length: 16000 }] }));
      if (req.url == '/v1/responses')
        return res.end(
          JSON.stringify({
            output_text: 'The current rail briefing.',
            output: [
              {
                type: 'message',
                content: [
                  {
                    type: 'output_text',
                    text: 'The current rail briefing.',
                    annotations: [
                      { type: 'url_citation', url: 'https://example.com/rail', title: 'Rail facts' }
                    ]
                  }
                ]
              }
            ]
          })
        );
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.end(
        `data: ${JSON.stringify({ choices: [{ delta: { content: 'Research ready.' } }] })}\n\ndata: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`
      );
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}/v1`;
  const t = await start();
  const change = (label, value) =>
    t.ui.eval(
      `(() => { const field = document.querySelector(${JSON.stringify(`.settings-page [aria-label="${label}"]`)}); field.value = ${JSON.stringify(value)}; field.dispatchEvent(new Event('change')); })()`
    );
  await t.go(`${t.site.base}/rail`, 'Station rail');
  await t.settings('chat');
  await change('Chat with', 'openai');
  await t.type('.settings-page [aria-label="OpenAI API key"]', 'research-key');
  await t.ui.eval(
    `document.querySelector('.settings-page [aria-label="OpenAI API key"]').parentElement.querySelector('button').click()`
  );
  await t.ui.until(
    `document.querySelector('.settings-page [aria-label="OpenAI API key"]').placeholder == 'Saved'`
  );
  await change('Chat with', 'custom');
  await t.ui.until(`document.querySelector('.settings-page [aria-label="Address"]')`);
  await change('Address', base);
  await t.ui.until(
    `document.querySelector('.settings-page [aria-label="Custom API key"]') && [...document.querySelector('.settings-page [aria-label="Model"]').options].some(option => option.value == 'answer-1')`
  );
  await t.type('.settings-page [aria-label="Custom API key"]', 'answer-key');
  await t.ui.eval(
    `document.querySelector('.settings-page [aria-label="Custom API key"]').parentElement.querySelector('button').click()`
  );
  await change('Model', 'answer-1');
  await t.ui.until(`JSON.parse(localStorage.settings).chatModels.custom == 'answer-1'`);
  await t.ui.eval(`(() => {
    const box = document.querySelector('.settings-page [aria-label="Share matching visited pages"]');
    box.checked = true;
    box.dispatchEvent(new Event('change'));
  })()`);
  await t.ui.until(`JSON.parse(localStorage.settings).chatHistory == true`);
  await t.app.inMain(
    `process.env.CARGO_OFFLINE = ''; process.env.CARGO_RESEARCH_BASE = ${JSON.stringify(base)}; 1`
  );
  await t.key('Escape');
  await t.click('.chat-button');
  const before = t.site.hits.length;
  await t.say('Latest rail');
  await t.ui.until(`document.querySelector('.answer').textContent.trim() == 'Research ready.'`);
  const searched = requests.find(request => request.url == '/v1/responses');
  assert.equal(searched.body.model, 'gpt-6.3-astra');
  assert.equal(searched.body.tools[0].type, 'web_search');
  const answer = requests.find(request => request.url == '/v1/chat/completions');
  assert.equal(answer.body.model, 'answer-1');
  assert.match(answer.body.messages.at(-1).content, /<web_research[\s\S]*current rail briefing/i);
  assert.match(answer.body.messages.at(-1).content, /<visited_pages[\s\S]*Station rail/);
  assert.equal(t.site.hits.length, before, 'research did not navigate a Cargo page');
  await t.ui.until(`document.querySelector('.sources').textContent.includes('Rail facts')`);
  await t.stop();
  server.closeAllConnections();
  server.close();
});
