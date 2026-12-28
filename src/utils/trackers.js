// Which addresses belong to trackers and ads, and how to clean a link.
// A short list to begin with; main/privacy.js adds the ones from EasyList.
const known =
  `google-analytics.com googletagmanager.com analytics.google.com doubleclick.net googleadservices.com scorecardresearch.com quantserve.com
  connect.facebook.net facebook.net hotjar.com hotjar.io mixpanel.com segment.io segment.com amplitude.com fullstory.com mouseflow.com crazyegg.com clarity.ms bat.bing.com
  chartbeat.com chartbeat.net parsely.com newrelic.com nr-data.net criteo.com criteo.net taboola.com outbrain.com adnxs.com rubiconproject.com pubmatic.com openx.net
  casalemedia.com adsrvr.org demdex.net everesttech.net omtrdc.net bluekai.com krxd.net exelator.com rlcdn.com mathtag.com moatads.com analytics.tiktok.com ads-twitter.com
  analytics.twitter.com px.ads.linkedin.com snap.licdn.com ct.pinterest.com tr.snapchat.com sc-static.net mc.yandex.ru branch.io appsflyer.com adjust.com kissmetrics.com heapanalytics.com optimizely.com`.split(
    /\s+/
  );

// Only rules that block a whole address, for other websites. Anything finer
// would need the page's help, and blocking too much breaks websites.
const parse = text => {
  const block = new Set();
  const keep = new Set();
  for (const line of text.split('\n')) {
    const m = /^(@@)?\|\|([a-z0-9.-]+\.[a-z0-9-]+)\^(?:\$(?:third-party|3p))?\s*$/.exec(line);
    if (m) (m[1] ? keep : block).add(m[2]);
  }
  for (const host of keep) block.delete(host);
  return block;
};

// `a.b.example.com` is on the list if `example.com` is.
const listed = (host, lists) => {
  for (let at = 0; at >= 0; at = host.indexOf('.', at) + 1 || -1) {
    const name = host.slice(at);
    if (!name.includes('.')) return false;
    if (lists.some(l => l.has(name))) return true;
  }
  return false;
};

// Close enough without the list of all public suffixes: two addresses under
// co.uk count as the same site, which blocks too little rather than too much.
const site = host => (/^[\d.]+$|^\[/.test(host) ? host : host.split('.').slice(-2).join('.'));

const params =
  /^(utm_\w+|fbclid|gclid|gclsrc|dclid|gbraid|wbraid|msclkid|yclid|twclid|ttclid|igshid|igsh|mc_eid|mc_cid|_hsenc|_hsmi|vero_id|oly_enc_id|oly_anon_id|mkt_tok|s_cid|srsltid)$/i;
// Returns the address without them, or null if there were none.
const clean = url => {
  const at = url.indexOf('?');
  if (at < 0) return null;
  const end = url.indexOf('#', at);
  const query = url.slice(at + 1, end < 0 ? undefined : end).split('&');
  const left = query.filter(p => !params.test(p.split('=')[0]));
  return left.length == query.length
    ? null
    : url.slice(0, at) + (left.length ? `?${left.join('&')}` : '') + (end < 0 ? '' : url.slice(end));
};

module.exports = { known: new Set(known), parse, listed, site, clean };
