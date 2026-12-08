// Lecteur de musique détaché : carte en verre qu'on peut glisser n'importe où.
const card = document.getElementById('card');
new LiquidGlass.Glass(card);
MediaUI.bind(card);

const EMPTY = { active: true, title: 'Aucune musique', artist: 'Lance Spotify, YouTube…', playing: false, canNext: false, canPrev: false };
function show(m) { MediaUI.render(card, m && m.active ? m : EMPTY); }

document.getElementById('dock').onclick = () => window.bar.setSettings({ playerDetached: false });
window.bar.onMedia(show);
window.bar.onLeave(() => card.classList.add('leave'));

// Déplacer le lecteur : le processus principal suit le curseur tant que le bouton est enfoncé
// (remplace le déplacement natif de Windows, qui pouvait laisser la souris « bloquée »).
let downAt = null, justDragged = 0;
card.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || e.target.closest('button, .m-progress')) return;
  downAt = { x: e.screenX, y: e.screenY };
  window.bar.playerGrab();
});
window.bar.onDragDone(() => { justDragged = Date.now(); downAt = null; });
document.addEventListener('click', (ev) => { if (Date.now() - justDragged < 300) ev.stopPropagation(); }, true);
window.bar.onSettings((s) => LiquidGlass.setTheme(s.theme, s.refraction, { frost: s.frost }));

(async () => {
  const init = await window.bar.init();
  LiquidGlass.setTheme(init.settings.theme, init.settings.refraction, { frost: init.settings.frost });
  show(init.media);
  await LiquidGlass.start(init.display);
})();
