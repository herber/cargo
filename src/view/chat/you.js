// What chat knows about you: who you are, in your own words, and your to-dos.
// Both are kept on this computer and go along with a message once, then again
// after they change.
const store = require('../utils/store');
const tree = require('./tree');

const QUESTIONS = [
  ['who', 'Who you are', 'Your name, where you live, languages you speak'],
  ['work', 'What you do', 'Your work, studies or projects'],
  ['matters', 'What matters to you', 'Goals, values, how you like to be answered']
];

const about = () => store.get('about-you', {});
const todos = () => store.get('todos', []);
const personal = () => store.get('personal-context', {});

const safe = text => String(text).replace(/[<>]/g, c => ({ '<': '&lt;', '>': '&gt;' })[c]);
const texts = {
  about: () =>
    QUESTIONS.filter(([id]) => (about()[id] || '').trim())
      .map(([id, label]) => `${label}: ${safe(about()[id].trim())}`)
      .join('\n'),
  todos: () =>
    todos()
      .map(t => `- [${t.done ? 'x' : ' '}] ${safe(t.text)}`)
      .join('\n'),
  notes: () =>
    store
      .get('notes', [])
      .slice()
      .sort((a, b) => (Number(b.updated) || 0) - (Number(a.updated) || 0))
      .slice(0, 6)
      .map(
        note => `# ${safe(note.title || 'Untitled note')}\n${safe(String(note.text || '').slice(0, 1800))}`
      )
      .join('\n\n')
      .slice(0, 9000),
  github: () => String(personal().github || '').trim(),
  linkedin: () =>
    String(personal().linkedin || '')
      .trim()
      .slice(0, 9000)
};
const kinds = {
  about: { on: 'chatAbout', tag: 'about_me', title: 'About you' },
  todos: { on: 'chatTodos', tag: 'todos', title: 'To-dos' },
  notes: { on: 'chatContextNotes', tag: 'my_notes', title: 'My notes' },
  github: { on: 'chatContextGithub', tag: 'github_profile', title: 'Public GitHub profile' },
  linkedin: { on: 'chatContextLinkedin', tag: 'linkedin_profile', title: 'LinkedIn profile summary' }
};

module.exports = (emitter, state, ui) => {
  ui.without = new Set(); // what you removed from this chat

  // What the message about to be sent has to add. `from` is what it answers.
  const context = from => {
    if (store.incognito) return [];
    const before = from ? tree.path(ui.chat, from) : [];
    return Object.entries(kinds).flatMap(([kind, { on, tag, title }]) => {
      if (!state.settings[on] || ui.without.has(kind)) return [];
      const text = texts[kind]();
      const sent = before.findLast(n => n.context && kind in n.context);
      if (text == (sent ? sent.context[kind] : '')) return [];
      return [
        {
          kind,
          title,
          is: text,
          // GitHub is fetched on demand from its public API, after the toggle
          // is enabled. The fetched profile is stored in this message, so later
          // replies retain the same context without more network requests.
          github: kind == 'github' ? text : null,
          text: `<${tag}>\n${text || '(empty now)'}\n</${tag}>`
        }
      ];
    });
  };

  emitter.on('about-changed', () => {
    ui.drawComposer();
    if (!ui.chat.order.length) ui.draw();
  });

  Object.assign(ui, { context });
};
Object.assign(module.exports, { QUESTIONS, about, todos, personal });
