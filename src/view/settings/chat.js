// Chat, skills, profiles, shortcuts, and AI apps using the browser.
const html = require('xou');
const setup = require('../chat/setup');
const { recorder } = require('../custom');
const { shortcuts } = require('../../utils/shortcuts');
const { agents } = require('../../utils/agents');
const store = require('../utils/store');
const { QUESTIONS, about, personal } = require('../chat/you');
const { mac, api } = require('./kit');

module.exports = (emitter, state, kit) => {
  const toast = text => emitter.emit('toast', { text });
  const HOW = {
    ready: 'Cargo adds itself to its MCP servers.',
    connected: 'It knows Cargo. Start it again if it was open.'
  };
  const connect = () => {
    const box = html`<div></div>`;
    const draw = async () => {
      const program = await api.invoke('claude-program');
      if (!program)
        return box.replaceChildren(
          html`<p class="hint">The program that connects them is not built yet. Run “npm run bridge” in Cargo’s folder.</p>`
        );
      const now = await api.invoke('agents');
      const line = ({ id, name, how, copy }) => {
        const found = now[id];
        const text = copy && (!id || found == 'missing') ? copy(program) : null;
        const action = text
          ? kit.button(
              'Copy',
              () => {
                api.send('copy', text);
                toast('Copied');
              },
              `Copy for ${name}`
            )
          : found == 'missing'
            ? ''
            : kit.button(
                found == 'connected' ? 'Connected' : 'Connect',
                async () => {
                  action.disabled = true;
                  try {
                    await api.invoke('agent-connect', id);
                    toast(
                      state.settings.claude
                        ? `${name} is connected`
                        : `${name} is connected. Turn on “Let AI apps use Cargo” to let it in.`
                    );
                  } catch (err) {
                    toast(`${name}: ${err.message.replace(/^.*?Error: /, '')}`);
                  }
                  draw();
                },
                `Connect ${name}`
              );
        if (found == 'connected') action.disabled = true;
        return html`<div class="setting" data-agent="${id || 'other'}"><div><span>${name}</span><small>${HOW[found] || how}</small>${text ? html`<code class="to-copy">${text}</code>` : ''}</div>${action}</div>`;
      };
      box.replaceChildren(...agents.map(line));
    };
    draw();
    return box;
  };

  const keys = () => {
    const menus = new Map();
    for (const s of shortcuts.filter(x => x.id != 'menu-toggle'))
      menus.set(s.menu, [...(menus.get(s.menu) || []), s]);
    const reset = kit.button(
      'Reset all',
      () => {
        state.set('keys', {});
        emitter.emit('settings-toggle', 'shortcuts');
      },
      'Reset all shortcuts'
    );
    return [
      html`<p class="hint">Click one and press the new keys. Backspace removes it, Escape keeps it.</p>`,
      kit.card(
        kit.toggle(
          'hints',
          'Show tips',
          'Says which keys do what you just did with the pointer. Hold ' +
            (mac ? '⌘' : 'Ctrl') +
            ' to see the most useful ones.'
        )
      ),
      ...[...menus].flatMap(([name, list]) => [
        html`<h2>${name}</h2>`,
        kit.card(...list.map(s => kit.row(s.label, '', recorder(emitter, state, s, mac))))
      ]),
      html`<div class="after">${reset}</div>`
    ];
  };

  const you = () =>
    QUESTIONS.map(([id, label, hint]) => {
      const field = html`<textarea class="field" rows="2" placeholder="${hint}" aria-label="${label}"></textarea>`;
      field.value = about()[id] || '';
      field.addEventListener('input', () => {
        store.set('about-you', { ...about(), [id]: field.value });
        emitter.emit('about-changed');
      });
      return html`<div class="setting wide"><span>${label}</span>${field}</div>`;
    });

  const personalContext = () => {
    const field = (key, label, hint, rows = 2) => {
      const input = html`<textarea class="field" rows="${rows}" placeholder="${hint}" aria-label="${label}"></textarea>`;
      input.value = personal()[key] || '';
      input.addEventListener('input', () => {
        store.set('personal-context', { ...personal(), [key]: input.value });
        emitter.emit('about-changed');
      });
      return html`<div class="setting wide"><span>${label}</span>${input}</div>`;
    };
    return [
      html`<h2>Personal context</h2>`,
      html`<p class="hint">Each source is off until you explicitly enable it. Cargo shows it as a removable chip before the first message that includes it.</p>`,
      kit.card(
        kit.toggle(
          'chatContextNotes',
          'Share selected notes',
          'Includes up to six recent local notes in a chat. Notes stay on this Mac unless this is enabled.'
        ),
        kit.toggle(
          'chatContextGithub',
          'Share my public GitHub profile',
          'Fetches the public profile and recent public repositories for this handle when a new chat needs context.'
        ),
        field('github', 'GitHub handle or profile URL', 'octocat'),
        kit.toggle(
          'chatContextLinkedin',
          'Share my LinkedIn profile summary',
          'Only the text you paste below is shared. Cargo never signs in to or scrapes LinkedIn.'
        ),
        field(
          'linkedin',
          'LinkedIn profile summary',
          'Paste the headline, experience, or details you consent to share.',
          4
        )
      )
    ];
  };

  const chatSection = [
    'Chat',
    'chat',
    () => [
      kit.card(
        setup(emitter, state),
        kit.toggle(
          'chatPage',
          'Add the current page',
          'Its text is sent with your message. You can remove it each time.'
        ),
        kit.toggle(
          'chatSearch',
          'Search the web when needed',
          'Claude searches directly. Other providers receive background research with source links, using your saved OpenAI or local FreeLLMAPI key; if neither is saved, Cargo can use Claude instead.'
        ),
        kit.toggle(
          'chatResearch',
          'Research every prompt',
          'Always run background web research before answering, even when the prompt does not clearly request current information. This can use OpenAI or your local FreeLLMAPI search provider.'
        ),
        kit.toggle(
          'chatHistory',
          'Share matching visited pages',
          'Sends up to eight matching page titles and addresses to the selected AI. Page text stays on your Mac.'
        )
      ),
      html`<h2>About you</h2>`,
      kit.card(
        ...you(),
        kit.toggle(
          'chatAbout',
          'Add this to chats',
          'Sent to whoever answers, with the first message of a chat. Kept on this computer otherwise.'
        ),
        kit.toggle('chatTodos', 'Add your to-dos', 'So chat knows what is on your list.')
      ),
      ...personalContext()
    ]
  ];

  const skillsSection = [
    'Skills',
    'slash',
    () => [
      html`<p class="hint">Prompts you can reuse. Type / in a chat or in the command bar. Import a public Claude/Agent Skill from GitHub to use its SKILL.md instructions with Cargo Chat.</p>`,
      kit.skillList()
    ]
  ];

  const profilesSection = [
    'Profiles',
    'window',
    () => [html`<p class="hint">Each profile has its own tabs, cookies and sign-ins.</p>`, kit.profiles()]
  ];

  const claudeSection = [
    'AI apps',
    'pointer',
    () => [
      kit.card(
        kit.toggle(
          'claude',
          'Let AI apps use Cargo',
          'Claude, Codex and others can read and use your tabs, with your sign-ins. Never incognito windows. You see who does, and can stop it.'
        )
      ),
      html`<h2>Connect</h2>`,
      kit.card(connect())
    ]
  ];

  const shortcutsSection = ['Shortcuts', 'key', keys];

  Object.assign(kit, { chatSection, skillsSection, profilesSection, claudeSection, shortcutsSection });
};
