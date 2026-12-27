'use strict';
// Mini-lecteur : un encadré dans la barre du haut, et un panneau plus complet au clic.
// Il commande la musique ouverte sur le PC par l'intermédiaire de Windows ; sans musique, il n'apparaît pas.

const PLAYERS = [
  [/spotify/i, 'Spotify'],
  [/deezer/i, 'Deezer'],
  [/tidal/i, 'TIDAL'],
  [/itunes|applemusic/i, 'Apple Music'],
  [/vlc/i, 'VLC'],
  [/msedge|microsoftedge/i, 'Edge'],
  [/chrome/i, 'Chrome'],
  [/opera/i, 'Opera'],
  [/brave/i, 'Brave'],
  [/firefox|308046B0AF4A39CB/i, 'Firefox'],
];
let playing = { music: null, art: null };
let seeking = false;

const clockTime = (s) => {
  const n = Math.max(0, Math.floor(s)),
    h = Math.floor(n / 3600),
    two = (x) => String(x).padStart(2, '0');
  return `${h ? `${h}:${two(Math.floor(n / 60) % 60)}` : Math.floor(n / 60)}:${two(n % 60)}`;
};
// Windows ne donne la position que lorsqu'elle saute : entre-temps, elle avance ici.
function songPosition({ position, at, length, playing: on }, now = Date.now()) {
  const p = position + (on ? (now - at) / 1000 : 0);
  return Math.max(0, length ? Math.min(length, p) : p);
}

function songCover({ music, art }) {
  if (!art) return h('span.cover', {}, icon('music'));
  // Spotify ajoute son logo sous la pochette : on ne montre que l'image de l'album.
  const crop = (e) => /spotify/i.test(music.app) && e.target.naturalWidth === 300 && e.target.naturalHeight === 300;
  return h(
    'span.cover',
    {},
    h('img', { src: art, alt: '', draggable: false, onload: (e) => e.target.classList.toggle('framed-art', crop(e)) }),
  );
}
const songButton = (name, label, action, allowed, extra = {}) =>
  iconButton(name, label, action, { 'data-key': `m-${name === 'pause' ? 'play' : name}`, disabled: !allowed, ...extra });
const mainButtons = ({ playing: on, can }) => [
  songButton('previous', t('Previous track'), () => api.musicDo('prev'), can.prev),
  songButton(on ? 'pause' : 'play', on ? t('Pause') : t('Play|music'), () => api.musicDo('toggle'), can.toggle, { cls: '.toggle' }),
  songButton('next', t('Next track'), () => api.musicDo('next'), can.next),
];

function drawMusic() {
  const box = $('#music'),
    { music } = playing;
  box.hidden = !music || !S?.settings.music;
  if (box.hidden) {
    closeMusic();
    return box.replaceChildren();
  }
  const text = [music.title, music.artist].filter(Boolean).join(' · ');
  keepFocus(box, () =>
    box.replaceChildren(
      h(
        'button.song',
        {
          'data-key': 'm-open',
          title: text,
          'aria-label': t('Now playing: {song}', { song: text }),
          'aria-haspopup': 'dialog',
          'aria-expanded': String(!$('#music-panel').hidden),
          onclick: toggleMusic,
        },
        songCover(playing),
        h('span.words', {}, h('b', {}, music.title), music.artist && h('small', {}, music.artist)),
      ),
      ...mainButtons(music),
      h('i.elapsed', { 'aria-hidden': 'true' }),
    ),
  );
  if (!$('#music-panel').hidden) drawMusicPanel();
  tickMusic();
}

const NEXT_REPEAT = { None: 'List', List: 'Track', Track: 'None' };
function drawMusicPanel() {
  const { music } = playing,
    { can, repeat, shuffle } = music,
    player = PLAYERS.find(([re]) => re.test(music.app))?.[1];
  const repeatLabel = { None: t('Repeat: off'), List: t('Repeat: all'), Track: t('Repeat: this track') }[repeat] || t('Repeat: off');
  keepFocus($('#music-panel'), () =>
    $('#music-panel').replaceChildren(
      songCover(playing),
      h(
        'div.words',
        {},
        h('b', {}, music.title),
        music.artist && h('span', {}, music.artist),
        h('small', {}, [music.album !== music.title && music.album, player].filter(Boolean).join(' · ')),
      ),
      music.length > 0 &&
        h(
          'div.time',
          {},
          h('input', {
            type: 'range',
            'data-key': 'm-seek',
            'aria-label': t('Position in the track'),
            min: 0,
            max: music.length,
            step: 1,
            disabled: !can.seek,
            oninput: (e) => {
              seeking = true;
              showTime(Number(e.target.value));
            },
            onchange: (e) => {
              seeking = false;
              const to = Number(e.target.value);
              Object.assign(music, { position: to, at: Date.now() });
              api.musicDo('seek', to);
            },
          }),
          h('small.now', {}),
          h('small.end', {}, clockTime(music.length)),
        ),
      h(
        'div.controls',
        {},
        songButton('shuffle', t('Shuffle'), () => api.musicDo('shuffle', !shuffle), can.shuffle, { 'aria-pressed': String(!!shuffle) }),
        ...mainButtons(music),
        songButton(
          repeat === 'Track' ? 'repeatOne' : 'repeat',
          repeatLabel,
          () => api.musicDo('repeat', NEXT_REPEAT[repeat] || 'List'),
          can.repeat,
          { 'data-key': 'm-repeat', 'aria-pressed': String(repeat === 'List' || repeat === 'Track') },
        ),
      ),
    ),
  );
}

const showTime = (p) => {
  const now = $('#music-panel .now');
  if (now) now.textContent = clockTime(p);
};
function tickMusic() {
  const { music } = playing;
  if (!music || $('#music').hidden) return;
  const p = songPosition(music);
  $('#music .elapsed').style.setProperty('--p', music.length ? p / music.length : 0);
  if ($('#music-panel').hidden || seeking) return;
  showTime(p);
  const bar = $('#music-panel input');
  if (bar) bar.value = p;
}

function closeMusic() {
  const box = $('#music-panel');
  if (box.hidden) return false;
  box.hidden = true;
  seeking = false;
  $('#music .song')?.setAttribute('aria-expanded', 'false');
  return true;
}
function toggleMusic(e) {
  e.stopPropagation();
  $('#menu').hidden = true;
  closeSortPanel();
  if (closeMusic()) return;
  const box = $('#music-panel');
  drawMusicPanel();
  box.hidden = false;
  $('#music .song').setAttribute('aria-expanded', 'true');
  placeMusic();
  tickMusic();
}
function placeMusic() {
  const box = $('#music-panel');
  if (box.hidden) return;
  const r = $('#music').getBoundingClientRect();
  box.style.left = `${Math.max(8, Math.min(r.left, innerWidth - box.offsetWidth - 8))}px`;
  box.style.top = `${r.bottom + 10}px`;
}

function setupMusic() {
  $('#music-panel').addEventListener('click', (e) => e.stopPropagation());
  addEventListener('resize', placeMusic);
  setInterval(() => document.hidden || tickMusic(), 500);
  api.music().then(updateMusic);
}
function updateMusic(next) {
  playing = next;
  drawMusic();
}
