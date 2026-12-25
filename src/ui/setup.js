'use strict';
// Assistant de premier lancement. La vraie bibliothèque, à côté, montre chaque choix en direct.

const SETUP = [
  {
    title: 'Choisis ton design',
    text: 'Regarde à droite : ta bibliothèque change en direct. Tu pourras tout modifier plus tard.',
    body: () => TABS.design[1]().slice(0, 1),
  },
  {
    title: 'Mets-y tes couleurs',
    text: 'Pars d’une palette, puis ajuste si tu veux.',
    body: () => [
      ...TABS.theme[1]().slice(0, 4),
      h(
        'datalist',
        { id: 'fonts' },
        FONTS.map((f) => h('option', { value: f })),
      ),
      fontRow('titleFont', 'Police des titres'),
    ],
  },
  {
    title: 'Présente tes jeux',
    text: 'La taille et la forme des cartes, et ce qui les entoure.',
    body: () => [
      range('cardWidth', 'Taille des cartes', 90, 380, ' px', 2),
      choice('ratio', 'Format', { portrait: 'Portrait', landscape: 'Paysage', square: 'Carré' }),
      range('radius', 'Arrondi des angles', 0, 28, ' px'),
      choice('hover', 'Effet au survol', { lift: 'Soulever', zoom: 'Agrandir', glow: 'Halo', none: 'Aucun' }),
      S.settings.design !== 'cinema' && choice('sidebar', 'Navigation', { left: 'À gauche', right: 'À droite' }),
      toggle('showClock', 'Afficher l’heure'),
    ],
  },
  {
    title: 'Règle son comportement',
    text: 'Ce que fait Monolith quand tu joues.',
    body: () => [
      choice('onLaunch', 'Au lancement d’un jeu', {
        minimize: 'Réduire Monolith',
        tray: 'Cacher près de l’horloge',
        none: 'Ne rien faire',
      }),
      toggle('restoreAfter', 'Revenir quand le jeu se ferme'),
      toggle('closeToTray', 'Rester actif après fermeture', 'Pour compter ton temps de jeu même fenêtre fermée.'),
      toggle('autostart', 'Démarrer avec Windows'),
    ],
  },
  {
    title: 'Complète ta bibliothèque',
    text: 'Rien de tout ça n’est obligatoire. Aucun mot de passe n’est demandé.',
    body: () => [
      toggle(
        'onlineArt',
        'Chercher les images et les infos en ligne',
        'Envoie le nom ou l’identifiant de tes jeux à Steam, Epic et GOG. Rien n’est envoyé avant la fin de cette configuration.',
      ),
      toggle('ownedGames', 'Trouver mes jeux non installés', 'Lit la liste gardée sur ce PC par Epic et GOG.'),
      ...(S.steamDir ? steamBlock() : []),
    ],
  },
];

const setupOpen = () => !$('#setup').hidden;

function openSetup() {
  ui.step = 0;
  ui.detail = null;
  ui.sheet = false;
  $('#settings').close();
  $('#setup').hidden = false;
  document.documentElement.classList.add('in-setup');
  // La bibliothèque sert d'aperçu : on la voit, mais on n'y clique pas.
  $('#layout').inert = true;
  renderNow();
  drawSetup();
  $('#setup h1').focus();
}

function closeSetup() {
  $('#setup').hidden = true;
  document.documentElement.classList.remove('in-setup');
  $('#layout').inert = false;
  setSetting('setupDone', true);
  renderNow();
  const n = S.games.filter((g) => g.confidence !== 'low').length;
  toast(
    S.scanning
      ? 'C’est prêt. La recherche de tes jeux se termine.'
      : n
        ? `C’est prêt. ${n} jeu${n > 1 ? 'x' : ''} installé${n > 1 ? 's' : ''} trouvé${n > 1 ? 's' : ''}.`
        : 'C’est prêt. Ajoute tes jeux avec le bouton Ajouter.',
  );
}

function drawSetup() {
  const box = $('#setup'),
    step = SETUP[ui.step],
    last = ui.step === SETUP.length - 1,
    top = $('.pane', box)?.scrollTop || 0;
  const move = (n) => {
    ui.step += n;
    drawSetup();
    $('.pane', box).scrollTop = 0;
    $('h1', box).focus();
  };
  box.replaceChildren(
    h('div.brand', {}, $('#titlebar .brand svg').cloneNode(true), h('span', {}, 'Monolith')),
    h(
      'div.steps',
      { role: 'img', 'aria-label': `Étape ${ui.step + 1} sur ${SETUP.length}` },
      SETUP.map((_, i) => h('i', { class: i <= ui.step ? 'on' : '' })),
    ),
    h('h1', { tabindex: -1 }, step.title),
    h('p', {}, step.text),
    h('div.pane', {}, ...step.body().filter(Boolean)),
    h(
      'footer',
      {},
      ui.step ? h('button', { onclick: () => move(-1) }, 'Retour') : h('button.quiet', { onclick: closeSetup }, 'Passer'),
      h(
        'button.primary.big',
        { 'data-key': 'setup-next', onclick: () => (last ? closeSetup() : move(1)) },
        last ? 'Terminer' : 'Continuer',
      ),
    ),
  );
  $('.pane', box).scrollTop = top;
}
