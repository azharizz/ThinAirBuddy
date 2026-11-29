# Thin Air Buddy

**Altitude sickness checks, even with no signal.**

Up to 30–40% of trekkers above 4,000 m get altitude sickness. The cure is simple: go down. People still die because the decision happens at night, days from a road, with no signal, and the sick person can't judge themselves (brain swelling causes confusion). Guides already check their clients twice a day, on paper. Thin Air Buddy makes that check offline, consistent, multilingual and shareable.

It is a hybrid-AI buddy for anyone sleeping high: on foot (trek), by road or rail, or on a day trip up. **Today is home**; everything else starts from it:

```
                     ┌──────── Plan (optional: route / manual / AI fill) ───────┐
                     ↓                                                           │
open app ──→ TODAY (where you are, tonight's sleeping altitude, one NEXT button, the day as a timeline)
               │                              ↑ (automatic) GPS track + signal log, all day, no internet
               ↓
            CHECK anyone ──→ RESULT ──green/amber──→ back to Today (amber sets the night re-check alarm)
                                   └──red──→ GOING DOWN (way down = own track reversed, oxygen time left, incident log, handover card)
[whenever there is signal] outbox sends (evacuation first) → web FOLLOW page; the cloud re-checks the plan, writes summaries, drafts the incident report
[pairing, offline] QR: follow link for family/agency · join code for a trekker's own phone · their self-check back by QR
```

Built for **#BuildHybridAI 2026** with **Firebase AI Logic** hybrid inference: Gemini Nano on the device, Gemini in the cloud. **Android (on the trail) + Web (plan at home, follow dashboard, full laptop demo).**

## Why hybrid, and why AI never decides

| Job | Where (mode) | Why |
|---|---|---|
| The person's own words → 4 Lake Louise symptoms (JSON), one follow-up, the plain-words explanation, incident-log events, the handover card | **Gemini Nano only** (`ONLY_ON_DEVICE` + our own guard against SDK#10635) | Health words are private; no signal up there. No Nano → tap form / fixed text, **never** a silent cloud call |
| Plan from typed or spoken text | `PREFER_IN_CLOUD`: cloud with signal, Nano offline | No health data; the AI only names places, the offline gazetteer gives the altitudes, unknown ones stay blank |
| Plan re-check (Maps grounding), medicine answers (Search grounding), follower summaries in their language, trip review, incident-report draft | `ONLY_IN_CLOUD`, automatically when signal returns | Needs live data or a bigger model; gets only code-assembled facts (codes, scores, places), never names, words or the trail |
| **Every decision**: Lake Louise score, red flags, walk/breath tests, ascent rules, sleeping altitude from the GPS track, descent target and ETA, oxygen time left, reminders, the Next button | **Fixed code** (`domain/`), same golden tests on web and Android | Testable, explainable, works with no AI at all |

`PREFER_ON_DEVICE` is never used: its silent cloud fallback is exactly what health text must never get. **Call budget:** ≤ 3 Nano calls per check (usually 2), prompts ≤ ~1,000 tokens, the GPS track reaches a model only as ~150 tokens of "track facts". Red-flag words are found by code before any AI call. The "Where AI ran" panel (code icon, top right) lists every call, where it ran and why.

## Run it

**Web** (Chrome desktop; on-device Gemini Nano where available)
```bash
cd web && npm install
npm test            # 193 tests: rules + oxygen + track facts + plan + pairing + pipeline guarantees
npm run dev         # http://localhost:5173
```
The Firebase project is **thinairbuddy** (config in `web/.env.local`, never committed): every AI answer is real Gemini (Nano on the device via Chrome's built-in model, Gemini in the cloud via Firebase AI Logic) and the outbox writes to real Firestore. Without the config there is no AI at all (tap form only), never canned answers. The **Simulator** rail (right edge, outside the app UI) changes only the inputs a laptop can't produce: clock, GPS walk, losing signal, night low, oxygen gauge reads, the synthetic people and their words; it can also break the real AI on purpose (no Nano, slow or failing cloud) to show the fallbacks. Its "What the code did" block shows the real reaction. The project stays on the free Spark plan: Maps/Search grounding isn't included there (429), so the plan re-check and medicine answers are asked without the tool and shown with "no sources". The giraffe's moods (idle, happy, worried, alarm, cold, sleepy, thinking, listening) follow the app's state; `#/mascots` shows them all.

**Anywhere in the world.** The 5 routes are only quick-start templates. Any place can be planned: typing a name (with signal) shows matches with region and distance, and one tap fills the position and the ground altitude from the elevation grid (GeoNames place search and elevation via [Open-Meteo](https://open-meteo.com), no key); a map pin also fills the altitude when it is empty; AI-filled days are looked up the same way. Places found online are kept on the phone, so they fill offline later, and tonight's missing altitude is filled from GPS on arrival. **Maps:** the 5 bundled areas are Protomaps extracts; anywhere else the map is [OpenFreeMap](https://openfreemap.org) (OpenMapTiles schema), and "Download map" saves the plan's own area for no signal, following OpenFreeMap's offline terms (each user-started download at most 3,000 tiles and 50 MB, 4 requests at a time; long trips are split into parts). **Weather:** night lows for every planned place, 16 days ahead, refreshed every 3 h on signal and whenever the plan's places change; a change of 3 °C or more since the earlier forecast is shown ("Colder than the earlier forecast: -8 → -13 °C"), and an old forecast is greyed and explained. **Photo:** a picture of a printed or handwritten itinerary goes to cloud Gemini (needs signal), which fills the days. **Barometer (Android):** when GPS gives no altitude, the phone's barometer fills in, calibrated against the last good GPS altitude.

**Android** (Kotlin + Jetpack Compose)
```bash
cd android
export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home   # any JDK 17+
./gradlew testDebugUnitTest assembleDebug     # 19 tests on the same shared files
```
Without `android/app/google-services.json` it runs in DEMO mode (Plan → Load Dawa's group). On-device Gemini Nano needs a supported phone (Pixel 10/11, Galaxy S26+…); other phones use the tap form offline. The package name is still `org.altitudetrekguard` (the old working name).

**Firebase project** (once): enable AI Logic (Gemini Developer API), App Check (reCAPTCHA Enterprise / Play Integrity), Anonymous Auth, Firestore, Remote Config, Hosting; then `firebase deploy --only firestore:rules,hosting` after `npm run build` in `web/`.

## What's in the repo
```
shared/   one source of truth for both platforms: rules/defaults.json (thresholds, routing policy; Remote Config overrides),
          prompts/pack.json, schemas/*.json (same on device and cloud), routes/routes.json (routes + offline gazetteer),
          fixtures/setA..E (evaluation), demo/ebc-pack.json (clinics/helipads for the demo route)
web/      src/domain   engine (score, red flags, tests), plan, oxygen, track (track facts), history (opening question)
          src/features app controller, check pipeline, inference router, outbox, today (Next + timeline), pairing (QR), weather, demo
          src/ui       Today, Plan, Check, Result, Down, Pair, Follow (web), Eval
android/  same domain in domain/{Engine,V3}.kt, controller in features/TrekApp.kt, Compose UI in ui/MainActivity.kt
mock/     the clickable UX mock (no backend) the apps were built from
```

## Evaluation
* **Golden tests, both platforms:** ascent-plan rules incl. rest days, vehicle jumps and day visits (sets C, M), verdicts/tests/SMS (D), oxygen incl. cold correction and leak detection (H, L), opening question from history (K), sleeping altitude, arrival, ETA and nearest signal from a replayed track (G), red-flag words (B), medicine routing (E).
* **Eval page** (`#/eval`): runs set A (60 symptom descriptions, EN/ES) and set B through Gemini Nano and cloud Gemini via Firebase AI Logic: per-symptom accuracy, Lake Louise ±1, red-flag recall, latency.
* **Benchmark** (`tools/bench-nano.js`, Chrome, 2026-11-24): 267 tokens 0.8 s → 5,162 tokens 9.8 s; first call 7.8 s cold. These set the token budget and the warm-up.

## Safety
Decision support based on published guidelines (WMS 2024; 2018 Lake Louise AMS score). **Not a medical device.** The app only ever says *OK to continue*, *don't go higher* or *go down now*, always shows the rule that fired, never sets an oxygen flow or a dose, and oxygen never turns a red verdict green. All data in this repo is synthetic.

## Credits
Apache-2.0. Place and map data © OpenStreetMap contributors (ODbL); map tiles built with [Protomaps](https://protomaps.com) and served by [OpenFreeMap](https://openfreemap.org) (© OpenMapTiles); places from GeoNames (CC BY 4.0) via Open-Meteo; MapLibre (BSD-3-Clause). Weather: [Open-Meteo](https://open-meteo.com) (CC BY 4.0). QR: qrcode-generator (MIT), ZXing (Apache-2.0).
