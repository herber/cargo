'use strict';
// The window's own buttons on macOS. The system moves them back to its corner
// whenever they were hidden, and when the window leaves full screen, so they
// are placed again after every change.
const X = 16;
const MIDDLE = 24; // the 44px bar's center, including its 2px top inset
const y = middle => middle - 7;
const places = new WeakMap(); // window -> { on, middle }

const place = win => {
  if (win.isDestroyed() || win.isFullScreen() || !places.has(win)) return;
  const { on, middle } = places.get(win);
  win.setWindowButtonVisibility(on);
  // The same position twice is ignored, so it has to pass through another one.
  win.setWindowButtonPosition(null);
  win.setWindowButtonPosition({ x: X, y: y(middle) });
};

const set = (win, { on, middle }) => {
  if (process.platform != 'darwin') return;
  places.set(win, { on: Boolean(on), middle: Number(middle) || MIDDLE });
  place(win);
};

// In full screen the system shows them in its own bar, and the interface can
// use the room they leave.
const watch = win => {
  const tell = full => () => {
    if (win.isDestroyed()) return;
    win.webContents.send('full-screen', full);
    if (!full) place(win);
  };
  win.on('enter-full-screen', tell(true));
  win.on('leave-full-screen', tell(false));
};

module.exports = { set, watch, start: { x: X, y: y(MIDDLE) } };
