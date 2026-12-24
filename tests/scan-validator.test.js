import test from 'node:test';
import assert from 'node:assert/strict';
import { validateScanCandidate } from '../shared/scan-validator.js';

const goodSig = {
  head: [48, 38, 34],
  shirt: [35, 110, 210],
  pants: [185, 165, 125],
};

test('validateScanCandidate rejects empty frame with NO_PERSON', () => {
  const res = validateScanCandidate([]);
  assert.equal(res.ok, false);
  assert.equal(res.code, 'NO_PERSON');
});

test('validateScanCandidate rejects low confidence detection', () => {
  const res = validateScanCandidate([
    { x1: 0.3, y1: 0.1, x2: 0.7, y2: 0.9, score: 0.31, signature: goodSig },
  ]);
  assert.equal(res.ok, false);
  assert.equal(res.code, 'LOW_CONF');
});

test('validateScanCandidate rejects person standing too far away', () => {
  const res = validateScanCandidate([
    { x1: 0.44, y1: 0.35, x2: 0.56, y2: 0.58, score: 0.85, signature: goodSig },
  ]);
  assert.equal(res.ok, false);
  assert.equal(res.code, 'TOO_FAR');
});

test('validateScanCandidate accepts arm-length selfie as VERIFIED_UPPER without blocking', () => {
  const res = validateScanCandidate([
    { x1: 0.12, y1: 0.25, x2: 0.88, y2: 0.99, score: 0.88, signature: { head: goodSig.head, shirt: goodSig.shirt, pants: null } },
  ]);
  assert.equal(res.ok, true);
  assert.equal(res.code, 'VERIFIED_UPPER');
  assert.equal(res.scanType, 'upper');
  assert.equal(res.signature.pants, null);
});

test('validateScanCandidate rejects pitch-dark frames (TOO_DARK)', () => {
  const darkSig = { head: [8, 8, 8], shirt: [10, 10, 10], pants: [6, 6, 6] };
  const res = validateScanCandidate([
    { x1: 0.3, y1: 0.08, x2: 0.68, y2: 0.92, score: 0.82, signature: darkSig },
  ]);
  assert.equal(res.ok, false);
  assert.equal(res.code, 'TOO_DARK');
});

test('validateScanCandidate accepts verified full-body person and picks centered primary person', () => {
  const bgPerson = { x1: 0.02, y1: 0.2, x2: 0.22, y2: 0.75, score: 0.75, signature: { head: [10, 10, 10], shirt: [200, 20, 20], pants: [20, 20, 20] } };
  const mainPerson = { x1: 0.32, y1: 0.08, x2: 0.68, y2: 0.91, score: 0.91, signature: goodSig };
  const res = validateScanCandidate([bgPerson, mainPerson]);
  assert.equal(res.ok, true);
  assert.equal(res.code, 'VERIFIED_FULL');
  assert.equal(res.scanType, 'full');
  assert.deepEqual(res.signature.shirt, goodSig.shirt);
  assert.deepEqual(res.signature.pants, goodSig.pants);
});
