'use strict';
// Talks to Claude. Runs in the main process, so neither the interface nor any
// website can read the API key.
const { Anthropic } = require('@anthropic-ai/sdk');
const chatPrompt = require('../utils/chat-prompt');
const { tidy } = require('../utils/tidy');

const MODEL = 'claude-opus-5-6';

const explain = err => {
  if (err instanceof Anthropic.AuthenticationError)
    return { code: 'auth', message: 'That sign-in or API key was not accepted.' };
  if (err instanceof Anthropic.PermissionDeniedError)
    return { code: 'auth', message: 'This account is not allowed to use the model.' };
  if (err instanceof Anthropic.RateLimitError)
    return { code: 'busy', message: 'Too many requests right now. Try again in a moment.' };
  if (err instanceof Anthropic.APIConnectionError)
    return { code: 'offline', message: 'Could not reach Claude. Check your connection.' };
  if (err instanceof Anthropic.APIError) return { code: 'api', message: err.message };
  return {
    code: 'auth',
    message: /auth|credential|api.?key/i.test(err.message) ? 'Chat needs a Claude API key.' : err.message
  };
};

const withoutThinking = messages =>
  messages.map(m =>
    Array.isArray(m.content)
      ? { ...m, content: m.content.filter(b => b.type != 'thinking' && b.type != 'redacted_thinking') }
      : m
  );

module.exports = async ({ key, messages, search, research, studio, signal, emit }) => {
  // Without a saved key the SDK looks for ANTHROPIC_API_KEY or `ant auth login`.
  let client;
  try {
    client = key ? new Anthropic({ apiKey: key }) : new Anthropic();
  } catch (err) {
    return { error: explain(err) };
  }

  const content = [];
  let sent = messages;
  let retried = false;

  for (let turn = 0; turn < 6; turn++) {
    const stream = client.beta.messages.stream(
      {
        model: MODEL,
        max_tokens: 64000,
        system: chatPrompt({ search, research, studio }),
        cache_control: { type: 'ephemeral' },
        thinking: { type: 'adaptive', display: 'summarized' },
        output_config: { effort: 'medium' },
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        ...(search ? { tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 5 }] } : {}),
        messages: content.length ? [...sent, { role: 'assistant', content }] : sent
      },
      { signal }
    );

    try {
      for await (const event of stream) {
        if (event.type == 'content_block_start') {
          if (event.content_block.type == 'thinking') emit({ type: 'status', text: 'Thinking' });
          if (event.content_block.type == 'server_tool_use')
            emit({ type: 'status', text: 'Searching the web' });
        } else if (event.type == 'content_block_delta') {
          if (event.delta.type == 'text_delta') emit({ type: 'text', text: event.delta.text });
          if (event.delta.type == 'thinking_delta') emit({ type: 'thinking', text: event.delta.thinking });
        }
      }

      const message = await stream.finalMessage();
      content.push(...message.content);
      if (message.stop_reason == 'pause_turn') continue;
      return {
        content,
        text: tidy(
          content
            .filter(block => block.type == 'text')
            .map(block => block.text)
            .join('')
        ),
        stop: message.stop_reason
      };
    } catch (err) {
      if (signal.aborted) return { stopped: true };
      // Thinking belongs to the account that produced it. After switching
      // accounts it is refused, so send the same conversation without it.
      const has = messages.some(
        m =>
          Array.isArray(m.content) &&
          m.content.some(b => b.type == 'thinking' || b.type == 'redacted_thinking')
      );
      if (err instanceof Anthropic.BadRequestError && has && !retried && !content.length) {
        retried = true;
        sent = withoutThinking(messages);
        continue;
      }
      return { error: explain(err) };
    }
  }
  return {
    content,
    text: tidy(
      content
        .filter(block => block.type == 'text')
        .map(block => block.text)
        .join('')
    ),
    stop: 'max_turns'
  };
};
