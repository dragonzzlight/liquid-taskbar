// Infos et actions système pour les panneaux Liquid Glass : Wi-Fi, luminosité, liste des applis, alimentation.
const { execFile, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

function run(cmd, args, timeout = 8000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { windowsHide: true, timeout, maxBuffer: 16 * 1024 * 1024, encoding: 'utf8' },
      (err, out) => resolve(err ? '' : out));
  });
}
// PowerShell avec sortie UTF-8 (les noms de réseaux/applis peuvent avoir des accents)
function ps(script, timeout = 15000) {
  const full = '[Console]::OutputEncoding=[Text.Encoding]::UTF8;' + script;
  return run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', full], timeout);
}

/* ---------------- Wi-Fi (netsh, sortie en français ou anglais) ---------------- */
// netsh écrit dans la page de code de la console : on passe par cmd + chcp 65001 pour avoir de l'UTF-8
const netsh = (args) => run('cmd.exe', ['/d', '/c', 'chcp 65001 >nul & netsh wlan ' + args]);

function field(block, ...names) {
  for (const n of names) {
    const m = block.match(new RegExp('^\\s*' + n + '\\s*:\\s*(.+)$', 'mi'));
    if (m) return m[1].trim();
  }
  return '';
}

async function wifiStatus() {
  const out = await netsh('show interfaces');
  if (!out.trim() || !/SSID/i.test(out)) return { available: !!out.trim() && /Wi-?Fi|Wireless|sans fil/i.test(out), connected: false };
  const ssid = field(out, 'SSID');
  const signal = parseInt(field(out, 'Signal')) || 0;
  return { available: true, connected: !!ssid, ssid, signal };
}

async function wifiNetworks() {
  const [list, profiles] = await Promise.all([netsh('show networks mode=bssid'), netsh('show profiles')]);
  const saved = new Set([...profiles.matchAll(/:\s*(.+)$/gm)].map((m) => m[1].trim()));
  const nets = [];
  for (const block of list.split(/\r?\n(?=SSID \d+)/)) {
    const m = block.match(/^SSID \d+\s*:\s*(.*)$/m);
    if (!m) continue;
    const ssid = m[1].trim();
    if (!ssid) continue;
    const signal = Math.max(0, ...[...block.matchAll(/Signal\s*:\s*(\d+)/g)].map((x) => +x[1]));
    const auth = field(block, 'Authentification', 'Authentication');
    if (!nets.find((n) => n.ssid === ssid)) nets.push({ ssid, signal, secure: !/ouvert|open/i.test(auth), saved: saved.has(ssid) });
  }
  return nets.sort((a, b) => b.signal - a.signal);
}

// Connexion possible seulement aux réseaux déjà enregistrés (sinon on ouvre les paramètres Windows)
async function wifiConnect(ssid) {
  const out = await netsh(`connect name="${ssid.replace(/"/g, '')}"`);
  return /réussi|success|completed/i.test(out);
}
const wifiDisconnect = () => netsh('disconnect');

/* ---------------- Luminosité (écrans de portable, via WMI) ---------------- */
async function getBrightness() {
  const out = await ps('(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction Stop | Select -First 1).CurrentBrightness');
  const v = parseInt(out);
  return Number.isFinite(v) ? v : null;
}
let brightTimer = null, brightPending = null;
function setBrightness(v) {
  brightPending = Math.max(0, Math.min(100, Math.round(v)));
  if (brightTimer) return;
  brightTimer = setTimeout(() => {
    brightTimer = null;
    ps(`Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods | Invoke-CimMethod -MethodName WmiSetBrightness -Arguments @{Timeout=0;Brightness=[byte]${brightPending}} | Out-Null`);
  }, 120);
}

/* ---------------- Applis du menu Démarrer ---------------- */
// Raccourcis du menu Démarrer + applis du Store (Get-StartApps)
let appsCache = null, appsTime = 0;
function walk(dir, out = []) {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(lnk|url)$/i.test(e.name)) out.push(p);
  }
  return out;
}
const JUNK = /uninstall|désinstall|desinstall|readme|lisez|help|aide|license|licence|website|site web|release notes|documentation|manual|manuel/i;

async function listApps(shell) {
  if (appsCache && Date.now() - appsTime < 5 * 60 * 1000) return appsCache;
  const dirs = [
    path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
  ];
  const apps = new Map();
  for (const file of dirs.flatMap((d) => walk(d))) {
    const name = path.basename(file).replace(/\.(lnk|url)$/i, '');
    if (JUNK.test(name) || apps.has(name.toLowerCase())) continue;
    let target = '', icon = '';
    if (file.toLowerCase().endsWith('.lnk')) {
      try { const d = shell.readShortcutLink(file); target = d.target || ''; icon = (d.icon || '').replace(/,-?\d+$/, ''); } catch {}
      if (target && /\.(txt|pdf|html?|chm|url)$/i.test(target)) continue;
    }
    icon = icon.replace(/%([^%]+)%/g, (m, v) => process.env[v] ?? m);
    apps.set(name.toLowerCase(), { name, launch: file, icons: [icon, target, file].filter(Boolean) });
  }
  // Applis du Store (Paramètres, Calculatrice, Spotify Store…) : lancées par shell:AppsFolder
  const out = await ps(
    "$pk=@{}; Get-AppxPackage | % { $pk[$_.PackageFamilyName]=$_.InstallLocation };" +
    "Get-StartApps | ? { $_.AppID -like '*!*' } | % { $f=$_.AppID.Split('!')[0]; [pscustomobject]@{n=$_.Name;id=$_.AppID;loc=$pk[$f]} } | ConvertTo-Json -Compress", 30000);
  try {
    let list = JSON.parse(out || '[]'); if (!Array.isArray(list)) list = [list];
    for (const a of list) {
      if (!a.n || apps.has(a.n.toLowerCase()) || JUNK.test(a.n)) continue;
      const appId = a.id.split('!')[1];
      apps.set(a.n.toLowerCase(), { name: a.n, aumid: a.id, icons: a.loc ? [{ pkg: a.loc, appId }] : [] });
    }
  } catch {}
  appsCache = [...apps.values()].sort((x, y) => x.name.localeCompare(y.name, 'fr', { sensitivity: 'base' }));
  appsTime = Date.now();
  return appsCache;
}

function launchApp(shell, app) {
  if (app.aumid) spawn('explorer.exe', ['shell:AppsFolder\\' + app.aumid], { detached: true, windowsHide: true }).unref();
  else if (app.launch) shell.openPath(app.launch);
}

/* ---------------- Alimentation ---------------- */
function power(action) {
  const cmds = {
    lock: ['rundll32.exe', ['user32.dll,LockWorkStation']],
    sleep: ['rundll32.exe', ['powrprof.dll,SetSuspendState', '0,1,0']],
    restart: ['shutdown.exe', ['/r', '/t', '0']],
    shutdown: ['shutdown.exe', ['/s', '/t', '0']],
    signout: ['shutdown.exe', ['/l']],
  };
  const c = cmds[action];
  if (c) spawn(c[0], c[1], { detached: true, windowsHide: true }).unref();
}

const userName = () => { try { return os.userInfo().username; } catch { return ''; } };

/* ---------------- Applis en arrière-plan (la flèche « ^ ») ---------------- */
// Le script est lu puis passé encodé à PowerShell (marche aussi une fois l'appli empaquetée).
async function trayApps() {
  try {
    const script = fs.readFileSync(path.join(__dirname, 'tray.ps1'), 'utf8');
    const enc = Buffer.from(script, 'utf16le').toString('base64');
    const raw = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc], 20000);
    const list = JSON.parse(raw.trim() || '[]');
    return (Array.isArray(list) ? list : [list]).map((a) => ({ ...a, icon: a.icon ? 'data:image/png;base64,' + a.icon : '' }));
  } catch { return []; }
}
// Clic sur une appli en arrière-plan : la relancer ramène sa fenêtre (Discord, Steam, Medal…)
function openTrayApp(shell, exe) { if (exe && fs.existsSync(exe)) shell.openPath(exe); }

/* ---------------- Exécuter (Win+R) ----------------
   Comme la boîte « Exécuter » de Windows : programme, dossier, site web, shell:…, variables %…%.
   On passe par Start-Process (même moteur que Windows) ; le texte est transmis par variables
   d'environnement, jamais recollé dans la ligne de commande. */
function splitCommand(text) {
  const t = text.trim().replace(/%([^%]+)%/g, (m, v) => process.env[v] ?? process.env[v.toUpperCase()] ?? m);
  const m = t.match(/^"([^"]+)"\s*(.*)$/) || t.match(/^(\S+)\s*(.*)$/);
  return m ? { prog: m[1], args: m[2] } : { prog: t, args: '' };
}
function runCommand(text, admin = false) {
  const { prog, args } = splitCommand(text);
  if (!prog) return Promise.resolve({ ok: false, error: 'vide' });
  const script = '$ErrorActionPreference="Stop";' +
    '$p=@{ FilePath = $env:LT_PROG }; if ($env:LT_ARGS) { $p.ArgumentList = $env:LT_ARGS }; if ($env:LT_ADMIN -eq "1") { $p.Verb = "RunAs" };' +
    'try { Start-Process @p; "OK" } catch { "ERR:" + $_.Exception.Message }';
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8;' + script],
      { windowsHide: true, timeout: 20000, encoding: 'utf8', env: { ...process.env, LT_PROG: prog, LT_ARGS: args, LT_ADMIN: admin ? '1' : '0' } },
      (err, out = '') => {
        const o = out.trim();
        if (o.startsWith('OK')) resolve({ ok: true });
        else resolve({ ok: false, error: o.replace(/^ERR:/, '') || (err && err.message) || 'erreur' });
      });
  });
}

const cachedApps = () => appsCache;
module.exports = { cachedApps, runCommand, trayApps, openTrayApp, wifiStatus, wifiNetworks, wifiConnect, wifiDisconnect, getBrightness, setBrightness, listApps, launchApp, power, userName };
