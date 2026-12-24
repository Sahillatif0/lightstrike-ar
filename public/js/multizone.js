// Client-side Multi-Zone Outfit Sampler & Calibration Utilities
// Samples 3 vertical zones (Head/Hair, Shirt/Torso, Pants/Legs) so players
// wearing identical shirts are still distinguished cleanly without wearables.

export const ZONE_BANDS = {
  head:  { yStart: 0.03, yEnd: 0.16, xPad: 0.28 },
  shirt: { yStart: 0.28, yEnd: 0.56, xPad: 0.22 },
  pants: { yStart: 0.64, yEnd: 0.90, xPad: 0.24 },
};

export function rgbToCss(rgb) {
  if (!Array.isArray(rgb) || rgb.length !== 3) return 'rgb(71, 85, 105)';
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

export function formatMatchReason(reason) {
  switch (reason) {
    case '1v1': return '1V1 LOCK';
    case 'pants+head': return 'PANTS+HEAD ID';
    case 'compass-tiebreak': return 'COMPASS TIE-BREAK';
    case 'multizone': return 'MULTI-ZONE ID';
    case 'compass': return 'COMPASS ID';
    default: return '';
  }
}
