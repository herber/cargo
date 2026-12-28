'use strict';
const importer = require('../skill-import');

module.exports = bus => {
  bus.handle('skill-import', (ev, address) => importer.get(address));
};
