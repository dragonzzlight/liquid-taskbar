/* Lecteur de musique : partagé entre le widget de la barre et le lecteur détaché.
   Éléments reconnus dans `root` : .m-thumb (img), .m-title, .m-artist, boutons [data-cmd=prev|play|next],
   et en option .m-progress (barre cliquable pour avancer), .m-cur / .m-dur (temps). */
(() => {
  const ICONS = {
    play: '<svg viewBox="0 0 24 24"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><rect x="5.5" y="4" width="4.5" height="16" rx="1.4"/><rect x="14" y="4" width="4.5" height="16" rx="1.4"/></svg>',
    prev: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="2.6" height="14" rx="1"/><path d="M20 5.8v12.4a.9.9 0 0 1-1.4.75L9.3 12.75a.9.9 0 0 1 0-1.5l9.3-6.2A.9.9 0 0 1 20 5.8z"/></svg>',
    next: '<svg viewBox="0 0 24 24"><rect x="17.4" y="5" width="2.6" height="14" rx="1"/><path d="M4 5.8v12.4a.9.9 0 0 0 1.4.75l9.3-6.2a.9.9 0 0 0 0-1.5L5.4 5.05A.9.9 0 0 0 4 5.8z"/></svg>',
  };
  const NOTE = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff7eb3"/><stop offset="1" stop-color="#7a6cff"/></linearGradient></defs><rect width="48" height="48" rx="10" fill="url(#g)"/><path d="M30 12v16.5a5 5 0 1 1-2.5-4.33V17l-8 2v11.5a5 5 0 1 1-2.5-4.33V15z" fill="#fff" opacity=".92"/></svg>');

  const roots = new Set();

  function setMarquee(el, text) {
    if (!el || el.dataset.text === text) return;
    el.dataset.text = text;
    el.innerHTML = '';
    const s = document.createElement('span'); s.textContent = text; el.append(s);
    el.classList.remove('scroll');
    requestAnimationFrame(() => {
      const over = s.scrollWidth - el.clientWidth;
      if (over > 4) {
        el.style.setProperty('--dist', -(over + 10) + 'px');
        el.style.setProperty('--dur', Math.max(6, over / 18 + 4) + 's');
        el.classList.add('scroll');
      }
    });
  }

  const fmt = (t) => { t = Math.max(0, Math.floor(t || 0)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };

  // Position actuelle estimée (Windows ne la renvoie que de temps en temps)
  function positionOf(m) {
    if (!m || !m.duration) return 0;
    let p = m.position || 0;
    if (m.playing && m.updatedAt) p += (Date.now() - m.updatedAt) / 1000;
    return Math.min(p, m.duration);
  }

  function bind(root) {
    roots.add(root);
    root.querySelectorAll('[data-cmd]').forEach((b) => {
      b.innerHTML = ICONS[b.dataset.cmd] || '';
      b.addEventListener('click', (e) => { e.stopPropagation(); window.bar.media(b.dataset.cmd); });
    });
    // clic sur la pochette ou le titre → ouvre l'appli qui joue
    root.querySelectorAll('.m-thumb, .m-title').forEach((el) => {
      el.addEventListener('click', (e) => { e.stopPropagation(); window.bar.mediaFocus(); });
      el.dataset.tip = 'Ouvrir l\'appli';
    });
    // clic droit → choisir la source / lancer Spotify, YouTube Music, Deezer…
    root.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); window.bar.menuMedia(); });
    const bar = root.querySelector('.m-progress');
    if (bar) bar.addEventListener('click', (e) => {
      e.stopPropagation();
      const m = root._media;
      if (!m || !m.canSeek) return;
      const r = bar.getBoundingClientRect();
      const t = ((e.clientX - r.left) / r.width) * m.duration;
      window.bar.media('seek ' + t.toFixed(2));
      root._media = { ...m, position: t, updatedAt: Date.now() }; tick();
    });
  }

  function render(root, m) {
    if (!m || !m.active) return;
    root._media = m;
    root.querySelector('.m-thumb').src = m.thumb || NOTE;
    setMarquee(root.querySelector('.m-title'), m.title || 'Lecture en cours');
    const src = m.source || '';
    setMarquee(root.querySelector('.m-artist'), m.artist ? (src ? `${m.artist} · ${src}` : m.artist) : src);
    const play = root.querySelector('[data-cmd=play]');
    play.innerHTML = m.playing ? ICONS.pause : ICONS.play;
    play.dataset.tip = m.playing ? 'Pause' : 'Lecture';
    root.querySelector('[data-cmd=prev]').disabled = !m.canPrev;
    root.querySelector('[data-cmd=next]').disabled = !m.canNext;
    root.classList.toggle('playing', !!m.playing);
    root.classList.toggle('has-time', !!m.duration);
    root.classList.toggle('can-seek', !!m.canSeek);
    tick();
  }

  function tick() {
    for (const root of roots) {
      const m = root._media;
      const bar = root.querySelector('.m-progress');
      if (!m || !bar) continue;
      const pos = positionOf(m);
      bar.style.setProperty('--p', m.duration ? (pos / m.duration * 100).toFixed(2) + '%' : '0%');
      const cur = root.querySelector('.m-cur'), dur = root.querySelector('.m-dur');
      if (cur) cur.textContent = m.duration ? fmt(pos) : '';
      if (dur) dur.textContent = m.duration ? fmt(m.duration) : '';
    }
  }
  setInterval(tick, 500);

  window.MediaUI = { bind, render };
})();
