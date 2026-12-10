const $ = (id) => document.getElementById(id);
let settings = {};

// Aperçu de chaque thème (teinte + flou de la mini-barre)
const PREVIEW = {
  'auto': ['rgba(255,255,255,.12)', '6px'], 'clair': ['rgba(255,255,255,.4)', '6px'],
  'sombre': ['rgba(12,12,22,.45)', '6px'], 'cristal': ['rgba(255,255,255,.04)', '2px'],
  'mat-graphite': ['rgba(34,36,42,.85)', '16px'], 'mat-creme': ['rgba(242,234,218,.88)', '16px'],
  'mat-ocean': ['rgba(18,72,112,.8)', '16px'], 'mat-rose': ['rgba(214,112,150,.8)', '16px'],
  'mat-menthe': ['rgba(150,220,196,.85)', '16px'], 'mat-lavande': ['rgba(146,128,222,.8)', '16px'],
  'mat-sunset': ['linear-gradient(100deg, rgba(255,128,84,.85), rgba(232,72,140,.85))', '16px'],
};

const grid = $('themes');
for (const [id, t] of Object.entries(LiquidGlass.THEMES)) {
  const b = document.createElement('button');
  b.className = 'theme'; b.dataset.id = id;
  const [tint, blur] = PREVIEW[id] || PREVIEW.auto;
  b.innerHTML = `<div class="prev" style="--t:${tint};--b:${blur}"></div><span class="name">${t.name}</span>`;
  b.onclick = () => set({ theme: id });
  grid.append(b);
}

function set(patch) { window.bar.setSettings(patch); }

// Logos du bouton Démarrer (couleurs du thème choisi)
const logos = $('logos');
function addLogo(id, label) {
  const b = document.createElement('button');
  b.className = 'logo'; b.dataset.id = id;
  b.innerHTML = `<span class="ic"></span><span>${label}</span>`;
  b.onclick = () => set({ startLogo: id, startImage: null });
  logos.append(b);
}
addLogo('theme', 'Selon le thème');
for (const [id, l] of Object.entries(StartLogos.LOGOS)) addLogo(id, l.name);
function renderLogos(s) {
  StartLogos.applyColors(logos, s.theme, s.logoColor); // les logos prennent la couleur choisie
  logos.querySelectorAll('.logo').forEach((b) => {
    const id = b.dataset.id === 'theme' ? StartLogos.resolve('theme', s.theme) : b.dataset.id;
    b.querySelector('.ic').innerHTML = StartLogos.svg(id, 30, s.logoColor);
    b.classList.toggle('sel', !s.startImage && (s.startLogo || 'theme') === b.dataset.id);
  });
}

document.querySelectorAll('input[data-key]').forEach((el) => {
  el.onchange = () => set({ [el.dataset.key]: el.checked });
});
$('iconSize').oninput = (e) => { $('iconSizeVal').textContent = e.target.value + ' px'; set({ iconSize: +e.target.value }); };
$('frost').oninput = (e) => { $('frostVal').textContent = e.target.value + ' %'; set({ frost: +e.target.value }); };
$('pickStart').onclick = () => window.bar.pickStartImage();
$('resetStart').onclick = () => set({ startImage: null });
$('login').onchange = (e) => window.bar.loginItem(e.target.checked);
$('uninstall').onclick = () => window.bar.uninstall();
$('extended').onchange = (e) => set({ barStyle: e.target.checked ? 'extended' : 'floating' });

function render(s) {
  settings = s;
  renderLogos(s);
  renderExtras(s);
  grid.querySelectorAll('.theme').forEach((b) => b.classList.toggle('sel', b.dataset.id === s.theme));
  document.querySelectorAll('input[data-key]').forEach((el) => { el.checked = !!s[el.dataset.key]; });
  $('extended').checked = s.barStyle !== 'floating';
  $('frost').value = s.frost ?? 25; $('frostVal').textContent = (s.frost ?? 25) + ' %';
  $('iconSize').value = s.iconSize; $('iconSizeVal').textContent = s.iconSize + ' px';
  const p = $('startPrev');
  if (s.startImage) { p.src = 'file:///' + s.startImage.replace(/\\/g, '/') + '?t=' + Date.now(); p.hidden = false; }
  else p.hidden = true;
}

window.bar.onSettings(render);
(async () => {
  const init = await window.bar.init();
  const leagues = await window.bar.extras('leagues');
  $('leagues').innerHTML = leagues.map((l) => `<label class="chip"><input type="checkbox" value="${l.id}">${l.name}</label>`).join('');
  $('leagues').querySelectorAll('input').forEach((c) => { c.onchange = () => set({ leagues: [...$('leagues').querySelectorAll('input:checked')].map((x) => x.value) }); });
  render(init.settings);
  renderPins();
  $('appVersion').textContent = init.version || '';
  $('login').checked = await window.bar.loginItem();
})();

/* ---------------- Couleur du logo ---------------- */
const sw = $('swatches');
function addSwatch(id, label) {
  const b = document.createElement('button');
  b.className = 'sw-c'; b.dataset.id = id; b.title = label;
  b.onclick = () => set({ logoColor: id });
  sw.append(b);
}
addSwatch('theme', 'Selon le thème');
for (const [id, p] of Object.entries(StartLogos.PALETTES)) addSwatch(id, p.name);
const custom = document.createElement('label');
custom.className = 'sw-custom'; custom.innerHTML = 'Perso <input type="color" id="logoCustom" value="#3a86ff">';
sw.append(custom);
$('logoCustom').oninput = (e) => set({ logoColor: e.target.value });

/* ---------------- Météo, panneau, couleurs : affichage ---------------- */
const list = (v) => v.split(',').map((x) => x.trim()).filter(Boolean);
$('teams').onchange = (e) => set({ teams: list(e.target.value) });
$('stocks').onchange = (e) => set({ stocks: list(e.target.value).map((x) => x.toUpperCase()) });
$('unit').onchange = (e) => set({ weatherUnit: e.target.value });
async function searchCity() {
  const q = $('cityQ').value.trim(); if (!q) return;
  $('cityResults').innerHTML = '<span style="color:var(--dim);font-size:12.5px">Recherche…</span>';
  const r = await window.bar.extras('geocode', q);
  $('cityResults').innerHTML = '';
  if (!r.length) { $('cityResults').innerHTML = '<span style="color:var(--dim);font-size:12.5px">Aucune ville trouvée</span>'; return; }
  for (const c of r) {
    const b = document.createElement('button');
    b.textContent = `${c.name} — ${c.region}`;
    b.onclick = () => { set({ weatherLoc: c, showWeather: true }); $('cityResults').innerHTML = ''; $('cityQ').value = ''; };
    $('cityResults').append(b);
  }
}
$('citySearch').onclick = searchCity;
$('cityQ').onkeydown = (e) => { if (e.key === 'Enter') searchCity(); };

function renderExtras(s) {
  const logoId = StartLogos.resolve(s.startLogo, s.theme);
  sw.querySelectorAll('.sw-c').forEach((b) => {
    const box = document.createElement('div'); StartLogos.applyColors(box, s.theme, b.dataset.id === 'theme' ? null : b.dataset.id);
    b.style.cssText = box.style.cssText;
    b.innerHTML = StartLogos.svg(logoId, 26, b.dataset.id === 'theme' ? null : b.dataset.id);
    b.classList.toggle('sel', (s.logoColor || 'theme') === b.dataset.id);
  });
  if (/^#/.test(s.logoColor || '')) $('logoCustom').value = s.logoColor;
  $('cityNow').textContent = s.weatherLoc ? `${s.weatherLoc.name} — ${s.weatherLoc.region}` : 'Aucune ville choisie';
  $('unit').value = s.weatherUnit || 'c';
  if (document.activeElement !== $('teams')) $('teams').value = (s.teams || []).join(', ');
  if (document.activeElement !== $('stocks')) $('stocks').value = (s.stocks || []).join(', ');
  $('leagues').querySelectorAll('input').forEach((c) => { c.checked = (s.leagues || []).includes(c.value); });
}

/* ---------------- Applis épinglées ---------------- */
async function renderPins() {
  const pins = await window.bar.extras('pins');
  const box = $('pinList'); box.innerHTML = '';
  if (!pins.length) box.innerHTML = '<div class="pin"><span style="color:var(--dim)">Aucune appli épinglée</span></div>';
  for (const p of pins) {
    const row = document.createElement('div'); row.className = 'pin';
    row.innerHTML = '<img alt=""><span></span><button class="xbtn" title="Désépingler">✕</button>';
    row.querySelector('span').textContent = p.name;
    window.bar.icon([p.iconObj, p.icon, p.target, p.lnk].filter(Boolean)).then((u) => { if (u) row.querySelector('img').src = u; });
    row.querySelector('button').onclick = async () => { await window.bar.extras('unpin', p.lnk); renderPins(); };
    box.append(row);
  }
}
window.bar.onPins(() => renderPins());
let allApps = [];
$('addPin').onclick = async () => {
  $('picker').hidden = !$('picker').hidden;
  if ($('picker').hidden) return;
  $('pickQ').focus();
  if (!allApps.length) { $('pickList').innerHTML = '<span style="color:var(--dim)">Chargement…</span>'; allApps = await window.bar.sys('apps'); }
  renderPicker();
};
function renderPicker() {
  const q = $('pickQ').value.trim().toLowerCase();
  const shown = allApps.filter((a) => !q || a.name.toLowerCase().includes(q)).slice(0, 80);
  $('pickList').innerHTML = '';
  for (const a of shown) {
    const b = document.createElement('button');
    b.innerHTML = '<img alt=""><span></span>'; b.querySelector('span').textContent = a.name;
    window.bar.icon(a.icons || []).then((u) => { if (u) b.querySelector('img').src = u; });
    b.onclick = async () => { await window.bar.extras('pin', { name: a.name, lnk: a.launch, aumid: a.aumid }); $('picker').hidden = true; $('pickQ').value = ''; renderPins(); };
    $('pickList').append(b);
  }
}
$('pickQ').oninput = renderPicker;
