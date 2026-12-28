'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const skill = require('../src/utils/skill-file');

const document = `---
name: launch-plan
description: Draft a clear launch plan whenever someone asks to plan a release.
---
# Launch plan

Ask for the audience, date, and success measure before writing the plan.`;

test('Claude SKILL.md files become safe Cargo prompt skills', () => {
  assert.deepEqual(skill.read(document), {
    name: 'launch-plan',
    about: 'Draft a clear launch plan whenever someone asks to plan a release.',
    prompt: '# Launch plan\n\nAsk for the audience, date, and success measure before writing the plan.'
  });
  assert.throws(() => skill.read('# No frontmatter'), /frontmatter/);
  assert.throws(() => skill.read('---\nname: no-description\n---\nDo it'), /description/);
});

test('GitHub SKILL.md links are normalized without allowing arbitrary hosts', () => {
  assert.equal(
    skill.github('https://github.com/anthropics/skills/blob/main/template/SKILL.md'),
    'https://raw.githubusercontent.com/anthropics/skills/main/template/SKILL.md'
  );
  assert.equal(
    skill.github('https://raw.githubusercontent.com/anthropics/skills/main/template/SKILL.md'),
    'https://raw.githubusercontent.com/anthropics/skills/main/template/SKILL.md'
  );
  assert.throws(() => skill.github('https://example.com/SKILL.md'), /github\.com/i);
});

test('public GitHub repository links can be safely resolved before import', () => {
  assert.deepEqual(skill.repository('https://github.com/kaankiziltug/logo-design-skill'), {
    owner: 'kaankiziltug',
    repo: 'logo-design-skill'
  });
  assert.deepEqual(skill.repository('https://github.com/alexyc9381/court-skill.git/'), {
    owner: 'alexyc9381',
    repo: 'court-skill'
  });
  assert.throws(() => skill.repository('https://example.com/skill'), /GitHub repository/i);
});
