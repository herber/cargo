'use strict';
// Builds the program that listens for your phone. Only a Mac needs it.
const { execFileSync } = require('child_process');
const path = require('path');
const at = file => path.join(__dirname, '../bridge', file);
if (process.platform == 'darwin')
  execFileSync('swiftc', ['-O', at('nearby.swift'), '-o', at('target/release/cargo-nearby')], {
    stdio: 'inherit'
  });
