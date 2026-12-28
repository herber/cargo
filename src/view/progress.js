const nprogress = require('nprogress');

module.exports = (emitter, state) => {
  nprogress.configure({ showSpinner: false, parent: '#stage', trickleSpeed: 300 });

  // The bar belongs to the tab you are looking at, not to whichever loaded last.
  const update = () => {
    const view = state.current();
    if (view && view.loading) nprogress.start();
    else if (nprogress.isStarted()) nprogress.done();
  };

  emitter.on('progress-start', update);
  emitter.on('progress-stop', update);
  emitter.on('view-changed', update);
};
