'use strict';
// Chats, keys and answers.
const fs = require('fs');
const path = require('path');
const { app, dialog, safeStorage, BrowserWindow } = require('electron');
const chats = require('../chats');
const { providers } = require('../../utils/providers');
const research = require('../research');

// One encrypted file per provider. Claude's kept its old name.
const keyFile = id => {
  if (!Object.hasOwn(providers, id)) throw new Error('Unknown provider');
  return path.join(app.getPath('userData'), id == 'claude' ? 'chat-key' : `chat-key-${id}`);
};
const running = new Map();

// The system may ask you before it hands out the key, so this never blocks.
const readKey = async id => {
  try {
    return (await safeStorage.decryptStringAsync(await fs.promises.readFile(keyFile(id)))).result;
  } catch (err) {
    return null;
  }
};

const TYPES = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp'
};
const LIMIT = 15 * 1024 * 1024;

const read = file => {
  const name = path.basename(file);
  if (fs.statSync(file).size > LIMIT) return { name, error: `${name} is larger than 15 MB.` };
  const data = fs.readFileSync(file);
  const type = TYPES[path.extname(file).toLowerCase()];
  if (type) return { name, type, data: data.toString('base64') };
  if (data.subarray(0, 8000).includes(0)) return { name, error: `${name} is not a text, PDF or image file.` };
  return { name, type: 'text/plain', data: data.toString('utf8') };
};

module.exports = bus => {
  bus.handle('github-profile', (ev, handle) => require('../github-profile').get(handle));
  bus.handle('pick-files', async ev => {
    const { filePaths } = await dialog.showOpenDialog(BrowserWindow.fromWebContents(ev.sender), {
      properties: ['openFile', 'multiSelections']
    });
    return filePaths.slice(0, 10).map(read);
  });

  bus.handle('chat-list', (ev, query) => chats.list(query));
  bus.handle('chat-load', (ev, id) => chats.load(id));
  bus.handle('chat-save', (ev, chat) => chats.save(chat));
  bus.handle('chat-remove', (ev, id) => chats.remove(id));

  bus.handle('chat-key', async (ev, id, key) => {
    if (key === undefined) return Boolean(await readKey(id));
    if (!key) {
      fs.rmSync(keyFile(id), { force: true });
      return false;
    }
    if (!(await safeStorage.isAsyncEncryptionAvailable()))
      throw new Error('Your system keychain is not available, so the key was not saved.');
    await fs.promises.writeFile(keyFile(id), await safeStorage.encryptStringAsync(String(key).trim()), {
      mode: 0o600
    });
    return true;
  });

  bus.handle('chat-models', async (ev, provider, base) =>
    require('../completions').models({ provider, base, key: await readKey(provider) })
  );

  bus.handle(
    'chat-send',
    async (
      ev,
      { id, messages, search, research: wantsResearch, history, query, provider, model, base, studio }
    ) => {
      const abort = new AbortController();
      const name = `${ev.sender.id}:${id}`;
      running.set(name, abort);
      const gone = () => abort.abort();
      ev.sender.once('destroyed', gone);

      // Many small pieces arrive per second; pass them on at most once a frame.
      let queue = [];
      let timer = null;
      const flush = () => {
        timer = null;
        if (queue.length && !ev.sender.isDestroyed()) ev.sender.send('chat-event', id, queue);
        queue = [];
      };
      const put = (list, event) => {
        const last = list[list.length - 1];
        if (last && last.type == event.type && event.type != 'status') last.text += event.text;
        else list.push({ ...event });
      };
      const all = [];
      const emit = event => {
        put(queue, event);
        put(all, event);
        if (!timer) timer = setTimeout(flush, 16);
      };

      try {
        let chosen = provider;
        let chosenModel = model;
        let chosenBase = base;
        let key = await readKey(chosen);
        const openaiResearchKey = await readKey('openai');
        const freeResearchKey = await readKey('freellmapi');
        const automaticResearch = Boolean(search && chosen != 'claude' && research.wants(query));
        let researchEnabled = Boolean(wantsResearch || automaticResearch);
        let routeWarning = null;
        const researchProvider =
          chosen == 'freellmapi' && key
            ? { id: 'freellmapi', key, base: providers.freellmapi.base }
            : openaiResearchKey
              ? { id: 'openai', key: openaiResearchKey }
              : freeResearchKey
                ? { id: 'freellmapi', key: freeResearchKey, base: providers.freellmapi.base }
                : null;
        if (researchEnabled && researchProvider?.id == 'freellmapi' && chosen != 'freellmapi')
          routeWarning = 'Cargo used your local FreeLLMAPI web search and included its source links.';

        // Chat-completions providers have no shared native search API. Prefer
        // the source-preserving research pass; if it is unavailable, use a
        // saved Claude key rather than making the selected model claim it
        // cannot open links.
        if (researchEnabled && chosen != 'claude' && !researchProvider) {
          const claudeKey = await readKey('claude');
          if (claudeKey) {
            chosen = 'claude';
            chosenModel = undefined;
            chosenBase = undefined;
            key = claudeKey;
            researchEnabled = false;
            routeWarning = `Cargo used Claude’s native web search because ${providers[provider].name} has no portable search API and no OpenAI research key is saved.`;
          } else {
            const compatibility = await require('../prompt-support')({
              provider,
              model,
              base,
              key,
              messages,
              search,
              research: true,
              researchKey: null,
              studio
            });
            return {
              ...compatibility,
              error: {
                code: 'ability',
                message: 'Cargo needs a web-capable provider to answer this with current sources.',
                help: 'Save an OpenAI or FreeLLMAPI key for background research, or save a Claude API key so Cargo can search with Claude.'
              },
              all: []
            };
          }
        }
        const compatibility = await require('../prompt-support')({
          provider: chosen,
          model: chosenModel,
          base: chosenBase,
          key,
          messages,
          search: Boolean(search && chosen == 'claude'),
          research: researchEnabled,
          researchKey: researchProvider && researchProvider.key,
          researchProvider: researchProvider && researchProvider.id,
          studio
        });
        if (compatibility.error) return { ...compatibility, all: [] };
        const found = await research({
          query: String(query || '').slice(0, 4000),
          history,
          key: researchProvider && researchProvider.key,
          base: researchProvider && researchProvider.base,
          provider: researchProvider && researchProvider.id,
          enabled: researchEnabled,
          emit,
          signal: abort.signal
        });
        const enriched = found.text
          ? messages.map((message, index) =>
              index != messages.length - 1
                ? message
                : {
                    ...message,
                    content: Array.isArray(message.content)
                      ? [...message.content, { type: 'text', text: found.text }]
                      : `${message.content}\n\n${found.text}`
                  }
            )
          : messages;
        // Loaded on first use, so it costs nothing at startup.
        const answer = chosen == 'claude' ? require('../../build/ai.js') : require('../completions');
        const result = await answer({
          provider: chosen,
          model: chosenModel,
          base: chosenBase,
          key,
          messages: enriched,
          search: Boolean(search && chosen == 'claude'),
          research: Boolean(found.text),
          studio,
          signal: abort.signal,
          emit
        });
        // The end can overtake the last pieces, so it brings everything again.
        return {
          ...result,
          provider: chosen,
          warning: [routeWarning, found.warning, result.warning].filter(Boolean).join(' ') || null,
          sources: found.sources,
          compatibility: compatibility.compatibility,
          all
        };
      } finally {
        clearTimeout(timer);
        flush();
        running.delete(name);
        if (!ev.sender.isDestroyed()) ev.sender.removeListener('destroyed', gone);
      }
    }
  );
  bus.on('chat-stop', (ev, id) => {
    const abort = running.get(`${ev.sender.id}:${id}`);
    if (abort) abort.abort();
  });
};
