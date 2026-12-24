import test from 'node:test';
import assert from 'node:assert/strict';
import { rankPlayers } from '../shared/leaderboard.js';

test('rankPlayers orders by kills, then headshots, then fewer deaths, then damage', () => {
  const players = [
    { id: 'p1', name: 'Sam', kills: 3, deaths: 2, headshots: 1, damageDealt: 325, score: 450 },
    { id: 'p2', name: 'Alex', kills: 3, deaths: 1, headshots: 2, damageDealt: 300, score: 490 },
    { id: 'p3', name: 'Ghost', kills: 5, deaths: 0, headshots: 3, damageDealt: 500, score: 700 },
    { id: 'p4', name: 'Nova', kills: 3, deaths: 1, headshots: 1, damageDealt: 350, score: 440 },
  ];

  const ranked = rankPlayers(players);
  assert.deepEqual(ranked.map((p) => p.name), ['Ghost', 'Alex', 'Nova', 'Sam']);
  assert.deepEqual(ranked.map((p) => p.rank), [1, 2, 3, 4]);
  assert.equal(ranked[0].kd, '5.0');
  assert.equal(ranked[3].kd, '1.50');
});
