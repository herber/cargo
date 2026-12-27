// Who can answer in the chat. Everyone except Claude is reached through the
// chat completions format that most of them, and most local apps, understand.
const providers = {
  claude: { name: 'Claude', keys: 'https://platform.claude.com/settings/keys' },
  openai: {
    name: 'OpenAI',
    base: 'https://api.openai.com/v1',
    keys: 'https://platform.openai.com/api-keys',
    credits: 'https://platform.openai.com/settings/organization/billing',
    pdf: true
  },
  google: {
    name: 'Gemini',
    base: 'https://generativelanguage.googleapis.com/v1beta/openai',
    keys: 'https://aistudio.google.com/apikey'
  },
  openrouter: {
    name: 'OpenRouter',
    base: 'https://openrouter.ai/api/v1',
    keys: 'https://openrouter.ai/keys',
    credits: 'https://openrouter.ai/settings/credits',
    pdf: true
  },
  groq: { name: 'Groq', base: 'https://api.groq.com/openai/v1', keys: 'https://console.groq.com/keys' },
  mistral: {
    name: 'Mistral',
    base: 'https://api.mistral.ai/v1',
    keys: 'https://console.mistral.ai/api-keys'
  },
  ollama: { name: 'Ollama', base: 'http://localhost:11434/v1', local: true },
  freellmapi: {
    name: 'FreeLLMAPI',
    base: 'http://localhost:3001/v1',
    keys: 'http://localhost:3001',
    local: true,
    requiredKey: true,
    search: true
  },
  custom: { name: 'Custom', custom: true, local: true }
};

// Keys only travel encrypted, unless the other end is this computer.
const address = (id, custom) => {
  const text = providers[id].custom ? String(custom || '').trim() : providers[id].base;
  let url;
  try {
    url = new URL(text);
  } catch (err) {
    return null;
  }
  const here = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(url.hostname);
  return url.protocol == 'https:' || (url.protocol == 'http:' && here) ? url.href.replace(/\/+$/, '') : null;
};

module.exports = { providers, address };
