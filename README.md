# LightStrike Lite — YOLO11n Camera AR Laser Tag

A lightweight, mobile-first camera AR laser tag web app powered by **YOLO11n (`onnxruntime-web`)**. Designed to run smoothly on low-RAM and older phones **without ARKit, ARCore, or wearable markers**.

## Features
- **No ARKit / ARCore required:** Plain live camera feed (`640×480` cap) + 60 FPS 2D Canvas overlay.
- **No wearables needed:** On-device YOLO11n (Web Worker) detects real people directly in the camera crosshair, including a **headshot zone (top 24% of target)**.
- **Multi-Zone + Compass Player ID (3+ Players):** Samples **3 vertical body zones** (Head/Hair `3–16%`, Shirt/Torso `28–56%`, Pants/Legs `64–90%`) in hybrid **HSV + RGB** space plus an **opposite-facing compass tie-breaker** — distinguishing friends even when two players wear identical shirts.
- **1-Tap Lobby Outfit Scan:** Align inside the 3-zone camera guide before a match to lock your signature and display live opponent callsigns and outfit swatches in-game.
- **Drone Invasion Mode (60 FPS):** Zero-AI 360° gimbal-free gyro + optical-flow AR drone waves.
- **Zero audio bloat:** Procedural Web Audio laser, hit, damage, and reload SFX.

## Quick Start
```bash
npm install
npm start
```
- **Desktop webcam:** `http://localhost:3000` (`Space` to fire, `R` to reload)
- **Phones on same Wi-Fi / hotspot:** `https://<YOUR-LAN-IP>:3443` (accept the local self-signed certificate once for camera permission)

## Tests
```bash
npm test
npm run test:model
```
