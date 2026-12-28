// The menus of tabs, groups and profiles, and renaming.
const html = require('xou');
const store = require('../utils/store');
const { host } = require('../../utils/address');

const COLORS = ['sky', 'mint', 'lemon', 'peach', 'rose', 'violet', 'graphite'];

module.exports = (emitter, state, strip) => {
  /*
    Menus
  */
  const profileMenu = anchor => {
    if (store.incognito) return;
    emitter.emit('popup', {
      anchor,
      items: [
        ...state.profiles().map(p => ({
          label: p.name,
          color: p.color,
          checked: p.id == state.profile,
          keep: true,
          run: () => emitter.emit('profile-switch', p.id)
        })),
        '-',
        { label: 'Manage profiles', keep: true, run: () => emitter.emit('settings-toggle', 'profiles') }
      ]
    });
  };
  emitter.on('profile-menu', profileMenu);

  const rename = (anchor, value, done) => {
    const input = html`<input class="rename" type="text" value="${value}" aria-label="Name">`;
    const finish = save => {
      if (!input.isConnected) return;
      input.onblur = null;
      input.remove();
      if (save) done(input.value.trim());
      state.changed();
    };
    input.onkeydown = ev => {
      if (ev.key == 'Enter') finish(true);
      if (ev.key == 'Escape') finish(false);
      ev.stopPropagation();
    };
    // A website takes the focus a moment after its tab was clicked. Take it back.
    const opened = Date.now();
    input.onblur = () => (Date.now() - opened < 400 ? setTimeout(() => input.focus()) : finish(true));
    const box = anchor.getBoundingClientRect();
    Object.assign(input.style, {
      left: `${box.left}px`,
      top: `${box.top}px`,
      width: `${Math.max(140, box.width)}px`,
      height: `${box.height}px`
    });
    document.body.appendChild(input);
    input.focus();
    input.select();
  };

  const renameTab = view =>
    rename(strip.nodes.get(view.id).root, view.name || view.title, name => {
      view.name = name && name != view.title ? name : null;
    });

  const toGroup = (view, group) => {
    view.pinned = false;
    view.group = group.id;
    // Keep a group's tabs next to each other.
    const mates = state.views.filter(v => v.group == group.id && v != view);
    if (mates.length) {
      state.views.splice(state.views.indexOf(view), 1);
      state.views.splice(state.views.indexOf(mates[mates.length - 1]) + 1, 0, view);
    }
    state.changed();
  };
  const newGroup = view => {
    const used = state.groups.length;
    const group = {
      id: `g${Date.now()}`,
      name: host(view.url).split('.')[0] || 'Group',
      color: COLORS[used % 6],
      collapsed: false
    };
    state.groups.push(group);
    toGroup(view, group);
    return group;
  };
  emitter.on('tabs-group', () => {
    const view = state.current();
    if (!view) return;
    if (view.group) view.group = null;
    else newGroup(view);
    state.groups = state.groups.filter(g => state.views.some(v => v.group == g.id));
    state.changed();
  });
  emitter.on('tabs-group-drop', ({ id, target }) => {
    const view = state.find(id);
    const to = state.find(target);
    if (!view || !to || view == to || view.profile != to.profile) return;
    const group = state.groups.find(g => g.id == to.group) || newGroup(to);
    toGroup(view, group);
    // A Shift-drop means “put this with that tab”, so keep it adjacent even
    // when the group already has other members.
    state.views.splice(state.views.indexOf(view), 1);
    state.views.splice(state.views.indexOf(to) + 1, 0, view);
    state.changed();
  });
  emitter.on('tabs-ai-apply', plan => {
    if (!plan || typeof plan != 'object') return;
    let changed = 0;
    const current = state.profile;
    for (const item of Array.isArray(plan.renames) ? plan.renames : []) {
      const view = state.find(item.id);
      const name = String(item.name || '')
        .trim()
        .slice(0, 120);
      if (!view || view.profile != current || !name) continue;
      view.name = name == view.title ? null : name;
      changed++;
    }
    for (const idea of Array.isArray(plan.groups) ? plan.groups : []) {
      const members = [...new Set(idea.tabs || [])]
        .map(id => state.find(id))
        .filter(view => view && view.profile == current && !view.page);
      const name = String(idea.name || '')
        .trim()
        .slice(0, 60);
      if (members.length < 2 || !name) continue;
      const group = {
        id: `g${Date.now()}${state.groups.length}`,
        name,
        color: COLORS[state.groups.length % 6],
        collapsed: false
      };
      state.groups.push(group);
      for (const view of members) {
        view.pinned = false;
        view.group = group.id;
      }
      changed += members.length;
    }
    state.groups = state.groups.filter(group => state.views.some(view => view.group == group.id));
    if (!changed)
      return emitter.emit('toast', { text: 'Those tab suggestions no longer match this profile.' });
    state.changed();
    emitter.emit('toast', { text: `Applied ${changed} tab change${changed == 1 ? '' : 's'}` });
  });

  const tabMenu = (view, x, y) => {
    const site = host(view.url);
    emitter.emit('popup', {
      x,
      y,
      items: [
        { label: view.pinned ? 'Unpin' : 'Pin', run: () => emitter.emit('tabs-pin', view.id) },
        { label: 'Rename', keep: true, run: () => renameTab(view) },
        { label: 'Organize tabs with AI', keep: true, run: () => emitter.emit('chat-organize-tabs') },
        { label: 'Duplicate', run: () => emitter.emit('tabs-create', view.url) },
        view.split
          ? { label: 'Separate from split', run: () => emitter.emit('split-remove', view.id) }
          : {
              label: 'Open in split view',
              disabled: view.id == state.active,
              run: () => emitter.emit('split-tab', view.id)
            },
        '-',
        { label: 'New group with this tab', run: () => newGroup(view) },
        ...state.groups
          .filter(
            g => g.id != view.group && state.views.some(v => v.group == g.id && v.profile == view.profile)
          )
          .map(g => ({ label: `Move to ${g.name}`, color: g.color, run: () => toGroup(view, g) })),
        view.group
          ? {
              label: 'Remove from group',
              run: () => {
                view.group = null;
                state.changed();
              }
            }
          : null,
        '-',
        { label: view.muted ? 'Unmute tab' : 'Mute tab', run: () => emitter.emit('tabs-mute', view.id) },
        site && !view.page
          ? {
              label: `${state.siteMuted(view) ? 'Unmute' : 'Mute'} ${site}`,
              run: () => emitter.emit('site-mute', view.id)
            }
          : null,
        '-',
        { label: 'Close', run: () => emitter.emit('webview-remove', view.id) },
        {
          label: 'Close other tabs',
          run: () =>
            state
              .shown()
              .filter(v => v != view && !v.pinned)
              .forEach(v => emitter.emit('webview-remove', v.id))
        }
      ]
    });
  };

  const groupMenu = (group, x, y) =>
    emitter.emit('popup', {
      x,
      y,
      items: [
        {
          label: 'Rename group',
          keep: true,
          run: () =>
            rename(
              [...strip.element.querySelectorAll('.group')].find(n => n.title == group.name),
              group.name,
              name => {
                group.name = name || group.name;
              }
            )
        },
        { label: 'Ask about this group', keep: true, run: () => emitter.emit('chat-attach-group', group.id) },
        '-',
        ...COLORS.map(color => ({
          label: color[0].toUpperCase() + color.slice(1),
          color,
          checked: group.color == color,
          run: () => {
            group.color = color;
            state.changed();
          }
        })),
        '-',
        {
          label: 'Ungroup',
          run: () => {
            state.views.forEach(v => {
              if (v.group == group.id) v.group = null;
            });
            state.changed();
          }
        },
        {
          label: 'Close group',
          run: () =>
            state.views.filter(v => v.group == group.id).forEach(v => emitter.emit('webview-remove', v.id))
        }
      ]
    });

  Object.assign(strip, { profileMenu, renameTab, tabMenu, groupMenu });
};
