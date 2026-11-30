<p align="center">
  <img src="https://raw.githubusercontent.com/azharizz/ThinAirBuddy/main/submission/assets/banner.png" alt="Thin Air Buddy: know when to go down, even with no signal" width="100%">
</p>

# Thin Air Buddy

## Know when to go down, even with no signal.

**Thin Air Buddy** is an altitude-sickness buddy for anyone going high: trekkers, road trips over high passes, cable cars into thin air, solo or with a whole group. It checks **everyone**, in their own words and their own language, and says clearly when it's time to **go down**, even days from a road with no signal. Built on **Firebase AI Logic hybrid inference**: **Gemini Nano on the phone** when the job is private or offline, **Gemini in the cloud** when there is signal and the job is heavy, and published medical rules for every verdict. **Android on the trail, the web at home.**

<p align="center">
  <a href="https://github.com/azharizz/ThinAirBuddy"><img src="https://img.shields.io/badge/OPEN%20SOURCE-1D2742?style=for-the-badge&logo=github&logoColor=white" alt="Source repository"></a>
  <a href="https://thinairbuddy.web.app"><img src="https://img.shields.io/badge/LIVE%20APP-thinairbuddy.web.app-D23C2F?style=for-the-badge&logo=firebase&logoColor=F6C445" alt="Live app"></a>
  <img src="https://img.shields.io/badge/ANDROID%20%C2%B7%20WEB%20%C2%B7%20FIREBASE%20AI%20LOGIC-F6C445?style=for-the-badge" alt="Android, Web, Firebase AI Logic">
</p>

## Inspiration

**The cure for altitude sickness is simple: go down.** 

Up to **30–40% of trekkers above 4,000 m** get altitude sickness, and it can start at **2,500 m**. On Kilimanjaro, **75%** of one group got it, mostly from climbing too fast. Nepal counted **257 altitude-sickness incidents and 72 deaths in six years**. And it isn't only trekkers: a jeep over a Ladakh pass or a cable car to 4,500 m puts people in the same thin air in hours.

The deaths happen in the gap between knowing and deciding. The decision comes **at night, days from a road, with no signal**, and the sick person is the last to notice, because brain swelling (HACE) causes confusion. Guides already check their clients twice a day, **on paper**. A group isn't safe by itself either: in a classic Nepal study, 8 of 10 altitude deaths happened in organized groups.

We wanted the guide's check, done the same way every time, for **every person**, in their own language, on the phone that's already in their pocket, and working in exactly the place where nothing else does.

## What it does

<p align="center">
  <img src="https://raw.githubusercontent.com/azharizz/ThinAirBuddy/main/submission/assets/film-hero.gif" alt="Thin Air Buddy: the chullo giraffe, solo or a whole group, built with Firebase AI Logic" width="100%">
</p>

| Thin Air Buddy | What it does | Why it matters |
| --- | --- | --- |
| **1 · Plan any trip** | Pick a route, type the days, or paste any itinerary in any words. Gemini fills every day, the app adds the altitudes, and the chart flags every night that climbs too fast. | Climbing too fast is the #1 cause. It's caught at home, before anyone leaves. |
| **2 · No plan? No problem.** | Planning is optional. Open the app and go: **Today** is home. GPS records where you really sleep each night, tonight's altitude fills itself in on arrival, the ascent rules run on your real track, and anyone can be checked at any moment. A plan, if you make one, can be added any time, even mid-trip. | Real trips change, and plenty of people never plan at all. The safety net works either way. |
| **3 · Ready for no signal** | One tap saves the places, the night temperatures and the map on the phone. With no signal, Gemini Nano fills plans on the device. | The app is built for exactly where the network ends. |
| **4 · GPS as evidence** | GPS records the way up, the real sleeping altitude every night and where the signal worked, with no internet. When signal returns, the cloud re-checks the plan. | Sleeping altitude is what the rules count, and it's measured, not guessed. |
| **5 · Check anyone, offline** | Sofia says how she feels, in Spanish. **Gemini Nano reads her words on the phone** into the four official Lake Louise symptoms; code scores them with a guided heel-to-toe walk; Nano explains the verdict in her language. | The sick person can't judge themselves, so anyone can check anyone, in under four seconds. |
| **6 · Go down now** | A danger sign (confused, can't walk straight) switches the app into a descent guide: the way down on the saved map, oxygen time left, a timed incident log, a handover card for rescuers, and the nearest spot where data worked. | The right action, instantly, when the person in charge is scared and cold. |
| **7 · Evacuation first** | At the first bar of signal, the outbox sends by itself, in order: evacuation request, checks, questions. | The message that saves a life never waits behind a photo upload. |
| **8 · Family and agency follow** | Sofia's daughter reads an update **in Spanish**, written by Gemini in the cloud; the agency gets a **cloud-drafted incident report** to approve. | People at home know, and the evacuation has an honest record. |
| **9 · Proof of where AI ran** | The **Where AI ran** panel logs every AI call: what, where, and how long. The eval page runs the same tests through both engines. | Hybrid you can see and check, not just claim. |

## How we used Firebase AI Logic

<p align="center">
  <img src="https://raw.githubusercontent.com/azharizz/ThinAirBuddy/main/submission/assets/hybrid-lanes.gif" alt="Three lanes: Gemini Nano on the phone, fixed code, and Gemini in the cloud waiting in the outbox until signal returns" width="100%">
</p>

The reason for hybrid comes from the user's situation: **no signal up high, health data in every check, and heavy jobs that need the cloud**. So every job has one right place, chosen by our own router from one shared policy, and every call goes through **Firebase AI Logic** with one model instance per mode:

| Job | Where | Mode | Why |
| --- | --- | --- | --- |
| Her words → 4 symptom scores, one follow-up, the plain-words explanation, incident-log events, the handover card | 🟢 **Gemini Nano, on the phone** | `ONLY_ON_DEVICE` + our own feature-detect guard | Health words are private and there is no signal. No Nano → a 4-question tap form, never a silent cloud call |
| A plan from any text | 🔵 Cloud with signal · 🟢 Nano offline | `PREFER_IN_CLOUD` | No health data; the AI names places, the gazetteer and elevation grid give the altitudes |
| Plan re-check, medicine questions, family updates in their language, trip review, incident report, itinerary photos | 🔵 **Gemini 3.5 Flash-Lite / 3.8 Flash** | `ONLY_IN_CLOUD`, automatically when signal returns | Bigger model or live data; it receives codes, scores and places, never names, words or the trail |
| Lake Louise score, danger signs, walk and breath tests, ascent rules, sleeping altitude, oxygen time, descent ETA | ⚪ **Fixed code** | no AI | Published guidelines, the same golden tests on web and Android |

We never use `PREFER_ON_DEVICE`: its silent cloud fallback is exactly what health text must never get. The same JSON schema is used on both sides (`responseConstraint` on the device, `responseJsonSchema` in the cloud). **App Check** (reCAPTCHA Enterprise, Play Integrity), **Cloud Firestore** (offline outbox and follow page), **Remote Config** (thresholds, routing, prompts), **Anonymous Auth** and **Hosting** complete the Firebase side.

### Every AI job in the app

Twelve jobs, each with its own mode, schema and fallback, all routed by one policy shared by Android and the web ([`shared/rules/defaults.json`](https://github.com/azharizz/ThinAirBuddy/blob/main/shared/rules/defaults.json)):

| # | Job | When it runs | Firebase AI Logic mode · model | Output (JSON schema) | If it can't run |
| --- | --- | --- | --- | --- | --- |
| 1 | **Words → symptoms** | Every check | `ONLY_ON_DEVICE` · Gemini Nano | `symptoms`: 4 Lake Louise scores, hints, “unclear” | 4-question tap form |
| 2 | **Follow-up question** | Only when the words are unclear | `ONLY_ON_DEVICE` · Gemini Nano | `followup`: which symptom, one question | Tap form |
| 3 | **Explain the result** | After every verdict | `ONLY_ON_DEVICE` · Gemini Nano | `explain`: title + plain words, in their language | Fixed template text |
| 4 | **Incident log** | Spoken or typed notes during the descent | `ONLY_ON_DEVICE` · Gemini Nano | `incident`: timed events (oxygen, medicine, notes); any number that wasn't said becomes “?” | Note saved as typed |
| 5 | **Handover card** | For the clinic or helicopter crew | `ONLY_ON_DEVICE` · Gemini Nano | `explain`: sentences from code facts only | Fixed template card |
| 6 | **Plan from text** | Typed, spoken or pasted itinerary | `PREFER_IN_CLOUD` · 3.5 Flash-Lite, Gemini Nano offline (20 s budget) | `planFill`: days, places, rest days | Manual editor |
| 7 | **Plan from a photo** | A printed or handwritten itinerary | `ONLY_IN_CLOUD` · 3.5 Flash-Lite, **image input** | `planFill` | Waits for signal |
| 8 | **Plan re-check** | Automatically when signal returns | `ONLY_IN_CLOUD` · **3.8 Flash** + **Google Maps grounding**, fed the plan, the code's rule warnings and ~150 tokens of track facts | `recheck`: note + up to 3 code-validated fixes, one tap to apply | Queued until signal |
| 9 | **Medicine questions** | “Can I take ibuprofen with my pill?” | `ONLY_IN_CLOUD` · 3.5 Flash-Lite + **Google Search grounding** | `medAnswer`: answer + caution, in their language | Queued, never answered offline |
| 10 | **Family update** | Each time new checks reach the cloud | `ONLY_IN_CLOUD` · 3.5 Flash-Lite | `summary`: in the follower's language | Codes and scores shown as they are |
| 11 | **Trip review** | For followers, per person | `ONLY_IN_CLOUD` · 3.5 Flash-Lite | `summary` | Scores shown as they are |
| 12 | **Incident report draft** | Automatically when an evacuation request syncs | `ONLY_IN_CLOUD` · **3.8 Flash** | `report`: summary + timeline, for the agency to approve | A draft from the phone records, no AI |

### What we built on top of the SDK

The SDK switches only on availability. Everything that makes the hybrid **safe and fast** is our own code around Firebase AI Logic ([`inferenceRouter.ts`](https://github.com/azharizz/ThinAirBuddy/blob/main/web/src/features/inferenceRouter.ts), [`firebaseAiLogic.ts`](https://github.com/azharizz/ThinAirBuddy/blob/main/web/src/adapters/firebaseAiLogic.ts), [`FirebaseAiLogicInference.kt`](https://github.com/azharizz/ThinAirBuddy/blob/main/android/app/src/main/java/org/altitudetrekguard/adapters/FirebaseAiLogicInference.kt)):

- **One path for every call:** decide the mode → check the token budget → privacy guard → Firebase AI Logic → timeout fallback → JSON schema validation → log it.
- **Privacy guard, twice.** Before the call, our own check that Gemini Nano really is on this device. After the call, `inferenceSource` must say `ON_DEVICE` for an on-device-only job, or the answer is thrown away. Health words have no cloud fallback at all.
- **Content routing, not just availability.** A non-health prompt that's too big for a fast Nano answer (over ~1,000 tokens) goes to the cloud when there's signal; a health prompt is trimmed instead and stays on the phone.
- **Fallbacks in both directions.** Nano slow on a non-health job → the cloud takes it. Cloud slow or failing on a plan → Nano takes it. An overloaded 3.8 Flash → 3.5 Flash-Lite. No signal → cloud jobs wait in the outbox and run by themselves later.
- **Same schema on both engines:** `responseConstraint` on the device and `responseJsonSchema` in the cloud, from the same 12 files in `shared/schemas/`. Every answer is validated before the app uses it.
- **Grounding with a graceful edge.** The plan re-check uses Google Maps grounding and medicine answers use Google Search grounding, with sources shown. On the free plan the same model answers without the tool, labelled “no sources”.
- **Fast Nano.** The model download starts from a user tap, Nano is warmed at app start (7.8 s cold, measured), a call made while it's loading waits for it, and each job has its own timeout (8 s, 20 s for plans).
- **Badges and “Where AI ran”.** Every result shows where it ran, using `inferenceSource` from the response. Every call is logged with its job, engine, reason (private, offline, no signal, too big, device slow, cloud slow…) and time in ms.
- **Remote Config.** The routing policy, thresholds and the whole prompt pack ship as in-app defaults and can be updated from Remote Config, merged key by key, with no app release.
- **App Check** protects every AI Logic call: reCAPTCHA Enterprise on the web, Play Integrity on Android.

### One check, offline

<p align="center">
  <img src="https://raw.githubusercontent.com/azharizz/ThinAirBuddy/main/submission/assets/check-pipeline.gif" alt="One check: her words, a code danger-word scan, Gemini Nano words to symptoms, the Lake Louise score, the verdict, and a Nano explanation in her language" width="100%">
</p>

1. **Listen.** The person (or whoever is with them) speaks or types. The first question uses their last check: “At 12:20 you had a moderate headache. Better, same or worse?”
2. **Danger words first.** Code scans for confusion, can't walk straight, breathless at rest, before any AI call.
3. **Words → symptoms.** Gemini Nano, `ONLY_ON_DEVICE`, returns the four Lake Louise symptoms as JSON. One follow-up only if unclear; every score can be corrected with a tap.
4. **Score and tests.** Code computes the 2018 Lake Louise score with the heel-to-toe walk and breath count.
5. **Verdict.** OK · don't go higher (with a night re-check alarm) · go down now. The rule that fired is always shown.
6. **Explain.** Gemini Nano writes plain words in her language, with an English line for the guide.

At most **3 Nano calls per check**, prompts under ~1,000 tokens, and the GPS track reaches a model only as ~150 tokens of “track facts”.

## Product walkthrough

<table>
  <tr>
    <td width="50%"><img src="https://raw.githubusercontent.com/azharizz/ThinAirBuddy/main/submission/assets/film-plan.gif" alt="Plan at home: the chart flags a night that climbs too fast; Gemini fills a pasted itinerary"><br><sub><strong>1 · Plan at home.</strong> The chart flags the night that climbs too fast; Gemini fills any itinerary.</sub></td>
    <td width="50%"><img src="https://raw.githubusercontent.com/azharizz/ThinAirBuddy/main/submission/assets/film-offline.gif" alt="Map saved on the phone; offline, Gemini Nano gives the same result; the Where AI ran log"><br><sub><strong>Ready for no signal.</strong> Map saved; offline, Gemini Nano gives the same result, and the app's log proves it.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="https://raw.githubusercontent.com/azharizz/ThinAirBuddy/main/submission/assets/film-phone.gif" alt="One QR scan; Today on the trail; your way up by GPS; plan check by Gemini in the cloud"><br><sub><strong>2 · On the phone.</strong> One QR scan, GPS records the way up, the cloud re-checks the plan.</sub></td>
    <td width="50%"><img src="https://raw.githubusercontent.com/azharizz/ThinAirBuddy/main/submission/assets/film-check.gif" alt="Sofia's Spanish words, Gemini Nano on the device, the heel-to-toe walk, don't go higher"><br><sub><strong>3 · Check everyone, offline.</strong> Her Spanish words → Gemini Nano → Lake Louise → don't go higher.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="https://raw.githubusercontent.com/azharizz/ThinAirBuddy/main/submission/assets/film-descent.gif" alt="The way down, a timed incident log, a handover card, the nearest signal"><br><sub><strong>4 · When it's serious.</strong> The way down, oxygen left, an incident log, a handover card.</sub></td>
    <td width="50%"><img src="https://raw.githubusercontent.com/azharizz/ThinAirBuddy/main/submission/assets/film-signal.gif" alt="Back in signal: the evacuation request first, the pill question answered in Spanish, the family update, the agency report"><br><sub><strong>5 · Back in signal.</strong> The evacuation leaves first; the cloud answers, translates and drafts the report.</sub></td>
  </tr>
</table>

| Today, on the trail | Check, in her language | Go down now | The way down |
| --- | --- | --- | --- |
| ![Today at 4,018 m with the next step](https://raw.githubusercontent.com/azharizz/ThinAirBuddy/main/submission/screenshots/phone-today.jpg) | ![Check in Spanish](https://raw.githubusercontent.com/azharizz/ThinAirBuddy/main/submission/screenshots/phone-check-spanish.jpg) | ![Go down now, evacuation request queued](https://raw.githubusercontent.com/azharizz/ThinAirBuddy/main/submission/screenshots/phone-go-down.jpg) | ![Going down with the saved map](https://raw.githubusercontent.com/azharizz/ThinAirBuddy/main/submission/screenshots/phone-way-down.jpg) |

| Plan any trip (web) | Family follows, in Spanish (web) |
| --- | --- |
| ![Plan your trip with the altitude chart](https://raw.githubusercontent.com/azharizz/ThinAirBuddy/main/submission/screenshots/web-plan.jpg) | ![Follow page in Spanish with the cloud summary](https://raw.githubusercontent.com/azharizz/ThinAirBuddy/main/submission/screenshots/web-follow-spanish.jpg) |

<p align="center">
  <img src="https://raw.githubusercontent.com/azharizz/ThinAirBuddy/main/submission/screenshots/web-where-ai-ran.jpg" alt="Where AI ran: the plan filled by Gemini Nano with no signal, on this device, 10,106 ms" width="88%">
</p>

## How we built it

<p align="center">
  <img src="https://raw.githubusercontent.com/azharizz/ThinAirBuddy/main/submission/assets/architecture.gif" alt="Architecture: Android and web on Firebase AI Logic with Gemini Nano and Gemini cloud, shared fixed code, and Firebase App Check, Auth, Firestore, Remote Config and Hosting; the outbox sends evacuation first when signal returns" width="100%">
</p>

| Technology | Role |
| --- | --- |
| **Firebase AI Logic** | All AI: Gemini Nano on the device (Chrome's built-in model on the web, on-device Gemini Nano on Android), Gemini 3.5 Flash-Lite and 3.8 Flash in the cloud. |
| **App Check · Anonymous Auth** | reCAPTCHA Enterprise and Play Integrity; no account, no email. |
| **Cloud Firestore** | The offline outbox (evacuation first) and the follow page. |
| **Remote Config** | Thresholds, routing policy and the prompt pack, so rules can be tuned without a release. |
| **Firebase Hosting** | The web app at thinairbuddy.web.app. |
| **Android** · Kotlin, Jetpack Compose | On the trail: GPS, barometer, signal log, ZXing QR pairing offline, re-check alarms. |
| **Web** · React 19.3, Vite 8.3 PWA, TypeScript | Plan at home, the follow page, the full check flow in Chrome, the eval page. |
| **MapLibre · Protomaps · OpenFreeMap · Open-Meteo** | Offline maps, place search, the elevation grid and night-low forecasts. |
| **`shared/`** | One source of truth for both apps: rules, prompts, 12 JSON schemas, routes and an offline gazetteer, and the eval fixtures. |

**Measured, not assumed.** On the app's own eval page, the same 60 symptom descriptions (English + Spanish) went through both engines via Firebase AI Logic:

| | 🟢 Gemini Nano · on the phone, offline | 🔵 Gemini · cloud, online |
| --- | --- | --- |
| All 4 symptoms exactly right | **70%** | **71.7%** |
| Symptom score within ±1 | **93.3%** | **95%** |
| Danger signs caught | **100%** | **100%** |
| Time per answer | 2.6 s | 1.2 s |

**30 / 30** medicine questions went to the cloud and none were answered on the device. Our Gemini Nano benchmark (267 tokens in 0.8 s → 5,162 tokens in 9.8 s; 7.8 s for the first call) set the token budget, the warm-up at app start and the 3-call limit. **208 web tests and 24 Android tests** run the same golden cases.

## Challenges we ran into

- **Keeping health words on the device, for sure.** `ONLY_ON_DEVICE` alone wasn't enough on the web, so we added our own feature-detect guard and a test, and moved every health job off `PREFER_ON_DEVICE`. No Nano means a tap form, never a quiet trip to the cloud.
- **A small model in a high-stakes job.** We let Gemini Nano do what it's great at (understanding words, explaining in plain language) and kept every decision in fixed, tested code. Danger words are found by code before any AI call.
- **Fitting Nano's budget.** We measured latency against prompt size, then capped prompts at ~1,000 tokens, reused sessions, warmed the model at start, and summarized the GPS track into ~150 tokens of facts.
- **Two platforms, one truth.** Rules, prompts, schemas and test fixtures live once in `shared/`, so Android and the web give the same verdict for the same person.
- **Signal that comes and goes.** The outbox orders everything by priority and the evacuation request always leaves first. The app learns where the signal worked from the group's own track.

## Accomplishments that we're proud of

<p align="center">
  <img src="https://raw.githubusercontent.com/azharizz/ThinAirBuddy/main/submission/assets/film-proof.gif" alt="The eval page: Gemini Nano and Gemini cloud on the same 60 descriptions, and 30 out of 30 medicine questions sent to the cloud" width="80%">
</p>

- A complete product on **two platforms**, Android and the web, from planning at home to a descent at 3,770 m to a family update in Spanish.
- **Gemini Nano offline scores almost as well as the cloud** on our own eval set, and catches 100% of danger signs.
- **Hybrid you can see:** a badge on every AI result, and the Where AI ran log one tap away on every screen.
- An honest, timestamped incident record that a clinic or insurer can trust.

## What we learned

The most useful thing AI can do at 4,000 m isn't to decide. It's to **listen** to a frightened, cold person in their own language, turn their words into something a rule can score, and **explain** the result kindly, all without a signal. The hard engineering lives in the boundaries: what may leave the phone, what must wait for signal, and what only fixed rules may say.

## What's next

- More on-device languages as Gemini Nano adds them.
- Bluetooth phone-to-phone sync for the group, and readings from watches and pulse oximeters.

## Built during #BuildHybridAI

Thin Air Buddy was designed and built during the submission period (Nov 11–30, 2026): the product, both apps, the shared rules, the eval sets and the film. A few low-level pieces (the Firebase AI Logic adapter, the inference router and the outbox pattern) are shared with our other #BuildHybridAI 2026 entry, *Nobody Missing*, and were adapted here.

## Try it

- **Live app:** [thinairbuddy.web.app](https://thinairbuddy.web.app) in Chrome on a desktop or laptop. Open the **Simulator** rail on the right edge to plan a trip, add made-up people, walk the group up, lose the signal, and run a check; then **Back home → Open the family view**.
- **Source:** [github.com/azharizz/ThinAirBuddy](https://github.com/azharizz/ThinAirBuddy) (Apache-2.0), with build steps for the web and Android apps.

<sub>Decision support from published guidelines (2018 Lake Louise AMS Score, WMS 2024); not a medical device: a guide or doctor decides. All people in the demo are made up.</sub>
