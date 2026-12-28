'use strict';
// The icons of websites. Cargo's interface shares its storage with your first
// profile, so an icon loaded there would come with that profile's cookies.
const { session } = require('electron');

const LARGEST = 256 * 1024;

const icon = async url => {
  if (!/^https?:/i.test(url)) return null;
  try {
    const answer = await session
      .fromPartition('cargo-icons')
      .fetch(url, { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(10000) });
    const [type] = (answer.headers.get('content-type') || '').toLowerCase().split(';');
    if (!answer.ok || !/^(image\/[\w.+-]+|application\/octet-stream|)$/.test(type)) return null;
    if (Number(answer.headers.get('content-length')) > LARGEST) return null;
    const data = Buffer.from(await answer.arrayBuffer());
    if (!data.length || data.length > LARGEST) return null;
    return `data:${type.startsWith('image/') ? type : 'image/x-icon'};base64,${data.toString('base64')}`;
  } catch (err) {
    return null; // no icon is fine
  }
};

module.exports = icon;
