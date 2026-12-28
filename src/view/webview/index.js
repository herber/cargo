// Tabs and the websites in them.
const parts = [
  require('./show'),
  require('./element'),
  require('./sound'),
  require('./list'),
  require('./split'),
  require('./actions'),
  require('./go'),
  require('./session')
];

module.exports = (emitter, state) => {
  const tabs = {}; // what the parts share
  for (const part of parts) part(emitter, state, tabs);
};
module.exports.web = require('./common').web;
