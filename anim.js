/* =====================================================================
   ANIMATIONS « LIQUIDES » DE LA BARRE
   - une lentille de verre qui glisse d'une icône à l'autre (ressort + étirement)
   - grossissement doux des icônes proches du curseur
   - reflet de lumière qui suit la souris sur le verre
   - onde au clic
   ===================================================================== */
(() => {
  const TARGETS = '.item, .tray-btn, .search';

  // ---- Ressort simple (position + largeur), recalculé à chaque image ----
  class Spring {
    constructor(v) { this.v = v; this.target = v; this.vel = 0; }
    step(dt, k = 260, d = 22) {
      const a = k * (this.target - this.v) - d * this.vel;
      this.vel += a * dt; this.v += this.vel * dt;
      return Math.abs(this.vel) > 0.01 || Math.abs(this.target - this.v) > 0.05;
    }
  }

  // ---- Lentille par pilule ----
  const lenses = [];
  for (const pill of document.querySelectorAll('.pill')) {
    const content = pill.querySelector('.content');
    const lens = document.createElement('div'); lens.className = 'lens';
    content.prepend(lens);
    const shine = document.createElement('div'); shine.className = 'shine';
    pill.append(shine);
    lenses.push({ pill, content, lens, x: new Spring(0), w: new Spring(0), op: new Spring(0), h: 44, on: null });
  }

  let raf = 0, last = 0;
  function frame(t) {
    const dt = Math.min(0.032, (t - (last || t)) / 1000 || 0.016); last = t;
    let moving = false;
    for (const L of lenses) {
      moving = L.x.step(dt) | L.w.step(dt) | L.op.step(dt, 180, 24) || moving;
      const stretch = Math.min(0.35, Math.abs(L.x.vel) / 2600); // s'étire pendant qu'elle glisse
      L.lens.style.transform = `translateX(${L.x.v}px) scaleX(${1 + stretch}) scaleY(${1 - stretch * 0.45})`;
      L.lens.style.width = Math.max(0, L.w.v) + 'px';
      L.lens.style.height = L.h + 'px';
      L.lens.style.opacity = Math.max(0, Math.min(1, L.op.v));
    }
    raf = moving ? requestAnimationFrame(frame) : 0;
    if (!raf) last = 0;
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };

  function moveLens(L, el) {
    if (el === L.on) return;
    if (!el) { L.on = null; L.op.target = 0; kick(); return; }
    const cr = L.content.getBoundingClientRect(), r = el.getBoundingClientRect();
    const x = r.left - cr.left, w = r.width;
    if (!L.on || L.op.v < 0.05) { L.x.v = x + w / 2 - 4; L.w.v = 8; } // apparaît depuis le centre
    L.on = el; L.x.target = x; L.w.target = w; L.op.target = 1;
    L.h = r.height; L.lens.style.top = (r.top - cr.top) + 'px';
    L.lens.style.borderRadius = getComputedStyle(el).borderRadius;
    kick();
  }

  // ---- Grossissement façon dock ----
  function magnify(mx) {
    for (const it of document.querySelectorAll('#main .item')) {
      if (mx == null) { it.style.removeProperty('--mag'); continue; }
      const r = it.getBoundingClientRect();
      const d = Math.abs(mx - (r.left + r.width / 2));
      const f = Math.max(0, 1 - d / 110);
      it.style.setProperty('--mag', (f * f).toFixed(3));
    }
  }

  document.addEventListener('mousemove', (e) => {
    for (const L of lenses) {
      const over = L.pill.contains(e.target);
      const t = over ? e.target.closest(TARGETS) : null;
      moveLens(L, t && L.pill.contains(t) && !t.closest('.dragging') ? t : null);
      // reflet qui suit la souris
      if (over) {
        const r = L.pill.getBoundingClientRect();
        L.pill.style.setProperty('--mx', (e.clientX - r.left) + 'px');
        L.pill.style.setProperty('--my', (e.clientY - r.top) + 'px');
      }
      L.pill.classList.toggle('lit', over);
    }
    const main = document.getElementById('main');
    magnify(main.contains(e.target) ? e.clientX : null);
  });
  document.addEventListener('mouseleave', () => {
    for (const L of lenses) { moveLens(L, null); L.pill.classList.remove('lit'); }
    magnify(null);
  });
  // les icônes bougent (appli ouverte/fermée) : la lentille suit
  new MutationObserver(() => { for (const L of lenses) if (L.on) { const el = L.on; L.on = null; if (el.isConnected) moveLens(L, el); else moveLens(L, null); } })
    .observe(document.getElementById('apps'), { childList: true });

  // ---- Onde au clic ----
  document.addEventListener('pointerdown', (e) => {
    const t = e.target.closest(TARGETS);
    if (!t || e.button !== 0) return;
    const r = t.getBoundingClientRect();
    const s = document.createElement('span'); s.className = 'ripple';
    const size = Math.max(r.width, r.height) * 1.6;
    Object.assign(s.style, { width: size + 'px', height: size + 'px', left: (e.clientX - r.left - size / 2) + 'px', top: (e.clientY - r.top - size / 2) + 'px' });
    t.append(s);
    s.addEventListener('animationend', () => s.remove(), { once: true });
  });

  // ---- Arrivée de la barre ----
  document.body.classList.add('intro');
  setTimeout(() => document.body.classList.remove('intro'), 1400);
})();
