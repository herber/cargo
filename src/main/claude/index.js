'use strict';
// Lets Claude, Codex and other agents use the browser, when you turned that on.
// They start the small program in bridge/, which passes calls on to the socket.
module.exports = require('./server');
