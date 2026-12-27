'use strict';
// Public GitHub context is fetched only after the matching Settings toggle is
// enabled. No GitHub token, cookies or private repositories are ever used.
const { session } = require('electron');

const handle = input => {
  const text = String(input || '').trim();
  let value = text;
  if (/^https?:\/\//i.test(text)) {
    let url;
    try {
      url = new URL(text);
    } catch (err) {
      throw new Error('Enter a valid public GitHub handle or profile URL.', { cause: err });
    }
    const parts = url.hostname == 'github.com' ? url.pathname.split('/').filter(Boolean) : [];
    if (parts.length != 1) throw new Error('Enter a valid public GitHub handle or profile URL.');
    value = parts[0];
  }
  value = value.replace(/^@/, '');
  if (!/^[a-z\d](?:[a-z\d-]{0,37})$/i.test(value))
    throw new Error('Enter a valid public GitHub handle or profile URL.');
  return value;
};
const safe = text =>
  String(text || '').replace(
    /[<>&"]/g,
    char => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[char]
  );

const get = async input => {
  const user = handle(input);
  const api = session.fromPartition('cargo-chat');
  const fetch = path =>
    api.fetch(`https://api.github.com${path}`, {
      headers: { accept: 'application/vnd.github+json' },
      credentials: 'omit',
      signal: AbortSignal.timeout(10000)
    });
  const profile = await fetch(`/users/${encodeURIComponent(user)}`);
  if (!profile.ok)
    throw new Error(
      profile.status == 404 ? 'Public profile not found.' : `GitHub returned ${profile.status}.`
    );
  const data = await profile.json();
  const repos = await fetch(`/users/${encodeURIComponent(user)}/repos?sort=updated&per_page=6&type=owner`)
    .then(answer => (answer.ok ? answer.json() : []))
    .catch(() => []);
  const lines = [
    `Handle: ${safe(data.login || user)}`,
    data.name ? `Name: ${safe(data.name)}` : '',
    data.bio ? `Bio: ${safe(data.bio)}` : '',
    data.company ? `Company: ${safe(data.company)}` : '',
    data.location ? `Location: ${safe(data.location)}` : '',
    `Public repositories: ${Number(data.public_repos) || 0}`,
    repos.length
      ? `Recent public repositories:\n${repos.map(repo => `- ${safe(repo.name)}${repo.description ? `: ${safe(repo.description)}` : ''}`).join('\n')}`
      : ''
  ].filter(Boolean);
  return {
    handle: user,
    text: `<github_profile source="public GitHub API" handle="${safe(user)}">\n${lines.join('\n')}\n</github_profile>`
  };
};

module.exports = { get, handle };
