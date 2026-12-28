// The light every icon and the train stand in: it falls from above. Drawn once,
// and used by all of them through its name.
const defs = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <linearGradient id="fall" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".46"/><stop offset="1" stop-color="#fff" stop-opacity=".08"/></linearGradient>
  <mask id="lit" maskUnits="userSpaceOnUse" width="24" height="24"><path fill="url(#fall)" d="M0 0h24v24H0z"/></mask>
  <linearGradient id="shade" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".34"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient>
  <linearGradient id="shine" x2="1" y2="1"><stop stop-color="#fff" stop-opacity=".8"/><stop offset=".5" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <radialGradient id="round" cx=".38" cy=".3" r=".75"><stop stop-color="#fff" stop-opacity=".5"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".4"/></radialGradient>
  <radialGradient id="ground"><stop stop-opacity=".32"/><stop offset="1" stop-opacity="0"/></radialGradient>
</defs></svg>`;

let here = false;
module.exports = () => {
  if (here) return;
  here = true;
  document.body.insertAdjacentHTML('afterbegin', defs);
};
