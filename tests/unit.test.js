'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { resolve } = require('../src/utils/address');
const { search } = require('../src/utils/rank');
const { match, shortcuts } = require('../src/utils/shortcuts');
const tree = require('../src/view/chat/tree');

test('addresses open, everything else is searched for', () => {
  const url = (text, options) => (resolve(text, options) || {}).url;
  assert.equal(url('example.com'), 'https://example.com/');
  assert.equal(url('example.com/a?b=c#d'), 'https://example.com/a?b=c#d');
  assert.equal(url('http://example.com'), 'http://example.com/');
  assert.equal(url('localhost:3000/x'), 'http://localhost:3000/x');
  assert.equal(url('192.168.0.1'), 'http://192.168.0.1/');
  assert.equal(url('[::1]:80'), 'http://[::1]/');
  assert.equal(url('bücher.de'), 'https://xn--bcher-kva.de/');
  assert.equal(url('github', { expand: true }), 'https://www.github.com/');
  for (const text of [
    'trains',
    'when is it?',
    '3.14',
    '999.1.1.1',
    'a..b',
    'what is example.com',
    '1+1',
    'foo:bar',
    'user@example.com'
  ]) {
    assert.equal(resolve(text).type, 'search', text);
  }
  assert.equal(url('a&b=c', { engine: 'duckduckgo' }), 'https://duckduckgo.com/?q=a%26b%3Dc');
  assert.equal(url('@gh cargo'), 'https://github.com/search?q=cargo');
  assert.deepEqual(resolve('home.cargo'), { type: 'cargo', page: 'home' });
  assert.deepEqual(resolve('https://settings.cargo/chat'), {
    type: 'cargo',
    page: 'settings',
    section: 'chat'
  });
  assert.equal(resolve('  '), null);
});

test('dangerous addresses are never opened', () => {
  for (const text of [
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'data:text/html,x',
    'file:///etc/passwd',
    'vbscript:x',
    'chrome://settings',
    'java\nscript:alert(1)',
    'blob:https://a.com/x'
  ]) {
    const target = resolve(text);
    assert.equal(target.type, 'search', text);
    assert.match(target.url, /^https:/);
  }
});

test('ranking prefers starts of titles and words, without duplicates', () => {
  const entries = [
    { title: 'About trains', url: 'https://a.com/' },
    { title: 'Train times', url: 'https://b.com/' },
    { title: 'Restraint', url: 'https://c.com/' },
    { title: 'Train times', url: 'https://b.com/' },
    { title: 'Other', url: 'https://www.trainline.com/' }
  ];
  assert.deepEqual(
    search('train', entries).map(e => e.url),
    ['https://b.com/', 'https://www.trainline.com/', 'https://a.com/', 'https://c.com/']
  );
  assert.deepEqual(
    search('train times', entries).map(e => e.url),
    ['https://b.com/']
  );
  assert.deepEqual(search('nothing', entries), []);
  assert.equal(search('train', entries, 2).length, 2);
});

test('every documented shortcut works, on both kinds of keyboard', () => {
  const press = (key, code, mods, mac) => (match({ key, code, ...mods }, mac) || {}).id;
  assert.equal(press('t', 'KeyT', { meta: true }, true), 'tabs-create');
  assert.equal(press('t', 'KeyT', { control: true }, false), 'tabs-create');
  assert.equal(press('t', 'KeyT', { control: true }, true), undefined);
  assert.equal(press('ArrowLeft', 'ArrowLeft', { meta: true }, true), 'webview-back');
  assert.equal(press('ArrowRight', 'ArrowRight', { meta: true, shift: true }, true), 'tabs-next');
  assert.equal(press('0', 'Digit0', { meta: true }, true), 'tabs-last');
  assert.equal(press('F5', 'F5', {}, true), 'webview-reload');
  assert.equal(press('Tab', 'Tab', { control: true }, true), 'tabs-switch');
  assert.equal(press('Tab', 'Tab', { control: true }, false), 'tabs-switch');
  assert.equal(press('π', 'KeyP', { meta: true, alt: true }, true), 'page-pip');
  assert.deepEqual(match({ key: '3', code: 'Digit3', meta: true }, true), { id: 'tabs-go-to', value: 2 });
  assert.equal(press('t', 'KeyT', {}, true), undefined);
  assert.equal(new Set(shortcuts.map(s => s.id)).size, shortcuts.length);
  const mac = shortcuts.flatMap(s => s.keys);
  assert.equal(new Set(mac).size, mac.length, 'no key is used twice');
});

test('a branch only knows the messages above it', () => {
  const chat = tree.create('c');
  const say = (id, parent, thread, role) =>
    tree.add(chat, { id, parent, thread, role, text: id, content: [{ type: 'text', text: id }] });
  say('q1', null, null, 'user');
  say('a1', 'q1', null, 'assistant');
  tree.branch(chat, 't1', 'a1');
  say('q2', tree.last(chat, 't1').id, 't1', 'user');
  say('a2', 'q2', 't1', 'assistant');
  tree.branch(chat, 't2', 'q2');
  say('q3', tree.last(chat, 't2').id, 't2', 'user');
  say('a3', 'q3', 't2', 'assistant');
  say('q4', tree.last(chat, null).id, null, 'user');

  const said = id => tree.messages(chat, id).map(m => m.content[0].text);
  assert.deepEqual(said('q4'), ['q1', 'a1', 'q4']);
  assert.deepEqual(said('a2'), ['q1', 'a1', 'q2', 'a2']);
  assert.deepEqual(said('q3'), ['q1', 'a1', 'q2', 'q3']);
  assert.equal(tree.count(chat, 't1'), 4);
  assert.equal(tree.depth(chat, 't2'), 2);

  // Asking the first question differently starts from nothing.
  tree.branch(chat, 't3', 'q1', { start: null });
  assert.equal(tree.last(chat, 't3'), null);

  tree.remove(chat, 't1');
  assert.deepEqual(chat.order, ['q1', 'a1', 'q4']);
  assert.throws(() => say('x', 'gone', null, 'user'));
});

test('unanswered questions are not sent again', () => {
  const chat = tree.create('c');
  tree.add(chat, {
    id: 'q1',
    parent: null,
    thread: null,
    role: 'user',
    content: [{ type: 'text', text: 'q1' }]
  });
  tree.add(chat, { id: 'a1', parent: 'q1', thread: null, role: 'assistant', content: null });
  tree.add(chat, {
    id: 'q2',
    parent: 'a1',
    thread: null,
    role: 'user',
    content: [{ type: 'text', text: 'q2' }]
  });
  assert.deepEqual(
    tree.messages(chat, 'q2').map(m => m.content[0].text),
    ['q2']
  );
});

test('page source is colored without ever becoming HTML', () => {
  const { color } = require('../src/utils/source');
  const text =
    '<a href="x&y" onclick=\'1<2\' b>1 < 2 & "3"</a><!-- <img> --><script>if (a<b) {}</script><img src=x onerror=';
  const out = color(text);
  assert.doesNotMatch(out.replace(/<\/?span( class="[a-z]")?>/g, ''), /[<>]/);
  const plain = out
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');
  assert.equal(plain, text, 'nothing is lost');
});

test('trackers are found by address, and links are cleaned', () => {
  const { known, parse, listed, site, clean } = require('../src/utils/trackers');
  const list = parse(
    '! note\n||ads.example^\n||spy.example^$third-party\n||path.example/x^\n||some.example^$script\n||fine.example^\n@@||fine.example^\nplain.example##.ad\r\n'
  );
  assert.deepEqual([...list], ['ads.example', 'spy.example']);
  assert.ok(listed('a.b.ads.example', [list]) && listed('www.google-analytics.com', [list, known]));
  assert.ok(!listed('notads.example', [list]) && !listed('example', [list]) && !listed('localhost', [known]));
  assert.equal(site('a.b.shop.example'), 'shop.example');
  assert.equal(site('127.0.0.1'), '127.0.0.1');
  assert.equal(clean('https://a.b/c?utm_source=x&q=1&gclid=2#top'), 'https://a.b/c?q=1#top');
  assert.equal(clean('https://a.b/c?fbclid=2'), 'https://a.b/c');
  assert.equal(clean('https://a.b/c?q=utm_source'), null);
});

test('shortcuts can be changed and changed back', () => {
  const { customize, defaults } = require('../src/utils/shortcuts');
  const press = key => (match({ key, code: `Key${key.toUpperCase()}`, meta: true }, true) || {}).id;
  customize({ 'tabs-create': ['mod+j'], nonsense: ['mod+x'], 'find-open': 'broken' });
  assert.deepEqual([press('t'), press('j'), press('f')], [undefined, 'tabs-create', 'find-open']);
  customize({});
  assert.equal(press('t'), 'tabs-create');
  assert.deepEqual(defaults('tabs-create'), ['mod+t']);
});

test('the engine knows when it is out of date', () => {
  const Module = require('module');
  const load = Module._load;
  Module._load = (name, ...rest) => (name == 'electron' ? { app: {}, session: {} } : load(name, ...rest));
  const { judge } = require('../src/main/engine');
  Module._load = load;
  const tags = { latest: '45.8.2', '45-x-y': '45.8.2', '43-x-y': '43.10.1', '42-x-y': '42.11.18' };
  assert.deepEqual(judge('45.8.2', tags), { latest: '45.8.2', patch: null, supported: true });
  assert.deepEqual(judge('45.8.0', tags), { latest: '45.8.2', patch: '45.8.2', supported: true });
  assert.deepEqual(judge('43.9.12', tags), { latest: '45.8.2', patch: '43.10.1', supported: true });
  assert.equal(judge('42.11.18', tags).supported, false);
  assert.throws(() => judge('45.8.2', { latest: '<html>' }));
});

test('sync joins two computers, and only then deletes', () => {
  const { merge, collect, settings, kinds, hash } = require('../src/utils/sync');
  const mark = (url, title = url) => ({ url, title, favicon: null });
  const a = mark('https://a.example');
  const b = mark('https://b.example');
  const key = x => kinds.bookmark.key(x);
  const row = (x, deleted = false) => ({
    key: key(x),
    value: deleted ? null : { favicon: null, url: x.url, title: x.title },
    deleted
  });
  const here = (...list) => collect('bookmark', list);
  const kind = 'bookmark';

  const joined = merge({ kind, here: here(a), known: null, rows: [row(b), row(a, true)] });
  assert.deepEqual(
    joined.apply.map(x => x.key),
    [key(b)],
    'joining adds what the account has'
  );
  assert.deepEqual(
    joined.push.map(x => [x.key, x.deleted]),
    [[key(a), false]],
    'and never deletes here'
  );

  const { known } = joined;
  assert.deepEqual(
    merge({ kind, here: here(a, b), known, rows: [row(a), row(b)] }),
    { apply: [], push: [], known },
    'nothing changed, whatever the order of names'
  );
  assert.deepEqual(
    merge({ kind, here: here(b), known, rows: [] }).push,
    [{ kind, key: key(a), value: null, deleted: true }],
    'deleted here'
  );
  assert.deepEqual(
    merge({ kind, here: here(a, b), known, rows: [row(a, true)] }).apply,
    [{ key: key(a), value: null }],
    'deleted there'
  );
  const both = merge({ kind, here: here(mark(a.url, 'Mine'), b), known, rows: [row(mark(a.url, 'Theirs'))] });
  assert.equal(both.apply.length, 0);
  assert.equal(both.push[0].value.title, 'Mine', 'a change made here is not lost');

  const now = 1800000000000;
  const visit = (age, url = 'https://a.example') => ({ url, title: 'A', timestamp: now - age * 86400000 });
  const visits = collect('visit', [visit(1), visit(40)]);
  const sent = merge({ kind: 'visit', here: visits, known: null, rows: [], now });
  assert.deepEqual(
    sent.push.map(x => x.value.timestamp),
    [now - 86400000],
    'only the last month of history'
  );
  assert.equal(
    merge({
      kind: 'visit',
      here: visits,
      known: { ...sent.known, [kinds.visit.key(visit(35))]: 'x' },
      rows: [],
      now
    }).push.length,
    0,
    'old visits are forgotten, not deleted elsewhere'
  );

  const defaults = { theme: null, sleep: 120, claude: false, keys: {} };
  assert.deepEqual(
    [...settings.collect({ theme: 'dark', sleep: 120, claude: true, keys: {} }, defaults)],
    [['theme', { is: 'dark' }]]
  );
  assert.equal(settings.read('sleep', { is: 30 }, defaults), 30);
  assert.equal(settings.read('sleep', null, defaults), 120, 'back to the default');
  for (const [name, is] of [
    ['sleep', '30'],
    ['keys', null],
    ['keys', []],
    ['claude', true],
    ['unknown', 1],
    ['__proto__', {}]
  ])
    assert.equal(settings.read(name, { is }, defaults), undefined, name);
  assert.notEqual(hash('a'), hash('b'));
});

test('passkeys: codes, beacons and messages are the ones other browsers use', () => {
  const phone = require('../src/main/phone');
  // This code came from Chrome.
  const code =
    '162870791865632382552704231438327900152302540348097243854039966655366469794954476199158014113179232779520163209900691930075274801398564434658077048963842109321447142660';
  const size = { 17: 7, 3: 1, 5: 2, 8: 3, 10: 4, 13: 5, 15: 6 };
  const data = Buffer.concat(
    code.match(/.{1,17}/g).map(part => {
      const b = Buffer.alloc(8);
      b.writeBigUInt64LE(BigInt(part));
      return b.subarray(0, size[part.length]);
    })
  );
  const map = phone.decode(data);
  assert.equal(map.get(5), 'mc');
  assert.equal(phone.digits(phone.encode(map)), code);

  assert.equal(phone.relay(1), 'cable.auth.com');
  assert.equal(phone.relay(266), 'cable.wufkweyy3uaxb.com');
  assert.equal(phone.relay(255), null);

  const { secret } = phone.invite('get');
  assert.equal(phone.beacon(secret, Buffer.alloc(20)), null, 'a stranger');
  assert.equal(phone.beacon(secret, Buffer.alloc(3)), null);
  for (const bad of ['', '5903', 'bf', '1c', '8181818181818181818181818181818181818100', '0000'])
    assert.throws(() => phone.decode(Buffer.from(bad, 'hex')), undefined, bad);
});
