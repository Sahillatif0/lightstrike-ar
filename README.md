# LightStrike Lite — YOLO11n Camera AR Laser Tag

A lightweight, mobile-first camera AR laser tag web app powered by **YOLO11n (`onnxruntime-web`)**. Designed to run smoothly on low-RAM and older phones **without ARKit, ARCore, or wearable markers**.

## Features
- **No ARKit / ARCore required:** Plain live camera feed (`640×480` cap) + 2D Canvas overlay.
- **No wearables needed:** On-device YOLO11n detects real people directly in the camera crosshair, including a **headshot zone (top 24% of target)**.
- **Low-RAM controls:** Choose `256px` (Ultra-Lite 2 GB RAM), `320px` (Balanced), or `416px` (Sharp), plus **Live Lock (4 FPS)** or **On-Fire Only** scanning.
- **Multiplayer PvP & Solo Range:** Create/join 4-letter room codes over local Wi-Fi/hotspot with real-time hit registration, damage flash, haptics, kill feed, and 3-second respawns.
- **Zero audio bloat:** Procedural Web Audio laser, hit, damage, and reload SFX.

## Quick Start
```bash
npm install
npm start
```
- **Desktop webcam:** `http://localhost:3000` (`Space` to fire, `R` to reload)
- **Phones on same Wi-Fi / hotspot:** `https://<YOUR-LAN-IP>:3443` (accept the local self-signed certificate once for camera permission)

## Verify YOLO11n Model
```bash
npm run test:model
```
