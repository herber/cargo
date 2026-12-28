// Sending a message and writing down the answer.
const skills = require('../skills');
const store = require('../utils/store');
const studio = require('../../utils/studio');
const tree = require('./tree');
const { api, id } = require('./panel');

module.exports = (emitter, state, ui) => {
  /*
    Sending
  */
  const write = (node, events) => {
    for (const event of events) {
      if (event.type == 'text') {
        node.text += event.text;
        node.note = 'Writing';
      }
      if (event.type == 'rethink') {
        node.thinking = (node.thinking || '') + node.text;
        node.text = '';
      }
      if (event.type == 'thinking') node.thinking = (node.thinking || '') + event.text;
      if (event.type == 'status') {
        node.note = event.text;
        // Text after a search is a new paragraph.
        if (node.text && !node.text.endsWith('\n\n')) node.text += '\n\n';
      }
    }
  };
  api.receive('chat-event', (nodeId, events) => {
    const found = running.get(nodeId);
    if (!found) return;
    write(found.node, events);
    ui.refresh(found.node);
  });

  const running = new Map();

  const run = async node => {
    const its = ui.chat;
    const parent = its.nodes[node.parent];
    const { provider, chatModels, chatBase, chatSearch, chatResearch, chatHistory } = state.settings;
    Object.assign(node, {
      by: provider,
      status: 'writing',
      text: '',
      thinking: '',
      error: null,
      warning: null,
      compatibility: null,
      stop: null,
      note: 'Thinking',
      content: null
    });
    running.set(node.id, { node, chat: its });
    ui.draw();
    ui.drawComposer();

    let result;
    try {
      result = await api.invoke('chat-send', {
        id: node.id,
        messages: tree.messages(its, parent.id),
        search: chatSearch,
        research: chatResearch,
        history: chatHistory ? state.history().slice(0, 500) : [],
        query: parent.text,
        provider,
        model: chatModels[provider],
        base: chatBase,
        studio: node.studio || null
      });
    } catch (err) {
      result = { error: { code: 'app', message: err.message } };
    }
    running.delete(node.id);
    if (result.all) {
      Object.assign(node, { text: '', thinking: '' });
      write(node, result.all);
    }
    if (result.text !== undefined) node.text = result.text;
    if (result.provider) node.by = result.provider;
    node.warning = result.warning || null;
    node.research = result.sources || [];
    node.compatibility = result.compatibility || null;
    delete node.note;
    node.text = node.text.trim();
    if (!result.error && node.studio == 'image' && !/!\[[^\]]*\]\(https:\/\/[^\s)]+\)/i.test(node.text))
      node.warning = [
        node.warning,
        'The selected model did not return a usable image. Cargo kept the response instead of inventing one; choose a provider with image generation enabled and retry.'
      ]
        .filter(Boolean)
        .join(' ');

    if (result.error) Object.assign(node, { status: 'failed', error: result.error });
    else if (result.stopped) {
      // Keep what was written, so the thread can go on from there.
      Object.assign(node, {
        status: 'stopped',
        content: node.text ? [{ type: 'text', text: node.text }] : null
      });
    } else {
      Object.assign(node, { status: 'done', content: result.content, stop: result.stop });
      if (result.stop == 'refusal') node.content = null;
    }

    if (its == ui.chat) ui.save();
    else if (!store.incognito) api.invoke('chat-save', its).catch(() => {});
    if (its == ui.chat) {
      ui.draw();
      ui.drawComposer();
    }

    // Messages sent in the meantime were waiting for this answer.
    for (const other of Object.values(its.nodes)) {
      if (other.status == 'queued' && its.nodes[other.parent].parent == node.id && its == ui.chat) run(other);
    }
  };

  let sending = false;
  const submit = async (value = ui.input.value) => {
    const said = value.trim();
    const auto = ui.page();
    const known = ui.context(ui.above());
    const list = [...known, ...(auto ? [auto] : []), ...ui.attached];
    if (sending || (!said && !ui.attached.length)) {
      if (!said) stop();
      return;
    }
    sending = true;
    const its = ui.chat;
    const skill = skills.parse(said);
    const text = skill ? skill.rest : said;
    const artifact = studio.intent(text);
    const to = ui.target;
    ui.input.value = '';
    ui.attached = [];
    ui.drawComposer();

    try {
      for (const item of known.filter(item => item.github)) {
        try {
          const profile = await api.invoke('github-profile', item.github);
          item.text = profile.text;
        } catch (err) {
          item.text = `<github_profile note="Cargo could not load this public profile">${item.github}</github_profile>`;
          emitter.emit('toast', { text: `GitHub context: ${err.message.replace(/^.*?Error: /, '')}` });
        }
      }
      const content = await ui.blocks(list);
      const prompt = skill ? `${skill.skill.prompt}${text ? `\n\n${text}` : ''}` : text;
      content.push({ type: 'text', text: prompt || 'What is this?' });
      if (its != ui.chat) return;

      let thread = null;
      let parent = null;
      if (to && to.anchor) {
        const made = tree.branch(ui.chat, id('t'), to.anchor, {
          start: to.parent,
          label: to.edit ? 'Asked differently' : ''
        });
        thread = made.id;
        parent = to.parent;
      } else {
        thread = to ? to.thread : null;
        parent = (tree.last(ui.chat, thread) || {}).id || null;
      }

      const question = tree.add(ui.chat, {
        id: id('m'),
        parent,
        thread,
        role: 'user',
        text,
        content,
        ...(known.length ? { context: Object.fromEntries(known.map(k => [k.kind, k.is])) } : {}),
        skill: skill ? skill.skill.name : null,
        studio: artifact,
        attachments: list.map(({ kind, title: name, url, cut }) => ({ kind, title: name, url, cut }))
      });
      if (!ui.chat.title)
        ui.chat.title = (
          text ||
          (skill && `/${skill.skill.name}`) ||
          (list[known.length] && list[known.length].title) ||
          'Chat'
        )
          .replace(/\s+/g, ' ')
          .slice(0, 60);
      const waiting = parent && ['writing', 'queued'].includes(ui.chat.nodes[parent].status);
      const answer = tree.add(ui.chat, {
        id: id('m'),
        parent: question.id,
        thread,
        role: 'assistant',
        text: '',
        content: null,
        studio: artifact,
        status: waiting ? 'queued' : 'writing'
      });
      ui.target = thread ? { thread } : null;
      ui.save();
      if (waiting) ui.draw();
      else run(answer);
      ui.drawComposer();
      const node = ui.messages.querySelector('.busy');
      if (thread && node) node.scrollIntoView({ block: 'nearest' });
      else ui.messages.scrollTop = ui.messages.scrollHeight;
    } finally {
      sending = false;
    }
  };

  const mine = () =>
    [...running.values()].filter(
      r => r.chat == ui.chat && r.node.thread == (ui.target ? ui.target.thread || null : null)
    );
  const stop = () => mine().forEach(r => api.send('chat-stop', r.node.id));

  Object.assign(ui, { running, run, submit, mine });
};
