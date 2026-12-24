// Shared Shareable Room Invite Link Utilities

const ROOM_CODE_RE = /^[A-Z0-9]{4}$/;

export function normalizeRoomCode(raw) {
  const clean = String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return ROOM_CODE_RE.test(clean) ? clean : null;
}

export function buildRoomInviteUrl(origin, code) {
  const clean = normalizeRoomCode(code);
  if (!clean) return origin;
  const base = String(origin || '').replace(/\/+$/, '');
  return `${base}/?room=${clean}`;
}

/**
 * Extracts a 4-character room code from either:
 * - https://host/?room=K7QX
 * - https://host/?code=K7QX
 * - https://host/room/K7QX
 */
export function parseRoomCodeFromUrl(href) {
  try {
    const url = new URL(href, 'http://localhost');
    const fromQuery = normalizeRoomCode(url.searchParams.get('room') || url.searchParams.get('code'));
    if (fromQuery) return fromQuery;

    const pathMatch = url.pathname.match(/^\/room\/([A-Za-z0-9]{4})\/?$/i);
    if (pathMatch) {
      return normalizeRoomCode(pathMatch[1]);
    }
    return null;
  } catch {
    return null;
  }
}
