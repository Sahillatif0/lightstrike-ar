// Pure validation logic for YOLO11n-verified multi-zone outfit scanning
// Supports both Full-Body scans (Head + Shirt + Pants) and Arm's-Length
// Upper-Body Selfie scans (Head + Shirt, with optional point-down Pants scan).

function rgbLuma(rgb) {
  if (!Array.isArray(rgb) || rgb.length !== 3) return 0;
  return rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114;
}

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

export function validateScanCandidate(boxes) {
  const box = selectPrimaryPersonBox(boxes);
  if (!box) {
    return {
      ok: false,
      code: 'NO_PERSON',
      scanType: null,
      message: 'No person detected — point camera at yourself or a friend',
      box: null,
      signature: null,
    };
  }

  if ((box.score || 0) < 0.38) {
    return {
      ok: false,
      code: 'LOW_CONF',
      scanType: null,
      message: 'Hold steady in clearer light...',
      box,
      signature: null,
    };
  }

  const bw = Math.max(0.01, box.x2 - box.x1);
  const bh = Math.max(0.01, box.y2 - box.y1);
  const aspectRatio = bw / bh;

  if (bh < 0.30) {
    return {
      ok: false,
      code: 'TOO_FAR',
      scanType: null,
      message: 'Move closer so your outfit is clearly visible',
      box,
      signature: null,
    };
  }

  const sig = box.signature;
  if (!sig || !sig.head || !sig.shirt) {
    return {
      ok: false,
      code: 'MISSING_ZONES',
      scanType: null,
      message: 'Center your head and shirt in the frame',
      box,
      signature: null,
    };
  }

  const maxLuma = Math.max(
    rgbLuma(sig.head),
    rgbLuma(sig.shirt),
    sig.pants ? rgbLuma(sig.pants) : 0
  );
  if (maxLuma < 20) {
    return {
      ok: false,
      code: 'TOO_DARK',
      scanType: null,
      message: 'Too dark to read colors — move to brighter light',
      box,
      signature: null,
    };
  }

  const isUpperBodyOnly = !sig.pants || aspectRatio > 0.68 || (box.y2 >= 0.97 && bh < 0.72);

  if (isUpperBodyOnly) {
    return {
      ok: true,
      code: 'VERIFIED_UPPER',
      scanType: 'upper',
      message: `Upper body locked (${Math.round(box.score * 100)}%) — tap Capture (or step back for pants)`,
      box,
      signature: {
        head: sig.head,
        shirt: sig.shirt,
        pants: null,
        aspectRatio: Number(aspectRatio.toFixed(2)),
      },
      confidence: box.score,
    };
  }

  return {
    ok: true,
    code: 'VERIFIED_FULL',
    scanType: 'full',
    message: `Full body verified (${Math.round(box.score * 100)}%) — ready to capture!`,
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
