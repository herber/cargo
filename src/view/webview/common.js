// What counts as a website, and what as a page of Cargo.
const { resolve } = require('../../utils/address');

const HOME = 'https://home.cargo/';
const web = url => /^https?:\/\//i.test(url || '');
const cargoPage = url => {
  const target = resolve(url);
  return target && target.type == 'cargo' ? target : null;
};
module.exports = { HOME, web, cargoPage };
