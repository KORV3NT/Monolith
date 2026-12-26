'use strict';
const api = window.monolith;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// Les textes passent toujours par des nœuds texte : un nom de jeu ne peut pas injecter de HTML.
function h(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'draggable') {
      el.draggable = !!v;
      continue;
    } // une image est glissable par défaut : le « non » doit être explicite
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className += ` ${v}`;
    else if (k === 'vars') for (const [n, x] of Object.entries(v)) x != null && el.style.setProperty(n, x);
    else if (['value', 'checked', 'selected', 'draggable'].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(3).filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'i');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ICONS[name]; // tracés fixes de themes.js
  return svg;
}
const iconButton = (name, label, onclick, extra = {}) => {
  const { cls = '', ...rest } = extra;
  return h(`button.icon${cls}`, { 'aria-label': label, title: label, onclick, ...rest }, icon(name));
};

let S = null; // état reçu du processus principal
const ui = {
  nav: 'library',
  q: '',
  selected: new Set(),
  detail: null,
  sheet: false,
  asked: new Set(),
  tab: 'design',
  order: [],
  open: new Set([t('Organization')]),
};

// ---------- Données ----------

const byId = (id) => games().find((g) => g.id === id);
let cache = null;
function games() {
  return (cache ??= [...S.games, ...S.manual, ...S.owned.map((g) => ({ ...g, missing: true }))].map((g) => {
    const e = S.edits[g.id] || {},
      st = S.stats[g.id] || {};
    const m = S.meta[g.id] || {};
    return {
      ...g,
      released: m.released,
      genres: m.genres,
      rating: m.rating,
      size: g.missing ? null : S.sizes[g.id]?.bytes,
      ...e,
      ...playtime(g, e, st),
      live: S.running.includes(g.id),
      review: g.confidence === 'low' && !e.confirmed && !e.hidden,
    };
  }));
}
const TRACKED = ['steam', 'gog']; // lanceurs dont le total est fiable
function playtime(g, e, st) {
  const own = (st.pending || []).reduce((a, p) => a + (p.s ?? p), 0);
  const counted = (st.launcher?.seconds || 0) + own;
  const seconds = Math.max(0, Math.round(counted + (Number(e.extraHours) || 0) * 3600));
  return {
    seconds,
    counted,
    last: Math.max(st.last || 0, st.launcher?.last || 0, g.winLast || 0),
    timeKnown: seconds > 0 || TRACKED.includes(g.source),
  };
}
const plain = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
// Filtre général : tous les jeux, les installés, ou ceux qui ne le sont pas. Il s'applique à toutes les vues.
let ignoreShow = false;
const showing = () => (S.owned.length ? S.settings.show : 'installed');
const shown = (g) => ignoreShow || showing() === 'all' || (showing() === 'missing') === !!g.missing;
const withAll = (fn) => {
  ignoreShow = true;
  try {
    return fn();
  } finally {
    ignoreShow = false;
  }
};
const visible = (g) => !g.hidden && !g.review && shown(g);
const folderOf = (g) => (S.folders.some((f) => f.id === g.folder) ? g.folder : null);
const subfolders = (id) => S.folders.filter((f) => (f.parent || null) === id).sort((a, b) => a.name.localeCompare(b.name, LOCALE));
function deepGames(id) {
  const ids = new Set([id]);
  let n;
  do {
    n = ids.size;
    for (const f of S.folders) if (ids.has(f.parent)) ids.add(f.id);
  } while (ids.size > n);
  return games().filter((g) => visible(g) && ids.has(g.folder));
}

const VIEWS = {
  library: [t('Library'), (g) => visible(g) && (!S.settings.foldersFirst || !folderOf(g))],
  all: [t('All games'), visible],
  favorites: [t('Favorites'), (g) => visible(g) && g.favorite],
  recent: [t('Recently played'), (g) => visible(g) && g.last],
  most: [t('Most played'), (g) => visible(g) && g.seconds >= 5 * 3600],
  resume: [t('Pick back up'), (g) => visible(g) && g.seconds >= 3600 && g.last && Date.now() - g.last > 90 * 864e5],
  never: [t('Never played'), (g) => visible(g) && !g.last && !g.seconds],
  review: [t('To review'), (g) => g.review],
  hidden: [t('Hidden'), (g) => g.hidden],
};
// Réglage du tri. Il est commun à toutes les vues, sauf celles qui ont leur propre logique.
const OWN_SORT = { recent: { by: 'last' }, most: { by: 'time' }, resume: { by: 'time' } };
const sortView = () => (!ui.q && OWN_SORT[ui.nav] ? ui.nav : 'default');
const baseSort = (v) => ({
  by: S.settings.sort,
  dir: S.settings.sortDir,
  group: 'none',
  favFirst: false,
  ...(OWN_SORT[v] && { ...OWN_SORT[v], dir: 1 }),
});
const sorting = () => ({ ...baseSort(sortView()), ...S.settings.sorts[sortView()] });
const setSorting = (patch) => {
  setSetting('sorts', { ...S.settings.sorts, [sortView()]: { ...sorting(), ...patch } }, false);
  renderNow();
};

// Sections repliées, retenues par regroupement : « source:Steam ». Une recherche les ouvre toutes.
const groupKey = (name) => `${sorting().group}:${name}`;
const isCollapsed = (name) => !ui.q && !!name && S.settings.collapsed.includes(groupKey(name));
const setCollapsed = (names, closed) => {
  const keys = new Set(names.map(groupKey));
  setSetting('collapsed', [...S.settings.collapsed.filter((k) => !keys.has(k)), ...(closed ? keys : [])], false);
  renderNow();
};

function currentGames() {
  const [kind, arg] = ui.nav.split(':');
  const q = plain(ui.q).split(/\s+/).filter(Boolean);
  let list;
  if (q.length)
    list = games().filter(
      (g) =>
        !g.hidden &&
        shown(g) &&
        q.every((w) =>
          plain(`${g.title} ${(g.tags || []).join(' ')} ${(g.genres || []).map(genreName).join(' ')} ${SOURCES[g.source]}`).includes(w),
        ),
    );
  else if (kind === 'folder') list = games().filter((g) => visible(g) && g.folder === arg);
  else if (kind === 'source') list = games().filter((g) => visible(g) && g.source === arg);
  else list = games().filter(VIEWS[ui.nav][1]);
  sortGames(list, sorting());
  // Dans l'assistant, l'aperçu montre d'abord les jeux illustrés (les autres images viennent après l'accord).
  return setupOpen() ? list.sort((a, b) => hasCover(b) - hasCover(a)) : list;
}

// ---------- Mise en forme ----------

const fileUrl = (p) =>
  p
    ? `file:///${p
        .replace(/\\/g, '/')
        .split('/')
        .map((x, i) => (i ? encodeURIComponent(x) : x))
        .join('/')}`
    : null;
const duration = (s) => {
  if (s < 60) return s ? t('Less than a minute') : t('No playtime');
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60);
  return h ? t('{h}h {m}m', { h, m, mm: String(m).padStart(2, '0') }) : t('{m} min', { m });
};
// Au milieu d'une phrase : sans majuscule, sauf en allemand où elle est obligatoire.
const inSentence = (s) => (LANG === 'de' ? s : s.toLowerCase());
const capitalize = (s) => s[0].toLocaleUpperCase(LOCALE) + s.slice(1);
const shortDate = (d) => new Date(d).toLocaleDateString(LOCALE, { dateStyle: 'medium' });
const timeOf = (g) => (g.timeKnown ? duration(g.seconds) : t('Unknown'));
const lastOf = (g) => (g.last ? ago(g.last) : TRACKED.includes(g.source) ? t('Never') : t('Unknown'));
// « aujourd'hui », « hier », « il y a 3 jours », puis la date
function when(at) {
  const days = Math.max(0, Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5));
  return days < 31 ? new Intl.RelativeTimeFormat(LOCALE, { numeric: 'auto' }).format(-days, 'day') : shortDate(at);
}
const ago = (at) => (at ? capitalize(when(at)) : t('Never'));
const hue = (s) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7);
// Dégradé d'un jeu sans image : couleur choisie par l'utilisateur, sinon dérivée du titre.
function slabVars(g) {
  if (!/^#[0-9a-f]{6}$/i.test(g.color || '')) {
    const n = hue(g.title);
    return { '--c1': `hsl(${n + 40} 55% 46%)`, '--c2': `hsl(${n} 48% 24%)`, '--ct': '#ffffff' };
  }
  const dark = `#${[1, 3, 5]
    .map((i) =>
      Math.round(parseInt(g.color.slice(i, i + 2), 16) * 0.6)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
  return { '--c1': g.color, '--c2': dark, '--ct': luminance(dark) > 0.25 ? '#10131c' : '#ffffff' };
}
const slab = (g) => h('div.slab', { vars: slabVars(g), 'data-slab': g.id }, g.title);
const hasCover = (g) => !!(g.cover || g.art?.cover || g.art?.header);
const hasHero = (g) => !!(g.hero || g.art?.hero);
// Aperçu immédiat pendant le choix, sans redessiner (le sélecteur de couleur se fermerait).
function previewColor(id, color) {
  S.edits[id] = { ...S.edits[id], color };
  cache = null;
  const vars = slabVars(byId(id));
  for (const el of $$(`[data-slab="${CSS.escape(id)}"]`)) for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v);
  backdrop();
}
function picture(g, wide) {
  const a = g.art || {};
  const src = wide
    ? g.hero || a.hero || a.header || g.cover
    : g.cover || (S.settings.ratio === 'landscape' || S.settings.view === 'list' ? a.header || a.hero || a.cover : a.cover || a.header);
  if (!src) return slab(g);
  const img = h('img', {
    src: fileUrl(src),
    alt: '',
    loading: 'lazy',
    draggable: false,
    onerror: (e) => (e.target.closest('.framed') || e.target).replaceWith(slab(g)),
  });
  // Image large dans une carte haute : on la montre entière, sur son propre flou.
  const cropped = !wide && !g.cover && src === a.header && S.settings.view === 'grid' && S.settings.ratio !== 'landscape';
  return cropped ? h('div.framed', {}, h('img', { src: fileUrl(src), alt: '', draggable: false }), img) : img;
}
const luminance = (hex) => {
  const c = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const palette = () => ({ ...(THEMES[S.settings.theme] || THEMES.nuit), ...S.settings.colors });

function applySettings() {
  const s = S.settings,
    c = palette(),
    st = document.documentElement.style;
  for (const k of ['bg', 'surface', 'text', 'accent']) st.setProperty(`--${k}`, c[k]);
  st.setProperty('--on-accent', luminance(c.accent) > 0.2 ? '#141617' : '#ffffff');
  st.colorScheme = luminance(c.bg) > 0.3 ? 'light' : 'dark';
  const font = (f) => `"${String(f).replace(/["\\;{}]/g, '')}"`;
  st.setProperty('--title-font', font(s.titleFont));
  st.setProperty('--body-font', font(s.bodyFont));
  st.setProperty('--card-w', `${s.cardWidth}px`);
  st.setProperty('--gap', `${s.gap}px`);
  st.setProperty('--radius', `${s.radius}px`);
  st.setProperty('--ratio', { portrait: '2 / 3', landscape: '92 / 43', square: '1' }[s.ratio]);
  st.setProperty('--bg-blur', `${s.bgBlur}px`);
  st.setProperty('--bg-dim', s.bgDim / 100);
  if (ui.zoom !== s.uiScale) api.zoom((ui.zoom = s.uiScale) / 100);
  document.body.className = `d-${DESIGNS[s.design] ? s.design : 'cinema'} hover-${s.hover} sidebar-${s.sidebar} ${s.animations ? 'anim' : ''}`;
  $('#custom-css').textContent = s.customCss;
  $('#clock').hidden = !s.showClock;
  fitCards();
  backdrop();
}
function backdrop() {
  const g = S.settings.gameBackdrop && spotlight();
  const src = (g && (g.hero || g.art?.hero)) || S.settings.background || (g ? `slab:${g.id}` : '');
  const box = $('#backdrop'),
    plainColor = src.startsWith('slab:');
  if (box.dataset.src === src) {
    if (plainColor) for (const [k, v] of Object.entries(slabVars(g))) box.lastElementChild?.style.setProperty(k, v);
    return;
  }
  box.dataset.src = src;
  const old = [...box.children];
  if (!src) return box.replaceChildren();
  if (plainColor) {
    box.append(h('div.plain', { vars: slabVars(g) }));
    setTimeout(() => old.forEach((x) => x.remove()), 520);
    return;
  }
  // La nouvelle image n'apparaît qu'une fois chargée, par-dessus l'ancienne.
  const img = new Image(),
    done = () => {
      if (box.dataset.src !== src) return;
      box.append(h('div', { style: `background-image:url("${img.src}")` }));
      setTimeout(() => old.forEach((x) => x.remove()), 520);
    };
  img.onload = done;
  img.src = fileUrl(src);
}
// Jeu mis en avant : celui qu'on a choisi, sinon le dernier joué, sinon le premier qui a une illustration.
function spotlight() {
  const list = games().filter(visible);
  return (
    (ui.detail && byId(ui.detail)) ||
    list.filter((g) => g.last).sort((a, b) => b.last - a.last)[0] ||
    list.find((g) => g.art?.hero) ||
    list[0] ||
    null
  );
}
const isCinema = () => document.body.classList.contains('d-cinema');
const isGalerie = () => document.body.classList.contains('d-galerie');

// Cinéma : la bannière se replie à mesure qu'on descend. La liste occupe toute la hauteur et passe
// dessous (elle est découpée), donc rien ne saute : bannière et jeux bougent à la même vitesse.
const SPOT_MIN = 84;
const spotFull = () => Math.max(250, innerHeight * 0.41);
function layoutSpot() {
  const spot = $('#spot'),
    nav = $('#sidebar'),
    main = $('#main');
  if (!isCinema()) {
    for (const el of [spot, nav, main, $('#backdrop')])
      for (const k of ['height', 'top', 'padding-top', 'scroll-padding-top', 'clip-path', 'opacity']) el.style.removeProperty(k);
    return;
  }
  const full = spotFull(),
    p = Math.min(1, Math.max(0, main.scrollTop / (full - SPOT_MIN))),
    height = full - (full - SPOT_MIN) * p,
    navH = nav.offsetHeight;
  const lerp = (a, b, t) => a + (b - a) * t;
  const title = $('h1', spot),
    logo = $('img', spot),
    meta = $('p', spot),
    row = $('.row', spot);
  const tw = title?.offsetWidth || 0,
    th = title?.offsetHeight || 1;
  spot.style.height = nav.style.top = `${height}px`;
  main.style.paddingTop = `${full + navH + 8}px`;
  main.style.scrollPaddingTop = `${SPOT_MIN + navH + 16}px`;
  main.style.clipPath = `inset(${height + navH}px 0 0 0)`;
  $('#backdrop').style.opacity = 1 - p * 0.65;
  if (!title) return;
  // D'abord les boutons glissent à droite du titre, puis le titre descend à leur hauteur.
  const small = Math.min(1, (th > 90 ? 54 : 34) / th),
    late = Math.max(0, p * 2 - 1),
    swap = title.classList.contains('late'),
    scale = swap ? small : lerp(1, small, p);
  title.style.transform = `translateY(${-lerp(138, (SPOT_MIN - th * small) / 2, late)}px) scale(${scale})`;
  title.style.opacity = swap ? late : 1;
  // Un logo réduit devient illisible : il laisse la place au nom du jeu.
  if (logo) {
    logo.style.transform = `translateY(-138px) scale(${lerp(1, 0.6, p)})`;
    logo.style.opacity = Math.max(0, 1 - p * 1.9);
  }
  meta.style.opacity = Math.max(0, 1 - p * 3);
  row.style.transform = `translate(${Math.min(1, p * 2) * (tw * scale + 26)}px, ${-lerp(24, 18, p)}px) scale(${lerp(1, 0.83, p)})`;
}

// ---------- Rendu ----------

// Conserve le champ en cours de saisie quand l'écran se met à jour.
function keepFocus(root, draw) {
  const a = document.activeElement,
    key = root.contains(a) && a.dataset?.key;
  const value = key && a.matches('input:not([type=checkbox]), textarea') ? a.value : null;
  const pos = value !== null ? [a.selectionStart, a.selectionEnd] : null;
  const top = root.scrollTop;
  draw();
  root.scrollTop = top;
  if (!key) return;
  const b = $(`[data-key="${CSS.escape(key)}"]`, root);
  if (!b) return;
  if (value !== null) b.value = value;
  b.focus({ preventScroll: true });
  if (pos)
    try {
      b.setSelectionRange(...pos);
    } catch {
      /* type sans sélection */
    }
}

let queued = false;
function render() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    renderNow();
  });
}
// Ouvrir la fiche ne change pas la taille des cartes : elles gardent la largeur exacte qu'elles ont fiche fermée.
// Pour ne jamais laisser de vide à côté d'elles, la fiche s'ajuste un peu (FIT), puis l'espace entre les cartes (SPREAD).
const FIT = 90,
  SPREAD = 24;
let fitted = '';
function fitCards() {
  const main = $('#main'),
    grid = $('.grid:not(.list)', main);
  const open = grid && !isGalerie() && !$('#detail').hidden;
  const { cardWidth, gap, design, sidebar } = S.settings;
  const key = open ? [innerWidth, cardWidth, gap, design, sidebar, ui.nav, main.querySelectorAll('.card').length].join() : '';
  if (key === fitted) return;
  fitted = key;
  const layout = $('#layout'),
    detail = $('#detail'),
    top = main.scrollTop;
  main.style.removeProperty('--tile');
  layout.style.removeProperty('--fit');
  if (!open) return;
  layout.classList.add('measuring');
  const width = parseFloat(getComputedStyle(grid).gridTemplateColumns);
  layout.classList.remove('measuring');
  const { tile, fit } = fitColumns({
    width,
    gap,
    room: grid.getBoundingClientRect().width,
    spare: detail.offsetWidth - parseFloat(getComputedStyle(detail).getPropertyValue('--detail-min')),
  });
  main.style.setProperty('--tile', `min(${tile}px, 100%)`);
  layout.style.setProperty('--fit', `${fit}px`);
  main.scrollTop = top;
}
// width : largeur voulue ; room : place disponible ; spare : ce que la fiche peut céder. Un pixel de marge pour les arrondis.
function fitColumns({ width, gap, room, spare }) {
  const step = width + gap,
    n = Math.floor((room + gap) / step),
    empty = room + gap - n * step,
    missing = Math.ceil(step - empty) + 1;
  const grow = Math.max(0, Math.min(FIT, Math.floor(empty) - 1)),
    canShrink = missing <= Math.min(FIT, spare),
    canGrow = n > 1 && (empty - grow) / (n - 1) <= SPREAD;
  if (canShrink && (missing <= empty || !canGrow)) return { tile: width, fit: -missing };
  if (canGrow) return { tile: width, fit: grow };
  // Trop peu de colonnes pour répartir le reste : la taille la plus proche qui remplit la ligne.
  const fill = (k) => (room - (k - 1) * gap) / k - 0.5;
  const [tile] = [Math.max(1, n), n + 1].map(fill).sort((a, b) => Math.abs(Math.log(a / width)) - Math.abs(Math.log(b / width)));
  return { tile, fit: 0 };
}

function renderNow() {
  cache = null;
  if (ui.nav.startsWith('folder:') && !S.folders.some((f) => `folder:${f.id}` === ui.nav)) ui.nav = 'library';
  if (ui.detail && !byId(ui.detail)) ui.detail = null;
  keepFocus($('#sidebar'), renderSidebar);
  keepFocus($('#main'), renderMain);
  keepFocus($('#spot'), renderSpot);
  keepFocus($('#detail'), renderDetail);
  fitCards();
  renderSelection();
  backdrop();
  layoutSpot();
  $('#btn-scan').disabled = S.scanning;
}

function go(nav) {
  // Dans Cinéma, une bannière déjà repliée le reste quand on change d'onglet.
  const keep = isCinema() ? Math.min($('#main').scrollTop, spotFull() - SPOT_MIN) : 0;
  if (isGalerie()) {
    ui.detail = null;
    ui.sheet = false;
  }
  ui.nav = nav;
  ui.q = '';
  $('#search').value = '';
  ui.selected.clear();
  renderNow();
  $('#main').scrollTop = keep;
  layoutSpot();
}

function navButton(nav, label, count, extra = {}) {
  return h(
    'button.nav',
    { 'data-key': `nav-${nav}`, 'aria-current': String(ui.nav === nav && !ui.q), onclick: () => go(nav), ...extra.props },
    extra.lead,
    h('span', { title: label }, label),
    h('small', {}, String(count)),
  );
}
function dropTarget(folderId) {
  return {
    ondragover: (e) => {
      if (e.dataTransfer.types.includes('monolith')) {
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.classList.add('drop');
      }
    },
    ondragleave: (e) => e.currentTarget.classList.remove('drop'),
    ondrop: async (e) => {
      const raw = e.dataTransfer.getData('monolith');
      e.currentTarget.classList.remove('drop');
      if (!raw) return;
      e.preventDefault();
      e.stopPropagation();
      const d = JSON.parse(raw);
      if (d.games) moveTo(d.games, folderId);
      else if (d.folder !== folderId) {
        const f = S.folders.find((x) => x.id === d.folder);
        if (f && !(await api.saveFolder({ ...f, parent: folderId }))) toast(t('A folder cannot go inside its own subfolder.'));
      }
    },
  };
}

function renderSidebar() {
  const all = games(),
    count = (fn) => all.filter(fn).length;
  const tree = (parent, depth) =>
    subfolders(parent).map((f) => [
      navButton(`folder:${f.id}`, f.name, deepGames(f.id).length, {
        lead: h('i.swatch', { vars: { '--c': f.color } }),
        props: {
          draggable: true,
          vars: { 'padding-left': `${10 + depth * 14}px` },
          ondragstart: (e) => e.dataTransfer.setData('monolith', JSON.stringify({ folder: f.id })),
          oncontextmenu: (e) => folderMenu(e, f),
          ...dropTarget(f.id),
        },
      }),
      tree(f.id, depth + 1),
    ]);
  const sources = Object.keys(SOURCES).filter((s) => all.some((g) => visible(g) && g.source === s));
  const review = count((g) => g.review),
    hidden = count((g) => g.hidden);
  $('#sidebar').replaceChildren(
    ...[
      navButton('library', t('Library'), count(visible), { props: dropTarget(null) }),
      S.settings.foldersFirst && S.folders.length ? navButton('all', t('All games'), count(visible)) : null,
      navButton('favorites', t('Favorites'), count(VIEWS.favorites[1])),
      navButton('recent', t('Recently played'), count(VIEWS.recent[1])),
      navButton('most', t('Most played'), count(VIEWS.most[1])),
      navButton('resume', t('Pick back up'), count(VIEWS.resume[1]), {
        props: { title: t('At least one hour played, but untouched for three months') },
      }),
      navButton('never', t('Never played'), count(VIEWS.never[1])),
      review ? navButton('review', t('To review'), review) : null,
      hidden ? navButton('hidden', t('Hidden'), hidden) : null,
      h(
        'h2',
        {},
        h('span', {}, t('Folders')),
        iconButton('plus', t('New folder'), () => newFolder(null)),
      ),
      ...tree(null, 0).flat(9),
      S.folders.length ? null : h('p.empty-hint', {}, t('Create a folder with +, then drag your games into it.')),
      h('h2', {}, h('span', {}, t('Source'))),
      ...sources.map((s) =>
        navButton(
          `source:${s}`,
          SOURCES[s],
          count((g) => visible(g) && g.source === s),
        ),
      ),
    ].filter(Boolean),
  );
}

// Dans une liste mélangée, on précise ce qui n'est pas installé.
const origin = (g) =>
  g.missing && showing() === 'all' ? t('{launcher}, not installed', { launcher: SOURCES[g.source] }) : SOURCES[g.source];
function sortHint(g) {
  const s = SORTS[sorting().by];
  return s?.hint && s.value(g) !== null ? s.hint(g) : null;
}
function card(g) {
  const s = S.settings,
    hint = sortHint(g);
  return h(
    'div.card',
    {
      tabindex: 0,
      role: 'button',
      'aria-label': g.title,
      'data-id': g.id,
      'data-key': `card-${g.id}`,
      draggable: true,
      title: g.title,
      class: `${ui.selected.has(g.id) ? 'selected' : ''} ${ui.detail === g.id ? 'current' : ''} ${g.missing ? 'missing' : ''}`,
      onclick: (e) => clickCard(e, g.id),
      ondblclick: () => launch(g.id),
      oncontextmenu: (e) => gameMenu(e, g),
      ondragstart: (e) => e.dataTransfer.setData('monolith', JSON.stringify({ games: ui.selected.has(g.id) ? [...ui.selected] : [g.id] })),
    },
    h(
      'div.art',
      {},
      picture(g),
      g.favorite && h('span.fav', { title: t('Favorite') }, icon('heart')),
      g.live && h('span.live', {}, t('Running')),
      s.view === 'grid' &&
        h(
          'button.play',
          {
            tabindex: -1,
            'aria-label': g.missing ? t('Install {game}', { game: g.title }) : t('Play {game}', { game: g.title }),
            onclick: (e) => {
              e.stopPropagation();
              launch(g.id);
            },
            ondblclick: (e) => e.stopPropagation(),
          },
          icon(g.missing ? 'download' : 'play'),
        ),
    ),
    s.view === 'list'
      ? [
          h('div.name', {}, g.title),
          h('div.sub', {}, origin(g)),
          h('div.sub', {}, hint || (g.seconds ? duration(g.seconds) : lastOf(g))),
          h(
            'button.primary.play',
            {
              tabindex: -1,
              onclick: (e) => {
                e.stopPropagation();
                launch(g.id);
              },
              ondblclick: (e) => e.stopPropagation(),
            },
            g.missing ? t('Install') : t('Play'),
          ),
        ]
      : [
          s.showTitles && h('div.name', {}, g.title),
          (hint || s.showSource || (g.missing && showing() === 'all')) &&
            h('div.sub', {}, [hint, (s.showSource || (g.missing && showing() === 'all')) && origin(g)].filter(Boolean).join(' · ')),
        ],
  );
}

function folderTile(f) {
  const inside = deepGames(f.id);
  const open = () => go(`folder:${f.id}`);
  return h(
    'div.folder',
    {
      tabindex: 0,
      role: 'button',
      'data-key': `folder-${f.id}`,
      vars: { '--c': f.color },
      draggable: true,
      onclick: open,
      onkeydown: (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          open();
        }
      },
      oncontextmenu: (e) => folderMenu(e, f),
      ondragstart: (e) => e.dataTransfer.setData('monolith', JSON.stringify({ folder: f.id })),
      ...dropTarget(f.id),
    },
    h(
      'div.minis',
      {},
      inside.slice(0, 4).map((g) => {
        const src = g.cover || g.art?.cover;
        return src ? h('img', { src: fileUrl(src), alt: '', draggable: false }) : slab(g);
      }),
    ),
    h('div.name', {}, h('i.swatch', { vars: { '--c': f.color } }), f.name),
    h('div.sub', {}, t('{n} games', { n: inside.length })),
  );
}

function heading() {
  if (ui.q) return [t('Results for “{query}”', { query: ui.q })];
  const [kind, arg] = ui.nav.split(':');
  if (kind === 'source') return [SOURCES[arg]];
  if (kind !== 'folder') return [VIEWS[ui.nav][0]];
  const trail = [];
  for (let f = S.folders.find((x) => x.id === arg); f; f = S.folders.find((x) => x.id === f.parent)) trail.unshift(f);
  return [
    h('button.crumb', { onclick: () => go('library') }, t('Library')),
    ...trail.flatMap((f, i) => [
      ' / ',
      i === trail.length - 1 ? f.name : h('button.crumb', { onclick: () => go(`folder:${f.id}`) }, f.name),
    ]),
  ];
}

function emptyState(others = 0) {
  // Rien avec ce filtre, mais il y a des jeux de l'autre côté : on propose d'y aller.
  if (others)
    return h(
      'div.empty',
      {},
      h('h2', {}, S.settings.show === 'missing' ? t('No uninstalled games here') : t('No installed games here')),
      h(
        'p',
        {},
        S.settings.show === 'missing' ? t('{n} installed games match.', { n: others }) : t('{n} uninstalled games match.', { n: others }),
      ),
      h('button.primary', { onclick: () => setSetting('show', 'all') }, t('Show all')),
    );
  const scanning = S.scanning && !S.games.length;
  const [title, text] = scanning
    ? [t('Looking for your games'), t('They appear here as soon as the scan is done, usually within a minute.')]
    : ui.q
      ? [t('No games found'), t('Try another word, or add the game by hand.')]
      : ui.nav.startsWith('folder:')
        ? [t('This folder is empty'), t('Drag games onto it from the library, or add one right here.')]
        : ui.nav === 'favorites'
          ? [t('No favorites yet'), t('Right-click a game, then “Add to favorites”.')]
          : [t('Nothing to show here'), t('Run a scan, or add a game by hand.')];
  return h('div.empty', {}, h('h2', {}, title), h('p', {}, text), !scanning && h('button.primary', { onclick: addMenu }, t('Add a game')));
}

function renderMain() {
  // Dans l'assistant, la bibliothèque n'est qu'un aperçu : inutile de tout dessiner à chaque choix.
  const preview = setupOpen() || !S.settings.setupDone;
  const s = S.settings,
    order = sorting(),
    groups = groupGames(currentGames(), order.group),
    list = groups.flatMap((x) => x.games),
    every = withAll(currentGames),
    missing = every.filter((g) => g.missing).length;
  const filterable = S.owned.length && !['review', 'hidden'].includes(ui.nav),
    others = filterable ? every.length - list.length : 0;
  ui.order = groups
    .filter((x) => !isCollapsed(x.name))
    .flatMap((x) => x.games)
    .map((g) => g.id);
  const names = groups.map((x) => x.name).filter(Boolean),
    anyOpen = names.some((n) => !isCollapsed(n));
  const folderId = ui.nav.startsWith('folder:') ? ui.nav.slice(7) : null;
  const folders = ui.q ? [] : folderId ? subfolders(folderId) : ui.nav === 'library' && s.foldersFirst ? subfolders(null) : [];
  const last =
    s.showHero &&
    !isCinema() &&
    !setupOpen() &&
    !ui.q &&
    ui.nav === 'library' &&
    games()
      .filter((g) => visible(g) && !g.missing && g.last)
      .sort((a, b) => b.last - a.last)[0];
  $('#main').replaceChildren(
    ...[
      last &&
        h(
          'section.hero',
          hasHero(last) || last.art?.header ? {} : { vars: slabVars(last), 'data-slab': last.id },
          (hasHero(last) || last.art?.header) && picture(last, true),
          h(
            'div',
            {},
            !(last.art?.titled && !last.hero) && h('h1', {}, last.title),
            h('p', {}, [ago(last.last), last.seconds && t('{time} played', { time: duration(last.seconds) })].filter(Boolean).join(' · ')),
            h(
              'button.primary.big',
              { 'data-key': 'hero-play', onclick: () => launch(last.id) },
              icon('play'),
              last.live ? t('Running') : t('Resume'),
            ),
          ),
        ),
      h(
        'div.bar',
        {},
        h('h1', {}, ...heading(), h('small', {}, String(list.length))),
        filterable
          ? h(
              'div.seg.show',
              { role: 'group', 'aria-label': t('Games shown') },
              [
                ['all', t('All'), every.length],
                ['installed', t('Installed'), every.length - missing],
                ['missing', t('Not installed'), missing],
              ].map(([v, n, c]) =>
                h(
                  'button',
                  {
                    'data-key': `show-${v}`,
                    'aria-pressed': String(s.show === v),
                    onclick: () => {
                      setSetting('show', v);
                      $('#main').scrollTop = Math.min($('#main').scrollTop, $('.bar').offsetTop);
                    },
                  },
                  n,
                  h('small', {}, String(c)),
                ),
              ),
            )
          : null,
        h(
          'div.tools',
          {},
          ui.nav === 'review' && list.length
            ? h(
                'button',
                {
                  onclick: () =>
                    api.edit(
                      list.map((g) => g.id),
                      { confirmed: true },
                    ),
                },
                t('Keep all'),
              )
            : null,
          folderId || ui.nav === 'library'
            ? h(
                'button',
                { 'data-key': 'new-folder', onclick: () => newFolder(folderId) },
                icon('folder'),
                folderId ? t('New subfolder') : t('New folder'),
              )
            : null,
          h(
            'button.sort',
            { 'data-key': 'sort', 'aria-haspopup': 'dialog', 'aria-expanded': String(!$('#sort-panel').hidden), onclick: toggleSortPanel },
            h(
              'span',
              {},
              `${t('Sort by')} `,
              h('b', {}, SORTS[order.by].name),
              order.group !== 'none' && [`, ${t('grouped by')} `, h('b', {}, inSentence(GROUPS[order.group].name))],
            ),
            icon('down'),
          ),
          h(
            'button',
            { 'data-key': 'dir', title: t('Click to reverse the order'), onclick: () => setSorting({ dir: -order.dir }) },
            icon('order'),
            SORTS[order.by].orders[order.dir > 0 ? 0 : 1],
          ),
          names.length > 1 && !ui.q
            ? h(
                'button',
                { 'data-key': 'fold-all', onclick: () => setCollapsed(names, anyOpen) },
                anyOpen ? t('Collapse all') : t('Expand all'),
              )
            : null,
          h(
            'div.seg',
            { role: 'group', 'aria-label': t('View') },
            [
              ['grid', t('Grid')],
              ['list', t('List')],
            ].map(([v, n]) =>
              h(
                'button',
                { 'data-key': `view-${v}`, 'aria-pressed': String(s.view === v), onclick: () => setSetting('view', v) },
                icon(v),
                n,
              ),
            ),
          ),
        ),
      ),
      ui.nav === 'review' && list.length
        ? h(
            'p.empty-hint',
            { vars: { padding: '0 0 16px' } },
            t('These programs look like games, but it is not certain. Right-click to keep or hide them.'),
          )
        : null,
      folders.length && h('div.grid', {}, folders.map(folderTile)),
      ...(list.length
        ? groups.flatMap((x) => [
            x.name &&
              h(
                'h2.group',
                {},
                h(
                  'button',
                  {
                    'data-key': `group-of-${x.name}`,
                    'aria-expanded': String(!isCollapsed(x.name)),
                    onclick: () => setCollapsed([x.name], !isCollapsed(x.name)),
                  },
                  icon('down'),
                  x.name,
                  h('small', {}, String(x.games.length)),
                ),
              ),
            !isCollapsed(x.name) &&
              h(
                'div.grid',
                { class: `${s.view === 'list' ? 'list' : ''} ${showing() === 'all' ? 'mixed' : ''}` },
                x.games.slice(0, preview ? 40 : undefined).map(card),
              ),
          ])
        : [!folders.length && emptyState(others)]),
      ui.q && list.length && others
        ? h(
            'button.more',
            { onclick: () => setSetting('show', 'all') },
            s.show === 'missing'
              ? t('Also show {n} results among your installed games', { n: others })
              : t('Also show {n} results among your uninstalled games', { n: others }),
          )
        : null,
    ].filter(Boolean),
  );
}

const field = (label, control) => h('label.field', {}, h('span', {}, label), control);
function folderOptions(current) {
  const walk = (p, d) =>
    subfolders(p).flatMap((f) => [
      h('option', { value: f.id, selected: current === f.id }, `${'\u2003'.repeat(d)}${f.name}`),
      ...walk(f.id, d + 1),
    ]);
  return [h('option', { value: '' }, t('None')), ...walk(null, 0)];
}

function renderSpot() {
  const box = $('#spot'),
    g = isCinema() && spotlight();
  if (!g) return box.replaceChildren();
  const info = [
    SOURCES[g.source],
    g.seconds ? t('{time} played', { time: duration(g.seconds) }) : null,
    g.last ? t('Last played: {when}', { when: when(g.last) }) : null,
  ].filter(Boolean);
  const title = (late) => h('h1.title', { class: late ? 'late' : '' }, g.title);
  box.replaceChildren(
    ...[
      g.art?.titled && !g.hero
        ? title(true)
        : g.art?.logo && !g.hero
          ? [
              h('img', {
                src: fileUrl(g.art.logo),
                alt: '',
                draggable: false,
                onload: () => layoutSpot(),
                onerror: (e) => {
                  e.target.remove();
                  $('#spot h1')?.classList.remove('late');
                  layoutSpot();
                },
              }),
              title(true),
            ]
          : title(),
      h('p', {}, info.join('  ·  ')),
      h(
        'div.row',
        {},
        h(
          'button.primary.big',
          { 'data-key': 's-play', onclick: () => launch(g.id) },
          icon(g.missing ? 'download' : 'play'),
          g.live ? t('Running') : g.missing ? t('Install') : t('Play'),
        ),
        iconButton(
          'heart',
          g.favorite ? t('Remove from favorites') : t('Add to favorites'),
          () => api.edit([g.id], { favorite: g.favorite ? null : true }),
          { cls: '.big', 'data-key': 's-fav', 'aria-pressed': String(!!g.favorite) },
        ),
        shopButton(g, 's-shop'),
        iconButton('sliders', ui.sheet ? t('Close details') : t('Show details'), () => (ui.sheet ? closeSheet() : openDetail(g.id)), {
          cls: '.big',
          'data-key': 's-set',
        }),
      ),
    ]
      .flat()
      .filter(Boolean),
  );
}

function renderDetail() {
  const box = $('#detail'),
    g = ui.sheet && ui.detail && byId(ui.detail);
  const opening = box.hidden && g;
  box.hidden = !g;
  // Galerie : la fiche est une fenêtre posée sur la bibliothèque assombrie.
  $('#shade').hidden = !(g && isGalerie());
  if (opening && isGalerie()) {
    box.scrollTop = 0;
    requestAnimationFrame(() => box.focus({ preventScroll: true, focusVisible: false }));
  }
  if (!g) return box.replaceChildren();
  const base = [...S.games, ...S.manual, ...S.owned].find((x) => x.id === g.id);
  if (g.missing && !hasHero(g) && !ui.asked.has(g.id)) {
    ui.asked.add(g.id);
    api.artFor(g.id);
  }
  const edit = (patch) => api.edit([g.id], patch);
  const text = (key, extra = {}) => ({
    'data-key': `d-${key}-${g.id}`,
    value: g[key] || '',
    onchange: (e) => edit({ [key]: e.target.value.trim() || null }),
    spellcheck: 'false',
    ...extra,
  });
  const exe = g.exeOverride || g.exe;
  const exes = [...new Set([exe, base.exe, ...(g.candidates || [])].filter(Boolean))];
  const short = (p) => (g.root && p.toLowerCase().startsWith(g.root.toLowerCase()) ? p.slice(g.root.length + 1) : p);
  const section = (name, ...kids) =>
    h(
      'details',
      { open: ui.open.has(name), ontoggle: (e) => (e.target.open ? ui.open.add(name) : ui.open.delete(name)) },
      h('summary', {}, name),
      h('div', {}, ...kids.filter(Boolean)),
    );
  const image = (key, label) =>
    h(
      'div.row',
      {},
      h(
        'button',
        {
          onclick: async () => {
            const p = await api.pickImage();
            if (p) edit({ [key]: p });
          },
        },
        label,
      ),
      g[key] && h('button.quiet', { onclick: () => edit({ [key]: null }) }, t('Reset')),
    );
  box.replaceChildren(
    h('div.top', {}, picture(g, true), iconButton('close', t('Close details'), closeSheet)),
    h(
      'div.body',
      {},
      h(
        'div',
        {},
        h('h1', {}, g.title),
        h(
          'p.meta',
          {},
          [
            SOURCES[g.source],
            g.released && new Date(g.released).getFullYear(),
            ...(g.genres || []).slice(0, 3).map(genreName),
            ...(g.tags || []),
          ]
            .filter(Boolean)
            .join(', '),
        ),
      ),
      g.review &&
        h(
          'div.row',
          {},
          h('button', { onclick: () => edit({ confirmed: true }) }, t('This is a game')),
          h('button', { onclick: () => edit({ hidden: true }) }, t('This is not a game')),
        ),
      h(
        'div.row',
        {},
        g.live
          ? h(
              'button.primary.big',
              { 'data-key': 'd-stop', title: t('Stops the timer without closing the game'), onclick: () => api.stopTracking(g.id) },
              t('Running: stop the timer'),
            )
          : h(
              'button.primary.big',
              { 'data-key': 'd-play', onclick: () => launch(g.id) },
              icon(g.missing ? 'download' : 'play'),
              g.missing ? t('Install') : t('Play'),
            ),
        iconButton(
          'heart',
          g.favorite ? t('Remove from favorites') : t('Add to favorites'),
          () => edit({ favorite: g.favorite ? null : true }),
          { cls: '.big', 'data-key': 'd-fav', 'aria-pressed': String(!!g.favorite) },
        ),
        shopButton(g, 'd-shop'),
      ),
      g.missing &&
        h(
          'p.note',
          {},
          t('Not installed. {launcher} handles the installation, then the game joins your installed games at the next scan.', {
            launcher: SOURCES[g.source],
          }),
        ),
      g.note && h('p.note', {}, t(g.note)),
      h(
        'dl',
        {},
        h(
          'div',
          {},
          h('dt', {}, t('Playtime')),
          h('dd', {}, timeOf(g)),
          !TRACKED.includes(g.source) &&
            h('button.fix', { 'data-key': 'd-time', onclick: () => fixTime(g) }, g.extraHours ? t('Edit') : t('Correct')),
        ),
        h('div', {}, h('dt', {}, t('Last played')), h('dd', {}, lastOf(g))),
        g.size ? h('div', {}, h('dt', {}, t('Size on disk')), h('dd', {}, fileSize(g.size))) : '',
        g.rating ? h('div', {}, h('dt', {}, t('Critic score')), h('dd', {}, `${Math.round(g.rating)}/100`)) : '',
      ),
      !(hasCover(g) && hasHero(g)) &&
        h(
          'div.colorpick',
          {},
          h('span', {}, hasCover(g) ? t('Background color, no banner') : t('Color, no cover')),
          h(
            'div',
            {},
            GAME_COLORS.map((c) =>
              h('button', {
                'data-key': `d-c${c}`,
                'aria-label': t('Color {color}', { color: c }),
                'aria-pressed': String(g.color === c),
                vars: { '--c': c },
                onclick: () => {
                  previewColor(g.id, c);
                  edit({ color: c });
                },
              }),
            ),
            h(
              'label',
              { title: t('Pick any color') },
              icon('plus'),
              h('input', {
                type: 'color',
                'data-key': 'd-color',
                'aria-label': t('Custom color'),
                value: g.color || '#5b6cff',
                oninput: (e) => previewColor(g.id, e.target.value),
                onchange: (e) => edit({ color: e.target.value }),
              }),
            ),
            g.color && h('button.reset', { onclick: () => edit({ color: null }) }, t('Reset')),
          ),
        ),
      section(
        t('Organization'),
        field(t('Title'), h('input', text('title'))),
        field(
          t('Folder'),
          h('select', { 'data-key': 'd-folder', onchange: (e) => edit({ folder: e.target.value || null }) }, folderOptions(g.folder)),
        ),
        field(
          t('Tags, separated by commas'),
          h(
            'input',
            text('tags', {
              value: (g.tags || []).join(', '),
              onchange: (e) => {
                const t = e.target.value
                  .split(',')
                  .map((x) => x.trim())
                  .filter(Boolean);
                edit({ tags: t.length ? t : null });
              },
            }),
          ),
        ),
        field(t('Notes'), h('textarea', text('notes'))),
      ),
      !g.missing &&
        section(
          t('Launch'),
          hasLauncher(g) &&
            field(
              t('Method'),
              h(
                'select',
                { 'data-key': 'd-mode', onchange: (e) => edit({ launchMode: e.target.value || null }) },
                [
                  ['', t('Automatic (recommended)')],
                  ['direct', t('Always directly')],
                  ['launcher', t('Always with {launcher}', { launcher: SOURCES[g.source] })],
                ].map(([v, n]) => h('option', { value: v, selected: (g.launchMode || '') === v }, n)),
              ),
            ),
          hasLauncher(g) &&
            h(
              'p.path',
              {},
              t('Automatic: quietly goes through {launcher} when the game needs it to sign you in.', { launcher: SOURCES[g.source] }),
            ),
          exes.length
            ? field(
                t('Executable'),
                h(
                  'select',
                  { 'data-key': 'd-exe', onchange: (e) => edit({ exeOverride: e.target.value === base.exe ? null : e.target.value }) },
                  exes.map((p) => h('option', { value: p, selected: p === exe }, short(p))),
                ),
              )
            : null,
          h(
            'button',
            {
              onclick: async () => {
                const p = await api.pickExe(g.id);
                if (p) edit({ exeOverride: p });
              },
            },
            t('Choose another file'),
          ),
          field(
            t('Launch arguments'),
            h(
              'input',
              text('args', {
                placeholder: '-windowed -novid',
                onchange: (e) => edit({ args: e.target.value.trim() === (base.args || '') ? null : e.target.value.trim() }),
              }),
            ),
          ),
          h(
            'label.check',
            {},
            h('input', {
              type: 'checkbox',
              'data-key': 'd-admin',
              checked: !!g.admin,
              onchange: (e) => edit({ admin: e.target.checked || null }),
            }),
            t('Run as administrator'),
          ),
          h('p.path', {}, exe || g.root),
        ),
      section(t('Images'), image('cover', t('Change cover')), image('hero', t('Change banner'))),
      h(
        'div.row',
        {},
        !g.missing && h('button.quiet', { onclick: () => api.openFolder(g.id) }, t('Open location')),
        !g.missing && h('button.quiet', { 'data-key': 'd-uninstall', onclick: () => uninstall(g) }, t('Uninstall')),
        h('button.quiet', { onclick: () => edit({ hidden: g.hidden ? null : true }) }, g.hidden ? t('Unhide') : t('Hide')),
        g.source === 'manual' && h('button.quiet', { onclick: () => removeManual(g) }, t('Remove')),
      ),
    ),
  );
}

function renderSelection() {
  const ids = [...ui.selected],
    box = $('#selection');
  box.hidden = !ids.length;
  if (!ids.length) return;
  const done = (patch) => {
    api.edit(ids, patch);
    ui.selected.clear();
  };
  box.replaceChildren(
    h('b', {}, t('{n} selected', { n: ids.length })),
    h('button', { onclick: (e) => moveMenu(e, ids) }, t('Move')),
    h('button', { onclick: () => done({ favorite: true }) }, t('Favorites')),
    h('button', { onclick: () => done({ hidden: true }) }, t('Hide')),
    h(
      'button',
      {
        onclick: () => {
          ui.selected.clear();
          render();
        },
      },
      t('Cancel'),
    ),
  );
}

// ---------- Actions ----------

function openDetail(id, sheet = true) {
  ui.detail = id;
  ui.sheet = !!id && sheet;
  renderNow();
}
function closeSheet() {
  const id = ui.detail;
  if (isCinema()) {
    ui.sheet = false;
    return renderNow();
  }
  openDetail(null);
  // Le clavier et la manette reprennent là où on était.
  if (isGalerie() && id) $(`[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true, focusVisible: false });
}
function clickCard(e, id) {
  if (e.ctrlKey) {
    if (!ui.selected.delete(id)) ui.selected.add(id);
    ui.anchor = id;
    return renderNow();
  }
  if (e.shiftKey) {
    const a = Math.max(0, ui.order.indexOf(ui.anchor || ui.detail)),
      b = ui.order.indexOf(id);
    for (const x of ui.order.slice(Math.min(a, b), Math.max(a, b) + 1)) ui.selected.add(x);
    return renderNow();
  }
  if (ui.selected.size) ui.selected.clear();
  ui.anchor = id;
  for (const c of $$('.card')) {
    c.classList.toggle('current', c.dataset.id === id);
    c.classList.remove('selected');
  }
  renderSelection();
  // Ouvrir la fiche décale la grille : on attend de savoir si c'est un double-clic.
  clearTimeout(clickTimer);
  const open = () => {
    ui.detail = id;
    ui.sheet = true;
    renderDetail();
    renderSpot();
    backdrop();
    layoutSpot();
  };
  if (ui.sheet) return open();
  if (isCinema()) {
    ui.detail = id;
    renderSpot();
    backdrop();
    layoutSpot();
  } // l'illustration change tout de suite
  clickTimer = setTimeout(open, 260);
}
let clickTimer;
const hasLauncher = (g) => !!(g.uri || g.bnet);

// Boutique où se trouve le jeu ; ceux qui n'en ont pas sont cherchés sur Steam. Null : jeu distribué par son seul éditeur.
const shopOf = (g) =>
  ['riot', 'autre'].includes(g.source) ? null : ['disk', 'manual', 'rockstar'].includes(g.source) ? SOURCES.steam : SOURCES[g.source];
const shopLabel = (g) => (shopOf(g) ? t('View in the {store} store', { store: shopOf(g) }) : t('View the official website'));
const shopButton = (g, key) => iconButton('bag', shopLabel(g), () => openShop(g), { cls: '.big', 'data-key': key });
async function openShop(g) {
  const store = shopOf(g);
  const r = await api.openShop(g.id);
  if (r?.error) return toast(r.error);
  if (r?.kind === 'search') return toast(t('No exact page for {game}: the {store} search is opening.', { game: g.title, store }));
  if (r?.kind === 'home') return toast(t('{store} cannot open a game’s page directly: its store is opening.', { store }));
  toast(
    r?.inApp
      ? t('{store} is opening the page of {game}.', { store, game: g.title })
      : t('The page of {game} is opening in your browser.', { game: g.title }),
  );
}
async function launch(id, mode) {
  clearTimeout(clickTimer);
  const g = byId(id);
  if (g.missing) {
    toast(t('{launcher} is opening the installation of {game}.', { launcher: SOURCES[g.source], game: g.title }));
    const r = await api.install(id);
    if (r?.error) toast(r.error);
    return;
  }
  if (g.live) return toast(t('{game} is already running.', { game: g.title }));
  toast(t('Launching {game}', { game: g.title }));
  const r = await api.launch(id, mode);
  if (r?.used === 'launcher') toast(t('{launcher} is opening the game with your account.', { launcher: SOURCES[g.source] }));
  if (r?.error)
    toast(
      r.error,
      hasLauncher(g) && mode !== 'launcher'
        ? { label: t('Launch with {launcher}', { launcher: SOURCES[g.source] }), run: () => launch(id, 'launcher') }
        : null,
    );
}
function moveTo(ids, folder) {
  api.edit(ids, { folder });
  ui.selected.clear();
  const name = S.folders.find((f) => f.id === folder)?.name;
  toast(
    name ? t('{n} games moved to “{folder}”.', { n: ids.length, folder: name }) : t('{n} games moved to the library.', { n: ids.length }),
  );
}
const GAME_COLORS = ['#e5383b', '#f3722c', '#f9b233', '#4caf50', '#14a89a', '#2f80ed', '#7b4dff', '#e94b9c', '#6b7280', '#1c2030'];
const FOLDER_COLORS = ['#f0553a', '#e0a33a', '#8fae4a', '#45b09c', '#4f8fc4', '#a27bc7', '#d77a9a', '#9a978f'];
async function newFolder(parent, gameIds) {
  const r = await ask({
    title: t('New folder'),
    value: '',
    color: FOLDER_COLORS[S.folders.length % FOLDER_COLORS.length],
    ok: t('Create'),
  });
  if (!r) return;
  const f = await api.saveFolder({ name: r.value, color: r.color, parent });
  if (f && gameIds) {
    api.edit(gameIds, { folder: f.id });
    ui.selected.clear();
  }
}
async function uninstall(g, agreed) {
  const launcher = SOURCES[g.source];
  const r = await api.uninstall(g.id, agreed);
  if (r?.confirm) {
    const ok = await ask({
      title: t('Uninstall {game}?', { game: g.title }),
      text: t('Its files will be deleted from your drive by its own uninstaller.'),
      ok: t('Uninstall'),
    });
    return ok ? uninstall(g, true) : undefined;
  }
  if (r?.error) return toast(r.error);
  if (r?.none)
    return toast(t('{game} has no uninstaller. To remove it, delete its folder.', { game: g.title }), {
      label: t('Open location'),
      run: () => api.openFolder(g.id),
    });
  const texts = {
    launcher: t('{launcher} is opening the uninstallation of {game}.', { launcher, game: g.title }),
    program: t('The uninstaller of {game} is opening.', { game: g.title }),
    page: t('{launcher} is opening the page of {game}: uninstall it from its options.', { launcher, game: g.title }),
    windows: t('Windows is opening its list of apps: choose {game}, then Uninstall.', { game: g.title }),
  };
  if (texts[r?.kind]) toast(texts[r.kind]);
}
async function removeManual(g) {
  if (
    await ask({
      title: t('Remove {game}?', { game: g.title }),
      text: t('The game leaves Monolith. Its files stay on your drive.'),
      ok: t('Remove'),
    })
  ) {
    ui.detail = null;
    api.removeManual(g.id);
  }
}

async function addGames(kind) {
  added(await api.addGames(kind, ui.nav.startsWith('folder:') ? ui.nav.slice(7) : null));
}
function added(r) {
  if (!r) return;
  if (r.rejected) toast(t('{n} items skipped: no game found inside.', { n: r.rejected }));
  if (r.ids.length) {
    toast(t('{n} games added.', { n: r.ids.length }));
    setTimeout(() => openDetail(r.ids[0]), 60);
  }
}
function addMenu(e) {
  e.stopPropagation?.();
  menu(e, [
    [t('A file (.exe, shortcut, .bat)'), () => addGames('file')],
    [t('A game folder'), () => addGames('folder')],
    null,
    [t('A library folder'), () => newFolder(ui.nav.startsWith('folder:') ? ui.nav.slice(7) : null)],
  ]);
}

// ---------- Panneau de tri ----------

function drawSortPanel() {
  const o = sorting(),
    s = SORTS[o.by],
    box = $('#sort-panel');
  const chips = (list, current, set, key) =>
    h(
      'div.chips',
      {},
      Object.entries(list).map(([k, x]) =>
        h('button', { 'data-key': `${key}-${k}`, 'aria-pressed': String(k === current), onclick: () => set(k) }, x.name),
      ),
    );
  const change = (patch) => {
    setSorting(patch);
    keepFocus(box, drawSortPanel);
  };
  box.replaceChildren(
    h('h3', {}, t('Sort by')),
    chips(SORTS, o.by, (by) => change({ by, dir: 1 }), 'by'),
    h('h3', {}, t('Order')),
    h(
      'div.seg',
      { role: 'group', 'aria-label': t('Order') },
      s.orders.map((n, i) =>
        h(
          'button',
          { 'data-key': `dir-${i}`, 'aria-pressed': String((o.dir > 0 ? 0 : 1) === i), onclick: () => change({ dir: i ? -1 : 1 }) },
          n,
        ),
      ),
    ),
    h('h3', {}, t('Group by')),
    chips(GROUPS, o.group, (group) => change({ group }), 'group'),
    h(
      'label.setting',
      {},
      h('span', {}, t('Favorites first')),
      h('input', {
        type: 'checkbox',
        'data-key': 'fav-first',
        checked: o.favFirst,
        onchange: (e) => change({ favFirst: e.target.checked }),
      }),
    ),
    OWN_SORT[ui.nav] && !ui.q ? h('p.path', {}, t('This sorting only applies to this view.')) : '',
  );
}
function closeSortPanel() {
  const box = $('#sort-panel');
  if (box.hidden) return false;
  box.hidden = true;
  $('[data-key="sort"]')?.setAttribute('aria-expanded', 'false');
  return true;
}
function toggleSortPanel(e) {
  e.stopPropagation();
  $('#menu').hidden = true;
  if (closeSortPanel()) return;
  const box = $('#sort-panel'),
    b = e.currentTarget.getBoundingClientRect();
  drawSortPanel();
  box.hidden = false;
  e.currentTarget.setAttribute('aria-expanded', 'true');
  box.style.left = `${Math.max(8, Math.min(b.left, innerWidth - box.offsetWidth - 8))}px`;
  // Sous le bouton si la place suffit, sinon remonté pour rester entier à l'écran.
  box.style.top = `${Math.max(8, Math.min(b.bottom + 8, innerHeight - box.offsetHeight - 8))}px`;
  $('[aria-pressed=true]', box)?.focus({ focusVisible: false });
}
$('#sort-panel').addEventListener('click', (e) => e.stopPropagation());
$('#main').addEventListener('wheel', closeSortPanel, { passive: true });

// ---------- Menus et boîtes ----------

function menu(e, items) {
  e.preventDefault();
  e.stopPropagation();
  const box = $('#menu');
  box.replaceChildren(
    ...items
      .filter((x) => x !== false)
      .map((i) =>
        i
          ? h(
              'button',
              {
                role: 'menuitem',
                onclick: (ev) => {
                  ev.stopPropagation();
                  box.hidden = true;
                  i[1](ev);
                },
              },
              i[0],
            )
          : h('hr'),
      ),
  );
  box.hidden = false;
  const r = e.clientX
    ? { x: e.clientX, y: e.clientY }
    : (() => {
        const b = e.currentTarget.getBoundingClientRect();
        return { x: b.left, y: b.bottom };
      })();
  box.style.left = `${Math.max(4, Math.min(r.x, innerWidth - box.offsetWidth - 6))}px`;
  box.style.top = `${Math.max(4, Math.min(r.y, innerHeight - box.offsetHeight - 6))}px`;
  $('button', box)?.focus({ focusVisible: false });
}
function moveMenu(e, ids) {
  const at = { clientX: e.clientX || innerWidth / 2, clientY: e.clientY || innerHeight / 2, preventDefault() {}, stopPropagation() {} };
  const walk = (p, d) => subfolders(p).flatMap((f) => [[`${'\u2003'.repeat(d)}${f.name}`, () => moveTo(ids, f.id)], ...walk(f.id, d + 1)]);
  menu(at, [
    ...walk(null, 0),
    S.folders.length ? null : false,
    [t('New folder…'), () => newFolder(null, ids)],
    [t('Take out of the folder'), () => moveTo(ids, null)],
  ]);
}
function gameMenu(e, g) {
  const ids = ui.selected.has(g.id) ? [...ui.selected] : [g.id],
    edit = (p) => {
      api.edit(ids, p);
      ui.selected.clear();
    };
  menu(e, [
    [g.missing ? t('Install with {launcher}', { launcher: SOURCES[g.source] }) : t('Play'), () => launch(g.id)],
    hasLauncher(g) ? [t('Launch with {launcher}', { launcher: SOURCES[g.source] }), () => launch(g.id, 'launcher')] : false,
    [shopLabel(g), () => openShop(g)],
    null,
    g.review ? [t('This is a game: keep it'), () => edit({ confirmed: true })] : false,
    [g.favorite ? t('Remove from favorites') : t('Add to favorites'), () => edit({ favorite: g.favorite ? null : true })],
    [t('Move to a folder…'), () => moveMenu(e, ids)],
    [t('Customize this game'), () => openDetail(g.id)],
    null,
    g.missing ? false : [t('Open location'), () => api.openFolder(g.id)],
    g.missing ? false : [t('Uninstall'), () => uninstall(g)],
    [g.hidden ? t('Unhide') : t('Hide'), () => edit({ hidden: g.hidden ? null : true })],
    g.source === 'manual' ? [t('Remove from Monolith'), () => removeManual(g)] : false,
  ]);
}
function folderMenu(e, f) {
  menu(e, [
    [t('Open'), () => go(`folder:${f.id}`)],
    [t('New subfolder'), () => newFolder(f.id)],
    [
      t('Rename or recolor'),
      async () => {
        const r = await ask({ title: t('Edit folder'), value: f.name, color: f.color || FOLDER_COLORS[0], ok: t('Save') });
        if (r) api.saveFolder({ ...f, name: r.value, color: r.color });
      },
    ],
    f.parent ? [t('Take out of its parent folder'), () => api.saveFolder({ ...f, parent: null })] : false,
    null,
    [
      t('Delete folder'),
      async () => {
        if (
          await ask({
            title: t('Delete “{folder}”?', { folder: f.name }),
            text: t('Its games and subfolders move up one level. Nothing is deleted from your drive.'),
            ok: t('Delete'),
          })
        )
          api.deleteFolder(f.id);
      },
    ],
  ]);
}
// « 312 h 30 », « 312h 30m », « 312,5 », « 312 Std. 30 Min. », « 312 ч 30 мин », « 45 min » -> secondes
function parseTime(text) {
  const s = String(text)
    .toLowerCase()
    .replace(/(\d)[\s,.\u00a0\u202f](?=\d{3}(?!\d))/g, '$1') // « 3 779h » : séparateur des milliers
    .replace(',', '.')
    .replace(/(?<=\d)\s*(?:小时|std\.?|heures?|horas?|hours?|hrs?|часов|часа|час|ч\.?|h)(?![a-zа-я])\s*/g, 'h')
    .replace(/(?<=\d)\s*(?:分钟|分|minutes?|minuten|minutos?|мин\.?|min\.?|м|m)(?![a-zа-я])/g, 'm')
    .trim();
  const hours = s.match(/^(\d+(?:\.\d+)?)(?:h(?:(\d+)m?)?)?$/),
    minutes = s.match(/^(\d+)m$/);
  return minutes ? minutes[1] * 60 : hours ? Math.round(hours[1] * 3600 + (hours[2] || 0) * 60) : null;
}
// L'utilisateur recopie le vrai total ; Monolith garde l'écart et continue d'ajouter les parties suivantes.
async function fixTime(g) {
  const example = duration(312 * 3600 + 30 * 60);
  const shown = ['disk', 'manual', 'autre'].includes(g.source)
    ? t('Copy the total shown by the game, for example “{example}”.', { example })
    : t('Copy the total shown by {launcher}, for example “{example}”.', { launcher: SOURCES[g.source], example });
  const r = await ask({
    title: t('Actual playtime'),
    text: `${shown} ${t('Your next sessions will be added to it. Leave empty to go back to automatic tracking.')}`,
    value: g.seconds >= 60 ? duration(g.seconds) : '',
    ok: t('Save'),
    label: t('Playtime'),
    optional: true,
  });
  if (!r) return;
  if (!r.value) return api.edit([g.id], { extraHours: null });
  const seconds = parseTime(r.value);
  if (seconds === null) return toast(t('This duration was not understood. Try for example {example}.', { example }));
  api.edit([g.id], { extraHours: (seconds - byId(g.id).counted) / 3600 || null });
}
function ask({ title, text, value, color, ok, label = t('Name'), optional = false }) {
  const d = $('#ask');
  return new Promise((resolve) => {
    let result = null,
      chosen = color;
    const input =
      value !== undefined &&
      h('input', { value, maxlength: 80, 'aria-label': label, placeholder: optional ? t('Automatic') : t('Folder name') });
    const colors =
      color &&
      h(
        'div.colors',
        {},
        FOLDER_COLORS.map((c) =>
          h('button', {
            type: 'button',
            'aria-label': t('Color {color}', { color: c }),
            'aria-pressed': String(c === color),
            vars: { '--c': c },
            onclick: (e) => {
              chosen = c;
              for (const b of e.target.parentNode.children) b.setAttribute('aria-pressed', String(b === e.target));
            },
          }),
        ),
      );
    d.replaceChildren(
      h(
        'form',
        {
          onsubmit: (e) => {
            e.preventDefault();
            if (input && !optional && !input.value.trim()) return input.focus();
            result = { value: input ? input.value.trim() : true, color: chosen };
            d.close();
          },
        },
        h('h2', {}, title),
        text && h('p', {}, text),
        input,
        colors,
        h('div.row', {}, h('button', { type: 'button', onclick: () => d.close() }, t('Cancel')), h('button.primary', {}, ok)),
      ),
    );
    d.onclose = () => resolve(result);
    d.showModal();
    (input || $('.primary', d)).focus();
  });
}
function toast(text, action) {
  const t = h(
    'div.toast',
    {},
    text,
    action &&
      h(
        'button.primary',
        {
          onclick: () => {
            t.remove();
            action.run();
          },
        },
        action.label,
      ),
  );
  $('#toasts').append(t);
  while ($('#toasts').children.length > 4) $('#toasts').firstChild.remove();
  setTimeout(() => t.remove(), action ? 20000 : 4000);
}

// ---------- Personnalisation ----------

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
const row = (label, control, help) => h('label.setting', {}, h('span', {}, label, help && h('small', {}, help)), control);
const toggle = (k, label, help) =>
  row(label, h('input', { type: 'checkbox', checked: !!S.settings[k], onchange: (e) => setSetting(k, e.target.checked) }), help);
const choice = (k, label, options, help) =>
  row(
    label,
    h(
      'select',
      { onchange: (e) => setSetting(k, e.target.value) },
      Object.entries(options).map(([v, n]) => h('option', { value: v, selected: S.settings[k] === v }, n)),
    ),
    help,
  );
function range(k, label, min, max, unit, step = 1) {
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
  );
}
const fontRow = (k, label) =>
  row(label, h('input', { list: 'fonts', value: S.settings[k], onchange: (e) => setSetting(k, e.target.value.trim() || 'Segoe UI') }));
function pathList(k, label, help) {
  return h(
    'div',
    {},
    h('b', {}, label),
    h('p.path', {}, help),
    h(
      'div.paths',
      {},
      S.settings[k].map((p) =>
        h(
          'div',
          {},
          h('span', {}, p),
          h(
            'button.quiet',
            {
              onclick: () => {
                setSetting(
                  k,
                  S.settings[k].filter((x) => x !== p),
                );
                drawSettings();
              },
            },
            t('Remove'),
          ),
        ),
      ),
      h(
        'button',
        {
          onclick: async () => {
            const p = await api.pickFolder();
            if (p && !S.settings[k].includes(p)) {
              setSetting(k, [...S.settings[k], p]);
              drawSettings();
            }
          },
        },
        t('Add a folder'),
      ),
    ),
  );
}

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
    text: t('Its original colors, fonts and cards come back. Your other designs do not change.'),
    ok: t('Reset'),
  });
  if (r) applyLook(originalLook(design));
}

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
  return [
    h('h2', {}, 'Steam'),
    S.hasSteamKey
      ? h('p.path', {}, librarySize('steam', t('Key saved. The list arrives at the next scan.')))
      : h(
          'p.path',
          {},
          t('Steam asks for a free key to share your list. Open the page, type “monolith” as the domain name, then copy the key you get.'),
        ),
    S.hasSteamKey
      ? h(
          'div.row',
          {},
          h(
            'button',
            {
              onclick: async () => {
                if (
                  await ask({
                    title: t('Remove the Steam key?'),
                    text: t('Your uninstalled Steam games disappear from Monolith. To revoke the key itself, use the Steam page.'),
                    ok: t('Remove'),
                  })
                ) {
                  await api.removeSteamKey();
                  setTimeout(drawSettings, 120);
                }
              },
            },
            t('Remove key'),
          ),
          h('button.quiet', { onclick: () => api.openSteamKeyPage() }, t('Steam page')),
        )
      : h(
          'form',
          { id: 'steam-form', class: 'paths', onsubmit: save },
          h('button', { type: 'button', onclick: () => api.openSteamKeyPage() }, t('Open the Steam page')),
          input,
          h('button.primary', {}, t('Save')),
        ),
    h(
      'p.path',
      {},
      t(
        'The key stays on this PC, encrypted by Windows. It is only used to read your game list and is never included in an exported backup.',
      ),
    ),
  ];
}

const TABS = {
  design: [
    t('Design'),
    () => [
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
      ),
      h(
        'p.path',
        {},
        t('Each design has its own colors, fonts and cards. Change them in the other tabs: you will find them again when you come back.'),
      ),
      isCustomized(S.settings) &&
        h('div.paths', {}, h('button', { 'data-key': 'reset-design', onclick: resetDesign }, t('Reset this design'))),
    ],
  ],
  theme: [
    t('Colors'),
    () => [
      h(
        'div.themes',
        {},
        Object.entries(THEMES).map(([k, t]) =>
          h(
            'button',
            {
              'data-key': `theme-${k}`,
              'aria-pressed': String(S.settings.theme === k),
              vars: { '--tb': t.bg, '--tt': t.text, '--ts': t.surface, '--ta': t.accent },
              onclick: () => {
                setSetting('colors', {});
                setSetting('theme', k);
                drawSettings();
              },
            },
            h('i'),
            h('span', {}, t.name),
          ),
        ),
      ),
      h('h2', {}, t('Fine-tune')),
      ...[
        ['accent', t('Accent')],
        ['bg', t('Background')],
        ['surface', t('Panels')],
        ['text', t('Text')],
      ].map(([k, n]) =>
        row(
          n,
          h('input', {
            type: 'color',
            value: palette()[k],
            oninput: (e) => setSetting('colors', { ...S.settings.colors, [k]: e.target.value }, false),
          }),
        ),
      ),
      h('h2', {}, t('Typography')),
      h(
        'datalist',
        { id: 'fonts' },
        FONTS.map((f) => h('option', { value: f })),
      ),
      fontRow('titleFont', t('Title font')),
      fontRow('bodyFont', t('Text font')),
      range('uiScale', t('Interface size'), 80, 150, ' %', 5),
    ],
  ],
  grid: [
    t('Grid'),
    () => [
      choice('view', t('View'), { grid: t('Grid'), list: t('List') }),
      choice('ratio', t('Card format'), { portrait: t('Portrait'), landscape: t('Landscape'), square: t('Square') }),
      range('cardWidth', t('Card width'), 90, 380, ' px', 2),
      range('gap', t('Spacing'), 0, 48, ' px'),
      range('radius', t('Corner rounding'), 0, 28, ' px'),
      choice('hover', t('Hover effect'), { lift: t('Lift'), zoom: t('Zoom'), glow: t('Glow'), none: t('None') }),
      toggle('showTitles', t('Show titles')),
      toggle('showSource', t('Show source')),
      toggle('foldersFirst', t('Keep games inside their folders'), t('Otherwise, the library shows them all.')),
    ],
  ],
  background: [
    t('Background'),
    () => [
      h(
        'div.paths',
        {},
        h(
          'button',
          {
            onclick: async () => {
              const p = await api.pickImage();
              if (p) {
                setSetting('background', p);
                drawSettings();
              }
            },
          },
          S.settings.background ? t('Change background image') : t('Choose a background image'),
        ),
        S.settings.background &&
          h(
            'button.quiet',
            {
              onclick: () => {
                setSetting('background', null);
                drawSettings();
              },
            },
            t('Remove image'),
          ),
      ),
      range('bgDim', t('Dimming'), 0, 95, ' %'),
      range('bgBlur', t('Blur'), 0, 40, ' px'),
      toggle('gameBackdrop', t('Selected game as background'), t('Shows the artwork of the open game behind the library.')),
    ],
  ],
  layout: [
    t('Layout'),
    () => [
      choice(
        'sidebar',
        t('Navigation'),
        S.settings.design === 'cinema'
          ? { left: t('Visible'), hidden: t('Hidden|menu') }
          : { left: t('Left'), right: t('Right'), hidden: t('Hidden|menu') },
      ),
      S.settings.design !== 'cinema' && toggle('showHero', t('Last game banner')),
      toggle('showClock', t('Clock')),
      toggle('animations', t('Animations')),
      toggle('startFullscreen', t('Start in full screen'), t('Press F11 to toggle at any time.')),
    ],
  ],
  behavior: [
    t('Behavior'),
    () => [
      choice('onLaunch', t('When a game starts'), {
        minimize: t('Minimize Monolith'),
        tray: t('Hide to the system tray'),
        none: t('Do nothing'),
      }),
      toggle('restoreAfter', t('Come back when the game closes')),
      toggle('closeToTray', t('Keep running after closing'), t('Monolith stays in the Windows system tray.')),
      toggle('autostart', t('Start with Windows')),
      row(
        t('Global shortcut'),
        h('input', { value: S.settings.shortcut, placeholder: t('Click, then type'), readonly: true, onkeydown: shortcutKey }),
        t('Shows Monolith from anywhere. Press Delete to clear.'),
      ),
    ],
  ],
  accounts: [
    t('My games'),
    () => [
      toggle('ownedGames', t('Show my uninstalled games'), t('Games you bought, even if never installed. No password is ever asked for.')),
      h('h2', {}, 'Epic Games'),
      h('p.path', {}, librarySize('epic', t('No library found. Open Epic once, then run a scan again.'))),
      h('h2', {}, 'GOG'),
      h('p.path', {}, librarySize('gog', t('No library found. Open GOG Galaxy once, then run a scan again.'))),
      ...steamBlock(),
    ],
  ],
  scan: [
    t('Scan'),
    () => [
      h(
        'p.path',
        {},
        S.lastScan
          ? t('Last scan: {date}', { date: new Date(S.lastScan).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' }) })
          : t('No scan yet.'),
      ),
      toggle('scanOnStart', t('Scan at startup')),
      toggle('removable', t('Include removable drives')),
      toggle(
        'onlineArt',
        t('Look up images and info online'),
        t('Sends the name or ID of your games to Steam, Epic and GOG to get images, genre, release date and score.'),
      ),
      h(
        'button',
        {
          onclick: () => {
            api.fetchArt();
            toast(t('Looking for missing covers.'));
          },
        },
        t('Look for covers again'),
      ),
      pathList('scanPaths', t('Folders to scan'), t('Empty: all drives.')),
      pathList('excluded', t('Folders to ignore'), t('Their content never appears.')),
    ],
  ],
  language: [t('Language'), () => [languageButtons(), h('p.path', {}, t('The change is immediate. Your games and settings are kept.'))]],
  updates: [t('Updates'), updateSettings],
  advanced: [
    t('Advanced'),
    () => [
      h(
        'label',
        {},
        h('b', {}, t('Custom CSS')),
        h('p.path', {}, t('Changes any element. Example: .card .name { text-align: center }')),
        h('textarea#css', {
          id: 'css',
          value: S.settings.customCss,
          spellcheck: 'false',
          oninput: (e) => setSetting('customCss', e.target.value, false),
        }),
      ),
      h('h2', {}, t('Backup')),
      h(
        'div.paths',
        {},
        h(
          'button',
          {
            onclick: async () => {
              if (await api.exportData()) toast(t('Backup exported.'));
            },
          },
          t('Export my settings and folders'),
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
          t('Import a backup'),
        ),
      ),
      h('h2', {}, t('Setup guide')),
      h('div.paths', {}, h('button', { onclick: () => openSetup() }, t('Run the setup guide again'))),
      h('p.path', {}, `Monolith ${S.version}`),
    ],
  ],
};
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
function drawSettings() {
  const d = $('#settings'),
    top = $('.pane', d)?.scrollTop || 0;
  d.replaceChildren(
    h(
      'header',
      {},
      h('h1', {}, t('Settings')),
      iconButton('close', t('Close'), () => d.close()),
    ),
    h(
      'div.tabs',
      { role: 'tablist' },
      Object.entries(TABS).map(([k, [n]]) =>
        h(
          'button',
          {
            role: 'tab',
            'aria-selected': String(ui.tab === k),
            onclick: () => {
              ui.tab = k;
              drawSettings();
              $('.pane', d).scrollTop = 0;
            },
          },
          n,
        ),
      ),
    ),
    h('div.pane', {}, ...TABS[ui.tab][1]().filter(Boolean)),
  );
  $('.pane', d).scrollTop = top;
  if (setupOpen()) keepFocus($('#setup'), drawSetup);
}

// ---------- Clavier et manette ----------

function moveFocus(dx, dy) {
  if (updateOpen()) return;
  if (setupOpen()) {
    const b = $$('button, input, select', $('#setup')).filter((x) => x.offsetParent);
    return b[Math.max(0, Math.min(b.length - 1, b.indexOf(document.activeElement) + (dx || dy)))]?.focus();
  }
  // Fenêtre ouverte : on se déplace dans ses boutons, pas dans les jeux derrière.
  if (isGalerie() && ui.sheet) {
    const b = $$('button, summary', $('#detail')).filter((x) => x.offsetParent),
      i = b.indexOf(document.activeElement);
    return b[i < 0 ? Math.min(1, b.length - 1) : Math.max(0, Math.min(b.length - 1, i + (dx || dy)))]?.focus();
  }
  const cells = $$('.folder, .card', $('#main'));
  if (!cells.length) return;
  const cur = cells.indexOf(document.activeElement);
  if (cur < 0) return cells[0].focus();
  if (dx) return cells[Math.max(0, Math.min(cells.length - 1, cur + dx))].focus();
  const a = cells[cur].getBoundingClientRect(),
    cx = a.left + a.width / 2;
  const rows = cells.map((c) => ({ c, r: c.getBoundingClientRect() })).filter(({ r }) => (dy > 0 ? r.top > a.top + 8 : r.top < a.top - 8));
  rows
    .sort((p, q) => dy * (p.r.top - q.r.top) || Math.abs(p.r.left + p.r.width / 2 - cx) - Math.abs(q.r.left + q.r.width / 2 - cx))[0]
    ?.c.focus();
}
function back() {
  if (updateOpen()) return;
  if (closeSortPanel()) return;
  if (!$('#menu').hidden) $('#menu').hidden = true;
  else if ($('dialog[open]')) $('dialog[open]').close();
  else if (ui.selected.size) {
    ui.selected.clear();
    renderNow();
  } else if (ui.sheet) closeSheet();
  else if (ui.q || ui.nav !== 'library') go('library');
}
addEventListener('keydown', (e) => {
  if (updateOpen()) return;
  if (e.ctrlKey && e.key.toLowerCase() === 'f' && !setupOpen()) {
    e.preventDefault();
    return $('#search').focus();
  }
  if ($('dialog[open]') || setupOpen()) return;
  if (e.key === 'Escape') {
    document.activeElement?.blur();
    return back();
  }
  if (!$('#menu').hidden && /^Arrow(Up|Down)$/.test(e.key)) {
    e.preventDefault();
    const b = $$('button', $('#menu'));
    return b[(b.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length].focus();
  }
  if (e.target.matches('input, textarea, select')) {
    if (e.target.id === 'search' && ['ArrowDown', 'Enter'].includes(e.key)) {
      e.preventDefault();
      moveFocus(1, 0);
    }
    return;
  }
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (dir) {
    e.preventDefault();
    return moveFocus(...dir);
  }
  const id = document.activeElement?.dataset?.id;
  if (id && e.target === document.activeElement) {
    if (e.key === 'Enter') launch(id);
    if (e.key === ' ') {
      e.preventDefault();
      openDetail(id);
    }
  }
});
let padBefore = [],
  padAt = 0;
function pollPad() {
  const p = document.hasFocus() && [...navigator.getGamepads()].find(Boolean);
  if (p) {
    const b = p.buttons.map((x) => x.pressed),
      hit = (i) => b[i] && !padBefore[i],
      now = performance.now();
    const dx = b[14] || p.axes[0] < -0.6 ? -1 : b[15] || p.axes[0] > 0.6 ? 1 : 0,
      dy = b[12] || p.axes[1] < -0.6 ? -1 : b[13] || p.axes[1] > 0.6 ? 1 : 0;
    if ((dx || dy) && now - padAt > 190) {
      padAt = now;
      moveFocus(dx, dx ? 0 : dy);
    }
    const el = document.activeElement,
      id = el?.dataset?.id;
    if (hit(0)) id ? launch(id) : el?.click();
    if (hit(1)) back();
    if (hit(2) && id) openDetail(id);
    if (hit(3) && id) api.edit([id], { favorite: byId(id).favorite ? null : true });
    padBefore = b;
  }
  requestAnimationFrame(pollPad);
}
addEventListener('gamepadconnected', () => {
  toast(t('Controller ready. A: play, X: details, Y: favorite, B: back.'));
  if (!padAt) {
    padAt = 1;
    pollPad();
  }
});

// ---------- Glisser-déposer depuis Windows ----------

// Seuls les vrais fichiers venus de Windows comptent, pas les jeux qu'on déplace dans Monolith.
const isFiles = (e) =>
  !updateOpen() && !setupOpen() && e.dataTransfer?.types.includes('Files') && !e.dataTransfer.types.includes('monolith');
let zoneTimer;
const hideZone = () => {
  clearTimeout(zoneTimer);
  $('#dropzone').hidden = true;
};
addEventListener('dragover', (e) => {
  if (!isFiles(e)) return;
  e.preventDefault();
  $('#dropzone').hidden = false;
  // « dragover » se répète tant qu'on survole : s'il s'arrête, le glisser est fini, quoi qu'il arrive.
  clearTimeout(zoneTimer);
  zoneTimer = setTimeout(hideZone, 700);
});
addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) hideZone();
});
for (const type of ['drop', 'dragend']) addEventListener(type, hideZone, true);
addEventListener('drop', async (e) => {
  if (!isFiles(e)) return;
  e.preventDefault();
  added(
    await api.addPaths([...e.dataTransfer.files].map(api.pathOf).filter(Boolean), ui.nav.startsWith('folder:') ? ui.nav.slice(7) : null),
  );
});

// ---------- Démarrage ----------

let found = 0;
const scanText = (t) => {
  $('#scanbar').hidden = !t;
  if (t) $('#scanbar span').textContent = t;
};
api.on((e) => {
  if (e.type === 'state') {
    const local = { ...pending };
    S = e.state;
    cache = null;
    Object.assign(S.settings, local);
    applySettings();
    render();
  }
  if (e.type === 'update') {
    S.update = e.update;
    showUpdate();
  }
  if (e.type === 'art') {
    const g = [...S.games, ...S.manual, ...S.owned].find((x) => x.id === e.id);
    if (g) {
      g.art = e.art;
      render();
    }
  }
  if (e.type === 'scan-start') {
    found = 0;
    S.scanning = true;
    scanText(t('Reading installed launchers…'));
    render();
  }
  if (e.type === 'game') {
    found++;
    scanText(`${t('{n} games found.', { n: found })} ${t('Latest: {game}', { game: e.game.title })}`);
  }
  if (e.type === 'progress')
    scanText(`${t('{n} games found.', { n: found })} ${t('{n} folders checked: {folder}', { n: e.count, folder: e.dir })}`);
  if (e.type === 'scan-done') {
    scanText(null);
    if (setupOpen()) setTimeout(() => keepFocus($('#setup'), drawSetup), 150);
    if (e.cancelled) toast(t('Scan stopped. Games already known are kept.'));
    else if (e.first) toast(t('{n} games found in {seconds} s.', { n: e.total, seconds: Math.round(e.ms / 1000) }));
    else if (e.added) toast(t('{n} new games found.', { n: e.added }));
    for (const x of e.errors) toast(x);
  }
  if (e.type === 'uninstalled') {
    if (ui.detail === e.id) closeSheet();
    toast(t('{game} was uninstalled.', { game: e.title }));
  }
  if (e.type === 'scan-error') {
    scanText(null);
    toast(t('The scan failed: {reason}', { reason: e.message }));
  }
  if (e.type === 'ended' && e.failed) {
    const g = byId(e.id);
    if (g)
      toast(
        [
          t('{game} closed right away or did not start.', { game: g.title }),
          e.canFallback && t('It may need {launcher}.', { launcher: SOURCES[g.source] }),
        ]
          .filter(Boolean)
          .join(' '),
        e.canFallback
          ? { label: t('Launch with {launcher}', { launcher: SOURCES[g.source] }), run: () => launch(e.id, 'launcher') }
          : {
              label: t('See its settings'),
              run: () => {
                ui.open.add(t('Launch'));
                openDetail(e.id);
              },
            },
      );
  }
});
for (const b of $$('[data-icon]')) b.append(icon(b.dataset.icon), h('span.label', {}, b.title));
$('#sidebar').addEventListener(
  'wheel',
  (e) => {
    if (isCinema()) $('#sidebar').scrollLeft += e.deltaY;
  },
  { passive: true },
);
$('#shade').addEventListener('click', () => closeSheet());
$('#search').addEventListener('input', (e) => {
  ui.q = e.target.value.trim();
  if (isGalerie()) {
    ui.detail = null;
    ui.sheet = false;
  }
  render();
});
$('#main').addEventListener('scroll', layoutSpot, { passive: true });
addEventListener('resize', () => {
  fitCards();
  layoutSpot();
});
$('#btn-add').addEventListener('click', addMenu);
$('#btn-scan').addEventListener('click', () => api.scan());
$('#btn-settings').addEventListener('click', () => {
  drawSettings();
  $('#settings').showModal();
});
$('#settings').addEventListener('click', (e) => {
  if (e.target.id === 'settings' && e.offsetX < 0) e.target.close();
});
$('#scan-cancel').addEventListener('click', () => api.cancelScan());
for (const b of $$('[data-win]')) b.addEventListener('click', () => api.window(b.dataset.win));
addEventListener('click', () => {
  $('#menu').hidden = true;
  closeSortPanel();
});
const tick = () => {
  $('#clock').textContent = new Date().toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
};
tick();
setInterval(tick, 5000);
api.state().then((s) => {
  S = s;
  applySettings();
  renderNow();
  showUpdate();
  if (S.justUpdated && !resume.colors) toast(t('Monolith was updated to version {version}.', { version: S.version }));
  // Retour d'un changement de langue : on rouvre ce qui l'était.
  if (resume.nav && resume.nav !== ui.nav) go(resume.nav);
  if (!S.settings.setupDone || Number.isInteger(resume.step)) openSetup(resume.step || 0);
  else if (resume.tab) {
    ui.tab = resume.tab;
    drawSettings();
    $('#settings').showModal();
  }
  if (resume.colors) busy(t('Changing the language…'), () => {});
});
