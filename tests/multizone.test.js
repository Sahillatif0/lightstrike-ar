import test from 'node:test';
import assert from 'node:assert/strict';
import {
  rgbToHsv,
  hsvDistance,
  zoneColorDistance,
  computeMultiZoneDistance,
  angularDiffDeg,
  oppositeHeadingPenalty,
  matchTargetPlayer,
} from '../shared/color-math.js';

test('rgbToHsv converts primary and achromatic colors accurately', () => {
  const red = rgbToHsv(255, 0, 0);
  assert.equal(Math.round(red.h), 0);
  assert.equal(red.s, 1);
  assert.equal(red.v, 1);

  const blue = rgbToHsv(0, 0, 255);
  assert.equal(Math.round(blue.h), 240);

  const black = rgbToHsv(0, 0, 0);
  assert.equal(black.s, 0);
  assert.equal(black.v, 0);
});

test('zoneColorDistance handles lighting shifts on the same shirt color better than different hues', () => {
  const brightRed = [220, 45, 45];
  const shadowedRed = [145, 30, 30]; // same shirt in indoor shadow
  const blueShirt = [40, 90, 210];

  const dSameLightingShift = zoneColorDistance(brightRed, shadowedRed);
  const dDifferentColor = zoneColorDistance(brightRed, blueShirt);

  assert.ok(
    dSameLightingShift < dDifferentColor * 0.5,
    `Expected shadowed red (${dSameLightingShift.toFixed(3)}) << blue (${dDifferentColor.toFixed(3)})`
  );
});

test('zoneColorDistance cleanly separates black vs white achromatic clothing', () => {
  const black = [20, 20, 22];
  const darkCharcoal = [35, 35, 38];
  const white = [238, 238, 240];

  assert.ok(zoneColorDistance(black, darkCharcoal) < 0.12);
  assert.ok(zoneColorDistance(black, white) > 0.55);
});

test('matchTargetPlayer distinguishes two players wearing the exact same shirt using pants and head zones', () => {
  const sameBlackShirt = [24, 24, 28];

  const alex = {
    id: 'p2',
    name: 'Alex',
    signature: {
      head: [165, 120, 75],   // lighter hair/cap
      shirt: sameBlackShirt,
      pants: [205, 185, 140], // khaki pants
      aspectRatio: 0.44,
    },
    headingDeg: 90,
  };

  const sam = {
    id: 'p3',
    name: 'Sam',
    signature: {
      head: [28, 26, 25],     // dark hair
      shirt: sameBlackShirt,
      pants: [35, 65, 130],   // blue jeans
      aspectRatio: 0.46,
    },
    headingDeg: 90,
  };

  // Shot hits Sam (same black shirt, slightly shadowed, blue jeans + dark hair)
  const shotAtSam = {
    head: [32, 30, 30],
    shirt: [30, 30, 34],
    pants: [42, 74, 142],
    aspectRatio: 0.45,
  };

  const res = matchTargetPlayer(shotAtSam, 0, [alex, sam]);
  assert.equal(res.target.id, 'p3');
  assert.equal(res.reason, 'pants+head');
  assert.ok(res.confidence > 0.65);
});

test('matchTargetPlayer uses opposite-facing compass tie-breaker when two players wear identical full outfits', () => {
  const identicalOutfit = {
    head: [30, 28, 28],
    shirt: [25, 25, 28],
    pants: [40, 60, 110],
    aspectRatio: 0.45,
  };

  const alexFacingShooter = {
    id: 'p2',
    name: 'Alex',
    signature: identicalOutfit,
    headingDeg: 185, // Facing South toward shooter who aims North (0 deg)
  };

  const samFacingSideways = {
    id: 'p3',
    name: 'Sam',
    signature: identicalOutfit,
    headingDeg: 85, // Facing East
  };

  const res = matchTargetPlayer(identicalOutfit, 2, [samFacingSideways, alexFacingShooter]);
  assert.equal(res.target.id, 'p2');
  assert.equal(res.reason, 'compass-tiebreak');
  assert.ok(oppositeHeadingPenalty(0, 180) < 0.01);
  assert.equal(angularDiffDeg(355, 5), 10);
});

test('matchTargetPlayer short-circuits to 1v1 when only one opponent is alive', () => {
  const onlyEnemy = { id: 'p2', name: 'Alex', signature: null, headingDeg: null };
  const res = matchTargetPlayer(null, null, [onlyEnemy]);
  assert.equal(res.target.id, 'p2');
  assert.equal(res.confidence, 1);
  assert.equal(res.reason, '1v1');
});

test('matchTargetPlayer rejects unrelated bystanders wearing completely different colors', () => {
  const friendInBlack = {
    id: 'p2',
    name: 'Alex',
    signature: { head: [25, 22, 22], shirt: [20, 20, 24], pants: [30, 40, 75] },
    headingDeg: 180,
  };
  const bystanderInBrightYellow = {
    head: [230, 210, 170],
    shirt: [245, 230, 35],
    pants: [240, 240, 240],
  };

  const res = matchTargetPlayer(bystanderInBrightYellow, 0, [friendInBlack]);
  assert.equal(res.rejected, true);
  assert.equal(res.target, null);
  assert.equal(res.reason, 'bystander-rejected');
});

test('matchTargetPlayer filters out friendly teammates in Teams mode', () => {
  const redTeammate = {
    id: 'p2',
    name: 'Ally',
    team: 'red',
    signature: { head: [30, 30, 30], shirt: [210, 30, 30], pants: [30, 30, 40] },
  };
  const blueEnemy = {
    id: 'p3',
    name: 'Enemy',
    team: 'blue',
    signature: { head: [30, 30, 30], shirt: [30, 90, 210], pants: [30, 30, 40] },
  };

  const shotAtBlue = { head: [32, 32, 32], shirt: [35, 95, 215], pants: [32, 32, 42] };
  const res = matchTargetPlayer(shotAtBlue, 0, [redTeammate, blueEnemy], { shooterTeam: 'red' });
  assert.equal(res.rejected, false);
  assert.equal(res.target.id, 'p3');
});

