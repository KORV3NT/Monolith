'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { applyLauncher, parseVdf, epicSessions, rockstarSessions } = require('../src/main/history');

test('lit les blocs Steam, même imbriqués', () => {
  const v = parseVdf('"Root" { "apps" { "10" { "cloud" { "x" "1" } "Playtime" "42" } } }');
  assert.equal(v.root.apps['10'].playtime, '42');
});
test('une partie déjà comptée par le lanceur n’est pas ajoutée deux fois', () => {
  const s = applyLauncher({ pending: [600] }, { seconds: 6000, last: 1 });
  assert.deepEqual(s.pending, []); // premier import : le total du lanceur fait foi
  s.pending.push(3600);
  applyLauncher(s, { seconds: 6000, last: 1 });
  assert.deepEqual(s.pending, [3600]); // le lanceur ne l'a pas (encore) vue
  applyLauncher(s, { seconds: 9600, last: 2 });
  assert.deepEqual(s.pending, []); // il l'a comptée : on retire la nôtre
});
test('retrouve les sessions Rockstar', () => {
  const l = (t, m) => `[2030-01-15 ${t}.100] [DISPLAY] [Main ] [gamelaunch] ${m}`;
  const log = [l('09:59:50', 'Begin game launch: gta5'), l('09:59:50', 'Path: C:\\Games\\GTAV'), l('10:00:00', ' Path: C:\\Games\\GTAV\\GTA5_BE.exe'), l('10:00:00', 'Phase Two: Launch Executable'), l('11:00:00', 'Phase Five: Game End'), l('11:00:00', 'Game exited with code 0x0 (0)')].join('\r\n');
  assert.deepEqual(rockstarSessions(log, true), { 'c:\\games\\gtav': { '2030-01-15T10:00:00': 3600 } });
});
test('retrouve les sessions Epic, y compris interrompues', () => {
  const log = ['[2030.01.15-12.00.00:001][  1]LogPortalPublishTime: Started tracking playtime for a:b:Sugar', '[2030.01.15-13.00.00:001][  1]LogPortalPublishTime: Stopped tracking playtime for a:b:Sugar',
    '[2030.01.15-14.00.00:001][  1]LogPortalPublishTime: Started tracking playtime for a:b:Sugar', '[2030.01.15-14.30.00:001][  1]LogHttp: fin'].join('\n');
  assert.deepEqual(Object.values(epicSessions(log, true)['epic-Sugar']), [3600, 1800]);
  assert.deepEqual(Object.values(epicSessions(log, false)['epic-Sugar']), [3600]);
});
