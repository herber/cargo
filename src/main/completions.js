'use strict';
// The chat for every provider except Claude. Same promise as ai.js: takes the
// conversation, emits pieces, returns what was said.
const { providers, address } = require('../utils/providers');
const { splitter, tidy } = require('../utils/tidy');
const chatPrompt = require('../utils/chat-prompt');
const { request, headers, list } = require('./models');
const { explain, refused, blind } = require('./trouble');

const convert = (messages, { pdf, name }) =>
  messages
    .map(({ role, content }) => {
      if (typeof content == 'string') return { role, content };
      if (role == 'assistant')
        return {
          role,
          content: content
            .filter(b => b.type == 'text')
            .map(b => b.text)
            .join('')
        };
      const parts = content.map(b => {
        if (b.type == 'text') return { type: 'text', text: b.text };
        if (b.type == 'image')
          return {
            type: 'image_url',
            image_url: { url: `data:${b.source.media_type};base64,${b.source.data}` }
          };
        if (b.source.type == 'text')
          return { type: 'text', text: `<file name="${b.title}">\n${b.source.data}\n</file>` };
        if (!pdf) throw new Error(`${name} cannot read PDF files here. Remove it, or ask Claude.`);
        return {
          type: 'file',
          file: { filename: b.title, file_data: `data:application/pdf;base64,${b.source.data}` }
        };
      });
      // Plain text is understood everywhere, lists of parts are not.
      return {
        role,
        content: parts.every(p => p.type == 'text') ? parts.map(p => p.text).join('\n\n') : parts
      };
    })
    .filter(m => m.content.length);

// Some send text, some a list of parts, with their thoughts among them.
const pieces = content => {
  if (typeof content == 'string') return [{ type: 'text', text: content }];
  if (!Array.isArray(content)) return [];
  return content.flatMap(p =>
    p.type == 'thinking'
      ? [
          {
            type: 'thinking',
            text: []
              .concat(p.thinking)
              .map(t => (typeof t == 'string' ? t : t.text || ''))
              .join('')
          }
        ]
      : typeof p.text == 'string'
        ? [{ type: 'text', text: p.text }]
        : []
  );
};

// Ollama drops the start of what does not fit, and does not say so.
const squeezed = async (base, model, messages) => {
  const size = messages.reduce((n, m) => n + (typeof m.content == 'string' ? m.content.length : 0), 0) / 4;
  try {
    const answer = await request(base.replace(/\/v1$/, '/api/ps'), { signal: AbortSignal.timeout(2000) });
    const { models } = await answer.json();
    const { context_length: room } = models.find(m => m.name == model || m.name == `${model}:latest`);
    if (size > room)
      return `This chat holds more than ${model} could read (about ${Math.round(size)} of ${room} tokens), so it missed the beginning. Raise the context length in Ollama’s settings, or remove a page.`;
  } catch (err) {
    /* it does not say */
  }
  return null;
};

module.exports = async ({ provider, base: custom, model, key, messages, research, studio, signal, emit }) => {
  const about = providers[provider];
  const base = address(provider, custom);
  if (!base)
    return {
      error: {
        code: 'setup',
        message:
          'Set the address of your provider in Settings. It has to start with https, unless it runs on this computer.'
      }
    };
  if (!key && !about.local)
    return { error: { code: 'auth', message: `Chat needs a ${about.name} API key.` } };
  if (!model) return { error: { code: 'setup', message: `Choose a ${about.name} model in Settings.` } };

  const where = { provider, base: custom, key };
  let text = '';
  let thought = '';
  let reason = null;
  let tools = false;
  const say = event => {
    if (event.type == 'rethink') {
      thought += text;
      text = '';
    } else if (event.type == 'thinking') thought += event.text;
    else text += event.text;
    emit(event);
  };
  const split = splitter(say);
  // One piece of a stream, or a whole answer from those who do not stream.
  const take = choice => {
    const part = choice.delta || choice.message || {};
    const mind = part.reasoning || part.reasoning_content || part.thinking;
    if (typeof mind == 'string' && mind) say({ type: 'thinking', text: mind });
    for (const p of pieces(part.content)) p.type == 'text' ? split.add(p.text) : say(p);
    if (part.tool_calls && part.tool_calls.length) tools = true;
    if (choice.finish_reason) reason = choice.finish_reason;
  };

  let images;
  let sent;
  try {
    sent = [{ role: 'system', content: chatPrompt({ research, studio }) }, ...convert(messages, about)];
    images = sent.some(m => Array.isArray(m.content) && m.content.some(p => p.type == 'image_url'));
    if (images) {
      const it = (await list(where).catch(() => [])).find(m => m.id == model);
      if (it && it.sees === false) return { error: await blind(where, model) };
    }
    const post = () =>
      request(`${base}/chat/completions`, {
        method: 'POST',
        headers: headers(key),
        signal,
        body: JSON.stringify({ model, stream: true, messages: sent })
      });
    const more = { where, model, images };
    let answer = await post();
    if (answer.status == 400) {
      const words = await answer.clone().text();
      // Some know no instructions besides the question.
      if (/(system|developer).{0,30}(role|instruction|message|not)/i.test(words)) {
        const [, first, ...rest] = sent;
        const parts =
          typeof first.content == 'string' ? [{ type: 'text', text: first.content }] : first.content;
        const all = [{ type: 'text', text: chatPrompt({ research, studio }) }, ...parts];
        sent = [
          {
            role: 'user',
            content: all.every(p => p.type == 'text') ? all.map(p => p.text).join('\n\n') : all
          },
          ...rest
        ];
        answer = await post();
      }
    }
    if (!answer.ok) return { error: await refused(answer, more) };

    if (/^application\/json/.test(answer.headers.get('content-type') || '')) {
      const body = await answer.json();
      if (body.error)
        return { error: await explain({ status: 0, words: String(body.error.message || ''), ...more }) };
      if ((body.choices || [])[0]) take(body.choices[0]);
    } else {
      const reader = answer.body.getReader();
      const decoder = new TextDecoder();
      let rest = '';
      for (;;) {
        const { done, value } = await reader.read();
        rest += done ? '\n' : decoder.decode(value, { stream: true });
        const lines = rest.split('\n');
        rest = lines.pop();
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (!data || data == '[DONE]') continue;
          let event;
          try {
            event = JSON.parse(data);
          } catch (err) {
            continue; // one broken piece does not spoil the rest
          }
          if (event.error) {
            const words = String(event.error.message || event.error);
            return { error: await explain({ status: Number(event.error.code) || 0, words, ...more }) };
          }
          const choice = (event.choices || [])[0];
          if (choice) take(choice);
        }
        if (done) break;
      }
    }
    split.end();
  } catch (err) {
    if (signal.aborted) return { stopped: true };
    if (/^net::|fetch failed/.test(err.message))
      return {
        error: {
          code: 'offline',
          message: `Could not reach ${about.name}.`,
          help: about.local
            ? 'Is it running? Open it, then try again.'
            : 'Check your connection, then try again.'
        }
      };
    return { error: { code: 'api', message: err.message } };
  }

  text = tidy(text);
  if (!text && reason != 'content_filter')
    return {
      error: tools
        ? {
            code: 'api',
            message: `${model} tried to use a tool instead of answering.`,
            help: 'Cargo gives this model no direct tools. Turn on shared research in Chat settings, or add the page it needs with @.'
          }
        : reason == 'length'
          ? {
              code: 'room',
              message: `${model} ran out of room before it wrote an answer.`,
              help: 'Ask something smaller, remove a page, or use another model.'
            }
          : {
              code: 'api',
              message: thought
                ? `${model} thought about it, but wrote no answer.`
                : `${about.name} sent no answer.`,
              help: 'Try again, or choose another model in Settings.'
            }
    };
  return {
    content: [{ type: 'text', text }],
    text,
    // A connection that ends early is not a whole answer.
    warning: reason
      ? provider == 'ollama'
        ? await squeezed(base, model, sent)
        : null
      : 'The connection ended early, so the end may be missing.',
    stop: { length: 'max_tokens', content_filter: 'refusal' }[reason] || 'end_turn'
  };
};

module.exports.models = async where => {
  try {
    return (await list({ ...where, fresh: true }))
      .map(({ id, sees }) => ({ id, sees }))
      .sort((a, b) => a.id.localeCompare(b.id));
  } catch (err) {
    if (!err.answer) throw err;
    throw new Error((await refused(err.answer, { where, model: '' })).message, { cause: err });
  }
};
