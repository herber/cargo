'use strict';
// Everything Cargo's interface may ask the main process.
const parts = [
  require('./bus'),
  require('./chat'),
  require('./window'),
  require('./page'),
  require('./studio'),
  require('./skills'),
  require('./develop'),
  require('./data'),
  require('./extensions')
];

module.exports = () => {
  const bus = {}; // what the parts share
  for (const part of parts) part(bus);
};
