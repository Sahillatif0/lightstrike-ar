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

