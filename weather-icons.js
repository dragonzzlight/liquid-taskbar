/* Icônes météo en couleur (SVG 32×32), partagées par la barre et le panneau. */
(() => {
  const sun = '<circle cx="16" cy="16" r="6.5" fill="url(#ws)"/><g stroke="#ffc53d" stroke-width="2.2" stroke-linecap="round"><path d="M16 3v3.5M16 25.5V29M3 16h3.5M25.5 16H29M6.8 6.8l2.5 2.5M22.7 22.7l2.5 2.5M6.8 25.2l2.5-2.5M22.7 9.3l2.5-2.5"/></g>';
  const moon = '<path d="M20.5 5.5a10.5 10.5 0 1 0 6 16.5A9 9 0 0 1 20.5 5.5z" fill="url(#wm)"/>';
  const cloud = (y = 0, o = 1) => `<path transform="translate(0 ${y})" opacity="${o}" d="M9.5 26h14a5.5 5.5 0 0 0 .6-11 7.5 7.5 0 0 0-14.3 2.2A4.5 4.5 0 0 0 9.5 26z" fill="url(#wc)"/>`;
  const drops = '<g stroke="#4aa8ff" stroke-width="2" stroke-linecap="round"><path d="M11 27.5l-1.5 3M16.5 27.5l-1.5 3M22 27.5l-1.5 3"/></g>';
  const flakes = '<g fill="#bfe3ff"><circle cx="11" cy="29" r="1.5"/><circle cx="16.5" cy="30.5" r="1.5"/><circle cx="22" cy="29" r="1.5"/></g>';
  const DEFS = '<defs><radialGradient id="ws" cx=".35" cy=".35"><stop offset="0" stop-color="#fff3a3"/><stop offset="1" stop-color="#ffb21e"/></radialGradient>' +
    '<linearGradient id="wm" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff6d6"/><stop offset="1" stop-color="#c9b8ff"/></linearGradient>' +
    '<linearGradient id="wc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#c8d4e6"/></linearGradient></defs>';
  const ICONS = {
    sun, moon,
    'sun-cloud': `<g transform="translate(-4 -4) scale(.8)">${sun}</g>${cloud(2)}`,
    'moon-cloud': `<g transform="translate(-3 -4) scale(.8)">${moon}</g>${cloud(2)}`,
    cloud: cloud(-2, 1) + `<g transform="translate(-5 -7) scale(.7)" opacity=".7">${cloud()}</g>`,
    fog: cloud(-4) + '<g stroke="#d9e2ee" stroke-width="2" stroke-linecap="round"><path d="M6 26h20M9 30h14"/></g>',
    drizzle: cloud(-4) + '<g stroke="#4aa8ff" stroke-width="1.8" stroke-linecap="round"><path d="M12 26l-1 2M18 26l-1 2"/></g>',
    rain: cloud(-4) + drops,
    snow: cloud(-4) + flakes,
    storm: cloud(-4) + '<path d="M17 21l-4 6h3.5l-2 5 6-7h-3.5l2-4z" fill="#ffd23d"/>',
  };
  let n = 0;
  function svg(name, size = 24) {
    const id = 'w' + (n++);
    return `<svg viewBox="0 0 32 32" width="${size}" height="${size}">${(DEFS + (ICONS[name] || ICONS.cloud)).replace(/id="w([smc])"/g, `id="$1${id}"`).replace(/url\(#w([smc])\)/g, `url(#$1${id})`)}</svg>`;
  }
  window.WeatherIcons = { svg };
})();
