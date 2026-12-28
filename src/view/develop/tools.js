// Overlays, colors, pictures and extensions you are writing.
const { api } = require('./inspector');

module.exports = (emitter, state, kit) => {
  /*
    Tools on the page
  */
  const overlay = name =>
    kit.page(async (view, id) => {
      const on = await api.invoke('dev-overlay', id, name);
      if (name == 'measure' && on) {
        view.webview.focus();
        kit.toast('Drag to measure. Escape ends it.');
      }
    });
  emitter.on('dev-rulers', overlay('rulers'));
  emitter.on('dev-measure', overlay('measure'));
  emitter.on('dev-outline', overlay('outline'));

  emitter.on('dev-color', async () => {
    const found = await api.invoke('dev-color').catch(kit.failed);
    if (!found) return;
    api.send('copy', found);
    kit.toast(`${found} copied`);
  });
  emitter.on(
    'dev-picture',
    kit.page(async (view, id) => {
      if (await api.invoke('dev-picture', id, view.title)) kit.toast('Picture saved');
    })
  );
  emitter.on(
    'dev-source',
    kit.page(async (view, id) => {
      const text = await api.invoke('dev-source', id);
      emitter.emit('tabs-page', {
        page: 'source',
        title: `Source of ${view.title}`,
        url: `view-source:${view.url}`,
        data: { text }
      });
    })
  );
  emitter.on('dev-cargo', () => api.invoke('dev-cargo').catch(kit.failed));

  emitter.on('extension-develop', async () => {
    try {
      const name = await api.invoke('extension-develop');
      if (name) {
        kit.toast(`${name} is running`);
        emitter.emit('extensions-toggle');
      }
    } catch (err) {
      kit.failed(err);
    }
  });
};
