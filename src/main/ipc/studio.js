'use strict';
const studio = require('../studio');

module.exports = bus => {
  bus.handle('studio-ppt', async (ev, deck) => {
    const output = await studio.presentation(deck);
    return bus.save(ev, output.name, output.data);
  });
};
