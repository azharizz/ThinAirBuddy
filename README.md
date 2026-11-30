<p align="center">
  <img src="submission/assets/banner.png" alt="Thin Air Buddy: know when to go down, even with no signal. Gemini Nano on the phone, Gemini in the cloud, Lake Louise rules." width="100%">
</p>

<div align="center">
  <h1>Thin Air Buddy</h1>
  <p><strong>An altitude-sickness buddy that checks everyone in your group and tells you when to go down, even with no signal.</strong></p>
  <p><em>Gemini Nano on the phone when it's private or offline. Gemini in the cloud when there's signal and the job is heavy.<br>Published medical rules make every call.</em></p>
  <p>
    <a href="submission/submission-description.md"><img src="https://img.shields.io/badge/SUBMISSION%20DESCRIPTION-D23C2F?style=for-the-badge&logoColor=white" alt="Read the submission description"></a>
    <a href="https://thinairbuddy.web.app"><img src="https://img.shields.io/badge/LIVE%20APP-thinairbuddy.web.app-1D2742?style=for-the-badge&logo=firebase&logoColor=F6C445" alt="Live app on Firebase Hosting"></a>
    <a href="https://firebasehybridaihackathon.devpost.com/"><img src="https://img.shields.io/badge/%23BUILDHYBRIDAI%202026-F6C445?style=for-the-badge&logoColor=1D2742" alt="#BuildHybridAI 2026"></a>
  </p>
  <p>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-1F9D61.svg" alt="Apache 2.0 license"></a>
    <img src="https://img.shields.io/badge/Firebase%20AI%20Logic-hybrid%20inference-F6C445.svg" alt="Firebase AI Logic hybrid inference">
    <img src="https://img.shields.io/badge/Gemini%20Nano-on%20device-1F9D61.svg" alt="Gemini Nano on device">
    <img src="https://img.shields.io/badge/Gemini%203.5%20Flash--Lite%20%C2%B7%203.8%20Flash-cloud-2F7DE1.svg" alt="Gemini in the cloud">
    <img src="https://img.shields.io/badge/Android-Kotlin%20%2B%20Compose-3DDC84.svg" alt="Android, Kotlin and Jetpack Compose">
    <img src="https://img.shields.io/badge/Web-React%2019.3%20%C2%B7%20Vite%208.3%20PWA-61DAFB.svg" alt="React 19.3 and Vite 8.3 PWA">
  </p>
  <p>
    <img src="https://img.shields.io/badge/App%20Check-reCAPTCHA%20Enterprise%20%C2%B7%20Play%20Integrity-27375A.svg" alt="App Check">
    <img src="https://img.shields.io/badge/Cloud%20Firestore-offline%20outbox-27375A.svg" alt="Cloud Firestore">
    <img src="https://img.shields.io/badge/Remote%20Config-rules%20%26%20routing-27375A.svg" alt="Remote Config">
    <img src="https://img.shields.io/badge/Auth-anonymous-27375A.svg" alt="Anonymous Auth">
    <img src="https://img.shields.io/badge/tests-208%20web%20%C2%B7%2024%20Android-1F9D61.svg" alt="208 web tests and 24 Android tests">
    <img src="https://img.shields.io/badge/maps-MapLibre%20%C2%B7%20offline-8A5426.svg" alt="MapLibre offline maps">
  </p>
  <p>
    <a href="submission/submission-description.md">Submission</a> ·
    <a href="#-why-hybrid">Why hybrid</a> ·
    <a href="#one-check-step-by-step">One check</a> ·
    <a href="#see-the-product">See the product</a> ·
    <a href="#how-it-is-built">Architecture</a> ·
    <a href="#-measured">Measured</a> ·
    <a href="#-run-locally">Run locally</a>
  </p>
  <p><sub>Plan at home → GPS records the way up → check anyone, offline → danger sign: go down now → first bar of signal: evacuation request first</sub></p>
</div>

> [!IMPORTANT]
> Thin Air Buddy is decision support built on published guidelines (2018 Lake Louise AMS Score, Wilderness Medical Society 2024). It only ever says **OK to continue**, **don't go higher** or **go down now**, always shows the rule that fired, and never sets an oxygen flow or a drug dose. A guide or doctor decides. Every person in the demo (Sofia, Tom) is made up.

<details>
<summary><kbd>Contents</kbd></summary>

- [At a glance](#-at-a-glance)
- [The problem](#the-problem)
- [Why hybrid](#-why-hybrid)
- [One check, step by step](#one-check-step-by-step)
- [See the product](#see-the-product)
- [The film, scene by scene](#the-film-scene-by-scene)
- [Eight things Thin Air Buddy does](#eight-things-thin-air-buddy-does)
- [How it is built](#how-it-is-built)
- [Measured](#-measured)
- [Try it](#try-it)
- [Run locally](#-run-locally)
- [Good to know](#good-to-know)
- [Built during #BuildHybridAI](#built-during-buildhybridai)
- [Repository map](#repository-map)
- [License and credits](#license-and-credits)

</details>

## 🦒 At a glance

<table>
  <tr>
    <td width="20%" align="center"><strong>01 / PLAN</strong><br><br>Pick a route, type the days, or paste any itinerary. Gemini fills it; the chart flags any night that climbs too fast.</td>
    <td width="20%" align="center"><strong>02 / TRACK</strong><br><br>GPS records the way up, the real sleeping altitude and where the signal worked. No internet needed.</td>
    <td width="20%" align="center"><strong>03 / CHECK</strong><br><br>Anyone checks anyone, in their own words. Gemini Nano reads them on the phone; the Lake Louise score decides.</td>
    <td width="20%" align="center"><strong>04 / GO DOWN</strong><br><br>A danger sign turns the app into a descent guide: the way down, oxygen time left, incident log, handover card.</td>
    <td width="20%" align="center"><strong>05 / SIGNAL</strong><br><br>At the first bar, the outbox sends by itself, the evacuation request first. Family and the agency follow on the web.</td>
  </tr>
</table>

<p align="center">
  <img src="submission/assets/film-hero.gif" alt="Thin Air Buddy launch film: the chullo giraffe, the name, and the two engines: Gemini Nano on the phone and Gemini in the cloud" width="100%">
</p>

<p align="center"><sub>Treks, road trips over high passes, cable cars into thin air. Solo or with a group. Android on the trail, the web at home.</sub></p>

## The problem

Altitude sickness can start above **2,500 m**, and up to **30–40% of trekkers above 4,000 m** get it ([Clinician](https://www.clinician.com/articles/16421-altitude-sickness-and-adventure-travel); [AAFP / WMS](https://www.aafp.org/afp/2020/0415/p505.html)). On Kilimanjaro, **75%** of one group of 130 trekkers got it, mostly from climbing too fast ([PubMed 19115914](https://pubmed.ncbi.nlm.nih.gov/19115914/)). Nepal counted **257 altitude-sickness incidents and 72 deaths in six years** ([Nepalnews](https://english.nepalnews.com/?p=183512)).

The cure is simple: **go down** ([JTS 2024](https://jts.health.mil/assets/docs/cpgs/Altitude_Emergencies_Prehospital_Environment_05_Mar_2024_ID95_v1.2.pdf)). People still die because the decision happens **at night, days from a road, with no signal**, and the sick person is the last to notice: brain swelling (HACE) causes confusion, so they can't judge themselves. Guides already check their clients twice a day, **on paper** ([Kilimanjaro operators](https://ultimatekilimanjaro.com/daily-health-checks/)).

Thin Air Buddy asks one question:

> Can a phone with no signal check every person in the group the same way a trained guide would, and say clearly when it's time to go down?

## ⚡ Why hybrid

The reason for hybrid comes from where people are, not from the technology:

- **Up high there is no signal**, so the check, the verdict and the descent guide have to run **on the phone**.
- **Symptoms and medicines are health data**, so the words people say stay **on the phone**.
- **Plans, re-checks, medicine answers, translations and reports** need a bigger model and live data, so they run **in the cloud**, at home or the moment signal returns.

<p align="center">
  <img src="submission/assets/hybrid-lanes.gif" alt="Animated diagram: three lanes. Gemini Nano on the phone reads words, asks one follow-up, explains, writes the incident log and handover card, and fills plans offline. Fixed code runs the Lake Louise score, danger signs, guided tests, ascent rules, sleeping altitude and oxygen time. Gemini in the cloud waits in the outbox with no signal, then plans, re-checks, answers medicine questions, writes family updates and drafts the incident report when signal returns." width="100%">
</p>

Every AI call goes through **Firebase AI Logic**, with one model instance per mode, chosen per job by our own router ([`web/src/domain/router.ts`](web/src/domain/router.ts), [`android/.../domain/Router.kt`](android/app/src/main/java/org/altitudetrekguard/domain/Router.kt)) from one shared policy ([`shared/rules/defaults.json`](shared/rules/defaults.json)):

| Job | Where it runs | Firebase AI Logic mode | Why there |
| --- | --- | --- | --- |
| Her own words → 4 Lake Louise symptoms (JSON), one follow-up, the plain-words explanation, incident-log events, the handover card | 🟢 **Gemini Nano, on the phone** | `ONLY_ON_DEVICE` + our own feature-detect guard | Health words are private and there is no signal up there. No Nano → a 4-question tap form, **never a silent cloud call** |
| A plan from typed or spoken text | 🔵 Cloud with signal, 🟢 Nano offline | `PREFER_IN_CLOUD` | No health data. The AI only names places; the offline gazetteer and elevation grid give the altitudes |
| Plan re-check, medicine questions, family summaries in their language, trip review, incident-report draft, itinerary photos | 🔵 **Gemini in the cloud** | `ONLY_IN_CLOUD`, automatically when signal returns | Needs a bigger model or live data. Gets code-assembled facts (codes, scores, places), never names, words or the trail |
| The Lake Louise score, danger signs, walk and breath tests, ascent rules, sleeping altitude from GPS, descent target and ETA, oxygen time left, the Next button | ⚪ **Fixed code** | no AI | Same golden tests on web and Android; works with no AI at all |

`PREFER_ON_DEVICE` is deliberately never used: its silent cloud fallback is exactly what health text must never get. Cloud jobs use **Gemini 3.5 Flash-Lite**; the plan re-check and incident report use **Gemini 3.8 Flash**. The **Where AI ran** panel (code icon, top right) lists every call: what it was, where it ran, and how long it took.

## One check, step by step

<p align="center">
  <img src="submission/assets/check-pipeline.gif" alt="Animated pipeline of one offline check: her own words in Spanish, a code scan for danger words, Gemini Nano turns the words into four symptom scores, the code computes the Lake Louise score with the heel-to-toe walk, the verdict don't go higher with a night alarm, and Gemini Nano explains it in her language" width="100%">
</p>

| Step | What happens | Who does it |
| --- | --- | --- |
| **1 · Listen** | “Me duele mucho la cabeza, estoy muy cansada y con náuseas.” Spoken or typed, by the person or by whoever is checking them. The opening question uses their last check (“At 12:20 you had a moderate headache. Better, same or worse?”). | The phone's own speech-to-text |
| **2 · Danger words first** | Confusion, can't walk straight, breathless at rest: found by code **before any AI call**. | ⚪ Fixed code |
| **3 · Words → symptoms** | Headache 2 · nausea 2 · fatigue 2 · dizziness 0, as JSON against a schema. One follow-up only if the words are unclear. Every score can be corrected with a tap. | 🟢 Gemini Nano, `ONLY_ON_DEVICE` |
| **4 · Score and tests** | 2018 Lake Louise score plus the guided **heel-to-toe walk** (steady / wobbly / can't) and **breath count**. | ⚪ Fixed code |
| **5 · Verdict** | **OK** · **Don't go higher** (and a night re-check alarm) · **Go down now**. The rule that fired is always shown. | ⚪ Fixed code |
| **6 · Explain** | Plain words in her language, plus an English line for the guide. Template text if Nano is slow or missing. | 🟢 Gemini Nano, `ONLY_ON_DEVICE` |

**Call budget:** at most 3 Nano calls per check (usually 2), prompts under ~1,000 tokens, and the GPS track reaches a model only as ~150 tokens of “track facts”, never raw points.

## See the product

Every screenshot is a frame from a screen recording of the real app: Android on a phone, the web app in Chrome.

### At home, on the web

| Plan any trip | Paste it, Gemini fills it | Ready for offline |
| --- | --- | --- |
| ![Plan your trip on the web: on foot, by road or rail, or a day trip; the altitude chart flags nights that climb too fast; a QR code sends the plan to the phone](submission/screenshots/web-plan.jpg) | ![Fill from text: a pasted itinerary becomes every day of the plan, with cloud AI badges and rule warnings such as +543 m above 3,000 m](submission/screenshots/web-ai-fill.jpg) | ![Ready for offline: places saved, Gemini Nano ready, tap form always available, map saved on this phone](submission/screenshots/web-offline-ready.jpg) |
| On foot, by road or rail, or a day trip up. The chart flags every night that breaks the ascent rule. | Any words, any trip, anywhere: cloud Gemini fills the days, the app adds the altitudes. With no signal, Gemini Nano does it. | One tap saves the places, the night temperatures and the map on the phone. |

<p align="center">
  <img src="submission/screenshots/web-where-ai-ran.jpg" alt="Where AI ran panel: 1 on-device AI call, 0 cloud AI calls; planFill ran with no signal on this device in 10,106 ms" width="88%"><br>
  <sub><strong>Where AI ran</strong>, the app's own log: the plan was filled by Gemini Nano with no signal, on this device.</sub>
</p>

### On the trail, on the phone

| The group | Today, on the trail | The cloud re-checks the plan |
| --- | --- | --- |
| ![Who's going: Sofia, 58, Spanish, takes amlodipine for blood pressure, no phone; Tom, 34, English, own phone](submission/screenshots/phone-group.jpg) | ![Today: near Yak Kharka, 4,018 m, GPS no internet, Review plan change (cloud), and today's story: morning check, today's walk, evening check, night re-check](submission/screenshots/phone-today.jpg) | ![Plan check by cloud AI: too much height between Pisang and Manang, rest in Manang, Apply or Dismiss; your way up recorded by GPS with no internet](submission/screenshots/phone-plan-check.jpg) |
| Medicines stay on this phone. | Where you are, tonight's sleeping altitude and one Next button. | One tap applies it. The way up is GPS only, no internet. |

| Check, in her language | Heel-to-toe walk | Tom checks himself |
| --- | --- | --- |
| ![Check: Sofia, 58, speaks Spanish; the question in Spanish, with the mic button](submission/screenshots/phone-check-spanish.jpg) | ![Tap form with scores, plus the heel-to-toe walk: steady, wobbly or can't](submission/screenshots/phone-heel-to-toe.jpg) | ![Tom's own phone: show this QR to the guide, the guide will check you in person](submission/screenshots/phone-tom-qr.jpg) |
| The question comes in her language, from her history. | A guided balance test, the field test the UIAA calls “very sensitive” for HACE. | His self-check reaches the guide by QR, offline, and asks for an in-person check. |

### When it's serious

| Go down now | The way down | Incident log and outbox |
| --- | --- | --- |
| ![Go down now: brain-swelling warning sign (HACE), confusion and can't walk heel-to-toe; evacuation request queued](submission/screenshots/phone-go-down.jpg) | ![Going down with Sofia: 3,450 m toward 3,200 m, the way down on the saved map, altitude profile](submission/screenshots/phone-way-down.jpg) | ![Incident log with timed events, handover card button, SMS-size evacuation request, nearest signal about 9 min away on her own track](submission/screenshots/phone-incident-log.jpg) |
| Instant, from fixed rules. The evacuation request is queued to leave first. | Back down the valley on the map saved on the phone, with a target altitude and ETA. | Spoken notes become timed events on the device; the nearest signal comes from her own track. |

| Handover card | Pill question, answered | Target reached |
| --- | --- | --- |
| ![Handover card for the clinic or helicopter crew, written from the facts the code collected](submission/screenshots/phone-handover.jpg) | ![Medicine question: can I take ibuprofen with my pill, answered by cloud AI in Spanish with a caution to confirm with a doctor or pharmacist](submission/screenshots/phone-medicine.jpg) | ![Going down: 3,180 m, reached the target altitude, keep watching, re-check in 1 h, end going-down mode](submission/screenshots/phone-target-reached.jpg) |
| Everything a clinic or helicopter crew needs, in one card. | Medicine questions wait for the cloud, then come back in her language. | The app keeps watching after the descent. |

### Back in signal, on the web

| Family follows, in Spanish | The agency approves the report |
| --- | --- |
| ![Follow page in Spanish: evacuation request P1, a cloud-written summary for the family, trip review](submission/screenshots/web-follow-spanish.jpg) | ![Agency follow page: incident record drafted automatically by cloud AI from the phone records, Approve and share with clinic or insurer](submission/screenshots/web-agency-report.jpg) |
| No names, no words, no trail: only codes, scores and the last position. | An honest, timestamped record made by fixed code at the time, ready for a clinic or insurer. |

| Web check with Gemini Nano | Result, in plain Spanish |
| --- | --- |
| ![Web check: Sofia's Spanish words, reading on this device](submission/screenshots/web-check-nano.jpg) | ![Result in plain words for Sofia in Spanish, on-device AI badge, read aloud, and an English line for the guide](submission/screenshots/web-result-spanish.jpg) |

## The film, scene by scene

Short excerpts from the 2:58 demo film, built from the real recordings.

<table>
  <tr>
    <td width="50%"><img src="submission/assets/film-hook.gif" alt="Night, 3,770 m, no signal: the guide's phone says go down, now"><br><sub><strong>Cold open.</strong> 3,770 m, no signal, and the guide's phone says: go down, now.</sub></td>
    <td width="50%"><img src="submission/assets/film-trips.gif" alt="A trek up Kilimanjaro, a road trip over a pass in Ladakh, a cable car to 4,506 m"><br><sub><strong>Not only Nepal.</strong> Treks, road trips over high passes, cable cars to 4,500 m.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="submission/assets/film-plan.gif" alt="Plan at home: pick a route, the chart flags a night that climbs too fast, paste an itinerary and Gemini fills every day"><br><sub><strong>1 · Plan at home.</strong> The chart flags the night that climbs too fast; Gemini fills any itinerary.</sub></td>
    <td width="50%"><img src="submission/assets/film-offline.gif" alt="Download the map before you go, map saved on the phone, offline the same result from Gemini Nano, and the Where AI ran log"><br><sub><strong>Ready for no signal.</strong> Map saved on the phone; offline, Gemini Nano gives the same result, and the log proves it.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="submission/assets/film-phone.gif" alt="One QR scan sends the plan to the phone; Today on the trail at 4,018 m; your way up recorded by GPS; plan check by Gemini in the cloud"><br><sub><strong>2 · On the phone.</strong> One QR scan, GPS records the way up, the cloud re-checks the plan.</sub></td>
    <td width="50%"><img src="submission/assets/film-check.gif" alt="Zero bars; Sofia describes how she feels in Spanish; Gemini Nano turns her words into the official symptom scores; heel-to-toe walk; verdict don't go higher"><br><sub><strong>3 · Check everyone, offline.</strong> Her Spanish words → Gemini Nano → the Lake Louise score → don't go higher.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="submission/assets/film-go-down.gif" alt="The guide types she is confused and can't walk straight; the app spots the danger signs instantly: go down now"><br><sub><strong>4 · When it's serious.</strong> Danger signs → go down now, instantly, from fixed rules.</sub></td>
    <td width="50%"><img src="submission/assets/film-descent.gif" alt="The way down on the saved map, a timed incident log, a handover card, the evacuation request ready to send and the nearest signal nine minutes away"><br><sub><strong>The descent guide.</strong> The way down, a timed incident log, a handover card, the nearest signal.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="submission/assets/film-signal.gif" alt="Back in signal: everything sends by itself, the evacuation first; Gemini in the cloud answers the pill question in Spanish; the daughter gets an update in Spanish; the agency gets a drafted incident report"><br><sub><strong>5 · Back in signal.</strong> The evacuation leaves first; the cloud answers, translates and drafts the report.</sub></td>
    <td width="50%"><img src="submission/assets/film-proof.gif" alt="The app's own eval page: 60 symptom descriptions in English and Spanish, Gemini Nano versus Gemini cloud, and 30 out of 30 medicine questions sent to the cloud"><br><sub><strong>Proof.</strong> The same 60 descriptions through both engines, and 30/30 medicine questions kept in the cloud.</sub></td>
  </tr>
</table>

## Eight things Thin Air Buddy does

| | Capability | What people get | How it is built |
| --- | --- | --- | --- |
| 🗺️ | **Plan any trip, anywhere** | On foot, by road or rail, or a day trip up. A chart flags every night that breaks the ascent rule. | 5 route templates plus any place on Earth (GeoNames search + elevation grid via Open-Meteo); AI fill with `PREFER_IN_CLOUD`; the rules are code. |
| 📡 | **Works with no signal** | Checks, verdicts, maps, weather and the descent guide keep working in airplane mode. | Gemini Nano on the device, offline map download (OpenFreeMap / Protomaps), cached 16-day night lows, Firestore offline cache. |
| 🧭 | **GPS as evidence** | The real sleeping altitude every night, the way up, and where the signal worked. | Phone GPS with no internet, barometer fill-in on Android, night-time median, a signal level logged with each point. |
| 🩺 | **Check anyone, in their words** | Anyone checks anyone: the guide, a friend, the person themselves, in Spanish or English. | Gemini Nano `ONLY_ON_DEVICE` → JSON symptoms → 2018 Lake Louise score + heel-to-toe walk + breath count in code. |
| 🚨 | **Go down now** | A danger sign switches the app to a descent guide in one step. | Code red flags (HACE/HAPE), the way down from your own track, ETA, oxygen time left from your gauge readings with cold correction. |
| 📝 | **An honest record** | A timed incident log and a handover card for the clinic or helicopter crew. | Nano turns spoken notes into events; numbers that were not said are never invented; the facts come from code. |
| 📤 | **Evacuation first** | At the first bar of signal, the outbox sends by itself, in priority order. | Firestore outbox: evacuation 0 · checks 1 · questions 2 · summaries 3; an SMS-size message for any phone. |
| 👪 | **Family and agency follow** | A web page in the follower's language, overdue alerts, and a drafted incident report to approve. | QR follow link (offline pairing), cloud summaries from code-assembled facts, Gemini 3.8 Flash report draft. |

## How it is built

<p align="center">
  <img src="submission/assets/architecture.gif" alt="Animated architecture: the Android app on the trail and the web app at home both call Firebase AI Logic, with Gemini Nano on the device and Gemini in the cloud; shared fixed code (rules, prompts, 12 schemas, routes, fixtures) runs on both; with no signal the phone keeps working and queues the outbox; when signal returns the outbox sends to Cloud Firestore, evacuation first, and the follow page updates. Firebase services: App Check, Anonymous Auth, Cloud Firestore, Remote Config, Hosting." width="100%">
</p>

| Technology | Role in Thin Air Buddy |
| --- | --- |
| **Firebase AI Logic** (`firebase` 13.4 web · `firebase-ai` 18.2 + `firebase-ai-ondevice` Android) | Every AI call: Gemini Nano on the device, Gemini 3.5 Flash-Lite and 3.8 Flash in the cloud, one model instance per mode, the same JSON schema on both sides. [`web/src/adapters/firebaseAiLogic.ts`](web/src/adapters/firebaseAiLogic.ts) · [`FirebaseAiLogicInference.kt`](android/app/src/main/java/org/altitudetrekguard/adapters/FirebaseAiLogicInference.kt) |
| **App Check** | reCAPTCHA Enterprise on the web, Play Integrity on Android. |
| **Cloud Firestore** | The outbox and the follow page, with the persistent offline cache. Security rules in [`firestore.rules`](firestore.rules). |
| **Remote Config** | Thresholds, routing policy and the prompt pack, with [`shared/rules/defaults.json`](shared/rules/defaults.json) as the in-app default. |
| **Anonymous Auth · Hosting** | No account, no email. The web app lives at [thinairbuddy.web.app](https://thinairbuddy.web.app). |
| **Android** · Kotlin, Jetpack Compose | On the trail: Today, Check, Result, Going down, Pair; GPS, barometer and signal log; ZXing QR codes drawn offline; re-check alarms. |
| **Web** · React 19.3, Vite 8.3 PWA, TypeScript | Plan at home, the follow page, the full check flow in Chrome, the Simulator rail and the eval page. |
| **MapLibre** · Protomaps · OpenFreeMap | Maps with a per-trip offline download. |
| **Open-Meteo** | Night-low forecasts, place search and the elevation grid, no key needed. |
| **`shared/`** | One source of truth for both platforms: rules, prompt pack, 12 JSON schemas, routes and offline gazetteer, evaluation fixtures. |

## 📏 Measured

**The app's own eval page** (`#/eval`) runs the same synthetic test set through both engines via Firebase AI Logic:

| 60 symptom descriptions, English + Spanish | 🟢 Gemini Nano · on the phone, offline | 🔵 Gemini · cloud, online |
| --- | --- | --- |
| All 4 symptoms exactly right | **70%** | **71.7%** |
| Symptom score within ±1 | **93.3%** | **95%** |
| Danger signs caught | **100%** | **100%** |
| Time per answer | 2.6 s | 1.2 s |

**30 / 30** medicine questions were routed to the cloud and none were answered on the device: the cloud is faster and sharper, so every medicine question goes there.

**Gemini Nano benchmark** ([`tools/bench-nano.js`](tools/bench-nano.js), Chrome, 2026-11-24): 267 tokens in 0.8 s → 5,162 tokens in 9.8 s, about 1.8 s per extra 1,000 tokens; 7.8 s for the first call after load; a reused session answers in 0.7–0.9 s instead of 1.7 s. These numbers set the token budget, the warm-up at app start and the 3-call limit.

**Golden tests on both platforms:** 208 Vitest tests on the web and 24 JUnit tests on Android, on the same shared fixtures: ascent rules with rest days, vehicle jumps and day trips; verdicts, tests and SMS text; oxygen with cold correction and leak detection; the opening question from history; sleeping altitude, arrival, ETA and nearest signal from a replayed track; danger words; medicine routing.

## Try it

**Live:** [thinairbuddy.web.app](https://thinairbuddy.web.app) in Chrome on a desktop or laptop. Gemini Nano runs where Chrome's built-in model is available; everything else uses the tap form or the cloud.

1. Open the **Simulator** rail on the right edge. It only changes inputs a laptop can't produce (clock, GPS walk, losing signal, night cold, made-up people and their words); everything after that is the real app.
2. **Before the trip:** let the guide plan the trip, add the made-up people (Sofia speaks Spanish), and put the group at the start.
3. **On the trail:** move the group with the simulated GPS, move the clock, set **Signal & cloud → No signal**, and use **Someone feels unwell** (Sofia's words arrive as if spoken). Watch the check, then the **Where AI ran** panel.
4. Make it serious with the guide's note (confused, can't walk straight) → **Go down now** → follow the descent guide, log oxygen, open the handover card.
5. Set **Signal** again: the outbox sends, evacuation first. **Back home → Open the family view (new tab)** shows the follow page in the family's language and the incident report to approve.

## 🚀 Run locally

**Web** (Chrome desktop)

```bash
cd web && npm install
npm test            # 208 tests: rules, oxygen, track facts, plan, pairing, pipeline guarantees
npm run dev         # http://localhost:5173
```

The Firebase config lives in `web/.env.local` (never committed). Every AI answer is real Gemini through Firebase AI Logic, and the outbox writes to real Firestore. Without the config there is no AI at all (tap form only), never canned answers. `#/mascots` shows every mood of the giraffe; `#/eval` runs the eval sets.

**Android** (Kotlin + Jetpack Compose)

```bash
cd android
export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home   # any JDK 17+
./gradlew testDebugUnitTest assembleDebug     # 24 tests on the same shared files
```

Without `android/app/google-services.json` it runs in demo mode (Plan → Load Dawa's group). The package name is `org.altitudetrekguard`, from the project's working name.

**Firebase project** (once): enable AI Logic (Gemini Developer API), App Check (reCAPTCHA Enterprise / Play Integrity), Anonymous Auth, Firestore, Remote Config and Hosting, then `npm run build` in `web/` and `firebase deploy --only firestore:rules,hosting`.

<details>
<summary><strong>Maps, places, weather and photos, in detail</strong></summary>

- **Anywhere in the world.** The 5 routes are quick-start templates. Typing a place name (with signal) shows matches with region and distance; one tap fills the position and the ground altitude from the elevation grid (GeoNames place search and elevation via Open-Meteo). A map pin also fills the altitude. Places found online are kept on the phone, so they fill offline later, and tonight's missing altitude is filled from GPS on arrival.
- **Maps.** The 5 bundled areas are Protomaps extracts; anywhere else the map is OpenFreeMap (OpenMapTiles schema), and **Download map** saves the plan's own area for no signal, following OpenFreeMap's offline terms (each user-started download at most 3,000 tiles and 50 MB, 4 requests at a time; long trips are split into parts).
- **Weather.** Night lows for every planned place, 16 days ahead, refreshed every 3 h on signal and whenever the plan changes. A change of 3 °C or more is shown (“Colder than the earlier forecast: −8 → −13 °C”).
- **Photo.** A picture of a printed or handwritten itinerary goes to cloud Gemini (with signal), which fills the days.
- **Barometer (Android).** When GPS gives no altitude, the barometer fills in, calibrated against the last good GPS altitude.

</details>

## Good to know

- **Not a medical device.** Verdicts come from published rules (2018 Lake Louise, WMS 2024), the rule is always shown, and oxygen never turns a red verdict green. A guide or doctor decides.
- **Gemini Nano needs supported hardware:** Chrome desktop with the built-in model, or an Android phone with on-device Gemini Nano (Pixel 10/11, Galaxy S26 and later). Other devices use the tap form offline, and cloud Gemini for the non-health jobs when there is signal. Health words never fall back to the cloud.
- **On-device languages** on the web are English, Spanish, Japanese, German and French; Thin Air Buddy uses English and Spanish.
- **Free Spark plan.** Google Maps and Search grounding are not included on the free plan, so the plan re-check and medicine answers are asked without the tool and shown with “no sources”.
- **Synthetic data only.** Every person, trip and test case in this repository is made up.

## Built during #BuildHybridAI

Thin Air Buddy was designed and built during the #BuildHybridAI 2026 submission period (Nov 11–30, 2026): the product, both apps, the shared rules, the evaluation sets and the film. A few low-level pieces (the Firebase AI Logic adapter, the inference router and the outbox pattern) are shared with our other #BuildHybridAI 2026 entry, *Nobody Missing*, and were adapted here. Product decisions and their sources are in [PRODUCT.md](PRODUCT.md); build status is in [PROGRESS.md](PROGRESS.md).

## Repository map

| Path | Purpose |
| --- | --- |
| [`shared/`](shared/) | One source of truth for both platforms: `rules/defaults.json` (thresholds, routing policy; Remote Config overrides), `prompts/pack.json`, `schemas/*.json` (same on device and cloud), `routes/routes.json` (routes + offline gazetteer), `fixtures/setA..E` (evaluation), `demo/` |
| [`web/`](web/) | `src/domain` (score, red flags, tests, plan, oxygen, track facts, router) · `src/features` (app controller, check pipeline, outbox, today, pairing, weather) · `src/ui` (Today, Plan, Check, Result, Down, Pair, Follow, Eval) |
| [`android/`](android/) | The same domain in `domain/`, the controller in `features/TrekApp.kt`, Compose UI in `ui/` |
| [`mock/`](mock/) | The clickable UX mock the apps were built from, and the mascot |
| [`tools/`](tools/) | The Gemini Nano benchmark |
| [`submission/`](submission/) | [Submission description](submission/submission-description.md), screenshots and animated diagrams |
| [`PRODUCT.md`](PRODUCT.md) | Every product decision, with its research and sources |

## License and credits

Thin Air Buddy is licensed under [Apache-2.0](LICENSE).

- **Maps and places:** © OpenStreetMap contributors (ODbL); tiles built with [Protomaps](https://protomaps.com) and served by [OpenFreeMap](https://openfreemap.org) (© OpenMapTiles); places from GeoNames (CC BY 4.0) via [Open-Meteo](https://open-meteo.com); MapLibre (BSD-3-Clause). **Weather:** Open-Meteo (CC BY 4.0). **QR:** qrcode-generator (MIT), ZXing (Apache-2.0).
- **Art:** the chullo giraffe is our own mascot ([`web/public/mascot/`](web/public/mascot/)). The banner and animated diagrams are original, rendered with Remotion in the style of the demo film; the `film-*.gif` excerpts come from our own demo film, whose score is original (rendered with the MIT-licensed MuseScore General soundfont) and whose narration is an AI voice. Fonts: Nunito (SIL Open Font License).
- **Medical sources:** 2018 Lake Louise AMS Score ([PMC6191821](https://pmc.ncbi.nlm.nih.gov/articles/PMC6191821/)), Wilderness Medical Society 2024 guidelines, [UIAA MedCom](https://theuiaa.org/documents/mountainmedicine/English_UIAA_MedCom_Rec_No_2_AMS_HAPE_HACE_2012_V3.3.pdf), [JTS 2024](https://jts.health.mil/assets/docs/cpgs/Altitude_Emergencies_Prehospital_Environment_05_Mar_2024_ID95_v1.2.pdf). Full list in [PRODUCT.md §14](PRODUCT.md#14-key-sources).
- Firebase, Gemini, Android and Chrome are trademarks of Google LLC.
