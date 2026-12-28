// Privacy, and clearing what Cargo remembers.
const html = require('xou');
const { api } = require('./kit');

module.exports = (emitter, state, kit) => {
  const clear = (what, name, hint) =>
    kit.row(
      name,
      hint,
      kit.button(
        'Clear',
        async () => {
          if (
            !(await api.invoke(
              'clear-data',
              what,
              state.profiles().map(p => p.id)
            ))
          )
            return;
          if (what == 'history') emitter.emit('history-clear');
          emitter.emit('toast', { text: `${name} cleared` });
        },
        `Clear ${name.toLowerCase()}`
      )
    );
  // Chromium lets either Cargo or an extension watch the network, see main/privacy.js.
  const aside = () => {
    const box = html`<div></div>`;
    window.electronAPI.invoke('network-others').then(names => {
      if (names.length)
        box.replaceChildren(
          html`<p class="notice" role="status">${names.join(' and ')} watches the network, and only one can. Until you turn it off in Extensions, Cargo does not block, clean links, ask websites not to sell your data, block cookies of other websites or insist on encryption. Incognito windows stay covered.</p>`
        );
    });
    return box;
  };

  // The ones Cargo keeps itself, see main/vault.js.
  const passkeys = () => {
    const box = html`<div></div>`;
    const draw = async () => {
      const all = await api.invoke('passkeys').catch(() => []);
      if (!all.length) return box.replaceChildren();
      box.replaceChildren(
        html`<h2>Passkeys on this Mac</h2>`,
        kit.card(
          ...all.map(p => {
            const button = kit.button(
              'Delete',
              async () => {
                // Without it you may not get into your account, so ask once more.
                if (button.textContent == 'Delete') return (button.textContent = 'Delete for good');
                await api.invoke('passkeys', p.id);
                draw();
              },
              `Delete the passkey for ${p.site}`
            );
            return kit.row(
              p.site,
              `${p.name || p.label}, since ${new Date(p.made).toLocaleDateString()}`,
              button
            );
          })
        )
      );
    };
    draw();
    return box;
  };

  const privacySection = [
    'Privacy',
    'shield',
    () => [
      aside(),
      html`<h2>Tracking</h2>`,
      kit.card(
        kit.select(
          'block',
          [
            ['off', 'Nothing'],
            ['trackers', 'Trackers'],
            ['ads', 'Trackers and ads']
          ],
          'Block',
          'Uses EasyPrivacy and EasyList, updated once a week. Turn it off for one website with the shield in the toolbar.'
        ),
        kit.toggle('cleanLinks', 'Clean links', 'Takes tags such as utm_source and fbclid out of addresses.'),
        kit.toggle(
          'foreignCookies',
          'Block cookies of other websites',
          'Can break sign-ins that run through another website.'
        ),
        kit.toggle('gpc', 'Ask websites not to sell your data', 'Sends the Global Privacy Control signal.')
      ),
      html`<h2>Connection</h2>`,
      kit.card(
        kit.toggle('httpsOnly', 'Encrypted websites only', 'Asks before it opens a website without https.'),
        kit.select(
          'dns',
          [
            ['system', 'Your system'],
            ['cloudflare', 'Cloudflare, encrypted'],
            ['quad9', 'Quad9, encrypted'],
            ['mullvad', 'Mullvad, encrypted']
          ],
          'Look up addresses with',
          'Encrypted lookups hide the names of websites from your network.'
        ),
        kit.toggle(
          'hideAddress',
          'Hide local addresses in calls',
          'Websites only see your public address through WebRTC.'
        )
      ),
      html`<h2>Websites may ask for</h2>`,
      kit.card(
        kit.toggle('askMedia', 'Camera and microphone', ''),
        kit.toggle('askGeolocation', 'Location', ''),
        kit.toggle('askNotifications', 'Notifications', '')
      ),
      passkeys(),
      html`<h2>Clear when Cargo closes</h2>`,
      kit.card(
        kit.toggle('exitHistory', 'History', ''),
        kit.toggle('exitCookies', 'Cookies and website data', 'Signs you out everywhere, each time.'),
        kit.toggle('exitCache', 'Cache', '')
      ),
      html`<h2>Clear now, in all profiles</h2>`,
      kit.card(
        clear('history', 'History', 'The pages you visited.'),
        clear('cookies', 'Cookies and website data', 'Signs you out everywhere.'),
        clear('cache', 'Cache', 'Copies of files that make websites load faster.')
      )
    ]
  ];

  Object.assign(kit, { privacySection });
};
