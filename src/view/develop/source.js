// The page that shows the source of a website.
const html = require('xou');
const pages = require('../pages');
const { color } = require('../../utils/source');

pages.source = (emitter, state, view, { text = '' }) => {
  const code = html`<code></code>`;
  // Colored text, see utils/source.js for why this is safe.
  code.innerHTML = color(text);
  const lines = text.split('\n').length;
  return html`<div class="page source-page" tabindex="-1"><pre class="numbers" aria-hidden="true">${Array.from({ length: lines }, (x, i) => i + 1).join('\n')}</pre><pre>${code}</pre></div>`;
};
