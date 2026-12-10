/* Logos du bouton Démarrer. Les couleurs viennent du thème (--logo-a / --logo-b dans themes.css).
   Pour ajouter ton logo : ajoute une entrée dans LOGOS (dessin SVG en 24×24, utilise fill="url(#G)"). */
(() => {
  const LOGOS = {
    windows: { name: 'Windows', svg: `
      <rect x="2" y="2" width="9.4" height="9.4" rx="2.2" fill="url(#G)"/><rect x="12.6" y="2" width="9.4" height="9.4" rx="2.2" fill="url(#G)"/>
      <rect x="2" y="12.6" width="9.4" height="9.4" rx="2.2" fill="url(#G)"/><rect x="12.6" y="12.6" width="9.4" height="9.4" rx="2.2" fill="url(#G)"/>` },
    orbe: { name: 'Orbe', svg: `
      <circle cx="12" cy="12" r="10" fill="url(#G)"/>
      <ellipse cx="12" cy="7.2" rx="6.2" ry="3.6" fill="#fff" opacity=".45"/>
      <circle cx="12" cy="12" r="9.5" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width=".8"/>` },
    lune: { name: 'Lune', svg: `
      <path d="M15.5 2.6a9.6 9.6 0 1 0 6 13.8A8 8 0 0 1 15.5 2.6z" fill="url(#G)"/>
      <circle cx="19" cy="5" r="1.1" fill="url(#G)"/><circle cx="21.2" cy="9.6" r=".7" fill="url(#G)"/>` },
    diamant: { name: 'Diamant', svg: `
      <path d="M6.5 3h11l4.5 5.8L12 21.5 2 8.8z" fill="url(#G)"/>
      <path d="M2 8.8h20M8.6 8.8 12 21.5l3.4-12.7M6.5 3l2.1 5.8L12 3l3.4 5.8L17.5 3" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width=".9" stroke-linejoin="round"/>` },
    vague: { name: 'Vague', svg: `
      <path d="M2 9.5c2.5-3 5-3 7.5 0s5 3 7.5 0 3.5-2.4 5-1.6V12c-1.5-.8-2.5-.4-5 1.6s-5 3-7.5 0-5-3-7.5 0z" fill="url(#G)"/>
      <path d="M2 16.5c2.5-3 5-3 7.5 0s5 3 7.5 0 3.5-2.4 5-1.6V19c-1.5-.8-2.5-.4-5 1.6s-5 3-7.5 0-5-3-7.5 0z" fill="url(#G)" opacity=".7"/>
      <circle cx="17" cy="5" r="2.4" fill="url(#G)" opacity=".85"/>` },
    fleur: { name: 'Fleur', svg: `
      <g fill="url(#G)"><ellipse cx="12" cy="6.3" rx="3.7" ry="5"/><ellipse cx="12" cy="17.7" rx="3.7" ry="5"/>
      <ellipse cx="6.3" cy="12" rx="5" ry="3.7"/><ellipse cx="17.7" cy="12" rx="5" ry="3.7"/></g>
      <circle cx="12" cy="12" r="2.6" fill="#fff" opacity=".85"/>` },
    feuille: { name: 'Feuille', svg: `
      <path d="M20.5 3.2C9 3 3.2 8.8 3.5 17.3c0 1.3.3 2.3.6 3.2 1.2-4.3 4.6-8.2 9-10.3-3.6 2.6-6 6-7 10C16 21 21 14 20.5 3.2z" fill="url(#G)"/>` },
    etoile: { name: 'Étoile', svg: `
      <path d="M12 1.5c.9 5.2 2.6 7.6 7.8 8.6l2.7.4-2.7.4c-5.2 1-6.9 3.4-7.8 8.6-.9-5.2-2.6-7.6-7.8-8.6L1.5 10.5l2.7-.4c5.2-1 6.9-3.4 7.8-8.6z" fill="url(#G)"/>
      <path d="M19.5 15.5c.3 1.9 1 2.7 2.9 3-1.9.3-2.6 1.1-2.9 3-.3-1.9-1-2.7-2.9-3 1.9-.3 2.6-1.1 2.9-3z" fill="url(#G)" opacity=".8"/>` },
    soleil: { name: 'Soleil', svg: `
      <circle cx="12" cy="12" r="5.2" fill="url(#G)"/>
      <g stroke="url(#G)" stroke-width="2.2" stroke-linecap="round"><path d="M12 1.8v2.6M12 19.6v2.6M1.8 12h2.6M19.6 12h2.6M4.8 4.8l1.8 1.8M17.4 17.4l1.8 1.8M4.8 19.2l1.8-1.8M17.4 6.6l1.8-1.8"/></g>` },
    coeur: { name: 'Cœur', svg: `
      <path d="M12 21s-8.8-5.4-9.9-11.3C1.3 5.4 4.2 3 7.2 3 9.4 3 11 4.3 12 6c1-1.7 2.6-3 4.8-3 3 0 5.9 2.4 5.1 6.7C20.8 15.6 12 21 12 21z" fill="url(#G)"/>
      <ellipse cx="7.6" cy="7.6" rx="2.4" ry="1.6" fill="#fff" opacity=".4" transform="rotate(-30 7.6 7.6)"/>` },
    pomme: { name: 'Pépin', svg: `
      <path d="M12 6.2c1.6-1.3 3.7-1.6 5.3-.8 2.9 1.4 3.6 5.4 2.2 9.3C18.2 18.4 15.8 21 13.8 21c-1 0-1.3-.5-1.8-.5s-.8.5-1.8.5c-2 0-4.4-2.6-5.7-6.3C3.1 10.8 3.8 6.8 6.7 5.4c1.6-.8 3.7-.5 5.3.8z" fill="url(#G)"/>
      <path d="M12.3 5.6c.2-2 1.4-3.5 3.4-3.9-.1 2-1.3 3.6-3.4 3.9z" fill="url(#G)"/>` },
  };

  // Logo par défaut de chaque thème
  const THEME_LOGO = {
    'auto': 'windows', 'clair': 'windows', 'sombre': 'lune', 'cristal': 'diamant',
    'mat-graphite': 'orbe', 'mat-creme': 'coeur', 'mat-ocean': 'vague', 'mat-rose': 'fleur',
    'mat-menthe': 'feuille', 'mat-lavande': 'etoile', 'mat-sunset': 'soleil',
  };

  // Couleurs du dégradé du logo pour chaque thème [début, fin]
  const COLORS = {
    'auto': ['#7fd3ff', '#1a7cf0'], 'clair': ['#58b6ff', '#0a5fd0'], 'sombre': ['#fff4c2', '#b9a7ff'],
    'cristal': ['#e6fbff', '#7fd8ff'], 'mat-graphite': ['#c9d6ff', '#5a6a9a'], 'mat-creme': ['#f0a46a', '#b8542a'],
    'mat-ocean': ['#9ff0ff', '#2aa8e0'], 'mat-rose': ['#fff0f6', '#ff9cc4'], 'mat-menthe': ['#3fcf98', '#0b6e52'],
    'mat-lavande': ['#ffffff', '#d8ccff'], 'mat-sunset': ['#fff6b0', '#ffb347'],
  };
  // Applique les couleurs du thème sur un élément (et ses logos)
  // Palettes au choix pour le logo (au lieu d'autres symboles : le même logo, d'autres couleurs)
  const PALETTES = {
    classique: { name: 'Classique', quad: ['#f25022', '#7fba00', '#00a4ef', '#ffb900'] },
    arcenciel: { name: 'Arc-en-ciel', stops: ['#ff5f6d', '#ffc371', '#47e891', '#2fa8ff', '#a66bff'] },
    bleu: { name: 'Bleu', ab: ['#7fd3ff', '#1a7cf0'] }, violet: { name: 'Violet', ab: ['#d9b8ff', '#7b3fe4'] },
    rose: { name: 'Rose', ab: ['#ffc2dd', '#ff4f9a'] }, rouge: { name: 'Rouge', ab: ['#ff9a8b', '#e0262f'] },
    orange: { name: 'Orange', ab: ['#ffd29a', '#ff7a1a'] }, jaune: { name: 'Jaune', ab: ['#fff6a8', '#f5b800'] },
    vert: { name: 'Vert', ab: ['#b6f5a3', '#1fae4b'] }, turquoise: { name: 'Turquoise', ab: ['#a8fff2', '#0fb5b0'] },
    blanc: { name: 'Blanc', ab: ['#ffffff', '#cfd8e6'] }, noir: { name: 'Noir', ab: ['#6b6f7a', '#111317'] },
  };
  // Une couleur perso (#rrggbb) → dégradé du clair au foncé
  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    const m = (c) => Math.round(f > 0 ? c + (255 - c) * f : c * (1 + f));
    return '#' + [m(r), m(g), m(b)].map((c) => c.toString(16).padStart(2, '0')).join('');
  }
  // Applique les couleurs (thème ou palette choisie) sur un élément et ses logos
  function applyColors(el, theme, color) {
    let [a, b] = COLORS[theme] || COLORS.auto;
    const p = PALETTES[color];
    if (p && p.ab) [a, b] = p.ab;
    else if (p && p.stops) [a, b] = [p.stops[0], p.stops[p.stops.length - 1]];
    else if (/^#[0-9a-f]{6}$/i.test(color || '')) [a, b] = [shade(color, .45), shade(color, -.25)];
    el.style.setProperty('--logo-a', a); el.style.setProperty('--logo-b', b);
  }

  let uid = 0;
  function svg(id, size = 24, color) {
    const logo = LOGOS[id] || LOGOS.windows;
    const g = 'lg' + (uid++);
    const p = PALETTES[color];
    let body = logo.svg.replace(/url\(#G\)/g, `url(#${g})`);
    // « Classique » : chaque carreau du logo Windows a sa couleur
    if (p && p.quad && (id === 'windows')) { body = body.split(`url(#${g})`).reduce((acc, part, k) => acc + p.quad[(k - 1) % 4] + part); }
    const stops = p && (p.stops || p.quad)
      ? (p.stops || p.quad).map((c, i, a) => `<stop offset="${i / (a.length - 1)}" stop-color="${c}"/>`).join('')
      : '<stop offset="0" style="stop-color:var(--logo-a)"/><stop offset="1" style="stop-color:var(--logo-b)"/>';
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}">
      <defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1">${stops}</linearGradient></defs>${body}</svg>`;
  }

  // Choix effectif : « theme » = celui du thème actif
  function resolve(choice, theme) { return choice && choice !== 'theme' && LOGOS[choice] ? choice : (THEME_LOGO[theme] || 'windows'); }

  window.StartLogos = { LOGOS, THEME_LOGO, COLORS, PALETTES, svg, resolve, applyColors };
})();
