const { app, BrowserWindow, ipcMain, screen, shell, desktopCapturer, session, Menu, dialog, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const w32 = require('./win32');
const { iconFor } = require('./icons');

const BAR_HEIGHT = 120; // fenêtre transparente : la pilule est en bas, le haut sert aux info-bulles
let win = null;         // la barre
let playerWin = null;   // lecteur de musique détaché
let settingsWin = null; // fenêtre de paramètres
let display = null;
let lastWindowsJson = '';
let lastMedia = { active: false };
let lastVolume = null;
let flyoutWin = null;   // panneaux Liquid Glass : Démarrer, réglages rapides, calendrier
const sys = require('./system');
const extras = require('./extras');

// Mêmes paramètres que la version de développement, même une fois installée
app.setPath('userData', path.join(app.getPath('appData'), 'liquid-taskbar'));
// « --restore » (raccourci du menu Démarrer + désinstallation) : remet la barre Windows et quitte
const RESTORE = process.argv.includes('--restore');
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
app.on('second-instance', (_e, argv) => { if (argv.includes('--restore')) app.quit(); else openSettings(); });

/* =====================================================================
   PARAMÈTRES (sauvegardés dans %APPDATA%\liquid-taskbar\settings.json)
   ===================================================================== */
const DEFAULTS = {
  theme: 'auto',          // voir THEMES dans glass.js
  startImage: null,       // image/GIF perso pour le bouton Démarrer
  customPanels: true,     // panneaux Liquid Glass à la place de ceux de Windows
  startLogo: 'theme',     // logo intégré : 'theme' (selon le thème) ou windows, orbe, lune…
  showSearch: true,
  showMedia: true,
  playerDetached: false,
  playerPos: null,
  iconSize: 28,
  refraction: true,
  hideNative: true,
  barStyle: 'extended',   // 'extended' = bande sur tout le bas de l'écran, 'floating' = pilules flottantes
  reserveSpace: true,     // les fenêtres agrandies s'arrêtent au-dessus de la barre
  openAnim: true,         // animation d'ouverture des applis depuis leur icône
  frost: 25,              // verre dépoli : 0 = très transparent, 100 = très flouté
  logoColor: 'theme',     // couleur du logo Démarrer : 'theme', une palette (bleu, classique…) ou '#rrggbb'
  showWeather: true,      // météo à gauche de la barre
  weatherLoc: null,       // { name, region, lat, lon }
  weatherUnit: 'c',
  dashSwipe: true,        // glisser vers le haut sur la barre ouvre le panneau
  dashWeather: true, dashDnd: true, dashScores: true, dashStocks: true,
  leagues: ['fra.1', 'uefa.champions'],
  teams: [],              // équipes suivies (vide = tous les matchs des compétitions choisies)
  stocks: ['^FCHI', 'AAPL', 'NVDA'],
};
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
let settings = { ...DEFAULTS };
function loadSettings() {
  try { settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) }; } catch {}
}
function saveSettings() {
  try { fs.mkdirSync(path.dirname(settingsFile()), { recursive: true }); fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2)); } catch {}
}
function allWindows() { return [win, playerWin, settingsWin, flyoutWin].filter((w) => w && !w.isDestroyed()); }
function broadcast(ch, data) { for (const w of allWindows()) w.webContents.send(ch, data); }

function updateSettings(patch) {
  const before = { ...settings };
  settings = { ...settings, ...patch };
  saveSettings();
  if (before.hideNative !== settings.hideNative && !settings.hideNative) restoreTaskbar();
  if (before.playerDetached !== settings.playerDetached) settings.playerDetached ? createPlayer() : closePlayer();
  if (before.reserveSpace !== settings.reserveSpace || before.barStyle !== settings.barStyle) updateAppbar();
  if (before.customPanels !== settings.customPanels) applyShortcuts();
  if (JSON.stringify(before.weatherLoc) !== JSON.stringify(settings.weatherLoc) || before.weatherUnit !== settings.weatherUnit) refreshWeather();
  broadcast('settings', settings);
}

/* =====================================================================
   BARRE WINDOWS D'ORIGINE + ZONE DE TRAVAIL
   ===================================================================== */
// On passe la barre Windows en « masquer automatiquement » + on cache sa fenêtre.
// L'état d'origine est noté dans un fichier, pour pouvoir le remettre même après un plantage.
const hideStateFile = () => path.join(app.getPath('userData'), 'taskbar-state.json');
let nativeHidden = false;
function hideNative() {
  if (!nativeHidden) {
    let wasAutoHide;
    try { wasAutoHide = JSON.parse(fs.readFileSync(hideStateFile(), 'utf8')).wasAutoHide; } // reste d'un plantage
    catch { wasAutoHide = w32.isAutoHide(); }
    try { fs.writeFileSync(hideStateFile(), JSON.stringify({ wasAutoHide })); } catch {}
    nativeHidden = true;
  }
  if (!w32.isAutoHide()) w32.setAutoHide(true);
  w32.setTaskbarVisible(false);
}
function restoreTaskbar() {
  removeAppbar();
  if (!nativeHidden) return;
  nativeHidden = false;
  let wasAutoHide = false;
  try { wasAutoHide = JSON.parse(fs.readFileSync(hideStateFile(), 'utf8')).wasAutoHide; } catch {}
  try { w32.setAutoHide(!!wasAutoHide); } catch {}
  try { w32.setTaskbarVisible(true); } catch {}
  try { fs.unlinkSync(hideStateFile()); } catch {}
}
process.on('exit', restoreTaskbar);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) process.on(sig, () => { restoreTaskbar(); app.quit(); });
process.on('uncaughtException', (e) => { console.error(e); restoreTaskbar(); process.exit(1); });

/* =====================================================================
   APPLIS ÉPINGLÉES + ICÔNES
   ===================================================================== */
function expandEnv(s) { return s.replace(/%([^%]+)%/g, (m, v) => process.env[v] ?? process.env[v.toUpperCase()] ?? m); }

function readPins() {
  const dir = path.join(process.env.APPDATA, 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar');
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.lnk')); } catch {}
  return files.map((f) => {
    const lnk = path.join(dir, f);
    let target = '', icon = '';
    let aumid = null;
    try { const d = shell.readShortcutLink(lnk); target = d.target || ''; icon = d.icon || ''; if (/^aumid:/.test(d.description || '')) aumid = d.description.slice(6); } catch {}
    icon = expandEnv(icon.replace(/,-?\d+$/, ''));
    if (icon && !fs.existsSync(icon)) icon = '';
    if (!target && /\.exe$/i.test(icon)) target = icon; // ex. Explorateur de fichiers
    // Appli web Chrome dont l'icône a disparu : on prend celle de Chrome
    if (!icon && /chrome_proxy\.exe$/i.test(target)) icon = target.replace(/chrome_proxy\.exe$/i, 'chrome.exe');
    // appli du Store épinglée : on reprend son icône depuis la liste du menu Démarrer
    let iconObj = null;
    if (aumid) { const a = (sys.cachedApps() || []).find((x) => x.aumid === aumid); iconObj = a && a.icons && a.icons[0] || null; target = 'shell:AppsFolder\\' + aumid; }
    return { name: f.replace(/\.lnk$/i, ''), lnk, target, icon, iconObj, aumid, mtime: fs.statSync(lnk).mtimeMs };
  }).sort((a, b) => a.mtime - b.mtime);
}

const iconCache = new Map();
async function getIcon(list) {
  for (const p of [].concat(list)) {
    if (!p) continue;
    const key = typeof p === 'object' ? JSON.stringify(p) : p;
    if (!iconCache.has(key)) {
      let url = null;
      try { url = await iconFor(app, p); } catch (e) { console.error('icon', key, e.message); }
      iconCache.set(key, url);
    }
    if (iconCache.get(key)) return iconCache.get(key);
  }
  return null;
}

/* =====================================================================
   MUSIQUE : assistant .NET qui lit les contrôles média de Windows
   ===================================================================== */
let mediaProc = null;
function startMedia() {
  const exe = app.isPackaged ? path.join(process.resourcesPath, 'media', 'media-helper.exe') : path.join(__dirname, 'bin', 'media', 'media-helper.exe');
  if (!fs.existsSync(exe)) { console.error('media-helper introuvable : lance build-media.cmd'); return; }
  mediaProc = spawn(exe, [], { windowsHide: true });
  mediaProc.stderr.on('data', (d) => { if (process.env.LT_DEBUG) console.log('[musique]', String(d).trim()); }); // toujours lire, sinon le tuyau se remplit
  let buf = '';
  mediaProc.stdout.on('data', (d) => {
    buf += d.toString('utf8');
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        if (msg.type === 'volume') { lastVolume = msg; broadcast('volume', msg); continue; }
        lastMedia = msg; lastMedia.source = sourceName(lastMedia.app); broadcast('media', lastMedia);
      } catch {}
    }
  });
  mediaProc.on('exit', () => { mediaProc = null; if (!app.isQuitting) setTimeout(startMedia, 3000); });
}
function mediaCmd(cmd) { if (mediaProc) mediaProc.stdin.write(cmd + '\n'); }

// Nom lisible d'une source (id d'appli Windows → « Spotify », « Chrome »…)
function sourceName(id = '') {
  const known = [[/spotify/i, 'Spotify'], [/deezer/i, 'Deezer'], [/chrome/i, 'Chrome'], [/msedge|edge/i, 'Edge'],
    [/firefox/i, 'Firefox'], [/opera/i, 'Opera'], [/brave/i, 'Brave'], [/applemusic|apple/i, 'Apple Music'],
    [/zunemusic|media ?player/i, 'Lecteur multimédia'], [/vlc/i, 'VLC'], [/amazon/i, 'Amazon Music'],
    [/tidal/i, 'TIDAL'], [/soundcloud/i, 'SoundCloud'], [/youtube/i, 'YouTube Music'], [/claude/i, 'Claude']];
  for (const [re, n] of known) if (re.test(id)) return n;
  return id.split(/[!\\]/).pop().replace(/\.exe$/i, '').replace(/_.*$/, '') || 'Lecteur';
}

// Services de musique : appli installée si possible, sinon le site
const { execSync } = require('child_process');
function hasProtocol(proto) {
  try { execSync(`reg query "HKCR\\${proto}" /ve`, { stdio: 'ignore', windowsHide: true }); return true; } catch { return false; }
}
const SERVICES = [
  { name: 'Spotify', proto: 'spotify', web: 'https://open.spotify.com' },
  { name: 'YouTube Music', web: 'https://music.youtube.com' },
  { name: 'Deezer', proto: 'deezer', web: 'https://www.deezer.com' },
  { name: 'Apple Music', web: 'https://music.apple.com' },
  { name: 'SoundCloud', web: 'https://soundcloud.com' },
  { name: 'Amazon Music', web: 'https://music.amazon.fr' },
];
function launchService(svc) {
  if (svc.proto && hasProtocol(svc.proto)) shell.openExternal(svc.proto + ':');
  else shell.openExternal(svc.web);
}
const serviceItems = () => SERVICES.map((svc) => ({ label: svc.name, click: () => launchService(svc) }));

// Met au premier plan la fenêtre de l'appli qui joue (Spotify, navigateur…)
function focusMediaApp(id = lastMedia.app) {
  if (!id) return;
  const token = id.toLowerCase().split('!')[0].split('_')[0].replace(/\.exe$/, '').split('.')[0];
  const wins = w32.listWindows(process.pid);
  const w = wins.find((x) => x.path.toLowerCase().includes(token)) ||
    wins.find((x) => token.includes(path.basename(x.path).toLowerCase().replace(/\.exe$/, '')));
  if (w) w32.focusWindow(w.hwnd);
}

/* =====================================================================
   FENÊTRES
   ===================================================================== */
const prefs = { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false };

function hwndOf(w) { return Number(w.getNativeWindowHandle().readBigUInt64LE(0)); }
// Exclut la fenêtre de la capture d'écran → on capture ce qu'il y a DERRIÈRE (vrai verre).
// Windows remet parfois ce réglage à zéro (affichage, déplacement…) : on le vérifie en continu,
// sinon la fenêtre se capture elle-même et les couleurs partent en boucle (effet « fluo »).
// Mode tournage (LT_REC=1) : fenêtres visibles dans les enregistrements d'écran, verre posé sur le fond d'écran.
const REC = !!process.env.LT_REC;
function ensureExcluded(w) {
  if (REC || !w || w.isDestroyed()) return;
  const h = hwndOf(w);
  if (w32.captureAffinity(h) !== 0x11) w32.excludeFromCapture(h);
}
function makeGlassWindow(w) {
  ensureExcluded(w);
  for (const ev of ['show', 'move', 'moved', 'restore']) w.on(ev, () => ensureExcluded(w));
  w.setAlwaysOnTop(true, 'screen-saver');
}

function barBounds() {
  const b = display.bounds;
  return { x: b.x, y: b.y + b.height - BAR_HEIGHT, width: b.width, height: BAR_HEIGHT };
}
// Quand Windows réserve l'espace en bas, Electron « range » la fenêtre au-dessus de cette zone :
// la barre se retrouvait trop haute au lancement. On la remet tout en bas dès qu'elle bouge.
function snapBar() {
  if (!win || win.isDestroyed()) return;
  const t = barBounds(), b = win.getBounds();
  if (b.x !== t.x || b.y !== t.y || b.width !== t.width || b.height !== t.height) win.setBounds(t);
}
function placeWindow() {
  display = screen.getPrimaryDisplay();
  win.setBounds(barBounds());
  updateAppbar();
  for (const ms of [60, 400, 1500]) setTimeout(snapBar, ms);
}

// Espace réservé en bas de l'écran (barre d'application Windows)
const APPBAR_MSG = 0x8000 + 0x4C; // WM_APP + n : messages de Windows sur l'espace réservé
const RESERVE = { extended: 60, floating: 66 }; // hauteur réservée (DIP)
let appbarOn = false;
function updateAppbar() {
  if (!win || win.isDestroyed()) return;
  const h = hwndOf(win);
  try {
    if (!settings.reserveSpace) { if (appbarOn) { w32.appbarRemove(h); appbarOn = false; } return; }
    if (!appbarOn) { w32.appbarRegister(h, APPBAR_MSG); appbarOn = true; }
    const b = display.bounds, rh = RESERVE[settings.barStyle] || 60;
    const r = screen.dipToScreenRect(null, { x: b.x, y: b.y + b.height - rh, width: b.width, height: rh });
    w32.appbarSetPos(h, { left: r.x, top: r.y, right: r.x + r.width, bottom: r.y + r.height });
  } catch (e) { console.error('appbar', e); }
}
function removeAppbar() { if (appbarOn && win && !win.isDestroyed()) { try { w32.appbarRemove(hwndOf(win)); } catch {} appbarOn = false; } }

function createBar() {
  win = new BrowserWindow({
    frame: false, transparent: true, resizable: false, movable: false, skipTaskbar: true,
    alwaysOnTop: true, focusable: false, hasShadow: false, show: false, backgroundColor: '#00000000',
    webPreferences: prefs,
  });
  makeGlassWindow(win);
  // Windows nous prévient quand l'espace réservé doit être recalculé (autre barre, résolution…)
  win.hookWindowMessage(APPBAR_MSG, (wp) => { if (wp.readUInt32LE(0) === 1 /* ABN_POSCHANGED */) { updateAppbar(); setTimeout(snapBar, 60); } });
  win.on('move', () => setImmediate(snapBar));
  placeWindow();
  win.setIgnoreMouseEvents(true, { forward: true });
  win.loadFile('index.html');
  win.once('ready-to-show', () => win.showInactive());
  if (process.env.LT_SNAP) setTimeout(async () => {
    fs.writeFileSync(process.env.LT_SNAP, (await win.webContents.capturePage()).toPNG());
    if (playerWin) fs.writeFileSync(process.env.LT_SNAP.replace(/\.png$/, '-player.png'), (await playerWin.webContents.capturePage()).toPNG());
    if (flyoutWin && flyoutWin.isVisible()) fs.writeFileSync(process.env.LT_SNAP.replace(/\.png$/, '-panel.png'), (await flyoutWin.webContents.capturePage()).toPNG());
    if (settingsWin) await settingsWin.webContents.executeJavaScript('scrollTo(0, 640)');
    if (settingsWin) fs.writeFileSync(process.env.LT_SNAP.replace(/\.png$/, '-settings.png'), (await settingsWin.webContents.capturePage()).toPNG());
  }, +process.env.LT_SNAP_DELAY || 9000);

  screen.on('display-metrics-changed', placeWindow);
  screen.on('display-added', placeWindow);
  screen.on('display-removed', placeWindow);
}

function createPlayer() {
  if (playerWin && !playerWin.isDestroyed()) return;
  const W = PLAYER_W, H = PLAYER_H;
  const b = display.workArea;
  const pos = settings.playerPos || { x: b.x + b.width - W - 20, y: b.y + b.height - H - BAR_HEIGHT };
  playerWin = new BrowserWindow({
    x: pos.x, y: pos.y, width: W, height: H,
    frame: false, transparent: true, resizable: false, skipTaskbar: true, alwaysOnTop: true,
    focusable: false, hasShadow: false, show: false, backgroundColor: '#00000000',
    webPreferences: prefs,
  });
  const me = playerWin;
  makeGlassWindow(playerWin);
  playerWin.loadFile('player.html');
  playerWin.once('ready-to-show', () => { if (!me.isDestroyed()) me.showInactive(); });
  playerWin.on('closed', () => { if (playerWin === me) playerWin = null; });
}
// Zone de dépôt : le bas de l'écran, là où est la barre
const PLAYER_W = 380, PLAYER_H = 156;
function overDock(b) { const d = display.bounds; return b.y + b.height * 0.6 > d.y + d.height - 80; }
let dockHint = false;
function hintDock(on) { if (on !== dockHint) { dockHint = on; win.webContents.send('dock-hint', on); } }

// Glisser le widget musique hors de la barre → il devient le lecteur détaché, sous le curseur
let dragging = false;
function mediaDrag(phase, x, y) {
  const pos = { x: Math.round(x - PLAYER_W / 2), y: Math.round(y - PLAYER_H / 2) };
  if (phase === 'start') {
    dragging = true;
    settings.playerPos = pos;
    if (!settings.playerDetached) updateSettings({ playerDetached: true });
    else if (playerWin) playerWin.setPosition(pos.x, pos.y);
  } else if (phase === 'move' && playerWin) {
    playerWin.setPosition(pos.x, pos.y);
    hintDock(overDock({ y: pos.y, height: PLAYER_H }));
  } else if (phase === 'end') {
    dragging = false;
    hintDock(false);
    if (overDock({ y: pos.y, height: PLAYER_H })) updateSettings({ playerDetached: false }); // relâché sur la barre : annulé
    else { settings.playerPos = pos; saveSettings(); }
  }
}
ipcMain.on('media-drag', (_e, { phase, x, y }) => { if (phase === 'start') startGrab('widget'); else if (!grab) mediaDrag(phase, x, y); });

/* Glisser suivi par le processus principal : on lit la vraie position du curseur et l'état du bouton
   de la souris. Dès que le bouton est relâché (où que ce soit), le glisser s'arrête : rien ne peut
   rester « bloqué » et voler les clics du bureau, comme le faisait le déplacement natif de Windows. */
let grab = null, grabTimer = null;
function startGrab(kind) {
  if (grab) return;
  const c = screen.getCursorScreenPoint();
  if (kind === 'widget') mediaDrag('start', c.x, c.y);
  const p = playerWin && !playerWin.isDestroyed() ? playerWin.getPosition() : [c.x, c.y];
  grab = { kind, sx: c.x, sy: c.y, ox: c.x - p[0], oy: c.y - p[1], moved: kind === 'widget' };
  grabTimer = setInterval(grabTick, 12);
}
function grabTick() {
  const c = screen.getCursorScreenPoint();
  if (!w32.mouseDown()) return endGrab(c);
  if (!grab.moved && Math.hypot(c.x - grab.sx, c.y - grab.sy) > 4) grab.moved = true;
  if (!grab.moved) return;
  if (grab.kind === 'widget') mediaDrag('move', c.x, c.y);
  else if (playerWin && !playerWin.isDestroyed()) {
    playerWin.setPosition(c.x - grab.ox, c.y - grab.oy);
    hintDock(overDock(playerWin.getBounds()));
  }
}
function endGrab(c = screen.getCursorScreenPoint()) {
  clearInterval(grabTimer);
  const g = grab; grab = null;
  if (!g) return;
  if (g.kind === 'widget') { mediaDrag('end', c.x, c.y); win.webContents.send('drag-done'); return; }
  if (!g.moved || !playerWin || playerWin.isDestroyed()) return;
  playerWin.webContents.send('drag-done');
  hintDock(false);
  if (overDock(playerWin.getBounds())) { updateSettings({ playerDetached: false }); return; }
  const [x, y] = playerWin.getPosition();
  settings.playerPos = { x, y }; saveSettings();
}
ipcMain.on('player-grab', () => startGrab('player'));

// Le lecteur s'aspire vers la barre (petite animation) avant de se fermer
function closePlayer() {
  const w = playerWin; playerWin = null;
  if (!w || w.isDestroyed()) return;
  w.webContents.send('leave');
  setTimeout(() => { if (!w.isDestroyed()) w.close(); }, 280);
}

/* ---------------- Animation d'ouverture des applis ----------------
   Une carte de verre jaillit de l'icône et s'agrandit jusqu'à la fenêtre qui vient de s'ouvrir.
   Fenêtre plein écran transparente, totalement traversée par la souris, cachée hors animation. */
let fxWin = null, fxShownAt = 0, pending = null, pendingTimer = null;
function createFx() {
  fxWin = new BrowserWindow({
    frame: false, transparent: true, resizable: false, movable: false, skipTaskbar: true, focusable: false,
    alwaysOnTop: true, hasShadow: false, show: false, backgroundColor: '#00000000', webPreferences: prefs,
  });
  fxWin.setIgnoreMouseEvents(true);
  fxWin.setAlwaysOnTop(true, 'screen-saver');
  fxWin.loadFile('fx.html');
}
function hideFx() { if (fxWin && !fxWin.isDestroyed() && fxWin.isVisible()) fxWin.hide(); }
ipcMain.on('fx-done', hideFx);
function playFx(origin, hwnd) {
  if (!settings.openAnim || !origin || !fxWin || fxWin.isDestroyed()) return;
  const r = w32.windowRect(hwnd);
  if (!r || r.right - r.left < 120 || r.bottom - r.top < 80) return;
  const to = screen.screenToDipRect(null, { x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top });
  const b = display.bounds;
  fxWin.setBounds(b);
  fxWin.setIgnoreMouseEvents(true);
  fxWin.showInactive(); fxShownAt = Date.now();
  fxWin.webContents.send('fx', {
    from: { x: origin.x - b.x, y: origin.y - b.y, w: origin.w, h: origin.h }, icon: origin.icon,
    to: { x: to.x - b.x, y: to.y - b.y, w: to.width, h: to.height },
  });
  setTimeout(hideFx, 1500); // sécurité
}
// Une appli vient d'être lancée : on guette sa nouvelle fenêtre pendant 12 s
function expectWindow(origin) {
  if (!settings.openAnim || !origin) return;
  const known = new Set(w32.listWindows(process.pid).map((w) => w.hwnd));
  clearInterval(pendingTimer);
  pending = { origin, known, until: Date.now() + 12000 };
  pendingTimer = setInterval(() => {
    if (!pending || Date.now() > pending.until) { clearInterval(pendingTimer); pending = null; return; }
    const fresh = w32.listWindows(process.pid).find((w) => !pending.known.has(w.hwnd) && !w.minimized);
    if (!fresh) return;
    const o = pending.origin; clearInterval(pendingTimer); pending = null;
    playFx(o, fresh.hwnd);
  }, 60);
}

/* ---------------- Win+R / Win+X en verre ---------------- */
function applyShortcuts() {
  try {
    w32.setWinShortcuts(settings.customPanels ? { 0x52: () => toggleFlyout('run'), 0x58: () => toggleFlyout('winx') } : {});
  } catch (e) { console.error('raccourcis', e); }
}

/* ---------------- Panneaux Liquid Glass ---------------- */
const PANELS = { dash: [380, 640], tray: [340, 340], run: [460, 260], winx: [300, 610], start: [660, 720], search: [660, 720], quick: [400, 560], calendar: [380, 540] };
let flyoutPanel = null, flyoutHiddenAt = 0;
function createFlyout() {
  flyoutWin = new BrowserWindow({
    width: 400, height: 500, frame: false, transparent: true, resizable: false, movable: false, skipTaskbar: true,
    alwaysOnTop: true, hasShadow: false, show: false, backgroundColor: '#00000000', webPreferences: prefs,
  });
  makeGlassWindow(flyoutWin);
  flyoutWin.loadFile('flyout.html');
  // Clic ailleurs → le panneau se ferme
  flyoutWin.on('blur', () => { if (!ignoreBlur) hideFlyout(); });
}
function hideFlyout() {
  if (!flyoutWin || !flyoutWin.isVisible()) return;
  flyoutHiddenAt = Date.now();
  flyoutWin.webContents.send('panel-hide');
  flyoutWin.hide();
}
let startX = null; // position du bouton Démarrer à l'écran (envoyée par la barre)
ipcMain.on('start-pos', (_e, x) => { startX = x; });
let ignoreBlur = false;
function toggleFlyout(panel) {
  if (!flyoutWin || flyoutWin.isDestroyed()) createFlyout();
  // re-clic sur le même bouton : on ferme (le blur vient de le faire juste avant)
  if (flyoutPanel === panel && (flyoutWin.isVisible() || Date.now() - flyoutHiddenAt < 300)) { hideFlyout(); return; }
  flyoutPanel = panel;
  const [W, H] = PANELS[panel];
  const d = display.bounds, gap = 8, barTop = d.y + d.height - 66;
  let x = panel === 'start' || panel === 'search' ? Math.round(d.x + (d.width - W) / 2) : d.x + d.width - W - 6;
  if (panel === 'run' || panel === 'dash') x = d.x + 10;                                                   // comme Windows : en bas à gauche
  if (panel === 'winx') x = Math.round(Math.max(d.x + 6, Math.min((startX ?? d.x + d.width / 2) - 24, d.x + d.width - W - 6)));
  if (panel === 'tray' && trayX != null) x = Math.round(Math.max(d.x + 6, Math.min(trayX - W / 2, d.x + d.width - W - 6)));
  flyoutWin.setBounds({ x, y: barTop - H - gap + 16, width: W, height: H });
  flyoutWin.webContents.send('panel', panel);
  flyoutWin.show(); flyoutWin.focus();
  ensureExcluded(flyoutWin);
}

/* ---------------- Météo, panneau à glisser, épingles ---------------- */
let lastWeather = null, weatherTimer = null;
async function refreshWeather() {
  clearTimeout(weatherTimer); weatherTimer = setTimeout(refreshWeather, 15 * 60000);
  if (!settings.weatherLoc) { lastWeather = null; broadcast('weather', null); return; }
  try { lastWeather = await extras.weather(settings.weatherLoc, settings.weatherUnit); broadcast('weather', lastWeather); }
  catch (e) { console.error('météo', e.message); }
}
let pinsTimer = null;
function pinsChanged() { clearTimeout(pinsTimer); pinsTimer = setTimeout(() => broadcast('pins', readPins()), 150); }
function watchPins() { try { fs.watch(extras.PIN_DIR(), () => pinsChanged()); } catch {} }
ipcMain.handle('extras', async (_e, cmd, arg) => {
  switch (cmd) {
    case 'weather': return lastWeather;
    case 'weather-refresh': await refreshWeather(); return lastWeather;
    case 'geocode': return extras.geocode(arg).catch(() => []);
    case 'leagues': return Object.entries(extras.LEAGUES).map(([id, [, name]]) => ({ id, name }));
    case 'scores': return extras.scores(settings.leagues, settings.teams).catch(() => []);
    case 'stocks': return extras.stocks(settings.stocks).catch(() => []);
    case 'dnd-get': return extras.dndGet();
    case 'dnd-set': return extras.dndSet(!!arg);
    case 'pins': return readPins();
    case 'pin': { const ok = extras.pin(arg); pinsChanged(); return ok; }
    case 'unpin': { const ok = extras.unpin(arg); pinsChanged(); return ok; }
    case 'app-menu': return showMenu([
      { label: arg.name, enabled: false }, { type: 'separator' },
      { label: 'Ouvrir', click: () => sys.launchApp(shell, arg) },
      readPins().some((p) => p.name.toLowerCase() === arg.name.toLowerCase())
        ? { label: 'Désépingler de la barre', click: () => { const p = readPins().find((x) => x.name.toLowerCase() === arg.name.toLowerCase()); extras.unpin(p.lnk); pinsChanged(); } }
        : { label: 'Épingler à la barre', click: () => { extras.pin({ name: arg.name, lnk: arg.launch, aumid: arg.aumid }); pinsChanged(); } },
    ]);
  }
});

/* ---------------- Menus clic droit en verre ----------------
   Les menus natifs de Windows s'affichent mal sur une fenêtre qui ne prend jamais le focus (la barre) :
   on les dessine dans le panneau en verre, au-dessus de la barre, près de la souris. */
let ctxActions = [];
function showMenu(items, anchorX) {
  if (!flyoutWin || flyoutWin.isDestroyed()) createFlyout();
  ctxActions = [];
  const view = items.map((it) => it.type === 'separator' ? { sep: true } : {
    label: it.label, checked: !!it.checked, danger: !!it.danger,
    head: it.enabled === false || !it.click,
    idx: it.enabled !== false && it.click ? ctxActions.push(it.click) - 1 : -1,
  });
  while (view.length && view[view.length - 1].sep) view.pop();
  const W = 290, H = Math.min(560, 20 + view.reduce((h, v) => h + (v.sep ? 9 : 34), 0));
  const d = display.bounds, barTop = d.y + d.height - 66;
  const cx = anchorX ?? screen.getCursorScreenPoint().x;
  flyoutPanel = 'ctx';
  flyoutWin.setBounds({ x: Math.round(Math.max(d.x + 6, Math.min(cx - 30, d.x + d.width - W - 6))), y: barTop - H - 8 + 16, width: W, height: H });
  flyoutWin.webContents.send('ctx-items', view);
  flyoutWin.webContents.send('panel', 'ctx');
  flyoutWin.show(); flyoutWin.focus();
  ensureExcluded(flyoutWin);
}
ipcMain.on('ctx-pick', (_e, i) => { const f = ctxActions[i]; hideFlyout(); if (f) setTimeout(f, 30); });

function openSettings() {
  if (settingsWin && !settingsWin.isDestroyed()) { settingsWin.show(); settingsWin.focus(); return; }
  settingsWin = new BrowserWindow({
    width: 760, height: 640, minWidth: 600, minHeight: 480, title: 'Paramètres — Liquid Taskbar',
    backgroundMaterial: 'mica', autoHideMenuBar: true, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  settingsWin.setMenu(null);
  settingsWin.loadFile('settings.html');
  settingsWin.once('ready-to-show', () => settingsWin.show());
  settingsWin.on('closed', () => { settingsWin = null; });
}

// Capture du moniteur principal pour l'effet de réfraction
function setupCapture() {
  session.defaultSession.setDisplayMediaRequestHandler(async (_req, cb) => {
    if (REC) { try { cb({}); } catch {} return; }
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
    const src = sources.find((s) => s.display_id === String(display.id)) || sources[0];
    cb({ video: src });
  });
}

/* =====================================================================
   SURVEILLANCE
   ===================================================================== */
let wasFullscreen = false;
function poll() {
  if (!win || win.isDestroyed()) return;
  try {
    if (settings.hideNative) hideNative();
    ensureExcluded(win); ensureExcluded(playerWin);
    snapBar();
    if (fxWin && !fxWin.isDestroyed() && fxWin.isVisible() && Date.now() - fxShownAt > 2000) hideFx();

    const fsNow = w32.foregroundIsFullscreen(screen.dipToScreenRect(null, display.bounds));
    if (fsNow !== wasFullscreen) {
      wasFullscreen = fsNow;
      for (const w of [win, playerWin]) if (w && !w.isDestroyed()) fsNow ? w.hide() : w.showInactive();
    }

    const data = { windows: w32.listWindows(process.pid), active: w32.foreground(), lang: w32.keyboardLang() };
    const json = JSON.stringify(data);
    if (json !== lastWindowsJson) { lastWindowsJson = json; win.webContents.send('state', data); }
  } catch (e) { console.error(e); }
}

/* =====================================================================
   IPC
   ===================================================================== */
ipcMain.handle('init', () => ({ weather: lastWeather, pins: readPins(), display: display.bounds, settings, media: lastMedia, version: app.getVersion() }));
ipcMain.handle('icon', (_e, p) => getIcon(p));
// Fond d'écran actuel (verre de secours si la capture n'est pas disponible)
let wallCache = null;
ipcMain.handle('wallpaper', () => {
  try {
    let f = path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Themes', 'TranscodedWallpaper');
    if (!fs.existsSync(f)) {
      const out = execSync('reg query "HKCU\\Control Panel\\Desktop" /v WallPaper', { windowsHide: true }).toString();
      f = (out.match(/WallPaper\s+REG_SZ\s+(.+)/i) || [])[1]?.trim();
    }
    if (!f || !fs.existsSync(f)) return null;
    const m = fs.statSync(f).mtimeMs;
    if (wallCache && wallCache.f === f && wallCache.m === m) return wallCache.url;
    const img = nativeImage.createFromBuffer(fs.readFileSync(f));
    if (img.isEmpty()) return null;
    const url = img.resize({ width: Math.min(1280, img.getSize().width), quality: 'good' }).toJPEG(85).toString('base64');
    wallCache = { f, m, url: 'data:image/jpeg;base64,' + url };
    return wallCache.url;
  } catch { return null; }
});
// Clics traversants : c'est le processus principal qui décide, d'après la position réelle du curseur
// et les zones des pilules envoyées par la barre. Ainsi la barre ne peut plus rester « collée »
// et bloquer les clics sur le bureau si un événement « souris sortie » se perd.
let hitRects = [], barHolds = false, barIgnoring = true;
ipcMain.on('hit-rects', (_e, rects) => { hitRects = rects || []; });
ipcMain.on('ignore-mouse', (_e, hold) => { barHolds = !hold; }); // compat : false = la barre garde la souris (glisser)
ipcMain.on('bar-hold', (_e, on) => { barHolds = !!on; });
let upTicks = 0;
function hitTest() {
  if (!win || win.isDestroyed() || !win.isVisible()) return;
  // la barre « garde » la souris seulement tant que le bouton est enfoncé
  if (barHolds && !grab) { upTicks = w32.mouseDown() ? 0 : upTicks + 1; if (upTicks > 6) { barHolds = false; win.webContents.send('drag-done'); } }
  const c = screen.getCursorScreenPoint(), b = win.getBounds();
  const x = c.x - b.x, y = c.y - b.y;
  const inside = barHolds || (x >= 0 && y >= 0 && x < b.width && y < b.height &&
    hitRects.some((r) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h));
  if (inside === barIgnoring) { barIgnoring = !inside; win.setIgnoreMouseEvents(barIgnoring, { forward: true }); }
}
ipcMain.on('launch', (_e, target, origin) => { expectWindow(origin); shell.openPath(target); });
ipcMain.on('focus', (_e, hwnd, origin) => {
  const wasMin = w32.isIconic(hwnd);
  w32.focusWindow(hwnd);
  if (wasMin && origin) setTimeout(() => playFx(origin, hwnd), 90); // fenêtre réduite qui revient
});
ipcMain.on('minimize', (_e, hwnd) => w32.minimizeWindow(hwnd));
ipcMain.on('keys', (_e, keys) => w32.sendKeys(keys));
ipcMain.on('media-cmd', (_e, cmd) => mediaCmd(cmd));
ipcMain.on('media-focus', () => focusMediaApp());

// Panneaux + système
ipcMain.on('flyout', (_e, panel) => toggleFlyout(panel));
ipcMain.on('flyout-hide', () => hideFlyout());
ipcMain.handle('volume-get', () => lastVolume);
// Applis en arrière-plan : liste gardée en mémoire et rafraîchie en fond (la lire prend quelques secondes)
let trayCache = [], trayAt = 0, trayBusy = null, trayX = null;
ipcMain.on('tray-pos', (_e, x) => { trayX = x; });
function refreshTray() {
  if (!trayBusy) trayBusy = sys.trayApps().then((l) => { trayCache = l; trayAt = Date.now(); trayBusy = null; return l; });
  return trayBusy;
}
// Historique de la boîte Exécuter
function pushRunHistory(t) {
  const h = (settings.runHistory || []).filter((x) => x.toLowerCase() !== t.toLowerCase());
  h.unshift(t); settings.runHistory = h.slice(0, 15); saveSettings();
}
ipcMain.handle('sys', async (_e, cmd, arg) => {
  switch (cmd) {
    case 'tray-list': if (Date.now() - trayAt > 8000) refreshTray(); return trayCache.length ? trayCache : refreshTray();
    case 'tray-refresh': return refreshTray();
    case 'tray-open': hideFlyout(); return sys.openTrayApp(shell, arg);
    case 'tray-folder': hideFlyout(); return shell.showItemInFolder(arg);
    case 'tray-menu': return showMenu([
      { label: arg.name, enabled: false }, { type: 'separator' },
      { label: 'Ouvrir', click: () => sys.openTrayApp(shell, arg.exe) },
      { label: "Ouvrir l'emplacement du fichier", click: () => shell.showItemInFolder(arg.exe) },
      { type: 'separator' },
      { label: "Quitter l'appli", danger: true, click: () => { try { process.kill(arg.pid); } catch {} trayCache = trayCache.filter((t) => t.pid !== arg.pid); } },
    ], trayX);
    case 'run-history': return settings.runHistory || [];
    case 'run': {
      const r = await sys.runCommand(arg.text, arg.admin);
      if (r.ok) { pushRunHistory(arg.text.trim()); hideFlyout(); }
      return r;
    }
    case 'run-browse': {
      ignoreBlur = true;
      try {
        const r = await dialog.showOpenDialog(flyoutWin, { title: 'Parcourir', properties: ['openFile'],
          filters: [{ name: 'Programmes', extensions: ['exe', 'bat', 'cmd', 'msc', 'lnk'] }, { name: 'Tous les fichiers', extensions: ['*'] }] });
        return r.canceled ? null : r.filePaths[0];
      } finally { ignoreBlur = false; if (flyoutWin && !flyoutWin.isDestroyed()) { flyoutWin.show(); flyoutWin.focus(); } }
    }
    case 'panel': return toggleFlyout(arg);
    case 'wifi-status': return sys.wifiStatus();
    case 'wifi-list': return sys.wifiNetworks();
    case 'wifi-connect': return sys.wifiConnect(arg);
    case 'wifi-disconnect': return sys.wifiDisconnect();
    case 'bright-get': return sys.getBrightness();
    case 'bright-set': return sys.setBrightness(arg);
    case 'apps': return sys.listApps(shell);
    case 'launch-app': hideFlyout(); expectWindow(arg && arg.origin); return sys.launchApp(shell, arg);
    case 'power': hideFlyout(); return sys.power(arg);
    case 'user': return sys.userName();
    case 'open': hideFlyout(); return shell.openExternal(arg);
    case 'web-search': hideFlyout(); return shell.openExternal('https://www.bing.com/search?q=' + encodeURIComponent(arg));
    case 'file-search': hideFlyout();
      return shell.openExternal('search-ms:query=' + encodeURIComponent(arg) + '&crumb=location:' + encodeURIComponent(process.env.USERPROFILE));
    case 'keys': hideFlyout(); return setTimeout(() => w32.sendKeys(arg), 120);
  }
});
ipcMain.on('menu-media', (e) => {
  const m = lastMedia;
  const sources = m.sources || [];
  const items = [];
  if (sources.length) {
    items.push({ label: 'Source contrôlée', enabled: false });
    items.push({ label: 'Automatique (celle qui joue)', type: 'radio', checked: !m.manual, click: () => mediaCmd('auto') });
    for (const src of sources) {
      const detail = [src.title, src.artist].filter(Boolean).join(' — ');
      items.push({
        label: sourceName(src.id) + (detail ? '  ·  ' + detail.slice(0, 50) : '') + (src.playing ? '  ▶' : ''),
        type: 'radio', checked: !!m.manual && m.app === src.id, click: () => mediaCmd('select ' + src.id),
      });
    }
    items.push({ type: 'separator' });
    if (m.active) items.push({ label: 'Ouvrir ' + sourceName(m.app), click: () => focusMediaApp() });
  }
  items.push({ label: 'Lancer un service', enabled: false }, ...serviceItems());
  showMenu(items);
});
ipcMain.on('menu-services', (e) => {
  showMenu([{ label: 'Lancer la musique', enabled: false }, { type: 'separator' }, ...serviceItems()]);
});
ipcMain.on('set-settings', (_e, patch) => updateSettings(patch));
ipcMain.on('open-settings', () => openSettings());
ipcMain.handle('login-item', (_e, v) => {
  const opts = app.isPackaged ? {} : { path: process.execPath, args: [path.resolve(__dirname)] };
  if (typeof v === 'boolean') app.setLoginItemSettings({ ...opts, openAtLogin: v });
  return app.getLoginItemSettings(opts).openAtLogin;
});
ipcMain.handle('pick-start-image', async () => {
  const r = await dialog.showOpenDialog(settingsWin || undefined, {
    title: 'Choisir une image ou un GIF pour le bouton Démarrer',
    filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'ico', 'svg'] }],
    properties: ['openFile'],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  const src = r.filePaths[0];
  const dest = path.join(app.getPath('userData'), 'start' + Date.now() + path.extname(src).toLowerCase());
  for (const f of fs.readdirSync(app.getPath('userData'))) if (/^start\d+\./.test(f)) try { fs.unlinkSync(path.join(app.getPath('userData'), f)); } catch {}
  fs.copyFileSync(src, dest);
  updateSettings({ startImage: dest });
  return dest;
});

// Désinstaller : on demande confirmation, on remet la barre Windows, puis on lance le désinstalleur
ipcMain.on('uninstall', async (e) => {
  const parent = BrowserWindow.fromWebContents(e.sender);
  const exe = path.join(path.dirname(process.execPath), 'Uninstall Liquid Taskbar.exe');
  if (!app.isPackaged || !fs.existsSync(exe)) {
    dialog.showMessageBox(parent, { type: 'info', title: 'Liquid Taskbar', message: 'Désinstallation indisponible',
      detail: "Ce bouton marche dans la version installée. Ici, ferme simplement l'appli." });
    return;
  }
  const r = await dialog.showMessageBox(parent, { type: 'warning', title: 'Liquid Taskbar', buttons: ['Désinstaller', 'Annuler'],
    defaultId: 1, cancelId: 1, message: 'Désinstaller Liquid Taskbar ?',
    detail: "L'appli sera supprimée et la barre des tâches Windows d'origine reviendra. Tes réglages sont gardés si tu réinstalles." });
  if (r.response !== 0) return;
  removeAppbar(); restoreTaskbar();
  spawn(exe, [], { detached: true, stdio: 'ignore' }).unref();
  app.exit(0);
});

ipcMain.on('menu-bar', () => {
  showMenu([
    { label: 'Paramètres de Liquid Taskbar…', click: openSettings },
    { type: 'separator' },
    { label: 'Gestionnaire des tâches', click: () => shell.openPath('taskmgr.exe') },
    { label: 'Paramètres de la barre Windows', click: () => shell.openExternal('ms-settings:taskbar') },
    { type: 'separator' },
    { label: 'Recharger', click: () => allWindows().forEach((w) => w.reload()) },
    { label: 'Quitter Liquid Taskbar', click: () => app.quit() },
  ]);
});

ipcMain.on('menu-app', (_e, { name, launch, hwnds, pinned, exe }) => {
  const items = [{ label: name, enabled: false }, { type: 'separator' }];
  if (launch) items.push({ label: 'Ouvrir une nouvelle fenêtre', click: () => shell.openPath(launch) });
  if (pinned) items.push({ label: 'Désépingler de la barre', click: () => { extras.unpin(pinned); pinsChanged(); } });
  else if (exe) items.push({ label: 'Épingler à la barre', click: () => { extras.pin({ name: name.replace(/\s+\(\d+ fenêtres\)$/, '').split(' - ').pop(), exe }); pinsChanged(); } });
  if (hwnds.length) items.push({
    label: hwnds.length > 1 ? 'Fermer toutes les fenêtres' : 'Fermer la fenêtre',
    click: () => hwnds.forEach((h) => w32.closeWindow(h)),
  });
  showMenu(items);
});

// Messages des pages (erreurs de capture…) recopiés dans la console pour le diagnostic
app.on('web-contents-created', (_e, wc) => wc.on('console-message', (_ev, level, msg, line, src) => {
  if (level >= 2 || /capture|verre/i.test(msg)) console.log('[page]', msg, path.basename(src || ''), line);
}));
// Mode tournage : fond d'écran plein écran derrière tout (cache les icônes du bureau)
function createStage() {
  const b = screen.getPrimaryDisplay().bounds;
  const st = new BrowserWindow({ ...b, frame: false, skipTaskbar: true, focusable: false, resizable: false, show: false, backgroundColor: '#000' });
  let f = path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Themes', 'TranscodedWallpaper');
  const img = nativeImage.createFromBuffer(fs.readFileSync(f)).toJPEG(92).toString('base64');
  st.loadURL('data:text/html,' + encodeURIComponent(`<body style="margin:0;background:url(data:image/jpeg;base64,${img}) center/cover"></body>`));
  st.once('ready-to-show', () => st.showInactive());
}

app.whenReady().then(() => {
  if (REC && process.env.LT_STAGE) createStage();
  if (!gotLock) return;
  if (RESTORE) { nativeHidden = true; restoreTaskbar(); app.exit(0); return; }
  loadSettings();
  setupCapture();
  createBar();
  if (settings.playerDetached) createPlayer();
  startMedia();
  setInterval(poll, 700);
  setInterval(hitTest, 40);
  createFlyout();
  createFx();
  applyShortcuts();
  setInterval(() => w32.refreshWinShortcuts(), 60000);
  setTimeout(refreshTray, 3000);
  setInterval(refreshTray, 30000);
  sys.listApps(shell).then(() => pinsChanged()); // préchargement (+ icônes des applis du Store épinglées)
  refreshWeather(); watchPins();
  if (process.env.LT_OPEN_SETTINGS) openSettings();
  if (process.env.LT_TEST_DRAG) setTimeout(() => { // test : glisser le widget musique hors de la barre
    const d = display.bounds; let i = 0;
    mediaDrag('start', d.width / 2, d.height - 40);
    const t = setInterval(() => { i++; mediaDrag(i < 20 ? 'move' : 'end', d.width / 2 + i * 15, d.height - 40 - i * 20); if (i >= 20) clearInterval(t); }, 30);
  }, 4000);
  if (process.env.LT_TEST_FX) setTimeout(() => { // test : animation d'ouverture sur la fenêtre au premier plan
    const d = display.bounds;
    playFx({ x: d.width / 2 - 20, y: d.height - 50, w: 40, h: 40, icon: '' }, w32.foreground());
    setTimeout(async () => fs.writeFileSync(process.env.LT_TEST_FX, (await fxWin.webContents.capturePage()).toPNG()), 230);
    setTimeout(() => console.log('WORKAREA', JSON.stringify(w32.getWorkArea()), 'fxVisible', fxWin.isVisible()), 2200);
  }, 5000);
  if (process.env.LT_PANEL) setTimeout(() => toggleFlyout(process.env.LT_PANEL), 5000);
});
app.on('before-quit', () => { app.isQuitting = true; removeAppbar(); if (mediaProc) mediaProc.kill(); restoreTaskbar(); });
app.on('window-all-closed', () => {});
