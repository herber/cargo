// One message: what was said, its sources, and what went wrong.
const html = require('xou');
const icon = require('../icons');
const markdown = require('./markdown');
const { host } = require('../../utils/address');
const { providers } = require('../../utils/providers');
const { api } = require('./panel');
const studio = require('../../utils/studio');
const tabs = require('../../utils/tab-plan');

module.exports = (emitter, state, ui) => {
  const who = node => providers[node.by || 'claude'].name;
  const openLink = (url, ev) =>
    emitter.emit('tabs-open', {
      url,
      background: Boolean(ev && (ev.metaKey || ev.ctrlKey)),
      split: Boolean(ev && ev.altKey)
    });
  const copy = text => api.send('copy', text);

  const artifacts = node => {
    if (node.role != 'assistant' || !node.text) return null;
    const deck = studio.deck(node.text);
    const landing = studio.landing(node.text);
    if (!deck && !landing) return null;
    return html`<div class="artifacts">
      ${deck ? html`<button class="btn primary" onclick=${() => emitter.emit('studio-present', deck)}>Present deck</button>` : ''}
      ${landing ? html`<button class="btn primary" onclick=${() => emitter.emit('studio-landing', landing)}>Preview landing page</button>` : ''}
    </div>`;
  };

  const tabSuggestions = node => {
    const plan = node.role == 'assistant' && tabs.parse(node.text);
    if (!plan) return null;
    const count = plan.groups.length + plan.renames.length;
    return html`<div class="artifacts"><button class="btn primary" onclick=${() =>
      emitter.emit(
        'tabs-ai-apply',
        plan
      )}>Apply ${count} tab suggestion${count == 1 ? '' : 's'}</button></div>`;
  };

  const sources = node => {
    const found = new Map();
    for (const block of node.content || []) {
      for (const c of (block.type == 'text' && block.citations) || [])
        if (c.url && !found.has(c.url)) found.set(c.url, c.title || host(c.url));
    }
    for (const source of node.research || [])
      if (source.url && !found.has(source.url)) found.set(source.url, source.title || host(source.url));
    return [...found];
  };

  const body = node => {
    const box = html`<div class="body"></div>`;
    if (node.role == 'user') {
      const p = html`<p class="said"></p>`;
      if (node.skill) p.appendChild(html`<span class="skill">/${node.skill}</span>`);
      p.append(node.text);
      if (node.text || node.skill) box.appendChild(p);
      if (node.attachments && node.attachments.length) {
        box.appendChild(
          html`<div class="attachments">${node.attachments.map(a => html`<span class="chip" title="${a.url || a.title}">${icon(a.kind == 'tab' ? 'globe' : ui.icons[a.kind] || 'clip')}<span>${a.title}${a.cut ? ' (start only)' : ''}</span></span>`)}</div>`
        );
      }
      return box;
    }
    if (node.thinking) {
      const details = html`<details class="thinking"><summary>${icon('chevron')}Thought process</summary></details>`;
      const p = document.createElement('p');
      p.textContent = node.thinking;
      details.appendChild(p);
      box.appendChild(details);
    }
    if (node.text) {
      const answer = html`<div class="answer"></div>`;
      answer.appendChild(markdown(node.text, { open: openLink, copy }));
      box.appendChild(answer);
    }
    if (node.compatibility) {
      const check = node.compatibility;
      box.appendChild(
        html`<details class="compatibility ${check.status}" role="note" open>
          <summary><strong>${check.title}</strong><span class="status-action"></span></summary>
          <div class="compatibility-body"><span>${check.detail}</span>
            ${check.warnings.map(warning => html`<p class="diagnostic warning"><b>Warning</b>${warning}</p>`)}
            ${check.suggestions.map(suggestion => html`<p class="diagnostic suggestion"><b>Suggestion</b>${suggestion}</p>`)}</div>
        </details>`
      );
    }
    const links = sources(node);
    if (links.length)
      box.appendChild(
        html`<div class="sources">${links.map(([url, name], i) => html`<button title="${url}" onclick=${ev => openLink(url, ev)}><b>${i + 1}</b>${name}</button>`)}</div>`
      );
    if (node.status == 'writing' || node.status == 'queued')
      box.appendChild(
        html`<div class="working">${node.status == 'queued' ? 'Waiting for the answer above' : node.note || 'Thinking'}</div>`
      );
    if (node.status == 'done') box.append(ui.offer(node));
    if (node.status == 'stopped') box.appendChild(html`<div class="notice">Stopped</div>`);
    if (node.stop == 'refusal')
      box.appendChild(html`<div class="notice">${who(node)} declined to answer this.</div>`);
    if (node.stop == 'max_tokens')
      box.appendChild(html`<div class="notice">The answer reached its maximum length.</div>`);
    if (node.warning)
      box.appendChild(html`<details class="notice warning-notice">
        <summary><b>Warning</b><span class="status-summary">${node.warning}</span><span class="status-action"></span></summary>
        <p>${node.warning}</p>
      </details>`);
    const created = artifacts(node);
    if (created) box.appendChild(created);
    const planned = tabSuggestions(node);
    if (planned) box.appendChild(planned);
    if (node.error) box.appendChild(problem(node));
    return box;
  };

  const problem = node => {
    // Keep the failure visible, but leave recovery controls out of the way until
    // they are needed. This keeps a transient provider error from overwhelming
    // the conversation while preserving a single, obvious place to fix it.
    const box = html`<details class="problem">
      <summary><b>Error</b><span class="status-summary">${node.error.message}</span><span class="status-action"></span></summary>
      <div class="problem-body"></div>
    </details>`;
    const body = box.querySelector('.problem-body');
    const provider = node.by || 'claude';
    const { keys, custom } = providers[provider];
    const { help, link, models = [] } = node.error;
    if (help) body.appendChild(html`<p class="hint"><b>Suggestion</b>${help}</p>`);
    if (models.length)
      body.appendChild(
        html`<div class="others">${models.map(
          id =>
            html`<button class="btn" title="Use ${id} and try again" onclick=${() => {
              state.settings.provider = provider;
              state.set('chatModels', { ...state.settings.chatModels, [provider]: id });
              ui.run(node);
            }}>${id}</button>`
        )}</div>`
      );
    if (link)
      body.appendChild(html`<button class="btn" onclick=${() => openLink(link)}>Open ${host(link)}</button>`);
    if (node.error.code == 'auth') {
      const key = html`<input type="password" class="field" placeholder="${who(node)} API key" aria-label="${who(node)} API key" autocomplete="off">`;
      const add = async ev => {
        ev.preventDefault();
        if (!key.value.trim()) return;
        try {
          await api.invoke('chat-key', provider, key.value);
          ui.run(node);
        } catch (err) {
          emitter.emit('toast', { text: err.message.replace(/^.*Error: /, '') });
        }
      };
      key.addEventListener('keydown', ev => {
        if (ev.key == 'Enter') add(ev);
      });
      body.append(
        html`<div class="key">${key}<button class="btn primary" onclick=${add}>Save</button></div>`,
        custom
          ? ''
          : html`<p class="hint">Create one at <a href="#" onclick=${ev => {
              ev.preventDefault();
              openLink(keys);
            }}>${host(keys)}</a>. It is encrypted on this computer and only ever sent to ${provider == 'claude' ? 'Anthropic' : who(node)}.</p>`
      );
    }
    if (['auth', 'setup', 'model', 'ability', 'room'].includes(node.error.code))
      body.appendChild(
        html`<button class="btn" onclick=${() => emitter.emit('settings-toggle', 'chat')}>Open Settings</button>`
      );
    body.appendChild(html`<button class="btn" onclick=${() => ui.run(node)}>Try again</button>`);
    return box;
  };

  const message = node => {
    const busy = node.status == 'writing' || node.status == 'queued';
    const actions = html`<div class="message-actions">
      <button onclick=${() => ui.reply(node)} title="Start a thread from here">${icon('reply')}Reply</button>
      ${node.role == 'user' ? html`<button onclick=${() => ui.reask(node)} title="Ask this differently, in a new thread">${icon('edit')}Edit</button>` : ''}
      ${node.role == 'assistant' && node.text && ['done', 'stopped'].includes(node.status) ? html`<button onclick=${() => ui.run(node)} title="Retry this answer">${icon('reload')}Retry</button>` : ''}
      ${
        node.text
          ? html`<button onclick=${() => {
              copy(node.text);
              emitter.emit('toast', { text: 'Copied' });
            }}>${icon('copy')}Copy</button>`
          : ''
      }
    </div>`;
    const content = html`<div class="content">${body(node)}</div>`;
    if (!busy) content.appendChild(actions);
    const root = html`<article class="message ${node.role} ${busy ? 'busy' : ''}"><span class="station" role="img" aria-label="${node.role == 'user' ? 'You' : who(node)}" title="${node.role == 'user' ? 'You' : who(node)}"></span>${content}</article>`;
    if (node.status == 'writing') ui.live.set(node.id, content);
    return root;
  };

  Object.assign(ui, { body, message });
};
