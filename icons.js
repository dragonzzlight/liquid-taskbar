// Extraction d'icônes : fichiers .ico (y compris PNG intégrés) et logos des applis packagées (Store/UWP).
const fs = require('fs');
const path = require('path');
const { nativeImage } = require('electron');

// ---------- .ico ----------
function icoToImage(file) {
  const buf = fs.readFileSync(file);
  if (buf.readUInt16LE(0) !== 0 || buf.readUInt16LE(2) !== 1) return null;
  const n = buf.readUInt16LE(4);
  const entries = [];
  for (let i = 0; i < n; i++) {
    const o = 6 + i * 16;
    entries.push({
      w: buf[o] || 256, h: buf[o + 1] || 256, bpp: buf.readUInt16LE(o + 6),
      size: buf.readUInt32LE(o + 8), offset: buf.readUInt32LE(o + 12),
    });
  }
  // la plus proche de 64 px, puis la meilleure profondeur
  entries.sort((a, b) => Math.abs(a.w - 64) - Math.abs(b.w - 64) || b.bpp - a.bpp);
  for (const e of entries) {
    const data = buf.subarray(e.offset, e.offset + e.size);
    if (data[0] === 0x89 && data[1] === 0x50) { // PNG intégré
      const img = nativeImage.createFromBuffer(Buffer.from(data));
      if (!img.isEmpty()) return img;
      continue;
    }
    // DIB 32 bits (BGRA, de bas en haut)
    const hdr = data.readUInt32LE(0);
    const w = data.readInt32LE(4), h2 = data.readInt32LE(8), bpp = data.readUInt16LE(14);
    if (bpp !== 32) continue;
    const h = Math.abs(h2) / 2;
    const px = data.subarray(hdr, hdr + w * h * 4);
    const out = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) px.copy(out, (h - 1 - y) * w * 4, y * w * 4, (y + 1) * w * 4);
    const img = nativeImage.createFromBitmap(out, { width: w, height: h });
    if (!img.isEmpty()) return img;
  }
  return null;
}

// ---------- Applis packagées : logo déclaré dans AppxManifest.xml ----------
function findManifest(exe) {
  let dir = path.dirname(exe);
  for (let i = 0; i < 4; i++) {
    const m = path.join(dir, 'AppxManifest.xml');
    if (fs.existsSync(m)) return m;
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return null;
}

function packagedLogo(exe, manifest = findManifest(exe), appId = null) {
  if (!manifest || !fs.existsSync(manifest)) return null;
  const xml = fs.readFileSync(manifest, 'utf8');
  const root = path.dirname(manifest);
  const exeRel = exe ? path.relative(root, exe).toLowerCase() : '';

  // Choisit l'<Application> qui correspond (Id, sinon exécutable), sinon la première
  const apps = [...xml.matchAll(/<Application\b[\s\S]*?<\/Application>/g)].map((m) => m[0]);
  let appXml = (appId && apps.find((a) => a.includes(`Id="${appId}"`))) || apps.find((a) => {
    const ex = (a.match(/Executable="([^"]+)"/) || [])[1];
    return ex && ex.toLowerCase().replace(/\//g, '\\') === exeRel;
  }) || apps[0] || xml;

  const logo = (appXml.match(/Square44x44Logo="([^"]+)"/) || appXml.match(/Square150x150Logo="([^"]+)"/) ||
    xml.match(/<Logo>([^<]+)<\/Logo>/) || [])[1];
  if (!logo) return null;

  const full = path.join(root, logo);
  const dir = path.dirname(full);
  const base = path.basename(full, path.extname(full)).toLowerCase();
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.toLowerCase().startsWith(base + '.') && /\.png$/i.test(f)); } catch {}
  if (!files.length) return fs.existsSync(full) ? full : null;

  const score = (f) => {
    const l = f.toLowerCase();
    let s = 0;
    if (l.includes('altform-unplated')) s += 100;          // sans fond coloré
    if (l.includes('altform-lightunplated')) s += 90;
    if (l.includes('contrast-')) s -= 500;
    const t = l.match(/targetsize-(\d+)/); if (t) s += 50 - Math.abs(+t[1] - 48);
    const sc = l.match(/scale-(\d+)/); if (sc) s += 30 - Math.abs(+sc[1] - 200) / 10;
    return s;
  };
  files.sort((a, b) => score(b) - score(a));
  return path.join(dir, files[0]);
}

function imageToUrl(img) {
  if (!img || img.isEmpty()) return null;
  const s = img.getSize();
  return (s.width > 64 ? img.resize({ width: 64, quality: 'best' }) : img).toDataURL();
}

async function iconFor(app, p) {
  // appli du Store : { pkg: dossier d'installation, appId }
  if (p && typeof p === 'object' && p.pkg) {
    const logo = packagedLogo(null, path.join(p.pkg, 'AppxManifest.xml'), p.appId);
    return logo ? imageToUrl(nativeImage.createFromPath(logo)) : null;
  }
  if (!p || !fs.existsSync(p)) return null;
  const ext = path.extname(p).toLowerCase();
  if (ext === '.ico') return imageToUrl(icoToImage(p));
  if (ext === '.png') return imageToUrl(nativeImage.createFromPath(p));
  if (ext === '.exe') {
    const logo = packagedLogo(p);
    if (logo) { const u = imageToUrl(nativeImage.createFromPath(logo)); if (u) return u; }
  }
  return (await app.getFileIcon(p, { size: 'large' })).toDataURL();
}

module.exports = { iconFor };
