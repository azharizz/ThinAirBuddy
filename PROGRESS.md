# PROGRESS (2026-11-28, v3.3 built)

## Built and verified
The real apps now follow PRODUCT.md v3.3 and the mock (`mock/index.html`): Thin Air Buddy name, chullo giraffe, Today as home.

- **Shared:** rules v2 (explain = on-device only, new AI tasks, reminders, overdue, cold tips), prompt pack v2, 12 schemas, `routes/routes.json` (5 routes, A/B/C kinds, offline gazetteer), fixtures A–E, EBC demo pack (clinics/helipads).
- **Web (TypeScript + React + Vite PWA):**
  - Today (hero, Next button with the §6.18 priority, day timeline, track map + altitude profile), Plan (kinds, routes, manual editor + chart + rule warnings, AI fill, people, cylinders, Nano download), Check (opening question from the last check, voice/text, tap form, follow-up, "was n", walk/breath/SpO₂), Result, Going down (progress, ETA from own track, 30-min re-checks, oxygen from gauge readings with cold correction + leak warning, incident log, handover card, SMS + ladder, porter card), Pair (QR follow link, join code, scanner/paste, names toggle), web Plan at home (send plan by QR), Follow dashboard (overdue in the browser, summary in their language, trip review, incident timeline, agency approves the auto-drafted report), companion phone screen, "Where AI ran" panel.
  - Automatic on signal: outbox (evacuation first), heartbeat, weather (Open-Meteo, cached), plan re-check, follower summaries, trip review, report draft, followers list. Local reminders: morning, evening on arrival, night re-check, descent re-check.
  - Checks: **193 Vitest tests**, `tsc` + `vite build` clean. Headless Chromium ran the whole story (demo trip → amber → re-check → go down → oxygen → incident log → walk down to the signal spot → Follow page in Spanish → agency approves the report; companion phone join → self-check → QR → group phone) with no page errors.
- **Android (Kotlin + Compose):** same v3 domain (`domain/V3.kt`), controller and automatic jobs; Today/Plan/Check/Result/Going down/Pair; giraffe launcher icon; follow QR drawn offline (ZXing); signal level logged with each GPS point; re-check alarms + reminders. **19 JUnit tests** (same golden cases), debug APK builds, run on the emulator: demo trip → Spanish check → wobbly → go down → oxygen → walk down (signal returns by itself at Pangboche) → cloud plan suggestion on Today → incident log + handover card → Pair QR.
- **Fixed during testing:** first pass after signal didn't send queued medicine questions; names queued before "show names" was turned off still went out; GPS glitches (or a stale fix from home) could enter the track (now dropped above 300 km/h); descent target named after the first lower point instead of where the person slept.

## Removed (on purpose)
- MapLibre + PMTiles map: the tile file never existed. The track map is drawn from the real GPS trail (works offline, no tiles), as PRODUCT.md §6.10 allows.
- The setup-first "Trek Pack" cloud agent: Plan (route, manual, AI fill) + the automatic re-check replace it.

## Needs you (not done)
1. **Firebase project + deploy** (still DEMO mode): `web/.env.local`, `android/app/google-services.json`, enable AI Logic, App Check, Anonymous Auth, Firestore, Remote Config, Hosting; `firebase deploy --only firestore:rules,hosting`. The Android follow link assumes the site `thinairbuddy.web.app`.
2. **Real Gemini Nano runs:** `#/eval` in Chrome (sets A/B, device vs cloud), and a Pixel 10/11 or Galaxy S26+ (Spanish).
3. **Medical wording to confirm** in WMS 2024 / LLS 2018 (PRODUCT.md §5.4 ⚠️ items).
4. **Submission:** video, Devpost text, make the GitHub repo public.

## Not built (cut line, PRODUCT.md §10)
Camera QR scanning on Android (paste the code instead; web scans with the camera), Nearby Connections, Health Connect, community signal map, F15 trek summary.
