// Up to four pages side by side.

module.exports = (emitter, state, tabs) => {
  const tidySplits = () => {
    for (const view of state.views) {
      if (view.split && state.views.filter(v => v.split == view.split).length < 2) view.split = null;
    }
  };

  const splitWith = (src, existing) => {
    const view = state.current();
    if (!view || existing == view) return;
    if (view.split && tabs.visible().length >= 4)
      return emitter.emit('toast', { text: 'A split holds up to four pages.' });
    view.split = view.split || `s${Date.now()}`;
    if (existing) {
      existing.split = view.split;
      existing.group = view.group;
      existing.pinned = view.pinned;
      state.views.splice(state.views.indexOf(existing), 1);
      state.views.splice(state.views.indexOf(view) + 1, 0, existing);
      tidySplits();
      tabs.activate(existing.id);
    } else {
      tabs.create(src, { split: view.split, group: view.group, pinned: view.pinned });
    }
  };

  emitter.on('split-add', () => splitWith());
  emitter.on('split-tab', id => splitWith(null, state.find(id)));
  emitter.on('split-remove', id => {
    const view = state.find(id || state.active);
    if (!view) return;
    view.split = null;
    tidySplits();
    tabs.layout();
    state.changed();
  });

  Object.assign(tabs, { tidySplits, splitWith });
};
