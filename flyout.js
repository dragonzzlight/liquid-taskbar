// Panneaux Liquid Glass : Démarrer, réglages rapides, calendrier (une seule fenêtre, une vue à la fois).
const $ = (id) => document.getElementById(id);
const KEYS = { 'win+a': [0x5B, 0x41], 'win+n': [0x5B, 0x4E], 'win+s': [0x5B, 0x53], 'win+d': [0x5B, 0x44] };
const panel = $('panel');
new LiquidGlass.Glass(panel);

let current = null;
let pauseTimer = null;
window.bar.onPanel((name) => {
  clearTimeout(pauseTimer); LiquidGlass.resume();
  current = name;
  document.body.dataset.panel = name;
  document.querySelectorAll('.view').forEach((v) => { v.hidden = v.id !== name; });
  panel.classList.remove('show');
  requestAnimationFrame(() => requestAnimationFrame(() => panel.classList.add('show')));
  if (name === 'search') { current = 'start'; $('start').hidden = false; }
  ({ start: openStart, search: openStart, quick: openQuick, calendar: openCalendar, tray: openTray, run: openRun, winx: openWinx, ctx: () => {}, dash: openDash })[name]();
});
window.bar.onPanelHide(() => {
  panel.classList.remove('show'); disarmPower();
  clearTimeout(pauseTimer); pauseTimer = setTimeout(() => LiquidGlass.pause(), 20000);
});
addEventListener('keydown', (e) => { if (e.key === 'Escape') window.bar.flyoutHide(); });

// Boutons génériques : ouvrir une page des paramètres Windows / raccourci clavier
document.addEventListener('click', (e) => {
  const o = e.target.closest('[data-open]'); if (o) return window.bar.sys('open', o.dataset.open);
  const k = e.target.closest('[data-keys]'); if (k) return window.bar.sys('keys', KEYS[k.dataset.keys]);
});

/* =====================================================================
   DÉMARRER
   ===================================================================== */
let apps = [], shown = [], selIdx = 0;
const GENERIC = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x="3" y="5" width="26" height="22" rx="6" fill="#8aa4d6"/><rect x="3" y="5" width="26" height="7" rx="3.5" fill="#fff" opacity=".35"/></svg>');

// Les icônes se chargent seulement quand elles deviennent visibles
const io = new IntersectionObserver((entries) => {
  for (const en of entries) {
    if (!en.isIntersecting) continue;
    const el = en.target; io.unobserve(el);
    const a = el._app;
    if (a.icons && a.icons.length) window.bar.icon(a.icons).then((u) => { if (u) el.querySelector('img').src = u; });
  }
}, { root: $('apps') });

function norm(s) { return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }

function renderApps() {
  const q = norm($('q').value.trim());
  shown = q ? apps.filter((a) => norm(a.name).includes(q))
    .sort((a, b) => norm(a.name).startsWith(q) === norm(b.name).startsWith(q) ? 0 : norm(a.name).startsWith(q) ? -1 : 1) : apps;
  $('appsTitle').textContent = q ? `Applications (${shown.length})` : 'Toutes les applications';
  const raw = $('q').value.trim();
  $('searchActions').hidden = !raw;
  $('webSearch').querySelector('span').textContent = `Rechercher « ${raw} » sur le web`;
  $('fileSearch').querySelector('span').textContent = `Rechercher « ${raw} » dans mes fichiers`;
  const box = $('apps');
  box.innerHTML = '';
  if (!shown.length) { box.innerHTML = `<div class="empty">${apps.length ? 'Aucune appli trouvée — Entrée pour chercher sur le web' : 'Chargement des applications…'}</div>`; return; }
  selIdx = 0;
  shown.forEach((a, i) => {
    const b = document.createElement('button');
    b.className = 'app' + (q && i === 0 ? ' sel' : '');
    b.innerHTML = `<img src="${GENERIC}" draggable="false"><span></span>`;
    b.querySelector('span').textContent = a.name;
    b.title = a.name;
    b._app = a;
    b.onclick = () => launch(a, b);
    b.oncontextmenu = (e) => { e.preventDefault(); window.bar.extras('app-menu', a); };
    box.append(b); io.observe(b);
  });
}
function launch(a, el) {
  $('q').value = '';
  if (!el) el = $('apps').querySelector('.app.sel') || $('apps').querySelector('.app');
  let origin = null;
  if (el) {
    const r = el.querySelector('img').getBoundingClientRect();
    origin = { x: Math.round(screenX + r.left), y: Math.round(screenY + r.top), w: Math.round(r.width), h: Math.round(r.height), icon: el.querySelector('img').src };
  }
  window.bar.sys('launch-app', { ...a, origin });
}

$('q').addEventListener('input', renderApps);
$('q').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    if (shown.length && $('q').value.trim()) launch(shown[selIdx] || shown[0]);
    else if ($('q').value.trim()) window.bar.sys('web-search', $('q').value.trim());
  } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 6, ArrowUp: -6 }[e.key];
    selIdx = Math.max(0, Math.min(shown.length - 1, selIdx + step));
    $('apps').querySelectorAll('.app').forEach((el, i) => el.classList.toggle('sel', i === selIdx));
    const el = $('apps').children[selIdx]; if (el) el.scrollIntoView({ block: 'nearest' });
    e.preventDefault();
  }
});
$('winSearch').onclick = () => window.bar.sys('file-search', $('q').value.trim());
$('webSearch').onclick = () => { const q = $('q').value.trim(); $('q').value = ''; window.bar.sys('web-search', q); };
$('fileSearch').onclick = () => { const q = $('q').value.trim(); $('q').value = ''; window.bar.sys('file-search', q); };

async function openStart() {
  $('q').value = '';
  setTimeout(() => $('q').focus(), 60);
  if (!apps.length) {
    renderApps();
    apps = await window.bar.sys('apps');
  }
  renderApps();
  $('apps').scrollTop = 0;
}

// Alimentation : les actions qui ferment la session demandent un 2e clic
let armed = null, armTimer = null;
function disarmPower() { if (armed) armed.classList.remove('armed'); armed = null; $('powerHint').textContent = ''; clearTimeout(armTimer); }
document.querySelectorAll('.pbtn').forEach((b) => {
  b.addEventListener('mouseenter', () => { if (!armed) $('powerHint').textContent = b.dataset.label; });
  b.addEventListener('mouseleave', () => { if (!armed) $('powerHint').textContent = ''; });
  b.onclick = () => {
    if (b.dataset.confirm && armed !== b) {
      disarmPower(); armed = b; b.classList.add('armed');
      $('powerHint').textContent = `Clique encore pour ${b.dataset.label.toLowerCase()}`;
      armTimer = setTimeout(disarmPower, 4000);
      return;
    }
    disarmPower();
    window.bar.sys('power', b.dataset.power);
  };
});
window.bar.sys('user').then((u) => { $('userName').textContent = u; $('avatar').textContent = (u || '?')[0].toUpperCase(); });

/* =====================================================================
   RÉGLAGES RAPIDES
   ===================================================================== */
function setRange(el, v) { el.value = v; el.style.setProperty('--v', v + '%'); }

// Volume
let volDragging = false;
function showVolume(v) {
  if (!v) return;
  if (!volDragging) setRange($('vol'), Math.round(v.level * 100));
  $('volVal').textContent = v.muted ? '—' : Math.round(v.level * 100);
  $('volWaves').toggleAttribute('hidden', v.muted);
  $('volMuted').toggleAttribute('hidden', !v.muted);
}
$('vol').addEventListener('input', (e) => {
  volDragging = true; setRange(e.target, e.target.value);
  $('volVal').textContent = e.target.value;
  window.bar.media('vol ' + (e.target.value / 100).toFixed(3));
});
$('vol').addEventListener('change', () => { volDragging = false; });
$('muteBtn').onclick = () => window.bar.media('mute');
window.bar.onVolume(showVolume);

// Luminosité (écrans de portable)
$('bright').addEventListener('input', (e) => {
  setRange(e.target, e.target.value); $('brightVal').textContent = e.target.value;
  window.bar.sys('bright-set', +e.target.value);
});

// Batterie
if (navigator.getBattery) navigator.getBattery().then((b) => {
  const upd = () => {
    const noBattery = b.charging && b.level === 1 && b.chargingTime === 0;
    $('batt').textContent = noBattery ? '' : `🔋 ${Math.round(b.level * 100)} %${b.charging ? ' · en charge' : ''}`;
  };
  b.addEventListener('levelchange', upd); b.addEventListener('chargingchange', upd); upd();
});

async function refreshWifiTile() {
  const w = await window.bar.sys('wifi-status');
  $('tWifi').classList.toggle('on', !!w.connected);
  $('wifiName').textContent = !w.available ? 'Indisponible' : w.connected ? `${w.ssid} · ${w.signal} %` : 'Non connecté';
}

async function openQuick() {
  $('wifiView').hidden = true; $('quickMain').hidden = false;
  showVolume(await window.bar.volumeGet());
  refreshWifiTile();
  const br = await window.bar.sys('bright-get');
  $('brightRow').hidden = br == null;
  if (br != null) { setRange($('bright'), br); $('brightVal').textContent = br; }
}

// Liste des réseaux Wi-Fi
const bars = (s) => `<svg viewBox="0 0 24 24">${[[2, 9, 20], [5.5, 12.5, 13], [9, 16, 6]].map(([x, y, w], i) =>
  `<path d="M${x} ${y}a${w * 0.75} ${w * 0.75} 0 0 1 ${w} 0" opacity="${s > 75 - i * 25 ? 1 : .3}"/>`).join('')}<circle cx="12" cy="19.5" r="1.4" class="fill"/></svg>`;
async function loadNets() {
  $('nets').innerHTML = '<div class="empty">Recherche des réseaux…</div>';
  const [status, nets] = await Promise.all([window.bar.sys('wifi-status'), window.bar.sys('wifi-list')]);
  $('nets').innerHTML = nets.length ? '' : '<div class="empty">Aucun réseau trouvé</div>';
  for (const n of nets) {
    const cur = status.connected && status.ssid === n.ssid;
    const b = document.createElement('button');
    b.className = 'net' + (cur ? ' cur' : '');
    b.innerHTML = `${bars(n.signal)}<span class="nn"><b></b><small>${cur ? 'Connecté' : n.saved ? 'Enregistré' : n.secure ? 'Sécurisé' : 'Ouvert'}</small></span>
      <span class="act">${cur ? 'Déconnecter' : n.saved ? 'Connecter' : 'Se connecter…'}</span>`;
    b.querySelector('b').textContent = (n.secure ? '🔒 ' : '') + n.ssid;
    b.onclick = async () => {
      if (cur) { await window.bar.sys('wifi-disconnect'); }
      else if (n.saved) { b.querySelector('.act').textContent = 'Connexion…'; await window.bar.sys('wifi-connect', n.ssid); await new Promise((r) => setTimeout(r, 2500)); }
      else return window.bar.sys('open', 'ms-settings:network-wifi'); // nouveau réseau : mot de passe dans Windows
      loadNets(); refreshWifiTile();
    };
    $('nets').append(b);
  }
}
$('tWifi').onclick = () => { $('quickMain').hidden = true; $('wifiView').hidden = false; loadNets(); };
$('wifiBack').onclick = () => { $('wifiView').hidden = true; $('quickMain').hidden = false; refreshWifiTile(); };
$('wifiRefresh').onclick = loadNets;

/* =====================================================================
   CALENDRIER
   ===================================================================== */
let calRef = new Date();
function tickClock() {
  const now = new Date();
  $('bigTime').textContent = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  $('bigDate').textContent = now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}
setInterval(() => { if (current === 'calendar') tickClock(); }, 1000);
function renderCal() {
  const y = calRef.getFullYear(), m = calRef.getMonth();
  $('calMonth').textContent = new Date(y, m, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const g = $('calGrid'); g.innerHTML = '';
  for (const d of ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim']) g.insertAdjacentHTML('beforeend', `<div class="dow">${d}</div>`);
  const first = (new Date(y, m, 1).getDay() + 6) % 7; // semaine commençant lundi
  const start = new Date(y, m, 1 - first);
  const today = new Date().toDateString();
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const cls = ['d', d.getMonth() !== m ? 'out' : '', d.toDateString() === today ? 'today' : ''].join(' ');
    g.insertAdjacentHTML('beforeend', `<div class="${cls}">${d.getDate()}</div>`);
  }
}
$('calPrev').onclick = () => { calRef = new Date(calRef.getFullYear(), calRef.getMonth() - 1, 1); renderCal(); };
$('calNext').onclick = () => { calRef = new Date(calRef.getFullYear(), calRef.getMonth() + 1, 1); renderCal(); };
$('calToday').onclick = () => { calRef = new Date(); renderCal(); };
function openCalendar() { calRef = new Date(); tickClock(); renderCal(); }

/* =====================================================================
   MENU CLIC DROIT (barre, applis, musique, flèche)
   ===================================================================== */
window.bar.onCtxItems((items) => {
  const m = $('ctxMenu'); m.innerHTML = '';
  for (const it of items) {
    if (it.sep) { m.append(document.createElement('hr')); continue; }
    const b = document.createElement(it.head ? 'div' : 'button');
    b.className = it.head ? 'ctx-head' : (it.danger ? 'danger' : '');
    b.textContent = it.label;
    if (it.checked) b.classList.add('checked');
    if (!it.head) b.onclick = () => window.bar.ctxPick(it.idx);
    m.append(b);
  }
  const first = m.querySelector('button'); if (first) setTimeout(() => first.focus({ preventScroll: true }), 60);
});
$('ctxMenu').addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const bs = [...$('ctxMenu').querySelectorAll('button')]; if (!bs.length) return;
  const i = bs.indexOf(document.activeElement);
  bs[(i + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length].focus(); e.preventDefault();
});

/* =====================================================================
   APPLIS EN ARRIÈRE-PLAN (la flèche « ^ »)
   ===================================================================== */
function renderTray(list) {
  const g = $('trayGrid'); g.innerHTML = '';
  if (!list || !list.length) { g.innerHTML = '<div class="empty">Aucune appli en arrière-plan</div>'; return; }
  for (const a of list) {
    const b = document.createElement('button');
    b.className = 'tray-app'; b.title = a.name;
    b.innerHTML = `<img src="${a.icon || GENERIC}" draggable="false"><span></span>`;
    b.querySelector('span').textContent = a.name;
    b.onclick = () => window.bar.sys('tray-open', a.exe);
    b.oncontextmenu = (e) => { e.preventDefault(); window.bar.sys('tray-menu', { exe: a.exe, pid: a.pid, name: a.name }); };
    g.append(b);
  }
}
async function openTray() {
  renderTray(await window.bar.sys('tray-list'));
}
$('trayRefresh').onclick = async () => { $('trayGrid').classList.add('busy'); renderTray(await window.bar.sys('tray-refresh')); $('trayGrid').classList.remove('busy'); };

/* =====================================================================
   EXÉCUTER (Win+R)
   ===================================================================== */
async function openRun() {
  $('runErr').textContent = ''; $('runAdmin').checked = false;
  const hist = await window.bar.sys('run-history');
  $('runHist').innerHTML = '';
  for (const h of hist) { const o = document.createElement('option'); o.value = h; $('runHist').append(o); }
  $('runInput').value = hist[0] || '';
  setTimeout(() => { $('runInput').focus(); $('runInput').select(); }, 60);
}
async function doRun() {
  const text = $('runInput').value.trim();
  if (!text) return;
  $('runOk').disabled = true; $('runErr').textContent = '';
  const r = await window.bar.sys('run', { text, admin: $('runAdmin').checked });
  $('runOk').disabled = false;
  if (!r.ok) {
    $('runErr').textContent = /annul|cancel/i.test(r.error) ? 'Annulé.' : `Windows ne trouve pas « ${text} ». Vérifie le nom et réessaie.`;
    $('panel').classList.remove('shake'); void $('panel').offsetWidth; $('panel').classList.add('shake');
  }
}
$('runOk').onclick = doRun;
$('runInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { if (e.ctrlKey && e.shiftKey) $('runAdmin').checked = true; doRun(); }
});
$('runBrowse').onclick = async () => {
  const f = await window.bar.sys('run-browse');
  if (f) { $('runInput').value = f.includes(' ') ? `"${f}"` : f; $('runInput').focus(); }
};

/* =====================================================================
   MENU Win+X
   ===================================================================== */
function openWinx() {
  $('powerItems').hidden = true; $('powerSub').classList.remove('open');
  $('winxMenu').querySelectorAll('.armed').forEach((b) => { b.classList.remove('armed'); b.textContent = b.dataset.label || b.textContent; });
  setTimeout(() => $('winxMenu').querySelector('button').focus(), 60);
}
$('powerSub').onclick = () => { const open = $('powerItems').hidden; $('powerItems').hidden = !open; $('powerSub').classList.toggle('open', open); };
$('winxMenu').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.run) {
    const r = await window.bar.sys('run', { text: b.dataset.run, admin: !!b.dataset.admin });
    if (!r.ok && b.dataset.alt) window.bar.sys('run', { text: b.dataset.alt, admin: !!b.dataset.admin }); // pas de Windows Terminal : PowerShell
  } else if (b.dataset.panel) window.bar.sys('panel', b.dataset.panel);
  else if (b.dataset.pw) {
    if (b.dataset.confirm && !b.classList.contains('armed')) { // 2e clic pour confirmer
      b.dataset.label = b.textContent; b.classList.add('armed'); b.textContent = `Cliquer encore pour ${b.textContent.toLowerCase()}`; return;
    }
    window.bar.sys('power', b.dataset.pw);
  }
});
// navigation au clavier dans le menu (flèches + Entrée), comme le vrai Win+X
$('winx').addEventListener('keydown', (e) => {
  const items = [...$('winxMenu').querySelectorAll('button')].filter((b) => b.offsetParent);
  const i = items.indexOf(document.activeElement);
  if (e.key === 'ArrowDown') { items[(i + 1) % items.length].focus(); e.preventDefault(); }
  if (e.key === 'ArrowUp') { items[(i - 1 + items.length) % items.length].focus(); e.preventDefault(); }
});

/* =====================================================================
   THÈME + VERRE
   ===================================================================== */
function applyTheme(s) {
  LiquidGlass.setTheme(s.theme, s.refraction, { minBlur: 10, frost: s.frost });
  if (window.StartLogos) StartLogos.applyColors(document.body, s.theme);
}
window.bar.onSettings(applyTheme);
(async () => {
  const init = await window.bar.init();
  applyTheme(init.settings);
  await LiquidGlass.start(init.display);
})();

/* =====================================================================
   PANNEAU À GLISSER : météo, ne pas déranger, matchs, bourse
   ===================================================================== */
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
function dashWeather(w, s) {
  const el = $('dWeather'); el.hidden = !s.dashWeather;
  if (!w) { el.innerHTML = `<div class="dw-empty">${WeatherIcons.svg('sun-cloud', 44)}<div><b>Météo</b><small>Choisis ta ville dans les paramètres</small></div></div>`; el.onclick = () => window.bar.openSettings(); return; }
  el.onclick = () => window.bar.sys('open', 'https://www.msn.com/fr-fr/meteo/previsions/in-' + encodeURIComponent(w.city));
  el.innerHTML = `
    <div class="dw-top">${WeatherIcons.svg(w.icon, 58)}
      <div class="dw-main"><div class="dw-temp">${w.temp}<span>${esc(w.unit)}</span></div><div class="dw-label">${esc(w.label)}</div></div>
      <div class="dw-side"><b>${esc(w.city)}</b><small>↑ ${w.max}° · ↓ ${w.min}°</small><small>Ressenti ${w.feels}° · ${w.wind} km/h</small></div></div>
    <div class="dw-hours">${w.hours.map((h) => `<div><small>${h.t}</small>${WeatherIcons.svg(h.icon, 24)}<b>${h.temp}°</b></div>`).join('')}</div>
    <div class="dw-days">${w.days.slice(1, 5).map((d) => `<div><small>${JOURS[new Date(d.d).getDay()]}</small>${WeatherIcons.svg(d.icon, 20)}<span>${d.max}° <i>${d.min}°</i></span></div>`).join('')}</div>`;
}
async function dashDnd(s) {
  const t = $('dDnd'); t.hidden = !s.dashDnd;
  const on = await window.bar.extras('dnd-get');
  t.classList.toggle('on', on); $('dDndState').textContent = on ? 'Activé · aucune notification' : 'Désactivé';
}
$('dDnd').onclick = async () => {
  const t = $('dDnd'); const on = await window.bar.extras('dnd-set', !t.classList.contains('on'));
  t.classList.toggle('on', on); $('dDndState').textContent = on ? 'Activé · aucune notification' : 'Désactivé';
};
$('dSettings').onclick = () => { window.bar.flyoutHide(); window.bar.openSettings(); };

function matchRow(m) {
  const live = m.state === 'in';
  const sc = (t) => m.state === 'pre' ? '' : `<b class="sc">${esc(t.score)}</b>`;
  const when = m.state === 'pre' ? new Date(m.date).toLocaleString('fr-FR', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : m.detail;
  const logo = (t) => t.logo ? `<img src="${esc(t.logo)}" alt="">` : '<i class="nologo"></i>';
  return `<div class="match ${live ? 'live' : ''}">
    <small class="lg">${esc(m.league)}</small>
    <div class="teams"><span class="tm">${logo(m.home)}<span>${esc(m.home.name)}</span></span>${sc(m.home)}
      <span class="vs">${m.state === 'pre' ? 'vs' : '–'}</span>${sc(m.away)}<span class="tm r"><span>${esc(m.away.name)}</span>${logo(m.away)}</span></div>
    <small class="st">${live ? '<i class="dot"></i>EN DIRECT · ' : ''}${esc(when)}</small></div>`;
}
async function dashScores(s) {
  const card = $('dScoresCard'); card.hidden = !s.dashScores || !(s.leagues || []).length;
  if (card.hidden) return;
  $('dScores').innerHTML = '<div class="empty">Chargement…</div>';
  const list = await window.bar.extras('scores');
  $('dScoresInfo').textContent = (s.teams || []).length ? (s.teams || []).join(', ') : 'toutes les équipes';
  $('dScores').innerHTML = list.length ? list.map(matchRow).join('') : '<div class="empty">Pas de match en ce moment</div>';
}
function spark(v, up) {
  if (!v || v.length < 2) return '';
  const min = Math.min(...v), max = Math.max(...v), W = 70, H = 22;
  const pts = v.map((x, i) => `${(i / (v.length - 1) * W).toFixed(1)},${(H - (max === min ? H / 2 : (x - min) / (max - min) * H)).toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><polyline points="${pts}" fill="none" stroke="${up ? '#2fbf71' : '#ef4b4b'}" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
}
async function dashStocks(s) {
  const card = $('dStocksCard'); card.hidden = !s.dashStocks || !(s.stocks || []).length;
  if (card.hidden) return;
  $('dStocks').innerHTML = '<div class="empty">Chargement…</div>';
  const list = await window.bar.extras('stocks');
  $('dStocks').innerHTML = list.map((q) => q.error
    ? `<div class="stock"><div class="sn"><b>${esc(q.sym)}</b><small>introuvable</small></div></div>`
    : `<div class="stock"><div class="sn"><b>${esc(q.name)}</b><small>${esc(q.sym)}</small></div>${spark(q.spark, q.change >= 0)}
        <div class="sp"><b>${q.price.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} ${esc(q.currency === 'EUR' ? '€' : q.currency === 'USD' ? '$' : q.currency || '')}</b>
        <small class="${q.change >= 0 ? 'up' : 'down'}">${q.change >= 0 ? '+' : ''}${q.change.toFixed(2)} %</small></div></div>`).join('');
}
async function openDash() {
  const { settings: s } = await window.bar.init();
  dashWeather(await window.bar.extras('weather'), s);
  dashDnd(s); dashScores(s); dashStocks(s);
}
