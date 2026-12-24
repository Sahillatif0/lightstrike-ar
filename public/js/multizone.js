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

/**
 * Samples a vertical band inside a pixel rectangle using trimmed brightness
 * averaging (drops top/bottom 15% luminance outliers to ignore specular glare
 * or background edge bleed).
 */
export function sampleZoneColor(rgba, imgW, imgH, rect, band) {
  const bw = rect.x2 - rect.x1;
  const bh = rect.y2 - rect.y1;
  if (bw < 2 || bh < 2) return null;

  const x0 = Math.max(0, Math.floor(rect.x1 + bw * band.xPad));
  const x1 = Math.min(imgW - 1, Math.ceil(rect.x2 - bw * band.xPad));
  const y0 = Math.max(0, Math.floor(rect.y1 + bh * band.yStart));
  const y1 = Math.min(imgH - 1, Math.ceil(rect.y1 + bh * band.yEnd));
  if (x1 <= x0 || y1 <= y0) return null;

  const stepX = Math.max(1, Math.floor((x1 - x0) / 8));
  const stepY = Math.max(1, Math.floor((y1 - y0) / 8));
  const samples = [];

  for (let y = y0; y <= y1; y += stepY) {
    for (let x = x0; x <= x1; x += stepX) {
      const idx = (y * imgW + x) * 4;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      const luma = r * 0.299 + g * 0.587 + b * 0.114;
      samples.push({ r, g, b, luma });
    }
  }

  if (samples.length === 0) return null;
  samples.sort((a, b) => a.luma - b.luma);
  const trim = Math.floor(samples.length * 0.15);
  const start = trim;
  const end = Math.max(start + 1, samples.length - trim);

  let sr = 0, sg = 0, sb = 0, count = 0;
  for (let i = start; i < end; i++) {
    sr += samples[i].r;
    sg += samples[i].g;
    sb += samples[i].b;
    count++;
  }

  return [
    Math.round(sr / count),
    Math.round(sg / count),
    Math.round(sb / count),
  ];
}

let calibCanvas = null;
let calibCtx = null;

/**
 * Captures a 3-zone signature (head, shirt, pants) from the center silhouette
 * guide box of a live <video> element during 1-tap lobby calibration.
 */
export function sampleCalibrationSignature(videoEl) {
  if (!videoEl || videoEl.videoWidth === 0 || videoEl.videoHeight === 0) {
    return null;
  }
  const w = 160;
  const h = 160;
  if (!calibCanvas) {
    calibCanvas = document.createElement('canvas');
    calibCanvas.width = w;
    calibCanvas.height = h;
    calibCtx = calibCanvas.getContext('2d', { willReadFrequently: true });
  }

  calibCtx.drawImage(videoEl, 0, 0, w, h);
  const rgba = calibCtx.getImageData(0, 0, w, h).data;

  // Guide silhouette occupies center 46% width, 10%..94% height
  const rect = {
    x1: w * 0.27,
    x2: w * 0.73,
    y1: h * 0.10,
    y2: h * 0.94,
  };

  const head = sampleZoneColor(rgba, w, h, rect, ZONE_BANDS.head);
  const shirt = sampleZoneColor(rgba, w, h, rect, ZONE_BANDS.shirt);
  const pants = sampleZoneColor(rgba, w, h, rect, ZONE_BANDS.pants);

  if (!head && !shirt && !pants) return null;
  return {
    head,
    shirt,
    pants,
    aspectRatio: Number(((rect.x2 - rect.x1) / (rect.y2 - rect.y1)).toFixed(2)),
  };
}

/**
 * Samples the center 36% patch of the live camera (used for optional 1-tap
 * "Point down & Scan Pants" after an arm's-length upper-body selfie).
 */
export function sampleCenterPatchColor(videoEl) {
  if (!videoEl || videoEl.videoWidth === 0 || videoEl.videoHeight === 0) {
    return null;
  }
  const w = 120;
  const h = 120;
  if (!calibCanvas) {
    calibCanvas = document.createElement('canvas');
    calibCtx = calibCanvas.getContext('2d', { willReadFrequently: true });
  }
  calibCanvas.width = w;
  calibCanvas.height = h;
  calibCtx.drawImage(videoEl, 0, 0, w, h);
  const rgba = calibCtx.getImageData(0, 0, w, h).data;
  return sampleZoneColor(rgba, w, h, { x1: 0, y1: 0, x2: w, y2: h }, { yStart: 0.32, yEnd: 0.68, xPad: 0.32 });
}


