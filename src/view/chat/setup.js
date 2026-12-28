// Choosing who answers, with your own key. Used by Settings.
const html = require('xou');
const { providers, address } = require('../../utils/providers');

const api = window.electronAPI;

module.exports = (emitter, state) => {
  const box = html`<div></div>`;
  const failed = err => emitter.emit('toast', { text: err.message.replace(/^.*Error: /, '') });

  const draw = async () => {
    const id = state.settings.provider;
    const about = providers[id];
    const who = html`<select aria-label="Chat with">${Object.entries(providers).map(([value, p]) => html`<option value="${value}">${p.name}</option>`)}</select>`;
    who.value = id;
    who.addEventListener('change', () => {
      state.set('provider', who.value);
      draw();
    });
    const rows = [html`<div class="setting"><div><span>Chat with</span></div>${who}</div>`];

    if (about.custom) {
      const base = html`<input type="text" class="field" placeholder="https://example.com/v1" value="${state.settings.chatBase}" aria-label="Address">`;
      base.addEventListener('change', () => {
        if (base.value.trim() && !address(id, base.value))
          return failed(new Error('The address has to start with https, unless it runs on this computer.'));
        state.set('chatBase', base.value.trim());
        draw();
      });
      rows.push(
        html`<div class="setting"><div><span>Address</span><small>Any service or app that speaks the OpenAI format.</small></div>${base}</div>`
      );
    }

    const saved = await api.invoke('chat-key', id);
    if (id != 'ollama') {
      const input = html`<input type="password" class="field" placeholder="${saved ? 'Saved' : 'Not set'}" aria-label="${about.name} API key" autocomplete="off">`;
      const set = async value => {
        try {
          await api.invoke('chat-key', id, value);
          draw();
        } catch (err) {
          failed(err);
        }
      };
      input.addEventListener('keydown', ev => {
        if (ev.key == 'Enter' && input.value.trim()) set(input.value);
      });
      const hint =
        id == 'claude'
          ? 'Encrypted on this computer. Without one, Cargo uses ANTHROPIC_API_KEY or your ant sign-in.'
          : `Encrypted on this computer and only sent to ${about.custom ? 'the address above' : about.name}.`;
      rows.push(
        html`<div class="setting"><div><span>${about.name} API key</span><small>${hint}</small></div>${input}${
          saved
            ? html`<button class="btn" onclick=${() => set('')}>Remove</button>`
            : html`<button class="btn" onclick=${() => input.value.trim() && set(input.value)}>Save</button>`
        }</div>`
      );
    }

    if (id != 'claude') {
      const selected = state.settings.chatModels[id] || '';
      const model = html`<select class="field" aria-label="Model">
        <option value="">Choose a model</option>
        ${selected ? html`<option value="${selected}">${selected}</option>` : ''}
        <option value="__cargo_custom_model__">Enter a model ID…</option>
      </select>`;
      const custom = html`<input type="text" class="field" placeholder="Model ID" aria-label="Model ID" autocomplete="off" spellcheck="false" hidden="hidden">`;
      const save = value => {
        const next = value.trim();
        if (!next) return;
        if (state.settings.chatModels[id] != next)
          state.set('chatModels', { ...state.settings.chatModels, [id]: next });
        if (![...model.options].some(option => option.value == next))
          model.insertBefore(html`<option value="${next}">${next}</option>`, model.lastChild);
        model.value = next;
        custom.hidden = true;
      };
      model.addEventListener('change', () => {
        if (model.value == '__cargo_custom_model__') {
          model.value = state.settings.chatModels[id] || '';
          custom.value = '';
          custom.hidden = false;
          custom.focus();
        } else save(model.value);
      });
      const saveCustom = () => save(custom.value);
      custom.addEventListener('change', saveCustom);
      custom.addEventListener('keydown', ev => {
        if (ev.key == 'Enter') {
          ev.preventDefault();
          saveCustom();
          custom.blur();
        }
      });
      rows.push(
        html`<div class="setting"><div><span>Model</span><small>Choose a model, or enter its ID.</small></div>${model}${custom}</div>`
      );
      api
        .invoke('chat-models', id, state.settings.chatBase)
        .then(list => {
          if (state.settings.provider != id) return;
          const current = state.settings.chatModels[id] || selected;
          const options = [html`<option value="">Choose a model</option>`];
          if (current && !list.some(m => m.id == current))
            options.push(html`<option value="${current}">${current} (saved)</option>`);
          options.push(
            ...list.map(
              m =>
                html`<option value="${m.id}">${m.id}${
                  m.sees === true ? ' · reads images' : m.sees === false ? ' · text only' : ''
                }</option>`
            ),
            html`<option value="__cargo_custom_model__">Enter a model ID…</option>`
          );
          model.replaceChildren(...options);
          model.value = current || '';
        })
        .catch(err => {
          if (saved) failed(err);
        });
    }
    if (state.settings.provider == id) box.replaceChildren(...rows);
  };
  draw();
  return box;
};
