package org.altitudetrekguard.ui

import android.Manifest
import android.content.Intent
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.speech.RecognizerIntent
import android.util.Base64
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.altitudetrekguard.AtgApp
import org.altitudetrekguard.adapters.FirebaseAiLogicInference
import org.altitudetrekguard.domain.*
import org.altitudetrekguard.features.*
import java.io.ByteArrayOutputStream
import kotlin.math.cos

// Thin Air Buddy on the trail (PRODUCT.md §6.9): Today is home · Plan · Check (raised red) · Pair · Down (only in a descent).
// Same design as the web phone view (web/src/ui): the shared kit in Kit.kt, the shared icons (Icons.kt) and mascot moods.
private fun hm(m: Number) = m.toInt().coerceAtLeast(0).let { (if (it >= 60) "${it / 60} h " else "") + "${it % 60} min" }
private fun km(m: Int?) = m?.let { "%,d".format(it) } ?: "—"
private val VERDICT = mapOf("ok" to "OK to continue", "no_higher" to "Don't go higher", "go_down" to "Go down now")

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Icons.load(this)
        val app = application as AtgApp
        Maps.areas = app.trek.routes.maps
        setContent { MaterialTheme { Box(Modifier.fillMaxSize().background(PageBg)) { Root(app) } } }
    }
}

/** The mascot's mood from the app state (same rules as web/src/ui/Mascot.tsx moodOf). */
private fun moodOf(trek: TrekApp): String {
    val s = trek.state; val now = trek.now()
    val recent = s.people.mapNotNull { trek.latest(it.id) }.filter { it.at > now - 86_400_000 }
    return when {
        s.descent != null || recent.any { it.verdict == "go_down" } -> "alarm"
        recent.any { it.verdict == "no_higher" } -> "worried"
        java.util.Calendar.getInstance().apply { timeInMillis = now }.get(java.util.Calendar.HOUR_OF_DAY).let { it >= 22 || it < 5 } -> "sleepy"
        else -> "idle"
    }
}

// ---------- shell: app bar, page, bottom bar (web .appbar / .bnav) ----------
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Root(app: AtgApp) {
    val trek = app.trek; val ctx = LocalContext.current; val scope = rememberCoroutineScope()
    var tick by remember { mutableIntStateOf(0) }
    DisposableEffect(Unit) { trek.listen { tick++ }; onDispose { } }
    var screen by remember { mutableStateOf("today") }
    val voice = remember { Voice(ctx) }
    val perms = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { r -> if (r.values.any { it }) Gps.start(ctx) { trek.recordPosition(it) } }
    val told = remember { mutableSetOf<String>() }
    LaunchedEffect(Unit) {
        perms.launch(buildList { add(Manifest.permission.ACCESS_FINE_LOCATION); add(Manifest.permission.ACCESS_COARSE_LOCATION); if (Build.VERSION.SDK_INT >= 33) add(Manifest.permission.POST_NOTIFICATIONS) }.toTypedArray())
        Barometer.start(ctx) // steadier altitude between GPS fixes (Android only; GPS keeps it honest)
        while (true) { // local reminders while the app is open; re-check alarms also ring when it is closed
            for (d in dueNow(trek)) if (told.add(d.key)) Notify.post(ctx, when (d.kind) { "descent", "night" -> "Re-check ${d.person?.name} now"; "evening" -> "Evening check: ${d.person?.name}"; "morning" -> "Morning check: ${d.person?.name}"; else -> "Check ${d.person?.name} in person" }, d.why, d.key.hashCode())
            delay(20_000); tick++
        }
    }
    if (tick < 0) return
    var picker by remember { mutableStateOf(false) }
    val go: (String) -> Unit = { screen = it }
    Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding()) {
        Row(Modifier.fillMaxWidth().background(Color.White).padding(start = 14.dp, end = 14.dp, top = 8.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Mascot(moodOf(trek), 34.dp, 11.dp); Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                T(when { screen.startsWith("check") -> "Check"; screen.startsWith("result") -> "Result"; screen == "down" -> "Going down"; screen == "plan" -> "Plan"; screen == "pair" -> "Pair"; screen.startsWith("answer") -> "Medicine question"; else -> "Today" }, 17, FontWeight.ExtraBold)
                Mu(when (screen) { "plan" -> "optional · works offline"; "pair" -> "family, agency, own phones"; else -> "${trek.placeHere() ?: "Your trip"}${trek.altNow()?.let { " · ${km(it)} m" } ?: ""}" }, 11.5)
            }
            val waiting = trek.state.jobs.count { it.state != "sent" }
            if (waiting > 0) Chip("$waiting ${if (trek.isOnline()) "sending" else "to send"}", "clock", "a")
            val on = trek.isOnline()
            Row(Modifier.padding(top = 6.dp).clip(RoundedCornerShape(50)).background(if (on) G2 else R2).clickable { trek.setForceOffline(!trek.state.forceOffline); scope.launch { runCatching { trek.syncNow() } } }.padding(horizontal = 9.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Ic("signal", 12, if (on) GInk else RInk, 2.6f); Spacer(Modifier.width(4.dp)); T(if (trek.state.forceOffline) "No signal (test)" else if (on) "Signal" else "No signal", 11.5, FontWeight.ExtraBold, if (on) GInk else RInk) }
        }
        Box(Modifier.fillMaxWidth().height(1.dp).background(Line))
        val scroll = rememberScrollState()
        LaunchedEffect(screen) { scroll.scrollTo(0) } // a new screen starts at the top, like the web
        Column(Modifier.weight(1f).verticalScroll(scroll).padding(12.dp)) {
            when {
                screen.startsWith("check:") -> key(screen) { CheckScreen(trek, screen.removePrefix("check:")) { go("result:$it") } }
                screen.startsWith("result:") -> ResultScreen(trek, screen.removePrefix("result:"), voice, go)
                screen.startsWith("answer:") -> AnswerScreen(trek, screen.removePrefix("answer:"), go)
                screen == "plan" -> PlanScreen(app, go)
                screen == "pair" -> PairScreen(trek, go)
                screen == "down" -> DownScreen(trek)
                else -> TodayScreen(trek, go)
            }
            Spacer(Modifier.height(28.dp)) // room under the raised Check button
        }
        // bottom bar (.bnav): 5 columns, icons + labels, the raised red Check button in the middle
        Box(Modifier.fillMaxWidth()) {
            Column(Modifier.fillMaxWidth().align(Alignment.BottomCenter)) {
                Box(Modifier.fillMaxWidth().height(1.dp).background(Line))
                Row(Modifier.fillMaxWidth().background(Color.White).padding(start = 6.dp, end = 6.dp, top = 6.dp, bottom = 10.dp), verticalAlignment = Alignment.Bottom) {
                    @Composable fun Tab(k: String, icon: String, l: String, enabled: Boolean = true) {
                        val live = k == "down" && trek.state.descent != null
                        val c = if (live) R else if (screen == k) Navy else Color(0xFF5F6980)
                        Column(Modifier.weight(1f).alpha(if (enabled) 1f else .35f).clickable(enabled = enabled) { go(k) }.padding(vertical = 4.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                            Ic(icon, 22, c); Spacer(Modifier.height(2.dp)); T(l, 10.5, FontWeight.ExtraBold, c) }
                    }
                    Tab("today", "home", "Today"); Tab("plan", "map", "Plan")
                    Column(Modifier.weight(1f).clickable { picker = true }.padding(vertical = 4.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        Spacer(Modifier.height(26.dp)); T("Check", 10.5, FontWeight.ExtraBold, Hat) }
                    Tab("pair", "link", "Pair"); Tab("down", "down", "Down", trek.state.descent != null)
                }
            }
            Box(Modifier.align(Alignment.TopCenter).offset(y = (-22).dp).shadow(10.dp, RoundedCornerShape(20.dp), spotColor = Color(0x88D23C2F)).size(58.dp).clip(RoundedCornerShape(20.dp))
                .background(Brush.linearGradient(listOf(Color(0xFFE14D3F), Color(0xFFB52A20)))).clickable { picker = true }, contentAlignment = Alignment.Center) { Ic("check", 26, Color.White, 2.6f) }
        }
    }
    if (picker) ModalBottomSheet(onDismissRequest = { picker = false }, containerColor = Color.White) {
        Column(Modifier.padding(start = 16.dp, end = 16.dp, bottom = 24.dp)) {
            Hd("check", "check", "Who are you checking?", "anyone can check anyone: the sick person can't judge themselves")
            trek.state.people.forEachIndexed { i, p -> val c = trek.latest(p.id)
                PersonRow(p, i, c?.verdict, { picker = false; go("check:${p.id}") }) { T(p.name, 15, FontWeight.ExtraBold); Mu(c?.let { "Last: ${hhmm(it.at)} · ${it.scoreText()}" } ?: "no check yet") } }
            if (trek.state.people.isEmpty()) Mu("No one yet. Add the people with you in Plan.")
            BtnRow { SmallBtn("Add a person", ghost = true, icon = "plus") { picker = false; go("plan") } }
        }
    }
}

/** .person: a soft row with the avatar, text and a chevron. */
@Composable private fun PersonRow(p: Person, index: Int, verdict: String?, onClick: () -> Unit, content: @Composable ColumnScope.() -> Unit) =
    Row(Modifier.fillMaxWidth().padding(top = 7.dp).clip(RoundedCornerShape(16.dp)).background(Soft).clickable(onClick = onClick).padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
        Avatar(p, verdict, 38.dp, index); Spacer(Modifier.width(11.dp)); Column(Modifier.weight(1f), content = content); Ic("chev", 18, Mut) }

@Composable private fun Disc(t: String) = Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
    Ic("ok", 11, Mut); Spacer(Modifier.width(4.dp)); Mu(t, 11) }
@Composable private fun Section(t: String) = T(t.uppercase(), 11, FontWeight.ExtraBold, Mut, Modifier.padding(start = 2.dp, top = 4.dp, bottom = 10.dp))

// ---------- ② Today ----------
@Composable
private fun TodayScreen(trek: TrekApp, go: (String) -> Unit) {
    if (trek.v < 0) return // redraw on every state change
    val s = trek.state; val f = trek.facts(); val nx = nextAction(trek); val due = dueNow(trek); val ox = trek.oxy()
    // hero (.hero): where you are, the altitude, tonight vs last night, one Next button
    Column(Modifier.fillMaxWidth().padding(bottom = 12.dp).shadow(4.dp, RoundedCornerShape(22.dp)).clip(RoundedCornerShape(22.dp)).background(Brush.linearGradient(listOf(Color(0xFF3B5B86), Navy))).padding(14.dp)) {
        Row(verticalAlignment = Alignment.Top) {
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) { Ic("pin", 12, Color(0xFFD5DCEA), 2.6f); Spacer(Modifier.width(4.dp)); T("You're at", 12.5, FontWeight.Bold, Color(0xFFD5DCEA)) }
                T(trek.placeHere() ?: if (s.trail.isEmpty()) "Waiting for GPS" else "Unknown place", 16, FontWeight.ExtraBold, Color.White)
                Row(verticalAlignment = Alignment.Bottom) { T(km(f.curAltM ?: trek.altNow()), 42, FontWeight.Black, Color.White); T(" m", 18, FontWeight.ExtraBold, Color(0xBFFFFFFF), Modifier.padding(bottom = 6.dp)) }
            }
            NightsMini(f.nights, if (f.arrivedAt != null) f.curAltM else null)
        }
        T(if (f.gainTodayM != null && f.arrivedAt != null) "Tonight you sleep ${if (f.gainTodayM >= 0) "${f.gainTodayM} m higher" else "${-f.gainTodayM} m lower"} than last night${if (f.gainTodayM > trek.rules.maxSleepGainM && (f.curAltM ?: 0) > trek.rules.ruleAboveM) " (rule: max ${trek.rules.maxSleepGainM} m)." else "."}"
            else if (s.trail.isNotEmpty()) "GPS records your way and the signal along it, with no internet." else "Location is used on this device only. Allow it so the app can learn your sleeping altitude.", 12, c = Color(0xFFDBE6F5), m = Modifier.padding(top = 2.dp))
        val wx = trek.tonightWx(); val wxSim = s.weather?.source == "sim"
        BtnRow { Chip("GPS · no internet", "signal", "hero")
            if (wx != null) Chip("${wx.lowC} °C tonight" + (if (!wxSim) " · ${agoText(trek.now() - s.weather!!.savedAt)}" else ""), "thermo", if (trek.wxStale()) "" else "hero") }
        Wx.changeText(wx)?.let { T(it, 12, FontWeight.Bold, Color(0xFFFFE08A), Modifier.padding(top = 6.dp)) }
        if (nx != null) Row(Modifier.padding(top = 12.dp).fillMaxWidth().shadow(6.dp, RoundedCornerShape(14.dp)).clip(RoundedCornerShape(14.dp)).background(Color.White).clickable { go(nx.to) }.padding(horizontal = 12.dp, vertical = 11.dp), verticalAlignment = Alignment.CenterVertically) {
            T("NEXT", 10, FontWeight.Black, Color.White, Modifier.clip(RoundedCornerShape(50)).background(Hat).padding(horizontal = 7.dp, vertical = 2.dp)); Spacer(Modifier.width(8.dp))
            T(nx.label, 15, FontWeight.Black, Navy, Modifier.weight(1f)); Ic("chev", 18, Navy, 2.6f) }
        else Row(Modifier.padding(top = 12.dp).fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Color(0x26FFFFFF)).padding(horizontal = 12.dp, vertical = 11.dp), verticalAlignment = Alignment.CenterVertically) {
            Ic("ok", 16, Color.White, 3f); Spacer(Modifier.width(8.dp)); T(s.people.mapNotNull { it.nextCheckAt }.minOrNull()?.let { "Night re-check at ${hhmm(it)} · the alarm rings by itself" } ?: "All done for now", 13.5, FontWeight.Black, Color.White) }
    }
    if (s.oxygen.inUse != null && ox != null) CardBox { Row(Modifier.clickable { go("down") }, verticalAlignment = Alignment.CenterVertically) { Tile("oxy", "oxy"); Spacer(Modifier.width(9.dp)); Column(Modifier.weight(1f)) { T("Oxygen", 14, FontWeight.ExtraBold); Mu("time left (fixed maths, approximate)") }; T(hm(ox.totalMin), 22, FontWeight.Black) } }
    if (s.checks.isEmpty() && s.trail.size < 2) GetStarted(trek, go)
    if (s.plan == null && s.people.isEmpty() && s.trail.size < 2) { Disc("Everything on this screen works in airplane mode."); return }
    Section("Today's story")
    val steps = timeline(trek)
    val tileOf = mapOf("morning" to ("check" to "check"), "walk" to ("nav" to "gps"), "evening" to ("users" to "check"), "night" to ("moon" to "night"), "tomorrow" to ("cal" to "plan"))
    steps.forEachIndexed { idx, st ->
        val now = st.state == "now"; val (icon, kind) = tileOf[st.id] ?: ("check" to "check")
        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min).then(if (now) Modifier.padding(bottom = 12.dp).shadow(3.dp, RoundedCornerShape(18.dp)).border(2.dp, Cloud, RoundedCornerShape(18.dp)).clip(RoundedCornerShape(18.dp)).background(Color.White).padding(10.dp) else Modifier).alpha(if (st.state == "skip") .45f else 1f)) {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Tile(if (st.state == "done") "ok" else icon, if (st.state == "done") "done" else if (now) kind else "mute")
                if (!now && idx < steps.size - 1) Box(Modifier.padding(top = 2.dp).width(2.dp).weight(1f).clip(RoundedCornerShape(2.dp)).background(if (st.state == "done") G else Color(0xFFDFE5EE)))
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f).padding(bottom = if (now) 0.dp else 12.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 1.dp)) {
                    if (now) { T("NOW", 10, FontWeight.Black, Color.White, Modifier.clip(RoundedCornerShape(50)).background(Cloud).padding(horizontal = 7.dp, vertical = 2.dp)); Spacer(Modifier.width(6.dp)) }
                    T(st.title, 14.5, FontWeight.ExtraBold, if (st.state == "done") Mut else Ink) }
                if (st.sub.isNotEmpty()) Mu(st.sub)
                if (st.id == "night" && f.arrivedAt != null) trek.tonightWx()?.let { n -> val cold = n.lowC <= trek.rules.coldTipBelowC
                    Row(Modifier.padding(top = 7.dp), verticalAlignment = Alignment.Top) { if (cold) Mascot("cold", 38.dp) else Tile("thermo", "wx"); Spacer(Modifier.width(8.dp))
                        Column { T("${n.lowC} °C tonight", 12.5, FontWeight.ExtraBold); Mu("forecast from ${agoText(trek.now() - s.weather!!.savedAt)}" + (Wx.changeText(n)?.let { " · $it." } ?: ""), 12)
                            if (trek.wxStale()) Mu("The forecast is old: nights may be colder. It updates by itself at the next signal.", 12)
                            if (cold) { Mu("• Keep phones and the oximeter inside a sleeping bag: phones can switch off below 0 °C.", 12); Mu("• Keep sick people warm: cold raises lung pressure, a HAPE risk (WMS).", 12) } } } }
                if (st.id == "evening" && (st.state != "next" || s.people.isEmpty())) {
                    s.people.forEachIndexed { i, p -> val c = trek.latest(p.id); val d = due.firstOrNull { it.person?.id == p.id }
                        PersonRow(p, i, c?.verdict, { go("check:${p.id}") }) {
                            Row(verticalAlignment = Alignment.CenterVertically) { T(p.name, 14.5, FontWeight.ExtraBold); p.age?.let { Mu("  $it") }
                                if (p.device == "companion" && p.paired) { Spacer(Modifier.width(6.dp)); Chip("own phone · paired", "phone", "g") } }
                            Row(verticalAlignment = Alignment.CenterVertically) { when { d?.kind == "in_person" -> T("Self-check ${c?.total}/12: check in person", 12, FontWeight.Bold, AInk)
                                d != null -> T("Due now" + (c?.let { " · last ${hhmm(it.at)}" } ?: ""), 12, FontWeight.Bold, CloudInk)
                                c?.verdict == "go_down" -> T("Going down · ${hhmm(c.at)}", 12, FontWeight.Bold, RInk)
                                c?.verdict == "no_higher" -> T("Don't go higher${p.nextCheckAt?.let { " · re-check ${hhmm(it)}" } ?: ""} · ${c.scoreText()}", 12, FontWeight.Bold, AInk)
                                c != null -> { Ic("ok", 11, GInk, 3f); Spacer(Modifier.width(3.dp)); Mu("OK · checked ${hhmm(c.at)} · ${c.scoreText()}") }
                                else -> Mu("no check yet") }
                                Spark(trek.checksOf(p.id).reversed().filter { !it.unscored }.map { it.total }) } } }
                    if (s.people.isEmpty()) Row(Modifier.fillMaxWidth().padding(top = 7.dp).clip(RoundedCornerShape(16.dp)).background(Soft).clickable { go("plan") }.padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Tile("plus", "mute"); Spacer(Modifier.width(11.dp)); Column(Modifier.weight(1f)) { T("Add the people with you", 14, FontWeight.ExtraBold); Mu("Names and medicines stay on this phone.") }; Ic("chev", 18, Mut) }
                }
                if (st.id == "tomorrow") Tomorrow(trek, go)
            }
        }
    }
    CardBox { Hd("map", "gps", "Your way up", "recorded by GPS · no internet"); TrackMap(trek, false); AltProfile(s.trail, f.nights, null) }
    Disc("Everything on this screen works in airplane mode.")
}

@Composable private fun Tomorrow(trek: TrekApp, go: (String) -> Unit) {
    if (trek.v < 0) return // redraw on every state change
    val s = trek.state; val i = trek.planTodayIndex(); val p = s.plan
    if (p == null) { Row { T("No plan yet: the app still works from GPS. ", 12, c = AInk); T("Add one", 12, FontWeight.Bold, CloudInk, Modifier.clickable { go("plan") }) }; return }
    val next = p.days.getOrNull((i ?: -1) + 1); val w = planWarnings(p.days, p.startAltM, trek.rules).getOrNull((i ?: -1) + 1)
    val nwx = next?.let { Wx.nightAt(s.weather, it.place, java.time.LocalDate.now(java.time.ZoneId.systemDefault()).plusDays(1).toString()) }
    if (next == null) Mu("End of your plan.") else Text(buildString { append("${next.place} (${km(next.altM)} m, your plan)"); nwx?.let { append(" · night ${it.lowC} °C"); it.prevC?.let { p -> append(" (was $p)") } } }, color = Mut, fontSize = 12.sp, lineHeight = 17.sp)
    w?.takeIf { x -> x.lvl != "i" }?.let { x -> T(x.msg, 12, c = if (x.lvl == "r") RInk else AInk) }
    val notOk = s.people.filter { trek.latest(it.id)?.let { c -> c.verdict != "ok" && c.at > trek.now() - 86_400_000 } == true }
    if (notOk.isNotEmpty() && next?.altM != null && (trek.altNow() ?: 0) < next.altM) Note("${notOk.joinToString { it.name }}: don't go higher tomorrow (WMS).", "a", "alert")
    s.suggestion?.let { sg -> Column(Modifier.padding(top = 7.dp).fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Cloud2).padding(horizontal = 11.dp, vertical = 9.dp)) {
        Badge("cloud"); T("Plan check: ${sg.note}", 13, FontWeight.Bold, Color(0xFF1F3F78), Modifier.padding(top = 4.dp))
        sg.items.forEachIndexed { k, it -> T("Day ${it.day + 1} ${p.days.getOrNull(it.day)?.place ?: ""}: ${it.reason}", 13, c = Color(0xFF1F3F78), m = Modifier.padding(top = 6.dp)); BtnRow { SmallBtn("Apply", Cloud, icon = "ok") { trek.applySuggestion(k) } } }
        BtnRow { SmallBtn("Dismiss", ghost = true) { trek.dismissSuggestion() } } } }
}

@Composable private fun NightsMini(nights: List<Night>, tonight: Int?) {
    val n = nights.takeLast(2).map { it.sleepAltM to it.date.drop(5) } + listOfNotNull(tonight?.let { it to "tonight" })
    if (n.isEmpty()) return
    val mx = n.maxOf { it.first }; val mn = n.minOf { it.first }.coerceAtMost(mx - 1)
    Column(horizontalAlignment = Alignment.End) {
        T("Sleeping alt. · km", 12.5, FontWeight.Bold, Color(0xFFD5DCEA))
        Row(verticalAlignment = Alignment.Bottom) { n.forEachIndexed { i, (a, l) -> val big = i == n.size - 1 && i > 0 && a - n[i - 1].first > 500
            Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(start = 6.dp)) { T("%.1f".format(a / 1000f), 9, FontWeight.ExtraBold, Color.White)
                Box(Modifier.width(22.dp).height((8 + 40 * (a - mn) / (mx - mn)).dp).clip(RoundedCornerShape(6.dp)).background(if (big) Color(0xFFFFCF4A) else if (i == n.size - 1) Color(0xD0FFFFFF) else Color(0x55FFFFFF))); T(l, 8, c = Color(0xFFCFDAEF)) } } }
    }
}

/** Track map: the real map (MapLibre + OpenStreetMap) when this area is saved or there is signal, else drawn from the trail. */
@Composable private fun TrackMap(trek: TrekApp, down: Boolean) {
    if (trek.v < 0) return // redraw on every state change
    val s = trek.state; val trail = s.trail; val cur = trail.lastOrNull()
    if (cur == null) { Mu("No GPS track yet. It records by itself on the way, no internet needed.", m = Modifier.padding(12.dp)); return }
    val ctx = LocalContext.current
    val src = remember(cur.lat, cur.lng, trek.isOnline(), Maps.version) { Maps.source(ctx, cur.lat, cur.lng, trek.isOnline()) }
    if (src != null) {
        RealMap(src, trail, trek.help.mapNotNull { (n, g) -> if (g.lat != null && g.lng != null) MapPoint(n, g.lat, g.lng) else null }, if (down) s.descent?.let { d -> d.reachLat?.let { MapPoint(d.targetName ?: "Target", it, d.reachLng!!) } } else null, trek.placeHere(), down)
        Mu(if (src.startsWith("pmtiles://file") || src.startsWith("ofm-file:")) "Map saved on this phone: works with no signal." else "Map from the internet: save it for no signal in Plan → Ready for offline.", 11, Modifier.padding(top = 4.dp))
        return
    }
    val near = { lat: Double, lng: Double -> kotlin.math.abs(lat - cur.lat) < .15 && kotlin.math.abs(lng - cur.lng) < .15 }
    val pts = trail.filter { near(it.lat, it.lng) }; val help = trek.help.filter { near(it.second.lat!!, it.second.lng!!) }
    val la = pts.map { it.lat } + help.map { it.second.lat!! }; val lo = pts.map { it.lng } + help.map { it.second.lng!! }
    val k = cos(Math.toRadians(cur.lat)); var w = (lo.max() - lo.min()) * k + .012; var h = la.max() - la.min() + .012
    if (w < h * 1.5) w = h * 1.5 else h = w / 1.5
    val cx = (lo.max() + lo.min()) / 2; val cy = (la.max() + la.min()) / 2
    val d = s.descent
    Canvas(Modifier.fillMaxWidth().aspectRatio(1.5f).clip(RoundedCornerShape(14.dp)).background(Brush.linearGradient(listOf(Color(0xFFF1F5EC), Color(0xFFDBE7D3))))) {
        fun X(lng: Double) = (size.width / 2 + ((lng - cx) * k / w) * size.width).toFloat()
        fun Y(lat: Double) = (size.height / 2 - ((lat - cy) / h) * size.height).toFloat()
        val path = Path().apply { pts.forEachIndexed { i, p -> if (i == 0) moveTo(X(p.lng), Y(p.lat)) else lineTo(X(p.lng), Y(p.lat)) } }
        drawPath(path, Color.White, style = Stroke(16f, cap = StrokeCap.Round)); drawPath(path, Navy, style = Stroke(8f, cap = StrokeCap.Round))
        if (down && d?.reachLat != null) { val j = trail.indexOfLast { kotlin.math.abs(it.lat - d.reachLat) < 1e-4 && kotlin.math.abs(it.lng - d.reachLng!!) < 1e-4 }
            if (j >= 0) drawPath(Path().apply { trail.drop(j).forEachIndexed { i, p -> if (i == 0) moveTo(X(p.lng), Y(p.lat)) else lineTo(X(p.lng), Y(p.lat)) } }, R, style = Stroke(10f, cap = StrokeCap.Round, pathEffect = PathEffect.dashPathEffect(floatArrayOf(2f, 18f)))) }
        signalSpots(pts).forEach { drawCircle(G, 14f, Offset(X(it.lng), Y(it.lat))); drawCircle(Color.White, 14f, Offset(X(it.lng), Y(it.lat)), style = Stroke(4f)) }
        help.forEach { drawRoundRect(R, Offset(X(it.second.lng!!) - 14f, Y(it.second.lat!!) - 14f), androidx.compose.ui.geometry.Size(28f, 28f), androidx.compose.ui.geometry.CornerRadius(8f)) }
        drawCircle(if (down) R else Cloud, 14f, Offset(X(cur.lng), Y(cur.lat))); drawCircle(Color.White, 14f, Offset(X(cur.lng), Y(cur.lat)), style = Stroke(5f))
    }
    Mu("Drawn map: no signal and no map saved for this area.", 11, Modifier.padding(top = 4.dp))
}
private fun signalSpots(t: List<TrackPt>): List<TrackPt> { val out = mutableListOf<TrackPt>(); for (p in t) if (p.data && out.none { haversineM(it.lat, it.lng, p.lat, p.lng) < 300 }) out += p; return out }

@Composable private fun AltProfile(trail: List<TrackPt>, nights: List<Night>, target: Int?) {
    val pts = trail.filter { it.alt != null }; if (pts.size < 2) return
    val lo = ((listOfNotNull(target?.toDouble()) + pts.map { it.alt!! }).min() - 150); val hi = pts.maxOf { it.alt!! } + 150
    Box(Modifier.fillMaxWidth().padding(top = 10.dp).height(1.dp).background(Line))
    Canvas(Modifier.fillMaxWidth().height(90.dp).padding(top = 8.dp)) {
        val t0 = pts.first().t; val t1 = pts.last().t.coerceAtLeast(t0 + 1)
        fun X(t: Long) = size.width * (t - t0) / (t1 - t0).toFloat()
        fun Y(a: Double) = (size.height * (1 - (a - lo) / (hi - lo))).toFloat()
        val path = Path().apply { pts.forEachIndexed { i, p -> if (i == 0) moveTo(X(p.t), Y(p.alt!!)) else lineTo(X(p.t), Y(p.alt!!)) } }
        val fill = Path().apply { addPath(path); lineTo(size.width, size.height); lineTo(0f, size.height); close() }
        drawPath(fill, Brush.verticalGradient(listOf(Color(0x552F6FD6), Color(0x082F6FD6))))
        drawPath(path, Navy, style = Stroke(4f, cap = StrokeCap.Round))
        target?.let { drawLine(G, Offset(0f, Y(it.toDouble())), Offset(size.width, Y(it.toDouble())), 3f, pathEffect = PathEffect.dashPathEffect(floatArrayOf(12f, 8f))) }
    }
    Mu(nights.takeLast(3).joinToString("   ") { "${it.date.drop(5)}: ${km(it.sleepAltM)} m" } + (target?.let { "   target ${km(it)} m" } ?: ""), 10)
}

// ---------- ① Plan ----------
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PlanScreen(app: AtgApp, go: (String) -> Unit) {
    if (app.trek.v < 0) return // redraw on every state change
    val trek = app.trek; val s = trek.state; val p = s.plan; val scope = rememberCoroutineScope(); val ctx = LocalContext.current
    Mu("Pick a trip, type the days by hand, or let AI fill them. Never blocks Today.", 12, Modifier.padding(start = 2.dp, bottom = 8.dp))
    var sel by remember { mutableStateOf<String?>(null) }
    val kind = sel ?: p?.kind ?: "A"
    // .seg: the 3 kinds of trip (choosing one only shows its routes; nothing is filled until a route is picked)
    Row(Modifier.fillMaxWidth().padding(bottom = 8.dp).clip(RoundedCornerShape(14.dp)).background(Color(0xFFEEF1F6)).padding(4.dp)) {
        trek.routes.kinds.forEach { (k, v) -> val on = k == kind
            Column(Modifier.weight(1f).padding(horizontal = 2.dp).then(if (on) Modifier.shadow(2.dp, RoundedCornerShape(11.dp)) else Modifier).clip(RoundedCornerShape(11.dp)).background(if (on) Color.White else Color.Transparent).clickable { sel = k }.padding(vertical = 7.dp, horizontal = 4.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Ic(trek.routes.kindIcon[k] ?: "map", 20, if (on) Ink else Mut); Spacer(Modifier.height(2.dp)); T(v.first, 11.5, FontWeight.ExtraBold, if (on) Ink else Mut, align = TextAlign.Center) } }
    }
    Mu(trek.routes.kinds[kind]!!.second, 12, Modifier.padding(start = 2.dp, bottom = 6.dp))
    var pickDay by remember { mutableStateOf<Int?>(null) }
    pickDay?.let { i -> PickDialog(trek, i) { pickDay = null } }
    FlowRow(Modifier.padding(bottom = 4.dp)) { trek.routes.kinds[kind]!!.third.forEach { n -> val on = p?.route == n
        T(n, 12, FontWeight.ExtraBold, if (on) Color.White else Ink, Modifier.padding(end = 4.dp, bottom = 5.dp).clip(RoundedCornerShape(50)).border(1.5.dp, if (on) Navy else Line, RoundedCornerShape(50)).background(if (on) Navy else Color.White).clickable { trek.pickRoute(n) }.padding(horizontal = 11.dp, vertical = 5.dp)) } }
    if (p != null) {
        val w = planWarnings(p.days, p.startAltM, trek.rules)
        var sd by remember(p.startDate) { mutableStateOf(p.startDate ?: "") }
        CardBox { PlanChart(p, w)
            val startSearch = rememberPlaceSearch(trek) { trek.nearFor(-1) }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Field(p.startPlace, "Start place (night before day 1)", Modifier.weight(1.4f)) { v -> startSearch.type(v); trek.setPlan(p.copy(startPlace = v, startAltM = trek.routes.lookup(v)?.altM ?: p.startAltM, editedAt = trek.now())) }
                Field(p.startAltM.toString(), "Start alt. (m)", Modifier.weight(1f)) { v -> trek.setPlan(p.copy(startAltM = v.toIntOrNull() ?: 0, editedAt = trek.now())) } }
            Matches(startSearch) { trek.pickPlace(-1, it) }
            if (p.startPlace.isNotBlank() && trek.routes.lookup(p.startPlace) == null) T("Unknown here: ${if (trek.isOnline()) "pick a match from the list, or " else ""}check the start altitude yourself.", 11, c = AInk, m = Modifier.padding(top = 2.dp))
            DateField(p.startDate, "First night (start date)") { v -> sd = v ?: ""; trek.setPlan(p.copy(startDate = v, editedAt = trek.now())) }
            Mu("The start date tells followers where you should be each night (\"overdue\" after ${trek.rules.overdueHours} h of silence).", 11) }
    }
    CardBox { (p?.days ?: emptyList()).forEachIndexed { i, d ->
        val search = rememberPlaceSearch(trek, i) { trek.nearFor(i) }
        Row(verticalAlignment = Alignment.CenterVertically) { T("D${i + 1}", 11, FontWeight.ExtraBold, Mut, Modifier.width(26.dp))
            Small(d.place, "place", Modifier.weight(1f)) { search.type(it); trek.editDay(i, d.copy(place = it)) }; Spacer(Modifier.width(4.dp))
            Small(d.altM?.toString() ?: "", "m?", Modifier.width(64.dp), need = d.altM == null, end = true) { trek.editDay(i, d.copy(altM = it.toIntOrNull())) }
            Spacer(Modifier.width(4.dp)); Badge(when (d.src) { "ai_device" -> "device"; "ai_cloud" -> "cloud"; "route", "lookup", "map", "gps" -> d.src; else -> "manual" }, short = true)
            trek.dayWx(i)?.let { n -> T("${n.lowC}°" + (n.prevC?.let { p -> if (n.lowC < p) "↓" else "↑" } ?: ""), 10.5, FontWeight.ExtraBold, if (n.prevC != null && n.lowC < n.prevC) Color(0xFF1D4FA3) else Color(0xFF2D6C99), Modifier.padding(start = 3.dp)) }
            Ic("pin", 16, if (d.lat != null) GInk else Color(0xFF8A93A6), m = Modifier.padding(start = 2.dp).clip(RoundedCornerShape(6.dp)).clickable { pickDay = i }.padding(3.dp))
            Column(horizontalAlignment = Alignment.CenterHorizontally) { T("+rest", 11, FontWeight.ExtraBold, Mut, Modifier.clickable { trek.addRest(i) }.padding(4.dp)); Ic("x", 13, Mut, 2.6f, Modifier.clickable { trek.delDay(i) }.padding(2.dp)) } }
        Matches(search) { trek.pickPlace(i, it) }
        planWarnings(p!!.days, p.startAltM, trek.rules)[i]?.let { x -> Row(verticalAlignment = Alignment.Top, modifier = Modifier.padding(start = 26.dp, bottom = 4.dp)) {
            Ic(if (x.lvl == "r") "stop" else if (x.lvl == "i") "cable" else "alert", 12, if (x.lvl == "r") RInk else if (x.lvl == "a") AInk else Mut, m = Modifier.padding(top = 2.dp)); Spacer(Modifier.width(4.dp)); T(x.msg, 11.5, c = if (x.lvl == "r") RInk else if (x.lvl == "a") AInk else Mut) } } }
        if (p == null || p.days.isEmpty()) Mu("No days yet. Pick a route above, add days by hand, or fill them from text.", 12, Modifier.padding(6.dp))
        BtnRow { SmallBtn("add day", ghost = true, icon = "plus") { val here = trek.placeHere(); val hg = here?.let { trek.routes.lookup(it) }; val base = p ?: Plan("A", null, if (hg?.altM != null) here!! else "Start", hg?.altM ?: trek.altNow() ?: 1400, emptyList(), null, trek.now()); trek.setPlan(base.copy(days = base.days + PlanDay("", null), editedAt = trek.now())) }
            if (p != null) SmallBtn("clear plan", ghost = true, icon = "trash") { trek.setPlan(null) } } }
    // Fill from text / voice / photo
    var text by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }; var msg by remember { mutableStateOf("") }
    val online = trek.isOnline()
    val speech = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { r -> r.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.let { text = it } }
    val photo = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri -> if (uri != null) { busy = true; msg = ""; scope.launch {
        val img = withContext(Dispatchers.IO) { runCatching { shrinkPhoto(ctx, uri) }.getOrNull() }
        val (ok, why) = if (img != null) trek.fillPlan("", img) else (false to "image"); busy = false
        msg = if (ok) "Cloud AI read the photo. Check the days: ${trek.state.plan?.days?.count { it.altM == null }?.takeIf { it > 0 }?.let { "$it place(s) need an altitude." } ?: "altitudes from the place list and the elevation grid."}" else if (why == "queued") "Reading a photo needs signal. Type or say the days instead." else if (why == "empty") "No itinerary found in that photo. Try a sharper one, or type the days." else "Could not read that photo. Type the days instead." } } }
    CardBox { Hd("rows", if (online) "cloud" else "dev", "Fill from text", "optional · paste, type, say or photograph the trip") { Badge(if (online) "cloud" else "device") }
        Area(text, "e.g. Dingboche tomorrow, rest there, then Lobuche, then Gorak Shep", 3) { text = it }
        BtnRow {
            SmallBtn(if (busy) "Filling…" else "Fill the days", icon = "rows", enabled = !busy && text.isNotBlank()) { busy = true; scope.launch { val (ok, src) = trek.fillPlan(text); busy = false
                msg = if (ok) "${if (src == "cloud") "Cloud AI" else "On-device AI"} filled the days. ${trek.state.plan?.days?.count { it.altM == null }?.takeIf { it > 0 }?.let { "$it place(s) without a known altitude: type it in." } ?: "Altitudes from the place list and the elevation grid."}" else if (trek.isOnline()) "The cloud AI is not answering right now, and there is no on-device AI here: search the places or type the days." else "No signal and no on-device AI here: pick a route or type the days." } }
            SmallBtn("Say it", ghost = true, icon = "mic") { speech.launch(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM).putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)) }
            SmallBtn("Photo", ghost = true, icon = "camera", enabled = online && !busy) { photo.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }
        }
        if (msg.isNotEmpty()) Note(msg, "c")
        Mu("${if (online) "With signal: cloud Gemini (sees only the route)." else "No signal: Gemini Nano on this device. A photo needs signal."} AI only fills the table; you can edit everything; the rules are code.", 12, Modifier.padding(top = 6.dp)) }
    // people (stored on this phone only)
    var name by remember { mutableStateOf("") }; var age by remember { mutableStateOf("") }; var lang by remember { mutableStateOf("en") }; var meds by remember { mutableStateOf("") }; var dev by remember { mutableStateOf(if (trek.state.people.any { it.device == "this" }) "none" else "this") }
    CardBox { Hd("users", "check", "Who's going · ${s.people.size}", "stays on this phone (names, medicines)")
        s.people.forEachIndexed { i, x -> Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 4.dp)) { Avatar(x, trek.latest(x.id)?.verdict, 34.dp, i); Spacer(Modifier.width(8.dp))
            Column(Modifier.weight(1f)) { T("${x.name}${x.age?.let { ", $it" } ?: ""}", 13.5, FontWeight.ExtraBold); Mu("${if (x.lang == "es") "Spanish" else "English"}${if (x.meds.isNotBlank()) " · ${x.meds}" else ""} · ${when (x.device) { "this" -> "this phone"; "companion" -> "own phone"; else -> "no phone" }}") }
            Box(Modifier.clip(RoundedCornerShape(10.dp)).border(1.5.dp, Line, RoundedCornerShape(10.dp)).clickable { trek.removePerson(x.id) }.padding(7.dp)) { Ic("x", 13, Mut, 2.6f) } } }
        Row { Field(name, "Name", Modifier.weight(1f)) { name = it }; Spacer(Modifier.width(6.dp)); Field(age, "Age", Modifier.width(80.dp)) { age = it.filter(Char::isDigit) } }
        Mu("Language", 12); Choice(listOf("en" to "English", "es" to "Spanish"), lang) { lang = it }
        Mu("Phone", 12); Choice(listOf("none" to "No phone", "companion" to "Own phone (pairs)", "this" to "This phone (me)"), dev) { dev = it }
        Field(meds, "Medicines (optional, never leaves this phone)") { meds = it }
        BtnRow { SmallBtn("Add person", icon = "plus", enabled = name.isNotBlank()) { trek.addPerson(name.trim(), age.toIntOrNull(), lang, meds.trim(), dev); name = ""; age = ""; meds = "" } } }
    CardBox { Hd("oxy", "oxy", "Oxygen cylinders", "for the oxygen planner (optional)")
        s.oxygen.cylinders.forEachIndexed { i, c -> Row(verticalAlignment = Alignment.CenterVertically) { T("Cyl ${i + 1}", 13, FontWeight.ExtraBold, m = Modifier.width(54.dp)); Mu("${c.litres} L at ${c.startBar.toInt()} bar") } }
        BtnRow { SmallBtn("add cylinder", ghost = true, icon = "plus") { trek.setCylinders(s.oxygen.cylinders + Cylinder(4.0, 300.0)) }
            if (s.oxygen.cylinders.isNotEmpty()) SmallBtn("remove last", ghost = true, icon = "x") { trek.setCylinders(s.oxygen.cylinders.dropLast(1)) } }
        Mu("The app only does the arithmetic. The flow is set by the guide or a doctor.", 12, Modifier.padding(top = 4.dp)) }
    ReadyCard(trek)
    BtnRow { SmallBtn("Erase this phone", ghost = true, icon = "reset") { trek.reset() } }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable private fun Choice(opts: List<Pair<String, String>>, value: String, onPick: (String) -> Unit) =
    FlowRow(Modifier.padding(bottom = 4.dp)) { opts.forEach { (k, l) -> val on = k == value
        T(l, 12.5, FontWeight.ExtraBold, if (on) Color.White else Ink, Modifier.padding(end = 5.dp, top = 4.dp).clip(RoundedCornerShape(50)).border(1.5.dp, if (on) Navy else Line, RoundedCornerShape(50)).background(if (on) Navy else Color.White).clickable { onPick(k) }.padding(horizontal = 11.dp, vertical = 6.dp)) } }

/** Ready for offline: places, Gemini Nano, the tap form, the map of this area (download on Wi-Fi), GPS. */
@Composable private fun ReadyCard(trek: TrekApp) {
    if (trek.v < 0) return // redraw on every state change
    val ctx = LocalContext.current; val scope = rememberCoroutineScope(); val st = trek.deviceStatus; val ok = st == "available"
    val m = planMap(trek, ctx); val busyMap = m.parts.any { it.pct != null }; val allSaved = m.parts.isNotEmpty() && m.parts.all { it.saved }
    CardBox { Hd("phone", if (ok) "dev" else "mute", "Ready for offline", "download on Wi-Fi, before you go")
        BtnRow {
            Chip("Places ${if (trek.state.plan != null) "saved" else "(pick a route)"}", "mountain", if (trek.state.plan != null) "g" else "")
            Chip("Gemini Nano: ${if (ok) "ready" else when (st) { "downloading" -> "downloading"; "downloadable" -> "not downloaded"; else -> "not on this phone" }}", "chip", if (ok) "g" else if (st == "downloading") "a" else "r")
            Chip("Tap form: always", "tap", "g")
            if (m.parts.isNotEmpty()) Chip("Map: ${if (allSaved) "saved on this phone" else if (busyMap) "downloading" else if (m.parts.any { it.saved }) "partly saved" else "not saved"}", "map", if (allSaved) "g" else "a")
            else if (trek.state.plan != null) Chip("Map: give the places a position first", "map")
            Chip("GPS: ${if (Gps.allowed(ctx)) (if (Barometer.available(ctx)) "on · barometer" else "on") else "not allowed"}", "pin", if (Gps.allowed(ctx)) "g" else "a")
        }
        BtnRow {
        }
        m.parts.forEach { x -> Row(Modifier.padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Mu("${x.label} · ${x.size}${if (m.ofm) " · OpenFreeMap" else ""}${if (x.saved) " · saved" else ""}", 12, Modifier.weight(1f))
            if (x.saved) SmallBtn("Remove", ghost = true, icon = "trash") { x.remove() }
            else SmallBtn(x.pct?.let { "$it%" } ?: "Download map", icon = "map", enabled = !busyMap && trek.isOnline()) { x.save() } } }
        BtnRow {
            if (st == "downloadable") SmallBtn("Download Gemini Nano", icon = "chip") { (trek.adapters.inference as? FirebaseAiLogicInference)?.let { inf -> scope.launch { runCatching { inf.download().collect { } }; trek.checkDevice() } } }
        }
        if (st == "unavailable" || st == "no_api") Mu("No on-device model here (needs Pixel 10/11 or Galaxy S26+). Checks use the 4-question tap form: same score, no AI, never a silent cloud call.", 12, Modifier.padding(top = 6.dp)) }
}

@Composable private fun PlanChart(p: Plan, w: List<Warn?>) {
    val alts = listOf(p.startAltM) + p.days.map { it.altM ?: 0 }; val known = alts.filter { it > 0 }; if (known.isEmpty()) return
    // Same scale as the web chart (web/src/ui/charts.tsx PlanChart): whole km below the lowest, +500 m rounded up above the highest.
    val lo = (known.min() / 1000) * 1000f; val hi = kotlin.math.ceil((known.max() + 500) / 1000.0).toFloat() * 1000f
    val lbl = remember { android.graphics.Paint().apply { isAntiAlias = true; textSize = 24f; textAlign = android.graphics.Paint.Align.RIGHT; color = android.graphics.Color.rgb(0x8A, 0x93, 0xA8) } }
    Canvas(Modifier.fillMaxWidth().height(150.dp)) {
        val left = 48f; val top = 40f; val bottom = size.height - 12f
        fun X(i: Int) = left + (size.width - left - 16f) * (if (alts.size > 1) i.toFloat() / (alts.size - 1) else .5f)
        fun Y(a: Int) = top + (bottom - top) * (1 - (a - lo) / (hi - lo))
        // above 3,000 m (the sleeping rule applies): shaded, also when the whole trip is above it
        if (hi > 3000) drawRect(Color(0xFFFFF6E6), Offset(left, top - 10f), androidx.compose.ui.geometry.Size(size.width - left - 16f, Y(maxOf(3000, lo.toInt())) - top + 10f))
        if (3000 > lo && 3000 < hi) drawLine(Color(0xFFF0C37A), Offset(left, Y(3000)), Offset(size.width - 16f, Y(3000)), 2f, pathEffect = androidx.compose.ui.graphics.PathEffect.dashPathEffect(floatArrayOf(10f, 8f)))
        var g = lo.toInt(); while (g <= hi.toInt()) { drawLine(Color(0xFFE8EDF3), Offset(left, Y(g)), Offset(size.width - 16f, Y(g)), 2f)
            drawContext.canvas.nativeCanvas.drawText("${g / 1000}k", left - 8f, Y(g) + 8f, lbl); g += 1000 }
        val path = Path(); var first = true; var fx = 0f; var lx = 0f
        alts.forEachIndexed { i, a -> if (a > 0 && (i == 0 || !p.days[i - 1].visit)) { if (first) { path.moveTo(X(i), Y(a)); fx = X(i) } else path.lineTo(X(i), Y(a)); lx = X(i); first = false } }
        if (!first) drawPath(Path().apply { addPath(path); lineTo(lx, bottom); lineTo(fx, bottom); close() }, Navy.copy(alpha = .07f))
        drawPath(path, Navy, style = Stroke(5f, cap = StrokeCap.Round))
        alts.forEachIndexed { i, a -> val wi = if (i > 0) w[i - 1] else null
            val c = when { i == 0 -> Color(0xFF8A93A8); p.days[i - 1].visit -> Color(0xFF8B6CF0); wi?.lvl == "r" -> R; wi?.lvl == "a" -> A; p.days[i - 1].place.contains("rest", true) -> Cloud; else -> G }
            drawCircle(Color.White, if (wi != null && wi.lvl != "i") 16f else 13f, Offset(X(i), if (a > 0) Y(a) else size.height))
            drawCircle(if (a > 0) c else Color.White, if (wi != null && wi.lvl != "i") 12f else 9f, Offset(X(i), if (a > 0) Y(a) else size.height))
            if (a > 0) drawContext.canvas.nativeCanvas.drawText("%.1f".format(a / 1000f), X(i), Y(a) - 22f, android.graphics.Paint().apply { isAntiAlias = true; textSize = 28f; textAlign = android.graphics.Paint.Align.CENTER; isFakeBoldText = true
                color = (if (wi?.lvl == "r") R else if (wi?.lvl == "a") A else Ink).let { android.graphics.Color.argb(255, (it.red * 255).toInt(), (it.green * 255).toInt(), (it.blue * 255).toInt()) } }) }
    }
    // labels under the same x positions as the points
    androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxWidth().height(14.dp)) { val wpx = constraints.maxWidth.toFloat(); val d = androidx.compose.ui.platform.LocalDensity.current
        alts.indices.forEach { i -> val x = 48f + (wpx - 48f - 16f) * (if (alts.size > 1) i.toFloat() / (alts.size - 1) else .5f)
            T(if (i == 0) "start" else "D$i", 10, FontWeight.Bold, Mut, Modifier.offset { androidx.compose.ui.unit.IntOffset((x - with(d) { 18.dp.toPx() }).toInt(), 0) }.width(36.dp), TextAlign.Center) } }
    @OptIn(ExperimentalLayoutApi::class) FlowRow { listOf(G to "OK", A to "watch", R to "breaks a rule", Cloud to "rest day").forEach { (c, l) -> Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(end = 10.dp, top = 4.dp)) { Box(Modifier.size(9.dp).clip(CircleShape).background(c)); Spacer(Modifier.width(4.dp)); Mu(l, 11) } } }
    Mu("above 3,000 m: sleep max +500 m higher per night · numbers = km where you sleep", 11)
}

/** A photo, made smaller on the phone first (max 1600 px, JPEG): fast to send, still readable. */
private fun shrinkPhoto(ctx: android.content.Context, uri: Uri): Pair<String, String> {
    val b = ctx.contentResolver.openInputStream(uri)!!.use { BitmapFactory.decodeStream(it) }
    val k = minOf(1f, 1600f / maxOf(b.width, b.height)); val s = android.graphics.Bitmap.createScaledBitmap(b, (b.width * k).toInt(), (b.height * k).toInt(), true)
    val out = ByteArrayOutputStream(); s.compress(android.graphics.Bitmap.CompressFormat.JPEG, 85, out)
    return "image/jpeg" to Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
}

// ---------- ③ Check ----------
@Composable
private fun CheckScreen(trek: TrekApp, personId: String, done: (String) -> Unit) {
    if (trek.v < 0) return // redraw on every state change
    val p = trek.state.people.firstOrNull { it.id == personId } ?: return
    val idx = trek.state.people.indexOf(p)
    val scope = rememberCoroutineScope(); val lang = p.lang; val last = trek.lastCheck(p.id)
    var text by remember { mutableStateOf("") }; var said by remember { mutableStateOf<String?>(null) }; var busy by remember { mutableStateOf(false) }
    var w by remember { mutableStateOf<WordsResult?>(null) }; var x by remember { mutableStateOf<Scores?>(null) }; var follow by remember { mutableStateOf<Pair<String, String>?>(null) }
    var gait by remember { mutableStateOf<String?>(null) }; var spo2 by remember { mutableStateOf("") }; var note by remember { mutableStateOf("") }
    var bpm by remember { mutableStateOf<Int?>(null) }; var counting by remember { mutableStateOf(false) }; var breaths by remember { mutableIntStateOf(0) }; var left by remember { mutableIntStateOf(0) }
    val inPerson = dueNow(trek).firstOrNull { it.kind == "in_person" && it.person?.id == p.id }
    val speech = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { r -> r.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.let { text = it } }
    fun finish(wr: WordsResult, sc: Scores?, withTests: Boolean, words: String = said ?: "") { busy = true; scope.launch {
        val rec = trek.finish(p.id, wr, sc, if (withTests) Tests(gait, bpm, emptyList(), spo2.toIntOrNull()?.takeIf { it in 50..100 }) else null, words)
        done(rec.id) } }
    fun hear(t0: String) { val t = t0.trim(); if (t.isEmpty()) return
        if (trek.isMedQ(t)) { trek.askMedicine(t, lang); text = ""; note = if (lang == "es") "Pregunta a un médico o a tu guía primero. Lo buscaré bien cuando haya señal." else "Ask a doctor or your guide first. I'll look it up properly when there's signal."; return }
        busy = true; said = t; scope.launch { val r = trek.words(p.id, t, lang); w = r; busy = false
            if (r.codeFlags.isNotEmpty()) { finish(r, null, false, t); return@launch } // red flags never wait for AI
            x = r.scores ?: Scores.ZERO; follow = r.followup; if (r.needForm) note = "No on-device AI for these words: tap each symptom (same score, no AI)." } }
    // steps 1 listen · 2 confirm · 3 result (.prog)
    Row(Modifier.fillMaxWidth().padding(bottom = 10.dp)) { listOf("1 · LISTEN", "2 · CONFIRM", "3 · RESULT").forEachIndexed { i, l -> val on = i <= (if (said == null) 0 else 1)
        Column(Modifier.weight(1f).padding(horizontal = 2.dp)) { Box(Modifier.fillMaxWidth().height(4.dp).clip(RoundedCornerShape(2.dp)).background(if (on) (if (i == 0 && said != null) G else Navy) else Color(0xFFE3E8EF))); T(l, 10, FontWeight.ExtraBold, if (on) Ink else Color(0xFF5F6980), Modifier.padding(top = 4.dp)) } } }
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(bottom = 8.dp)) { Avatar(p, trek.latest(p.id)?.verdict, 50.dp, idx); Spacer(Modifier.width(10.dp))
        Column(Modifier.weight(1f)) { T("${p.name}${p.age?.let { ", $it" } ?: ""}", 20, FontWeight.Black); Row(verticalAlignment = Alignment.CenterVertically) { Ic("globe", 12, Mut); Spacer(Modifier.width(3.dp)); Mu(if (lang == "es") "speaks Spanish · history" else "English · history"); Spark(trek.checksOf(p.id).reversed().filter { !it.unscored }.map { it.total }) } } }
    inPerson?.let { Note(it.why, "a", "alert") }
    if (note.isNotEmpty()) Note(note, "c")
    if (said == null) {
        Row(verticalAlignment = Alignment.Top, modifier = Modifier.padding(top = 6.dp)) { Mascot("listening", 40.dp); Spacer(Modifier.width(8.dp))
            Column(Modifier.shadow(2.dp, RoundedCornerShape(4.dp, 18.dp, 18.dp, 18.dp)).clip(RoundedCornerShape(4.dp, 18.dp, 18.dp, 18.dp)).background(Color.White).padding(10.dp)) { Badge("code"); T("“${opener(last, lang)}”", 15, FontWeight.ExtraBold, m = Modifier.padding(top = 4.dp)); if (lang == "es") Mu(opener(last, "en")) } }
        Box(Modifier.fillMaxWidth().padding(vertical = 14.dp), contentAlignment = Alignment.Center) {
            Box(Modifier.size(96.dp).shadow(10.dp, CircleShape).clip(CircleShape).background(Brush.linearGradient(listOf(Color(0xFF3B5B86), Navy))).clickable { speech.launch(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, if (lang == "es") "es-ES" else "en-US").putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)) }, contentAlignment = Alignment.Center) { Ic("mic", 44, Color.White, 2f) } }
        Mu("Tap and let them talk. Or type their words.", 12, Modifier.fillMaxWidth().padding(bottom = 8.dp))
        Area(text, if (lang == "es") "Sus palabras…" else "Their words…", 2) { text = it }
        Btn(if (busy) "Reading…" else "Read their words", icon = "chip", enabled = !busy && text.isNotBlank()) { hear(text) }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center) { SmallBtn("No voice / no Nano? 4-question tap form", ghost = true, icon = "tap") { said = if (lang == "es") "(formulario, sin IA)" else "(tap form, no AI)"; x = Scores.ZERO; w = WordsResult(emptyList(), null, emptyList(), "form", null, true, false, 0) } }
        return
    }
    T("“$said”", 14, FontWeight.Bold, Color.White, Modifier.fillMaxWidth().padding(start = 30.dp, bottom = 8.dp).clip(RoundedCornerShape(18.dp, 18.dp, 4.dp, 18.dp)).background(Navy).padding(10.dp))
    val sc = x; val wr = w
    if (sc == null || wr == null) { Row(verticalAlignment = Alignment.CenterVertically) { Mascot("thinking", 36.dp); Spacer(Modifier.width(8.dp)); Mu("Reading on this device…") }; return }
    follow?.let { (sym, q) -> CardBox { T(q, 15, FontWeight.ExtraBold); BtnRow { (0..3).forEach { n -> SmallBtn("$n", ghost = true) { x = when (sym) { "gi" -> sc.copy(gi = n); "fatigue" -> sc.copy(fatigue = n); "dizziness" -> sc.copy(dizziness = n); else -> sc.copy(headache = n) }; follow = null } } }; Mu("0 none · 1 mild · 2 moderate · 3 severe") }; return }
    CardBox { Hd(if (wr.source == "form") "tap" else "chip", if (wr.source == "form") "code" else "dev", if (wr.source == "form") "Tap each symptom" else "What I heard", "0 none → 3 severe · tap to fix") { Badge(wr.source) }
        val items = listOf(Triple("Headache", "headache", sc.headache), Triple("Nausea / vomit", "nausea", sc.gi), Triple("Fatigue", "fatigue", sc.fatigue), Triple("Dizziness", "dizzy", sc.dizziness))
        val was = last?.scores?.let { listOf(it.headache, it.gi, it.fatigue, it.dizziness) }
        items.chunked(2).forEachIndexed { r, row -> Row { row.forEachIndexed { c, (l, icon, v) -> val i = r * 2 + c
            Column(Modifier.weight(1f).padding(3.dp).clip(RoundedCornerShape(14.dp)).background(Soft).clickable { x = when (i) { 0 -> sc.copy(headache = (v + 1) % 4); 1 -> sc.copy(gi = (v + 1) % 4); 2 -> sc.copy(fatigue = (v + 1) % 4); else -> sc.copy(dizziness = (v + 1) % 4) } }.padding(10.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) { Ic(icon, 16, Ink); Spacer(Modifier.width(6.dp)); T(l, 12.5, FontWeight.ExtraBold, m = Modifier.weight(1f)); T("$v", 16, FontWeight.Black) }
                Row(Modifier.padding(top = 6.dp)) { (1..3).forEach { n -> Box(Modifier.weight(1f).padding(end = 3.dp).height(6.dp).clip(RoundedCornerShape(3.dp)).background(if (v >= n) (if (v == 3) R else if (v == 2) A else Color(0xFFE9B52F)) else Color(0xFFDFE5EE))) } }
                was?.get(i)?.takeIf { it != v }?.let { T(if (v > it) "↑ was $it" else "↓ was $it", 10, FontWeight.ExtraBold, if (v > it) RInk else GInk, Modifier.padding(top = 3.dp)) } } } } } }
    val tests = needTests(sc, wr.hints, emptyList(), trek.rules) || inPerson != null
    if (tests) {
        CardBox { Hd("nav", "check", "Heel-to-toe walk", "a few steps on a line, then turn around")
            Row { listOf(Triple("ok", "Steady", BtnG), Triple("wobbly", "Wobbly", BtnA), Triple("cannot", "Can't", BtnR)).forEach { (k, l, col) -> val on = gait == k
                Column(Modifier.weight(1f).padding(horizontal = 3.dp).clip(RoundedCornerShape(15.dp)).border(2.dp, col, RoundedCornerShape(15.dp)).background(if (on) col else Color.White).clickable { gait = k }.padding(vertical = 12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Ic(when (k) { "ok" -> "ok"; "wobbly" -> "wave"; else -> "x" }, 18, if (on) Color.White else col, 2.6f); T(l, 15, FontWeight.ExtraBold, if (on) Color.White else col) } } }
            Mu("Compare with how they walked at home. Wobbly or can't = brain-swelling warning sign (UIAA).", 12, Modifier.padding(top = 6.dp))
            if (!counting && left == 0) BtnRow { SmallBtn(bpm?.let { "Breath count: $it/min (again)" } ?: "+ breath count", ghost = true) { breaths = 0; left = 30; counting = true } }
            if (counting) { LaunchedEffect(Unit) { while (left > 0) { delay(1000); left-- }; counting = false; bpm = breaths * 2; left = 0 }
                Btn("Tap each breath · $breaths  ($left s)", Navy) { breaths++ } }
            Field(spo2, "SpO₂ % from an oximeter (optional, trend only)") { spo2 = it.filter(Char::isDigit).take(3) } }
        Btn(if (busy) "…" else "See result", enabled = !busy && gait != null) { finish(wr, sc, true) }
        if (gait == null) Mu("The walk test is needed here: it finds what the words can't.", 12, Modifier.fillMaxWidth().padding(top = 4.dp))
    } else Btn(if (busy) "…" else "See result", enabled = !busy) { finish(wr, sc, false) }
}

// ---------- ④ Result ----------
@Composable
private fun ResultScreen(trek: TrekApp, id: String, voice: Voice, go: (String) -> Unit) {
    if (trek.v < 0) return // redraw on every state change
    val c = trek.state.checks.firstOrNull { it.id == id } ?: return; val p = trek.state.people.firstOrNull { it.id == c.personId } ?: return
    val ctx = LocalContext.current
    LaunchedEffect(id) { if (c.verdict == "no_higher") Notify.scheduleRecheck(ctx, p.id, p.name, c.at + ((trek.rules.recheckHours["no_higher"] ?: 4.0) * 3_600_000).toLong()) }
    Column(Modifier.fillMaxWidth().padding(bottom = 10.dp).shadow(4.dp, RoundedCornerShape(24.dp)).clip(RoundedCornerShape(24.dp)).background(Brush.verticalGradient(when (c.verdict) { "ok" -> listOf(Color(0xFF1F9258), Color(0xFF146B41)); "no_higher" -> listOf(Color(0xFFB86400), Color(0xFF8F4A00)); else -> listOf(Color(0xFFE5503F), Color(0xFFB8271D)) })).padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.border(4.dp, Color(0x40FFFFFF), RoundedCornerShape(28.dp)).padding(4.dp)) { Mascot(when (c.verdict) { "ok" -> "happy"; "no_higher" -> "worried"; else -> "alarm" }, 80.dp, 24.dp) }
        T(VERDICT[c.verdict]!!, 28, FontWeight.Black, Color.White, Modifier.padding(top = 8.dp))
        T(when (c.verdict) { "ok" -> "Keep drinking. Check again ${nextWhen(trek, c.at)}, or any time someone feels worse."; "no_higher" -> "Rest here, drink, no alcohol. Re-check in 4 h: alarm set, even at night."; else -> "Don't wait for morning. Don't let ${p.name} go alone." }, 14, c = Color.White, align = TextAlign.Center)
        T("${p.name} · ${c.scoreText()}", 12, FontWeight.ExtraBold, Color.White, Modifier.padding(top = 8.dp).clip(RoundedCornerShape(50)).background(Color(0x30000000)).padding(horizontal = 9.dp, vertical = 4.dp)) }
    val evac = trek.state.jobs.firstOrNull { it.id == "e" + c.id }
    CardBox { Row(verticalAlignment = Alignment.CenterVertically) { Tile(when (c.verdict) { "no_higher" -> "bell"; "go_down" -> "send"; else -> "clock" }, when (c.verdict) { "no_higher" -> "night"; "go_down" -> "down"; else -> "gps" }); Spacer(Modifier.width(9.dp))
        Column { T(when (c.verdict) { "no_higher" -> "Alarm set · re-check ${p.nextCheckAt?.let { hhmm(it) } ?: "in 4 h"}"; "go_down" -> "Evacuation request ${if (evac == null || evac.state == "sent") "sent" else "queued"}"; else -> "Next check: ${nextWhen(trek, c.at)}" }, 14, FontWeight.ExtraBold)
            Mu(when (c.verdict) { "no_higher" -> "rings even if nobody remembers"; "go_down" -> if (evac == null || evac.state == "sent") "agency and family see it now" else "sends by itself at the first signal, before anything else"; else -> "or any time someone feels worse" }) } } }
    CardBox { Hd("code", "code", "Why", "fixed medical rules, not AI"); c.ruleIds.forEach { T(trek.rules.ruleText[it] ?: it, 13, m = Modifier.padding(top = 6.dp).fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Soft).padding(10.dp)) }
        c.tests?.let { t -> t.gait?.let { T("Heel-to-toe walk: ${if (it == "ok") "steady" else it}${t.breathsPerMin?.let { b -> " · breathing $b/min" } ?: ""}${t.spo2?.let { o -> " · SpO₂ $o% (trend only)" } ?: ""}.", 13, m = Modifier.padding(top = 6.dp).fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Soft).padding(10.dp)) } } }
    CardBox { Hd("clock", "gps", "History", "score at each check · altitude") { Badge("code") }
        Row(verticalAlignment = Alignment.Bottom, modifier = Modifier.height(110.dp)) { trek.checksOf(p.id).reversed().takeLast(8).forEach { h -> Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
            T(if (h.unscored) "!" else "${h.total}", 13, FontWeight.Bold, if (h.unscored) RInk else Ink); Box(Modifier.width(26.dp).height(if (h.unscored) 60.dp else (6 + h.total * 4.5).dp).clip(RoundedCornerShape(7.dp, 7.dp, 3.dp, 3.dp)).background(if (h.unscored || h.total >= 10) R else if (h.total >= 3) A else G)); Mu(hhmm(h.at), 10); h.altM?.let { Mu("%,d m".format(it), 10) } } } }
        trek.state.reviews[p.id]?.let { Note("$it  Insight only: the rules decide.", "c") } }
    CardBox { Hd("chip", if (c.explain.source == "device") "dev" else "code", "In plain words", "for ${p.name}${if (p.lang == "es") ", in Spanish" else ""}") { Badge(c.explain.source) }
        T("${c.explain.title}. ${c.explain.body}", 15); BtnRow { SmallBtn("Read aloud", ghost = true, icon = "speaker") { voice.say("${c.explain.title}. ${c.explain.body}", p.lang) } }
        if (p.lang == "es") Templates.get(c.verdict, "en").let { (t, b) -> Mu("For the guide, in English: $t. $b", 12, Modifier.padding(top = 6.dp)) } }
    if (c.verdict == "go_down") Btn("Start going down", BtnR, "down") { if (trek.state.descent == null) trek.startDescent(p.id); go("down") } else Btn("Done, back to Today", icon = "home") { go("today") }
    Disc("Decision support from published guidelines (Lake Louise 2018, WMS 2024). A doctor or guide decides.")
}

// ---------- ⑤ Going down ----------
@Composable
private fun DownScreen(trek: TrekApp) {
    if (trek.v < 0) return // redraw on every state change
    val s = trek.state; val d = s.descent
    if (d == null) { CardBox { Hd("down", "mute", "Not going down", "this lights up only after a red result") }; return }
    val scope = rememberCoroutineScope(); val ctx = LocalContext.current
    val p = s.people.firstOrNull { it.id == d.personId }; val n = p?.name ?: "them"; val pr = trek.progress()!!; val f = trek.facts(); val ox = trek.oxy()
    val eta = d.etaMin?.let { (it * (1 - pr.pct / 100.0)).toInt() }; val fl = minutesToFirstLight(trek.now()); val ow = ox?.let { oxygenWarnings(it, eta, fl) } ?: emptyList()
    var noteT by remember { mutableStateOf("") }; var flow by remember { mutableStateOf(s.oxygen.flowLpm?.toString() ?: "") }
    var gauge by remember { mutableStateOf("") }; var temp by remember { mutableStateOf("") }; var dialog by remember { mutableStateOf<Pair<String, String>?>(null) }
    Column(Modifier.fillMaxWidth().padding(bottom = 10.dp).shadow(4.dp, RoundedCornerShape(22.dp)).clip(RoundedCornerShape(22.dp)).background(Brush.verticalGradient(listOf(Color(0xFFE5503F), Color(0xFFA8231A)))).padding(14.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) { Ic("down", 18, Color.White, 2.6f); Spacer(Modifier.width(6.dp)); T("With $n · don't go alone", 15, FontWeight.Bold, Color.White) }
        Row(verticalAlignment = Alignment.Bottom, modifier = Modifier.padding(top = 6.dp)) { T("${km(pr.cur)} m", 30, FontWeight.Black, Color.White); T("  → ${km(d.targetAltM)} m${d.targetName?.let { ", $it" } ?: ""}", 13, c = Color(0xDDFFFFFF), m = Modifier.padding(bottom = 4.dp)) }
        LinearProgressIndicator(progress = { pr.pct / 100f }, Modifier.fillMaxWidth().padding(vertical = 8.dp).height(14.dp).clip(RoundedCornerShape(50)), color = Color.White, trackColor = Color(0x40FFFFFF))
        T(if (pr.arrived) "Reached the target altitude. Keep watching; re-check in 1 h." else "−${pr.done} of −${pr.need} m${eta?.let { " · ETA ~${hm(it)} (your own track)" } ?: ""} · re-check ${if (d.nextAt > trek.now()) "in ${hm((d.nextAt - trek.now()) / 60_000)}" else "now"}", 12.5, c = Color.White)
        if (d.nextAt <= trek.now() && !pr.arrived) { T("30-min re-check: how is $n?", 14, FontWeight.ExtraBold, Color.White, Modifier.padding(top = 8.dp)); BtnRow { SmallBtn("Better", BtnG) { trek.descentRecheck("better") }; SmallBtn("Same", BtnA) { trek.descentRecheck("same") }; SmallBtn("Worse", Color(0xFF7A1D16)) { trek.descentRecheck("worse") } } }
        if (pr.arrived) Btn("End going-down mode", Color.White, "ok", fg = R) { trek.endDescent() }
    }
    CardBox { Hd("map", "down", "The way down", if (d.reachLat != null) "the way you came up, reversed" else "your track never went this low: follow the valley down with a local"); TrackMap(trek, true); AltProfile(s.trail, f.nights, d.targetAltM) }
    CardBox { Hd("oxy", "oxy", "Oxygen", "approximate · fixed maths") { Badge("code") }
        if (s.oxygen.cylinders.isEmpty()) Mu("No cylinders listed. Add them in Plan.")
        s.oxygen.cylinders.forEachIndexed { i, c -> val b = ox?.per?.get(i)?.bar ?: c.startBar.toInt()
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 3.dp)) { T("Cyl ${i + 1}${if (s.oxygen.inUse == i) " •" else ""}", 12, FontWeight.Bold, m = Modifier.width(56.dp))
                LinearProgressIndicator(progress = { (b / 300f).coerceIn(0f, 1f) }, Modifier.weight(1f).height(10.dp).clip(RoundedCornerShape(5.dp)), color = Color(0xFF2AA39B), trackColor = Color(0xFFE8EDF3))
                T("  $b bar  ${ox?.per?.get(i)?.minutes?.let { hm(it) } ?: "—"}", 12, FontWeight.Bold) } }
        Row(verticalAlignment = Alignment.CenterVertically) { Mu("Flow, set by the guide/doctor (L/min):", 12, Modifier.weight(1f)); Field(flow, "L/min", Modifier.width(90.dp)) { flow = it; trek.setFlow(it.toDoubleOrNull()) } }
        if (s.oxygen.cylinders.isNotEmpty() && s.oxygen.inUse == null) BtnRow { SmallBtn("Start cylinder 1", icon = "oxy", enabled = s.oxygen.flowLpm != null) { trek.startCylinder(0) } }
        if (s.oxygen.inUse != null && ox != null) {
            T("Total left  ${hm(ox.totalMin)}", 22, FontWeight.Black, m = Modifier.padding(top = 6.dp))
            Row(verticalAlignment = Alignment.CenterVertically) { Field(gauge, "gauge bar", Modifier.width(110.dp)) { gauge = it }; Spacer(Modifier.width(4.dp)); Field(temp, "°C", Modifier.width(80.dp)) { temp = it }
                SmallBtn("Log gauge", ghost = true, enabled = (gauge.toDoubleOrNull() ?: 0.0) > 0) { trek.logGauge(gauge.toDouble(), temp.toDoubleOrNull() ?: trek.tempCurrent()?.toDouble() ?: 15.0); gauge = "" } }
            Mu(ox.measured?.let { "Based on $n's own gauge readings (${it.second}) → really ${"%.1f".format(it.first)} L/min" } ?: "Based on the set flow (${ox.setLpm} L/min). Log the gauge twice to use the real use.")
            if ("short_descent" in ow) Note("May not last the way down: keep going, check the spare.", "r", "alert")
            if ("short_night" in ow) Note("Not enough oxygen for the night at this flow.", "a", "alert")
            if ("leak" in ow) Note("Using more than the set ${ox.setLpm} L/min: check mask fit, tubing and regulator for leaks.", "a", "alert")
            if ("last_cylinder" in ow) Note("Last cylinder.", "a", "alert")
            if (ow.isEmpty()) Note("Enough for the way down${eta?.let { " (${hm(it)})" } ?: ""}${fl?.let { " and until first light (${hm(it)})" } ?: ""}", "g", "ok") }
        Mu("Oxygen buys time; going down is the treatment. The app never sets the flow.", 12, Modifier.padding(top = 6.dp)) }
    CardBox { Hd("mic", "log", "Incident log", "talk: it becomes timed events") { Badge("device") }
        Row(verticalAlignment = Alignment.CenterVertically) { Field(noteT, "e.g. gave her oxygen, two litres, just now", Modifier.weight(1f)) { noteT = it }; SmallBtn("Add", enabled = noteT.isNotBlank()) { val t = noteT; noteT = ""; scope.launch { trek.incidentNote(t) } } }
        s.events.filter { it.personId == d.personId || it.personId == null }.forEach { e -> Row(Modifier.padding(vertical = 3.dp)) { T(hhmm(e.at), 12, FontWeight.Bold, Navy, Modifier.width(48.dp)); T("${e.type} · ${e.detail}", 12) } }
        BtnRow { SmallBtn("Handover card for clinic / helicopter crew", ghost = true, icon = "file") { scope.launch { val (t, b, _) = trek.handover(d.personId); dialog = t to b } } } }
    val c = trek.latest(d.personId); val sms = if (c != null && p != null) trek.evacSms(c, p) else ""
    val evac = c?.let { cc -> s.jobs.firstOrNull { it.id == "e" + cc.id } }; val sent = evac == null || evac.state == "sent"
    CardBox { Hd("send", "down", "Evacuation request", "SMS-size message (LLS = Lake Louise score)")
        T(sms, 11, c = Color(0xFF9FE8B0), m = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Color(0xFF101624)).padding(9.dp))
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 8.dp)) { Ic(if (sent) "ok" else "x", 14, if (sent) GInk else RInk, 3f); Spacer(Modifier.width(6.dp)); T("Data / lodge Wi-Fi ${if (sent) "— sent" else "— waiting, sends by itself"}", 13) }
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 4.dp).clickable { ctx.startActivity(Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:")).putExtra("sms_body", sms)) }) { Ic("minus", 14, CloudInk, 3f); Spacer(Modifier.width(6.dp)); T("SMS (you tap send; works with 1 bar)", 13, FontWeight.Bold, CloudInk) }
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 4.dp)) { Ic("x", 14, Mut, 3f); Spacer(Modifier.width(6.dp)); T("Satellite SOS: not confirmed in Nepal; share to inReach if you carry one", 13) }
        T(if (trek.isOnline()) "Signal here now: the outbox is sending." else f.signal?.let { "Nearest signal: ${it.name ?: "a spot on your track"}${if (it.downMin >= 5) ", ~${hm(it.downMin)} away on your track" else ", just behind you"} · data worked there ${hhmm(it.at)}" } ?: "No signal spot measured on this trip yet.", 13, FontWeight.Bold, m = Modifier.padding(top = 6.dp))
        BtnRow { SmallBtn("Big-text card for a porter / lodge phone", ghost = true, icon = "phone") { dialog = "EVACUATION" to "${p?.name ?: ""}${p?.age?.let { ", $it" } ?: ""} · Altitude illness${c?.flags?.takeIf { it.isNotEmpty() }?.let { " (${it.joinToString()})" } ?: ""}\nNear ${trek.placeHere() ?: "?"} ${km(pr.cur)} m\nGroup ${s.groupCode}\n\n$sms" } } }
    dialog?.let { (t, b) -> AlertDialog(onDismissRequest = { dialog = null }, confirmButton = { TextButton({ dialog = null }) { Text("Close") } }, title = { Text(t, fontWeight = FontWeight.Black) }, text = { Text(b, fontSize = if (t == "EVACUATION") 20.sp else 14.sp) }) }
}

// ---------- ⑥ Pair ----------
@Composable
private fun PairScreen(trek: TrekApp, go: (String) -> Unit) {
    if (trek.v < 0) return // redraw on every state change
    val s = trek.state; val ctx = LocalContext.current; val scope = rememberCoroutineScope()
    val waiting = s.jobs.count { it.state != "sent" }; val sent = s.jobs.count { it.state == "sent" }
    val follow = "$WEB/#/follow/${s.tripId}"
    var paste by remember { mutableStateOf("") }; var msg by remember { mutableStateOf("") }
    var scanning by remember { mutableStateOf(false) }; var joinFor by remember { mutableStateOf<Person?>(null) }
    fun use(raw: String) { scanning = false; scope.launch {
        val plan = decodePlan(raw, trek.now())
        msg = when {
            plan != null -> { trek.setPlan(plan); go("plan"); "Plan received from the website." }
            raw.trim().startsWith("TAB1|R|") -> receiveResult(trek, raw.trim())
            raw.contains("#/join/") -> "That is a join code: open it on the trekker's own phone."
            raw.contains("#/follow/") -> "That is a follow link: family open it in a browser."
            else -> "Not a Thin Air Buddy code (result or plan)." } } }
    CardBox { Hd("link", "pair", "How it connects", "no account, no internet needed on the trail")
        Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            @Composable fun Node(icon: String, kind: String, t: String, sub: String, m: Modifier) = Column(m, horizontalAlignment = Alignment.CenterHorizontally) { Tile(icon, kind); T(t, 11.5, FontWeight.ExtraBold, align = TextAlign.Center); Mu(sub, 10.5) }
            @Composable fun Link(t: String) = Column(horizontalAlignment = Alignment.CenterHorizontally) { Box(Modifier.width(34.dp).height(2.dp).background(Color(0xFFCCD4E0))); Mu(t, 9.5) }
            Node("phone", "dev", "Own phones", "${s.people.count { it.device == "companion" }}", Modifier.weight(1f)); Link("QR · offline")
            Node("phone", "check", "This phone", "group leader", Modifier.weight(1f)); Link("signal")
            Node("globe", "pair", "Family + agency", if (s.followerLangs.isEmpty()) "none yet" else "${s.followerLangs.size}", Modifier.weight(1f)) }
        Mu(if (waiting > 0) "$waiting update${if (waiting > 1) "s" else ""} waiting: sends by itself at the next signal." else if (sent > 0) s.lastSync?.let { "All sent. Last at ${hhmm(it)}${s.lastSyncPlace?.let { pl -> ", $pl" } ?: ""}." } ?: "All sent." else "Nothing to send yet.") }
    Section("Your group · ${s.people.size}")
    s.people.forEachIndexed { i, p -> val c = trek.latest(p.id)
        Row(Modifier.fillMaxWidth().padding(bottom = 7.dp).shadow(2.dp, RoundedCornerShape(16.dp)).clip(RoundedCornerShape(16.dp)).background(Color.White).padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
            Avatar(p, c?.verdict, 36.dp, i); Spacer(Modifier.width(10.dp)); Column(Modifier.weight(1f)) { T(p.name, 14.5, FontWeight.ExtraBold); Mu("${when (p.device) { "this" -> "this phone · leader"; "companion" -> if (p.paired) "own phone · paired" else "own phone · not paired"; else -> "no phone · you check them" }} · ${c?.let { "${if (it.by == "companion") "self-check" else "last check"} ${hhmm(it.at)} · ${it.scoreText()}" } ?: "no check yet"}") }
            if (p.device == "companion") { Spacer(Modifier.width(6.dp)); if (p.paired) SmallBtn("Scan result", ghost = true, icon = "qr") { scanning = true } else SmallBtn("Pair", icon = "qr") { joinFor = p } } } }
    if (s.people.isEmpty()) CardBox(flat = true) { Row(verticalAlignment = Alignment.CenterVertically) { Tile("users", "mute"); Spacer(Modifier.width(9.dp)); Mu("Add the people with you in Plan.", 12.5) } }
    Section("Following on the web · ${s.followerLangs.size}")
    CardBox { Hd("eye", "pair", "Follow this trip", "family or agency scan once · read-only website")
        Image(qrBitmap(follow).asImageBitmap(), "follow QR", Modifier.size(200.dp).align(Alignment.CenterHorizontally))
        Mu(follow, 11); BtnRow { SmallBtn("Share the link", icon = "send") { ctx.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, follow), "Follow link")) } } }
    CardBox { Hd("camera", "sig", "Scan a code", "a plan from the website, or an own phone's self-check")
        if (scanning) { Mu("Hold the QR inside the frame. Works offline.", 12)
            QrCamera(Modifier.fillMaxWidth().aspectRatio(1f).padding(vertical = 8.dp).clip(RoundedCornerShape(14.dp)), { scanning = false; msg = "Camera not available: paste the code instead." }) { use(it) }
            BtnRow { SmallBtn("Stop the camera", ghost = true) { scanning = false } } }
        else BtnRow { SmallBtn("Scan with the camera", icon = "camera") { msg = ""; scanning = true } }
        Area(paste, "or paste the code: TAB1|P|… or TAB1|R|…", 1) { paste = it }
        BtnRow { SmallBtn("Use this code", ghost = true, icon = "ok", enabled = paste.isNotBlank()) { use(paste); paste = "" } }
        if (msg.isNotEmpty()) Note(msg, "c") }
    joinFor?.let { p -> val leader = s.people.firstOrNull { it.device == "this" }?.name?.substringBefore(' ') ?: "the guide"
        val code = encodeJoin(s.tripId, p.id, p.name.substringBefore(' '), p.lang, leader, s.plan?.route ?: "own plan")
        androidx.compose.ui.window.Dialog(onDismissRequest = { joinFor = null }) {
            Column(Modifier.clip(RoundedCornerShape(20.dp)).background(Color.White).padding(14.dp)) {
                T("${p.name.substringBefore(' ')}'s phone joins", 17, FontWeight.ExtraBold); Mu("They scan this with their camera. Works offline. They see only themselves and the plan.", 12)
                Image(qrBitmap(code).asImageBitmap(), "join QR", Modifier.size(230.dp).padding(vertical = 10.dp).align(Alignment.CenterHorizontally))
                Btn("They scanned it", icon = "ok") { trek.replace { st -> st.copy(people = st.people.map { if (it.id == p.id) it.copy(paired = true) else it }) }; msg = "${p.name.substringBefore(' ')} is paired. Their self-check reaches you by QR."; joinFor = null }
                Btn("Cancel", Soft, fg = Ink) { joinFor = null } } } }
    CardBox { Row(verticalAlignment = Alignment.CenterVertically) { Checkbox(s.shareNames, { trek.setShareNames(it) }); Column { T("Show first names to followers", 14, FontWeight.ExtraBold); Mu("Off: followers see person codes (P1, P2…).") } }
        Mu("Followers see scores, last position, evacuation requests. Never medicines, people's own words or the GPS trail.", 12, Modifier.padding(top = 4.dp)) }
}
/** TAB1|R|tripId|personId|h,g,f,d|flags|minutes: the same payload as web/src/features/pairing.ts. Code validates every field. */
private suspend fun receiveResult(trek: TrekApp, raw: String): String {
    val a = raw.split('|'); if (a.size != 7 || a[0] != "TAB1" || a[1] != "R") return "Not a Thin Air Buddy result code."
    if (a[2] != trek.state.tripId) return "This result is from another group."
    val p = trek.state.people.firstOrNull { it.id == a[3] } ?: return "Unknown person (not in this group)."
    val sc = a[4].split(',').mapNotNull { it.toIntOrNull() }; if (sc.size != 4 || sc.any { it !in 0..3 }) return "The code is damaged."
    val flagNames = listOf("confusion", "ataxia", "drowsy", "breathless_rest", "cough_froth", "blue_lips", "worse_after_rest", "fast_breathing")
    val flags = a[5].split(',').mapNotNull { it.toIntOrNull()?.let(flagNames::getOrNull) }
    val scores = Scores(sc[0], sc[1], sc[2], sc[3])
    val at = (a[6].toLongOrNull() ?: return "The code is damaged.") * 60_000
    if (trek.state.checks.any { it.personId == p.id && it.by == "companion" && it.at == at }) return "Already received."
    val rec = trek.finish(p.id, WordsResult(flags, scores, emptyList(), "form", null, false, false, trek.rules.checkBudget), scores, null, "(self-check on own phone)", at)
    trek.replace { s -> s.copy(checks = s.checks.map { if (it.id == rec.id) it.copy(by = "companion") else it }, people = s.people.map { if (it.id == p.id) it.copy(paired = true, device = "companion") else it }) }
    return if (rec.verdict == "ok") "Self-check received: OK." else "Self-check received: not OK. Check ${p.name} in person now."
}

@Composable
private fun AnswerScreen(trek: TrekApp, id: String, go: (String) -> Unit) {
    if (trek.v < 0) return // redraw on every state change
    val a = trek.state.answers.firstOrNull { it.id == id } ?: return
    LaunchedEffect(id) { trek.markRead(id) }
    T("“${a.question}”", 14, FontWeight.Bold, Color.White, Modifier.fillMaxWidth().padding(bottom = 8.dp).clip(RoundedCornerShape(18.dp)).background(Navy).padding(10.dp))
    CardBox { Hd("cloud", "cloud", "Answer", "grounded in sources when the plan allows") { Badge("cloud") }
        Note(a.caution, "a", "alert"); T(a.answer, 14, m = Modifier.padding(top = 8.dp)); Mu(if (a.sources.isNotEmpty()) "Sources: " + a.sources.joinToString(" · ") else "No sources: on the free plan the answer can't look things up.", 11.5, Modifier.padding(top = 6.dp))
        Mu("A headache at altitude can also be altitude sickness: do a check.", 12, Modifier.padding(top = 4.dp)) }
    Btn("OK", icon = "ok") { go("today") }
}

/** Web form field (.fl + .f): a small bold label above a light, rounded input. */
@Composable private fun Field(v: String, label: String, m: Modifier = Modifier.fillMaxWidth(), onChange: (String) -> Unit) =
    Column(m.padding(vertical = 3.dp)) { T(label, 12, FontWeight.ExtraBold, Mut, Modifier.padding(start = 2.dp, bottom = 3.dp))
        Input(v, Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).border(1.5.dp, Line, RoundedCornerShape(12.dp)).background(Soft).padding(horizontal = 12.dp, vertical = 11.dp),
            androidx.compose.ui.text.TextStyle(fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = Ink), onChange = onChange) }
/** Multi-line text box (.f textarea): light border, placeholder. */
@Composable private fun Area(v: String, placeholder: String, minLines: Int, onChange: (String) -> Unit) {
    var tf by remember { mutableStateOf(androidx.compose.ui.text.input.TextFieldValue(v, androidx.compose.ui.text.TextRange(v.length))) }
    // Follow the outside value only when it really changed from outside (e.g. cleared after "Add person"), right here:
    // a delayed sync would carry an old value and undo the letters typed meanwhile.
    var lastV by remember { mutableStateOf(v) }
    if (v != lastV) { lastV = v; if (v != tf.text) tf = androidx.compose.ui.text.input.TextFieldValue(v, androidx.compose.ui.text.TextRange(v.length)) }
    androidx.compose.foundation.text.BasicTextField(tf, { tf = it; if (it.text != v) onChange(it.text) }, Modifier.fillMaxWidth().padding(vertical = 4.dp).clip(RoundedCornerShape(12.dp)).border(1.5.dp, Line, RoundedCornerShape(12.dp)).background(Soft).padding(12.dp),
        minLines = minLines, textStyle = androidx.compose.ui.text.TextStyle(fontSize = 15.sp, color = Ink), decorationBox = { inner -> Box { if (v.isEmpty()) T(placeholder, 14, c = Color(0xFF9AA3B5)); inner() } })
}
/** Text input that keeps its own cursor/selection state: fast typing never drops or reorders letters while the screen redraws. */
@Composable private fun Input(v: String, m: Modifier, style: androidx.compose.ui.text.TextStyle, decoration: @Composable (@Composable () -> Unit) -> Unit = { it() }, onChange: (String) -> Unit) {
    var tf by remember { mutableStateOf(androidx.compose.ui.text.input.TextFieldValue(v, androidx.compose.ui.text.TextRange(v.length))) }
    // Follow the outside value only when it really changed from outside (e.g. cleared after "Add person"), right here:
    // a delayed sync would carry an old value and undo the letters typed meanwhile.
    var lastV by remember { mutableStateOf(v) }
    if (v != lastV) { lastV = v; if (v != tf.text) tf = androidx.compose.ui.text.input.TextFieldValue(v, androidx.compose.ui.text.TextRange(v.length)) }
    androidx.compose.foundation.text.BasicTextField(tf, { tf = it; if (it.text != v) onChange(it.text) }, m, singleLine = true, textStyle = style, decorationBox = decoration)
}
/** Compact input like the web plan table: light border, no floating label. */
@Composable private fun Small(v: String, hint: String, m: Modifier, need: Boolean = false, end: Boolean = false, onChange: (String) -> Unit) =
    Input(v, m.padding(vertical = 3.dp).clip(RoundedCornerShape(10.dp)).border(1.5.dp, if (need) A else Line, RoundedCornerShape(10.dp)).background(if (need) A2 else Color.White).padding(horizontal = 9.dp, vertical = 8.dp),
        androidx.compose.ui.text.TextStyle(fontSize = 14.sp, fontWeight = FontWeight.Bold, color = Ink, textAlign = if (end) TextAlign.End else TextAlign.Start),
        { inner -> Box { if (v.isEmpty()) T(hint, 14, c = Color(0xFF9AA3B5), m = Modifier.fillMaxWidth(), align = if (end) TextAlign.End else null); inner() } }, onChange)
@Composable private fun Spark(totals: List<Int>) = Row(verticalAlignment = Alignment.Bottom, modifier = Modifier.height(14.dp).padding(start = 6.dp)) { totals.takeLast(8).forEach { Box(Modifier.padding(end = 2.dp).width(5.dp).height((4 + it * 1.2).dp).clip(RoundedCornerShape(2.dp)).background(if (it >= 10) R else if (it >= 3) A else G)) } }

/** After arrival the next check is tomorrow morning; before it, this evening. */
private fun nextWhen(trek: TrekApp, at: Long): String = trek.facts().arrivedAt.let { a -> if (a != null && at >= a) "tomorrow morning, before walking higher" else "this evening, after you arrive" }

/** Setup before the trip, as a checklist that ticks itself: plan, people, phones, offline map. Gone once all is done or the trip starts. */
@Composable private fun GetStarted(trek: TrekApp, go: (String) -> Unit) {
    if (trek.v < 0 || Maps.version < 0) return // redraw on state and map changes
    val ctx = LocalContext.current; val s = trek.state; val p = s.plan
    val m = planMap(trek, ctx); val next = m.parts.firstOrNull { !it.saved }; val busy = m.parts.firstOrNull { it.pct != null }
    val own = s.people.filter { it.device == "companion" }; val savedN = m.parts.count { it.saved }
    data class St(val icon: String, val t: String, val sub: String, val done: Boolean, val to: String? = null)
    val steps = listOf(
        St("map", "Plan the trip", p?.let { "${it.route ?: "Own plan"} · ${it.days.size} days" } ?: "Pick a route or type the days. Optional: the app also works from GPS.", p != null, "plan"),
        St("users", "Add the people with you", if (s.people.isNotEmpty()) s.people.joinToString(", ") { it.name.substringBefore(' ') } else "Name, age, language, medicines. Stays on this phone.", s.people.isNotEmpty(), "plan"),
        St("link", "Pair phones and family", if (s.people.isEmpty()) "Own phones send their checks; family follows on the web." else if (own.isEmpty()) "Nobody has an own phone. Family can follow any time from Pair." else "${own.count { it.paired }} of ${own.size} own phones paired", s.people.isNotEmpty() && own.all { it.paired }, "pair"),
        if (p == null || m.parts.isEmpty()) St("down", "Offline map", if (p != null) "Give the plan places with a position (search or the map pin), then save their map here." else "Checked after the plan: the map of its area, to keep on this phone.", false, if (p != null) "plan" else null)
        else if (m.parts.all { it.saved }) St("down", "Offline map saved", if (m.parts.size > 1) "All ${m.parts.size} parts (${m.parts.joinToString(" + ") { it.size }}) work with no signal." else "This area (${m.parts[0].size}) works with no signal.", true)
        else St("down", "Offline map", (if (m.parts.size > 1) "${m.parts.size} parts ($savedN saved), ${m.parts.joinToString(" + ") { it.size }}" else "This plan's area: ${next!!.size}") + if (trek.isOnline()) ". Save it now, on Wi-Fi." else ". Needs signal to download.", false))
    val left = steps.count { !it.done }
    if (left == 0 && s.people.isNotEmpty()) return
    CardBox { Hd("map", "plan", "Get started", if (left > 0) "$left of ${steps.size} left · at home, on Wi-Fi" else "all set")
        steps.forEachIndexed { i, st -> Row(Modifier.fillMaxWidth().padding(top = 7.dp).clip(RoundedCornerShape(16.dp)).background(Soft).clickable(enabled = st.to != null) { st.to?.let(go) }.padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(34.dp).clip(RoundedCornerShape(11.dp)).background(if (st.done) G2 else Color(0xFFEEF1F5)), contentAlignment = Alignment.Center) { if (st.done) Ic("ok", 17, GInk, 2.6f) else T("${i + 1}", 14, FontWeight.ExtraBold, Color(0xFF6B7488)) }
            Spacer(Modifier.width(11.dp)); Column(Modifier.weight(1f)) { T(st.t, 14, FontWeight.ExtraBold); Mu(st.sub) }
            if (st.icon == "down" && next != null && !st.done) SmallBtn(busy?.pct?.let { "$it%" } ?: if (m.parts.size > 1) "Download ${next.label.lowercase().replace(" of", "/")}" else "Download", enabled = busy == null && trek.isOnline()) { next.save() }
            else if (st.to != null) Ic("chev", 18, Mut) } } }
}

/** Live place matches for a typed name (with signal), like the web's PlaceField. */
private class PlaceSearch { var q by mutableStateOf(""); var hits by mutableStateOf<List<org.altitudetrekguard.ports.GeoHit>>(emptyList()); var from by mutableStateOf<Pair<Double, Double>?>(null)
    fun type(v: String) { q = v } fun clear() { q = ""; hits = emptyList() } }
@Composable private fun rememberPlaceSearch(trek: TrekApp, key: Any = Unit, near: () -> Pair<Double, Double>?): PlaceSearch {
    val ps = remember(key) { PlaceSearch() }
    LaunchedEffect(ps.q) {
        val q = ps.q.replace(Regex("\\s*\\(.*\\)"), "").trim()
        if (q.length < 3 || !trek.isOnline()) { ps.hits = emptyList(); return@LaunchedEffect }
        delay(450); val n = near(); ps.hits = trek.findPlaces(q, n).take(6); ps.from = n
    }
    return ps
}
@Composable private fun Matches(ps: PlaceSearch, onPick: (org.altitudetrekguard.ports.GeoHit) -> Unit) {
    if (ps.hits.isEmpty() || ps.q.isBlank()) return
    Column(Modifier.padding(top = 4.dp, bottom = 6.dp).fillMaxWidth().clip(RoundedCornerShape(12.dp)).border(1.dp, Line, RoundedCornerShape(12.dp)).background(Color.White).padding(4.dp)) {
        ps.hits.forEach { h -> Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).clickable { onPick(h); ps.clear() }.padding(horizontal = 8.dp, vertical = 7.dp)) {
            T(h.name + (h.altM?.let { " · %,d m".format(it) } ?: ""), 13.5, FontWeight.ExtraBold)
            Mu(h.region + (ps.from?.let { f -> " · %,d km from the trip".format(Math.round(haversineM(h.lat, h.lng, f.first, f.second) / 1000)) } ?: ""), 11.5) } }
        Mu("Places: GeoNames via Open-Meteo · altitude from the elevation grid", 10, Modifier.padding(horizontal = 8.dp, vertical = 3.dp))
    }
}
/** Tap the map where a day's night is (OpenStreetMap, needs signal): the position, plus the ground altitude if the day has none. */
@Composable private fun PickDialog(trek: TrekApp, i: Int, close: () -> Unit) {
    val d = trek.state.plan?.days?.getOrNull(i) ?: return close()
    val ctx = LocalContext.current; val scope = rememberCoroutineScope()
    var at by remember { mutableStateOf(d.lat?.let { la -> d.lng?.let { la to it } }) }
    val center = at ?: trek.nearFor(i) ?: (28.0 to 86.0)
    androidx.compose.ui.window.Dialog(onDismissRequest = close) {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(Color.White).padding(14.dp)) {
            Hd("pin", "plan", "Where is ${d.place.ifBlank { "day ${i + 1}" }}?", "tap the map where you sleep · © OpenStreetMap")
            if (trek.isOnline()) PickMap(center, at) { la, lo -> at = la to lo }
            else Mu("The map needs signal. You can still type the altitude; the position can wait.", 12, Modifier.padding(vertical = 10.dp))
            BtnRow {
                SmallBtn("Set position", icon = "ok", enabled = at != null && trek.isOnline()) { val q = at!!; close(); scope.launch {
                    val alt = trek.setDayPosition(i, q.first, q.second)
                    android.widget.Toast.makeText(ctx, if (alt != null) "Position set. Altitude from the map: %,d m. Check it.".format(alt) else "Position set.", android.widget.Toast.LENGTH_SHORT).show() } }
                if (d.lat != null) SmallBtn("Clear position", ghost = true) { trek.editDay(i, d.copy(lat = null, lng = null)); close() }
                SmallBtn("Cancel", ghost = true) { close() } }
        }
    }
}

/** "2 h ago", "3 days ago": how old a forecast is. */
private fun agoText(ms: Long): String { val m = ms / 60_000; return when { m < 2 -> "just now"; m < 60 -> "$m min ago"; m < 48 * 60 -> "${m / 60} h ago"; else -> "${m / 1440} days ago" } }

/** The offline map for this plan, wherever it is: a bundled route file, or the plan's own area from OpenFreeMap
 *  (one or more user-started downloads within the provider's limits). Mirrors web/src/ui/MapSave.tsx. */
private class MapPart(val id: String, val label: String, val size: String, val saved: Boolean, val pct: Int?, val save: () -> Unit, val remove: () -> Unit)
private class PlanMap(val parts: List<MapPart>, val ofm: Boolean)
@Composable private fun planMap(trek: TrekApp, ctx: android.content.Context): PlanMap {
    if (Maps.version < 0) return PlanMap(emptyList(), false)
    val p = trek.state.plan ?: return PlanMap(emptyList(), false)
    val st = trek.routes.lookup(p.startPlace)
    val pts = listOfNotNull(st?.lat?.let { la -> st.lng?.let { la to it } }) + p.days.filter { it.lat != null && it.lng != null }.map { it.lat!! to it.lng!! }
    if (pts.isEmpty()) return PlanMap(emptyList(), false)
    val mb = { b: Long -> if (b < 10_000_000) "%.1f MB".format(b / 1e6) else "%.0f MB".format(b / 1e6) }
    val toast = { ok: Boolean -> android.widget.Toast.makeText(ctx, if (ok) "Map saved: it works with no signal now." else if (trek.isOnline()) "Download failed. Try again on Wi-Fi." else "Downloading a map needs signal.", android.widget.Toast.LENGTH_SHORT).show() }
    Maps.areaFor(pts)?.let { a -> val saved = Maps.isSaved(ctx, a)
        return PlanMap(listOf(MapPart(a.file, "This route area", mb(a.bytes), saved, Maps.progress[a.file], { Maps.start(ctx, a, toast) }, { Maps.delete(ctx, a); Maps.version++ })), false) }
    val areas = OfflineMap.planAreas(pts)
    return PlanMap(areas.mapIndexed { k, a -> val own = Maps.customs(ctx).firstOrNull { it.id == a.id }
        MapPart(a.id, if (areas.size > 1) "Part ${k + 1} of ${areas.size}" else "This plan's area", own?.let { mb(it.bytes) } ?: "about ${mb(a.estBytes)}", Maps.covered(ctx, a.box), Maps.progress[a.id],
            { Maps.startCustom(ctx, a, toast) }, { Maps.deleteCustom(ctx, a.box) }) }, true)
}

/** A date, picked with a calendar (like the web's date input), in the app's colours; shown as "30 Nov 2026". */
@OptIn(ExperimentalMaterial3Api::class)
@Composable private fun DateField(v: String?, label: String, onPick: (String?) -> Unit) {
    val d = v?.let { runCatching { java.time.LocalDate.parse(it) }.getOrNull() }
    var open by remember { mutableStateOf(false) }
    Column(Modifier.padding(top = 6.dp)) {
        T(label, 12.5, FontWeight.ExtraBold, Color(0xFF3B4459), Modifier.padding(start = 2.dp, bottom = 4.dp))
        Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).border(1.5.dp, Line, RoundedCornerShape(12.dp)).background(Color(0xFFF6F8FB)).clickable { open = true }
            .padding(horizontal = 14.dp, vertical = 13.dp), verticalAlignment = Alignment.CenterVertically) {
            T(d?.format(java.time.format.DateTimeFormatter.ofPattern("d MMM yyyy", java.util.Locale.ENGLISH)) ?: "dd/mm/yyyy", 15, FontWeight.Bold, if (d != null) Ink else Color(0xFF9AA3B5), Modifier.weight(1f))
            if (d != null) T("clear", 12, FontWeight.Bold, Mut, Modifier.clip(RoundedCornerShape(6.dp)).clickable { onPick(null) }.padding(horizontal = 6.dp, vertical = 2.dp))
            Ic("cal", 18, Mut)
        }
    }
    if (open) {
        val utc = java.time.ZoneOffset.UTC
        val st = androidx.compose.material3.rememberDatePickerState(initialSelectedDateMillis = (d ?: java.time.LocalDate.now()).atStartOfDay(utc).toInstant().toEpochMilli())
        val colors = androidx.compose.material3.DatePickerDefaults.colors(containerColor = Color.White, selectedDayContainerColor = Navy, todayDateBorderColor = Navy, todayContentColor = Navy,
            headlineContentColor = Ink, titleContentColor = Mut, selectedYearContainerColor = Navy, currentYearContentColor = Navy)
        androidx.compose.material3.DatePickerDialog(onDismissRequest = { open = false }, colors = colors,
            confirmButton = { T("OK", 14, FontWeight.ExtraBold, Navy, Modifier.clip(RoundedCornerShape(8.dp)).clickable { st.selectedDateMillis?.let { onPick(java.time.Instant.ofEpochMilli(it).atZone(utc).toLocalDate().toString()) }; open = false }.padding(12.dp)) },
            dismissButton = { T("Cancel", 14, FontWeight.Bold, Mut, Modifier.clip(RoundedCornerShape(8.dp)).clickable { open = false }.padding(12.dp)) }) {
            androidx.compose.material3.DatePicker(st, colors = colors, showModeToggle = false)
        }
    }
}
