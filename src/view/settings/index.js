// Settings is a page of its own, with a list of sections beside it.
const parts = [
  require('./kit'),
  require('./lists'),
  require('./privacy'),
  require('./look'),
  require('./browser'),
  require('./chat'),
  require('./page')
];

module.exports = (emitter, state) => {
  const kit = {}; // what the parts share
  for (const part of parts) part(emitter, state, kit);
};
