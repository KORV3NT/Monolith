'use strict';
// Annonce d'une nouvelle version : une carte dans un coin, et le même contenu dans les réglages.

function updateBody(u, card) {
  const later = () => {
    S.settings.skippedUpdate = u.version;
    setSetting('skippedUpdate', u.version);
    showUpdate();
  };
  const button = (name, label, onclick, primary) => h(primary ? 'button.primary' : 'button', { 'data-key': `u-${name}`, onclick }, label);
  const page = () => api.openDownloadPage();
  const start = () => api.startUpdate();
  const busyNow = ['downloading', 'installing'].includes(u.phase);
  return h(
    'div.update',
    {},
    h('b', {}, t('Monolith {version} is available', { version: u.version })),
    u.phase === 'downloading' && h('p', {}, t('Downloading the update…')),
    u.phase === 'installing' && h('p', {}, t('Installing. Monolith will close, then reopen.')),
    u.phase === 'ready' && h('p', {}, t('The update is ready. Close your game to install it.')),
    busyNow && h('div.progress', {}, h('i', u.phase === 'downloading' ? { vars: { '--p': u.progress } } : {})),
    u.error && h('p.note', { role: 'alert' }, u.error),
    !busyNow &&
      u.notes.length > 0 &&
      h(
        'details',
        {
          open: ui.open.has('update') || !card,
          ontoggle: (e) => card && (e.target.open ? ui.open.add('update') : ui.open.delete('update')),
        },
        h('summary', {}, t('What’s new')),
        h(
          'ul',
          { lang: 'en' },
          u.notes.map((n) => h('li', {}, n)),
        ),
      ),
    u.phase !== 'installing' &&
      h(
        'div.row',
        {},
        u.phase === 'downloading'
          ? button('cancel', t('Cancel'), () => api.cancelUpdate())
          : u.setup
            ? button('start', u.phase === 'ready' ? t('Install and restart') : t('Update'), start, true)
            : button('page', t('Download'), page, true),
        u.error && u.setup && button('manual', t('Download it myself'), page),
        card && u.phase === 'available' && button('later', t('Later'), later),
      ),
  );
}

let shownUpdate = '';
function showUpdate() {
  const u = S.update,
    card = $('#update'),
    panel = $('#update-panel');
  // Pendant le téléchargement, seule la barre avance : le reste garde sa place et le focus.
  const key = u ? [u.version, u.phase, u.error, panel && 'panel'].join('|') : '';
  if (u?.phase === 'downloading' && key === shownUpdate) {
    for (const bar of $$('.update .progress i')) bar.style.setProperty('--p', u.progress);
    return;
  }
  shownUpdate = key;
  card.hidden = !u || !S.settings.setupDone || (u.phase === 'available' && S.settings.skippedUpdate === u.version);
  keepFocus(card, () => card.replaceChildren(...(card.hidden ? [] : [updateBody(u, true)])));
  if (panel) keepFocus(panel, () => panel.replaceChildren(...(u ? [updateBody(u)] : [])));
}

const updateSettings = () => [
  h('p.path', {}, t('Installed version: {version}', { version: S.version })),
  h('div', { id: 'update-panel' }, S.update && updateBody(S.update)),
  toggle(
    'updates',
    t('Look for updates automatically'),
    t('Asks GitHub once a day whether a new version exists. Nothing is installed without your agreement.'),
  ),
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
];
