'use strict';
// Écran d'attente : s'affiche pendant un changement de langue ou de design, et disparaît quand tout est dessiné.
// Chargé en tête de page, pour rester visible quand un changement de langue recharge l'interface.

const BUSY_DELAY = 120; // une attente plus courte ne se voit pas : inutile de faire clignoter l'écran (voir style.css)
const BUSY_MIN = 500;
const COLORS = ['--bg', '--surface', '--text', '--accent'];
const resume = JSON.parse(sessionStorage.getItem('resume') || 'null') || {};
sessionStorage.removeItem('resume');
if (resume.colors) {
  document.documentElement.classList.add('resuming');
  for (const [k, v] of Object.entries(resume.colors)) document.documentElement.style.setProperty(k, v);
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
// Attend que l'écran soit vraiment redessiné. Une fenêtre cachée ne dessine rien : inutile d'y attendre.
const painted = async () =>
  document.hidden || Promise.race([new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), pause(400)]);

// Attend les polices et les images visibles à l'écran, sans jamais retenir l'utilisateur trop longtemps.
async function settled() {
  await painted();
  if (document.hidden) return;
  const images = [...document.images].filter((i) => {
    const r = i.getBoundingClientRect();
    return r.width && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  });
  await Promise.race([Promise.all([document.fonts.ready, ...images.map((i) => i.decode().catch(() => {}))]), pause(5000)]);
  await painted();
}

// Affiche l'attente avant de commencer : l'animation continue ensuite même si la page est occupée.
async function busy(text, work) {
  const box = document.getElementById('busy');
  if (box.matches(':popover-open')) return;
  const resuming = document.documentElement.classList.contains('resuming');
  box.querySelector('p').textContent = text;
  box.showPopover();
  const since = performance.now();
  try {
    await painted();
    await work();
    await settled();
    const shown = performance.now() - since - BUSY_DELAY;
    if (!document.hidden && !resuming && shown > 0 && shown < BUSY_MIN) await pause(BUSY_MIN - shown);
  } finally {
    document.documentElement.classList.remove('resuming');
    box.hidePopover();
  }
}
