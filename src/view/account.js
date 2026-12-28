// Signing up, signing in and what your account keeps. Used by Settings and by
// the setup.
const html = require('xou');
const { controls, row } = require('./controls');
const { colors } = require('./theme');

const field = (type, label, name, value = '') => {
  const el = html`<input type="${type}" class="field" placeholder="${label}" aria-label="${label}" autocomplete="${name}" spellcheck="false">`;
  el.value = value;
  return el;
};
const ago = time => {
  const minutes = Math.round((Date.now() - time) / 60000);
  return minutes < 1
    ? 'just now'
    : minutes < 60
      ? `${minutes} min ago`
      : new Date(time).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
};

module.exports = (emitter, state, { short = false } = {}) => {
  const { account } = state;
  const { call } = account;
  const { toggle } = controls(emitter, state);
  const box = html`<div class="account"></div>`;
  let view = 'enter';
  let typed = '';
  let shown = null;

  const note = html`<p class="hint" role="status"></p>`;
  const say = (text = '', bad = false) => {
    note.textContent = text;
    note.classList.toggle('bad', bad);
  };
  // Runs one thing at a time, and says so when it fails.
  const act = (button, fn) => async ev => {
    if (ev) ev.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    say();
    try {
      await fn();
    } catch (err) {
      say(err.message, true);
    }
    button.disabled = false;
  };
  const button = (label, fn, kind = '') => {
    const el = html`<button type="button" class="btn ${kind}">${label}</button>`;
    el.addEventListener('click', act(el, fn));
    return el;
  };
  const form = (label, fields, fn, ...more) => {
    const send = html`<button type="submit" class="btn primary">${label}</button>`;
    const el = html`<form class="account-form">${fields}<div class="choices">${send}${more}</div></form>`;
    el.addEventListener('submit', act(send, fn));
    return el;
  };
  const go = to => {
    view = to;
    say();
    draw();
    const first = box.querySelector('input, .btn');
    if (first) first.focus();
  };

  // Shown once, right after it was made. Nobody can look it up later.
  let code = '';
  const once = got => {
    code = got;
    say();
    draw();
  };
  const keep = () => html`<div class="card padded"><b>Your recovery code</b><p class="code">${code}</p>
    <p class="hint">Write it down or put it in your password manager. It is the only way back in if you forget your password, and it is not shown again.</p>
    <div class="choices">${button('Copy', async () => {
      await navigator.clipboard.writeText(code);
      say('Copied.');
    })}${button('I kept it', async () => once(''), 'primary')}</div></div>`;

  const views = {
    enter: () => {
      const email = field('email', 'Email', 'email', typed);
      const password = field('password', 'Password', 'current-password');
      return [
        form(
          'Sign in',
          [email, password],
          async () => {
            typed = email.value;
            await call('enter', { email: typed, password: password.value });
          },
          button('Create an account', async () => {
            typed = email.value;
            go('create');
          }),
          button('Forgot password', async () => {
            typed = email.value;
            go('forgot');
          })
        )
      ];
    },
    create: () => {
      const name = field('text', 'Name', 'name');
      const email = field('email', 'Email', 'email', typed);
      const password = field('password', 'Password, 10 characters or more', 'new-password');
      return [
        form(
          'Create account',
          [name, email, password],
          async () => {
            typed = email.value;
            once((await call('create', { name: name.value, email: typed, password: password.value })).code);
          },
          button('I have one', async () => {
            typed = email.value;
            go('enter');
          })
        )
      ];
    },
    forgot: () => {
      const email = field('email', 'Email', 'email', typed);
      const recovery = field('text', 'Recovery code', 'off');
      const next = field('password', 'New password', 'new-password');
      return [
        form(
          'Save and sign in',
          [email, recovery, next],
          async () => {
            typed = email.value;
            once((await call('recover', { email: typed, code: recovery.value, next: next.value })).code);
          },
          button('Back', async () => {
            typed = email.value;
            go('enter');
          })
        )
      ];
    }
  };

  const inside = () => {
    const { user } = account;
    const name = html`<input type="text" class="field" aria-label="Your name" maxlength="80">`;
    name.value = user.name;
    const change = more =>
      call('profile', { name: name.value, color: user.color, ...more }).then(
        () => say(),
        err => say(err.message, true)
      );
    name.addEventListener('change', () => change());
    const face = html`<span class="face swatch ${user.color}" aria-hidden="true">${(user.name || user.email).trim().charAt(0).toUpperCase()}</span>`;
    const tints = html`<div class="swatches" role="group" aria-label="Your color">${Object.keys(colors).map(c => html`<button class="swatch ${c} ${c == user.color ? 'on' : ''}" title="${c}" aria-label="${c}" onclick=${() => change({ color: c })}></button>`)}</div>`;
    const status = html`<small></small>`;
    const again = html`<button class="btn" onclick=${() => account.run()}>Sync now</button>`;
    const follow = () => {
      status.textContent =
        account.error ||
        (account.busy ? 'Working' : account.at ? `Up to date, ${ago(account.at)}` : 'Not yet');
      again.disabled = account.busy;
    };
    follow();
    box.follow = follow;
    const card = html`<div class="card">
      <div class="setting"><div class="who">${face}<div><span>${name}</span><small>${user.email}</small></div></div>${tints}</div>
      <div class="setting"><div><span>In step with your account</span>${status}</div>${again}</div>
    </div>`;
    if (short) return [...(code ? [keep()] : []), card, note];

    const others = html`<div class="card"></div>`;
    const look = () =>
      call('others', { device: account.id() })
        .then(list => {
          others.replaceChildren(
            ...list.map(d => {
              const links = d.tabs.filter(t => t && /^https?:/.test(t.url));
              return html`<details class="setting"><summary><span>${d.name}</span><small>${links.length} tab${links.length == 1 ? '' : 's'}, ${ago(Date.parse(d.changed_at))}</small></summary>
          ${links.map(t => html`<button class="other-tab" title="${t.url}" onclick=${() => emitter.emit('tabs-open', { url: t.url })}>${t.title || t.url}</button>`)}</details>`;
            })
          );
          if (!list.length)
            others.replaceChildren(
              row('None yet', 'Turn on open tabs on your other computers.', html`<span></span>`)
            );
        })
        .catch(err => others.replaceChildren(row('Not available', err.message, html`<span></span>`)));
    look();

    const current = field('password', 'Current password', 'current-password');
    const next = field('password', 'New password', 'new-password');
    const sure = (label, warning, fn) => {
      const place = html`<span class="choices"></span>`;
      const reset = () => place.replaceChildren(html`<button class="btn" onclick=${ask}>${label}</button>`);
      const ask = () => {
        const yes = button(
          label,
          async () => {
            await fn();
            reset();
          },
          'danger'
        );
        place.replaceChildren(html`<button class="btn" onclick=${reset}>Cancel</button>`, yes);
        say(warning);
        yes.focus();
      };
      reset();
      return place;
    };
    // Asks for the password first, for what a passer-by should not be able to do.
    const proof = (label, text, kind, fn) => {
      const password = field('password', 'Your password', 'current-password');
      const el = form(label, [html`<p class="hint">${text}</p>`, password], () => fn(password.value));
      if (kind) el.querySelector('.primary').classList.replace('primary', kind);
      const place = html`<div class="padded">${el}</div>`;
      place.hidden = true;
      return {
        place,
        open: async () => {
          place.hidden = !place.hidden;
          if (!place.hidden) password.focus();
        }
      };
    };
    const renew = proof('Make a new code', 'The old one stops working.', '', async password =>
      once((await call('code', { password })).code)
    );
    const last = proof(
      'Delete for good',
      'Your account and everything in it will be gone for good.',
      'danger',
      password => call('close', { password })
    );
    return [
      ...(code ? [keep()] : []),
      card,
      html`<h2>Keep in your account</h2>`,
      html`<div class="card">${toggle('syncBookmarks', 'Bookmarks', '')}${toggle('syncSettings', 'Settings', 'How Cargo looks and behaves, and your shortcuts.')}${toggle('syncSkills', 'Skills', '')}
        ${toggle('syncHistory', 'History', 'The last 30 days. Off if history is cleared when Cargo closes.')}${toggle('syncTabs', 'Open tabs', 'So you can go on reading on another computer.')}</div>`,
      html`<p class="hint">API keys, cookies, chats and incognito windows never leave this computer. The rest is not end-to-end encrypted: whoever runs the server behind your account could read it.</p>`,
      html`<h2>Tabs on your other computers</h2>`,
      others,
      html`<h2>Password</h2>`,
      form('Change password', [current, next], async () => {
        await call('password', { current: current.value, next: next.value });
        current.value = next.value = '';
        say('Changed. Your other computers have to sign in again.');
      }),
      html`<div class="card">${row('Recovery code', 'Lets you in if you forget your password.', button('New code', renew.open))}${renew.place}</div>`,
      html`<h2>Leaving</h2>`,
      html`<div class="card">
        ${row(
          'Sign out',
          'Everything on this computer stays.',
          button('Sign out', () => call('leave', { device: account.id() }))
        )}
        ${row(
          'Empty the account',
          'Removes what is synced, and stops syncing here.',
          sure(
            'Empty',
            'Bookmarks, settings, skills, history and tabs in your account will be deleted. Your computers keep their own copies.',
            async () => {
              for (const key of ['syncBookmarks', 'syncSettings', 'syncSkills', 'syncHistory', 'syncTabs'])
                state.set(key, false);
              await call('wipe');
              say('Your account is empty.');
            }
          )
        )}
        ${row('Delete the account', 'Everything in it, for good. This computer keeps its own copy.', button('Delete', last.open))}
        ${last.place}
      </div>`,
      note
    ];
  };

  const draw = () => {
    box.follow = null;
    shown = account.user && JSON.stringify(account.user);
    if (!account.possible)
      return box.replaceChildren(
        html`<p class="hint">Accounts are not set up in this copy of Cargo. See supabase/README.md.</p>`
      );
    box.replaceChildren(
      ...(account.user
        ? inside()
        : [
            ...(short
              ? []
              : [
                  html`<p class="hint">Optional. An account keeps your bookmarks, settings and skills the same on all your computers.</p>`
                ]),
            html`<div class="card padded">${views[view]()}${note}</div>`
          ])
    );
  };
  const changed = () => {
    if (!box.isConnected) return emitter.off('account', changed);
    if ((account.user && JSON.stringify(account.user)) != shown) {
      if (!account.user) {
        view = 'enter';
        code = '';
      }
      say();
      draw();
    } else if (box.follow) box.follow();
  };
  emitter.on('account', changed);
  draw();
  return box;
};
