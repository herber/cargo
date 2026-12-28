'use strict';
// What the interface shows of them.
const { stores } = require('../../utils/stores');
const runner = require('./runner');
const catalog = require('./catalog');

/*
  What the interface shows
*/
const icon = async (made, id, tab) => {
  const answer = made.api.browserAction.handleCRXRequest({
    url: `crx://extension-icon/${id}/32/2${tab ? `?tabId=${tab}` : ''}`
  });
  return answer.status == 200
    ? `data:image/png;base64,${Buffer.from(await answer.arrayBuffer()).toString('base64')}`
    : null;
};

const show = async contents => {
  // A new tab has no website yet, but the buttons are the same.
  const made = contents ? runner.sessions.get(contents.session) : [...runner.sessions.values()].find(Boolean);
  const actions = made ? made.api.browserAction.getState().actions : [];
  return Promise.all(
    catalog.all().map(async ({ id, name, version, store, on, powers, options, path, background }) => {
      const action = actions.find(a => a.id == id);
      const here = action && { ...action, ...(contents && action.tabs[contents.id]) };
      return {
        id,
        name,
        version,
        store: path ? 'a folder' : stores[store].name,
        path,
        background,
        on,
        powers,
        options,
        button:
          on && here
            ? {
                title: here.title || name,
                badge: String(here.text || '').slice(0, 4),
                icon: await icon(made, id, contents && contents.id)
              }
            : null
      };
    })
  );
};

const press = (contents, id, rect) => {
  const made = runner.sessions.get(contents.session);
  if (!made || !catalog.all().some(e => e.id == id)) return;
  const [x, y, width, height] = ['x', 'y', 'width', 'height'].map(k => Math.round(Number(rect[k]) || 0));
  made.selectTab(contents);
  made.api.browserAction.activateClick({
    eventType: 'click',
    extensionId: id,
    tabId: contents.id,
    anchorRect: { x, y, width, height }
  });
};

const options = (contents, id) => {
  const ses = contents ? contents.session : [...runner.sessions.keys()][0];
  const extension = ses.extensions.getExtension(id);
  if (!extension) return;
  const { options_page: old, options_ui: ui } = extension.manifest;
  runner.page(new URL(old || ui.page, extension.url).href, ses);
};

const menuItems = (contents, params) => {
  const made = runner.sessions.get(contents.session);
  return made ? made.getContextMenuItems(contents, params) : [];
};

Object.assign(exports, { show, press, options, menuItems });
