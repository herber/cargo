'use strict';
// The instruction-only subset of the Agent Skills format. Code and assets are
// deliberately not executed by a browser chat.
const MAX = 96 * 1024;

const name = value =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/^\//, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

const value = line =>
  String(line || '')
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2');

const read = source => {
  const text = String(source || '').replace(/\r\n?/g, '\n');
  if (!text.trim()) throw new Error('This SKILL.md is empty.');
  if (text.length > MAX) throw new Error('This SKILL.md is too large to import.');
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
  if (!match) throw new Error('A Claude skill needs YAML frontmatter between --- lines.');
  const fields = Object.fromEntries(
    match[1]
      .split('\n')
      .map(line => /^([\w-]+):\s*(.*)$/.exec(line))
      .filter(Boolean)
      .map(([, key, item]) => [key.toLowerCase(), value(item)])
  );
  const id = name(fields.name);
  const about = String(fields.description || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
  const prompt = match[2].trim();
  if (!id) throw new Error('This SKILL.md needs a valid name in its frontmatter.');
  if (!about) throw new Error('This SKILL.md needs a description in its frontmatter.');
  if (!prompt) throw new Error('This SKILL.md has no instructions below its frontmatter.');
  return { name: id, about, prompt };
};

const github = address => {
  let url;
  try {
    url = new URL(String(address || '').trim());
  } catch (err) {
    throw new Error('Paste a public GitHub SKILL.md URL.', { cause: err });
  }
  if (url.protocol != 'https:') throw new Error('Skills must be imported over HTTPS.');
  if (url.hostname == 'raw.githubusercontent.com' && /\/SKILL\.md$/i.test(url.pathname)) return url.href;
  const parts = url.pathname.split('/').filter(Boolean);
  if (
    url.hostname == 'github.com' &&
    parts.length >= 5 &&
    parts[2] == 'blob' &&
    /SKILL\.md$/i.test(parts.at(-1))
  )
    return `https://raw.githubusercontent.com/${parts[0]}/${parts[1]}/${parts.slice(3).map(encodeURIComponent).join('/')}`;
  throw new Error('Paste the direct SKILL.md file URL from github.com or raw.githubusercontent.com.');
};

module.exports = { MAX, read, github };
