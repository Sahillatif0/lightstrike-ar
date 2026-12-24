import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WEAPONS,
  getWeapon,
  computeHitDirectionDeg,
  getKillStreakBanner,
} from '../shared/weapons.js';

test('getWeapon returns valid configs for rifle, sniper, and shotgun with fallback', () => {
  assert.equal(getWeapon('rifle').maxAmmo, 24);
  assert.equal(getWeapon('sniper').scopeZoom, 2.75);
  assert.equal(getWeapon('shotgun').pellets, 3);
  assert.equal(getWeapon('unknown').id, 'rifle');
  assert.ok(WEAPONS.sniper.headDamage > WEAPONS.rifle.headDamage);
});

test('computeHitDirectionDeg computes accurate relative directional damage angles', () => {
  // Victim facing North (0), shooter aiming South (180) -> hit comes from Front (0 deg)
  assert.equal(computeHitDirectionDeg(0, 180), 0);
  // Victim facing North (0), shooter aiming North (0) -> hit comes from Behind (180 deg)
  assert.equal(computeHitDirectionDeg(0, 0), 180);
  // Victim facing North (0), shooter aiming West (270) -> hit comes from Right/East (90 deg)
  assert.equal(computeHitDirectionDeg(0, 270), 90);
  // Victim facing North (0), shooter aiming East (90) -> hit comes from Left/West (270 deg)
  assert.equal(computeHitDirectionDeg(0, 90), 270);
});

test('getKillStreakBanner returns escalating PUBG streak titles', () => {
  assert.equal(getKillStreakBanner(1), null);
  assert.equal(getKillStreakBanner(2).title, 'DOUBLE KILL!');
  assert.equal(getKillStreakBanner(3).title, 'TRIPLE KILL!');
  assert.equal(getKillStreakBanner(5).title, 'UNSTOPPABLE!');
});
