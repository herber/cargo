const html = require('xou');
const alert = require('./alert');

const size = bytes => {
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  while (bytes >= 1000 && i < 3) {
    bytes /= 1000;
    i++;
  }
  return `${bytes < 10 && i ? bytes.toFixed(1) : Math.round(bytes)} ${units[i]}`;
};

module.exports = emitter => {
  const items = new Map();
  const list = html`<div class="scroll downloads"></div>`;
  let close = null;

  const text = d =>
    ({
      completed: `Done, ${size(d.received)}`,
      cancelled: 'Cancelled',
      interrupted: 'Interrupted'
    })[d.state] || `${size(d.received)}${d.total ? ` of ${size(d.total)}` : ''}`;

  const draw = () => {
    if (!close) return;
    if (!items.size)
      return list.replaceChildren(html`<p class="empty">Downloads appear here until you quit Cargo.</p>`);
    list.replaceChildren(
      ...[...items.values()].reverse().map(d => {
        const row = html`<div class="row"><div class="main"><span class="title">${d.name}</span><span class="url">${text(d)}</span></div></div>`;
        if (d.state == 'completed')
          row.appendChild(
            html`<button class="btn" onclick=${() => window.electronAPI.send('download-show', d.id)}>Show</button>`
          );
        if (d.state == 'completed' && d.pdf)
          row.appendChild(
            html`<button class="btn" onclick=${async () => {
              try {
                const pdf = await window.electronAPI.invoke('download-pdf', d.id);
                if (pdf) emitter.emit('tabs-open-pdf', pdf);
              } catch (err) {
                emitter.emit('toast', { text: 'Could not open this PDF.' });
              }
            }}>Open</button>`
          );
        if (d.state == 'progressing') {
          row.appendChild(
            html`<button class="btn" onclick=${() => window.electronAPI.send('download-cancel', d.id)}>Cancel</button>`
          );
          const bar = html`<div class="meter"><i></i></div>`;
          bar.firstChild.style.width = d.total ? `${(d.received / d.total) * 100}%` : '30%';
          row.appendChild(bar);
        }
        return row;
      })
    );
  };

  window.electronAPI.receive('download', d => {
    const known = items.get(d.id);
    items.set(d.id, d);
    if (!known)
      emitter.emit('toast', {
        text: `Downloading ${d.name}`,
        action: 'View',
        run: () => emitter.emit('downloads-toggle')
      });
    else if (known.state == 'progressing' && d.state == 'completed')
      emitter.emit('toast', {
        text: `${d.name} is ready`,
        action: 'Show',
        run: () => window.electronAPI.send('download-show', d.id)
      });
    draw();
  });

  emitter.on('downloads-toggle', () => {
    if (close) return close();
    close = alert.panel('Downloads', list, {
      emitter,
      onClose: () => {
        close = null;
      }
    });
    draw();
  });
};
