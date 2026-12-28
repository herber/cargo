'use strict';
// Tells Claude Code, Codex, OpenCode and DeepSeek Harness about Cargo, the way
// each of them wants to hear it.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const home = (...parts) => path.join(os.homedir(), ...parts);

// Apps started from the Dock do not get the PATH of your terminal.
const places = () => [
  ...(process.env.PATH || '').split(path.delimiter),
  '/opt/homebrew/bin',
  '/usr/local/bin',
  home('.local/bin'),
  home('.claude/local'),
  home('.opencode/bin'),
  home('.bun/bin'),
  home('.npm-global/bin')
];
const find = (name, ...more) =>
  [...places().map(p => path.isAbsolute(p) && path.join(p, name)), ...more].find(file => {
    try {
      fs.accessSync(file, fs.constants.X_OK);
      return fs.statSync(file).isFile();
    } catch (err) {
      return false;
    }
  });
const read = file => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (err) {
    return '';
  }
};

const run = (program, args) =>
  new Promise((resolve, reject) =>
    execFile(
      program,
      args,
      { timeout: 30000, cwd: os.homedir(), env: { ...process.env, PATH: places().join(path.delimiter) } },
      (err, out, problem) =>
        err ? reject(new Error((problem || out || err.message).trim().slice(0, 300))) : resolve(out)
    )
  );

const HARNESS = home('.dsh/profiles/desktop/cordis.patch.yml');
const ROW = 'mcp-server-cargo';

// A list of changes in YAML, which people edit as well: the rest stays as it is.
const harness = async program => {
  const text = read(HARNESS);
  const block = [
    '- insert:',
    `    - id: ${ROW}`,
    '      name: "@deepseek-ai/dsh-mcp-manager/server"',
    '      config:',
    '        serverName: cargo',
    '        transport: stdio',
    `        command: ${JSON.stringify(program)}`,
    ''
  ].join('\n');
  let next;
  if (text.includes(`id: ${ROW}`)) {
    next = text.replace(
      new RegExp(`(id: ${ROW}\\n(?: +.*\\n)*? +command: ).*`),
      (all, before) => before + JSON.stringify(program)
    );
  } else {
    const lines = text.split('\n').filter(l => l.trim() && !l.trim().startsWith('#'));
    const empty = lines.length == 0 || (lines.length == 1 && lines[0].trim() == '[]');
    if (!empty && !lines[0].startsWith('- ')) throw new Error(`Cargo cannot read ${HARNESS}.`);
    const kept = empty ? text.replace(/^\[\]\s*$/m, '') : text;
    next = `${kept}${kept && !kept.endsWith('\n') ? '\n' : ''}${block}`;
  }
  if (!next.includes(JSON.stringify(program))) throw new Error(`Cargo cannot change ${HARNESS}.`);
  if (text) fs.writeFileSync(`${HARNESS}.before-cargo`, text, { mode: 0o600 });
  fs.writeFileSync(`${HARNESS}.new`, next, { mode: 0o600 });
  fs.renameSync(`${HARNESS}.new`, HARNESS);
};

// `keeps` is the file an app remembers its servers in. It is only read.
const again = async (program, args, name) => {
  await run(program, ['mcp', 'remove', ...args, name]).catch(() => {}); // it was not there
};
const apps = {
  claude: {
    program: () => find('claude'),
    keeps: () => home('.claude.json'),
    async connect(program, bridge) {
      await again(program, ['--scope', 'user'], 'cargo');
      await run(program, ['mcp', 'add', '--scope', 'user', 'cargo', '--', bridge]);
    }
  },
  codex: {
    program: () => find('codex', '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex'),
    keeps: () => path.join(process.env.CODEX_HOME || home('.codex'), 'config.toml'),
    async connect(program, bridge) {
      await again(program, [], 'cargo');
      await run(program, ['mcp', 'add', 'cargo', '--', bridge]);
    }
  },
  opencode: {
    program: () => find('opencode'),
    keeps: () => path.join(process.env.XDG_CONFIG_HOME || home('.config'), 'opencode', 'opencode.json'),
    connect: (program, bridge) => run(program, ['mcp', 'add', '--global', 'cargo', '--', bridge])
  },
  harness: {
    program: () => fs.existsSync(path.dirname(HARNESS)) && HARNESS,
    keeps: () => HARNESS,
    connect: (program, bridge) => harness(bridge)
  }
};

const state = bridge =>
  Object.fromEntries(
    Object.entries(apps).map(([id, app]) => [
      id,
      !app.program() ? 'missing' : read(app.keeps()).includes(JSON.stringify(bridge)) ? 'connected' : 'ready'
    ])
  );

const connect = async (id, bridge) => {
  if (!Object.hasOwn(apps, id)) throw new Error('Unknown app');
  const program = apps[id].program();
  if (!program) throw new Error('It is not installed on this computer.');
  await apps[id].connect(program, bridge);
  if (state(bridge)[id] != 'connected') throw new Error('It did not keep the connection.');
};

module.exports = { state, connect };
