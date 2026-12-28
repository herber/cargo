'use strict';
// Which models a provider has, what each can do, and which one to use instead.
const { session } = require('electron');
const { providers, address } = require('../utils/providers');

// No cookies, and nothing an extension could read.
const request = (url, options) =>
  session.fromPartition('cargo-chat').fetch(url, { credentials: 'omit', ...options });
const headers = key => ({
  'content-type': 'application/json',
  ...(key ? { authorization: `Bearer ${key}` } : {})
});

// These write no text.
const OTHER = /embed|whisper|tts|speech|transcri|moderation|dall-e|imagen|-image|rerank|guard|veo|sora/i;

// true, false, or undefined when the provider does not say.
const sight = m => {
  const inputs = m.architecture && m.architecture.input_modalities;
  if (Array.isArray(inputs)) return inputs.includes('image');
  if (Array.isArray(m.capabilities)) return m.capabilities.includes('vision');
  if (m.capabilities && typeof m.capabilities.vision == 'boolean') return m.capabilities.vision;
  return undefined;
};
const read = m => ({
  id: String(m.id || m.name).replace(/^models\//, ''),
  sees: sight(m),
  room: m.context_length || m.context_window || m.max_context_length || undefined,
  free: m.pricing ? Number(m.pricing.prompt) == 0 && Number(m.pricing.completion) == 0 : undefined
});

const ask = async (url, key) => {
  const answer = await request(url, { headers: headers(key), signal: AbortSignal.timeout(8000) });
  if (!answer.ok) throw Object.assign(new Error(`${answer.status}`), { answer });
  return answer.json();
};

const known = new Map(); // for ten minutes
const list = async ({ provider, base: custom, key, fresh }) => {
  const base = address(provider, custom);
  if (!base || (!key && !providers[provider].local)) return [];
  const old = known.get(base);
  if (old && !fresh && Date.now() - old.at < 600000) return old.all;
  // Ollama says more in its own words than in those of others.
  const own = provider == 'ollama' && (await ask(base.replace(/\/v1$/, '/api/tags')).catch(() => null));
  const data = own ? own.models : (await ask(`${base}/models`, key)).data;
  const all = (data || []).map(read).filter(m => !OTHER.test(m.id));
  known.set(base, { at: Date.now(), all });
  return all;
};

// Up to three others from the same provider that can do it, relatives first.
const instead = async (where, model, fits) => {
  const all = await list(where).catch(() => []);
  const family = String(model).split(/[/:]/)[0];
  const good = all.filter(m => m.id != model && fits(m));
  return [...good.filter(m => m.id.startsWith(family)), ...good.filter(m => !m.id.startsWith(family))]
    .slice(0, 3)
    .map(m => m.id);
};

module.exports = { request, headers, list, instead };
