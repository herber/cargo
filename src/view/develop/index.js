// The Develop menu, the docked inspector and device mode. All of it belongs to
// the tab it was opened on.
require('./source');

const parts = [require('./inspector'), require('./simulate'), require('./tools'), require('./menu')];

module.exports = (emitter, state) => {
  const kit = {}; // what the parts share
  for (const part of parts) part(emitter, state, kit);
};
