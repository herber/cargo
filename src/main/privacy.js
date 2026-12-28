'use strict';
// Keeps trackers away and connections private. What to do comes from Settings;
// see utils/trackers.js for what counts as a tracker.
const fs = require('fs');
const path = require('path');
const { app, session, webContents } = require('electron');
const { known, parse, listed, site, clean } = require('../utils/trackers');

const WEEK = 7 * 86400000;
const sources = {
  trackers: 'https://easylist.to/easylist/easyprivacy.txt',
  ads: 'https://easylist.to/easylist/easylist.txt'
};
const servers = {
  cloudflare: 'https://cloudflare-dns.com/dns-query',
  quad9: 'https://dns.quad9.net/dns-query',
  mullvad: 'https://dns.mullvad.net/dns-query'
};

const sessions = new Set();
const lists = { trackers: new Set(), ads: new Set() };
const seen = new Map(); // contents id -> { url, blocked: Map(host -> times) }
const plain = new Set(); // hosts you chose to visit without encryption
let prefs = { block: 'off', unblocked: [] };
let others = []; // names of extensions that watch the network themselves

const parts = url => {
  try {
    return new URL(url);
  } catch (err) {
    return null;
  }
};
const local = host =>
  host == 'localhost' ||
  host.endsWith('.localhost') ||
  !host.includes('.') ||
  /^[\d.]+$|^\[/.test(host) ||
  host.endsWith('.local');

/*
  The lists, kept for a week
*/
const file = name => path.join(app.getPath('userData'), `list-${name}`);
const loaded = {};
const load = name => {
  if (!loaded[name])
    loaded[name] = (async () => {
      const age = await fs.promises.stat(file(name)).then(
        s => Date.now() - s.mtimeMs,
        () => Infinity
      );
      if (age < Infinity) lists[name] = new Set((await fs.promises.readFile(file(name), 'utf8')).split('\n'));
      // Tests never leave this computer.
      if (age < WEEK || (process.env.CARGO_OFFLINE && !sources.test)) return;
      const answer = await session
        .fromPartition('cargo-stores')
        .fetch(sources[name], { credentials: 'omit' });
      const found = answer.ok ? parse(await answer.text()) : new Set();
      // An error page or half a list is no reason to forget the old one.
      if (found.size < (sources.test ? 1 : 1000)) throw new Error('This is not a list.');
      lists[name] = found;
      await fs.promises.writeFile(`${file(name)}.new`, [...found].join('\n'));
      await fs.promises.rename(`${file(name)}.new`, file(name));
    })().catch(err => {
      delete loaded[name];
      console.warn(`The list of ${name} was not updated: ${err.message}`);
    });
  return loaded[name];
};

/*
  Every request passes here
*/
// The website you are looking at, which is not always who asks.
const top = details => {
  if (details.resourceType == 'mainFrame') return parts(details.url);
  const contents =
    details.webContents || (details.webContentsId && webContents.fromId(details.webContentsId));
  const page =
    contents && !contents.isDestroyed() ? seen.get(contents.id) || { url: contents.getURL() } : null;
  return parts(page ? page.url : details.referrer || '');
};
const foreign = details => {
  const [page, to] = [top(details), parts(details.url)];
  return page && to && /^http/.test(page.protocol) && site(page.hostname) != site(to.hostname)
    ? { page, to }
    : null;
};

const before = (details, answer) => {
  const { url, resourceType, webContentsId } = details;
  if (resourceType == 'mainFrame') {
    if (webContentsId) seen.set(webContentsId, { url, blocked: new Map() });
    if (details.method != 'GET') return answer({});
    const to = parts(url);
    if (prefs.httpsOnly && to.protocol == 'http:' && !local(to.hostname) && !plain.has(to.hostname)) {
      to.protocol = 'https:';
      return answer({ redirectURL: to.href });
    }
    const cleaned = prefs.cleanLinks ? clean(url) : null;
    return answer(cleaned ? { redirectURL: cleaned } : {});
  }
  if (prefs.block != 'off') {
    const other = foreign(details);
    const use = prefs.block == 'ads' ? [known, lists.trackers, lists.ads] : [known, lists.trackers];
    if (other && !prefs.unblocked.includes(other.page.hostname) && listed(other.to.hostname, use)) {
      const page = seen.get(webContentsId);
      if (page) page.blocked.set(other.to.hostname, (page.blocked.get(other.to.hostname) || 0) + 1);
      return answer({ cancel: true });
    }
  }
  answer({});
};

const headers = (details, answer) => {
  const { requestHeaders } = details;
  if (prefs.gpc) requestHeaders['Sec-GPC'] = '1';
  if (prefs.foreignCookies && foreign(details))
    for (const name of Object.keys(requestHeaders))
      if (name.toLowerCase() == 'cookie') delete requestHeaders[name];
  answer({ requestHeaders });
};

const received = (details, answer) => {
  if (details.resourceType == 'mainFrame' || !foreign(details)) return answer({});
  const { responseHeaders } = details;
  for (const name of Object.keys(responseHeaders))
    if (name.toLowerCase() == 'set-cookie') delete responseHeaders[name];
  answer({ responseHeaders });
};

// Listens only for what is turned on, so nothing off costs anything.
// Chromium gives requests either to the app or to its extensions, never to both.
// An ad blocker you installed would silently stop working, so Cargo steps aside
// and says so. Incognito windows have no extensions and stay covered.
const filter = { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] };
const listen = ses => {
  const { webRequest } = ses;
  const aside = others.length > 0 && ses.isPersistent();
  const on = (name, wanted, fn) => (wanted && !aside ? webRequest[name](filter, fn) : webRequest[name](null));
  on('onBeforeRequest', prefs.block != 'off' || prefs.httpsOnly || prefs.cleanLinks, before);
  on('onBeforeSendHeaders', prefs.gpc || prefs.foreignCookies, headers);
  on('onHeadersReceived', prefs.foreignCookies, received);
};

const attach = ses => {
  sessions.add(ses);
  listen(ses);
};

const yieldTo = names => {
  if (names.join('\n') == others.join('\n')) return;
  others = names;
  sessions.forEach(listen);
};

const calls = contents =>
  contents.setWebRTCIPHandlingPolicy(prefs.hideAddress ? 'default_public_interface_only' : 'default');
const track = contents => {
  const { id } = contents;
  calls(contents);
  contents.once('destroyed', () => seen.delete(id));
};

const set = next => {
  const old = prefs;
  prefs = {
    block: ['off', 'trackers', 'ads'].includes(next.block) ? next.block : 'trackers',
    unblocked: [].concat(next.unblocked || []).map(String),
    ...Object.fromEntries(
      [
        'cleanLinks',
        'gpc',
        'foreignCookies',
        'httpsOnly',
        'hideAddress',
        'exitCookies',
        'exitCache',
        'askMedia',
        'askGeolocation',
        'askNotifications'
      ].map(k => [k, next[k] === true])
    ),
    dns: Object.hasOwn(servers, next.dns) ? next.dns : 'system'
  };
  sessions.forEach(listen);
  if (prefs.block != 'off') {
    load('trackers');
    if (prefs.block == 'ads') load('ads');
  }
  if (prefs.dns != (old.dns || 'system'))
    app.configureHostResolver(
      prefs.dns == 'system'
        ? { secureDnsMode: 'automatic', secureDnsServers: [] }
        : { secureDnsMode: 'secure', secureDnsServers: [servers[prefs.dns]] }
    );
  if (prefs.hideAddress != Boolean(old.hideAddress))
    for (const c of webContents.getAllWebContents()) if (c.getType() == 'webview') calls(c);
};

/*
  Clearing
*/
const TYPES = ['cookies', 'fileSystems', 'indexedDB', 'localStorage', 'serviceWorkers'];
// Everything websites stored, but not what extensions did. Cargo's own bookmarks
// and settings are kept in the default session as well, under file://.
const websites = ses =>
  ses.clearData({
    dataTypes: TYPES,
    excludeOrigins: ['file://', ...ses.extensions.getAllExtensions().map(e => `chrome-extension://${e.id}`)]
  });

const clearSite = async contents => {
  const { origin, hostname } = new URL(contents.getURL());
  if (!/^https?:/.test(origin)) return;
  const ses = contents.session;
  await ses.clearData({ dataTypes: TYPES, origins: [origin] });
  for (const c of await ses.cookies.get({})) {
    const domain = c.domain.replace(/^\./, '');
    if (hostname == domain || hostname.endsWith(`.${domain}`))
      await ses.cookies.remove(`http${c.secure ? 's' : ''}://${domain}${c.path}`, c.name);
  }
};

// What you asked to be forgotten when you quit.
const leave = () =>
  Promise.allSettled(
    [...sessions]
      .filter(s => s.isPersistent())
      .flatMap(s => [prefs.exitCookies && websites(s), prefs.exitCache && s.clearCache()])
  );

const about = contents => {
  const { blocked } = seen.get(contents.id) || { blocked: new Map() };
  return {
    blocked: [...blocked].sort((a, b) => b[1] - a[1]),
    others: contents.session.isPersistent() ? others : []
  };
};
const may = permission =>
  prefs[
    { media: 'askMedia', geolocation: 'askGeolocation', notifications: 'askNotifications' }[permission]
  ] !== false;

module.exports = {
  yieldTo,
  others: () => others,
  attach,
  track,
  set,
  websites,
  leave,
  clearSite,
  about,
  may,
  visit: host => plain.add(String(host)),
  sources,
  lists
};
