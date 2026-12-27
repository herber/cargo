'use strict';
const { session } = require('electron');
const skill = require('../utils/skill-file');

const get = async address => {
  const source = skill.github(address);
  const answer = await session
    .fromPartition('cargo-skills')
    .fetch(source, { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (!answer.ok) throw new Error(`GitHub could not load this skill (${answer.status}).`);
  if (Number(answer.headers.get('content-length')) > skill.MAX)
    throw new Error('This SKILL.md is too large to import.');
  const imported = skill.read(await answer.text());
  return { ...imported, source };
};

module.exports = { get };
