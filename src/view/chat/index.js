// Chat with Claude and others, drawn as threads.
const parts = [
  require('./panel'),
  require('./message'),
  require('./threads'),
  require('./you'),
  require('./attach'),
  require('./send'),
  require('./composer'),
  require('./list'),
  require('./todos')
];

module.exports = (emitter, state) => {
  const ui = {}; // what the parts share
  for (const part of parts) part(emitter, state, ui);
};
