'use strict';
const html = require('xou');
const alert = require('./alert');

const name = (text, extension) =>
  `${
    String(text || 'Cargo Studio')
      .replace(/[\\/:*?"<>|]+/g, '-')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 90) || 'Cargo Studio'
  }${extension}`;

module.exports = (emitter, state) => {
  const previewLanding = source => {
    const frame = document.createElement('iframe');
    frame.className = 'studio-frame';
    frame.setAttribute('sandbox', '');
    frame.setAttribute('title', 'Landing page preview');
    frame.srcdoc = source;
    const body = html`<div class="studio-preview panel-body"></div>`;
    body.append(frame);
    const close = alert.panel('Landing page preview', body, { emitter, className: 'studio-panel' });
    const actions = html`<footer><button class="btn" onclick=${async () => {
      const saved = await window.electronAPI.invoke('export', name('landing-page', '.html'), source);
      if (saved) emitter.emit('toast', { text: 'Landing page saved' });
    }}>Save HTML</button><button class="btn primary" onclick=${() => close()}>Done</button></footer>`;
    body.parentElement.appendChild(actions);
  };

  const present = deck => {
    let at = 0;
    const stage = html`<section class="deck-stage"></section>`;
    const back = html`<button class="btn">Previous</button>`;
    const next = html`<button class="btn primary">Next</button>`;
    const count = html`<span class="deck-count"></span>`;
    const draw = () => {
      const slide = deck.slides[at];
      stage.style.setProperty('--deck-background', `#${deck.theme.background}`);
      stage.style.setProperty('--deck-foreground', `#${deck.theme.foreground}`);
      stage.style.setProperty('--deck-accent', `#${deck.theme.accent}`);
      stage.replaceChildren(
        html`<div class="deck-slide"><div class="deck-rule"></div><div class="deck-content"><h2>${at ? slide.title : deck.title}</h2>${!at && deck.subtitle ? html`<p class="deck-subtitle">${deck.subtitle}</p>` : ''}${slide.body.length ? html`<ul>${slide.body.map(point => html`<li>${point}</li>`)}</ul>` : ''}</div></div>`
      );
      count.textContent = `${at + 1} / ${deck.slides.length}`;
      back.disabled = !at;
      next.disabled = at >= deck.slides.length - 1;
    };
    back.addEventListener('click', () => {
      at--;
      draw();
    });
    next.addEventListener('click', () => {
      at++;
      draw();
    });
    const body = html`<div class="studio-preview panel-body">${stage}</div>`;
    const close = alert.panel('Presentation', body, { emitter, className: 'studio-panel deck-panel' });
    const footer = html`<footer class="deck-controls">${back}${count}${next}<button class="btn" onclick=${async () => {
      try {
        if (await window.electronAPI.invoke('studio-ppt', deck))
          emitter.emit('toast', { text: 'PowerPoint saved' });
      } catch (err) {
        emitter.emit('toast', { text: err.message });
      }
    }}>Export PowerPoint</button><button class="btn" onclick=${() => close()}>Done</button></footer>`;
    body.parentElement.appendChild(footer);
    draw();
  };

  emitter.on('studio-landing', previewLanding);
  emitter.on('studio-present', present);
};
