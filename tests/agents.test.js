'use strict';
// Connecting AI apps, in a home folder of its own with stand-ins for them.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test(
  'AI apps are told about Cargo, and what they had stays',
  { skip: process.platform == 'win32' },
  async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cargo-agents-'));
    const before = { ...process.env };
    const bin = path.join(home, '.local/bin');
    fs.mkdirSync(bin, { recursive: true });
    Object.assign(process.env, { HOME: home, PATH: `${bin}:/usr/bin:/bin` });
    delete process.env.CODEX_HOME;
    delete process.env.XDG_CONFIG_HOME;
    try {
      const { state, connect } = require('../src/main/claude/connect');
      const bridge = '/Apps/My Cargo/cargo-mcp';
      fs.writeFileSync(
        path.join(bin, 'claude'),
        `#!/bin/sh\necho "$*" >> "$HOME/said"\n[ "$2" = remove ] && exit 1\necho "{\\"command\\": \\"$7\\"}" > "$HOME/.claude.json"\n`,
        { mode: 0o755 }
      );
      assert.equal(state(bridge).claude, 'ready');
      assert.equal(state(bridge).harness, 'missing');
      await connect('claude', bridge);
      assert.equal(state(bridge).claude, 'connected');
      assert.match(
        fs.readFileSync(path.join(home, 'said'), 'utf8'),
        /mcp add --scope user cargo -- \/Apps\/My Cargo\/cargo-mcp/
      );
      await assert.rejects(connect('harness', bridge), /not installed/);
      await assert.rejects(connect('constructor', bridge), /Unknown/);

      const file = path.join(home, '.dsh/profiles/desktop/cordis.patch.yml');
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const mine = '# Mine\n- id: ui-chat\n  config:\n    transcriptView: detailed';
      fs.writeFileSync(file, mine);
      await connect('harness', '/old/cargo-mcp');
      assert.equal(state(bridge).harness, 'ready', 'an old place is not this one');
      await connect('harness', bridge);
      assert.equal(state(bridge).harness, 'connected');
      const text = fs.readFileSync(file, 'utf8');
      assert.ok(text.startsWith(`${mine}\n- insert:\n    - id: mcp-server-cargo\n`));
      assert.equal(text.split('mcp-server-cargo').length, 2, 'only once');
      assert.ok(text.endsWith(`command: "${bridge}"\n`));
      fs.writeFileSync(file, '# Nothing yet\n[]\n');
      await connect('harness', bridge);
      assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /^\[\]/m);
      fs.writeFileSync(file, 'something: else\n');
      await assert.rejects(connect('harness', bridge), /cannot read/);
      assert.equal(fs.readFileSync(file, 'utf8'), 'something: else\n');
    } finally {
      process.env = before;
      fs.rmSync(home, { recursive: true, force: true });
    }
  }
);
