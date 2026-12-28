'use strict';
// Installs Chrome and Firefox extensions and runs them in every profile, but
// never in incognito windows. Nothing here loads until there is an extension.
const { own } = require('./catalog');
const { attach, track, select, ready } = require('./runner');
const { sources, install, remove, toggle } = require('./shop');
const { develop, reload, inspect } = require('./folders');
const { update, start } = require('./updates');
const { show, press, options, menuItems } = require('./buttons');

module.exports = {
  own,
  attach,
  track,
  select,
  ready,
  sources,
  install,
  remove,
  toggle,
  develop,
  reload,
  inspect,
  update,
  start,
  show,
  press,
  options,
  menuItems
};
