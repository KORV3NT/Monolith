'use strict';
// Assistant de premier lancement. La vraie bibliothèque, à côté, montre chaque choix en direct.

const SETUP = [
  { title: t('Choose your language'), text: t('You can change it at any time in the settings.'), body: () => [languageButtons()] },
  {
    title: t('Choose your design'),
    text: t('Look to the right: your library changes live. You can change everything later.'),
    body: () => TABS.design[1]().slice(0, 1),
  },
  {
    title: t('Make it your color'),
    text: t('Start from a palette, then fine-tune if you like.'),
    body: () => [
      ...TABS.theme[1]().slice(0, 4),
      h(
        'datalist',
        { id: 'fonts' },
        FONTS.map((f) => h('option', { value: f })),
      ),
      fontRow('titleFont', t('Title font')),
    ],
  },
  {
    title: t('Lay out your games'),
    text: t('The size and shape of the cards, and what surrounds them.'),
    body: () => [
      range('cardWidth', t('Card size'), 90, 380, ' px', 2),
      choice('ratio', t('Format'), { portrait: t('Portrait'), landscape: t('Landscape'), square: t('Square') }),
      range('radius', t('Corner rounding'), 0, 28, ' px'),
      choice('hover', t('Hover effect'), { lift: t('Lift'), zoom: t('Zoom'), glow: t('Glow'), none: t('None') }),
      S.settings.design !== 'cinema' && choice('sidebar', t('Navigation'), { left: t('Left'), right: t('Right') }),
      toggle('showClock', t('Show the time')),
    ],
  },
  {
    title: t('Set its behavior'),
    text: t('What Monolith does while you play.'),
    body: () => [
      choice('onLaunch', t('When a game starts'), {
        minimize: t('Minimize Monolith'),
        tray: t('Hide to the system tray'),
        none: t('Do nothing'),
      }),
      toggle('restoreAfter', t('Come back when the game closes')),
      toggle('closeToTray', t('Keep running after closing'), t('To track your playtime even with the window closed.')),
      toggle('autostart', t('Start with Windows')),
    ],
  },
  {
    title: t('Complete your library'),
    text: t('None of this is required. No password is ever asked for.'),
    body: () => [
      toggle(
        'onlineArt',
        t('Look up images and info online'),
        t('Sends the name or ID of your games to Steam, Epic and GOG. Nothing is sent before this setup is finished.'),
      ),
      toggle('ownedGames', t('Find my uninstalled games'), t('Reads the list kept on this PC by Epic and GOG.')),
      ...(S.steamDir ? steamBlock() : []),
    ],
  },
];

const setupOpen = () => !$('#setup').hidden;

function openSetup(step = 0) {
  ui.step = step;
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
      ? t('All set. The search for your games is finishing.')
      : n
        ? `${t('All set.')} ${t('{n} installed games found.', { n })}`
        : t('All set. Add your games with the Add button.'),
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
      { role: 'img', 'aria-label': t('Step {step} of {total}', { step: ui.step + 1, total: SETUP.length }) },
      SETUP.map((_, i) => h('i', { class: i <= ui.step ? 'on' : '' })),
    ),
    h('h1', { tabindex: -1 }, step.title),
    h('p', {}, step.text),
    h('div.pane', {}, ...step.body().filter(Boolean)),
    h(
      'footer',
      {},
      ui.step ? h('button', { onclick: () => move(-1) }, t('Back')) : h('button.quiet', { onclick: closeSetup }, t('Skip')),
      h(
        'button.primary.big',
        { 'data-key': 'setup-next', onclick: () => (last ? closeSetup() : move(1)) },
        last ? t('Finish') : t('Continue'),
      ),
    ),
  );
  $('.pane', box).scrollTop = top;
}
