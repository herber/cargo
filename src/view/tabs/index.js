// The tabs, on top or in a sidebar.
const parts = [require('./strip'), require('./drag'), require('./menus'), require('./width')];

module.exports = (emitter, state) => {
  const strip = {}; // what the parts share
  for (const part of parts) part(emitter, state, strip);
};
