const light = require('./light');

const paths = {
  back: '<path d="M19 12H5M11 18l-6-6 6-6"/>',
  forward: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  reload: '<path d="M20 11a8 8 0 1 0-2.3 6.2M20 5v6h-6"/>',
  close: '<path d="M7 7l10 10M17 7L7 17"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chat: '<path d="M4 6.5A2.5 2.5 0 0 1 6.500 4h11A2.500 2.500 0 0 1 20 6.500v7a2.500 2.500 0 0 1-2.500 2.500H11l-5 4v-4.050A2.500 2.500 0 0 1 4 13.500z"/>',
  expand: '<path d="M14 5h5v5M19 5l-6 6M10 19H5v-5M5 19l6-6"/>',
  menu: '<path d="M5 8h14M5 16h14"/>',
  star: '<path d="M12 4l2.500 5.100 5.600.8-4 4 .9 5.600-5-2.600-5 2.600.9-5.600-4-4 5.600-.8z"/>',
  pin: '<path d="M8 4h8l-1 5 3 3v2h-5v6l-1 1-1-1v-6H6v-2l3-3-1-5z"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.500-4.500"/>',
  globe:
    '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c2.500 2.400 3.500 5 3.500 8s-1 5.600-3.500 8c-2.500-2.400-3.500-5-3.500-8s1-5.600 3.500-8z"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7.500V12l3 2"/>',
  tab: '<rect x="4" y="5" width="16" height="14" rx="3"/><path d="M4 10h16"/>',
  split: '<rect x="4" y="5" width="16" height="14" rx="3"/><path d="M12 5v14"/>',
  sound: '<path d="M5 10v4h3l4 3.500v-11L8 10zM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>',
  mute: '<path d="M5 10v4h3l4 3.500v-11L8 10zM16 10l4 4M20 10l-4 4"/>',
  down: '<path d="M12 5v10M7.500 11l4.500 4.500 4.500-4.500M6 19.500h12"/>',
  chevron: '<path d="M7 10l5 5 5-5"/>',
  reply: '<path d="M6 4v6a4 4 0 0 0 4 4h9M15 10l4 4-4 4"/>',
  edit: '<path d="M5 19l1-4L16 5l3 3L9 18z"/>',
  note: '<path d="M7 4h8l3 3v13H7z"/><path d="M15 4v4h4M10 12h5M10 16h5"/>',
  copy: '<rect x="9" y="9" width="10" height="10" rx="2.500"/><path d="M15 9V7a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/>',
  send: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor"/>',
  clip: '<path d="M18 11l-6.500 6.500a3.500 3.500 0 0 1-5-5L13 6a2.300 2.300 0 0 1 3.300 3.300L10 15.500"/>',
  slash: '<path d="M9 19l6-14"/>',
  key: '<rect x="4" y="6" width="16" height="12" rx="3"/><path d="M9 14h6M8 10h.01M12 10h.01M16 10h.01"/>',
  // brand/mark-small.svg
  train:
    '<path fill="currentColor" stroke="none" transform="translate(1 1) scale(0.086)" d="M60 92H70L62 40H114L106 92H112A20 20 0 0 0 132 72V56A24 24 0 0 1 156 32H212A24 24 0 0 1 236 56V176H226.31A47 47 0 0 0 133.69 176H130.54A41 41 0 0 0 53.46 176H48L20 208V172L36 150V116A24 24 0 0 1 60 92ZM170 58A8 8 0 0 0 162 66V98A8 8 0 0 0 170 106H202A8 8 0 0 0 210 98V66A8 8 0 0 0 202 58ZM66 190A26 26 0 1 1 118 190A26 26 0 1 1 66 190ZM148 184A32 32 0 1 1 212 184A32 32 0 1 1 148 184Z"/>',
  puzzle: '<path d="M5 8h4a2.500 2.500 0 1 1 5 0h5v4.500a2.500 2.500 0 1 0 0 5V20H5z"/>',
  eye: '<path d="M3 12s3.200-6 9-6 9 6 9 6-3.200 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.500"/>',
  check: '<path d="M6 12.500l4 4 8-9"/>',
  shield: '<path d="M12 4l7 2.500v5c0 4-3 7-7 8.500-4-1.500-7-4.500-7-8.500v-5z"/>',
  lock: '<rect x="6" y="11" width="12" height="9" rx="2.500"/><path d="M8.500 11V8a3.500 3.500 0 0 1 7 0v3"/>',
  pointer: '<path d="M6 5l12 5-5 2-2 5z"/>',
  code: '<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13.500 5.500l-3 13"/>',
  rotate:
    '<rect x="8" y="8" width="11" height="11" rx="2.500"/><path d="M5 13a8 8 0 0 1 6-8M8.500 4L11 5 10 7.500"/>',
  todo: '<path d="M4 7.500l1.500 1.500L8.500 6M4 16.500L5.500 18l3-3M12 7.500h8M12 16.500h8"/>',
  touch: '<circle cx="12" cy="12" r="2.500"/><circle cx="12" cy="12" r="7"/>',
  camera:
    '<rect x="4" y="7" width="16" height="12" rx="3"/><path d="M9 7l1-2h4l1 2"/><circle cx="12" cy="13" r="3"/>',
  right: '<rect x="4" y="5" width="16" height="14" rx="3"/><path d="M14 5v14"/>',
  bottom: '<rect x="4" y="5" width="16" height="14" rx="3"/><path d="M4 13h16"/>',
  window:
    '<rect x="4" y="8" width="12" height="11" rx="2.500"/><path d="M9 5h8.500A2.500 2.500 0 0 1 20 7.500V15"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 4v3M12 17v3M4 12h3M17 12h3M6.300 6.300l2.200 2.200M15.500 15.500l2.200 2.200M17.700 6.300l-2.200 2.200M8.500 15.500l-2.200 2.200"/>',
  trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>',
  user: '<circle cx="12" cy="9" r="3.500"/><path d="M5.500 19.500a6.500 6.500 0 0 1 13 0"/>',
  incognito:
    '<path d="M4 11h16M7 11l1.500-5h7L17 11"/><circle cx="8" cy="16" r="2.500"/><circle cx="16" cy="16" r="2.500"/><path d="M10.500 16h3"/>'
};

// Bodies the drawing itself leaves open.
const bodies = {
  sound: '<path d="M5 10v4h3l4 3.5v-11L8 10z"/>',
  mute: '<path d="M5 10v4h3l4 3.5v-11L8 10z"/>',
  trash: '<path d="M7 7l1 12h8l1-12z"/>',
  user: '<circle cx="12" cy="9" r="3.5"/><path d="M5.5 19.5a6.5 6.5 0 0 1 13 0z"/>',
  incognito:
    '<path d="M7 11l1.5-5h7L17 11z"/><circle cx="8" cy="16" r="2.5"/><circle cx="16" cy="16" r="2.5"/>',
  train: ''
};
// Everything closed has a body, lit from above. Arrows are only lines.
const body = name =>
  bodies[name] ?? (paths[name].match(/<(rect|circle)[^>]*\/>|<path d="[^"]*z"\/>/g) || []).join('');

module.exports = name => {
  light();
  const holder = document.createElement('div');
  const inside = body(name);
  holder.innerHTML = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inside ? `<g class="body" fill="currentColor" stroke="none" mask="url(#lit)">${inside}</g>` : ''}${paths[name]}</svg>`;
  return holder.firstChild;
};
