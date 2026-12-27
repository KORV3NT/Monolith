'use strict';
// Nouvelle version : une fenêtre au centre si elle est connue dès le démarrage, sinon un message dans un coin.
// Les réglages montrent en plus les nouveautés.

const updateButton = (u) =>
  u.setup
    ? h('button.primary.big', { 'data-key': 'u-start', onclick: () => api.startUpdate() }, u.error ? t('Try again') : t('Update'))
    : h('button.primary.big', { 'data-key': 'u-page', onclick: () => api.openDownloadPage() }, t('Download'));
const updateTitle = (u) =>
  u.phase === 'available'
    ? t('Update available')
    : u.phase === 'ready'
      ? t('The update will be installed when you close your game.')
      : t('Updating…');
// Barre pleine à la fin du téléchargement ; l'installateur prend alors le relais avec la sienne.
const updateBar = (u) => h('div.progress', {}, h('i', { vars: { '--p': u.phase === 'installing' ? 1 : u.progress } }));

const updateBody = (u, { notes, close } = {}) =>
  h(
    'div.update',
    {},
    h('div.head', {}, h('b', {}, updateTitle(u)), close && iconButton('close', t('Close'), close, { 'data-key': 'u-close' })),
    u.error && h('p.note', { role: 'alert' }, u.error),
    notes &&
      u.notes.length > 0 && [
        h('p.path', {}, t('What’s new in version {version}', { version: u.version })),
        h(
          'ul',
          { lang: 'en' },
          u.notes.map((n) => h('li', {}, n)),
        ),
      ],
    u.phase === 'available' && updateButton(u),
    u.phase === 'available' && u.error && u.setup && h('button', { onclick: () => api.openDownloadPage() }, t('Download it myself')),
    ['downloading', 'installing'].includes(u.phase) && updateBar(u),
  );

let shownUpdate = '',
  updatePlace = null;
const updateOpen = () => updatePlace === 'center';
function showUpdate() {
  const u = S.update,
    panel = $('#update-panel');
  // Pendant le téléchargement, seule la barre avance : le reste garde sa place.
  const key = u ? [u.version, u.phase, u.error, !!panel].join('|') : '';
  if (u?.phase === 'downloading' && key === shownUpdate) {
    for (const bar of $$('.update .progress i')) bar.style.setProperty('--p', u.progress);
    return;
  }
  shownUpdate = key;
  if (!u) updatePlace = null;
  else if (u.error || u.phase === 'ready')
    updatePlace = 'corner'; // un échec ne doit jamais bloquer l'accès aux jeux
  else updatePlace ??= u.startup && !setupOpen() && !$('dialog[open]') ? 'center' : 'corner';
  const close = () => {
    updatePlace = 'closed';
    $('#update').hidden = true;
  };
  for (const [box, place, body] of [
    [$('#update-popup'), 'center', () => updateBody(u)],
    [$('#update'), 'corner', () => updateBody(u, { close: u.phase !== 'installing' && close })],
  ]) {
    box.hidden = updatePlace !== place;
    keepFocus(box, () => box.replaceChildren(...(box.hidden ? [] : [body()])));
  }
  for (const el of [$('#layout'), $('.searchbox'), $('.actions'), $('#corner')]) el.inert = updateOpen();
  if (updateOpen()) $('#update-popup button')?.focus({ focusVisible: false });
  if (panel) keepFocus(panel, () => panel.replaceChildren(...(u ? [updateBody(u, { notes: true })] : [])));
}

const updateSettings = () => [
  h('div', { id: 'update-panel' }, S.update && updateBody(S.update, { notes: true })),
  block(
    null,
    action(
      `Monolith ${S.version}`,
      t('The version installed on this PC.'),
      h(
        'button',
        {
          'data-key': 'u-check',
          onclick: async (e) => {
            const b = e.currentTarget;
            b.disabled = true;
            const r = await api.checkUpdate();
            b.disabled = false;
            if (r.error) toast(r.error);
            else if (!r.update) toast(t('You have the latest version of Monolith.'));
          },
        },
        t('Check now'),
      ),
    ),
    toggle(
      'updates',
      t('Look for updates automatically'),
      t('Asks GitHub once a day whether a new version exists. Nothing is installed without your agreement.'),
    ),
  ),
];
