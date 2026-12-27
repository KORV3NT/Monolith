'use strict';
// Réglages : un menu à gauche, une page à droite. La bibliothèque reste visible à côté et montre chaque choix en direct.

let saveTimer;
const pending = {};
async function flushSettings() {
  clearTimeout(saveTimer);
  const patch = { ...pending };
  for (const k of Object.keys(pending)) delete pending[k];
  return Object.keys(patch).length ? api.saveSettings(patch) : true;
}
function setSetting(key, value, redraw = true) {
  S.settings[key] = value;
  pending[key] = value;
  applySettings();
  if (redraw) render();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    if ((await flushSettings()) === false) toast(t('This keyboard shortcut is refused or already used by another program.'));
  }, 300);
}

// ---------- Lignes de réglage ----------

const labelled = (label, help) => h('span', {}, label, help && h('small', {}, help));
// `off` : pourquoi ce réglage ne sert à rien pour l'instant. Il est alors grisé, et la raison remplace l'aide.
const row = (label, control, help, off) => {
  if (off) for (const el of [control, ...$$('input', control)]) el.disabled = true;
  return h('label.setting', { class: off ? 'off' : '' }, labelled(label, off || help), control);
};
const action = (label, help, ...buttons) => h('div.setting', {}, labelled(label, help), h('div.do', {}, buttons));
const toggle = (k, label, help, off) =>
  row(
    label,
    h('input', {
      type: 'checkbox',
      'data-key': `set-${k}`,
      checked: !!S.settings[k],
      onchange: (e) => {
        setSetting(k, e.target.checked);
        drawSettings();
      },
    }),
    help,
    off,
  );
// Tous les choix sont visibles d'un coup ; s'ils ne tiennent pas à côté du nom, ils passent dessous.
// `before` : étape à réussir avant d'appliquer un choix, comme désigner une image.
const choice = (k, label, options, help, { off, before } = {}) =>
  h(
    'div.setting',
    { class: off ? 'off' : '' },
    labelled(label, off || help),
    h(
      'div.seg',
      { role: 'group', 'aria-label': label },
      Object.entries(options).map(([v, name]) =>
        h(
          'button',
          {
            type: 'button',
            'data-key': `set-${k}-${v}`,
            'aria-pressed': String(S.settings[k] === v),
            disabled: !!off,
            onclick: async () => {
              if (before && !(await before(v))) return;
              setSetting(k, v);
              drawSettings();
            },
          },
          name,
        ),
      ),
    ),
  );
function range(k, label, min, max, unit, { step = 1, help, off } = {}) {
  const out = h('output', {}, `${S.settings[k]}${unit}`),
    live = k !== 'uiScale';
  const set = (e) => setSetting(k, Number(e.target.value), false);
  return row(
    label,
    h(
      'div.range',
      {},
      h('input', {
        type: 'range',
        'data-key': `set-${k}`,
        min,
        max,
        step,
        value: S.settings[k],
        oninput: (e) => {
          out.textContent = `${e.target.value}${unit}`;
          if (live) set(e);
        },
        onchange: set,
      }),
      out,
    ),
    help,
    off,
  );
}
function fontRow(k, label) {
  const show = (el) => (el.style.fontFamily = `"${S.settings[k].replace(/["\\]/g, '')}", Onest`);
  const input = h('input', {
    list: 'fonts',
    'data-key': `set-${k}`,
    value: S.settings[k],
    // La liste ne propose que ce qui ressemble au texte déjà écrit : on le met de côté pour les montrer toutes.
    onfocus: (e) => {
      e.target.placeholder = S.settings[k];
      e.target.value = '';
    },
    onblur: (e) => (e.target.value = S.settings[k]),
    onchange: (e) => {
      const font = e.target.value.trim();
      if (!font) return;
      setSetting(k, font);
      show(e.target);
    },
  });
  show(input);
  return row(label, input);
}
const fontList = () =>
  h(
    'datalist',
    { id: 'fonts' },
    FONTS.map((f) => h('option', { value: f })),
  );
function pathList(k, label, help) {
  const remove = (p) => {
    setSetting(
      k,
      S.settings[k].filter((x) => x !== p),
    );
    drawSettings();
  };
  const add = async () => {
    const p = await api.pickFolder();
    if (!p || S.settings[k].includes(p)) return;
    setSetting(k, [...S.settings[k], p]);
    drawSettings();
  };
  return [
    action(label, help, h('button', { 'data-key': `add-${k}`, onclick: add }, t('Add a folder'))),
    S.settings[k].length > 0 &&
      h(
        'div.paths',
        {},
        S.settings[k].map((p) => h('div', {}, h('span', {}, p), h('button.quiet', { onclick: () => remove(p) }, t('Remove')))),
      ),
  ];
}
// Des réglages qui vont ensemble, sous un titre
const block = (title, ...rows) => h('section.block', {}, title && h('h2', {}, title), h('div.rows', {}, rows));

// ---------- Design et couleurs ----------

// Croquis de chaque mise en page
const SKETCH = {
  cinema:
    '<rect width="170" height="104" fill="#07090f"/><rect width="170" height="62" fill="#3b4f86"/><path d="M0 62 170 62 170 30 0 62z" fill="#07090f" opacity=".5"/><rect x="10" y="24" width="62" height="10" rx="3" fill="#fff"/><rect x="10" y="42" width="30" height="11" rx="5" fill="#fff"/><g fill="#5a6488"><rect x="10" y="72" width="26" height="40" rx="4"/><rect x="41" y="72" width="26" height="40" rx="4"/><rect x="72" y="72" width="26" height="40" rx="4"/><rect x="103" y="72" width="26" height="40" rx="4"/><rect x="134" y="72" width="26" height="40" rx="4"/></g>',
  verre:
    '<rect width="170" height="104" fill="#1d6b70"/><circle cx="130" cy="18" r="46" fill="#56b8a0"/><circle cx="30" cy="96" r="40" fill="#0c3a48"/><g fill="#06191f" opacity=".6"><rect x="8" y="14" width="34" height="82" rx="8"/><rect x="48" y="14" width="68" height="82" rx="8"/><rect x="122" y="14" width="40" height="82" rx="8"/></g><g fill="#d9fff5"><rect x="55" y="24" width="24" height="32" rx="4"/><rect x="85" y="24" width="24" height="32" rx="4"/><rect x="55" y="62" width="24" height="28" rx="4"/><rect x="85" y="62" width="24" height="28" rx="4"/></g><rect x="128" y="60" width="28" height="9" rx="4" fill="#4be3c1"/>',
  galerie:
    '<rect width="170" height="104" fill="#f3f4f7"/><rect x="10" y="12" width="56" height="11" rx="3" fill="#12141c"/><g><rect x="10" y="34" width="44" height="60" rx="8" fill="#ff9d6e"/><rect x="63" y="34" width="44" height="60" rx="8" fill="#2f5bff"/><rect x="116" y="34" width="44" height="60" rx="8" fill="#35b88f"/></g>',
};
function sketch(k) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 170 104');
  s.innerHTML = SKETCH[k];
  return s;
}

const setDesign = (k) => k !== S.settings.design && applyLook(switchDesign(S.settings, k));
function applyLook(look) {
  return busy(t('Applying the design…'), () => {
    for (const [key, v] of Object.entries(look)) setSetting(key, v, false);
    ui.sheet = false;
    renderNow();
    drawSettings();
  });
}
async function resetDesign() {
  const { design } = S.settings;
  const r = await ask({
    title: t('Reset the {design} design?', { design: DESIGNS[design].name }),
    text: t('Everything under Appearance goes back to how it was at first, for this design only.'),
    ok: t('Reset'),
  });
  if (r) applyLook(originalLook(design));
}

const designButtons = () =>
  h(
    'div.designs',
    {},
    Object.entries(DESIGNS).map(([k, d]) =>
      h(
        'button',
        { 'data-key': `design-${k}`, 'aria-pressed': String(S.settings.design === k), onclick: () => setDesign(k) },
        sketch(k),
        h('span', {}, h('b', {}, d.name), d.text),
      ),
    ),
  );
const paletteButtons = () =>
  h(
    'div.themes',
    {},
    Object.entries(THEMES).map(([k, theme]) =>
      h(
        'button',
        {
          'data-key': `theme-${k}`,
          'aria-pressed': String(S.settings.theme === k),
          vars: { '--tb': theme.bg, '--tt': theme.text, '--ts': theme.surface, '--ta': theme.accent },
          onclick: () => {
            setSetting('colors', {});
            setSetting('theme', k);
            drawSettings();
          },
        },
        h('i'),
        h('span', {}, theme.name),
      ),
    ),
  );
const colorButtons = () =>
  h(
    'div.swatches',
    {},
    Object.entries({ accent: t('Accent'), bg: t('Background'), surface: t('Panels'), text: t('Text') }).map(([k, name]) => {
      const code = h('small', {}, palette()[k]);
      return h(
        'label',
        {},
        h('input', {
          type: 'color',
          'data-key': `color-${k}`,
          value: palette()[k],
          oninput: (e) => {
            code.textContent = e.target.value;
            setSetting('colors', { ...S.settings.colors, [k]: e.target.value }, false);
          },
        }),
        h('span', {}, name, code),
      );
    }),
  );

// ---------- Mes jeux ----------

// Clé Steam : utilisé par les réglages et par l'assistant de premier lancement.
const librarySize = (k, empty) => {
  const x = S.ownedInfo[k];
  return x?.error ? x.error : x?.total ? t('{n} games in your library', { n: x.total }) : empty;
};
function steamBlock() {
  const input = h('input', {
    type: 'password',
    'data-key': 'steam-key',
    placeholder: t('Paste your key here'),
    'aria-label': t('Steam key'),
    autocomplete: 'off',
    spellcheck: 'false',
  });
  const save = async (e) => {
    e.preventDefault();
    const b = $('#steam-form .primary');
    b.disabled = true;
    b.textContent = t('Checking…');
    const r = await api.setSteamKey(input.value);
    if (r.error) {
      b.disabled = false;
      b.textContent = t('Save');
      return toast(r.error);
    }
    toast(t('{n} Steam games found.', { n: r.total }));
    setTimeout(drawSettings, 120);
  };
  const remove = async () => {
    const sure = await ask({
      title: t('Remove the Steam key?'),
      text: t('Your uninstalled Steam games disappear from Monolith. To revoke the key itself, use the Steam page.'),
      ok: t('Remove'),
    });
    if (!sure) return;
    await api.removeSteamKey();
    setTimeout(drawSettings, 120);
  };
  const page = () => api.openSteamKeyPage();
  return h(
    'section.block',
    {},
    h('h2', {}, 'Steam'),
    h(
      'div.rows',
      {},
      S.hasSteamKey
        ? action(
            t('Steam key'),
            librarySize('steam', t('Key saved. The list arrives at the next scan.')),
            h('button.quiet', { onclick: page }, t('Steam page')),
            h('button', { onclick: remove }, t('Remove key')),
          )
        : [
            action(
              t('Get a key'),
              t(
                'Steam asks for a free key to share your list. Open the page, type “monolith” as the domain name, then copy the key you get.',
              ),
              h('button', { onclick: page }, t('Open the Steam page')),
            ),
            h('form', { id: 'steam-form', onsubmit: save }, input, h('button.primary', {}, t('Save'))),
          ],
    ),
    h(
      'p.path',
      {},
      t(
        'The key stays on this PC, encrypted by Windows. It is only used to read your game list and is never included in an exported backup.',
      ),
    ),
  );
}

// ---------- Pages ----------

const isList = () => S.settings.view === 'list' && t('Only in grid view.');
const noBackdrop = () => S.settings.backdrop === 'none' && t('Not available with a plain color.');
const ownLook = () =>
  h('p.path', {}, t('These choices are for the {design} design. Each design keeps its own.', { design: DESIGNS[S.settings.design].name }));

// Page : icône, nom, description, contenu
const PAGES = {
  design: {
    icon: 'screen',
    name: t('Design'),
    text: t('The overall look of Monolith.'),
    body: () => [
      designButtons(),
      h(
        'p.path',
        {},
        t(
          'Everything under Appearance belongs to the chosen design. Your other designs do not change, and you find each one as you left it.',
        ),
      ),
      block(
        t('Finishing touches'),
        range('radius', t('Corner rounding'), 0, 28, ' px', { help: t('For cards, buttons and panels.') }),
        toggle('animations', t('Animations')),
      ),
      isCustomized(S.settings) &&
        block(
          null,
          action(
            t('Original look'),
            t('You changed this design. You can go back to how it was at first.'),
            h('button', { 'data-key': 'reset-design', onclick: resetDesign }, t('Reset this design')),
          ),
        ),
    ],
  },
  theme: {
    icon: 'palette',
    name: t('Colors'),
    text: t('The colors of the whole app.'),
    body: () => [
      h('section.block', {}, h('h2', {}, t('Palette')), paletteButtons()),
      h(
        'section.block',
        {},
        h('h2', {}, t('Fine-tune')),
        colorButtons(),
        h('p.path', {}, t('Choose a palette again to go back to its own colors.')),
      ),
    ],
  },
  fonts: {
    icon: 'letters',
    name: t('Fonts and size'),
    text: t('The text, and the size of everything on screen.'),
    body: () => [
      fontList(),
      h(
        'section.block',
        {},
        h('h2', {}, t('Fonts')),
        h('div.rows', {}, fontRow('titleFont', t('Title font')), fontRow('bodyFont', t('Text font'))),
        h('p.path', {}, t('Pick one from the list, or type the name of any font installed on this PC.')),
      ),
      block(t('Size'), range('uiScale', t('Interface size'), 80, 150, ' %', { step: 5, help: t('Makes everything larger or smaller.') })),
    ],
  },
  grid: {
    icon: 'grid',
    name: t('Game cards'),
    text: t('The size and look of your games in the library.'),
    body: () => [
      block(
        t('Format'),
        choice('view', t('View'), { grid: t('Grid'), list: t('List') }, t('Large covers, or one line per game.')),
        choice('ratio', t('Card format'), { portrait: t('Portrait'), landscape: t('Landscape'), square: t('Square') }, null, {
          off: isList(),
        }),
        range('cardWidth', t('Card width'), 90, 380, ' px', { step: 2, off: isList() }),
        range('gap', t('Spacing'), 0, 48, ' px', { off: isList() }),
      ),
      block(
        t('Style'),
        choice(
          'hover',
          t('Hover effect'),
          { lift: t('Lift'), zoom: t('Zoom'), glow: t('Glow'), none: t('None') },
          t('When you point at a card.'),
        ),
      ),
      block(
        t('Text on the cards'),
        toggle('showTitles', t('Show titles')),
        toggle('showSource', t('Show source'), t('The launcher each game comes from.')),
      ),
    ],
  },
  background: {
    icon: 'image',
    name: t('Background'),
    text: t('What you see behind the library.'),
    body: () => {
      const { backdrop, background } = S.settings;
      const pick = async () => {
        const p = await api.pickImage();
        if (p) setSetting('background', p);
        return p;
      };
      return [
        block(
          null,
          choice(
            'backdrop',
            t('Behind the library'),
            { game: t('Selected game'), image: t('Your image'), none: t('Plain color') },
            {
              game: t('The artwork of the open game, or of the last one you played.'),
              image: t('Always the same image, whatever the game.'),
              none: t('The background color, without any image.'),
            }[backdrop],
            { before: (v) => v !== 'image' || background || pick() },
          ),
          backdrop === 'image' && [
            background && h('img.preview', { src: fileUrl(background), alt: '', draggable: false }),
            action(
              t('Your image'),
              null,
              h('button', { 'data-key': 'pick-background', onclick: async () => (await pick()) && drawSettings() }, t('Change image')),
            ),
          ],
        ),
        block(
          t('Effects'),
          range('bgDim', t('Dimming'), 0, 95, ' %', { help: t('Makes text easier to read on a bright image.'), off: noBackdrop() }),
          range('bgBlur', t('Blur'), 0, 40, ' px', { off: noBackdrop() }),
        ),
      ];
    },
  },
  layout: {
    icon: 'layout',
    name: t('Panels and banner'),
    text: t('What surrounds your games.'),
    body: () => {
      const { design, sidebarWidth, detailWidth } = S.settings,
        cinema = design === 'cinema';
      return [
        block(
          null,
          choice(
            'sidebar',
            t('Library menu'),
            cinema ? { left: t('Visible'), hidden: t('Hidden|menu') } : { left: t('Left'), right: t('Right'), hidden: t('Hidden|menu') },
            t('Your folders, tags and launchers.'),
          ),
          action(
            t('Width of the side panels'),
            t('Drag their edge to change it.'),
            h('button', { 'data-key': 'reset-panels', disabled: !sidebarWidth && !detailWidth, onclick: resetPanels }, t('Reset')),
          ),
          toggle(
            'showHero',
            t('Last game banner'),
            t('Your last game, above the library.'),
            cinema && t('Not needed here: Cinema already shows the game in large.'),
          ),
        ),
      ];
    },
  },
  topbar: {
    icon: 'clock',
    name: t('Top bar'),
    text: t('What is shown at the top right of the window.'),
    body: () => [
      block(
        t('Clock'),
        toggle('showClock', t('Show the time')),
        choice('hourCycle', t('Time format'), { h23: t('24 h'), h12: t('12 h') }, null, {
          off: !S.settings.showClock && t('Only when the time is shown.'),
        }),
      ),
      block(
        t('Music'),
        toggle(
          'music',
          t('Music player'),
          t('Shows what is playing on your PC, with its controls: Spotify, a browser, most players. Appears only with music.'),
        ),
      ),
    ],
  },
  accounts: {
    icon: 'pad',
    name: t('My games'),
    text: t('What appears in your library, and its images.'),
    body: () => [
      block(
        t('Library'),
        toggle('foldersFirst', t('Keep games inside their folders'), t('Otherwise, the library shows them all.')),
        toggle(
          'ownedGames',
          t('Show my uninstalled games'),
          t('Games you bought, even if never installed. No password is ever asked for.'),
        ),
      ),
      block(
        t('Your purchases'),
        action('Epic Games', librarySize('epic', t('No library found. Open Epic once, then run a scan again.'))),
        action('GOG', librarySize('gog', t('No library found. Open GOG Galaxy once, then run a scan again.'))),
      ),
      steamBlock(),
      block(
        t('Images and information'),
        toggle(
          'onlineArt',
          t('Look up images and info online'),
          t('Sends the name or ID of your games to Steam, Epic and GOG to get images, genre, release date and score.'),
        ),
        action(
          t('Missing covers'),
          null,
          h(
            'button',
            {
              onclick: () => {
                api.fetchArt();
                toast(t('Looking for missing covers.'));
              },
            },
            t('Look again'),
          ),
        ),
      ),
    ],
  },
  scan: {
    icon: 'search',
    name: t('Scan'),
    text: t('How Monolith finds the games on this PC.'),
    body: () => [
      block(
        t('Search for games'),
        toggle(
          'scanOnStart',
          t('Scan at startup'),
          S.lastScan
            ? t('Last scan: {date}', {
                date: new Date(S.lastScan).toLocaleString(LOCALE, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                  hourCycle: S.settings.hourCycle,
                }),
              })
            : t('No scan yet.'),
        ),
        toggle(
          'removable',
          t('Include removable drives'),
          null,
          S.settings.scanPaths.length > 0 && t('Not used: Monolith only scans the folders you chose below.'),
        ),
      ),
      block(
        t('Folders'),
        pathList('scanPaths', t('Folders to scan'), t('Empty: all drives.')),
        pathList('excluded', t('Folders to ignore'), t('Their content never appears.')),
      ),
    ],
  },
  behavior: {
    icon: 'power',
    name: t('Startup and closing'),
    text: t('At startup, while you play and when you close Monolith.'),
    body: () => [
      block(
        t('While you play'),
        choice('onLaunch', t('When a game starts'), {
          minimize: t('Minimize Monolith'),
          tray: t('Hide to the system tray'),
          none: t('Do nothing'),
        }),
        toggle('restoreAfter', t('Come back when the game closes')),
      ),
      block(
        t('Opening and closing'),
        toggle('autostart', t('Start with Windows')),
        toggle('startFullscreen', t('Start in full screen'), t('Press F11 to toggle at any time.')),
        toggle('closeToTray', t('Keep running after closing'), t('Monolith stays in the Windows system tray.')),
      ),
      block(
        t('Keyboard'),
        row(
          t('Global shortcut'),
          h('input', {
            'data-key': 'set-shortcut',
            value: S.settings.shortcut,
            placeholder: t('Click, then type'),
            readonly: true,
            onkeydown: shortcutKey,
          }),
          t('Shows Monolith from anywhere. Press Delete to clear.'),
        ),
      ),
    ],
  },
  language: {
    icon: 'globe',
    name: t('Language'),
    text: t('The change is immediate. Your games and settings are kept.'),
    body: () => [languageButtons()],
  },
  updates: { icon: 'download', name: t('Updates'), text: t('How Monolith stays up to date.'), body: () => updateSettings() },
  backup: {
    icon: 'box',
    name: t('Backup'),
    text: t('To keep your library safe, or move it to another PC.'),
    body: () => [
      block(
        null,
        action(
          t('Backup file'),
          t('Your games, folders, playtime and settings in one file. Importing it replaces what you have now.'),
          h(
            'button',
            {
              onclick: async () => {
                if (await api.exportData()) toast(t('Backup exported.'));
              },
            },
            t('Export'),
          ),
          h(
            'button',
            {
              onclick: async () => {
                const r = await api.importData();
                if (r?.error) toast(r.error);
                else if (r) {
                  drawSettings();
                  toast(t('Backup imported.'));
                }
              },
            },
            t('Import'),
          ),
        ),
      ),
    ],
  },
  advanced: {
    icon: 'code',
    name: t('Advanced'),
    text: t('Setup guide and custom CSS.'),
    body: () => [
      block(
        null,
        action(
          t('Setup guide'),
          t('Language, design and behavior, step by step.'),
          h('button', { onclick: () => openSetup() }, t('Run it again')),
        ),
      ),
      h(
        'section.block',
        {},
        h('h2', {}, t('Custom CSS')),
        h('textarea', {
          id: 'css',
          'data-key': 'css',
          'aria-label': t('Custom CSS'),
          value: S.settings.customCss,
          spellcheck: 'false',
          oninput: (e) => setSetting('customCss', e.target.value, false),
        }),
        h('p.path', {}, t('Changes any element. Example: .card .name { text-align: center }')),
      ),
    ],
  },
};
const MENU = [
  [t('Appearance'), ['design', 'theme', 'fonts', 'grid', 'background', 'layout', 'topbar']],
  [t('Games'), ['accounts', 'scan']],
  [t('Application'), ['behavior', 'language', 'updates', 'backup', 'advanced']],
];

function shortcutKey(e) {
  if (e.key === 'Tab' || e.key === 'Escape') return;
  e.preventDefault();
  if (['Delete', 'Backspace'].includes(e.key)) {
    e.target.value = '';
    return setSetting('shortcut', '');
  }
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
  const key = /^Key/.test(e.code)
    ? e.code.slice(3)
    : /^Digit/.test(e.code)
      ? e.code.slice(5)
      : /^F\d+$/.test(e.key)
        ? e.key
        : e.code === 'Space'
          ? 'Space'
          : null;
  const mods = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean);
  if (!key || (!mods.length && !/^F\d+$/.test(key))) return;
  e.target.value = [...mods, key].join('+');
  setSetting('shortcut', e.target.value);
}

// ---------- Fenêtre ----------

function openPage(k) {
  ui.tab = k;
  drawSettings();
  $('#settings .pane').scrollTop = 0;
}
function menuKeys(e) {
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (!step) return;
  e.preventDefault();
  const keys = MENU.flatMap(([, pages]) => pages),
    next = keys[(keys.indexOf(ui.tab) + step + keys.length) % keys.length];
  openPage(next);
  $(`[data-key="page-${next}"]`).focus();
}
function drawSettings() {
  const d = $('#settings');
  const top = $('.pane', d)?.scrollTop || 0,
    menuTop = $('.pages', d)?.scrollTop || 0;
  const page = PAGES[ui.tab];
  keepFocus(d, () =>
    d.replaceChildren(
      h(
        'nav.pages',
        { role: 'tablist', 'aria-label': t('Settings'), 'aria-orientation': 'vertical', onkeydown: menuKeys },
        h('p.name', { role: 'presentation' }, t('Settings')),
        MENU.map(([name, pages]) => [
          h('small', { role: 'presentation' }, name),
          pages.map((k) =>
            h(
              'button',
              {
                role: 'tab',
                title: PAGES[k].name,
                'data-key': `page-${k}`,
                'aria-selected': String(ui.tab === k),
                tabindex: ui.tab === k ? 0 : -1,
                onclick: () => openPage(k),
              },
              icon(PAGES[k].icon),
              h('span', {}, PAGES[k].name),
            ),
          ),
        ]),
      ),
      h(
        'div.page',
        { role: 'tabpanel', 'aria-label': page.name },
        h(
          'header',
          {},
          h('div', {}, h('h1', {}, page.name), h('p', {}, page.text)),
          iconButton('close', t('Close'), () => d.close()),
        ),
        h('div.pane', {}, ...page.body().filter(Boolean), MENU[0][1].includes(ui.tab) && ui.tab !== 'design' && ownLook()),
      ),
    ),
  );
  $('.pane', d).scrollTop = top;
  $('.pages', d).scrollTop = menuTop;
  $('[aria-selected="true"]', d).scrollIntoView({ block: 'nearest' });
  if (setupOpen()) keepFocus($('#setup'), drawSetup);
}
