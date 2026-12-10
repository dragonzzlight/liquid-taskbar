const VK = { WIN: 0x5B, S: 0x53, A: 0x41, N: 0x4E, D: 0x44 };
const $ = (id) => document.getElementById(id);

// Effet verre sur les deux pilules (voir glass.js)
new LiquidGlass.Glass($('main'));
new LiquidGlass.Glass($('tray'));
new LiquidGlass.Glass($('strip')); // bande pleine largeur (style « étendu »)
new LiquidGlass.Glass($('left'));  // météo

let settings = {};
let media = { active: false };

// Si la pilule centrale devient trop large, on la décale pour ne pas passer sous la pilule de droite
function layout() {
  const main = $('main'), tray = $('tray');
  const gap = 12, w = main.offsetWidth, trayLeft = tray.offsetLeft;
  const centeredLeft = (innerWidth - w) / 2;
  const shift = Math.max(0, centeredLeft + w + gap - trayLeft);
  const lp = $('left'), minLeft = lp.hidden ? 10 : lp.offsetLeft + lp.offsetWidth + gap;
  const left = Math.max(minLeft, centeredLeft - shift);
  main.style.transform = `translateX(${left - centeredLeft}px)`;
  main.style.maxWidth = (trayLeft - gap - minLeft) + 'px';
}
new ResizeObserver(layout).observe($('main'));
new ResizeObserver(layout).observe($('tray'));
new ResizeObserver(layout).observe($('left'));
addEventListener('resize', layout);

/* =====================================================================
   APPLICATIONS
   ===================================================================== */
let pins = [];
let groups = new Map();     // clé -> [fenêtres]
let activeHwnd = 0;
const extraOrder = [];      // ordre d'apparition des applis non épinglées
const els = new Map();      // clé -> élément bouton

const GENERIC_ICON = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9ad"/><stop offset="1" stop-color="#57a"/></linearGradient></defs><rect x="3" y="5" width="26" height="22" rx="5" fill="url(#g)"/><rect x="3" y="5" width="26" height="6" rx="3" fill="#fff" opacity=".35"/></svg>');

const keyOf = (w) => /applicationframehost\.exe$/i.test(w.path) || !w.path ? 'hwnd:' + w.hwnd : exeKey(w.path);
// Les fenêtres d'applis UWP gardent leur propre groupe
function exeKey(p) { return (p.split(/[\\/]/).pop() || '').toLowerCase(); }
const exeName = (p) => (p.split('\\').pop() || '').replace(/\.exe$/i, '');

function makeItem(key, iconPath, name) {
  const b = document.createElement('button');
  b.className = 'item enter';
  b.dataset.key = key;
  const img = document.createElement('img');
  img.src = GENERIC_ICON; img.draggable = false;
  b.append(img);
  const dot = document.createElement('i'); dot.className = 'dot'; dot.hidden = true; b.append(dot);
  window.bar.icon(iconPath).then((url) => { if (url) img.src = url; });
  b._name = name;
  b.addEventListener('animationend', () => b.classList.remove('enter'), { once: true });
  b.addEventListener('click', () => onAppClick(key));
  b.addEventListener('auxclick', (e) => { if (e.button === 1) { const l = launchTarget(key); if (l) window.bar.launch(l, originOf(b)); } });
  b.addEventListener('contextmenu', (e) => {
    e.preventDefault(); e.stopPropagation();
    const ws = groups.get(key) || [], p = pinFor(key);
    window.bar.menuApp({ name: p ? p.name : tipFor(key), launch: launchTarget(key), hwnds: ws.map((w) => w.hwnd), pinned: p ? p.lnk : null, exe: ws[0] && ws[0].path && !key.startsWith('hwnd:') ? ws[0].path : null });
  });
  return b;
}

function pinFor(key) { return pins.find((p) => p.key === key); }
function launchTarget(key) {
  const p = pinFor(key); if (p) return p.lnk;
  const ws = groups.get(key);
  return ws && ws[0] && ws[0].path && !key.startsWith('hwnd:') ? ws[0].path : null;
}
function tipFor(key) {
  const ws = groups.get(key) || [];
  const active = ws.find((w) => w.hwnd === activeHwnd);
  if (ws.length) return (active || ws[0]).title + (ws.length > 1 ? `  (${ws.length} fenêtres)` : '');
  const p = pinFor(key); return p ? p.name : key;
}

// Position de l'icône à l'écran : point de départ de l'animation d'ouverture
function originOf(el) {
  if (!el) return null;
  const r = el.getBoundingClientRect(), img = el.querySelector('img');
  return { x: Math.round(screenX + r.left), y: Math.round(screenY + r.top), w: Math.round(r.width), h: Math.round(r.height), icon: img ? img.src : '' };
}
function onAppClick(key) {
  const ws = groups.get(key) || [], el = els.get(key);
  if (!ws.length) {
    const l = launchTarget(key); if (!l) return;
    window.bar.launch(l, originOf(el));
    if (el) { el.classList.add('launching'); setTimeout(() => el.classList.remove('launching'), 6000); } // rebondit en attendant
    return;
  }
  const idx = ws.findIndex((w) => w.hwnd === activeHwnd);
  if (idx === -1) window.bar.focus(ws[0].hwnd, originOf(el));
  else if (ws.length > 1) window.bar.focus(ws[ws.length - 1].hwnd); // fait défiler les fenêtres
  else window.bar.minimize(ws[idx].hwnd);
}

function render() {
  const keys = pins.map((p) => p.key);
  for (const k of groups.keys()) if (!keys.includes(k) && !extraOrder.includes(k)) extraOrder.push(k);
  for (let i = extraOrder.length - 1; i >= 0; i--) if (!groups.has(extraOrder[i])) extraOrder.splice(i, 1);
  const order = [...keys, ...extraOrder];

  const apps = $('apps');
  for (const [k, el] of els) if (!order.includes(k)) { el.remove(); els.delete(k); }
  order.forEach((k, i) => {
    let el = els.get(k);
    if (!el) {
      const p = pinFor(k); const w = (groups.get(k) || [])[0];
      el = makeItem(k, p ? [p.iconObj, p.icon, p.target, p.lnk].filter(Boolean) : (w && w.path), p ? p.name : exeName(w ? w.path : ''));
      els.set(k, el);
    }
    if (apps.children[i] !== el) apps.insertBefore(el, apps.children[i] || null);
    const ws = groups.get(k) || [];
    el.querySelector('.dot').hidden = !ws.length;
    if (ws.length) el.classList.remove('launching');
    el.classList.toggle('active', ws.some((w) => w.hwnd === activeHwnd));
  });
}

const LANGS = { 0x0409: 'ENG', 0x0809: 'ENG', 0x1009: 'ENG', 0x040C: 'FRA', 0x0C0C: 'FRA', 0x080C: 'FRA', 0x100C: 'FRA',
  0x0407: 'DEU', 0x0410: 'ITA', 0x0C0A: 'ESP', 0x040A: 'ESP', 0x0816: 'POR', 0x0416: 'POR', 0x0401: 'ARA', 0x0413: 'NLD', 0x0419: 'RUS' };

window.bar.onState((s) => {
  activeHwnd = s.active;
  groups = new Map();
  for (const w of s.windows) { const k = keyOf(w); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(w); }
  $('lang').textContent = LANGS[s.lang] || s.lang.toString(16).toUpperCase();
  render();
});

/* =====================================================================
   BARRE : démarrer, recherche, horloge, batterie, souris, info-bulles
   ===================================================================== */
// Panneaux Liquid Glass (ou ceux de Windows si l'option est désactivée dans les paramètres)
const panelOr = (panel, keys) => () => settings.customPanels ? window.bar.flyout(panel) : window.bar.keys(keys);
$('start').onclick = panelOr('start', [VK.WIN]);
$('settingsBtn').onclick = () => window.bar.openSettings();
$('trayMore').onclick = () => window.bar.flyout('tray');
// clic droit sur Démarrer : le menu « Win+X » en verre, comme sur Windows
$('start').addEventListener('contextmenu', (e) => {
  if (!settings.customPanels) return;
  e.preventDefault(); e.stopPropagation(); window.bar.flyout('winx');
});
$('search').onclick = () => window.bar.flyout('search'); // Win+S ne marche pas quand la barre Windows est cachée
$('quick').onclick = $('lang').onclick = panelOr('quick', [VK.WIN, VK.A]);
$('clock').onclick = panelOr('calendar', [VK.WIN, VK.N]);
$('desktop').onclick = () => window.bar.keys([VK.WIN, VK.D]);
document.querySelectorAll('.glass').forEach((g) => g.addEventListener('contextmenu', (e) => { e.preventDefault(); window.bar.menuBar(); }));

function tick() {
  const now = new Date();
  $('time').textContent = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const p = (n) => String(n).padStart(2, '0');
  $('date').textContent = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}
tick(); setInterval(tick, 1000);

if (navigator.getBattery) navigator.getBattery().then((b) => {
  const upd = () => {
    const hasBattery = !(b.charging && b.level === 1 && b.chargingTime === 0);
    $('battery').hidden = !hasBattery;
    $('batlvl').setAttribute('width', Math.max(1.5, 18 * b.level));
    $('batlvl').setAttribute('fill', b.level < 0.2 && !b.charging ? '#ff5a4e' : 'currentColor');
    $('batchg').hidden = !b.charging;
    $('quick').dataset.tip = `Paramètres rapides — batterie ${Math.round(b.level * 100)} %${b.charging ? ' (en charge)' : ''}`;
  };
  ['levelchange', 'chargingchange'].forEach((ev) => b.addEventListener(ev, upd)); upd();
});

// Clics traversants hors des pilules : on envoie leurs zones au processus principal, qui teste le curseur
function sendHitRects() {
  const rects = [...document.querySelectorAll('.glass')].filter((g) => g.offsetParent).map((g) => {
    const r = g.getBoundingClientRect();
    return { x: Math.floor(r.left), y: Math.floor(r.top), w: Math.ceil(r.width), h: Math.ceil(r.height) };
  });
  const json = JSON.stringify(rects);
  if (json !== sendHitRects.last) { sendHitRects.last = json; window.bar.hitRects(rects); }
  // positions du bouton Démarrer et de la flèche (pour placer les panneaux au bon endroit)
  const sr = $('start').getBoundingClientRect(), tr = $('trayMore').getBoundingClientRect();
  const sx = Math.round(screenX + sr.left), tx = Math.round(screenX + tr.left + tr.width / 2);
  if (sx !== sendHitRects.sx) { sendHitRects.sx = sx; window.bar.startPos(sx); }
  if (tx !== sendHitRects.tx) { sendHitRects.tx = tx; window.bar.trayPos(tx); }
}
setInterval(sendHitRects, 250);
document.addEventListener('mouseleave', hideTip);

const tip = $('tooltip');
let tipTimer;
function hideTip() { clearTimeout(tipTimer); tip.classList.remove('show'); }
document.addEventListener('mouseover', (e) => {
  const t = e.target.closest('.item, [data-tip]');
  if (!t) return hideTip();
  clearTimeout(tipTimer);
  tipTimer = setTimeout(() => {
    tip.textContent = t.dataset.key ? tipFor(t.dataset.key) : t.dataset.tip;
    const r = t.getBoundingClientRect();
    tip.classList.add('show');
    const left = Math.min(innerWidth - tip.offsetWidth - 8, Math.max(8, r.left + r.width / 2 - tip.offsetWidth / 2));
    tip.style.left = left + 'px';
  }, 350);
});
document.addEventListener('mousedown', hideTip);

/* =====================================================================
   MUSIQUE (widget dans la barre)
   ===================================================================== */
MediaUI.bind($('media'));
$('detach').onclick = (e) => { e.stopPropagation(); window.bar.setSettings({ playerDetached: true }); };
function renderMedia() {
  const on = settings.showMedia && !settings.playerDetached;
  const show = on && media.active;
  $('media').hidden = !show;
  $('musicBtn').hidden = !(on && !media.active); // rien ne joue : bouton pour lancer un service
  $('mediaSep').hidden = !on;
  if (show) MediaUI.render($('media'), media);
}
$('musicBtn').onclick = () => window.bar.menuServices();

// Glisser le widget (pochette / titre) vers le haut pour le détacher en lecteur.
// Dès que ça bouge, c'est le processus principal qui suit le curseur jusqu'au relâchement.
let drag = null, justDragged = 0;
// pas de « clic » juste après un glisser
document.addEventListener('click', (ev) => { if (Date.now() - justDragged < 350) ev.stopPropagation(); }, true);
const mw = $('media');
mw.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || e.target.closest('button, .m-progress')) return;
  drag = { x: e.screenX, y: e.screenY, started: false };
  window.bar.barHold(true);
});
document.addEventListener('pointermove', (e) => {
  if (!drag || drag.started) return;
  if (Math.hypot(e.screenX - drag.x, e.screenY - drag.y) > 10) {
    drag.started = true; mw.classList.add('dragging'); hideTip();
    window.bar.mediaDrag('start', e.screenX, e.screenY);
  }
});
document.addEventListener('pointerup', () => { if (drag && !drag.started) { drag = null; window.bar.barHold(false); } });
window.bar.onDragDone(() => {
  if (drag && drag.started) justDragged = Date.now();
  mw.classList.remove('dragging'); drag = null; window.bar.barHold(false);
});
// Pendant qu'on survole la barre avec le lecteur : elle s'illumine
window.bar.onDockHint((on) => $('main').classList.toggle('dock-target', on));
window.bar.onMedia((m) => { media = m; renderMedia(); });

/* =====================================================================
   PARAMÈTRES (thème, bouton Démarrer, taille des icônes…)
   ===================================================================== */
function applySettings(s) {
  settings = s;
  document.body.classList.toggle('extended', s.barStyle !== 'floating');
  LiquidGlass.setTheme(s.theme, s.refraction, { frost: s.frost });
  document.body.style.setProperty('--icon', (s.iconSize || 28) + 'px');
  $('search').hidden = !s.showSearch;
  // Logo Démarrer : selon le thème, un logo choisi, ou ton image perso
  const logoId = StartLogos.resolve(s.startLogo, s.theme);
  StartLogos.applyColors(document.body, s.theme, s.logoColor);
  const logoKey = logoId + (s.iconSize || 28) + (s.logoColor || '');
  if ($('startLogo').dataset.id !== logoKey) {
    $('startLogo').innerHTML = StartLogos.svg(logoId, (s.iconSize || 28) - 2, s.logoColor);
    $('startLogo').dataset.id = logoKey;
  }
  const img = $('startImg');
  if (s.startImage) {
    img.src = 'file:///' + s.startImage.replace(/\\/g, '/') + '?t=' + Date.now();
    img.hidden = false; $('startLogo').style.display = 'none';
  } else { img.hidden = true; img.removeAttribute('src'); $('startLogo').style.display = ''; }
  $('left').hidden = !s.showWeather; layout();
  renderMedia();
}
window.bar.onSettings(applySettings);

(async () => {
  const init = await window.bar.init();
  setPins(init.pins);
  renderWeather(init.weather);
  media = init.media;
  applySettings(init.settings);
  render();
  await LiquidGlass.start(init.display);
})();

/* =====================================================================
   ÉPINGLES (mises à jour quand on épingle / désépingle)
   ===================================================================== */
function setPins(list) {
  pins = list.map((p) => ({ ...p, name: p.name.trim() || exeName(p.target) || 'Application',
    key: p.aumid ? 'aumid:' + p.aumid : p.target ? exeKey(p.target) : p.lnk }));
}
window.bar.onPins((list) => {
  setPins(list);
  for (const el of els.values()) el.remove();
  els.clear(); render();
});

/* =====================================================================
   MÉTÉO + PANNEAU À GLISSER
   ===================================================================== */
function renderWeather(w) {
  if (!w) { $('wIcon').innerHTML = WeatherIcons.svg('sun-cloud', 26); $('wTemp').textContent = 'Météo'; $('wLabel').textContent = 'Choisis ta ville'; return; }
  $('wIcon').innerHTML = WeatherIcons.svg(w.icon, 26);
  $('wTemp').textContent = w.temp + '°';
  $('wLabel').textContent = w.label;
  $('weather').dataset.tip = `${w.city} · ${w.label} · ressenti ${w.feels}°`;
}
window.bar.onWeather(renderWeather);
$('weather').onclick = () => window.bar.flyout('dash');

// Glisser vers le haut n'importe où sur la barre (hors boutons) → ouvre le panneau, comme sur un téléphone
let swipe = null;
document.addEventListener('pointerdown', (e) => {
  if (!settings.dashSwipe || e.button !== 0) return;
  if (e.target.closest('#apps .item, .media-widget, #start, #search, .tray-btn, #desktop')) return;
  swipe = { y: e.screenY, x: e.screenX, done: false };
  window.bar.barHold(true);
});
document.addEventListener('pointermove', (e) => {
  if (!swipe || swipe.done) return;
  const dy = e.screenY - swipe.y;
  if (dy < 0) { document.body.classList.add('swiping'); document.body.style.setProperty('--swipe', Math.max(dy / 3, -14) + 'px'); }
  if (dy < -30 && Math.abs(e.screenX - swipe.x) < 120) {
    swipe.done = true; window.bar.flyout('dash'); justDragged = Date.now();
  }
});
document.addEventListener('pointerup', () => {
  if (!swipe) return;
  swipe = null; document.body.classList.remove('swiping'); document.body.style.removeProperty('--swipe');
  window.bar.barHold(false);
});
