import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTROL_IDS,
  clonePreset,
  clampControlConfig,
  sanitizeControlsLayout,
} from '../shared/controls-layout.js';

test('clonePreset returns deep copies of classic, claw3, and lefthand presets', () => {
  const classic = clonePreset('classic');
  const claw = clonePreset('claw3');
  const left = clonePreset('lefthand');

  for (const id of CONTROL_IDS) {
    assert.ok(classic[id]);
    assert.ok(claw[id]);
    assert.ok(left[id]);
  }
  assert.equal(claw.fireLeft.visible, true);
  assert.ok(left.fireRight.xPct < 30);
});

test('clampControlConfig keeps coordinates, scale, and opacity inside safe mobile bounds', () => {
  const clamped = clampControlConfig({
    xPct: 999,
    yPct: -50,
    scale: 4.5,
    opacity: 0.05,
    visible: true,
  });
  assert.equal(clamped.xPct, 92);
  assert.equal(clamped.yPct, 16);
  assert.equal(clamped.scale, 1.6);
  assert.equal(clamped.opacity, 0.25);
});

test('sanitizeControlsLayout guarantees at least one fire button stays visible', () => {
  const broken = clonePreset('classic');
  broken.fireRight.visible = false;
  broken.fireLeft.visible = false;
  const fixed = sanitizeControlsLayout(broken);
  assert.equal(fixed.fireRight.visible || fixed.fireLeft.visible, true);
});
