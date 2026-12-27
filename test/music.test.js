'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('node:events');
const { Music, artUrl, commandLine } = require('../src/main/music');

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0]).toString('base64');
const song = (title) => ({
  type: 'music',
  app: 'Lecteur.exe',
  title,
  artist: 'Artiste',
  album: 'Album',
  playing: true,
  position: 3,
  length: 60,
});

// Faux PowerShell : ses réponses sont écrites à la main, et les commandes reçues sont gardées.
function setup() {
  const children = [],
    seen = [];
  const run = () => {
    const child = new EventEmitter();
    child.sent = '';
    child.stdout = Object.assign(new EventEmitter(), { setEncoding() {} });
    child.stdin = Object.assign(new EventEmitter(), {
      write: (t) => (child.sent += t),
      end: () => (child.closed = true),
    });
    child.kill = () => {};
    child.say = (...lines) => child.stdout.emit('data', lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
    children.push(child);
    return child;
  };
  const music = new Music(({ music: m, art }) => seen.push([m?.title ?? null, !!art]), run);
  return { music, children, seen };
}

test('n’accepte que les commandes prévues', () => {
  assert.equal(commandLine('toggle'), 'toggle');
  assert.equal(commandLine('seek', 42.25), 'seek 42.3');
  assert.equal(commandLine('shuffle', true), 'shuffle true');
  assert.equal(commandLine('shuffle', 'x\nnext'), 'shuffle false');
  assert.equal(commandLine('repeat', 'Track'), 'repeat Track');
  for (const [name, value] of [
    ['exit'],
    ['seek', NaN],
    ['seek', -1],
    ['seek', '1'],
    ['repeat', 'Track\nnext'],
    ['toggle\nnext'],
    [undefined],
  ])
    assert.equal(commandLine(name, value), null);
});

test('reconnaît une image à son contenu', () => {
  assert.equal(artUrl(PNG), `data:image/png;base64,${PNG}`);
  assert.equal(artUrl(Buffer.from('<svg onload="x">').toString('base64')), null);
  assert.equal(artUrl(''), null);
});

test('suit le morceau, et retire la pochette du précédent', () => {
  const { music, children, seen } = setup();
  music.start();
  music.start();
  assert.equal(children.length, 1);
  children[0].say(song('Un'), { type: 'art', data: PNG }, song('Un'), song('Deux'), { type: 'none' });
  assert.deepEqual(seen, [
    ['Un', false],
    ['Un', true],
    ['Un', true],
    ['Deux', false],
    [null, false],
  ]);
});

test('lit une réponse reçue en plusieurs morceaux, et ignore ce qui est illisible', () => {
  const { music, children, seen } = setup();
  music.start();
  const text = `${JSON.stringify(song('Été'))}\r\n`;
  children[0].stdout.emit('data', `pas du json\n${text.slice(0, 20)}`);
  assert.deepEqual(seen, []);
  children[0].stdout.emit('data', text.slice(20));
  assert.deepEqual(seen, [['Été', false]]);
});

test('à l’arrêt : ferme le programme, garde le dernier morceau et n’envoie plus rien', () => {
  const { music, children, seen } = setup();
  music.start();
  children[0].say(song('Un'));
  music.send('next');
  music.stop();
  music.send('next');
  children[0].say(song('Trop tard'));
  children[0].emit('exit', 0);
  assert.equal(children[0].sent, 'next\n');
  assert.equal(children[0].closed, true);
  assert.equal(music.current.music.title, 'Un');
  assert.equal(seen.length, 1);
  music.start();
  assert.equal(children.length, 2);
  music.stop();
});

test('un Windows trop ancien n’est pas sollicité à nouveau', () => {
  const { music, children, seen } = setup();
  music.start();
  children[0].emit('exit', 3);
  music.start();
  assert.equal(children.length, 1);
  assert.deepEqual(seen, [[null, false]]);
});
