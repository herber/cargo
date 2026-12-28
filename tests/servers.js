'use strict';
const http = require('http');

const listen = server =>
  new Promise(resolve =>
    server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}`))
  );

// A tiny website to browse.
const site = async () => {
  const hits = [];
  const asked = [];
  const server = http.createServer((req, res) => {
    hits.push(req.url);
    asked.push({ url: req.url, host: req.headers.host.split(':')[0], headers: req.headers });
    if (req.url.startsWith('/give')) res.setHeader('set-cookie', 'given=1; max-age=9999');
    const url = new URL(req.url, 'http://x');
    if (url.pathname == '/file') {
      res.setHeader('content-disposition', 'attachment; filename="../../cargo-test-file.txt"');
      return res.end('hello');
    }
    if (url.pathname == '/favicon.ico') {
      res.statusCode = 404;
      return res.end();
    }
    if (url.pathname == '/data.json') {
      res.setHeader('content-type', 'application/json');
      res.setHeader('content-security-policy', "default-src 'none'");
      return res.end('{"name":"<b>not bold</b>","big":12345678901234567890,"list":[1,null,{"deep":true}]}');
    }
    if (url.pathname == '/document.pdf') {
      res.setHeader('content-type', 'application/pdf');
      return res.end(
        Buffer.from(
          '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n'
        )
      );
    }
    if (url.pathname == '/download.pdf') {
      res.setHeader('content-type', 'application/pdf');
      res.setHeader('content-disposition', 'attachment; filename="ticket.pdf"');
      return res.end('%PDF-1.4\n%%EOF\n');
    }
    res.setHeader('content-type', 'text/html; charset=utf-8');
    if (url.pathname == '/form') {
      return res.end(`<!doctype html><title>Tickets</title><body><h1>Tickets</h1><p>Where to?</p>
        <form action="/sent"><label>Name <input name="who"></label><label>Secret <input type="password" name="pin" value="hunter2"></label>
        <select name="class" aria-label="Class"><option value="1">First class</option><option value="2">Second class</option></select>
        <label><input type="checkbox" name="window"> Window seat</label><button>Buy</button></form>
        <button id="more" onclick="document.querySelector('#out').textContent = 'Platform 9 ' + (event.isTrusted ? 'trusted' : 'fake')">Show platform</button><p id="out"></p>
        <div style="position:relative;width:200px;height:40px"><button id="under" style="position:absolute;inset:0">Under</button><div style="position:absolute;inset:0;background:#fff">Cookie wall</div></div>
        <p style="display:none">invisible words</p><p>${'far '.repeat(3000)}</p><a href="/end">The end</a></body>`);
    }
    if (url.pathname == '/sent')
      return res.end(
        `<!doctype html><title>Sent</title><p>Got ${[...url.searchParams]
          .map(p => p.join('='))
          .join(' ')
          .replace(/</g, '&lt;')}</p>`
      );
    const name = url.pathname.slice(1) || 'index';
    res.end(`<!doctype html><title>${name == 'evil' ? '&lt;img src=x onerror=&quot;window.pwned=1&quot;&gt;' : `Station ${name}`}</title>
        <meta name="theme-color" content="${name == 'black' ? '#000000' : name == 'dark' ? '#123456' : '#ffeedd'}">
      <body style="font:16px sans-serif;padding:40px"><h1>Station ${name}</h1><p>The train to ${name} leaves at 10:42 from platform 7.</p>
      <a id="next" href="/next">next</a> <a id="blank" target="_blank" href="/blank">blank</a> <input id="field">
      <script>window.hasNode = typeof require != 'undefined' || typeof process != 'undefined' || typeof electronAPI != 'undefined'</script></body>`);
  });
  const base = await listen(server);
  return {
    base,
    hits,
    asked,
    port: new URL(base).port,
    close: () => {
      server.closeAllConnections();
      server.close();
    }
  };
};

// Speaks just enough of the Messages API to test the chat without a real key.
const claude = async () => {
  const requests = [];
  const state = { delay: 0, fail: null, reply: null };
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', d => {
      raw += d;
    });
    req.on('end', async () => {
      const body = JSON.parse(raw || '{}');
      requests.push({ body, headers: req.headers, url: req.url });
      if (state.fail) {
        const { status, type } = state.fail;
        res.writeHead(status, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ type: 'error', error: { type, message: 'mock failure' } }));
      }
      const last = body.messages[body.messages.length - 1].content;
      const asked = Array.isArray(last) ? last[last.length - 1].text : last;
      const text = state.reply || `Answer to **${asked}**`;
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const send = (type, data) =>
        res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
      send('message_start', {
        message: {
          id: `msg_${requests.length}`,
          type: 'message',
          role: 'assistant',
          model: body.model,
          content: [],
          stop_reason: null,
          stop_sequence: null,
          usage: { input_tokens: 1, output_tokens: 1 }
        }
      });
      send('content_block_start', {
        index: 0,
        content_block: { type: 'thinking', thinking: '', signature: '' }
      });
      send('content_block_delta', {
        index: 0,
        delta: { type: 'thinking_delta', thinking: 'Checking the timetable.' }
      });
      send('content_block_delta', {
        index: 0,
        delta: { type: 'signature_delta', signature: `sig${requests.length}` }
      });
      send('content_block_stop', { index: 0 });
      send('content_block_start', { index: 1, content_block: { type: 'text', text: '' } });
      for (const piece of text.match(/[\s\S]{1,12}/g)) {
        if (res.destroyed) return;
        send('content_block_delta', { index: 1, delta: { type: 'text_delta', text: piece } });
        if (state.delay) await new Promise(r => setTimeout(r, state.delay));
      }
      send('content_block_stop', { index: 1 });
      send('message_delta', {
        delta: { stop_reason: 'end_turn', stop_sequence: null },
        usage: { output_tokens: 9 }
      });
      send('message_stop', {});
      res.end();
    });
  });
  const base = await listen(server);
  return {
    base,
    requests,
    state,
    close: () => {
      server.closeAllConnections();
      server.close();
    }
  };
};

// The chat completions format that the other providers speak.
const other = async () => {
  const requests = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', d => {
      raw += d;
    });
    req.on('end', () => {
      requests.push({ url: req.url, headers: req.headers, body: raw ? JSON.parse(raw) : null });
      if (req.headers.authorization != 'Bearer other-key') {
        res.writeHead(401);
        return res.end('{"error":{"message":"no"}}');
      }
      if (req.url == '/v1/models')
        return res.end(JSON.stringify({ data: [{ id: 'small-1' }, { id: 'big-1' }] }));
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const send = delta => `data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`;
      const all = `: hello\n\n${send({ reasoning_content: 'Hm.' })}${send({ content: 'Via **other** ü' })}data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n`;
      // Split in the middle of a letter, as networks do.
      const bytes = Buffer.from(all);
      const at = bytes.indexOf(Buffer.from('ü')) + 1;
      res.write(bytes.subarray(0, at));
      setTimeout(() => res.end(bytes.subarray(at)), 30);
    });
  });
  const base = await listen(server);
  return {
    base: `${base}/v1`,
    requests,
    close: () => {
      server.closeAllConnections();
      server.close();
    }
  };
};

// Both extension stores.
const stores = async packages => {
  const server = http.createServer((req, res) => {
    const found = packages[req.url];
    if (!found) {
      res.statusCode = 404;
      return res.end();
    }
    res.end(typeof found == 'function' ? found(base) : found);
  });
  const base = await listen(server);
  return {
    base,
    close: () => {
      server.closeAllConnections();
      server.close();
    }
  };
};

module.exports = { site, claude, other, stores };
