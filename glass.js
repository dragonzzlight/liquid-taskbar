/* =====================================================================
   VERRE LIQUIDE (partagé par la barre et le lecteur détaché)
   On capture l'écran derrière la fenêtre (elle est exclue de la capture),
   puis flou + réfraction des bords (feDisplacementMap) + saturation.
   ===================================================================== */
(() => {
  const SVGNS = 'http://www.w3.org/2000/svg';
  const MARGIN = 24; // échantillonne au-delà des bords pour la réfraction

  // Thèmes : « glass » = verre transparent, « matte » = verre dépoli teinté.
  // Les couleurs sont dans themes.css (body[data-theme=...]).
  const THEMES = {
    'auto':        { name: 'Verre auto',    kind: 'glass', scale: 40, blur: 0.6, sat: 1.15, adaptive: true },
    'clair':       { name: 'Verre clair',   kind: 'glass', scale: 40, blur: 0.8, sat: 1.15 },
    'sombre':      { name: 'Verre sombre',  kind: 'glass', scale: 40, blur: 1.2, sat: 1.15 },
    'cristal':     { name: 'Cristal',       kind: 'glass', scale: 56, blur: 0,   sat: 1.1 },
    'mat-graphite':{ name: 'Mat graphite',  kind: 'matte', scale: 18, blur: 14,  sat: 1.2 },
    'mat-creme':   { name: 'Mat crème',     kind: 'matte', scale: 18, blur: 14,  sat: 1.1 },
    'mat-ocean':   { name: 'Mat océan',     kind: 'matte', scale: 18, blur: 14,  sat: 1.3 },
    'mat-rose':    { name: 'Mat rose',      kind: 'matte', scale: 18, blur: 14,  sat: 1.3 },
    'mat-menthe':  { name: 'Mat menthe',    kind: 'matte', scale: 18, blur: 14,  sat: 1.3 },
    'mat-lavande': { name: 'Mat lavande',   kind: 'matte', scale: 18, blur: 14,  sat: 1.3 },
    'mat-sunset':  { name: 'Mat sunset',    kind: 'matte', scale: 18, blur: 14,  sat: 1.4 },
  };

  let video = null, stream = null, wallpaper = null, paused = false, starting = false, retry = null;
  let dispBounds = { x: 0, y: 0, width: screen.width, height: screen.height };
  let params = THEMES.auto;
  let refraction = true;
  let minBlur = 0;
  let frost = 0.3; // réglage « verre dépoli » (0 = verre très clair, 1 = très dépoli) // les grands panneaux demandent plus de flou pour rester lisibles
  const glasses = [];
  let counter = 0;

  class Glass {
    constructor(el) {
      this.el = el; this.id = 'lg-' + (counter++);
      this.canvas = document.createElement('canvas');
      this.canvas.className = 'refract';
      this.ctx = this.canvas.getContext('2d');
      el.prepend(this.canvas);

      let svg = document.getElementById('lg-filters');
      if (!svg) {
        svg = document.createElementNS(SVGNS, 'svg');
        svg.id = 'lg-filters'; svg.setAttribute('width', 0); svg.setAttribute('height', 0);
        svg.style.position = 'absolute';
        document.body.prepend(svg);
      }
      const f = document.createElementNS(SVGNS, 'filter');
      f.setAttribute('id', this.id);
      f.setAttribute('filterUnits', 'userSpaceOnUse');
      f.setAttribute('primitiveUnits', 'userSpaceOnUse');
      f.setAttribute('color-interpolation-filters', 'sRGB');
      f.innerHTML = `
        <feImage result="map" preserveAspectRatio="none" x="0" y="0"/>
        <feGaussianBlur in="SourceGraphic" stdDeviation="2.2" result="blur"/>
        <feDisplacementMap in="blur" in2="map" scale="44" xChannelSelector="R" yChannelSelector="G" result="disp"/>
        <feColorMatrix in="disp" type="saturate" values="1.7"/>`;
      svg.appendChild(f);
      this.filter = f;
      this.canvas.style.filter = `url(#${this.id})`;
      this.applyParams();

      new ResizeObserver(() => this.rebuild()).observe(el);
      this.rebuild();
      glasses.push(this);
    }

    applyParams() {
      this.filter.querySelector('feGaussianBlur').setAttribute('stdDeviation', Math.max(params.blur + frost * 5, minBlur));
      this.filter.querySelector('feDisplacementMap').setAttribute('scale', refraction ? params.scale : 0);
      this.filter.querySelector('feColorMatrix').setAttribute('values', params.sat);
    }

    // Carte de déplacement : les pixels proches du bord « plient » vers l'intérieur.
    rebuild() {
      const w = Math.round(this.el.offsetWidth), h = Math.round(this.el.offsetHeight);
      if (!w || !h) return;
      const W = w + MARGIN * 2, H = h + MARGIN * 2;
      const dpr = devicePixelRatio || 1;
      Object.assign(this.canvas.style, { left: -MARGIN + 'px', top: -MARGIN + 'px', width: W + 'px', height: H + 'px' });
      this.canvas.width = Math.round(W * dpr); this.canvas.height = Math.round(H * dpr);
      this.W = W; this.H = H;

      const radius = Math.min(parseFloat(getComputedStyle(this.el).borderTopLeftRadius) || h / 2, h / 2, w / 2);
      const map = document.createElement('canvas');
      map.width = W; map.height = H;
      const mctx = map.getContext('2d');
      const img = mctx.createImageData(W, H);
      const cx = W / 2, cy = H / 2, r = radius, hw = w / 2 - r, hh = h / 2 - r;
      const edge = Math.min(22, Math.min(w, h) * 0.45);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const px = x + 0.5 - cx, py = y + 0.5 - cy;
          const qx = Math.abs(px) - hw, qy = Math.abs(py) - hh;
          const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r; // SDF rectangle arrondi
          let dx = 0, dy = 0;
          const t = -d;
          if (t > 0 && t < edge) {
            let nx, ny;
            if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy) || 1; nx = qx / l; ny = qy / l; }
            else if (qx > qy) { nx = 1; ny = 0; } else { nx = 0; ny = 1; }
            nx *= Math.sign(px) || 1; ny *= Math.sign(py) || 1;
            const s = Math.pow(1 - t / edge, 2.2);
            dx = -nx * s; dy = -ny * s;
          }
          const i = (y * W + x) * 4;
          img.data[i] = 128 + dx * 127; img.data[i + 1] = 128 + dy * 127; img.data[i + 2] = 128; img.data[i + 3] = 255;
        }
      }
      mctx.putImageData(img, 0, 0);
      for (const [k, v] of [['x', 0], ['y', 0], ['width', W], ['height', H]]) this.filter.setAttribute(k, v);
      const fe = this.filter.querySelector('feImage');
      fe.setAttribute('width', W); fe.setAttribute('height', H);
      fe.setAttribute('href', map.toDataURL());
    }

    draw() {
      // Source : la capture d'écran en direct, sinon le fond d'écran (le verre reste visible)
      const src = video && video.videoWidth ? video : (wallpaper && wallpaper.naturalWidth ? wallpaper : null);
      if (!src || !this.W || !this.el.offsetParent || !this.canvas.offsetParent) return; // caché : rien à dessiner
      const vw = src.videoWidth || src.naturalWidth, vh = src.videoHeight || src.naturalHeight;
      const rect = this.el.getBoundingClientRect();
      // le fond d'écran est « recadré » pour remplir l'écran, comme Windows le fait
      const k = src === video ? vw / dispBounds.width : Math.max(vw / dispBounds.width, vh / dispBounds.height);
      const ox = src === video ? 0 : (vw - dispBounds.width * k) / 2, oy = src === video ? 0 : (vh - dispBounds.height * k) / 2;
      const sw = this.W * k, sh = this.H * k;
      let sx = ox + (window.screenX - dispBounds.x + rect.left - MARGIN) * k;
      let sy = oy + (window.screenY - dispBounds.y + rect.top - MARGIN) * k;
      sx = Math.max(0, Math.min(sx, vw - sw));
      sy = Math.max(0, Math.min(sy, vh - sh));
      this.ctx.drawImage(src, sx, sy, sw, sh, 0, 0, this.canvas.width, this.canvas.height);
    }
  }

  // Thème « auto » : texte clair ou foncé selon la luminosité derrière
  const probe = document.createElement('canvas'); probe.width = 8; probe.height = 2;
  const pctx = probe.getContext('2d', { willReadFrequently: true });
  let lightScore = 0.5;
  function sampleLuminance() {
    if (!params.adaptive) { document.body.classList.remove('light'); return; }
    const g = glasses.find((x) => x.canvas.offsetParent); const c = g && g.canvas;
    if (!c || !c.width || (!video && !wallpaper)) return;
    pctx.drawImage(c, 0, 0, 8, 2);
    const d = pctx.getImageData(0, 0, 8, 2).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
    lightScore = lightScore * 0.6 + (sum / 16) * 0.4;
    if (lightScore > 0.62) document.body.classList.add('light');
    else if (lightScore < 0.52) document.body.classList.remove('light');
  }

  let frame = 0;
  function loop() {
    for (const g of glasses) g.draw();
    if (++frame % 20 === 0) sampleLuminance();
    requestAnimationFrame(loop);
  }

  // Capture de l'écran. Si elle échoue ou s'arrête (veille, changement d'écran…), on réessaie tout seul.
  function lost(why) {
    if (stream) stream.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    stream = null; video = null;
    document.body.classList.toggle('live', !!wallpaper);
    if (why) console.warn('Capture verre interrompue :', why);
    clearTimeout(retry);
    if (!paused) retry = setTimeout(startCapture, 2500);
  }
  async function startCapture() {
    if (starting || paused || video) return;
    starting = true;
    try {
      const s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false });
      if (paused) { s.getTracks().forEach((t) => t.stop()); return; }
      const v = document.createElement('video');
      v.muted = true; v.srcObject = s;
      await v.play();
      stream = s; video = v;
      document.body.classList.add('live');
      const track = s.getVideoTracks()[0];
      track.onended = () => lost('flux terminé');
    } catch (e) {
      lost('capture indisponible (' + (e && e.message) + ')');
    } finally { starting = false; }
  }
  // Fond d'écran : sert de verre de secours tant que la capture n'est pas prête
  async function loadWallpaper() {
    try {
      const url = window.bar && window.bar.wallpaper && await window.bar.wallpaper();
      if (!url) return;
      const img = new Image();
      img.onload = () => { wallpaper = img; document.body.classList.add('live'); };
      img.src = url;
    } catch {}
  }

  function setTheme(name, useRefraction = true, opts = {}) {
    minBlur = opts.minBlur || 0;
    if (opts.frost != null) frost = Math.max(0, Math.min(1, opts.frost / 100));
    document.body.style.setProperty('--frost', frost);
    params = THEMES[name] || THEMES.auto;
    refraction = useRefraction;
    document.body.dataset.theme = THEMES[name] ? name : 'auto';
    document.body.dataset.kind = params.kind;
    glasses.forEach((g) => g.applyParams());
    sampleLuminance();
  }

  window.LiquidGlass = {
    THEMES, Glass, setTheme,
    async start(display) {
      if (display) dispBounds = display;
      loadWallpaper();
      requestAnimationFrame(loop);
      await startCapture();
    },
    // Panneau caché depuis un moment : on coupe la capture (moins de flux en parallèle)
    pause() { paused = true; clearTimeout(retry); if (stream) lost(); },
    resume() { if (!paused) return; paused = false; startCapture(); },
  };
})();
