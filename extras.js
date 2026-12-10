// Données du panneau « à glisser » : météo, matchs suivis, bourse, ne pas déranger, applis épinglées.
// Tout passe par des services gratuits sans clé : Open-Meteo (météo), ESPN (scores), Yahoo Finance (bourse).
const { net, shell } = require('electron');
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) LiquidTaskbar';
async function getJSON(url) {
  const r = await net.fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

/* ---------------- Météo (Open-Meteo) ---------------- */
// Codes météo WMO → libellé + icône
const WMO = {
  0: ['Ensoleillé', 'sun'], 1: ['Plutôt dégagé', 'sun-cloud'], 2: ['Partiellement nuageux', 'sun-cloud'], 3: ['Couvert', 'cloud'],
  45: ['Brouillard', 'fog'], 48: ['Brouillard givrant', 'fog'],
  51: ['Bruine légère', 'drizzle'], 53: ['Bruine', 'drizzle'], 55: ['Bruine forte', 'drizzle'], 56: ['Bruine verglaçante', 'drizzle'], 57: ['Bruine verglaçante', 'drizzle'],
  61: ['Pluie faible', 'rain'], 63: ['Pluie', 'rain'], 65: ['Forte pluie', 'rain'], 66: ['Pluie verglaçante', 'rain'], 67: ['Pluie verglaçante', 'rain'],
  71: ['Neige faible', 'snow'], 73: ['Neige', 'snow'], 75: ['Forte neige', 'snow'], 77: ['Grains de neige', 'snow'],
  80: ['Averses', 'rain'], 81: ['Averses', 'rain'], 82: ['Fortes averses', 'rain'], 85: ['Averses de neige', 'snow'], 86: ['Averses de neige', 'snow'],
  95: ['Orage', 'storm'], 96: ['Orage et grêle', 'storm'], 99: ['Orage et grêle', 'storm'],
};
async function geocode(city) {
  const j = await getJSON('https://geocoding-api.open-meteo.com/v1/search?count=5&language=fr&name=' + encodeURIComponent(city));
  return (j.results || []).map((r) => ({ name: r.name, region: [r.admin1, r.country].filter(Boolean).join(', '), lat: r.latitude, lon: r.longitude }));
}
async function weather(loc, unit = 'c') {
  if (!loc) return null;
  const u = unit === 'f' ? '&temperature_unit=fahrenheit' : '';
  const j = await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}` +
    '&current=temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,relative_humidity_2m' +
    '&hourly=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min,weather_code&forecast_days=5&timezone=auto' + u);
  const c = j.current;
  const now = Date.now();
  const hours = [];
  for (let i = 0; i < j.hourly.time.length && hours.length < 6; i++) {
    const t = new Date(j.hourly.time[i]).getTime();
    if (t < now - 30 * 60000) continue;
    hours.push({ t: j.hourly.time[i].slice(11, 16), temp: Math.round(j.hourly.temperature_2m[i]), icon: iconOf(j.hourly.weather_code[i], j.hourly.is_day[i]) });
  }
  const days = j.daily.time.map((d, i) => ({ d, max: Math.round(j.daily.temperature_2m_max[i]), min: Math.round(j.daily.temperature_2m_min[i]), icon: iconOf(j.daily.weather_code[i], 1) }));
  return {
    city: loc.name, temp: Math.round(c.temperature_2m), feels: Math.round(c.apparent_temperature), unit: unit === 'f' ? '°F' : '°C',
    label: (WMO[c.weather_code] || ['—'])[0], icon: iconOf(c.weather_code, c.is_day), wind: Math.round(c.wind_speed_10m), humidity: c.relative_humidity_2m,
    max: days[0] && days[0].max, min: days[0] && days[0].min, hours, days, at: now,
  };
}
function iconOf(code, isDay) {
  let i = (WMO[code] || [0, 'cloud'])[1];
  if (!isDay) i = i === 'sun' ? 'moon' : i === 'sun-cloud' ? 'moon-cloud' : i;
  return i;
}

/* ---------------- Matchs (ESPN) ---------------- */
const LEAGUES = {
  'fra.1': ['soccer', 'Ligue 1'], 'eng.1': ['soccer', 'Premier League'], 'esp.1': ['soccer', 'LaLiga'], 'ita.1': ['soccer', 'Serie A'],
  'ger.1': ['soccer', 'Bundesliga'], 'uefa.champions': ['soccer', 'Ligue des champions'], 'uefa.europa': ['soccer', 'Ligue Europa'],
  'fifa.world': ['soccer', 'Coupe du monde'], 'nba': ['basketball', 'NBA'], 'nfl': ['football', 'NFL'], 'nhl': ['hockey', 'NHL'],
};
const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
async function scores(leagues = [], teams = []) {
  const want = teams.map(norm).filter(Boolean);
  const out = [];
  await Promise.all(leagues.filter((l) => LEAGUES[l]).map(async (l) => {
    try {
      const [sport, name] = LEAGUES[l];
      const j = await getJSON(`https://site.api.espn.com/apis/site/v2/sports/${sport}/${l}/scoreboard`);
      for (const ev of j.events || []) {
        const comp = (ev.competitions || [])[0]; if (!comp) continue;
        const cs = comp.competitors || [];
        const home = cs.find((c) => c.homeAway === 'home') || cs[0], away = cs.find((c) => c.homeAway === 'away') || cs[1];
        if (!home || !away) continue;
        const names = [home.team.displayName, home.team.shortDisplayName, away.team.displayName, away.team.shortDisplayName].map(norm).join(' | ');
        if (want.length && !want.some((w) => names.includes(w))) continue;
        const st = ev.status.type;
        out.push({
          league: name, date: ev.date, state: st.state, // pre | in | post
          detail: st.state === 'in' ? (ev.status.displayClock || st.shortDetail) : st.shortDetail,
          home: { name: home.team.shortDisplayName || home.team.displayName, logo: home.team.logo, score: home.score },
          away: { name: away.team.shortDisplayName || away.team.displayName, logo: away.team.logo, score: away.score },
        });
      }
    } catch (e) { console.error('scores', l, e.message); }
  }));
  const rank = { in: 0, post: 1, pre: 2 };
  return out.sort((a, b) => rank[a.state] - rank[b.state] || new Date(a.date) - new Date(b.date)).slice(0, 8);
}

/* ---------------- Bourse (Yahoo Finance) ---------------- */
async function stocks(symbols = []) {
  const list = await Promise.all(symbols.slice(0, 8).map(async (sym) => {
    try {
      const j = await getJSON(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=1d&interval=15m`);
      const r = j.chart.result[0], m = r.meta;
      const prev = m.chartPreviousClose ?? m.previousClose, price = m.regularMarketPrice;
      const closes = ((r.indicators.quote[0] || {}).close || []).filter((x) => x != null);
      return { sym, name: m.shortName || m.longName || sym, price, currency: m.currency, change: prev ? (price - prev) / prev * 100 : 0, spark: closes };
    } catch (e) { return { sym, error: true }; }
  }));
  return list;
}

/* ---------------- Ne pas déranger ----------------
   Windows 11 n'offre pas de moyen documenté pour basculer son mode « Ne pas déranger ».
   On utilise l'interrupteur « Notifications » de Windows (Paramètres › Système › Notifications) :
   désactivé = plus aucune bannière ni son. */
const PUSH = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\PushNotifications';
function regRun(args) { return new Promise((res) => execFile('reg.exe', args, { windowsHide: true }, (e, out) => res(e ? '' : out))); }
async function dndGet() { const o = await regRun(['query', PUSH, '/v', 'ToastEnabled']); const m = o.match(/0x(\d+)/); return m ? m[1] === '0' : false; }
async function dndSet(on) { await regRun(['add', PUSH, '/v', 'ToastEnabled', '/t', 'REG_DWORD', '/d', on ? '0' : '1', '/f']); return dndGet(); }

/* ---------------- Applis épinglées ----------------
   Mêmes raccourcis que la barre Windows (dossier « User Pinned\TaskBar »). */
const PIN_DIR = () => path.join(process.env.APPDATA, 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar');
const safeName = (s) => (s || 'Application').replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 80) || 'Application';
// app : { name, exe } (appli lancée) | { name, lnk } (raccourci du menu Démarrer) | { name, aumid } (appli du Store)
function pin(app) {
  fs.mkdirSync(PIN_DIR(), { recursive: true });
  const dest = path.join(PIN_DIR(), safeName(app.name) + '.lnk');
  if (app.lnk && fs.existsSync(app.lnk)) { fs.copyFileSync(app.lnk, dest); }
  else if (app.aumid) shell.writeShortcutLink(dest, 'create', { target: 'C:\\Windows\\explorer.exe', args: 'shell:AppsFolder\\' + app.aumid, description: 'aumid:' + app.aumid });
  else if (app.exe) shell.writeShortcutLink(dest, 'create', { target: app.exe, icon: app.exe, iconIndex: 0, cwd: path.dirname(app.exe) });
  else return false;
  const now = new Date(); try { fs.utimesSync(dest, now, now); } catch {}
  return true;
}
function unpin(lnk) {
  if (!lnk || path.dirname(lnk).toLowerCase() !== PIN_DIR().toLowerCase()) return false;
  try { fs.unlinkSync(lnk); return true; } catch { return false; }
}

module.exports = { geocode, weather, scores, stocks, LEAGUES, dndGet, dndSet, pin, unpin, PIN_DIR };
