// Animation d'ouverture : la carte part de l'icône, s'étire comme une goutte jusqu'à la taille
// de la fenêtre, puis fond en laissant apparaître l'appli.
window.bar.onFx(({ from, to, icon }) => {
  document.body.innerHTML = '';
  const el = document.createElement('div');
  el.className = 'fx';
  if (icon) { const img = document.createElement('img'); img.src = icon; el.append(img); }
  document.body.append(el);

  const px = (r, radius) => ({ left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px', borderRadius: radius + 'px' });
  // petite « goutte » intermédiaire : un peu plus haute que large, pour l'effet liquide
  const mid = { x: from.x + (to.x - from.x) * 0.55, y: from.y + (to.y - from.y) * 0.62, w: from.w + (to.w - from.w) * 0.42, h: from.h + (to.h - from.h) * 0.58 };
  const grow = el.animate([
    { ...px(from, 16), opacity: 0.2 },
    { ...px(mid, 60), opacity: 1, offset: 0.45 },
    { ...px({ x: to.x - 6, y: to.y - 6, w: to.w + 12, h: to.h + 12 }, 18), opacity: 1, offset: 0.8 },
    { ...px(to, 12), opacity: 1 },
  ], { duration: 460, easing: 'cubic-bezier(.25,.8,.3,1)', fill: 'forwards' });
  const img = el.querySelector('img');
  if (img) img.animate([{ transform: 'scale(.5)' }, { transform: 'scale(1.25)', offset: 0.6 }, { transform: 'scale(1)' }],
    { duration: 460, easing: 'cubic-bezier(.3,1.4,.5,1)', fill: 'forwards' });

  grow.onfinish = () => {
    const fade = el.animate([{ opacity: 1, filter: 'blur(0)' }, { opacity: 0, filter: 'blur(6px)' }],
      { duration: 260, easing: 'ease-out', fill: 'forwards' });
    fade.onfinish = () => { el.remove(); window.bar.fxDone(); };
  };
});
