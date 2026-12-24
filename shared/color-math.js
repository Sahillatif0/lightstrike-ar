// Shared color-space & multi-zone matching utilities (used by both browser & Node server)

/**
 * Converts RGB [0..255] to HSV:
 * - h: hue in degrees [0..360)
 * - s: saturation [0..1]
 * - v: value/brightness [0..1]
 */
export function rgbToHsv(r, g, b) {
  const rn = Math.max(0, Math.min(255, r)) / 255;
  const gn = Math.max(0, Math.min(255, g)) / 255;
  const bn = Math.max(0, Math.min(255, b)) / 255;

  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === rn) {
      h = 60 * (((gn - bn) / d) % 6);
    } else if (max === gn) {
      h = 60 * ((bn - rn) / d + 2);
    } else {
      h = 60 * ((rn - gn) / d + 4);
    }
  }
  if (h < 0) h += 360;

  const s = max === 0 ? 0 : d / max;
  const v = max;
  return { h, s, v };
}

/**
 * Circular HSV distance in [0..1], down-weighting brightness (v) so room
 * shadows or sunlight shifts don't break clothing recognition.
 */
export function hsvDistance(hsvA, hsvB) {
  let dh = Math.abs(hsvA.h - hsvB.h);
  if (dh > 180) dh = 360 - dh;
  const hNorm = dh / 180; // [0..1]
  const sDiff = Math.abs(hsvA.s - hsvB.s);
  const vDiff = Math.abs(hsvA.v - hsvB.v);

  // Hue is only meaningful when both colors have reasonable saturation
  const avgSat = Math.min(hsvA.s, hsvB.s);
  const hWeight = 0.62 * Math.min(1, avgSat * 2.5);
  const sWeight = 0.24;
  const vWeight = 0.14 + (0.62 - hWeight) * 0.65;

  return Math.min(1, hNorm * hWeight + sDiff * sWeight + vDiff * vWeight);
}

/**
 * Normalized Euclidean RGB distance in [0..1].
 */
export function rgbDistance(rgbA, rgbB) {
  if (!Array.isArray(rgbA) || !Array.isArray(rgbB)) return 1;
  const dr = (rgbA[0] - rgbB[0]) / 255;
  const dg = (rgbA[1] - rgbB[1]) / 255;
  const db = (rgbA[2] - rgbB[2]) / 255;
  return Math.min(1, Math.sqrt((dr * dr + dg * dg + db * db) / 3));
}

/**
 * Hybrid HSV + RGB zone color distance in [0..1].
 * Preserves color accuracy under indoor lighting shifts while cleanly
 * separating achromatic outfits (black vs gray vs white).
 */
export function zoneColorDistance(rgbA, rgbB) {
  if (!Array.isArray(rgbA) || !Array.isArray(rgbB)) return 0.75;
  const hsvA = rgbToHsv(rgbA[0], rgbA[1], rgbA[2]);
  const hsvB = rgbToHsv(rgbB[0], rgbB[1], rgbB[2]);
  const dHsv = hsvDistance(hsvA, hsvB);
  const dRgb = rgbDistance(rgbA, rgbB);
  return Math.min(1, dHsv * 0.72 + dRgb * 0.28);
}

export const DEFAULT_ZONE_WEIGHTS = {
  head: 0.28,
  shirt: 0.36,
  pants: 0.36,
};

/**
 * Computes weighted multi-zone visual distance between two player signatures:
 * signature = { head: [r,g,b], shirt: [r,g,b], pants: [r,g,b], aspectRatio?: number }
 * Returns { score: 0..1 (lower = better match), zones: { head, shirt, pants } }
 */
export function computeMultiZoneDistance(sigA, sigB, weights = DEFAULT_ZONE_WEIGHTS) {
  if (!sigA || !sigB) {
    return { score: 0.85, zones: { head: 0.85, shirt: 0.85, pants: 0.85 } };
  }

  let totalW = 0;
  let weightedSum = 0;
  const zones = { head: null, shirt: null, pants: null };

  for (const key of ['head', 'shirt', 'pants']) {
    if (Array.isArray(sigA[key]) && Array.isArray(sigB[key])) {
      const d = zoneColorDistance(sigA[key], sigB[key]);
      const w = weights[key] ?? 0.33;
      zones[key] = d;
      weightedSum += d * w;
      totalW += w;
    }
  }

  let score = totalW > 0 ? weightedSum / totalW : 0.85;

  // Mild aspect-ratio nudge if both signatures include proportions
  if (typeof sigA.aspectRatio === 'number' && typeof sigB.aspectRatio === 'number') {
    const ratioDiff = Math.min(1, Math.abs(sigA.aspectRatio - sigB.aspectRatio) / 0.6);
    score = Math.min(1, score * 0.94 + ratioDiff * 0.06);
  }

  return { score, zones };
}

/**
 * Shortest angular difference between two compass bearings in [0..180] degrees.
 */
export function angularDiffDeg(a, b) {
  if (typeof a !== 'number' || typeof b !== 'number' || Number.isNaN(a) || Number.isNaN(b)) {
    return null;
  }
  const diff = Math.abs((((a - b) % 360) + 540) % 360 - 180);
  return diff;
}

/**
 * Opposite-facing compass penalty in [0..1]:
 * When shooter aims North (0 deg) and opponent faces South (180 deg) right at them,
 * angular diff is ~180 -> penalty = 0 (strong match!).
 * When opponent faces the same way (0 deg), penalty = 1.
 */
export function oppositeHeadingPenalty(shooterYaw, candidateYaw) {
  const diff = angularDiffDeg(shooterYaw, candidateYaw);
  if (diff === null) return 0.5; // Neutral if compass unavailable
  return Math.abs(180 - diff) / 180;
}




