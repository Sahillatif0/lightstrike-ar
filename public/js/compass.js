// Lightweight Compass Heading Tracker for Multiplayer Opposite-Facing Tie-Breaker
// Normalizes iOS (webkitCompassHeading) and Android (deviceorientationabsolute / alpha)
// into a consistent 0..360 deg clockwise-from-North heading.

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
  constructor() {
    this.headingDeg = null;
    this.active = false;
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
    this.headingDeg = rawDeg;
  }

  stop() {
    if (!this.active) return;
    window.removeEventListener('deviceorientationabsolute', this._boundHandler, true);
    window.removeEventListener('deviceorientation', this._boundHandler, true);
    this.active = false;
  }
}
