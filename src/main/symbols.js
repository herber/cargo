'use strict';
// Apple's own symbols, for the menu bar and the menus. macOS draws them in the
// right color for light, dark and highlighted.
const { nativeImage } = require('electron');

const names = {
  'address-focus': 'magnifyingglass',
  'tabs-create': 'plus',
  'tabs-create-grouped': 'plus.rectangle.on.rectangle',
  'window-new': 'macwindow.badge.plus',
  'window-incognito': 'eyeglasses',
  'tabs-remove-current': 'xmark',
  'tabs-remove-all': 'xmark.circle',
  'tabs-reopen': 'arrow.uturn.backward',
  'page-print': 'printer',
  'find-open': 'doc.text.magnifyingglass',
  'find-next': 'chevron.down',
  'url-copy': 'link',
  'url-copy-markdown': 'text.badge.plus',
  'webview-back': 'chevron.left',
  'webview-forward': 'chevron.right',
  'webview-reload': 'arrow.clockwise',
  'webview-reload-hard': 'arrow.triangle.2.circlepath',
  'webview-home': 'house',
  'zoom-in': 'plus.magnifyingglass',
  'zoom-out': 'minus.magnifyingglass',
  'zoom-reset': '1.magnifyingglass',
  'page-pip': 'pip.enter',
  'split-add': 'rectangle.split.2x1',
  'focus-toggle': 'rectangle.expand.vertical',
  'sidebar-toggle': 'sidebar.left',
  'tabs-keep': 'pin',
  'bookmarks-bar': 'menubar.rectangle',
  'theme-cycle': 'circle.lefthalf.filled',
  'webview-devtools': 'hammer',
  'dev-pick': 'cursorarrow.rays',
  'dev-console': 'terminal',
  'dev-debugger': 'ladybug',
  'dev-network': 'network',
  'dev-device': 'iphone',
  'dev-simulate': 'theatermasks',
  'dev-color': 'eyedropper',
  'dev-rulers': 'ruler',
  'dev-measure': 'arrow.up.left.and.arrow.down.right',
  'dev-outline': 'square.dashed',
  'dev-picture': 'camera.viewfinder',
  'dev-source': 'chevron.left.forwardslash.chevron.right',
  'dev-cargo': 'tram',
  'chat-toggle': 'bubble.left',
  'chat-tab': 'macwindow',
  'todos-toggle': 'checklist',
  'chat-new': 'square.and.pencil',
  'chat-focus': 'arrow.left.arrow.right',
  'notes-open': 'note.text',
  'tabs-switch': 'clock.arrow.circlepath',
  'tabs-switch-back': 'clock.arrow.circlepath',
  'tabs-prev': 'arrow.left',
  'tabs-next': 'arrow.right',
  'tabs-last': 'arrow.right.to.line',
  'tabs-pin': 'pin',
  'tabs-group': 'folder',
  'profile-prev': 'person.crop.circle',
  'profile-next': 'person.crop.circle.fill',
  'bookmark-toggle': 'star',
  'history-toggle': 'clock',
  'downloads-toggle': 'arrow.down.circle',
  'extensions-toggle': 'puzzlepiece.extension',
  'site-toggle': 'shield',
  'settings-toggle': 'gearshape',
  'webview-about': 'info.circle'
};

const made = new Map();
// Drawn for normal and for Retina screens, `height` points high.
module.exports = (id, height = 15) => {
  if (process.platform != 'darwin') return undefined;
  const key = `${id} ${height}`;
  if (made.has(key)) return made.get(key);
  const full = nativeImage.createFromNamedImage(names[id] || id);
  let image;
  if (!full.isEmpty()) {
    image = nativeImage.createEmpty();
    for (const scaleFactor of [1, 2])
      image.addRepresentation({
        scaleFactor,
        buffer: full.resize({ height: height * scaleFactor, quality: 'best' }).toPNG()
      });
    image.setTemplateImage(true);
  }
  made.set(key, image);
  return image;
};
module.exports.names = names;
