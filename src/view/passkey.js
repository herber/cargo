const html = require('xou');
const { encode } = require('uqr');
const alert = require('./alert');
const icon = require('./icons');

// The code your phone reads. Black on white whatever the theme, for the camera.
const picture = text => {
  const { size, data } = encode(text, { ecc: 'L', border: 0 });
  const path = data.map((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : '')).join('')).join('');
  const box = html`<div class="qr" role="img" aria-label="Code for your phone"></div>`;
  box.innerHTML = `<svg viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><path fill="#000" d="${path}"/></svg>`;
  return box;
};

const WORDS = {
  scan: 'Point your phone’s camera at the code. Its passkey works right here.',
  off: 'Turn on Bluetooth. Cargo uses it to check that your phone is near.',
  denied: 'Allow Bluetooth for Cargo in System Settings, under Privacy & Security.',
  none: 'This Mac has no Bluetooth, so Cargo cannot check that your phone is near.',
  phone: 'Carry on with your phone.'
};
const WHY = {
  none: site => `Your phone has no passkey for ${site}.`,
  refused: () => 'Your phone did not give a passkey.',
  lost: () => 'The connection to your phone was lost.'
};

module.exports = (emitter, state) => {
  let shown = null;
  const answer = (what, id) => window.electronAPI.send('passkey-answer', what, id);

  const show = ({ site, kind, tab }) => {
    const view =
      tab &&
      state.views.find(v => {
        try {
          return v.webview && v.webview.getWebContentsId() == tab;
        } catch (err) {
          return false;
        }
      });
    if (tab && (!view || state.current() != view)) return answer('cancel');
    const code = html`<div></div>`;
    const words = html`<p role="status"></p>`;
    const again = html`<button class="btn" hidden onclick=${() => answer('again')}>Try again</button>`;
    const address = view && (view.outside || view.url);
    const safari = () => {
      // Native WebAuthn in Safari can use the Mac's iCloud Keychain and
      // Passwords passkeys. Cargo's WebAuthn shim cannot access that store.
      answer('cancel');
      emitter.emit('safari', address);
    };
    const element = html`<div class="passkey" role="dialog" aria-label="Passkey">
      <button class="tool" title="Close" onclick=${() => answer('cancel')}>${icon('close')}</button>
      <h1>${kind == 'create' ? 'Create a passkey for' : 'Sign in to'} ${site}</h1>
      ${code}${words}
      <footer>${again}<button class="btn" onclick=${() => answer('key')}>Use a security key</button>${address ? html`<button class="btn" onclick=${safari}>Open in Safari</button>` : ''}</footer>
    </div>`;
    const mine = { code, words, again, kind };
    mine.close = alert.layer(element, {
      dim: true,
      emitter,
      onClose: () => {
        if (shown == mine) {
          shown = null;
          answer('cancel');
        }
      }
    });
    shown = mine;
  };

  window.electronAPI.receive('passkey', data => {
    if (data.step == 'done') {
      const old = shown;
      shown = null;
      return old && old.close();
    }
    if (['scan', 'mac'].includes(data.step) && !shown) show(data);
    if (!shown) return;
    const { code, words, again } = shown;
    again.hidden = data.step != 'failed';
    if (data.step == 'mac') {
      const make = shown.kind == 'create';
      const own = make
        ? [html`<button class="btn primary" onclick=${() => answer('mac')}>Save on this Mac</button>`]
        : data.accounts.map(
            a =>
              html`<button class="btn primary" onclick=${() => answer('mac', a.id)}>${a.name || 'Sign in'}</button>`
          );
      code.replaceChildren(
        html`<div class="here">${own}<button class="btn" onclick=${() => answer('again')}>Use your phone</button></div>`
      );
      own[0].focus();
      words.textContent = data.failed
        ? 'That did not work. Try again, or use your phone.'
        : make
          ? 'Cargo keeps it on this Mac, and asks for your fingerprint each time. It is not added to Apple’s Passwords app.'
          : 'With the passkey on this Mac and your fingerprint.';
    }
    if (data.step == 'scan') {
      code.replaceChildren(picture(data.code));
      words.textContent = WORDS.scan;
    }
    if (data.step == 'bluetooth') words.textContent = WORDS[data.state == 'on' ? 'scan' : data.state];
    if (data.step == 'phone') {
      code.replaceChildren();
      words.textContent = WORDS.phone;
    }
    if (data.step == 'failed') {
      code.replaceChildren();
      words.textContent = (WHY[data.why] || (() => 'Cargo could not listen for your phone.'))(data.site);
    }
  });
};
