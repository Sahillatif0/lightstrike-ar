// Shared PUBG-inspired 3-Weapon Arsenal, Directional Damage Math & Kill-Streak Callouts

export const WEAPONS = {
  rifle: {
    id: 'rifle',
    name: 'PULSE M4',
    shortName: 'M4 RIFLE',
    maxAmmo: 24,
    bodyDamage: 10,
    headDamage: 20,
    pvpCooldownMs: 260,
    soloCooldownMs: 140,
    reloadMs: 900,
    scopeZoom: 1.75,
    scopeLabel: '2X',
    aimRadius: 0.05,
    pellets: 1,
    defaultFireMode: 'AUTO',
    allowedModes: ['AUTO', 'BURST', 'SINGLE'],
    boltColor: '#22d3ee',
    pitchHz: 960,
  },
  sniper: {
    id: 'sniper',
    name: 'PLASMA AWM',
    shortName: 'AWM SNIPER',
    maxAmmo: 5,
    bodyDamage: 25,
    headDamage: 45,
    pvpCooldownMs: 920,
    soloCooldownMs: 750,
    reloadMs: 1450,
    scopeZoom: 2.75,
    scopeLabel: '3X',
    aimRadius: 0.038,
    pellets: 1,
    defaultFireMode: 'SINGLE',
    allowedModes: ['SINGLE'],
    boltColor: '#ffb020',
    pitchHz: 520,
  },
  shotgun: {
    id: 'shotgun',
    name: 'SCATTER S12',
    shortName: 'S12 SHOTGUN',
    maxAmmo: 6,
    bodyDamage: 14,
    headDamage: 24,
    pvpCooldownMs: 620,
    soloCooldownMs: 480,
    reloadMs: 1200,
    scopeZoom: 1.35,
    scopeLabel: '1.4X',
    aimRadius: 0.088,
    pellets: 3,
    defaultFireMode: 'SINGLE',
    allowedModes: ['SINGLE'],
    boltColor: '#ff3b5c',
    pitchHz: 340,
  },
};

export const WEAPON_IDS = ['rifle', 'sniper', 'shotgun'];

export function getWeapon(id) {
  return WEAPONS[id] || WEAPONS.rifle;
}

/**
 * Computes relative screen-clock direction (degrees, 0 = top/front, 90 = right,
 * 180 = behind, -90/270 = left) from which a shot hit the victim, using both
 * players' compass headings.
 */
export function computeHitDirectionDeg(victimHeading, shooterHeading) {
  if (
    typeof victimHeading !== 'number' || Number.isNaN(victimHeading) ||
    typeof shooterHeading !== 'number' || Number.isNaN(shooterHeading)
  ) {
    return 180; // Default to bottom/behind cue when compass unavailable
  }
  // Shooter aims along shooterHeading -> attack comes from opposite bearing (shooterHeading + 180)
  const incomingWorldBearing = (shooterHeading + 180) % 360;
  const rel = ((incomingWorldBearing - victimHeading) % 360 + 360) % 360;
  return Math.round(rel);
}

export function getKillStreakBanner(streak) {
  if (streak === 2) return { title: 'DOUBLE KILL!', color: '#22d3ee' };
  if (streak === 3) return { title: 'TRIPLE KILL!', color: '#ffb020' };
  if (streak === 4) return { title: 'QUADRA KILL!', color: '#f97316' };
  if (streak >= 5) return { title: 'UNSTOPPABLE!', color: '#ff3b5c' };
  return null;
}
