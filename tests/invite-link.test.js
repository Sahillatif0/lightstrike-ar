import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeRoomCode,
  buildRoomInviteUrl,
  parseRoomCodeFromUrl,
} from '../shared/invite-link.js';

test('normalizeRoomCode validates and uppercases 4-char codes', () => {
  assert.equal(normalizeRoomCode('k7qx'), 'K7QX');
  assert.equal(normalizeRoomCode('  ab12 '), 'AB12');
  assert.equal(normalizeRoomCode('toolong'), null);
  assert.equal(normalizeRoomCode(''), null);
});

test('buildRoomInviteUrl builds a clean query-based room link', () => {
  assert.equal(
    buildRoomInviteUrl('https://demo.trycloudflare.com/', 'k7qx'),
    'https://demo.trycloudflare.com/?room=K7QX'
  );
});

test('parseRoomCodeFromUrl reads ?room=, ?code=, and /room/CODE formats', () => {
  assert.equal(parseRoomCodeFromUrl('https://demo.trycloudflare.com/?room=k7qx'), 'K7QX');
  assert.equal(parseRoomCodeFromUrl('https://demo.trycloudflare.com/?code=9a2b'), '9A2B');
  assert.equal(parseRoomCodeFromUrl('https://demo.trycloudflare.com/room/m4p8'), 'M4P8');
  assert.equal(parseRoomCodeFromUrl('https://demo.trycloudflare.com/'), null);
});
