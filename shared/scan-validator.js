// Pure validation logic for YOLO11n-verified 3-zone outfit scanning

function rgbLuma(rgb) {
  if (!Array.isArray(rgb) || rgb.length !== 3) return 0;
  return rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114;
}

/**
 * Picks the most prominent, centered detected person box for calibration.
 */
export function selectPrimaryPersonBox(boxes) {
  if (!Array.isArray(boxes) || boxes.length === 0) return null;
  let best = null;
  let bestRank = -Infinity;

  for (const b of boxes) {
    const bw = Math.max(0, b.x2 - b.x1);
    const bh = Math.max(0, b.y2 - b.y1);
    const area = bw * bh;
    const cx = (b.x1 + b.x2) * 0.5;
    const centerBias = 1 - Math.abs(cx - 0.5);
    const rank = area * 0.65 + centerBias * 0.25 + (b.score || 0) * 0.1;
    if (rank > bestRank) {
      bestRank = rank;
      best = b;
    }
  }
  return best;
}

/**
 * Verifies that a YOLO11n detection box is a clean, full-body person scan
 * suitable for 3-zone (Head / Shirt / Pants) extraction.
 */
export function validateScanCandidate(boxes) {
  const box = selectPrimaryPersonBox(boxes);
  if (!box) {
    return {
      ok: false,
      code: 'NO_PERSON',
      message: 'No person detected — step into the camera view',
      box: null,
      signature: null,
    };
  }

  if ((box.score || 0) < 0.45) {
    return {
      ok: false,
      code: 'LOW_CONF',
      message: 'Hold still in clearer lighting (low confidence)',
      box,
      signature: null,
    };
  }

  const bw = Math.max(0.01, box.x2 - box.x1);
  const bh = Math.max(0.01, box.y2 - box.y1);
  const aspectRatio = bw / bh;

  if (bh < 0.42) {
    return {
      ok: false,
      code: 'TOO_FAR',
      message: 'Move closer so your outfit fills the frame',
      box,
      signature: null,
    };
  }

  // Close-up head/shoulders selfie: wide aspect ratio or clipped low without full height
  if (aspectRatio > 0.78 || (box.y2 >= 0.98 && bh < 0.72)) {
    return {
      ok: false,
      code: 'PARTIAL_BODY',
      message: 'Step back so both your shirt AND pants are visible',
      box,
      signature: null,
    };
  }

  const sig = box.signature;
  if (!sig || !sig.head || !sig.shirt || !sig.pants) {
    return {
      ok: false,
      code: 'MISSING_ZONES',
      message: 'Keep full body inside frame to sample all 3 zones',
      box,
      signature: null,
    };
  }

  const maxLuma = Math.max(rgbLuma(sig.head), rgbLuma(sig.shirt), rgbLuma(sig.pants));
  if (maxLuma < 22) {
    return {
      ok: false,
      code: 'TOO_DARK',
      message: 'Too dark to read outfit colors — move to brighter light',
      box,
      signature: null,
    };
  }

  return {
    ok: true,
    code: 'VERIFIED',
    message: `Person verified (${Math.round(box.score * 100)}%) — ready to capture`,
    box,
    signature: {
      head: sig.head,
      shirt: sig.shirt,
      pants: sig.pants,
      aspectRatio: Number(aspectRatio.toFixed(2)),
    },
    confidence: box.score,
  };
}
