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
  StartLogos.applyColors(logos, s.theme); // les logos prennent les couleurs du thème
  logos.querySelectorAll('.logo').forEach((b) => {
    const id = b.dataset.id === 'theme' ? StartLogos.resolve('theme', s.theme) : b.dataset.id;
    b.querySelector('.ic').innerHTML = StartLogos.svg(id, 30);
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
  render(init.settings);
  $('appVersion').textContent = init.version || '';
  $('login').checked = await window.bar.loginItem();
})();
