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
