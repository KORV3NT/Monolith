'use strict';
// Panneaux de côté : largeur réglable à la souris, et cartes qui remplissent toujours la place entre les deux.

const PANELS = {
  sidebar: { setting: 'sidebarWidth', variable: '--sidebar-user', label: t('Width of the library panel') },
  detail: { setting: 'detailWidth', variable: '--detail-user', label: t('Width of the game panel') },
};

// La largeur demandée est gardée telle quelle ; c'est la feuille de style qui la borne selon la fenêtre.
// Une fenêtre rapetissée resserre donc les panneaux, et leur rend leur largeur quand elle s'agrandit.
function setPanelWidths() {
  for (const { setting, variable } of Object.values(PANELS)) {
    const width = S.settings[setting];
    if (Number.isFinite(width)) document.body.style.setProperty(variable, `${width}px`);
    else document.body.style.removeProperty(variable);
  }
}
function layoutPanels() {
  fitCards();
  placeGrips();
}
function resetPanels() {
  for (const { setting } of Object.values(PANELS)) setSetting(setting, null);
  drawSettings();
}

// ---------- Cartes ----------

// Ouvrir la fiche ne change pas la taille des cartes : elles gardent la largeur exacte qu'elles ont fiche fermée.
// Pour ne jamais laisser de vide à côté d'elles, une fiche de largeur automatique s'ajuste un peu (FIT), puis l'espace entre les cartes.
const FIT = 90;
let fitted = '',
  closedCards = { key: '', width: 0 };
function fitCards() {
  const main = $('#main'),
    layout = $('#layout'),
    detail = $('#detail'),
    grid = $('.grid:not(.list)', main);
  const open = grid && !isGalerie() && !detail.hidden;
  const { cardWidth, gap, design, sidebar, detailWidth } = S.settings;
  const cards = [
    innerWidth,
    cardWidth,
    gap,
    design,
    sidebar,
    $('#sidebar').offsetWidth,
    ui.nav,
    main.querySelectorAll('.card').length,
  ].join();
  const key = open ? `${cards} ${detailWidth}` : '';
  if (key === fitted) return;
  fitted = key;
  const top = main.scrollTop;
  main.style.removeProperty('--tile');
  layout.style.removeProperty('--fit');
  if (!open) return;
  if (closedCards.key !== cards) {
    layout.classList.add('measuring');
    closedCards = { key: cards, width: parseFloat(getComputedStyle(grid).gridTemplateColumns) };
    layout.classList.remove('measuring');
  }
  const { tile, fit } = fitColumns({
    width: closedCards.width,
    gap,
    room: grid.getBoundingClientRect().width,
    spare: detail.offsetWidth - parseFloat(getComputedStyle(detail).getPropertyValue('--detail-min')),
    locked: Number.isFinite(detailWidth),
  });
  main.style.setProperty('--tile', `min(${tile}px, 100%)`);
  layout.style.setProperty('--fit', `${fit}px`);
  main.scrollTop = top;
}
// width : largeur voulue ; room : place disponible ; spare : ce que la fiche peut céder ; locked : largeur choisie, on n'y touche pas.
// Un pixel de marge pour les arrondis.
function fitColumns({ width, gap, room, spare, locked }) {
  const step = width + gap,
    n = Math.floor((room + gap) / step),
    empty = room + gap - n * step,
    missing = Math.ceil(step - empty) + 1,
    most = locked ? 0 : FIT;
  const grow = Math.max(0, Math.min(most, Math.floor(empty) - 1)),
    canShrink = missing <= Math.min(most, spare),
    canGrow = n > 1 && (empty - grow) / (n - 1) <= (locked ? 40 : 24);
  if (canShrink && (missing <= empty || !canGrow)) return { tile: width, fit: -missing };
  if (canGrow) return { tile: width, fit: grow };
  // Trop peu de colonnes pour répartir le reste : la taille la plus proche qui remplit la ligne.
  const fill = (k) => (room - (k - 1) * gap) / k - 0.5;
  const [tile] = [Math.max(1, n), n + 1].map(fill).sort((a, b) => Math.abs(Math.log(a / width)) - Math.abs(Math.log(b / width)));
  return { tile, fit: 0 };
}

// ---------- Bords à glisser ----------

// Côté du bord libre : à droite pour un panneau posé à gauche, et inversement.
const gripSide = (name) => (name === 'sidebar' && S.settings.sidebar !== 'right' ? 1 : -1);
function placeGrips() {
  const space = parseFloat(getComputedStyle($('#layout')).columnGap) || 10;
  for (const grip of $$('.grip')) {
    const name = grip.dataset.panel,
      panel = $(`#${name}`);
    // Dans Cinéma, la navigation est une barre horizontale ; dans Galerie, la fiche est une fenêtre centrée.
    grip.hidden = setupOpen() || !panel.offsetWidth || (name === 'sidebar' ? isCinema() : isGalerie());
    if (grip.hidden) continue;
    const side = gripSide(name),
      edge = panel.offsetLeft + (side > 0 ? panel.offsetWidth : 0);
    grip.style.left = `${edge + (side * space) / 2 - grip.offsetWidth / 2}px`;
    grip.style.top = `${panel.offsetTop}px`;
    grip.style.height = `${panel.offsetHeight}px`;
    grip.setAttribute('aria-valuenow', panel.offsetWidth);
  }
}

function setupGrip(grip) {
  const { setting, label } = PANELS[grip.dataset.panel],
    panel = $(`#${grip.dataset.panel}`);
  for (const [k, v] of Object.entries({
    role: 'separator',
    tabindex: 0,
    'aria-orientation': 'vertical',
    'aria-label': label,
    title: t('Drag to change the width. Double-click to go back to automatic.'),
  }))
    grip.setAttribute(k, v);
  const show = (width) => {
    S.settings[setting] = Math.round(width);
    setPanelWidths();
    layoutPanels();
    layoutSpot();
    const beyond = Math.round(width) - panel.offsetWidth;
    if (Math.abs(beyond) > 2) grip.dataset.limit = beyond > 0 ? t('Maximum for this window') : t('Minimum');
    else delete grip.dataset.limit;
  };
  // On retient la largeur réellement affichée : tirer au-delà de la limite ne laisse pas de réserve invisible.
  const keep = () => setSetting(setting, panel.offsetWidth);

  let drag = null;
  grip.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, width: panel.offsetWidth, moved: false, frame: 0 };
  });
  grip.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) < 3) return;
    if (!drag.moved) {
      drag.moved = true;
      grip.classList.add('dragging');
      document.body.classList.add('resizing');
    }
    cancelAnimationFrame(drag.frame);
    const width = drag.width + dx * gripSide(grip.dataset.panel);
    drag.frame = requestAnimationFrame(() => show(width));
  });
  const end = (e) => {
    if (!drag) return;
    const { x, width, moved, frame } = drag;
    drag = null;
    cancelAnimationFrame(frame);
    grip.classList.remove('dragging');
    delete grip.dataset.limit;
    document.body.classList.remove('resizing');
    if (!moved) return;
    if (e.type === 'pointerup') show(width + (e.clientX - x) * gripSide(grip.dataset.panel));
    delete grip.dataset.limit;
    keep();
  };
  grip.addEventListener('pointerup', end);
  // Geste interrompu par Windows : la largeur atteinte est gardée, et le bord reste utilisable.
  grip.addEventListener('pointercancel', end);
  grip.addEventListener('lostpointercapture', end);
  for (const type of ['mousedown', 'dragstart']) grip.addEventListener(type, (e) => e.preventDefault());
  grip.addEventListener('dblclick', () => setSetting(setting, null));
  grip.addEventListener('keydown', (e) => {
    const dx = { ArrowLeft: -16, ArrowRight: 16 }[e.key];
    if (!dx) return;
    e.preventDefault();
    e.stopPropagation();
    show(panel.offsetWidth + dx * gripSide(grip.dataset.panel));
    delete grip.dataset.limit;
    keep();
  });
}
