package org.altitudetrekguard.ui

import android.Manifest
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.speech.RecognizerIntent
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.jsonObject
import org.altitudetrekguard.AtgApp
import org.altitudetrekguard.adapters.FirebaseAiLogicInference
import org.altitudetrekguard.domain.*
import org.altitudetrekguard.features.*
import java.io.File
import java.time.LocalDate

// One role (the phone holder), one loop, 4 screens: ① Setup -> ② Today -> ③ Check -> ④ Result -> ② Today (+ full map).
private val Ink = Color(0xFF13212E); private val Bg = Color(0xFFF4F1EA); private val Ok = Color(0xFF1E8E4F)
private val Amber = Color(0xFFB7791F); private val Red = Color(0xFFC62233); private val Cloud = Color(0xFF2563C9); private val Muted = Color(0xFF6B7A89)
private fun vColor(v: String?) = when (v) { "ok" -> Ok; "no_higher" -> Amber; "go_down" -> Red; else -> Color(0xFFDCD6CA) }
private fun srcColor(s: String?) = when (s) { "device" -> Ok; "cloud" -> Cloud; "code" -> Color(0xFF5B4BB7); else -> Muted }
private fun srcLabel(s: String?) = mapOf("device" to "On this device", "cloud" to "Cloud", "code" to "Rules (code)", "form" to "Tap form", "template" to "Fixed text")[s] ?: (s ?: "")

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val app = application as AtgApp
        setContent { MaterialTheme { Surface(color = Bg) { Root(app) } } }
    }
}

@Composable
private fun Badge(source: String?, demo: Boolean) {
    if (source == null) return
    Text(srcLabel(source) + if (demo && (source == "device" || source == "cloud")) " · demo" else "", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Bold,
        modifier = Modifier.background(srcColor(source), RoundedCornerShape(50)).padding(horizontal = 8.dp, vertical = 2.dp))
}
@Composable private fun CardBox(content: @Composable ColumnScope.() -> Unit) =
    Card(Modifier.fillMaxWidth().padding(vertical = 6.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) { Column(Modifier.padding(14.dp), content = content) }
@Composable private fun H(t: String) = Text(t, fontSize = 20.sp, fontWeight = FontWeight.Bold, color = Ink)
@Composable private fun M(t: String) = Text(t, fontSize = 14.sp, color = Muted)
@Composable private fun BigButton(t: String, color: Color = Ink, enabled: Boolean = true, onClick: () -> Unit) =
    Button(onClick, Modifier.fillMaxWidth().heightIn(min = 60.dp).padding(vertical = 4.dp), enabled = enabled, colors = ButtonDefaults.buttonColors(containerColor = color)) { Text(t, fontSize = 18.sp, fontWeight = FontWeight.Bold) }
@Composable private fun Warn(t: String, danger: Boolean = false) =
    Text(t, Modifier.fillMaxWidth().padding(vertical = 4.dp).background(if (danger) Color(0xFFFCE4E6) else Color(0xFFFDF1DC), RoundedCornerShape(10.dp)).padding(10.dp), fontWeight = FontWeight.SemiBold)

@Composable
private fun Root(app: AtgApp) {
    val trek = app.trek
    var tick by remember { mutableIntStateOf(0) }
    DisposableEffect(Unit) { trek.listen { tick++ }; onDispose { } }
    var screen by remember { mutableStateOf(if (trek.state.trip == null) "setup" else "today") }
    val demo = trek.adapters.env == "demo"
    val ctx = LocalContext.current
    val perms = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { r ->
        if (r[Manifest.permission.ACCESS_FINE_LOCATION] == true || r[Manifest.permission.ACCESS_COARSE_LOCATION] == true) Gps.start(ctx) { trek.recordPosition(it) }
    }
    LaunchedEffect(Unit) {
        if (trek.state.trip != null) Gps.start(ctx) { trek.recordPosition(it) }
        while (true) { delay(30_000); tick++ } // refresh "next check in…"
    }
    run {
        Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()).padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Altitude Trek Guard", fontSize = 18.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                if (demo) Text("Demo  ", color = Muted, fontSize = 13.sp)
                Text(when (trek.online) { true -> "● Signal"; false -> "○ No signal"; null -> "…" }, color = if (trek.online == true) Ok else Red, fontWeight = FontWeight.Bold)
            }
            when {
                screen == "setup" -> SetupScreen(app, demo, tick) { perms.launch(buildList { add(Manifest.permission.ACCESS_FINE_LOCATION); add(Manifest.permission.ACCESS_COARSE_LOCATION); if (Build.VERSION.SDK_INT >= 33) add(Manifest.permission.POST_NOTIFICATIONS) }.toTypedArray()); screen = "today" }
                screen.startsWith("check:") -> CheckScreen(app, screen.removePrefix("check:"), demo, tick) { screen = "result:$it" }
                screen.startsWith("result:") -> ResultScreen(app, screen.removePrefix("result:"), demo, tick) { screen = "today" }
                screen == "map" -> trek.state.trip?.takeIf { tick >= 0 }?.let { t -> MapPanel(t.pack, trek.state.trail, trek.usablePos(), trek.state.signalSpots, null, File(ctx.filesDir, "maps/trek.pmtiles"), 480.dp); PlaceList(t.pack, trek.usablePos()); BigButton("Back") { screen = "today" } }
                else -> TodayScreen(app, demo, tick, open = { screen = it })
            }
        }
    }
}

@Composable
private fun SetupScreen(app: AtgApp, demo: Boolean, @Suppress("UNUSED_PARAMETER") tick: Int, done: () -> Unit) {
    val trek = app.trek; val scope = rememberCoroutineScope(); val ctx = LocalContext.current
    var step by remember { mutableIntStateOf(0) }
    var text by remember { mutableStateOf("") }
    var pack by remember { mutableStateOf<Pack?>(null) }
    var busy by remember { mutableStateOf("") }
    var err by remember { mutableStateOf("") }
    val people = remember { mutableStateListOf<Triple<String, Int?, String>>() }
    val meds = remember { mutableStateListOf<String>() }
    var name by remember { mutableStateOf("") }; var age by remember { mutableStateOf("") }; var lang by remember { mutableStateOf("en") }; var med by remember { mutableStateOf("") }
    var contactType by remember { mutableStateOf("agency") }; var contactLabel by remember { mutableStateOf("") }
    var start by remember { mutableStateOf(LocalDate.now().toString()) }
    val ready = remember { mutableStateListOf<String>() }
    when (step) {
        0 -> CardBox {
            H("1 · Your itinerary")
            M("Paste the day-by-day plan. Gemini in the cloud turns it into an offline Trek Pack. Only the itinerary is sent, never names or health notes.")
            OutlinedTextField(text, { text = it }, Modifier.fillMaxWidth().heightIn(min = 120.dp), label = { Text("Itinerary") })
            BigButton("Build my Trek Pack", enabled = text.isNotBlank() && busy.isEmpty()) {
                busy = "Building in the cloud…"; err = ""
                scope.launch { trek.syncNow(); val r = trek.makePack(text); busy = ""
                    if (r.status == "ok") pack = r.pack else err = if (r.status == "needs_signal") "No signal: the Trek Pack is built in the cloud. Try with signal, or use the demo pack." else "Could not read that itinerary (${r.errors.joinToString("; ")})." }
            }
            OutlinedButton({ text = app.demoPack["itineraryText"].toString().trim('"'); pack = packOf(app.demoPack).copy(builtBy = "demo") }, Modifier.fillMaxWidth()) { Text("Use the demo pack (Everest Base Camp)") }
            if (busy.isNotEmpty()) M(busy)
            if (err.isNotEmpty()) Warn(err)
            pack?.let { p ->
                val w = checkPlan(p.days.map { it.sleepAltM }, trek.rules)
                Spacer(Modifier.height(8.dp)); Text(p.routeName, fontWeight = FontWeight.Bold); M(p.source)
                p.days.forEach { d -> Text("Day ${d.day} · ${d.place} · sleep ${d.sleepAltM} m · highest ${d.maxAltM} m" + (if (d.day in w.gain) "  ⚠️ +${d.sleepAltM - p.days[d.day - 1].sleepAltM} m" else "") + (if (d.day in w.rest) "  ⚠️ rest day due" else ""), fontSize = 14.sp) }
                if (w.gain.isNotEmpty() || w.rest.isNotEmpty()) Warn("Plan check: ${trek.rules.ruleText["R-GAIN"]} Talk to your agency about an extra night.")
                M("${p.places.size} emergency places (helipads, clinics, villages, signal spots).")
                BigButton("Next: who's trekking") { step = 1 }
            }
        }
        1 -> CardBox {
            H("2 · Who's trekking")
            M("You'll check yourself and anyone with you. Names, medicines and notes stay on this phone; the cloud only sees a code like P1.")
            people.forEachIndexed { i, p -> Text("P${i + 1} · ${p.first}${p.second?.let { " · $it" } ?: ""} · ${p.third.uppercase()}${meds[i].takeIf { it.isNotBlank() }?.let { " · 💊 $it" } ?: ""}") }
            OutlinedTextField(name, { name = it }, Modifier.fillMaxWidth(), label = { Text("Name") })
            OutlinedTextField(age, { age = it.filter(Char::isDigit) }, Modifier.fillMaxWidth(), label = { Text("Age") })
            Row { FilterChip(lang == "en", { lang = "en" }, { Text("English") }); Spacer(Modifier.width(8.dp)); FilterChip(lang == "es", { lang = "es" }, { Text("Español") }) }
            OutlinedTextField(med, { med = it }, Modifier.fillMaxWidth(), label = { Text("Medicines (optional)") })
            OutlinedButton({ people += Triple(name.trim(), age.toIntOrNull(), lang); meds += med; name = ""; age = ""; med = "" }, Modifier.fillMaxWidth(), enabled = name.isNotBlank()) { Text("Add person") }
            BigButton("Next", enabled = people.isNotEmpty()) { step = 2 }
        }
        2 -> CardBox {
            H("3 · Who gets updates")
            M("When the phone finds signal it sends daily scores and any evacuation request (with GPS) to this contact's private link.")
            Row { listOf("agency" to "Agency", "family" to "Family", "friend" to "Friend").forEach { (k, l) -> FilterChip(contactType == k, { contactType = k }, { Text(l) }); Spacer(Modifier.width(6.dp)) } }
            OutlinedTextField(contactLabel, { contactLabel = it }, Modifier.fillMaxWidth(), label = { Text("Name (e.g. Kathmandu office)") })
            OutlinedTextField(start, { start = it }, Modifier.fillMaxWidth(), label = { Text("Day 0 of the trek (YYYY-MM-DD)") })
            BigButton("Next", enabled = runCatching { LocalDate.parse(start) }.isSuccess) { step = 3 }
        }
        else -> CardBox {
            H("4 · Get ready to go offline")
            M("Do this on Wi-Fi: downloads Gemini Nano (on-device AI), the offline map file if your build has one, and turns on GPS and re-check alarms.")
            BigButton(if (busy.isEmpty()) "Get ready" else busy, enabled = busy.isEmpty()) {
                busy = "Getting ready…"
                scope.launch {
                    ready.clear()
                    val inf = trek.adapters.inference
                    if (inf is FirebaseAiLogicInference) runCatching { inf.download().collect { busy = "On-device AI: $it" } }
                    ready += "On-device AI: ${trek.checkDevice()}"
                    ready += if (File(ctx.filesDir, "maps/trek.pmtiles").exists()) "Offline map: ready" else "Offline map file not on this phone (places and your trail still show)"
                    busy = ""
                }
            }
            ready.forEach { Text("• $it") }
            BigButton("Ready, you can go offline", Ok, enabled = ready.isNotEmpty()) {
                trek.createTrip(pack!!, people.toList(), meds.toList(), contactType, contactLabel.ifBlank { contactType }, start); done()
            }
        }
    }
}

@Composable
private fun PlaceList(pack: Pack, me: Pt?) {
    val icon = mapOf("helipad" to "🚁", "clinic" to "✚", "signal" to "📶", "village" to "⌂", "lodge" to "⌂")
    val sorted = if (me != null) pack.places.sortedBy { haversineM(me.lat, me.lng, it.lat, it.lng) } else pack.places
    sorted.take(8).forEach { p -> Text("${icon[p.type]} ${p.name}${p.altM?.let { " · $it m" } ?: ""}${me?.let { " · %.1f km".format(haversineM(it.lat, it.lng, p.lat, p.lng) / 1000) } ?: ""}", fontSize = 14.sp) }
}

@Composable
private fun TodayScreen(app: AtgApp, demo: Boolean, @Suppress("UNUSED_PARAMETER") tick: Int, open: (String) -> Unit) {
    val trek = app.trek; val s = trek.state; val scope = rememberCoroutineScope(); val ctx = LocalContext.current
    val t = s.trip ?: return open("setup")
    val i = trek.dayIndex(); val today = t.pack.days[i]; val tomorrow = t.pack.days.getOrNull(i + 1)
    val warn = tomorrowWarnings(t.pack.days.map { it.sleepAltM }, i, trek.verdictsToday(), trek.rules)
    var q by remember { mutableStateOf("") }; var reply by remember { mutableStateOf<Pair<String, String?>?>(null) }
    CardBox {
        Row(verticalAlignment = Alignment.CenterVertically) {
            OutlinedButton({ trek.shiftDay(-1) }) { Text("◀") }
            Text("Day ${today.day} · ${t.pack.routeName}", Modifier.weight(1f).padding(horizontal = 6.dp), fontWeight = FontWeight.Bold, fontSize = 14.sp)
            OutlinedButton({ trek.shiftDay(1) }) { Text("▶") }
        }
        H("Today: ${today.place} · ${today.sleepAltM} m")
        Text(tomorrow?.let { "Tomorrow: ${it.place} · ${it.sleepAltM} m (${if (it.sleepAltM - today.sleepAltM >= 0) "+" else ""}${it.sleepAltM - today.sleepAltM} m)${if (warn.isEmpty()) " ✅" else ""}" } ?: "Last day of the trek.")
        warn.forEach { Warn("⚠️ ${trek.rules.ruleText[it]}${if (it != "R-PERSON") " Add a rest day?" else ""}", it == "R-PERSON") }
    }
    MapPanel(t.pack, s.trail, trek.usablePos() ?: today.lat?.let { Pt(it, today.lng!!) }, s.signalSpots, null, File(ctx.filesDir, "maps/trek.pmtiles"), 220.dp)
    TextButton({ open("map") }) { Text("Open the full map (helipads, clinics, signal spots)") }
    CardBox {
        H("Check someone")
        val now = System.currentTimeMillis()
        s.people.forEach { p ->
            val c = trek.checksOf(p.id); val last = c.firstOrNull(); val before = c.getOrNull(1)
            val trend = if (last != null && before != null) (if (last.total > before.total) " ↑ worse" else if (last.total < before.total) " ↓ better" else " → same") else ""
            val due = p.nextCheckAt != null && p.nextCheckAt <= now
            Row(Modifier.fillMaxWidth().padding(vertical = 4.dp).background(Color.White, RoundedCornerShape(12.dp)).clickable { open("check:${p.id}") }.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(14.dp).background(vColor(last?.takeIf { it.dayIndex == i }?.verdict), RoundedCornerShape(50)))
                Column(Modifier.weight(1f).padding(horizontal = 10.dp)) {
                    Text("${p.name}  ${p.code}", fontWeight = FontWeight.Bold, fontSize = 17.sp)
                    M(last?.let { "${Templates.VERDICT_WORD[it.verdict]} · score ${it.total}$trend" } ?: "Not checked yet")
                }
                Text(p.nextCheckAt?.let { if (due) "Check now" else "Next in ${maxOf(1, (it - now) / 60000)} min" } ?: "Check", color = if (due) Red else Ink, fontWeight = FontWeight.Bold, fontSize = 13.sp)
            }
        }
    }
    CardBox {
        val waiting = s.jobs.filter { it.state != "sent" }
        H("Outbox")
        M(if (waiting.isEmpty()) "Nothing waiting." else "${waiting.size} waiting to send to ${t.contactLabel}")
        if (waiting.any { it.type == "evac" }) Warn("Evacuation request waiting. It sends by itself when there is signal: walk to the nearest signal spot on the map.", true)
        OutlinedButton({ scope.launch { trek.syncNow() } }) { Text("Try to send now") }
    }
    CardBox {
        H("Ask a question")
        M("Trip questions are answered from your pack on this phone. Medicine questions are never answered on the device: they wait for signal and go to cloud Gemini with sources.")
        OutlinedTextField(q, { q = it }, Modifier.fillMaxWidth(), label = { Text("Where is the nearest helipad?") })
        OutlinedButton({ val text = q; q = ""; scope.launch { val r = trek.ask(text, s.people.firstOrNull()?.lang ?: "en"); reply = r.second to r.third } }, enabled = q.isNotBlank()) { Text("Ask") }
        reply?.let { (txt, src) -> Text(txt); Badge(src, demo) }
        s.pending.forEach { M("⏳ \"${it.question}\": waiting for signal") }
        s.answers.reversed().forEach { a -> Text(a.question, fontWeight = FontWeight.Bold); Badge("cloud", demo); Text(a.answer); M(a.caution); a.sources.forEach { M(it) } }
    }
    CardBox {
        val (d, c) = trek.counts()
        H("Where the AI ran")
        M("On-device model: ${trek.deviceStatus} · this session: $d on this device · $c in the cloud. Decisions are always made by code.")
    }
    M("Decision support based on published guidelines (WMS, Lake Louise 2018). Not a medical device: a doctor or guide decides.")
    TextButton({ open("setup") }) { Text("New trip") }
}

@Composable
private fun Levels(lang: String, value: Int?, onPick: (Int) -> Unit) = Row(Modifier.fillMaxWidth()) {
    Templates.LEVELS.getValue(if (lang == "es") "es" else "en").forEachIndexed { n, l ->
        val sel = value == n
        Button({ onPick(n) }, Modifier.weight(1f).padding(2.dp), colors = ButtonDefaults.buttonColors(containerColor = if (sel) Ink else Color.White, contentColor = if (sel) Color.White else Ink), contentPadding = PaddingValues(2.dp)) { Text("$n·$l", fontSize = 12.sp) }
    }
}

@Composable
private fun CheckScreen(app: AtgApp, personId: String, demo: Boolean, @Suppress("UNUSED_PARAMETER") tick: Int, done: (String) -> Unit) {
    val trek = app.trek; val scope = rememberCoroutineScope(); val ctx = LocalContext.current
    val person = trek.state.people.firstOrNull { it.id == personId } ?: return
    var step by remember { mutableStateOf("words") }
    var text by remember { mutableStateOf("") }
    var w by remember { mutableStateOf<WordsResult?>(null) }
    val scores = remember { mutableStateMapOf<String, Int>() }
    var gait by remember { mutableStateOf<String?>(null) }; var bpm by remember { mutableStateOf<Int?>(null) }
    val observed = remember { mutableStateListOf<String>() }; var spo2 by remember { mutableStateOf("") }
    val mic = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        r.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.let { text = if (text.isBlank()) it else "$text $it" }
    }
    fun full() = listOf("headache", "gi", "fatigue", "dizziness").all { it in scores }
    fun cur() = Scores(scores["headache"] ?: 0, scores["gi"] ?: 0, scores["fatigue"] ?: 0, scores["dizziness"] ?: 0)
    val formW = { w ?: WordsResult(emptyList(), null, emptyList(), "form", null, true, false, 0) }
    fun finish(sc: Scores?, wr: WordsResult, withTests: Boolean) {
        step = "busy"
        scope.launch {
            val rec = trek.finish(personId, wr, sc, if (withTests) Tests(gait, bpm, observed.toList(), spo2.toIntOrNull()) else null, text)
            trek.state.people.first { it.id == personId }.nextCheckAt?.let { Recheck.schedule(ctx, personId, person.name, it) }
            launch { trek.syncNow() }
            done(rec.id)
        }
    }
    fun afterScores(sc: Scores, wr: WordsResult) { if (needTests(sc, wr.hints, emptyList(), trek.rules)) step = "tests" else finish(sc, wr, false) }
    CardBox {
        H("Check ${person.name}")
        M("${person.code} · ${trek.today()?.sleepAltM} m")
        when (step) {
            "words" -> {
                M("Ask them how they feel and let them answer in their own words. Their words stay on this phone.")
                BigButton(if (person.lang == "es") "🎙 ¿Cómo te sientes?" else "🎙 How do you feel?", Cloud) {
                    runCatching { mic.launch(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                        .putExtra(RecognizerIntent.EXTRA_LANGUAGE, if (person.lang == "es") "es-ES" else "en-US").putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)) }
                }
                OutlinedTextField(text, { text = it }, Modifier.fillMaxWidth().heightIn(min = 100.dp), label = { Text("Their words") })
                BigButton("Check", enabled = text.isNotBlank()) {
                    step = "busy"
                    scope.launch {
                        val r = trek.words(text, person.lang); w = r
                        when {
                            r.codeFlags.isNotEmpty() -> finish(null, r, false) // red flag found by code: no AI needed to decide
                            r.needForm -> { scores.clear(); step = "form" }
                            else -> { scores.putAll(mapOf("headache" to r.scores!!.headache, "gi" to r.scores.gi, "fatigue" to r.scores.fatigue, "dizziness" to r.scores.dizziness))
                                if (r.followup != null) step = "followup" else if (r.needTests) step = "tests" else finish(r.scores, r, false) }
                        }
                    }
                }
                OutlinedButton({ w = null; step = "form" }, Modifier.fillMaxWidth()) { Text("Use the 4-question tap form") }
            }
            "busy" -> M("Checking… (code first, then Gemini Nano on this phone)")
            "followup" -> w?.followup?.let { (sym, question) ->
                Row { Text("\"$text\"  "); Badge(w?.source, demo) }
                Text(question, fontWeight = FontWeight.Bold, fontSize = 17.sp)
                Levels(person.lang, null) { scores[sym] = it; afterScores(cur(), w!!) }
            }
            "form" -> {
                M(if (w?.needForm == true) "The on-device model is not available or too slow, so we use the standard Lake Louise questions. Same score, no AI." else "The 2018 Lake Louise questions. Same score, no AI.")
                Templates.FORM.getValue(if (person.lang == "es") "es" else "en").forEach { (k, label) -> Text(label, fontWeight = FontWeight.Bold); Levels(person.lang, scores[k]) { scores[k] = it } }
                BigButton("Next", enabled = full()) { afterScores(cur(), formW()) }
            }
            "tests" -> {
                Warn("A few quick checks you do FOR them (a sick person can't judge themselves).")
                Text("1 · Heel-to-toe walk", fontWeight = FontWeight.Bold); M("Ask them to walk 10 steps in a straight line, heel touching toe.")
                Row { listOf("ok" to "Steady", "wobbly" to "Wobbly", "cannot" to "Can't do it").forEach { (k, l) ->
                    Button({ gait = k }, Modifier.weight(1f).padding(2.dp), colors = ButtonDefaults.buttonColors(containerColor = if (gait == k) Ink else Color.White, contentColor = if (gait == k) Color.White else Ink)) { Text(l) } } }
                Text("2 · Breathing at rest", fontWeight = FontWeight.Bold); M("They sit still first. Tap once for every breath for 30 seconds.")
                BreathCounter(bpm) { bpm = it }
                Text("3 · Do you see any of these?", fontWeight = FontWeight.Bold)
                listOf("confusion", "drowsy", "breathless_rest", "cough_froth", "blue_lips").forEach { f ->
                    Row(verticalAlignment = Alignment.CenterVertically) { Checkbox(f in observed, { if (it) observed += f else observed -= f }); Text(Templates.FLAG_LABEL.getValue(f) + if (w?.hints?.contains(f) == true) " · mentioned" else "") }
                }
                OutlinedTextField(spo2, { spo2 = it.filter(Char::isDigit) }, Modifier.fillMaxWidth(), label = { Text("SpO₂ % (optional, trend only)") })
                BigButton("See result", enabled = gait != null) { finish(if (full()) cur() else w?.scores, w ?: formW(), true) }
            }
        }
    }
}

@Composable
private fun BreathCounter(bpm: Int?, onDone: (Int?) -> Unit) {
    var left by remember { mutableIntStateOf(-1) }; var count by remember { mutableIntStateOf(0) }; var first by remember { mutableStateOf<Int?>(null) }
    LaunchedEffect(left) { if (left > 0) { delay(1000); left-- } }
    when {
        bpm != null -> Row { Text("$bpm breaths/min  "); TextButton({ onDone(null); first = null; left = -1 }) { Text("Redo") } }
        left > 0 -> Button({ count++ }, Modifier.fillMaxWidth().height(120.dp), colors = ButtonDefaults.buttonColors(containerColor = Cloud)) { Text("Tap each breath · $count\n${left}s", fontSize = 22.sp) }
        left == 0 -> Column {
            Text("$count breaths in 30 s = ${breathsPerMin(count, first)}/min")
            Row {
                if (first == null) OutlinedButton({ first = count; count = 0; left = 30 }) { Text("Count once more") }
                Button({ onDone(if (first == null) breathsPerMin(count) else breathsPerMin(first!!, count)) }) { Text("Use this") }
            }
        }
        else -> OutlinedButton({ count = 0; left = 30 }) { Text("Start 30-second breath count") }
    }
}

@Composable
private fun ResultScreen(app: AtgApp, checkId: String, demo: Boolean, @Suppress("UNUSED_PARAMETER") tick: Int, back: () -> Unit) {
    val trek = app.trek; val s = trek.state; val ctx = LocalContext.current
    val c = s.checks.firstOrNull { it.id == checkId } ?: return back()
    val person = s.people.first { it.id == c.personId }; val t = s.trip!!; val here = t.pack.days[c.dayIndex]
    val voice = remember { Voice(ctx) }
    val color = vColor(c.verdict)
    Column(Modifier.fillMaxWidth().padding(vertical = 8.dp).background(color, RoundedCornerShape(16.dp)).padding(18.dp)) {
        Text("${person.name} · ${here.sleepAltM} m", color = Color.White, fontWeight = FontWeight.Bold)
        Text(if (c.inferredBy == "code") "Danger sign found: no score needed" else "Lake Louise score ${c.total}${if (c.ams) " · AMS ${c.band}" else ""}", color = Color.White)
        Text(c.explain.title, color = Color.White, fontSize = 28.sp, fontWeight = FontWeight.Bold)
        Text(c.explain.body, color = Color.White, fontSize = 17.sp)
        Row(verticalAlignment = Alignment.CenterVertically) { Badge(c.explain.source, demo); Text("  Words read: ${mapOf("device" to "on this device", "cloud" to "cloud", "code" to "danger words found by code", "form" to "tap form")[c.inferredBy] ?: c.inferredBy} · ${c.calls} AI call(s)", color = Color.White, fontSize = 12.sp) }
    }
    LaunchedEffect(checkId) { delay(600); voice.say("${c.explain.title}. ${c.explain.body}", person.lang) }
    OutlinedButton({ voice.say("${c.explain.title}. ${c.explain.body}", person.lang) }) { Text("🔊 Read aloud") }
    CardBox {
        Text("Why", fontWeight = FontWeight.Bold)
        c.ruleIds.forEach { Text("• ${trek.rules.ruleText[it]}") }
        if (c.flags.isNotEmpty()) M("Signs: " + c.flags.joinToString(" · ") { Templates.FLAG_LABEL[it] ?: it })
        if (c.words.isNotBlank()) M("Their words: \"${c.words}\"")
    }
    if (c.verdict == "no_higher") CardBox { Text("What to do now", fontWeight = FontWeight.Bold); Text("Stay at ${here.sleepAltM} m or lower. Rest, drink, eat if you can. Re-check in ${trek.rules.recheckHours["no_higher"]?.toInt()} h: an alarm is set. If it gets worse at any time, go down.") }
    if (c.verdict == "go_down" && c.descentAltM != null) CardBox {
        val reach = t.pack.days.take(c.dayIndex + 1).filter { it.lat != null && it.sleepAltM <= c.descentAltM }.maxByOrNull { it.sleepAltM }
        val from = Pt(c.lat ?: here.lat ?: 0.0, c.lng ?: here.lng ?: 0.0)
        Text("Go down: to about ${c.descentAltM} m", color = Red, fontSize = 20.sp, fontWeight = FontWeight.Bold)
        Text(reach?.let { "Back the way you came to ${it.place} (${it.sleepAltM} m, ${here.sleepAltM - it.sleepAltM} m lower). Don't let them go alone. Go now, even at night if it is safe to walk." } ?: "Go down at least 300 m, back the way you came. Don't let them go alone.")
        MapPanel(t.pack, s.trail, from, s.signalSpots, reach?.let { DownTarget(it.lat!!, it.lng!!, it.place) }, File(ctx.filesDir, "maps/trek.pmtiles"), 360.dp)
        for (type in listOf("helipad", "clinic", "signal")) t.pack.places.filter { it.type == type }.minByOrNull { haversineM(from.lat, from.lng, it.lat, it.lng) }?.let {
            Text("${mapOf("helipad" to "🚁 Helipad", "clinic" to "✚ Clinic", "signal" to "📶 Signal")[type]}: ${it.name} · ${"%.1f".format(haversineM(from.lat, from.lng, it.lat, it.lng) / 1000)} km")
        }
        val evac = s.jobs.firstOrNull { it.id == "e" + c.id }
        Warn(if (evac == null) "Evacuation request sent." else "Evacuation request to ${t.contactLabel}: ${if (evac.state == "sent") "SENT ✓" else "waiting for signal: sends by itself"}\n${evac.data?.get("sms")?.toString()?.trim('"') ?: ""}", true)
    }
    BigButton("Back to Today", onClick = back)
    M("Decision support from published guidelines (Wilderness Medical Society; 2018 Lake Louise score). It can only make the cautious call stricter, never say \"safe to go higher\". A doctor or guide decides.")
}
