# Altitude Trek Guard

**Know when to go down, even with no signal.**

Up to 30–40% of trekkers above 4,000 m get altitude sickness. The cure is simple: go down. People still die because the decision happens at night, days from a road, with no signal, and the sick person can't judge themselves (brain swelling causes confusion).

Altitude Trek Guard is a hybrid-AI guard for anyone trekking above 2,500 m: a solo hiker, friends, or a guide with a group. One role (whoever holds the phone), one loop, 4 screens:

```
① Setup (online, once) → ② Today → ③ Check a person → ④ Result → back to ② Today
                                              🟠 sets a re-check alarm
                                              🔴 Go Down plan + the way down on the map + evacuation message
[background, whenever there is signal] the outbox sends everything automatically
```

Built for **#BuildHybridAI 2026** with **Firebase AI Logic** hybrid inference: Gemini Nano on the device, Gemini in the cloud. **Web (Chrome desktop) + Android.**

## Why hybrid (and why AI never decides)

| | Where | Why |
|---|---|---|
| Read the person's own words → 4 Lake Louise symptoms (JSON) | **Gemini Nano, on the device only** (`ONLY_ON_DEVICE` + our own guard) | No signal at altitude; health words are private |
| One follow-up question when the words are vague | Gemini Nano, on the device only | Same |
| Explain the result in plain words (EN/ES) | Gemini Nano first (`PREFER_ON_DEVICE`), fixed text if slow | Only the decision goes in, never names or words |
| **The decision**: Lake Louise score, danger signs, guided walk and breathing tests, ascent-plan rules, how far to go down | **Code** (`domain/engine`) from published guidelines | Testable, explainable, identical on web and Android, works with no AI at all |
| Build the Trek Pack from an itinerary (≤ 3 rounds) | **Cloud Gemini + Google Maps grounding** (`ONLY_IN_CLOUD`) | Live place data; sees only the itinerary |
| Medicine questions | **Cloud Gemini + Google Search grounding**, queued until signal | Never answered on the device |
| Scores + evacuation request (SMS-size, with GPS) | Outbox → Firestore → the contact's private link | Sent automatically when signal returns |

**AI call budget (measured, see PRODUCT.md §2.2):** at most 3 Nano calls per check (usually 2), prompts ≤ ~1,000 tokens, model warmed at app start. Danger words are found by code *before* any AI call, so a red flag never waits for the model. If Nano is missing or slow, a 4-question tap form gives the same score.

## What's in the repo

```
shared/            one source of truth for both platforms
  rules/defaults.json     thresholds, red-flag words, call budget, routing policy (Remote Config can override)
  prompts/pack.json       prompt pack       schemas/*.json   JSON schemas (same on device and cloud)
  fixtures/setA..E        evaluation sets (PRODUCT.md §7)     demo/ebc-pack.json  hand-made Everest Base Camp demo pack
web/               TypeScript + React + Vite PWA (Chrome desktop on-device Nano; offline via service worker)
  src/domain/engine.ts    the rules engine       src/features/  router, check pipeline, pack agent, outbox, app
  src/ui/                 Setup, Today, Check, Result, MapView (MapLibre + PMTiles), Receiver, Eval
android/           Kotlin + Jetpack Compose (Gemini Nano via AICore), same engine in domain/Engine.kt
tools/             bench-nano.js (Nano latency benchmark), build-map.sh (offline map file)
firestore.rules    trips/{t-<20 hex>}: person codes, scores, red-flag ids and GPS only
```

## Run it

**Web**
```bash
cd web && npm install
npm test            # 170 tests: rules engine on fixtures B–E + pipeline guarantees
npm run dev         # http://localhost:5173
```
Without `web/.env.local` the app runs in **DEMO mode**: canned AI (badged "demo"), no cloud. To use Firebase, copy `web/.env.example` to `web/.env.local` and fill in a Firebase web app config + reCAPTCHA Enterprise key, and register the App Check debug token.

**Android**
```bash
cd android
export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home   # or your JDK 17+
./gradlew testDebugUnitTest assembleDebug     # 11 tests on the same shared fixtures
```
Without `android/app/google-services.json` it runs in DEMO mode. On-device Gemini Nano needs a supported phone (Pixel 10/11, Galaxy S26+…); other phones use the tap form offline and the cloud when online.

**Firebase project** (once): enable Firebase AI Logic (Gemini Developer API), App Check (reCAPTCHA Enterprise for web, Play Integrity for Android), Anonymous Auth, Firestore, Remote Config, Hosting. Then `firebase deploy --only firestore:rules,hosting` from the repo root after `npm run build` in `web/`.

**Offline map file** (optional): `tools/build-map.sh` extracts OpenStreetMap vector tiles for the trek's bounding box into `web/public/maps/trek.pmtiles` (Setup downloads it into the browser cache). Without it, the map still shows the route, places, your GPS trail and the way down on a plain background.

## Evaluation

* **Unit tests (both platforms, same files):** set C ascent-plan rules (25 itineraries), set D verdicts / guided tests / descent / SMS, set B red-flag words found by code (30 signs + 30 decoys), set E medicine-question routing (30).
  *Honest note:* the red-flag word list and set B were written together, so 100% on set B by code alone is a regression test, not a measurement. The measurement is the eval page below.
* **Eval page** (`#/eval` in the web app): runs set A (60 symptom descriptions, EN/ES) and set B through Gemini Nano and through cloud Gemini via Firebase AI Logic, and reports per-symptom accuracy, Lake Louise total within ±1, AMS agreement, red-flag recall and latency (p50/p95), downloadable as JSON.
* **Benchmark** (`tools/bench-nano.js`, Chrome 156, 2026-11-24): 267 tokens 0.8 s → 2,096 tokens 3.9 s → 5,162 tokens 9.8 s; the needle was found 3/3 up to ~3,100 tokens and 1/3 at ~5,200; `clone()` 0.7–0.9 s vs 1.7 s new session; first call 7.8 s cold. These numbers set the token budget and the warm-up.

## Safety

Decision support based on published guidelines (Wilderness Medical Society; 2018 Lake Louise AMS score). **Not a medical device.** The app only ever says *OK to continue*, *don't go higher*, or *go down now*; it can make the cautious call stricter, never looser, and always shows which rule fired. All data in this repo is synthetic. The demo pack's coordinates are approximate and not for navigation.

## License

Apache-2.0. Map data © OpenStreetMap contributors.
