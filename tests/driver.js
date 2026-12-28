'use strict';
// Drives a real Cargo window over the Chrome DevTools Protocol, without any
// test dependencies. Always uses its own throwaway profile directory.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..');
// Machines in the cloud are slower, and only a real hang should fail there.
const PATIENCE = process.env.CI ? 3 : 1;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

class Target {
  constructor(info) {
    this.info = info;
    this.next = 0;
    this.pending = {};
    this.logs = [];
  }

  async open() {
    this.ws = new WebSocket(this.info.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      this.ws.onopen = resolve;
      this.ws.onerror = reject;
    });
    this.ws.onmessage = event => {
      const message = JSON.parse(event.data);
      if (message.id) {
        if (!this.pending[message.id]) return;
        const { resolve, reject } = this.pending[message.id];
        delete this.pending[message.id];
        message.error ? reject(new Error(message.error.message)) : resolve(message.result);
      } else if (message.method == 'Runtime.exceptionThrown') {
        const d = message.params.exceptionDetails;
        this.logs.push((d.exception && d.exception.description) || d.text);
      }
    };
    // A page that goes away never answers, so stop waiting for it.
    this.ws.onclose = () => {
      for (const { reject } of Object.values(this.pending)) reject(new Error('The page is gone'));
      this.pending = {};
    };
    await this.send('Runtime.enable');
    return this;
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++this.next;
      const timer = setTimeout(() => {
        delete this.pending[id];
        reject(new Error(`No answer to ${method} ${params.expression || ''}`));
      }, 8000);
      const done = f => value => {
        clearTimeout(timer);
        f(value);
      };
      this.pending[id] = { resolve: done(resolve), reject: done(reject) };
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const r = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true
    });
    if (r.exceptionDetails)
      throw new Error((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text);
    return r.result.value;
  }

  async until(expression, label = expression, ms = 10000) {
    const end = Date.now() + ms * PATIENCE;
    for (;;) {
      const value = await this.eval(expression).catch(() => false);
      if (value) return value;
      if (Date.now() > end) {
        const seen = await this.eval('document.body.innerText.slice(-600)').catch(err => err.message);
        throw new Error(`Timed out waiting for: ${label}\nOn screen: ${seen}`);
      }
      await sleep(25);
    }
  }

  async shot(file) {
    const { data } = await this.send('Page.captureScreenshot');
    fs.writeFileSync(file, Buffer.from(data, 'base64'));
  }

  close() {
    this.ws.close();
  }
}

async function launch({ dir = root, env = {}, profile, binary, args = [] } = {}) {
  const own = !profile;
  profile = profile || fs.mkdtempSync(path.join(os.tmpdir(), 'cargo-test-'));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const inspect = port + 20000;
  // Never let a test reach a real account.
  const clean = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !/^(ANTHROPIC|CLAUDE)/.test(k))
  );
  const started = Date.now();
  const child = spawn(
    binary || require('electron'),
    [
      ...(binary ? [] : [dir]),
      `--user-data-dir=${profile}`,
      `--remote-debugging-port=${port}`,
      '--use-mock-keychain',
      ...(binary ? [] : [`--inspect=${inspect}`]),
      ...args
    ],
    {
      env: {
        ...clean,
        ELECTRON_IS_DEV: '0',
        CARGO_OFFLINE: '1',
        CARGO_NEARBY: path.join(root, 'tests/nearby.sh'),
        ...env
      },
      stdio: ['ignore', 'pipe', 'pipe']
    }
  );
  const end = () => child.kill('SIGKILL');
  process.once('exit', end);
  child.once('exit', () => process.off('exit', end));
  let output = '';
  child.stdout.on('data', d => {
    output += d;
  });
  child.stderr.on('data', d => {
    output += d;
  });

  const list = async () => (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = async (match, ms = 15000) => {
    const end = Date.now() + ms * PATIENCE;
    for (;;) {
      const found = (await list().catch(() => [])).find(match);
      if (found) return new Target(found).open();
      if (Date.now() > end) throw new Error(`No matching window.\n${output}`);
      await sleep(15);
    }
  };

  // Runs code in the main process, or presses a key the way the system does, in the interface ('window') or in a
  // website ('webview'). Keys sent over the protocol skip the main process.
  let main;
  const inMain = async code => {
    if (!main) {
      main = await new Target(
        (await (await fetch(`http://127.0.0.1:${inspect}/json/list`)).json())[0]
      ).open();
      await main.eval(
        `globalThis.electron = process.getBuiltinModule('module').createRequire(process.cwd() + '/x.js')('electron'); 1`
      );
    }
    return main.eval(code);
  };
  const press = async (where, keyCode, modifiers = []) => {
    for (const type of ['keyDown', 'keyUp']) {
      await inMain(
        `electron.webContents.getAllWebContents().find(c => c.getType() == '${where}').sendInputEvent(${JSON.stringify({ type, keyCode, modifiers })}); 1`
      );
    }
  };

  return {
    press,
    inMain,
    child,
    profile,
    started,
    list,
    target,
    output: () => output,
    ui: () => target(t => t.type == 'page' && t.url.includes('/src/index.html')),
    async quit() {
      if (main) main.close();
      const gone = new Promise(resolve => child.once('exit', resolve));
      if (child.exitCode === null) {
        child.kill();
        await Promise.race([gone, sleep(4000).then(() => child.kill('SIGKILL'))]);
      }
      if (own) fs.rmSync(profile, { recursive: true, force: true });
    }
  };
}

module.exports = { launch, sleep, Target };
