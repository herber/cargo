// General, account, tabs and developer.
const html = require('xou');
const importer = require('../import');
const account = require('../account');
const engine = require('../engine');
const { engines } = require('../../utils/address');
const { mac } = require('./kit');

module.exports = (emitter, state, kit) => {
  const generalSection = [
    'General',
    'gear',
    () => [
      kit.card(
        kit.browser(),
        kit.select(
          'engine',
          Object.entries(engines).map(([id, e]) => [id, e.name]),
          'Search engine'
        ),
        mac ? kit.toggle('menuBar', 'Show in the menu bar', '') : ''
      ),
      html`<h2>Import</h2>`,
      importer(emitter),
      html`<p class="hint">Bookmarks and history are copied. Passwords stay where they are.</p>`,
      html`<h2>Engine</h2>`,
      kit.card(
        engine.card(),
        kit.toggle(
          'engineCheck',
          'Look for engine updates',
          'Once a week. Asks the npm registry which Electron is current.'
        )
      ),
      html`<h2>Cargo</h2>`,
      kit.card(
        kit.row(
          'Setup',
          'Go through the first steps again.',
          kit.button('Open', () => emitter.emit('setup-open'), 'Open setup')
        ),
        kit.row(
          'Extensions',
          'From the Chrome Web Store and Firefox Add-ons.',
          kit.button('Open', () => emitter.emit('extensions-toggle'), 'Open extensions')
        )
      )
    ]
  ];

  const accountSection = ['Account', 'user', () => [account(emitter, state)]];

  const tabsSection = [
    'Tabs',
    'tab',
    () => [
      kit.card(
        kit.toggle(
          'tabsAway',
          'Hide tabs',
          `${mac ? '⌘\\' : 'Ctrl+\\'} shows and hides them. Tabs on top also appear while you point at the top edge.`
        ),
        kit.toggle('grouped', 'Keep links in their group', 'New tabs opened from a grouped tab join it.'),
        kit.toggle('tabCards', 'Preview tabs', 'Shows a small picture while you point at a tab.'),
        kit.toggle('autoPip', 'Pop out videos', 'A playing video stays on screen when you switch tabs.'),
        mac ? kit.toggle('swipe', 'Swipe to go back and forward', 'With two fingers on the trackpad.') : '',
        kit.select(
          'sleep',
          [
            [30, 'After 30 minutes'],
            [120, 'After 2 hours'],
            [480, 'After 8 hours'],
            [0, 'Never']
          ],
          'Put unused tabs to sleep'
        ),
        kit.select(
          'archive',
          [
            [0, 'Never'],
            [2, 'After 2 hours'],
            [12, 'After 12 hours'],
            [24, 'After a day'],
            [168, 'After a week']
          ],
          'Close unused tabs'
        )
      )
    ]
  ];

  const developerSection = [
    'Developer',
    'code',
    () => [
      kit.card(
        kit.toggle(
          'developer',
          'Show Develop in the toolbar',
          'The tools always work with their keys, and from the Develop menu.'
        ),
        kit.select(
          'devSide',
          [
            ['right', 'Right'],
            ['bottom', 'Bottom'],
            ['window', 'Own window']
          ],
          'Open the inspector'
        )
      ),
      html`<h2>Local work</h2>`,
      kit.card(
        kit.toggle(
          'localCertificates',
          'Trust certificates on localhost',
          'Opens https on this computer even if you signed the certificate yourself.'
        ),
        kit.row(
          'Extension from a folder',
          'Runs an extension you are writing. Reload it in Extensions.',
          kit.button('Choose', () => emitter.emit('extension-develop'), 'Choose extension folder')
        )
      )
    ]
  ];

  Object.assign(kit, { generalSection, accountSection, tabsSection, developerSection });
};
