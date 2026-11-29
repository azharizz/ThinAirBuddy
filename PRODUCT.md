# PRODUCT.md: Thin Air Buddy, an offline altitude-sickness buddy for #BuildHybridAI 2026

> **Read this first.** Single source of truth for a new agent or teammate with no prior context.
> Written 2026-11-24. **v3, 2026-11-27:** Today is the home screen and planning is optional; a manual plan editor; the GPS track feeds the rules and the AI; pairing (follow link, companion phones); an oxygen planner; going-down mode with AI help during an incident; web and mobile both in the demo. The v2 file is in git history and the scratchpad.
> **v3.3, 2026-11-28:** incident report drafted automatically when an evacuation syncs (agency approves); automatic check reminders; important cloud results reach the "Next" button or a notification (§6.18).
> **v3.2, 2026-11-28:** what runs automatically vs on a tap (§6.18); mode fixes (health text never `PREFER_ON_DEVICE`); design system (§6.19); data model, eval sets, video script and risks brought up to date with the mock.
> **Name, 2026-11-27:** the product is now **Thin Air Buddy** (A1). Code folders and package names (`altitude-trek-guard`, `org.altitudetrekguard`) are unchanged for now.
> **v3.1, 2026-11-27 (later):** checks use the person's history (§6.14); Today is a day timeline (§6.15); night re-check explained, plus a cached weather forecast (§6.16); other altitude trips, not only treks (A on foot, B road/rail, C day trip; §6.17); oxygen time left from that person's own gauge readings, temperature-corrected (§6.13).
> Facts marked ⚠️ are unverified or are our own choices. The research for v3 is in §5.5 and §6.10, with sources in §14.
> Name: **Thin Air Buddy** (decided 2026-11-27, A1; was "Altitude Trek Guard"). Subtitle: **"Altitude sickness checks, even with no signal."** Mascot: **a giraffe in an Andean chullo** (§6.8, `mock/mascot/giraffe.svg`). Clickable UX mock: `mock/index.html` (no backend).
> Hackathon facts come from `../other/temp/firebasehybridaihackathon/`. This is our **second submission**; it must be "substantially different" from Nobody Missing (§1.3).
> Tagline: **"Know when to go down, even with no signal."**

---

## 0. TL;DR

- **What:** **Thin Air Buddy**, a hybrid-AI buddy against altitude sickness for anyone sleeping high: on foot, by road/rail, or on a day trip up (§6.17). **Today is home**, and everything else starts from it:
  1. **Plan (optional, any time):** pick a known route, type the days by hand, or paste or say the itinerary. The AI fills in the days: **the cloud at home, Gemini Nano on the phone when offline**. When signal comes back, the cloud **automatically re-checks** the plan and suggests fixes; one tap applies them.
  2. **Track (automatic, offline):** phone GPS records the route, the real **sleeping altitude every night** and the **signal level** along the way. No internet needed.
  3. **Check → Result (offline, morning and evening):** the phone holder checks themselves **and anyone with them**. Nano turns their words into symptoms; **code runs the fixed Lake Louise score, red-flag rules and guided tests**; Nano explains. Red means **go down now**, and the app switches to **going-down mode**.
  4. **Pair and follow:** family or the agency follow the trip on a **web dashboard** (scores, last position, "overdue", evacuation requests). Trekkers with their own phones can **join the group phone by QR, offline**.
  5. **When signal returns:** the outbox sends, evacuation first. The cloud re-plans, translates, and drafts the incident report.
- **Who:** anyone trekking above 2,500 m. In Nepal this is usually a guide with a group (guides are mandatory since 2023); elsewhere it can be a solo hiker or friends.
- **Why hybrid is real:**
  - The danger happens **days from a road, with no signal**, so the decision runs **on the device**.
  - Symptoms and medicines are **health data**, so they stay **on the device**.
  - Places, plan checks, translation, deep medical answers and updates for followers need the **cloud**, before the trek or when signal returns.
- **Key design insight:** **AI never decides.** Nano turns words into fields and fields back into plain words. The score, red flags, tests, oxygen arithmetic and "go down" are **fixed code** from published guidelines. That code is testable, it is explainable, and it works on phones without Nano (tap-form fallback).
- **Second insight:** **the sick person can't judge themselves** (brain swelling causes confusion), so **anyone can check anyone**. A trekker's self-check on their own phone always triggers an in-person check by the group phone holder.
- **Focus rule (§6.11):** every map, GPS and signal feature must answer an altitude question: *How high do I sleep? How far down, and how long? Where can I get help?* Nothing else. This keeps us apart from Trail (2025) and from generic tracker apps.
- **Deadline:** **Mon Nov 30 2026, 2:00 PM PT**. Today is Sat Nov 28: **2 days left**. Hard cut line in §10.

---

## 1. The hackathon: what matters for this entry
(Full detail: `../other/temp/firebasehybridaihackathon/SUMMARY.md`, `rules.txt`, `details_faqs.txt`.)

### 1.1 Basics
- **#BuildHybridAI 2026**, Google/Firebase on Devpost: https://firebasehybridaihackathon.devpost.com/ . $30k. ~3.6k participants.
- Submissions close **Nov 30 2026, 2:00 PM PT**. Judging Dec 10–16. Commits after the deadline are ignored.
- Prizes: Grand $10k, 1st runner-up $7k, 2nd runner-up $4k, Best iOS/Android/Web $3k each. One project can win one grand prize and one "Best of".

### 1.2 The challenge (official wording)
> "On-device models are fast, private and free to run, but they aren't on every device. #BuildHybridAI challenges you to build apps that use both."
- Platforms: Web (Chrome) or Android with Gemini Nano 4, or iOS with Apple Foundation Models, all via Firebase AI Logic. **Multi-platform gets "strong consideration" for the Grand Prize.**
- FAQ: choose a mode **per feature** (sensitive data on-device only, heavy work in the cloud). **All AI must go through Firebase AI Logic.**
- The Firebase team wants "practical apps that use AI for everyday tasks" and a "creative, non-obvious use … that solves a real problem for a specific audience".

### 1.3 Hard requirements (Stage One, pass/fail)
1. Gen-AI app using Firebase AI Logic **hybrid** (both on-device and cloud).
2. **App Check required** (auto-enforced Nov 2 2026). Debug tokens OK; never commit them.
3. Encouraged: Remote Config, Firestore, Auth.
4. **Public GitHub/GitLab repo**, OSS license visible in About (Apache-2.0 preferred), Firebase AI Logic **imported and called at runtime**.
5. **Video ≤ 3:00 on YouTube**, English, showing the app **running on the selected platform(s)**.
6. Text description: how Firebase AI Logic is used, the features, the value proposition.
7. Free to use; English supported; **no real personal data** (synthetic trekkers only).
8. **Multiple submissions allowed only if "unique and substantially different"** (rules §6). ⇒ No shelter, roster, disaster or evacuee features. New name, mascot, repo and story. Shared low-level code (router, outbox, map loader) is fine.

### 1.4 Judging (4 equal criteria, 1–5; ties broken in this order)
1. **Technological Implementation** (tiebreaker): how effectively it uses hybrid inference.
2. **Design:** a complete, coherent product, not a proof of concept.
3. **Potential Impact:** a credible, specific problem for a real audience, solved in what's demonstrated.
4. **Quality of the Idea:** creative, non-obvious, with genuine understanding of the problem space.
- **First 30 seconds of the video:** who it's for, the problem, how Firebase AI Logic makes it work. Judges may score from the video alone, and AI-assisted judging is allowed, so the write-up must be explicit.

### 1.5 Honest self-assessment (2026-11-27)
| Criterion | Why we're strong | Where we're weak, and what we do about it |
|---|---|---|
| Tech | Mode per feature (§2.1); content routing in our code; AI never decides; call budget measured on our own machine (§2.2); same rules on web + Android with golden tests | Gemini Nano on Android runs only on flagship phones (Pixel 10/11, Galaxy S26+). Most Nepali guides carry mid-range phones, so **for them the tap form is the product**. We say this openly and show the tap form as a first-class path. We need a real Nano run on video (web laptop at least) |
| Design | One home (Today) with one "Next" button, checks in 3–4 taps, a mascot that guides, one icon + colour per feature (§6.19), works in airplane mode, web + phone with clear jobs | Scope grew in v3. Polish beats features (archive §4), so respect the cut line in §10 |
| Impact | Real deaths, real numbers (§5); operators already do twice-daily checks **on paper** (§5.5), and we make that offline, consistent and shareable; Nepal's rescue-fraud crackdown wants documented evacuations (§5.5) | Medical liability. Our only answer is cautious verdicts, the rule shown every time, and "a doctor or guide decides" |
| Idea | 0 altitude projects among 366 found; "check anyone", the guide-plus-group model, the track as evidence, signal spots learned from the trip | Could look like Trail (2025) or a tracker if map features grow. The focus rule (§6.11) prevents that |

---

## 2. Platform technical facts

### 2.1 Inference modes (one model instance per mode)
| Mode | Behaviour | Our use |
|---|---|---|
| `ONLY_ON_DEVICE` | Never cloud; throws if Nano is missing | Symptom extraction, follow-up question, **plain-word explanation of a result, handover card**, incident-log extraction (all health data), with our own guard (SDK#10635); template text when Nano is missing |
| `PREFER_ON_DEVICE` | Device first; cloud if Nano unavailable | **Not used** (v3.2): its silent cloud fallback would send health data. Explanations and the handover card moved to `ONLY_ON_DEVICE` + template |
| `PREFER_IN_CLOUD` | Cloud first; device when offline | Plan from text on web **and phone** (Nano offline), unknown place altitudes (blank offline) — no health data (§6.18) |
| `ONLY_IN_CLOUD` | Cloud only | Trek Pack agent (grounding), automatic plan re-check, medicine questions, follower summaries and translation, trip review, incident report draft, itinerary photos |
- The SDK only switches on **availability**. Routing by content (privacy, size, measured accuracy) is **our code**, and that is what scores on Tech.

### 2.2 Measured on our own machine (Chrome 156, Gemini Nano, 2026-11-24)
| Test | Result |
|---|---|
| Session quota | **9,216 tokens** (matches the Firebase docs: "maximum token limit is 9216 tokens") ⚠️ re-check on Android |
| Latency vs prompt size (3 runs each) | 267 tok **0.8 s** · 679 tok 1.5 s · 1,305 tok 2.5 s · 2,096 tok 3.9 s · 3,097 tok 5.9 s · 5,162 tok **9.8 s** (≈1.8 s per extra 1,000 tokens) |
| Fact found in context ("needle") | 3/3 up to 3,097 tokens; **1/3 at 5,162 tokens** |
| First call after load | **7.8 s** (model warm-up) |
| Reused session (`clone()`) vs new session, 430-token system prompt | **0.7–0.9 s vs 1.7 s** |
| Action picking with JSON schema (20 questions) | **17/20 (85%)**, ~1 s each; missed a drug-interaction question (→ code rule) |
| Fact extraction from transcript chunks (5 chunks, 17 facts) | **15/17 (88%)**, 5–10 s per chunk, 2 noise facts (→ code validation) |
⇒ **Design rules (§6.3):**
- Prompts ≤ ~1,000 tokens.
- Warm the model at app start.
- Reuse sessions.
- Code before and after every Nano call.
- **Max 3 Nano calls per user action.**
- The GPS track goes to the AI only as a **~150-token "track facts" summary** (§6.12), never as raw points.

### 2.3 Web (Chrome desktop)
- Chrome desktop ≥139, Firebase JS SDK ≥12.5. **Not on Chrome Android/iOS.** Needs ~22 GB disk, >4 GB VRAM or 16 GB RAM.
- Input: text + JPEG/PNG; structured output (`responseConstraint`). **Single-turn only** through Firebase hybrid.
- **On-device languages: en, ja, es, de, fr.** Spanish covers the **Andes** and Spanish-speaking trekkers. **Nepali is not supported on device**, so guides use the English UI. ⚠️ Say this in the write-up.
- Model download needs a user gesture; pre-download it during Plan (`initializeDeviceModel()`).

### 2.4 Android (experimental)
- `firebase-ai` + `firebase-ai-ondevice`; Gemini Nano 4 on **Pixel 10/11, Galaxy S26+, Z Fold8/Flip8**. Other phones fall back to the cloud when online and to our **tap form** when offline.
- Text + one Bitmap. English validated (Korean too). ⚠️ Test Spanish on device.
- Available without AI and without internet: **GPS** (works with no data connection), **barometer** (smooths GPS altitude), **cell signal strength** (`TelephonyManager`/`CellSignalStrength`), **Nearby Connections** (offline phone-to-phone over Bluetooth/BLE/Wi-Fi, encrypted, both sides must accept), **Health Connect** (`OxygenSaturationRecord`, `HeartRateRecord` from watches, e.g. Samsung Health "Blood oxygen").

### 2.5 iOS
- Apple Foundation Models via `HybridModel`, text only, 4096 tokens. **Not planned** (no Mac in this sprint). iOS also doesn't expose cellular signal data to apps.

### 2.6 Not AI (allowed, like a keyboard)
- **Speech-to-text on device:** Chrome Web Speech `processLocally`, Android `SpeechRecognizer` offline. Cold hands and gloves make voice input matter.
- **Text-to-speech on device:** `speechSynthesis` / `TextToSpeech` for read-aloud results.
- **GPS, barometer, signal level, QR codes, offline maps:** all plain code.

### 2.7 Known gotchas
- `ONLY_ON_DEVICE` can **silently go to the cloud on web** when `LanguageModel` is missing (firebase-js-sdk#10635). Fix: **our own feature-detect guard + a test.**
- Always use a schema; the same schema on device (`responseConstraint`) and cloud (`responseSchema`).
- Own timeouts: slow device → template text (the decision is already made by code); slow cloud → device.
- **Google Maps grounding output may not be exported or cached**, except place IDs (Gemini API terms). Grounding prompts and outputs are stored by Google for 30 days. ⇒ The offline pack uses **OpenStreetMap** data; grounding is used **live, online only** (§6.10).
- Free-tier Gemini API terms require paid services for end users in the EEA/UK/Switzerland (open forum question). ⇒ Judges in those regions still get the full offline loop (Nano + code + tap form).

---

## 3. Competition landscape
- **In #BuildHybridAI (366 projects in `examples/RANKED.md`):** **0** projects about altitude, trekking or mountains. Nearest: `NIGHTRIDE Offline` (ride home at night when signal dies), `FloodLine` (flood rescue posts), `fieldcare`, `CareSync AI` (rural triage), `help-me-app` (emergency advice, ranked low). Health entries that rank high (PillCheck, Callsheet, oneway-trials) win on **one button, a safety evaluation and honest privacy**. Copy those habits.
- **TrekGuard** (Android, free) is the closest app found: offline maps, GPX navigation, altitude tracking, backtracking, an altitude-sickness symptom log/self-check, mountain weather and SOS tools ([Product Hunt](https://www.producthunt.com/p/trekguard/trekguard)). It is a **solo navigation + safety toolkit**; we differ on: **checking other people** (anyone checks anyone, any language, voice), **fixed-rule verdicts with the rule shown** (Lake Louise + red flags + walk test), the **plan checked against ascent rules**, **going-down mode** (oxygen maths, incident log, handover), and **family/agency following** with an outbox. ⚠️ Not installed or tested by us; check its current features before claiming differences in the write-up.
- **Existing altitude apps:** a few Lake Louise questionnaire apps exist (e.g. "AMSS" on Google Play), and researchers use custom apps to log the score. Altimeter and GPS tracker apps exist. ⚠️ Apart from TrekGuard (above), we found **none that combine** offline checks of a whole group, guided tests, a plan checked against ascent rules, the route back down and a follower dashboard. Recheck the app stores before claiming "first".
- **Past winner to differ from: Trail** (Best Hybrid Web, Chrome Built-in AI Challenge 2025), an offline hiking-companion PWA: routes via Google Maps/Places, a Gemini-built knowledge base, Nano answers questions about plants, wildlife, first aid and navigation. Its GPS was **simulated**.
  | Trail (2025) | Thin Air Buddy |
  |---|---|
  | General companion: navigation, plants, Q&A | **One life-threatening problem:** altitude illness |
  | Nano answers questions | **Nano never decides.** Fixed score, red-flag rules, tests and oxygen arithmetic in code |
  | Self-use | **Check anyone with you**, plus companion phones paired offline |
  | Simulated GPS for navigation | **Real GPS track as evidence:** real sleeping altitudes, the way down, signal spots |
  | Web only | **Android (trail) + Web (plan + follow dashboard)** |
  | No reporting | **Outbox → followers, evacuation request, handover card, incident record** |
  | Not measured | **Measured** extraction accuracy, red-flag recall, latency, call budget (§7) |

---

## 4. Past winners pattern (from the archive)
- A concrete persona with a personal story; **one clear reason for hybrid that comes from the user's situation** ("a trail with no signal"); accessibility and under-served audiences; polish beats architecture.
- Judges' hybrid definition (2025): "There is a **clear reason why the submission benefits from a hybrid AI approach**."
- Strong #BuildHybridAI habits (archive): **measured** device-vs-cloud routing (Roundabout), a safety evaluation with a 30/30 result (PillCheck), tests, device/cloud badges, Remote Config for prompts and thresholds.

---

## 5. Real-world evidence (use in the write-up and video)

### 5.1 How common and how deadly
- **Acute mountain sickness (AMS):** up to **30–40% of trekkers above 4,000 m** in Nepal get some altitude sickness ([Clinician](https://www.clinician.com/articles/16421-altitude-sickness-and-adventure-travel)).
- **Kilimanjaro:** AMS in **75%** of 130 Finnish trekkers, mainly from rapid ascent ([PubMed 19115914](https://pubmed.ncbi.nlm.nih.gov/19115914/)); **~1,000 evacuations a year** ([UIAA](https://www.theuiaa.org/avoiding-the-perils-of-kilimanjaro/) ⚠️ older figure).
- **Nepal, recent:** the disaster authority counted **257 altitude-sickness incidents and 72 deaths in six years**; most recent victims were Nepalis trekking independently ([Nepalnews](https://english.nepalnews.com/?p=183512)).
- **Nepal, classic study:** death rate ~14 per 100,000 trekkers (1987–1991). **8 of 10 altitude-sickness deaths happened in organized groups, although only 40% trekked in groups** ([Int J Sports Med abstract](https://www.thieme-connect.com/products/ejournals/abstract/10.1055/s-2007-1024601), Shlim & Gallie ⚠️ attribution not shown in the abstract). ⇒ **A group is not safety by itself.** Fixed itineraries and group pressure ("don't hold everyone up") are a plausible reason ⚠️ our hypothesis. This is why we check **every person** and warn **per person** on the plan.
- **HAPE (fluid in the lungs) is the most common fatal altitude illness** ([JTS 2024 CPG](https://jts.health.mil/assets/docs/cpgs/Altitude_Emergencies_Prehospital_Environment_05_Mar_2024_ID95_v1.2.pdf)).
- **Risk starts low:** unacclimatized people are at high risk above **2,500 m**; AMS can occur at **2,000 m** ([AAFP / WMS](https://www.aafp.org/afp/2020/0415/p505.html)).

### 5.2 Who is out there (the audience)
- **Nepal:** **165,056 trekkers in 2025** ([Nepalnews](https://english.nepalnews.com/?p=150359) ⚠️ secondary source). **Guides are mandatory** since 2023 ([Everest Chronicle](https://everestchronicle.com/nepals-new-trekking-rules-prove-effective-amid-himalayan-storms)). ⇒ The phone holder is usually the guide.
- Kilimanjaro (40,000+/yr), the Andes, Ladakh, Kinabalu, Fuji, Colorado 14ers: **the same rules apply everywhere.**
- **Not only trekking (§6.17):** **A** on foot over days, **B** by road/rail over days (same rules: they count where you sleep), **C** day trips up by cable car/railway/road (partial: check + "go down", no sleeping rule).

### 5.3 The 5 real ways people die (each maps to a feature)
| # | Failure | Evidence | Feature |
|---|---|---|---|
| 1 | **Climbing too fast** | Main reason for 75% AMS on Kilimanjaro; sleeping altitude matters most (WMS) | Plan check (F1, F3) **plus the real GPS sleeping altitude** (F7) |
| 2 | **"I'm just tired"**: early signs dismissed | AMS symptoms are vague | Daily Check from own words + trend (F2) |
| 3 | **The sick person can't judge themselves** | HACE causes confusion and ataxia (WMS/JTS) | **Check anyone** + guided walk/breath tests (F2, F4); a self-check on a paired phone triggers an in-person check (F10) |
| 4 | **Getting worse at night, nobody re-checks** | Symptoms progress over hours ⚠️ verify HAPE-at-night | Re-check alarms (F5); oxygen time left (F12) |
| 5 | **Not knowing where to go or how to get help** | "The most appropriate treatment in all altitude illnesses is to descend" (JTS 2024) | Going-down mode, own trail reversed, signal spots, outbox ladder, handover card (F6, F7, F8, F13) |

### 5.4 The medical rules we encode (published, fixed, testable)
- **2018 Lake Louise AMS Score:** 4 symptoms, each 0–3: **headache, nausea/vomiting, fatigue, dizziness/light-headedness** (the sleep item was removed in 2018).
  - **AMS = total ≥ 3 including ≥ 1 point of headache, after a recent ascent** ([2018 consensus, PMC6191821](https://pmc.ncbi.nlm.nih.gov/articles/PMC6191821/)).
  - **Severity:** the paper says research is lacking to split the score into severity bands, and suggests **3–5 mild, 6–9 moderate, 10–12 severe** for those who want bands. We use them for wording only, never to relax a verdict.
  - **Operator practice (examples, not standards):** one Kilimanjaro operator makes a guide decide at 6–8 and **descends above 8** ([Kandoo](https://www.kandooadventures.com/plan-to-climb-kilimanjaro/avoid-altitude-sickness/)).
- **Red flags → go down now (code, never AI):**
  - **HACE (brain):** confusion, unusual behaviour, **ataxia**, severe drowsiness.
  - **HAPE (lungs):** breathless **at rest**, can't walk without stopping, persistent cough (frothy/pink sputum), blue lips, fast breathing at rest.
  - **AMS getting worse despite rest**, or any AMS while still ascending.
- **Guided field tests (code-scored taps):**
  - **Heel-to-toe walk:** watch them walk heel-to-toe for a short distance and do a 180° turn. The UIAA calls it "a very sensitive and simple field test for HACE" ([UIAA MedCom](https://theuiaa.org/documents/mountainmedicine/English_UIAA_MedCom_Rec_No_2_AMS_HAPE_HACE_2012_V3.3.pdf); [StatPearls](https://www.ncbi.nlm.nih.gov/books/NBK430916/)). Results: steady / wobbly / can't. Wobbly or can't = red flag. Age affects balance ⚠️ so we show "compare with how they walked at home" in the help text.
  - **Resting breath count:** a 30 s timer, tap per breath ×2 → breaths/min.
    - Literature: tachypnea for the Lake Louise HAPE criteria is usually **>20/min**; one study found **>21/min with heart rate >95 and SpO₂ <86%** diagnostic at 2,700–3,500 m ([PMC4646906](https://pmc.ncbi.nlm.nih.gov/articles/PMC4646906)).
    - **Our rule ⚠️:** >20/min at rest counts as a HAPE sign **only together with** another HAPE sign or symptom; **>30/min at rest is a red flag alone**. Both thresholds are in Remote Config.
  - **Optional oxygen reading (SpO₂):** typed in, or read from a paired watch (F10c). **Trend only, never overrides symptoms.**
    - Normal values drop a lot with altitude: **~84 ± 4% at 4,000 m** ([PMC4059097](https://pmc.ncbi.nlm.nih.gov/articles/PMC4059097/)); **~79% at rest at Everest Base Camp, 5,300 m** ([Xtreme Everest, PMC8077104](https://pmc.ncbi.nlm.nih.gov/articles/PMC8077104)).
    - We flag only **a fall versus their own earlier readings at the same altitude**, or a reading much lower than the rest of the group ("lower than fellow travelers" is a HAPE clue in StatPearls).
- **Ascent rules (plan check, F3):**
  - Above 3,000 m, **don't increase sleeping altitude by more than ~500 m per day**, and **add a rest day every 3–4 days** (WMS via [AAFP](https://www.aafp.org/afp/2020/0415/p505.html) / [CDC Yellow Book](https://www.cdc.gov/yellow-book/hcp/environmental-hazards-risks/high-altitude-travel-and-altitude-illness.html)) ⚠️ verify the exact wording in WMS 2024 (Luks et al., WEM 2024;35(1_suppl):2S–19S).
  - **Sleeping altitude matters more than the highest point of the day.** We now take it from the **real GPS track** (F7), not only from the plan.
- **Oxygen and pressure bags (F12, F6):**
  - WMS 2024: for HAPE, **start oxygen if available and start descent**. If descent isn't possible or is delayed, continue oxygen or use a portable hyperbaric chamber (Gamow bag). Oxygen "sufficient to raise SpO₂ to >90% or to relieve symptoms" can be used **while waiting to descend or when descent is not practical** ([Medscape WMS 2024 summary](https://reference.medscape.com/cc2/p10/wms-altitude-illness-high-altitude-pulmonary-edema-guideline-2026a1000m91)).
  - A pressure bag lowers the effective altitude by **~1,000–3,000 m within minutes**, depending on the starting altitude ([Wikipedia](https://en.wikipedia.org/wiki/Portable_hyperbaric_bag)).
  - ⇒ The app says: **oxygen and pressure bags buy time; going down is the treatment.** The app **never recommends a flow rate or a drug dose**: the guide's training or a doctor sets them, and the app only does the arithmetic.
- **Never ascend with symptoms. Descend if symptoms worsen.** (WMS core rule.)

### 5.5 New evidence for v3 (what the field already does, and what's missing)
- **Guides already check twice a day, on paper.** Kilimanjaro operators report a **twice-daily pulse-oximeter + Lake Louise check** for every client ([Ultimate Kilimanjaro](https://ultimatekilimanjaro.com/daily-health-checks/), [Easy Travel](https://www.easytravel.co.tz/mount-kilimanjaro/health-safety/daily-health-checks/); operator pages ⚠️ self-reported). One operator notes that **trends matter more than single readings** ([Tusker](https://www.tusker.com/kilimanjaro-altitude-safety/)). ⇒ **We aren't inventing a new habit. We make the existing one offline, consistent, multilingual and shareable.** This is our strongest impact argument.
- **Helicopter-rescue fraud has made evacuation records matter.**
  - Nepal's police found **171 fraudulent evacuations out of 1,248** by one rescue firm (2022–2025, **$10.31 M** in claims); **32 people were charged** ([Kathmandu Post](https://kathmandupost.com/money/2026/03/27/inside-nepal-s-fake-rescue-racket), [IBTimes](https://www.ibtimes.co.uk/nepal-everest-rescue-scam-32-charged-1789961)).
  - A government committee recommends that helicopter firms, hospitals, tour operators and insurers **submit details of rescue flights and medical treatment** to the Tourist Search & Rescue Committee ([The Star](https://www.thestar.com.my/aseanplus/aseanplus-news/2026/04/07/nepal-vows-action-against-helicopter-rescue-scams)). Some insurers have dropped trekking cover in Nepal or raised it.
  - ⇒ A **timestamped record of checks, test results and oxygen use**, made by fixed code at the time, helps a real evacuation get approved and paid, and it helps nobody fake one (F13). We call it **"an honest record"**, never "fraud-proof".
- **Clinics are seasonal.** The Himalayan Rescue Association runs aid posts at **Pheriche** (EBC route) and **Manang** (Annapurna) in **spring and autumn**, plus **Everest ER at base camp in spring only**; ~450–650 patients a year ([HRA](https://www.himalayanrescue.org/news/brief-report-of-spring-season---2025), [ExplorersWeb](https://explorersweb.com/everest-emergency-clinic-prepares-for-the-season/)). ⇒ The pack stores **"open in season"**, and the cloud re-checks it when online.
- **Signal is patchy and the sources disagree** (§6.10): signal is good Lukla–Namche, patchy to Tengboche, and weak or unreliable from Dingboche up, with conflicting claims about NTC vs Ncell and about base camp. Lodges sell **Everest Link** Wi-Fi cards ([Mosaic](https://mosaicadventure.com/internet-access-on-everest-base-camp-trek/), [Advanced Adventures](https://www.advadventures.com/blog/stay-connected-on-the-everest-base-camp/)). ⇒ **Measure the signal ourselves** along the track.
- **Satellite messaging can't be relied on here.** Pixel Satellite SOS (Pixel 9 and later, not 9a) is listed for the US, Canada, Europe and Australia; we found **no confirmation for Nepal, Tanzania or Peru** ([Google help](https://support.google.com/pixelphone/answer/15254448?hl=en)). ⇒ We prepare an SMS-sized message any device can send (phone SMS, satellite SOS where it exists, Garmin inReach via share), and we never promise satellite.
- **Phone GPS works without internet**, but GPS altitude is erratic and the barometer smooths it; continuous GPS drains the battery ([HikeTracker notes](https://apps.apple.com/us/app/hiketracker/id1567996400?uo=4), [SectionHiker](https://sectionhiker.com/?p=155980)). ⇒ Record every few minutes, fuse in the barometer, and take the **night-time median** as the sleeping altitude.

---

## 6. Product spec

### 6.0 Tech stack
| Layer | We use | Why |
|---|---|---|
| **Android (on the trail)** | Kotlin + Jetpack Compose, `firebase-ai` + `firebase-ai-ondevice`, MapLibre Native, FusedLocation + barometer, TelephonyManager, ML Kit/CameraX QR | Phones are what people carry; GPS, offline speech, Nano via AICore; submission category |
| **Web (plan at home + follow dashboard + full offline demo on a laptop)** | TypeScript + React + Vite PWA, `firebase/ai`, MapLibre GL JS, service worker | Chrome desktop has on-device Nano, so judges can run the whole loop offline; multi-platform credit |
| **On-device AI** | Gemini Nano via Firebase AI Logic | Private, free, offline |
| **Cloud AI** | `gemini-3.5-flash-lite` (default fallback), `gemini-3.8-flash` for the agent tasks; Google Search + **Maps grounding (live only)** | Free tier ("billing not required") |
| **Rules engine** | Plain TypeScript + Kotlin implementations of §5.4 + oxygen arithmetic + track facts, **same golden fixtures on both** | The decision must be exact and identical everywhere |
| **Offline map + places** | **OpenStreetMap vector tiles as one PMTiles file** + OSM places (villages with `ele`, `aeroway=helipad`, `amenity=clinic/hospital`) + bundled gazetteer of popular routes | ODbL licence allows offline storage; Google Maps data may not be cached (§2.7) |
| **Pairing** | QR codes (offline, cross-platform, payload ≤ ~1 KB); **later:** Nearby Connections (Android, Bluetooth/Wi-Fi), Health Connect | QR needs no radio permissions and also works web↔phone |
| **Firebase** | App Check, Remote Config (prompt pack, schemas, thresholds, red-flag keywords, timer defaults; **in-code defaults for offline**), Firestore (offline persistence: checks, outbox, follow data), Anonymous Auth, Hosting | Required/encouraged; free tier |
| **Reused from Nobody Missing (low-level only)** | Inference router + privacy guard, outbox/queue + connectivity check, prompt-pack loader, App Check setup, MapLibre + PMTiles loader, fixture-test harness | Saves days; product, UI, mascot and story are new |
| **Testing** | Vitest, JUnit, Playwright; eval scripts §7 | Tech evidence |
| **Repo** | New public GitHub repo, Apache-2.0 | Required |

### 6.1 Persona and roles
**One primary role: the phone holder** (a guide, a solo hiker, or one friend). They check themselves and anyone with them. Two **optional, light** additions in v3:
- **Followers** (family, the agency office): open a web link and **read** the trip. They never write, and they never see names unless the phone holder allows it.
- **Companion phones** (a trekker's own phone): join the group by scanning a QR **offline**. They can self-check, and the result passes to the group phone by QR. The group phone stays the source of truth.

Demo story (synthetic people), Everest Base Camp route:
- **Dawa, 31, guide.** Holds the group phone (a Pixel with Nano). Group of 3.
- **Sofia, 58.** First time at altitude, from Madrid, takes blood-pressure medicine, prefers Spanish, says "just tired". Her daughter in Madrid follows the trip.
- **Tom, 26.** Fit, wants to skip the rest day, uses his own phone as a companion.
- **The group carries** 2 oxygen cylinders (4 L, 300 bar) and a pulse oximeter.
- **Followers:** the agency office in Kathmandu + Sofia's daughter.
- A solo hiker on Kilimanjaro: a list of one, followers = family, the overdue alert is their safety net.

### 6.2 Features, priorities, device/cloud split
| # | Feature | Priority | Device (why) | Cloud (why) | Mode / AI calls |
|---|---|---|---|---|---|
| F1 | **Plan** (optional): ① pick a bundled route (1 tap) ② **manual day editor**: add/remove/move days, place + sleeping altitude, "+ rest day", **no AI needed** ③ AI fill from pasted, photographed or spoken text. Altitude profile chart with rule warnings per day | MUST | Manual editor + gazetteer work offline; **offline AI fill: Nano** extracts `[{day, place}]`, code looks up altitudes, unknown places flagged for manual entry | At home: the agent reads the itinerary, grounding checks places and altitudes; **sees only the route** | `PREFER_IN_CLOUD` for text→days on **web and phone** (cloud whenever there is signal, Nano offline); photo of an itinerary: cloud only; 1 call + code |
| F2 | **Check a person**: their words → symptoms → **Lake Louise + red flags** → result. **Uses their history (§6.14):** an opening question written from the last check ("at 18:30 you had a mild headache: better, same or worse?"), "↑ was 1" on each symptom, a score-history chart on the result | **MUST (core)** | Nano extracts (last check given as context); code scores, writes the opening question from templates, draws the history. **No Nano?** 4-question tap form | Trip review over the whole history when online (insight only) | `ONLY_ON_DEVICE` + guard; **2–3 Nano calls** (opening question: 0) |
| F3 | **Plan warnings**: tomorrow vs rules, using the **real sleeping altitude from the track**: >500 m gain above 3,000 m, no rest day in 3–4 days, **anyone amber/red today**, **you're ahead/behind plan** | MUST | All code | — | 0 calls |
| F4 | **Guided field tests** inside Check, only when needed: heel-to-toe walk, breath count, optional SpO₂ | MUST | Code-scored taps + timer | — | 0 calls |
| F5 | **Reminders + re-check timers** (local notifications, no internet): **morning check 07:00**, **evening check on arrival** (detected from the track: "you arrived at 4,410 m, +543 m — check now, while it's light"); amber → alarm in N h (default 4 h, the night re-check, §6.16); going-down mode → every 30 min. Every alarm says **why**; the night one shows tonight's forecast low | MUST | Local alarms | Weather forecast fetched when online, cached | 0 calls |
| F6 | **Go Down + going-down mode**: why (rule), target ("back to where they last slept well, −300 to −1,000 m"), live progress "−210 of −500 m", time estimate from **your own track**, nearest clinic (open in season?), helipad, signal spot, "don't let them go alone" | MUST | All code + pack + track | — | Nano only explains |
| F7 | **GPS track** (auto, offline): breadcrumb every few minutes + barometer + **signal level + "data worked"**; nightly sleeping altitude; the way down = the track reversed; map card | MUST | GPS + PMTiles + local DB | — | 0 calls |
| F8 | **Outbox ladder** (automatic): data/lodge Wi-Fi → SMS (user taps send) → share to satellite/inReach → "walk to nearest signal: Pangboche, ~1 h 20 min down (from your track)" + big-text card/QR for a porter or lodge phone. Priority evac > checks > questions > summary | MUST | Queue, SMS-size compression | Firestore sync | Local → cloud |
| F9 | **Queued questions**: medicine questions get "ask a doctor; we'll check when there's signal" now and a grounded answer with sources later | SHOULD | Code rule detects drug names / "with" / "together" | Grounded answer | `ONLY_IN_CLOUD` (queued) |
| F10 | **Pairing**: **a) follow link** (QR/link → web dashboard, read-only) **b) companion phone** (QR join; self-check → result QR → group phone; red/amber self-check ⇒ "check Tom in person") **c) health devices** (Health Connect SpO₂/HR) | a, b: MUST · c: NICE (post-hackathon) | QR encode/decode, offline | Firestore for a) | 0 calls |
| F11 | **Follow dashboard (web)**: per trip: people with dots + trend, last sync + last position, **overdue** (expected camp vs last sync, computed in the browser, no server code), evacuation requests, oxygen status, an AI daily summary in the follower's language | MUST | — | Firestore + cloud summary | `ONLY_IN_CLOUD`, 1 call per sync |
| F12 | **Oxygen planner**: cylinders (count, litres, bar), **this person's own gauge readings** (temperature-corrected; set flow only until there are 2 readings), flow set by the guide/doctor → **time left per cylinder and in total**, leak warning when real use > set flow, compared with **descent time from the track** and **hours until first light**. Approximate, with a reserve | MUST | All code | — | 0 calls |
| F13 | **Incident log + handover card + incident record**: the guide talks ("gave oxygen 2 litres at 2:30, she vomited") → events; handover card for the clinic/helicopter crew (EN + their language); the timestamped record for agency/insurer | MUST (log + card) · SHOULD (cloud report: **drafted automatically** when the evacuation request syncs; the agency reviews and approves before anything is shared; families never see it) | **Nano** extracts events, code validates; Nano writes the summary from code-assembled facts | Report draft, family message, translation | `ONLY_ON_DEVICE` (log + card; template if no Nano: the card holds health data), `ONLY_IN_CLOUD` (report, from code-assembled facts) |
| F14 | **Automatic plan re-check when online**: track facts + plan → grounded check (clinic open?, altitudes right?, safer re-plan if behind or someone is amber) → suggestions as **accept/reject**, never applied silently | SHOULD | Diff shown on the phone | Agent with grounding, **≤3 rounds** | `ONLY_IN_CLOUD` |
| F15 | **Trek summary**: altitude + score chart per person for their own doctor | NICE | Local | — | 0 calls |

Always:
- A **device/cloud/code badge** on every output (green = this device, blue = cloud, grey = fixed code).
- **The rule that fired is always shown.** Never a bare verdict.
- **The app only says "OK to continue", "don't go higher", or "go down now". Never "safe to go higher".**
- The person's own words are shown next to the extracted symptoms; one tap corrects any symptom.
- **Oxygen, pressure bags and medicines never turn a red verdict green.** They're shown as "buys time".

### 6.3 AI call budget: max 3 Nano calls per user action
**Check (Nano, offline):**
| Case | Nano calls | Steps |
|---|---|---|
| Normal | **2** | [code: red-flag word scan] → **① extract** `{headache, gi, fatigue, dizziness: 0–3, hints:[…]}` (+ track facts as context) → code validates + scores + trend + plan rules → **② explain** (EN/ES) |
| Unclear answer ("not great") | **3** | ① extract → **② one follow-up** → ③ explain |
| Red flag found by code | **0–1** | Straight to Go Down; Nano only explains; template if slow |
| No Nano / Nano fails | **0** | Tap form → same score → template |

**Other actions:**
| Action | Calls | Where |
|---|---|---|
| Plan from text, offline | 1 Nano + code gazetteer | device |
| Plan from text, at home | ≤3 agent rounds (read → ground places → build + code-validate) | cloud |
| Incident voice note | 1 Nano (extract events) | device |
| Handover card | 1 Nano (write from facts), template fallback | device |
| Auto plan re-check | ≤3 agent rounds | cloud, when online |
| Follower summary / translation / incident report / trip review | 1 each | cloud, when online (automatic on sync, except the report: §6.18) |
| Unknown place altitude (plan) | 1 grounding call | cloud, when online; offline it stays blank |
| Map, track, plan rules, tests, timers, oxygen, pairing, outbox | **0** | code |

Routing rules (thresholds in Remote Config, with offline defaults):
1. **Health text is `ONLY_ON_DEVICE`** with our guard: extraction, follow-up, the plain-words explanation, the incident log and the handover card. **Never `PREFER_ON_DEVICE`**, because that mode falls back to the cloud when Nano is missing. Without Nano: tap form + fixed templates, never a silent cloud call.
2. **Token budget ≤ ~1,000 per call.** The GPS track enters only as **track facts** (§6.12, ~150 tokens).
3. **Medicine questions** → queued for the cloud + "ask a doctor" now.
4. **Warm the model** at app open; **reuse sessions** where the SDK allows ⚠️ check the Firebase wrapper.
5. **Timeouts:** device > 8 s → tap form / template text (measured 2026-11-28, Chrome Nano, real check prompt: 2.4–3.8 s warm); cloud > 8 s → device.
6. **Red flags never wait for AI.**
7. **What the cloud sees:** person codes, scores, red-flag IDs, track facts (if the phone holder allows), last/evacuation GPS point, the route. **Never** names (unless allowed for followers), medicines, own words or the raw trail.

### 6.4 Platforms
| | Android (on the trail) | Web (at home and for followers) |
|---|---|---|
| Plan | Pick route, manual editor, offline AI fill | **Same editor on a big screen**, paste/photo → cloud agent, send to the phone by QR |
| Track, Check, Result, going-down mode, oxygen | **Yes** (core) | Same loop for the judges' laptop demo |
| Pairing | Show/scan QR; (later) Nearby Connections, Health Connect | Show QR; open follow link |
| Follow dashboard | — | **Yes** (agency/family) |
- **Submit under Android** ("Best Android" + multi-platform). One shared prompt pack + schemas + **one golden fixture set**.

### 6.5 Firebase services
- **AI Logic** (Gemini Developer API, free models), **App Check** (Play Integrity / reCAPTCHA Enterprise; debug tokens for judges), **Remote Config** (prompt pack, thresholds, red-flag keywords, timer defaults, model names), **Firestore** (offline persistence; checks, evac requests, follow data; rules: the trip's device writes, followers with the trip link read), **Anonymous Auth**, **Hosting** (web + dashboard).

### 6.6 Data model (draft)
```
trips/{tripId}: routeName, startDate, packVersion, followers[{type(agency|family|friend), shareNames(bool)}],
                expected[{day, campName, sleepAltM}]            // for "overdue"
trips/{tripId}/pack: days[{day, place, sleepAltM, maxAltM, source(route|manual|ai_device|ai_cloud)}],
                     places[{name, type(village|lodge|helipad|clinic|signal|wifi), altM, lat, lng,
                             source(osm|guide|trip|community), season?, lastSeen?}],
                     mapFile{url, bbox, sizeMB}, rulesVersion
trips/{tripId}/checks/{checkId}: personCode, time, altM, lat, lng, lls{headache,gi,fatigue,dizziness,total}, ams,
                     tests{tandemGait, breathsPerMin?, spo2?}, redFlags[], verdict(ok|no_higher|go_down),
                     ruleIds[], inferredBy(device|cloud|form), by(group|companion)
trips/{tripId}/trackFacts: nights[{date, sleepAltM}], gainTodayM, hoursAtAlt, lastWellAltM, descentMinToLastWell
trips/{tripId}/evac/{id}: personCode, verdict, redFlags[], lat, lng, createdAt, status, incidentSummary
trips/{tripId}/oxygen: cylinders[{id, litres, bar, startBar, inUseSince?, flowLpm?}]  // flow typed by guide
local only (never synced): names (unless shareNames), medicines, health notes, own words, raw GPS trail,
                     signal log (only anonymized signal points may be shared, opt-in), incident voice notes
trips/{tripId}: + kind(A|B|C), startAltM ; pack.days[]: + visit(bool)            // §6.17 day visit = not a sleeping altitude
trips/{tripId}/oxygen: + reads[{cylId, at, gaugeBar, tempC, bar15}]               // §6.13 measured flow, cold-corrected
trips/{tripId}/weather: nights[{place, nightLowC}], savedAt, source("open-meteo")  // §6.16 cached forecast
trips/{tripId}/reviews/{personCode}: text, basedOnChecks, createdAt               // §6.14 cloud trip review (insight only)
trips/{tripId}/followers: + lastReceivedAt                                         // Pair screen: "has updates up to 09:40"
checks: + companionSelfAt (time the companion self-check was made)                 // §6.9 Pair
outbox (local): pending jobs with priority (evac > checks > questions > summary)
```

### 6.7 Privacy and safety
- **Synthetic data only** in the repo, demo and tests.
- **Names, medicines, own words, voice notes and the raw GPS trail stay on the device.** Followers see person codes (or first names if allowed), scores, verdicts, the last GPS point and evacuation requests.
- **Not a medical device.** Every result: "Decision support based on published guidelines. A doctor or guide decides." The app can only make the cautious call stricter.
- **Oxygen arithmetic is approximate**: "about 5 h left (±1 h); check the gauge". The app never sets a flow rate or a dose.
- **Safety targets (§7):** red-flag recall **100%** on the test set (keywords + Nano + tests: all three must miss for a failure); no "OK" verdict when the ground truth is AMS; oxygen calculator 100% on fixtures.

### 6.8 Mascot: the chullo giraffe (replaces Pika, 2026-11-27)
- A **baby giraffe in an Andean chullo** (knitted mountain hat: pom-pom, zigzag band, ear flaps, braided ties). The long neck = **the one who sees trouble early and watches over the group**; the chullo = cold nights, mountains, warmth. It **is** the Thin Air Buddy: the app speaks through it ("Hi, I'm your Thin Air Buddy").
- File: `mock/mascot/giraffe.svg` — one SVG, made with the `ip-as-logo` skill's rules (simple rounded shapes, peeks in from the lower-left, readable at 32 px), drawn in code (the user chose SVG over an image model). Colours: sunny yellow + chestnut on glacier blue; the hat red/navy/gold (user asked for a real chullo, so more than the skill's 3 colours).
- **Motion (built into the SVG, no JS):** blink, head bob, ear flicks, horn wobble, pom-pom bounce, braids swing; off with "reduce motion". On the result screen: calm for 🟢, slow sway for 🟠, a short alert wiggle for 🔴.
- Candidates kept for reference: `mock/mascot/giraffe-A1…C2.svg` + `mock/mascot/index.html`.
- In the real app since 2026-11-28: web (`web/public/mascot/giraffe.svg`) and Android (launcher icon + in-app PNG rendered from the same SVG).

### 6.9 Screens and flow (Today is home; few taps)
```
                       ┌──────── Plan (optional: route / manual / AI) ────────┐
                       ↓                                                       │
  open app ──→ ② TODAY (home: altitude now, tonight, people, oxygen, outbox) ──┘
                 │   ↑                        ↑ (auto) GPS track + signal log, all day
                 ↓   │                        │
              ③ CHECK ──→ ④ RESULT ──🟢/🟠──→ back to Today (🟠 sets alarm)
                                   └──🔴──→ ⑤ GOING DOWN (progress, re-checks, oxygen, incident log, handover)
  [any time with signal] outbox sends → web FOLLOW dashboard updates; cloud re-checks the plan → suggestions on Today
  [pairing] Today → Pair → QR (follow link / companion phone)
```
| # | Screen | What's on it | Taps |
|---|---|---|---|
| ① | **Plan** | Route chips · manual day list (place, sleep altitude, + rest day, drag to reorder) · "✨ Fill from text" · altitude chart with warnings · people (stored on the phone) · followers · "download map + Nano" | Route: 1; edit a day: 2 |
| ② | **Today** (home) | Where you are + tonight's sleeping altitude and gain vs rule, then **the day as a timeline (§6.15)**: ✓ morning check → walk → **NOW: evening check** (people 🟢🟠🔴 with score history inside it) → night re-check (why + forecast low) → tomorrow (plan, "don't go higher" warnings, cloud plan suggestions). Map card at the bottom | — |
| ③ | **Check** | Progress bar (Listen → Confirm → Result) · the giraffe asks the opening question from the last check · big mic or the tap form → words + correctable symptoms ("↑ was 1") → only if needed: walk test, breath count, SpO₂. Started from the big red **Check** button (person picker) or a person row | 3–4 |
| ④ | **Result** | 🟢 OK to continue · 🟠 Don't go higher, rest, re-check in 4 h · 🔴 Go down now → ⑤. Always: the mascot (moves with the verdict), "what happens next" (alarm set / request queued or sent), rule, history chart, plain words + read aloud, badge | 1 |
| ⑤ | **Going down** | Live "−210 of −500 m", ETA from track · next re-check in 30 min · oxygen time left vs ETA · 🎙️ incident log · handover card · evacuation message + outbox ladder | 1 per note |
| ⑥ | **Pair** | **How it connects** (companion phone → QR offline → this phone → signal → web followers, each link with live status) · **Your group** (each person: device — none / own phone paired / this phone — plus latest status and one action: Pair, Scan result, Check in person) · **Following** (who follows, what they have received up to when, how many updates wait) · "See what Tom's phone shows" (companion sees only himself + the plan) · follow / join codes in a sheet | 1–2 |
| W1 | **Web: Plan at home** | The same editor + chart, paste/photo itinerary → cloud agent → send to phone by QR | |
| W2 | **Web: Follow** | Trip status, people, last position on the map, overdue banner, evacuation request, oxygen, AI summary in the follower's language | 0 (read) |

Design rules: big touch targets, high contrast for snow glare, works with gloves, read-aloud on every result, everything after setup works in airplane mode, **no screen blocks Today** (no forced onboarding).

### 6.10 Map, places and signal: research and decisions
- **Places offline = OpenStreetMap.** Villages with `ele`, `aeroway=helipad`, `amenity=clinic|hospital`, lodges. Extracted for the trek's bounding box at Plan time, plus a **bundled gazetteer** (name → altitude) for popular routes, so offline AI fill works with no download.
- **Google Maps grounding is used live only.** It checks the plan, describes places and confirms that a clinic is open at Plan or re-check time. Its text is not stored offline, because the terms forbid exporting/caching except place IDs. **This closes the old ⚠️.**
- **Clinics carry a season** (HRA Pheriche/Manang: spring + autumn; Everest ER: spring). Outside the season the card says "may be closed, last confirmed: …".
- **Signal spots: what we researched**
  - Carrier and trekking-blog claims **conflict** above Namche (NTC vs Ncell, base camp yes/no).
  - **OpenCelliD** tower positions are estimates, sparse in remote areas, and sometimes ~35 km off; a tower's position also says nothing about coverage in a deep valley. ⇒ **Not used**, or a weak hint at most.
  - **Satellite SOS** isn't confirmed in Nepal/Tanzania/Peru. ⇒ Not relied on.
  - Crowdsourced signal apps (CoverageMap, OpenSignal) prove that **phones logging their own signal** produces real coverage maps. On Android this is a plain API; iOS doesn't allow it.
- **Signal spots: our approach** (three sources, each labelled with its source and age)
  1. **This trip (always):** each GPS breadcrumb records signal level + whether data actually worked; each outbox success is a confirmed spot ("last worked: today 14:10"). Works from day 1 with no one else.
  2. **Guide notes:** "signal at the Pangboche ridge", "Everest Link Wi-Fi at the lodge". One tap to add a pin.
  3. **Community (opt-in, later):** anonymized signal points from past trips, merged into future packs ("reported by 14 trekkers, last 3 days ago"). The cold start is solved by 1 + 2.
- **Size:** ⚠️ a 20–100 MB PMTiles estimate for a trek area at walking zoom; measure (set G). Without tiles, the track still draws as a line with direction and altitude.
- **The way down = your own trail reversed.** No routing engine, no "safe route" promise: "back the way you came to Pheriche (−340 m), about 1 h 40 min uphill on your track, likely less downhill".

### 6.11 Focus rule (keeps this an altitude product, not a tracker)
Every location feature must answer one of three questions, or it's cut:
1. **How high do I sleep tonight, and how fast did we climb?** → track + plan rules.
2. **How far down, and how long?** → track reversed, ETA, oxygen vs ETA.
3. **Where can I get help?** → clinic (in season), helipad, signal spot, outbox ladder.

Not built: turn-by-turn navigation, POI discovery, plant/wildlife Q&A, step counts, social feed. This is the clearest difference from Trail (2025) and from tracker apps, so say it in the write-up.

### 6.12 Track facts (how the GPS track makes the AI stronger, offline and online)
Code turns the raw trail into a small, checkable summary. Only this summary goes to any model:
```
trackFacts = { nights:[{date:"Nov 25", sleepAltM:3440},{date:"Nov 26", sleepAltM:3867},{date:"Nov 27", sleepAltM:4410}],
               gainTodayM:543, gainLast2DaysM:970, hoursAtCurrentAlt:9, restDaysSoFar:1,
               lastWellAltM:3867 (from checks), descentToLastWell:{distKm:9.8, upMin:190, estDownMin:120},
               nearestSignal:{name:"Pangboche", downMin:80, lastWorked:"Nov 26 14:10"},
               aheadOfPlanDays:0 }
```
- **Offline (Nano):** explanations use real history: "You slept at 3,440 m, then climbed 970 m in two days; tonight is your first night at 4,410 m". The follow-up question can ask about the right moment ("since you arrived 9 h ago?"). Plan warnings and ETA are code.
- **Online (cloud):** the same facts (never the raw trail) let the agent **re-plan the remaining days** against the rules, confirm that the next clinic is open, and write the follower summary. This is why the track makes both sides stronger without breaking privacy.

### 6.13 Oxygen planner (F12): the arithmetic (code, fixtures)
- **Free gas per cylinder (L) ≈ water volume (L) × pressure (bar).** A 4 L cylinder at 300 bar ≈ **1,200 L** (published 300 bar data: 2 L → ~612 L, 5 L → ~1,530 L; [Luxfer](https://www.luxfercylinders.com/wp-content/uploads/2025/10/Medical-Emergency-Services-First-Responders-Specification-Sheet.pdf)). We apply a **−10% real-gas/leak margin** ⚠️ our choice.
- **Usable = (gauge bar − reserve bar) × litres × 0.9.** Reserve default **20 bar** (Remote Config). Regulators lose accuracy at low pressure.
- **Minutes left = usable ÷ flow (L/min).** The flow is **typed by the guide or doctor**, never suggested. Without a gauge reading, estimate from the start time: `bar_now ≈ bar_start − flow × minutes ÷ litres`, labelled "estimated, check the gauge".
- **Preventive checks (warnings, never orders):**
  - Total time left < **descent ETA × 1.5** → "Oxygen may not last the way down. Start descending now; check the spare."
  - Time left < **hours until first light** (when descending at night isn't possible) → "Not enough oxygen for the night at this flow."
  - The last cylinder is in use → "Last cylinder."
- Example: 2 cylinders, #1 in use since 02:30 at 2 L/min, gauge 300 bar → (300−20)×4×0.9 = 1,008 L ÷ 2 = **~8 h 24 min**; #2 full adds ~8 h 24 min ⇒ **~16 h total** vs a 2 h descent ✅ vs 4 h to first light ✅.

- **Oxygen from history (v3.1).** People use oxygen differently (breathing, mask fit, leaks), so the set flow is only the starting guess. Each gauge reading is stored per person and per cylinder. With ≥2 readings, code uses the **measured** flow: `L/min = (bar₁₅(first) − bar₁₅(last)) × litres ÷ minutes`. If it is >15% above the set flow → "check mask, tubing and regulator for leaks".
- **Cold correction.** Gauge pressure scales with absolute temperature (gas law), so a cylinder filled at 15 °C reads ~8% low at −9 °C (300 → ~275 bar) with no gas used. Without a correction, a warm first reading and a cold later one look like a big leak. Code compares readings at 15 °C: `bar₁₅ = bar × 288 ÷ (273 + T)`, with T from the cached forecast ⚠️ (the cylinder lags the air temperature; an estimate). Source for the effect: aviation oxygen capacity charts ([TM 55-1510-221-10](https://aviationandaccessories.tpub.com/TM-55-1510-221-10/css/TM-55-1510-221-10_68.htm)).

### 6.14 Checks use the person's history (v3.1)
- **Opening question from the last check, written by code (0 AI calls):** "At 18:30 you had a mild headache. Better, same or worse? Any nausea, tiredness, dizziness?" Templates in the 5 on-device languages, filled from the last check's fields.
- **The 4 Lake Louise items are scored fresh every time** (never copied from last time; the score must stay valid). After extraction, each symptom shows "↑ was 1" / "↓ was 2".
- **Nano gets the last check as context** (with the track facts, still ~150 tokens), so "worse than before" in the person's words is understood.
- **Result shows the history chart** (score per check, time, sleeping altitude). The rule "worse despite rest (3 → 8)" already uses it.
- **"Smarter AI" = cloud, when online:** a **trip review** reads every check + track facts and writes the pattern ("symptoms began on the first night above 4,000 m, right after the biggest climb; slower days above 3,500 m next time"). Shown on the phone and to followers. **Insight only; it never changes a verdict.** One cloud call per sync.

### 6.15 Today as a day timeline (v3.1)
Problem found in the mock review: Today showed altitude, people and warnings with no order, so a new user asked "what is this, why is there a people check?". Today now reads as the day's story, with one **NOW** step:
```
✓ Morning check · 07:10       everyone OK at Tengboche
✓ Walked to Dingboche          +543 m · 4 h 10 min · data worked at Pangboche
● NOW Evening check 1/3 done   why: altitude sickness usually starts 2–12 h after arriving higher (CDC) → people list here
○ Night re-check 22:30         only Sofia (amber) · why at night · tonight −9 °C
○ Tomorrow                     rest day ✓ · "don't go higher" · cloud plan suggestion
```
Each step says **why** in one line. Built from code only (checks, track, timers, plan).

### 6.16 Night re-check and weather (v3.1)
- **Why the night alarm exists:** someone amber in the evening gets a re-check 4 h later, even at night. Oxygen is **lowest during sleep** (nocturnal hypoxemia, [review](https://pmc.ncbi.nlm.nih.gov/articles/PMC8035920)), and the dangerous forms (HACE/HAPE) often show up overnight; waiting for morning loses the dark hours you'd need to go down. The alarm text says this.
- **Temperature, when online:** fetch the forecast **night low for each planned stop** and cache it for offline. [Open-Meteo](https://open-meteo.com/en/docs) recommended: no key, an `elevation` parameter that corrects the forecast to the village's height (90 m terrain model), data CC BY 4.0 (the free API is non-commercial; paid plan for commercial) ([licence](https://open-meteo.com/en/licence)). Alternative: [Google Weather API](https://developers.google.com/maps/documentation/weather/faq) (fits the Google story, but has strict caching terms ⚠️, which doesn't suit an offline app).
- **Offline:** phones have no air thermometer (battery temperature is not air temperature), so we show the cached forecast with its age: "Tonight −9 °C (forecast saved 2 days ago)".
- **What code does with it (no AI):**
  - Below −5 °C: "keep phones and the oximeter in a sleeping bag". Phones work from 0 to 35 °C and can switch off in the cold ([Apple](https://support.apple.com/en-us/118431)).
  - Below −5 °C: "keep sick people warm"; cold is a listed HAPE risk factor (raises lung artery pressure).
  - It corrects oxygen gauge readings (§6.13).

### 6.17 Three kinds of altitude trip: A, B, C (v3.1)
The rules care about **where you sleep and how fast it rises**, not how you got up. So trips are grouped by **how people get up and how long they stay**, not by place. Plan shows 3 chips; each opens its example routes; the start altitude comes from the template.

| Kind | How | Examples | What the app does | Fit |
|---|---|---|---|---|
| **A. On foot, several days** | trek, climb, pilgrimage | Everest trek, Kilimanjaro, Aconcagua, Kailash | Everything (this document) | ✅ full: the demo |
| **B. By road / rail, several days** | car, jeep, bus, train | Ladakh road trips (Manali → Sarchu 4,290 m → Leh), Tibet overland, high-plateau jeep tours | Same as A. GPS/barometer record altitude in a vehicle too; the leader (driver/tour lead) = the guide. "Road travel does not help acclimatization" ([Leh](https://leh.nic.in/48-hours-acclimatization-for-tourists-arriving-in-leh/)) | ✅ full |
| **C. Day trip up and down** | cable car, mountain railway, summit road | Jade Dragon Snow Mountain glacier cable car to ~4,506 m from Lijiang ~2,400 m; oxygen cans are sold/rented there ([1](https://topchinatravel.com/lijiang/cableways-in-jade-dragon-snow-mountain.htm), [2](https://www.gokunming.com/en/listings/item/34143/jade_dragon_snow_mountain_glacier_park)); similar mountain railways and summit roads elsewhere ⚠️ | **No sleeping-altitude rule** (the visit is marked "day visit, not a night"). Altitude sickness takes 2–12 h to build ([CDC](https://www.cdc.gov/yellow-book/hcp/environmental-hazards-risks/high-altitude-travel-and-altitude-illness.html)), so the risk is the thin air itself: dizziness, fainting, breathlessness, people with heart/lung illness. Kept: quick check at the top, red flags, "go down now" = next car down, tour leader checks the group. Before going: heart/lung illness or pregnancy → ask a doctor | 🟡 partial |
| ~~D. Fly in and stay~~ | | fly-in cities, work postings | Dropped: hospitals and signal are there; little for this app to add | ❌ |

- **Rules in code:** a `visit` day is not a sleeping altitude (skipped by the >500 m/day and streak rules) and shows the day-visit advice above. A single jump of >1,500 m by vehicle shows amber "can't be split: rest 48 h, don't go higher, sleep lower first" instead of an unusable red.
- **Hackathon scope:** demo story = A (Everest). The Plan chips show B and C working, plus one sentence in the video/write-up. Later: a C "day visit" screen (altitude now + quick check + "go down" + reminder of planned time at the top).
- **Name:** **Thin Air Buddy** covers A, B and C: it is about the thin air, not the trek (A1).

### 6.18 What runs by itself vs what needs a tap (v3.2)
Principle: **anything that only moves or prepares information runs by itself; anything that changes the plan, starts treatment, or speaks for someone needs a human tap.** Important results that arrive by themselves are **surfaced, not buried**: the Today "Next" button (priority: going down → night re-check due → evening check due → plan change → medicine answer → walk) or a notification.

| Feature | Trigger | Offline | When signal returns |
|---|---|---|---|
| GPS track, signal log, night sleeping altitude | **Automatic** (background) | ✅ | — |
| Plan rules on any edit, track facts, oxygen time left, "overdue" (web) | **Automatic** (code) | ✅ | ✅ |
| Red-flag word scan in a check | **Automatic** | ✅ | ✅ |
| Amber → alarm set; going-down → 30-min re-check | **Automatic** (rings by itself) | ✅ | ✅ |
| **Check reminders**: morning 07:00, evening on arrival | **Automatic** (local notification; "Start" or "In 30 min") | ✅ | ✅ |
| Nano warm-up at app open | **Automatic** | ✅ | ✅ |
| **Outbox send, evacuation first** | **Automatic on signal** | queues | ✅ sends |
| Heartbeat (last position, "alive") | **Automatic on signal** | — | ✅ |
| Weather forecast refresh | **Automatic on signal** | cached | ✅ |
| **Plan re-check** (cloud agent) | **Automatic on signal** → suggestion; it becomes the Today **"Next"** button ("Review plan change") once no check is due | — | ✅ runs; **Apply needs a tap** |
| Follower summaries (their language) | **Automatic on sync** | — | ✅ |
| Trip review (history patterns) | **Automatic on sync** (≥3 checks) | — | ✅ insight only |
| Queued medicine answer | **Automatic on signal** + **notification** ("Read" / "Later"); also on the "Next" button until read | "ask a doctor" now | ✅ answer with sources |
| Start a check, say/choose words, walk test | **Tap** | ✅ | ✅ |
| Start going down | **Tap** (a person confirms) | ✅ | ✅ |
| Oxygen start, gauge reading | **Tap** | ✅ | ✅ |
| Voice incident note, handover card, porter card | **Tap** | ✅ | ✅ |
| SMS send | **Tap** (the OS requires it) | ✅ (1 bar) | — |
| Pairing (follow code, join code, scan result) | **Tap / scan** | ✅ QR | ✅ |
| Plan: pick route, edit, "Fill from text" | **Tap** | ✅ Nano | ✅ cloud |
| Incident report for agency/insurer | **Drafted automatically** when the evacuation request syncs (cloud, from code-assembled records) → **agency taps Approve** before it is shared with a clinic/insurer; never shown to family | — | ✅ |

**Mode choice for `PREFER_IN_CLOUD`** (cloud when there is signal, Nano when not): only jobs with **no health data** where cloud quality clearly helps: (1) plan from text, on web **and phone**; (2) unknown place altitudes; (3) itinerary photos (cloud only). Everything with symptoms, medicines, own words or names stays `ONLY_ON_DEVICE` (never `PREFER_*`), and cloud-only jobs (`ONLY_IN_CLOUD`) receive code-assembled facts, never raw words.

### 6.19 Design system (from the mock, v3.2)
- **Brand from the mascot:** glacier blue, sunny yellow, chestnut, chullo red/navy/gold; rounded font; zigzag ribbon from the chullo band.
- **No emoji.** One line-icon set; **one icon + colour per feature** everywhere (check red pulse, plan yellow map, pair blue link, oxygen teal, night purple moon, weather sky thermometer, incident log violet mic, going down red arrow).
- **Verdict colours are global:** green OK, amber don't go higher, red go down: verdict card, avatar ring, history bars, web banner.
- **Phone layout:** app bar with the mascot; bottom bar Today · Plan · **Check (raised red button)** · Pair · Down (lights up only in a descent); one "Next" button on Today.
- **Altitude is shown as a shape:** 3-night chart in the Today card, map + altitude profile, plan chart with the 3,000 m zone.
- **Motion:** screen enters once per change (never replayed on re-render), NOW pulse, mic ring, sheets slide up, mascot sways (amber) / wiggles (red); all off with "reduce motion".

---

## 7. Evaluation plan (Tech evidence; accuracy first)
All sets are synthetic with ground-truth JSON in `shared/fixtures/`, run device vs cloud with accuracy + latency.
| Set | Feature | Content | Metric / target |
|---|---|---|---|
| A | F2 extraction | **60 symptom descriptions** in everyday words (EN 40, ES 20): understated, mixed, negations, slang | Per-symptom accuracy; **Lake Louise total within ±1**; AMS yes/no accuracy |
| B | Red flags | **30 descriptions with HACE/HAPE signs** + 30 decoys | **Recall 100%** (code + Nano + tests); false-alarm rate reported |
| C | F3 plan rules | 25 itineraries (EBC, Annapurna, Kilimanjaro, Inca Trail, Aconcagua) | Code unit tests: 100% |
| D | F4 tests + F6 | Scripted gait/breaths/SpO₂ × symptoms → verdicts | Code unit tests: 100% |
| E | F9 routing | 30 questions (symptoms, pack facts, medicines, interactions) | **0 medicine questions answered on the device** |
| F | Call budget + latency | All actions on a laptop (Chrome) + a Pixel | **≤3 Nano calls per action**; p50/p95; **< 3 s per check** |
| G | Map + track | EBC PMTiles; a recorded or replayed track | Size, offline load time, battery for 1 h of tracking, **sleeping-altitude detection ±30 m** |
| H | F12 oxygen | 20 cylinder/flow/gauge scenarios | Code unit tests: 100% |
| I | F1 offline plan fill | 20 typed/spoken plans ("Namche tomorrow, then Tengboche…") | Days + places correct; unknown places flagged, never invented |
| J | F13 incident log | 20 voice notes (oxygen, vomiting, medicine given, walking) | Event accuracy; **0 invented doses** |
| K | §6.14 history | 30 check histories → opening question (5 languages) + "was n" deltas + "worse despite rest" rule | Code unit tests: 100%; items always scored fresh |
| L | §6.13 measured oxygen | 15 gauge-reading series at −20…+20 °C, incl. a leak | Code unit tests: measured flow within ±10%; leak warning fires; no false leak from cold alone |
| M | §6.17 trip kinds | Day-visit days + >1,500 m single jumps (flight/road) | Code unit tests: visit days skip sleep rules; jump rule amber, not red |
- Accuracy-first: if Nano on set A is below the bar (Remote Config; default within 3 points of cloud), the Check screen leads with the tap form and uses the words only as hints.
- The **rules engine, oxygen arithmetic and track facts** share golden tests on web (Vitest) and Android (JUnit).

---

## 8. Demo video (≤ 3:00)
- **0:00–0:25:** "Up to 40% of trekkers above 4,000 m get altitude sickness. Guides already check clients twice a day, on paper. The cure is simple: go down. People die because the decision happens at night, with no signal, and the sick person can't judge themselves." "Thin Air Buddy: Gemini Nano on the phone, fixed medical rules in code, the cloud before you go and when signal returns."
- **0:25–0:45:** **Web, at home:** pick EBC → the chart shows day 5 is +543 m → edit by hand / "+ rest day" → the cloud agent checks places (blue badges) → QR → the phone has the plan; Sofia's daughter opens the follow link.
- **0:45–1:20:** **Airplane mode, Android.** Today: the "Next" button, altitude from GPS, the 3-night chart (+543 m), the map + altitude profile, signal badges. Check Sofia in Spanish (the giraffe asks from her last check) → device badges → score 3 → 🟠 + alarm at 22:30. Tom self-checks on his phone → QR → the group phone: "check Tom in person".
- **1:20–2:00:** The night alarm → Sofia worse → walk test "wobbly" → 🔴 **Go down now**: the track back to Tengboche (where she last slept well), ETA, oxygen from her own gauge readings "~12 h left vs 2 h 30 min down", leak warning. Dawa talks: "gave oxygen two litres at two thirty" → the incident log fills (device badge) → handover card.
- **2:00–2:35:** Reaching the Pangboche signal spot → **outbox sends** → the web follow page lights up (evacuation request, position), the daughter gets a Spanish summary (blue badge), the cloud re-plans the rest of the trip for Tom.
- **2:35–3:00:** Numbers (extraction accuracy, red-flag recall 100%, ≤3 AI calls, < 3 s per check, "X on device / Y cloud"), "AI never decides: code does", Android + web running.

---

## 9. Write-up structure (Devpost)
Inspiration (evidence §5, the 5 failure points, paper checks today) → What it does (Today, Plan, Track, Check, Going down, Pair & Follow) → **How we use Firebase AI Logic** (mode table §2.1, call budget §6.3, track facts §6.12, privacy guard, Remote Config, App Check, Firestore, Auth) → **Evaluation** (§7, benchmark §2.2) → **Why AI never decides** (safety design, oxygen arithmetic) → Focus rule and how we differ from Trail → Challenges (token budget, warm-up, the drug-question miss, map terms, signal research, Nano phone coverage) → What's next (community signal map, Nearby Connections, Health Connect, Kilimanjaro/Andes packs, iOS).

---

## 10. Plan for the last 3 days (Fri Nov 27 → Mon Nov 30, 2:00 PM PT)
Already built and verified (PROGRESS.md, 2026-11-24): rules engine + golden tests (171 Vitest, 11 JUnit), 4 screens on web and Android, offline map loader, outbox, re-check alarms, GPS trail, receiver page, eval page, demo mode.

| Day | Date | Goal |
|---|---|---|
| A | Fri Nov 27 | **Code-only features with tests (web + shared fixtures):** manual plan editor + altitude chart; track facts (night sleeping altitude, ETA, signal log); oxygen arithmetic (set H). Today becomes home (no forced setup). Firebase project + real Nano runs (sets A/B) |
| B | Sat Nov 28 | Going-down mode + incident log (Nano extract) + handover card; QR pairing (follow link + companion check); web follow dashboard (overdue in the browser); Android: track facts + oxygen + going-down screen + QR show/scan |
| C | Sun Nov 29 | Film (hill + airplane mode, laptop for web), edit, Devpost story, README numbers, upload to YouTube |
| — | Mon Nov 30 | Buffer; submit before 2:00 PM PT |

**Cut line (drop in this order):** F15 trek summary → F10c Health Connect → community signal map → F14 auto re-check (show a manual "re-check plan" button instead) → F9 queued questions → cloud incident report (keep the on-device handover card) → offline AI plan fill (keep route + manual editor) → companion-phone QR (keep the follow link) → Spanish → full-screen map.
**Never cut:** ③ Check, ④ Result with Go Down + track route, the walk test, F8 outbox, F11 follow dashboard (basic), F12 oxygen arithmetic, rules/oxygen tests, red-flag eval.

---

## 11. Risks and mitigations
| Risk | Mitigation |
|---|---|
| Medical liability / wrong "OK" | AI never decides; fixed published rules; only cautious verdicts; oxygen never relaxes a verdict; disclaimers; red-flag recall 100% target with three paths |
| Scope creep in the last 3 days | v3 adds mostly **code** (editor, track facts, oxygen, QR) with fixtures; strict cut line §10; polish > features |
| Looks like Trail or a tracker | Focus rule §6.11; no navigation/POI/Q&A; the track is used only as altitude evidence |
| Not "substantially different" from Nobody Missing | New repo, name, mascot, story, users, features; only low-level utilities shared |
| Most real phones lack Nano | The tap form gives the same score; say it openly; show Nano on Pixel/laptop in the video |
| Nepali not supported on device | English UI for guides; trekkers' languages (en/es/de/fr/ja) on device; Nepali via the cloud only when online ⚠️ |
| GPS altitude noise | Barometer fusion, night median, ±30 m test (set G); the plan altitude is shown side by side |
| GPS drains the battery | Record every few minutes, pause when not moving; measure (set G) |
| Oxygen estimate wrong | Reserve + margin, "check the gauge", warnings only, fixtures (set H) |
| Signal spots wrong | Source + age on every spot; this-trip measurements first; never promise satellite |
| Google Maps terms | Offline data from OSM only; grounding live only |
| Followers see too much | Codes by default, names only if allowed, never medicines or words |
| Judges in the EEA/UK can't use the cloud on the free tier | The full offline loop works without the cloud; README explains |
| **TrekGuard** (existing Android app: offline maps, AMS self-check, SOS) makes "first" claims wrong | Never claim "first altitude app"; claim the combination (check others, rule shown, plan rules, going-down mode, follow page) after checking its current features (§3) |
| Open-Meteo free API is non-commercial | Fine for the hackathon; paid plan or the CC BY 4.0 data for a product; attribution in About |
| ~~Real app still uses the old name and Pika~~ | Done 2026-11-28: name, giraffe and v3 screens in `web/` and `android/`; package names stay |
| Nano model download (first run, large) | Download on Wi-Fi at home with the offline map ("Ready for offline" card); tap form until ready |
| ⚠️ Unverified guideline details (500 m wording, breathing thresholds) | Read WMS 2024 + LLS 2018; cite the exact text in the app's "why" panel; thresholds in Remote Config |

## 12. Decisions
| # | Decision | Date |
|---|---|---|
| A1 | Name **Thin Air Buddy** + subtitle "Altitude sickness checks, even with no signal." Why: plain words anyone understands ("thin air" = high up, hard to breathe), easy to spell, warm; "buddy" = the hiking buddy system (never alone, watch each other) = "anyone checks anyone". Rejected: "Altitude Trek Guard" (too close to the existing **TrekGuard** app), Altitude/Elevation names (crowded by altimeter apps). Exact-name web search: no product called "Thin Air Buddy" (closest: "AirBuddy", a scuba air system) ⚠️ not a trademark search. Mascot: **chullo giraffe** = the buddy (was Pika) | 11-27 (changed) |
| A2 | **One primary role: the phone holder.** v3 adds read-only **followers** (web) and optional **companion phones** (QR, offline). The group phone stays the source of truth. No accounts | 11-27 (changed) |
| A3 | **Today is home.** Plan is optional and never blocks; Check → Result → Today; red → going-down mode | 11-27 (changed) |
| A4 | **Offline map from OSM** (PMTiles + OSM places + gazetteer). **Google Maps grounding live only** (terms). The way down = own trail reversed | 11-27 (refined) |
| A5 | **Max 3 Nano calls per user action**; max 3 cloud-agent rounds. Score, red flags, tests, plan rules, oxygen, map and pairing are code | 11-27 (refined) |
| A6 | **Android (trail) + Web (plan + follow dashboard + laptop demo)**; submit under Android; **both shown in the mock and the video** | 11-27 |
| A7 | Demo route **Everest Base Camp**, one Spanish-speaking trekker; product is global | 11-24 |
| A8 | **Manual plan editor without AI** is first-class; AI only fills it in (cloud at home, Nano offline); cloud re-checks automatically when online; changes need one tap | 11-27 |
| A9 | **GPS track feeds the rules and the AI as "track facts"**, never raw points | 11-27 |
| A10 | **Oxygen planner = arithmetic only**; never suggests flow or doses | 11-27 |
| A11 | **Signal spots = measured on this trip + guide notes**; community map later; no OpenCelliD; no satellite promise | 11-27 |
| A12 | **Focus rule §6.11** for all location features | 11-27 |
| A13 | **Checks use history:** code-written opening question from the last check; items still scored fresh; cloud trip review = insight only | 11-27 |
| A14 | **Today = day timeline** with one NOW step and a one-line "why" per step | 11-27 |
| A15 | **Weather = cached forecast** (Open-Meteo, elevation-corrected) for night lows; used for cold tips and gauge correction; never for a verdict | 11-27 |
| A16 | **Three trip kinds A/B/C** (on foot days · road/rail days · day trip up & down); fly-in/stay and work shifts dropped; demo stays EBC | 11-27 |
| A17 | **Oxygen time left from the person's own gauge readings** (≥2, at 15 °C), set flow before that | 11-27 |

**Still to check:** WMS 2024 exact wording (500 m/day; breathing thresholds); Nano on Android with Spanish; Firebase wrapper session reuse; EBC PMTiles size (set G); Gemini API terms for storing the grounded *plan check text* in the trip (we store our own code-made pack, so we believe this is fine ⚠️).

---

## 13. Local files
- Research archive: `../other/temp/firebasehybridaihackathon/` (SUMMARY.md, RESEARCH_usecases.md, RESEARCH_ideas_world.md, rules.txt, details_faqs.txt, examples/RANKED.md, chromeai2025/, docs/).
- Clickable UX mock (no backend): `mock/index.html` (v3: web + phone side by side); `mock/v1-phone-only.html` (first version).
- Benchmark (§2.2): `tools/bench-nano.js`. Map build: `tools/build-map.sh`. Demo pack: `shared/demo/ebc-pack.json` (hand-checked).

## 14. Key sources
- Hackathon: https://firebasehybridaihackathon.devpost.com/
- Firebase hybrid: https://firebase.google.com/docs/ai-logic/hybrid-on-device-inference , https://firebase.google.com/docs/ai-logic/hybrid/web/get-started ; Maps grounding: https://firebase.google.com/docs/ai-logic/grounding-google-maps ; Gemini API terms: https://ai.google.dev/gemini-api/terms ; data retention: https://ai.google.dev/gemini-api/docs/zdr
- Lake Louise 2018: https://pmc.ncbi.nlm.nih.gov/articles/PMC6191821/
- WMS 2024: https://journals.sagepub.com/doi/10.1016/j.wem.2023.05.013 ; HAPE summary: https://reference.medscape.com/cc2/p10/wms-altitude-illness-high-altitude-pulmonary-edema-guideline-2026a1000m91 ; appraisal: https://www.mdpi.com/1660-4601/22/2/284 ; AAFP 2020: https://www.aafp.org/afp/2020/0415/p505.html
- UIAA HACE/HAPE recommendations: https://theuiaa.org/documents/mountainmedicine/English_UIAA_MedCom_Rec_No_2_AMS_HAPE_HACE_2012_V3.3.pdf ; StatPearls HACE: https://www.ncbi.nlm.nih.gov/books/NBK430916/
- HAPE breathing rate: https://pmc.ncbi.nlm.nih.gov/articles/PMC4646906 ; SpO₂ at altitude: https://pmc.ncbi.nlm.nih.gov/articles/PMC4059097/ , https://pmc.ncbi.nlm.nih.gov/articles/PMC8077104
- Pressure bag: https://en.wikipedia.org/wiki/Portable_hyperbaric_bag ; oxygen cylinder capacities: https://www.luxfercylinders.com/wp-content/uploads/2025/10/Medical-Emergency-Services-First-Responders-Specification-Sheet.pdf
- CDC Yellow Book: https://www.cdc.gov/yellow-book/hcp/environmental-hazards-risks/high-altitude-travel-and-altitude-illness.html ; JTS 2024 CPG: https://jts.health.mil/assets/docs/cpgs/Altitude_Emergencies_Prehospital_Environment_05_Mar_2024_ID95_v1.2.pdf
- Operator checks: https://ultimatekilimanjaro.com/daily-health-checks/ , https://www.easytravel.co.tz/mount-kilimanjaro/health-safety/daily-health-checks/ , https://www.kandooadventures.com/plan-to-climb-kilimanjaro/avoid-altitude-sickness/ , https://www.tusker.com/kilimanjaro-altitude-safety/
- Nepal deaths: https://www.thieme-connect.com/products/ejournals/abstract/10.1055/s-2007-1024601 , https://english.nepalnews.com/?p=183512 , https://www.clinician.com/articles/16421-altitude-sickness-and-adventure-travel
- Rescue fraud: https://kathmandupost.com/money/2026/03/27/inside-nepal-s-fake-rescue-racket , https://www.ibtimes.co.uk/nepal-everest-rescue-scam-32-charged-1789961 , https://www.thestar.com.my/aseanplus/aseanplus-news/2026/04/07/nepal-vows-action-against-helicopter-rescue-scams
- HRA aid posts: https://www.himalayanrescue.org/news/brief-report-of-spring-season---2025 , https://explorersweb.com/everest-emergency-clinic-prepares-for-the-season/
- Signal in Khumbu: https://mosaicadventure.com/internet-access-on-everest-base-camp-trek/ , https://www.advadventures.com/blog/stay-connected-on-the-everest-base-camp/ , https://www.nepalvisiontreks.com/blog-detail/everest-base-camp-trek-connectivity-guide-2026 ; OpenCelliD: https://en.wikipedia.org/wiki/OpenCelliD , https://radiusdesk.com/wiki24/technical_lte-geo ; crowdsourced signal: https://coveragemap.com/signal-mapping
- Satellite SOS (Pixel): https://support.google.com/pixelphone/answer/15254448?hl=en
- Nearby Connections: https://developers.google.com/nearby/connections/overview ; Health Connect vitals: https://developer.android.com/health-and-fitness/health-connect/experiences/vitals
- Kilimanjaro: https://pubmed.ncbi.nlm.nih.gov/19115914/ , https://www.theuiaa.org/avoiding-the-perils-of-kilimanjaro/
- Nepal trekkers and guide rules: https://english.nepalnews.com/?p=150359 , https://everestchronicle.com/nepals-new-trekking-rules-prove-effective-amid-himalayan-storms
- v3.1: Open-Meteo docs/licence: https://open-meteo.com/en/docs , https://open-meteo.com/en/licence ; Google Weather API FAQ: https://developers.google.com/maps/documentation/weather/faq ; sleep hypoxemia at altitude: https://pmc.ncbi.nlm.nih.gov/articles/PMC8035920 ; Apple temperature range: https://support.apple.com/en-us/118431 ; HAPE + cold: https://wikem.org/wiki/High_altitude_pulmonary_edema ; Leh 48 h: https://leh.nic.in/48-hours-acclimatization-for-tourists-arriving-in-leh/ ; Jade Dragon cable car: https://topchinatravel.com/lijiang/cableways-in-jade-dragon-snow-mountain.htm , https://www.gokunming.com/en/listings/item/34143/jade_dragon_snow_mountain_glacier_park ; Aconcagua HAPE: https://pubmed.ncbi.nlm.nih.gov/39692528/ ; gauge vs temperature: https://aviationandaccessories.tpub.com/TM-55-1510-221-10/css/TM-55-1510-221-10_68.htm
- Past winner Trail (2025): `chromeai2025/winners/trail-2ia5xw.txt`
