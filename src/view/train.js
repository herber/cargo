// Cargo's train, in the colors of the app icon. It always stands on a track
// that runs off both sides of the page.
const light = require('./light');

const wheel = (x, r = 5) =>
  `<circle cx="${x}" cy="${59 - r}" r="${r}" class="t-steel"/><circle cx="${x}" cy="${59 - r}" r="${r}" fill="url(#round)"/><circle cx="${x}" cy="${59 - r}" r="${r * 0.4}" class="t-cab"/>`;

// The engine is the logo, brand/mark.svg, in color.
const engine = `<g transform="translate(21.92 -1.48) scale(0.28)">
  <path d="M60 92H72L64 44H112L104 92H116A20 20 0 0 0 136 72V56A24 24 0 0 1 160 32H212A24 24 0 0 1 236 56V180H221.81A42 42 0 0 0 138.19 180H121.66A32 32 0 0 0 62.34 180H52L20 212V180L36 156V116A24 24 0 0 1 60 92Z" class="t-boiler"/>
  <path d="M136 180V56A24 24 0 0 1 160 32H212A24 24 0 0 1 236 56V180H221.81A42 42 0 0 0 138.19 180Z" class="t-cab"/>
  <path d="M20 212V180L36 156V180H52Z" class="t-cab"/>
  <path d="M60 92H72L64 44H112L104 92H116A20 20 0 0 0 136 72V56A24 24 0 0 1 160 32H212A24 24 0 0 1 236 56V180H221.81A42 42 0 0 0 138.19 180H121.66A32 32 0 0 0 62.34 180H52L20 212V180L36 156V116A24 24 0 0 1 60 92Z" fill="url(#shade)"/>
  <path d="M172 58H200A10 10 0 0 1 210 68V92A10 10 0 0 1 200 102H172A10 10 0 0 1 162 92V68A10 10 0 0 1 172 58Z" class="t-glass"/>
  <rect x="162" y="58" width="48" height="44" rx="10" fill="url(#shine)"/>
  <path d="M112 92h12v52h-12z" class="t-copper"/><path d="M112 92h12v52h-12z" fill="url(#shade)"/>
  <circle cx="92" cy="192" r="22" class="t-steel"/><circle cx="92" cy="192" r="22" fill="url(#round)"/><circle cx="92" cy="192" r="9" class="t-cab"/><circle cx="180" cy="184" r="32" class="t-steel"/><circle cx="180" cy="184" r="32" fill="url(#round)"/><circle cx="180" cy="184" r="13" class="t-cab"/>
</g>`;

const carriage = x => `<g transform="translate(${x} 0)">
  <path d="M-8 49h8" class="t-link"/>
  <rect x="0" y="18" width="70" height="32" rx="4" class="t-cab"/><path d="M0 20h70v17H0z" class="t-cream"/><rect y="18" width="70" height="32" rx="4" fill="url(#shade)"/><rect x="-2" y="15" width="74" height="5" rx="2.500" class="t-boiler"/><rect x="-2" y="15" width="74" height="5" rx="2.5" fill="url(#shade)"/>
  ${[6, 22, 38, 54].map(w => `<rect x="${w}" y="24" width="10" height="10" rx="2" class="t-glass"/><rect x="${w}" y="24" width="10" height="10" rx="2" fill="url(#shine)"/>`).join('')}
  ${wheel(14)}${wheel(56)}
</g>`;

const signal =
  '<g><path d="M-22 59V16" class="t-post"/><rect x="-28" y="4" width="12" height="22" rx="6" class="t-boiler"/><circle cx="-22" cy="10" r="3.500" class="t-stop"/><circle cx="-22" cy="20" r="3.500" class="t-steel"/></g>';

// kind: 'home', 'error' (held at a red signal) or 'crash' (off the rails)
module.exports = (kind = 'home') => {
  light();
  const holder = document.createElement('div');
  holder.className = 'track';
  holder.innerHTML = `<svg viewBox="-9 0 292 60" width="292" height="60" aria-hidden="true">
    <ellipse cx="138" cy="59" rx="146" ry="4" fill="url(#ground)"/>${kind == 'error' ? signal : ''}${engine}${carriage(96)}
    ${kind == 'crash' ? `<g transform="rotate(9 176 58) translate(4 -3)">${carriage(176)}</g>` : carriage(176)}
  </svg>`;
  return holder;
};
