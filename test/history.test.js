'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { applyLauncher, parseVdf, epicSessions, epicV2Sessions, rockstarSessions } = require('../src/main/history');

test('lit les blocs Steam, même imbriqués', () => {
  const v = parseVdf('"Root" { "apps" { "10" { "cloud" { "x" "1" } "Playtime" "42" } } }');
  assert.equal(v.root.apps['10'].playtime, '42');
});
test('une partie n’est comptée qu’une fois, quel que soit l’ordre', () => {
  const s = { launcher: { seconds: 6000, last: 1 }, pending: [{ s: 3600, base: 6000 }] };
  applyLauncher(s, { seconds: 6000, last: 1 });
  assert.equal(s.pending.length, 1); // le lanceur ne l'a pas (encore) vue
  applyLauncher(s, { seconds: 9600, last: 2 });
  assert.equal(s.pending.length, 0);
  // Le lanceur a noté la partie AVANT que Monolith ne la termine.
  s.pending.push({ s: 55, base: 9600 });
  applyLauncher(s, { seconds: 9600, last: 2 });
  assert.equal(s.pending.length, 1);
  applyLauncher(s, { seconds: 9639, last: 3 });
  assert.equal(s.pending.length, 0);
  s.pending.push({ s: 40, base: 9600 });
  applyLauncher(s, { seconds: 9639, last: 3 });
  assert.equal(s.pending.length, 0);
});
test('deux parties, une seule vue par le lanceur', () => {
  const s = {
    launcher: { seconds: 100, last: 1 },
    pending: [
      { s: 50, base: 100 },
      { s: 50, base: 100 },
    ],
  };
  applyLauncher(s, { seconds: 150, last: 2 });
  assert.deepEqual(s.pending, [{ s: 50, base: 150 }]);
});
test('corrige les doublons enregistrés par l’ancienne version', () => {
  assert.deepEqual(applyLauncher({ launcher: { seconds: 5000 }, pending: [55] }, { seconds: 5000, last: 1 }).pending, []);
});
test('retrouve les sessions du nouveau launcher Epic', () => {
  const l = (t, m) => `2030-01-15T${t}.000000Z  INFO eglv2_lib: src\\x.rs:1: ${m}`;
  const log = [
    l('10:00:00', 'Spawning game process category=Launch.GameSpawning app_id=a:b:Sugar file_path=x'),
    l('11:00:00', 'Game session ended category=Launch.SessionEnded app_id=a:b:Sugar result=unobservable duration_ms=3600000'),
    l('20:00:00', 'Spawning game process category=Launch.GameSpawning app_id=a:b:Sugar file_path=x'),
    l('20:10:00', 'fin'),
  ].join('\n');
  assert.deepEqual(Object.values(epicV2Sessions(log, true)['epic-Sugar']), [3600, 600]);
  assert.deepEqual(epicV2Sessions(log, false), { 'epic-Sugar': { '2030.01.15-10.00.00': 3600 } });
});
test('retrouve les sessions Rockstar', () => {
  const l = (t, m) => `[2030-01-15 ${t}.100] [DISPLAY] [Main ] [gamelaunch] ${m}`;
  const log = [
    l('09:59:50', 'Begin game launch: gta5'),
    l('09:59:50', 'Path: C:\\Games\\GTAV'),
    l('10:00:00', ' Path: C:\\Games\\GTAV\\GTA5_BE.exe'),
    l('10:00:00', 'Phase Two: Launch Executable'),
    l('11:00:00', 'Phase Five: Game End'),
    l('11:00:00', 'Game exited with code 0x0 (0)'),
  ].join('\r\n');
  assert.deepEqual(rockstarSessions(log, true), { 'c:\\games\\gtav': { '2030-01-15T10:00:00': 3600 } });
});
test('retrouve les sessions Epic, y compris interrompues', () => {
  const log = [
    '[2030.01.15-12.00.00:001][  1]LogPortalPublishTime: Started tracking playtime for a:b:Sugar',
    '[2030.01.15-13.00.00:001][  1]LogPortalPublishTime: Stopped tracking playtime for a:b:Sugar',
    '[2030.01.15-14.00.00:001][  1]LogPortalPublishTime: Started tracking playtime for a:b:Sugar',
    '[2030.01.15-14.30.00:001][  1]LogHttp: fin',
  ].join('\n');
  assert.deepEqual(Object.values(epicSessions(log, true)['epic-Sugar']), [3600, 1800]);
  assert.deepEqual(Object.values(epicSessions(log, false)['epic-Sugar']), [3600]);
});
