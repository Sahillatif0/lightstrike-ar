// Lightweight Compass Heading Tracker for Multiplayer Opposite-Facing Tie-Breaker
// Normalizes iOS (webkitCompassHeading) and Android (deviceorientationabsolute / alpha)
// into a consistent 0..360 deg clockwise-from-North heading.

const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export function headingToCardinal(deg) {
  if (typeof deg !== 'number' || Number.isNaN(deg)) return '--';
  const norm = ((deg % 360) + 360) % 360;
  const idx = Math.round(norm / 45) % 8;
  return `${CARDINALS[idx]} ${String(Math.round(norm)).padStart(3, '0')}°`;
}

export function extractCompassHeading(event) {
  if (!event) return null;
  if (typeof event.webkitCompassHeading === 'number' && !Number.isNaN(event.webkitCompassHeading)) {
    return ((event.webkitCompassHeading % 360) + 360) % 360;
  }
  if (typeof event.alpha === 'number' && !Number.isNaN(event.alpha)) {
    // Standard W3C alpha increases counter-clockwise; convert to clockwise compass bearing
    const screenAngle = window.screen?.orientation?.angle ?? window.orientation ?? 0;
    const raw = (360 - event.alpha + screenAngle) % 360;
    return (raw + 360) % 360;
  }
  return null;
}

export class CompassTracker {
  constructor({ onHeading = null, emitIntervalMs = 250, smoothFactor = 0.28 } = {}) {
    this.headingDeg = null;
    this.active = false;
    this.onHeading = onHeading;
    this.emitIntervalMs = emitIntervalMs;
    this.smoothFactor = smoothFactor;
    this._lastEmitMs = 0;
    this._lastEmittedDeg = null;
    this._boundHandler = null;
  }

  start() {
    if (this.active) return;
    this._boundHandler = (e) => {
      const h = extractCompassHeading(e);
      if (h !== null) {
        this._ingestHeading(h);
      }
    };

    const attach = () => {
      this.active = true;
      window.addEventListener('deviceorientationabsolute', this._boundHandler, true);
      window.addEventListener('deviceorientation', this._boundHandler, true);
    };

    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      DeviceOrientationEvent.requestPermission().then((res) => {
        if (res === 'granted') attach();
      }).catch(() => {});
    } else {
      attach();
    }
  }

  _ingestHeading(rawDeg) {
    if (this.headingDeg === null) {
      this.headingDeg = rawDeg;
    } else {
      // Shortest-arc circular exponential smoothing (handles 359 -> 1 deg wrap cleanly)
      let delta = ((rawDeg - this.headingDeg + 540) % 360) - 180;
      this.headingDeg = (this.headingDeg + delta * this.smoothFactor + 360) % 360;
    }

    const now = performance.now();
    if (this.onHeading && now - this._lastEmitMs >= this.emitIntervalMs) {
      const rounded = Math.round(this.headingDeg);
      if (this._lastEmittedDeg === null || Math.abs(rounded - this._lastEmittedDeg) >= 3) {
        this._lastEmitMs = now;
        this._lastEmittedDeg = rounded;
        this.onHeading(rounded);
      }
    }
  }

  stop() {
    if (!this.active) return;
    window.removeEventListener('deviceorientationabsolute', this._boundHandler, true);
    window.removeEventListener('deviceorientation', this._boundHandler, true);
    this.active = false;
  }
}
