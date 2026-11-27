# PROGRESS (2026-11-24)

## Built and verified
- **Shared:** rules, prompt pack, 7 schemas, fixture sets A–E, EBC demo pack.
- **Web (TypeScript + React + Vite PWA):**
  - all 4 screens (Setup, Today, Check, Result), the full map, the receiver page and the eval page;
  - offline map (MapLibre + PMTiles from Cache Storage);
  - outbox, re-check alarms, GPS trail;
  - service worker.
  - Checks: **171 Vitest tests pass**, `tsc` and `vite build` clean.
  - Headless Chrome ran the whole loop in demo mode: Setup → amber → red/go down → medicine question queued → set E 30/30. No page errors.
- **Android (Kotlin + Compose):**
  - same engine, router, pipelines and outbox;
  - MapLibre map, GPS, offline speech intent, TTS, re-check alarms.
  - Checks: **11 JUnit tests pass**, debug APK builds.
  - On the emulator (demo mode): Setup → Today with map → red check (go down to 3,867 m, evac SMS queued) → Spanish amber check with guided tests → "Don't go higher".
- **Fixed during testing:**
  - The Setup form reset itself every 30 s on Android.
  - MapLibre's worker didn't load in web production builds.
  - A GPS fix far from the trek leaked into evacuation messages. GPS now has to be within 50 km of the route.

## Needs you (not done)
1. **Firebase project.**
   - Create the project (or decide to reuse one).
   - Set it up:
     - add `web/.env.local` and `android/app/google-services.json`;
     - enable AI Logic, App Check, Anonymous Auth, Firestore, Remote Config and Hosting;
     - register the debug tokens;
     - `firebase deploy --only firestore:rules,hosting`.
   - Until then both apps run in DEMO mode (canned AI, badged "demo").
2. **Offline map file:** run `tools/build-map.sh`. It needs the go-pmtiles CLI and downloads part of the OpenStreetMap build.
3. **Real Gemini Nano runs:**
   - run `#/eval` in Chrome (set A/B on device vs cloud) and put the numbers in the README and video;
   - test on an Android phone with Nano (Pixel 10/11 or Galaxy S26+), including Spanish.
4. **⚠️ Medical wording to confirm** in WMS 2024 and LLS 2018 (PRODUCT.md §5.4):
   - the 500 m/day wording;
   - the tandem-gait protocol;
   - the breathing threshold (now 30/min, in Remote Config).
5. **Submission:** video, Devpost text, a public GitHub repo with the Apache-2.0 license (already in place), and a first commit. No commits have been made yet.
