// Shared PUBG-style Customizable HUD Controls Layout Schema, Presets & Clamping

export const CONTROL_IDS = [
  'fireRight',
  'fireLeft',
  'reload',
  'scope',
  'fireMode',
  'medkit',
];

export const CONTROL_META = {
  fireRight: { label: 'RIGHT FIRE', defaultVisible: true },
  fireLeft:  { label: 'LEFT FIRE (CLAW)', defaultVisible: true },
  reload:    { label: 'RELOAD', defaultVisible: true },
  scope:     { label: '2X SCOPE', defaultVisible: true },
  fireMode:  { label: 'AUTO / BURST', defaultVisible: true },
  medkit:    { label: 'MEDKIT HEAL', defaultVisible: true },
};

/**
 * Normalized positions (xPct: 0..100 from left, yPct: 0..100 from top),
 * scale (0.6..1.6), opacity (0.25..1.0), visible (boolean).
 */
export const LAYOUT_PRESETS = {
  classic: {
    name: '2-Thumb Classic',
    controls: {
      fireRight: { xPct: 84, yPct: 84, scale: 1.0, opacity: 0.95, visible: true },
      fireLeft:  { xPct: 16, yPct: 68, scale: 0.82, opacity: 0.72, visible: false },
      reload:    { xPct: 18, yPct: 88, scale: 1.0, opacity: 0.92, visible: true },
      scope:     { xPct: 87, yPct: 66, scale: 0.95, opacity: 0.90, visible: true },
      fireMode:  { xPct: 68, yPct: 88, scale: 0.95, opacity: 0.88, visible: true },
      medkit:    { xPct: 37, yPct: 88, scale: 0.95, opacity: 0.90, visible: true },
    },
  },
  claw3: {
    name: '3-Finger Claw',
    controls: {
      fireRight: { xPct: 85, yPct: 83, scale: 0.95, opacity: 0.85, visible: true },
      fireLeft:  { xPct: 16, yPct: 34, scale: 1.15, opacity: 0.92, visible: true },
      reload:    { xPct: 70, yPct: 88, scale: 0.92, opacity: 0.88, visible: true },
      scope:     { xPct: 86, yPct: 64, scale: 1.05, opacity: 0.92, visible: true },
      fireMode:  { xPct: 54, yPct: 88, scale: 0.88, opacity: 0.85, visible: true },
      medkit:    { xPct: 16, yPct: 86, scale: 0.95, opacity: 0.90, visible: true },
    },
  },
  lefthand: {
    name: 'Left-Handed',
    controls: {
      fireRight: { xPct: 16, yPct: 84, scale: 1.05, opacity: 0.95, visible: true },
      fireLeft:  { xPct: 84, yPct: 66, scale: 0.85, opacity: 0.75, visible: false },
      reload:    { xPct: 82, yPct: 88, scale: 1.0, opacity: 0.92, visible: true },
      scope:     { xPct: 14, yPct: 65, scale: 0.95, opacity: 0.90, visible: true },
      fireMode:  { xPct: 34, yPct: 88, scale: 0.95, opacity: 0.88, visible: true },
      medkit:    { xPct: 62, yPct: 88, scale: 0.95, opacity: 0.90, visible: true },
    },
  },
};

export function clampControlConfig(cfg, fallback) {
  const base = fallback || { xPct: 50, yPct: 80, scale: 1, opacity: 0.9, visible: true };
  if (!cfg || typeof cfg !== 'object') return { ...base };
  return {
    xPct: Math.max(8, Math.min(92, Number.isFinite(Number(cfg.xPct)) ? Number(cfg.xPct) : base.xPct)),
    yPct: Math.max(16, Math.min(92, Number.isFinite(Number(cfg.yPct)) ? Number(cfg.yPct) : base.yPct)),
    scale: Number(Math.max(0.6, Math.min(1.6, Number.isFinite(Number(cfg.scale)) ? Number(cfg.scale) : base.scale)).toFixed(2)),
    opacity: Number(Math.max(0.25, Math.min(1.0, Number.isFinite(Number(cfg.opacity)) ? Number(cfg.opacity) : base.opacity)).toFixed(2)),
    visible: typeof cfg.visible === 'boolean' ? cfg.visible : base.visible,
  };
}

export function clonePreset(presetKey = 'classic') {
  const preset = LAYOUT_PRESETS[presetKey] || LAYOUT_PRESETS.classic;
  const out = {};
  for (const id of CONTROL_IDS) {
    out[id] = { ...preset.controls[id] };
  }
  return out;
}

export function sanitizeControlsLayout(raw) {
  const defaults = clonePreset('classic');
  if (!raw || typeof raw !== 'object') return defaults;
  const out = {};
  for (const id of CONTROL_IDS) {
    out[id] = clampControlConfig(raw[id], defaults[id]);
  }
  // Guarantee at least one fire button stays visible
  if (!out.fireRight.visible && !out.fireLeft.visible) {
    out.fireRight.visible = true;
  }
  return out;
}
