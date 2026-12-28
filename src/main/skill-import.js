'use strict';
const { session } = require('electron');
const skill = require('../utils/skill-file');

const fetch = async source => {
  const answer = await session
    .fromPartition('cargo-skills')
    .fetch(source, { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(10000) });
  return answer;
};

const load = async source => {
  const answer = await fetch(source);
  if (!answer.ok) throw new Error(`GitHub could not load this skill (${answer.status}).`);
  if (Number(answer.headers.get('content-length')) > skill.MAX)
    throw new Error('This SKILL.md is too large to import.');
  const imported = skill.read(await answer.text());
  return { ...imported, source };
};

const find = async address => {
  const { owner, repo } = skill.repository(address);
  const index = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/trees/HEAD?recursive=1`);
  if (!index.ok) throw new Error(`GitHub could not inspect this repository (${index.status}).`);
  const tree = await index.json();
  const files = (tree.tree || [])
    .filter(entry => entry.type == 'blob' && /(^|\/)SKILL\.md$/i.test(entry.path))
    .map(entry => entry.path)
    .sort();
  if (!files.length)
    throw new Error(
      'No SKILL.md was found. This repository appears to be a plugin or app, not an instruction skill.'
    );
  if (files.length > 1)
    throw new Error(
      `This repository has ${files.length} skills. Paste the direct GitHub link for the SKILL.md you want.`
    );
  return `https://raw.githubusercontent.com/${owner}/${repo}/HEAD/${files[0].split('/').map(encodeURIComponent).join('/')}`;
};

const get = async address => {
  let direct;
  try {
    direct = skill.github(address);
  } catch {}
  // Direct file URLs preserve their precise parser and network errors. A root
  // repository URL gets a safe, read-only lookup for exactly one SKILL.md.
  return load(direct || (await find(address)));
};

module.exports = { get };
