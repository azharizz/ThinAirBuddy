package org.altitudetrekguard.ui

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.speech.RecognizerIntent
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.altitudetrekguard.AtgApp
import org.altitudetrekguard.adapters.FirebaseAiLogicInference
import org.altitudetrekguard.domain.*
import org.altitudetrekguard.features.*
import kotlin.math.cos

// Thin Air Buddy on the trail (PRODUCT.md §6.9): Today is home · Plan · Check (raised red) · Pair · Down (only in a descent).
// Design system from the chullo giraffe (§6.19): glacier blue, sunny yellow, navy; global verdict colours; no emoji.
private val Ink = Color(0xFF1D2742); private val Mut = Color(0xFF66708A); private val Bg = Color(0xFFF6F8FB); private val Navy = Color(0xFF27375A)
private val G = Color(0xFF1F9D61); private val G2 = Color(0xFFE2F5EA); private val A = Color(0xFFE8900C); private val A2 = Color(0xFFFFF1DC)
private val R = Color(0xFFD23C2F); private val R2 = Color(0xFFFDE8E5); private val Cloud = Color(0xFF2F6FD6); private val Cloud2 = Color(0xFFE5EEFC); private val Code = Color(0xFF5B6478); private val Line = Color(0xFFE5EAF1)
private fun vCol(v: String?) = when (v) { "ok" -> G; "no_higher" -> A; "go_down" -> R; else -> Color(0xFFCFD6E1) }
private fun hm(m: Number) = m.toInt().coerceAtLeast(0).let { (if (it >= 60) "${it / 60} h " else "") + "${it % 60} min" }
private fun km(m: Int?) = m?.let { "%,d".format(it) } ?: "—"
private val VERDICT = mapOf("ok" to "OK to continue", "no_higher" to "Don't go higher", "go_down" to "Go down now")

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val app = application as AtgApp
        setContent { MaterialTheme { Surface(color = Bg) { Root(app) } } }
    }
}

// ---------- kit ----------
@Composable private fun T(t: String, size: Int = 14, w: FontWeight = FontWeight.Normal, c: Color = Ink, m: Modifier = Modifier, align: TextAlign? = null) = Text(t, m, color = c, fontSize = size.sp, fontWeight = w, textAlign = align, lineHeight = (size * 1.35).sp)
@Composable private fun Mu(t: String, size: Int = 12) = T(t, size, c = Mut)
@Composable private fun CardBox(bg: Color = Color.White, content: @Composable ColumnScope.() -> Unit) =
    Column(Modifier.fillMaxWidth().padding(vertical = 5.dp).clip(RoundedCornerShape(18.dp)).background(bg).padding(12.dp), content = content)
@Composable private fun Hd(title: String, sub: String? = null, tint: Color = Navy, right: @Composable () -> Unit = {}) = Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(bottom = 6.dp)) {
    Box(Modifier.size(10.dp).clip(CircleShape).background(tint)); Spacer(Modifier.width(8.dp))
    Column(Modifier.weight(1f)) { T(title, 15, FontWeight.ExtraBold); sub?.let { Mu(it) } }; right() }
@Composable private fun Btn(t: String, color: Color = Navy, enabled: Boolean = true, m: Modifier = Modifier.fillMaxWidth(), fg: Color = Color.White, onClick: () -> Unit) =
    Button(onClick, m.heightIn(min = 52.dp).padding(vertical = 3.dp), enabled = enabled, shape = RoundedCornerShape(15.dp),
        colors = ButtonDefaults.buttonColors(containerColor = color, contentColor = fg, disabledContainerColor = color.copy(alpha = .5f), disabledContentColor = fg.copy(alpha = .7f))) { Text(t, fontSize = 16.sp, fontWeight = FontWeight.ExtraBold, textAlign = TextAlign.Center) }
@Composable private fun SmallBtn(t: String, color: Color = Navy, ghost: Boolean = false, enabled: Boolean = true, onClick: () -> Unit) =
    if (ghost) OutlinedButton(onClick, enabled = enabled, shape = RoundedCornerShape(12.dp), contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp), modifier = Modifier.padding(end = 6.dp, top = 4.dp)) { Text(t, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = Ink) }
    else Button(onClick, enabled = enabled, shape = RoundedCornerShape(12.dp), contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp), modifier = Modifier.padding(end = 6.dp, top = 4.dp), colors = ButtonDefaults.buttonColors(containerColor = color)) { Text(t, fontSize = 13.sp, fontWeight = FontWeight.Bold) }
@Composable private fun Badge(source: String?, demo: Boolean) {
    if (source == null) return
    val (bg, fg, l) = when (source) { "device" -> Triple(G2, G, "on-device AI"); "cloud" -> Triple(Cloud2, Cloud, "cloud AI"); "form" -> Triple(Color(0xFFECEEF3), Code, "tap form"); "template" -> Triple(Color(0xFFECEEF3), Code, "fixed text"); else -> Triple(Color(0xFFECEEF3), Code, "fixed code") }
    Text(l + if (demo && (source == "device" || source == "cloud")) " · demo" else "", color = fg, fontSize = 10.sp, fontWeight = FontWeight.ExtraBold, modifier = Modifier.clip(RoundedCornerShape(50)).background(bg).padding(horizontal = 7.dp, vertical = 2.dp))
}
@Composable private fun Box2(t: String, bg: Color, fg: Color = Ink) = T(t, 13, FontWeight.SemiBold, fg, Modifier.fillMaxWidth().padding(vertical = 4.dp).clip(RoundedCornerShape(14.dp)).background(bg).padding(10.dp))
@Composable private fun Mascot(size: Dp = 34.dp) = Image(painterResource(org.altitudetrekguard.R.drawable.giraffe), null, Modifier.size(size).clip(RoundedCornerShape(size / 3)))
@Composable private fun Avatar(p: Person, v: String?, size: Dp = 40.dp) = Box(Modifier.size(size + 8.dp).border(3.dp, vCol(v), CircleShape).padding(4.dp).clip(CircleShape).background(Navy), contentAlignment = Alignment.Center) { T(p.name.take(1), (size.value * .42).toInt(), FontWeight.ExtraBold, Color.White) }
@Composable private fun Field(v: String, label: String, m: Modifier = Modifier.fillMaxWidth(), onChange: (String) -> Unit) = OutlinedTextField(v, onChange, m.padding(vertical = 2.dp), label = { Text(label, fontSize = 12.sp) }, singleLine = true)
@Composable private fun Spark(totals: List<Int>) = Row(verticalAlignment = Alignment.Bottom, modifier = Modifier.height(14.dp).padding(start = 4.dp)) { totals.takeLast(8).forEach { Box(Modifier.padding(end = 2.dp).width(5.dp).height((4 + it * 1.2).dp).clip(RoundedCornerShape(2.dp)).background(if (it >= 10) R else if (it >= 3) A else G)) } }

// ---------- shell ----------
@Composable
private fun Root(app: AtgApp) {
    val trek = app.trek; val ctx = LocalContext.current; val scope = rememberCoroutineScope()
    var tick by remember { mutableIntStateOf(0) }
    DisposableEffect(Unit) { trek.listen { tick++ }; onDispose { } }
    var screen by remember { mutableStateOf("today") }
    val demo = trek.adapters.env == "demo"
    val voice = remember { Voice(ctx) }
    val perms = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { r -> if (r.values.any { it }) Gps.start(ctx) { trek.recordPosition(it) } }
    val told = remember { mutableSetOf<String>() }
    LaunchedEffect(Unit) {
        perms.launch(buildList { add(Manifest.permission.ACCESS_FINE_LOCATION); add(Manifest.permission.ACCESS_COARSE_LOCATION); if (Build.VERSION.SDK_INT >= 33) add(Manifest.permission.POST_NOTIFICATIONS) }.toTypedArray())
        while (true) { // local reminders while the app is open; re-check alarms also ring when it is closed
            for (d in dueNow(trek)) if (told.add(d.key)) Notify.post(ctx, when (d.kind) { "descent", "night" -> "Re-check ${d.person?.name} now"; "evening" -> "Evening check: ${d.person?.name}"; "morning" -> "Morning check: ${d.person?.name}"; else -> "Check ${d.person?.name} in person" }, d.why, d.key.hashCode())
            delay(20_000); tick++
        }
    }
    if (tick < 0) return
    var picker by remember { mutableStateOf(false) }
    val go: (String) -> Unit = { screen = it }
    Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding()) {
        // status + app bar
        Row(Modifier.fillMaxWidth().background(Color.White).padding(horizontal = 14.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Mascot(); Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                T(when { screen.startsWith("check") -> "Check"; screen.startsWith("result") -> "Result"; screen == "down" -> "Going down"; screen == "plan" -> "Plan"; screen == "pair" -> "Pair"; screen.startsWith("answer") -> "Medicine question"; else -> "Today" }, 17, FontWeight.ExtraBold)
                Mu("${trek.placeHere() ?: "Thin Air Buddy"}${trek.altNow()?.let { " · ${km(it)} m" } ?: ""}${if (demo) " · demo" else ""}")
            }
            val waiting = trek.state.jobs.count { it.state != "sent" }
            if (waiting > 0) T("$waiting waiting", 11, FontWeight.ExtraBold, Color(0xFF9A6200), Modifier.clip(RoundedCornerShape(50)).background(A2).padding(horizontal = 8.dp, vertical = 2.dp))
            Spacer(Modifier.width(6.dp))
            val on = trek.isOnline()
            T(if (trek.state.forceOffline) "No signal (test)" else if (on) "Signal" else "No signal", 11, FontWeight.ExtraBold, if (on) G else R,
                Modifier.clip(RoundedCornerShape(50)).background(if (on) G2 else R2).clickable { trek.setForceOffline(!trek.state.forceOffline); scope.launch { runCatching { trek.syncNow() } } }.padding(horizontal = 9.dp, vertical = 3.dp))
        }
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(12.dp)) {
            when {
                screen.startsWith("check:") -> key(screen) { CheckScreen(trek, screen.removePrefix("check:"), demo) { go("result:$it") } }
                screen.startsWith("result:") -> ResultScreen(trek, screen.removePrefix("result:"), demo, voice, go)
                screen.startsWith("answer:") -> AnswerScreen(trek, screen.removePrefix("answer:"), go)
                screen == "plan" -> PlanScreen(app, demo, go)
                screen == "pair" -> PairScreen(trek)
                screen == "down" -> DownScreen(trek, demo)
                else -> TodayScreen(trek, demo, go)
            }
        }
        // bottom bar with the raised red Check button
        Row(Modifier.fillMaxWidth().background(Color.White).padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            @Composable fun Tab(k: String, l: String, enabled: Boolean = true) = T(l, 12, FontWeight.ExtraBold, if (!enabled) Color(0xFFCCD2DD) else if (screen == k || (k == "today" && screen == "today")) Navy else if (k == "down" && trek.state.descent != null) R else Color(0xFF97A0B3),
                Modifier.weight(1f).clickable(enabled = enabled) { go(k) }.padding(vertical = 10.dp), align = TextAlign.Center)
            Tab("today", "Today"); Tab("plan", "Plan")
            Box(Modifier.weight(1f), contentAlignment = Alignment.Center) { T("Check", 14, FontWeight.ExtraBold, Color.White, Modifier.clip(RoundedCornerShape(18.dp)).background(Brush.verticalGradient(listOf(Color(0xFFE14D3F), Color(0xFFB52A20)))).clickable { picker = true }.padding(horizontal = 16.dp, vertical = 14.dp)) }
            Tab("pair", "Pair"); Tab("down", "Down", trek.state.descent != null)
        }
    }
    if (picker) AlertDialog(onDismissRequest = { picker = false }, confirmButton = { TextButton({ picker = false; go("plan") }) { Text("Add a person") } }, dismissButton = { TextButton({ picker = false }) { Text("Cancel") } },
        title = { Text("Who are you checking?") }, text = { Column { Mu("Anyone can check anyone: the sick person can't judge themselves.")
            trek.state.people.forEach { p -> val c = trek.latest(p.id); Row(Modifier.fillMaxWidth().padding(top = 8.dp).clip(RoundedCornerShape(14.dp)).background(Bg).clickable { picker = false; go("check:${p.id}") }.padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                Avatar(p, c?.verdict, 30.dp); Spacer(Modifier.width(8.dp)); Column { T(p.name, 15, FontWeight.Bold); Mu(c?.let { "Last: ${hhmm(it.at)} · score ${it.total}/12" } ?: "no check yet") } } } } })
}

// ---------- ② Today ----------
@Composable
private fun TodayScreen(trek: TrekApp, demo: Boolean, go: (String) -> Unit) {
    val s = trek.state; val f = trek.facts(); val nx = nextAction(trek); val due = dueNow(trek); val ox = trek.oxy()
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(Brush.linearGradient(listOf(Color(0xFF3B5B86), Navy))).padding(14.dp)) {
        Row { Column(Modifier.weight(1f)) { T("YOU ARE AT", 11, FontWeight.ExtraBold, Color(0xCCFFFFFF)); T(trek.placeHere() ?: if (s.trail.isEmpty()) "Waiting for GPS" else "Unknown place", 16, FontWeight.ExtraBold, Color.White)
            Row(verticalAlignment = Alignment.Bottom) { T(km(f.curAltM ?: trek.altNow()), 40, FontWeight.Black, Color.White); T(" m", 18, FontWeight.ExtraBold, Color(0xBFFFFFFF)) } }
            NightsMini(f.nights, if (f.arrivedAt != null) f.curAltM else null) }
        T(if (f.gainTodayM != null && f.arrivedAt != null) "Tonight you sleep ${if (f.gainTodayM >= 0) "${f.gainTodayM} m higher" else "${-f.gainTodayM} m lower"} than last night${if (f.gainTodayM > trek.rules.maxSleepGainM && (f.curAltM ?: 0) > trek.rules.ruleAboveM) " (rule: max ${trek.rules.maxSleepGainM} m)." else "."}"
            else "GPS records your way and the signal along it, with no internet.", 12, c = Color(0xFFDBE6F5))
        if (nx != null) Row(Modifier.padding(top = 10.dp).fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Color.White).clickable { go(nx.to) }.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            T("NEXT", 10, FontWeight.Black, Color.White, Modifier.clip(RoundedCornerShape(50)).background(R).padding(horizontal = 7.dp, vertical = 2.dp)); Spacer(Modifier.width(8.dp)); T(nx.label, 15, FontWeight.Black, Navy) }
        else T(s.people.mapNotNull { it.nextCheckAt }.minOrNull()?.let { "Night re-check at ${hhmm(it)} · the alarm rings by itself" } ?: "All done for now", 13, FontWeight.Bold, Color.White, Modifier.padding(top = 10.dp))
    }
    if (s.oxygen.inUse != null && ox != null) CardBox { Row(verticalAlignment = Alignment.CenterVertically) { Column(Modifier.weight(1f)) { T("Oxygen", 15, FontWeight.Bold); Mu("time left (fixed maths, approximate)") }; T(hm(ox.totalMin), 22, FontWeight.Black) } }
    T("TODAY'S STORY", 11, FontWeight.ExtraBold, Mut, Modifier.padding(top = 8.dp, bottom = 4.dp))
    for (st in timeline(trek)) {
        val now = st.state == "now"
        Column(Modifier.fillMaxWidth().padding(vertical = 3.dp).then(if (now) Modifier.border(2.dp, Cloud, RoundedCornerShape(18.dp)).clip(RoundedCornerShape(18.dp)).background(Color.White).padding(10.dp) else Modifier.padding(horizontal = 4.dp))) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(24.dp).clip(RoundedCornerShape(8.dp)).background(when (st.state) { "done" -> G; "now" -> Cloud2; else -> Color(0xFFEEF1F5) }), contentAlignment = Alignment.Center) { T(if (st.state == "done") "✓" else "", 12, FontWeight.Black, Color.White) }
                Spacer(Modifier.width(8.dp)); if (now) T("NOW ", 10, FontWeight.Black, Color.White, Modifier.clip(RoundedCornerShape(50)).background(Cloud).padding(horizontal = 6.dp))
                T(" " + st.title, 14, FontWeight.ExtraBold, if (st.state == "done") Mut else if (st.state == "skip") Color(0xFFB0B7C5) else Ink)
            }
            if (st.sub.isNotEmpty()) Mu(st.sub)
            if (st.id == "evening" && st.state != "next") s.people.forEach { p -> val c = trek.latest(p.id); val d = due.firstOrNull { it.person?.id == p.id }
                Row(Modifier.fillMaxWidth().padding(top = 6.dp).clip(RoundedCornerShape(16.dp)).background(Bg).clickable { go("check:${p.id}") }.padding(9.dp), verticalAlignment = Alignment.CenterVertically) {
                    Avatar(p, c?.verdict, 30.dp); Spacer(Modifier.width(9.dp))
                    Column(Modifier.weight(1f)) { T("${p.name}${p.age?.let { "  $it" } ?: ""}", 15, FontWeight.Bold)
                        Row(verticalAlignment = Alignment.CenterVertically) { if (d?.kind == "in_person") T("Self-check ${c?.total}/12: check in person", 12, FontWeight.Bold, A) else if (d != null) T("Due now" + (c?.let { " · last ${hhmm(it.at)}" } ?: ""), 12, FontWeight.Bold, Cloud) else Mu(c?.let { "checked ${hhmm(it.at)} · score ${it.total}/12" } ?: "no check yet")
                            Spark(trek.checksOf(p.id).reversed().map { it.total }) } }
                    T("›", 20, c = Mut) } }
            if (st.id == "evening" && s.people.isEmpty()) SmallBtn("Add the people with you") { go("plan") }
            if (st.id == "tomorrow") Tomorrow(trek, go)
        }
    }
    CardBox { Hd("Your way up", "recorded by GPS · no internet", Color(0xFF3D5A73)); TrackMap(trek, false); AltProfile(s.trail, f.nights, null) }
    Mu("Everything on this screen works in airplane mode.")
}

@Composable private fun Tomorrow(trek: TrekApp, go: (String) -> Unit) {
    val s = trek.state; val i = trek.planTodayIndex(); val p = s.plan
    if (p == null) { Row { T("No plan yet: the app still works from GPS. ", 12, c = A); T("Add one", 12, FontWeight.Bold, Cloud, Modifier.clickable { go("plan") }) }; return }
    val next = p.days.getOrNull((i ?: -1) + 1); val w = planWarnings(p.days, p.startAltM, trek.rules).getOrNull((i ?: -1) + 1)
    Mu(next?.let { "${it.place} (${km(it.altM)} m, your plan)" + (w?.takeIf { x -> x.lvl != "i" }?.let { x -> " · ${x.msg}" } ?: "") } ?: "End of your plan.")
    val notOk = s.people.filter { trek.latest(it.id)?.let { c -> c.verdict != "ok" && c.at > trek.now() - 86_400_000 } == true }
    if (notOk.isNotEmpty() && next?.altM != null && (trek.altNow() ?: 0) < next.altM) Box2("${notOk.joinToString { it.name }}: don't go higher tomorrow (WMS).", A2, Color(0xFF6E4300))
    s.suggestion?.let { sg -> Column(Modifier.padding(top = 6.dp).fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Cloud2).padding(10.dp)) {
        Row { Badge("cloud", trek.adapters.env == "demo"); T("  Plan check: ${sg.note}", 13, c = Color(0xFF1F3F78)) }
        sg.items.forEachIndexed { k, it -> T("Day ${it.day + 1} ${p.days.getOrNull(it.day)?.place ?: ""}: ${it.reason}", 13, m = Modifier.padding(top = 4.dp)); SmallBtn("Apply", Cloud) { trek.applySuggestion(k) } }
        SmallBtn("Dismiss", ghost = true) { trek.dismissSuggestion() } } }
}

@Composable private fun NightsMini(nights: List<Night>, tonight: Int?) {
    val n = nights.takeLast(2).map { it.sleepAltM to it.date.drop(5) } + listOfNotNull(tonight?.let { it to "tonight" })
    if (n.isEmpty()) return
    val mx = n.maxOf { it.first } + 200f; val mn = n.minOf { it.first } - 600f
    Row(verticalAlignment = Alignment.Bottom) { n.forEachIndexed { i, (a, l) -> val big = i == n.size - 1 && i > 0 && a - n[i - 1].first > 500
        Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(start = 6.dp)) { T("%.1f".format(a / 1000f), 9, FontWeight.ExtraBold, Color.White)
            Box(Modifier.width(22.dp).height((8 + 40 * (a - mn) / (mx - mn)).dp).clip(RoundedCornerShape(6.dp)).background(if (big) Color(0xFFFFCF4A) else if (i == n.size - 1) Color(0xD0FFFFFF) else Color(0x55FFFFFF))); T(l, 8, c = Color(0xFFCFDAEF)) } } }
}

/** Track map drawn from the real GPS trail (no tiles needed): your track, signal spots, aid posts, the way down. */
@Composable private fun TrackMap(trek: TrekApp, down: Boolean) {
    val s = trek.state; val trail = s.trail; val cur = trail.lastOrNull()
    if (cur == null) { Mu("No GPS track yet. It records by itself on the way, no internet needed."); return }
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
    Mu("— your track   ● data worked here (green)   ■ aid post (red)${if (down) "   ··· way down = way up, reversed" else ""}", 10)
}
private fun signalSpots(t: List<TrackPt>): List<TrackPt> { val out = mutableListOf<TrackPt>(); for (p in t) if (p.data && out.none { haversineM(it.lat, it.lng, p.lat, p.lng) < 300 }) out += p; return out }

@Composable private fun AltProfile(trail: List<TrackPt>, nights: List<Night>, target: Int?) {
    val pts = trail.filter { it.alt != null }; if (pts.size < 2) return
    val lo = ((listOfNotNull(target?.toDouble()) + pts.map { it.alt!! }).min() - 150); val hi = pts.maxOf { it.alt!! } + 150
    Canvas(Modifier.fillMaxWidth().height(90.dp).padding(top = 8.dp)) {
        val t0 = pts.first().t; val t1 = pts.last().t
        fun X(t: Long) = (size.width * (t - t0) / maxOf(1L, t1 - t0)).toFloat()
        fun Y(a: Double) = (size.height * (1 - (a - lo) / (hi - lo))).toFloat()
        val p = Path().apply { pts.forEachIndexed { i, q -> if (i == 0) moveTo(X(q.t), Y(q.alt!!)) else lineTo(X(q.t), Y(q.alt!!)) } }
        drawPath(Path().apply { addPath(p); lineTo(size.width, size.height); lineTo(0f, size.height); close() }, Brush.verticalGradient(listOf(Color(0x472F6FD6), Color(0x002F6FD6))))
        drawPath(p, Navy, style = Stroke(5f))
        target?.let { drawLine(G, Offset(0f, Y(it.toDouble())), Offset(size.width, Y(it.toDouble())), 3f, pathEffect = PathEffect.dashPathEffect(floatArrayOf(12f, 8f))) }
    }
    Mu(nights.takeLast(3).joinToString("   ") { "${it.date.drop(5)}: ${km(it.sleepAltM)} m" } + (target?.let { "   target ${km(it)} m" } ?: ""), 10)
}

// ---------- ① Plan ----------
@Composable
private fun PlanScreen(app: AtgApp, demo: Boolean, go: (String) -> Unit) {
    val trek = app.trek; val s = trek.state; val p = s.plan; val scope = rememberCoroutineScope(); val ctx = LocalContext.current
    Mu("Pick a trip, type the days by hand, or let AI fill them. Never blocks Today.")
    val kind = p?.kind ?: "A"
    Row(Modifier.padding(vertical = 6.dp)) { trek.routes.kinds.forEach { (k, v) -> T(v.first, 11, FontWeight.ExtraBold, if (k == kind) Ink else Mut, Modifier.weight(1f).clip(RoundedCornerShape(11.dp)).background(if (k == kind) Color.White else Color(0xFFEEF1F6)).clickable { trek.pickRoute(v.third.first()) }.padding(8.dp), TextAlign.Center) } }
    Row(Modifier.horizontalScroll(rememberScrollState())) { trek.routes.kinds[kind]!!.third.forEach { n -> T(n, 12, FontWeight.ExtraBold, if (p?.route == n) Color.White else Ink, Modifier.padding(end = 5.dp).clip(RoundedCornerShape(50)).background(if (p?.route == n) Navy else Color.White).clickable { trek.pickRoute(n) }.padding(horizontal = 11.dp, vertical = 6.dp)) } }
    Mu(trek.routes.kinds[kind]!!.second + (p?.let { " Start: ${it.startPlace}, ${km(it.startAltM)} m." } ?: ""), 11)
    if (p != null) {
        val w = planWarnings(p.days, p.startAltM, trek.rules)
        var sd by remember(p.startDate) { mutableStateOf(p.startDate ?: "") }
        CardBox { PlanChart(p, w); Field(sd, "First night (YYYY-MM-DD)") { v -> sd = v; if (v.isEmpty() || Regex("\\d{4}-\\d{2}-\\d{2}").matches(v)) trek.setPlan(p.copy(startDate = v.ifEmpty { null }, editedAt = trek.now())) } }
        CardBox { p.days.forEachIndexed { i, d ->
            Row(verticalAlignment = Alignment.CenterVertically) { T("D${i + 1}", 11, FontWeight.ExtraBold, Mut, Modifier.width(26.dp))
                Field(d.place, "place", Modifier.weight(1f)) { trek.editDay(i, d.copy(place = it)) }; Spacer(Modifier.width(4.dp))
                Field(d.altM?.toString() ?: "", "m", Modifier.width(76.dp)) { trek.editDay(i, d.copy(altM = it.toIntOrNull())) }
                Column { T("+rest", 11, FontWeight.ExtraBold, Mut, Modifier.clickable { trek.addRest(i) }.padding(4.dp)); T("remove", 10, c = Mut, m = Modifier.clickable { trek.delDay(i) }.padding(4.dp)) } }
            w[i]?.let { x -> T(x.msg, 11, c = if (x.lvl == "r") R else if (x.lvl == "a") Color(0xFFB86E00) else Mut) } }
            SmallBtn("+ add day", ghost = true) { trek.setPlan(p.copy(days = p.days + PlanDay("", null), editedAt = trek.now())) } }
    }
    var text by remember { mutableStateOf("Dingboche tomorrow, rest there, then Thukla camp and Lobuche, then Gorak Shep") }
    var busy by remember { mutableStateOf(false) }; var msg by remember { mutableStateOf("") }
    CardBox { Hd("Fill from text", "optional · paste, type or say the trip", if (trek.isOnline()) Cloud else G) { Badge(if (trek.isOnline()) "cloud" else "device", demo) }
        OutlinedTextField(text, { text = it }, Modifier.fillMaxWidth(), minLines = 2)
        SmallBtn(if (busy) "Filling…" else "Fill the days", enabled = !busy) { busy = true; scope.launch { val (ok, src) = trek.fillPlan(text); busy = false
            msg = if (ok) "${if (src == "cloud") "Cloud AI" else "On-device AI"} filled the days. Unknown places stay blank: type the altitude." else "No signal and no on-device AI here: pick a route or type the days." } }
        if (msg.isNotEmpty()) Mu(msg); Mu("AI only fills the table; you can edit everything; the rules are code.") }
    // people (stored on this phone only)
    var name by remember { mutableStateOf("") }; var age by remember { mutableStateOf("") }; var es by remember { mutableStateOf(false) }; var meds by remember { mutableStateOf("") }; var own by remember { mutableStateOf(false) }
    CardBox { Hd("Who's going · ${s.people.size}", "stays on this phone (names, medicines)", R)
        s.people.forEach { x -> Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 3.dp)) { Avatar(x, trek.latest(x.id)?.verdict, 24.dp); Spacer(Modifier.width(6.dp))
            Mu("${x.name}${x.age?.let { ", $it" } ?: ""} · ${if (x.lang == "es") "Spanish" else "English"}${if (x.meds.isNotBlank()) " · ${x.meds}" else ""} · ${when (x.device) { "this" -> "this phone"; "companion" -> "own phone"; else -> "no phone" }}"); Spacer(Modifier.weight(1f)); T("✕", 14, c = Mut, m = Modifier.clickable { trek.removePerson(x.id) }.padding(6.dp)) } }
        Row { Field(name, "Name", Modifier.weight(1f)) { name = it }; Spacer(Modifier.width(6.dp)); Field(age, "Age", Modifier.width(80.dp)) { age = it.filter(Char::isDigit) } }
        Field(meds, "Medicines (optional, never leaves this phone)") { meds = it }
        Row(verticalAlignment = Alignment.CenterVertically) { Checkbox(es, { es = it }); Mu("asks in Spanish"); Checkbox(own, { own = it }); Mu("has own phone") }
        SmallBtn("+ Add person", enabled = name.isNotBlank()) { trek.addPerson(name.trim(), age.toIntOrNull(), if (es) "es" else "en", meds.trim(), if (own) "companion" else "none"); name = ""; age = ""; meds = "" } }
    CardBox { Hd("Oxygen cylinders", "for the oxygen planner (optional)", Color(0xFF1D8A84))
        s.oxygen.cylinders.forEachIndexed { i, c -> Mu("Cyl ${i + 1}: ${c.litres} L at ${c.startBar.toInt()} bar") }
        SmallBtn("+ 4 L / 300 bar cylinder", ghost = true) { trek.setCylinders(s.oxygen.cylinders + Cylinder(4.0, 300.0)) }
        if (s.oxygen.cylinders.isNotEmpty()) SmallBtn("remove last", ghost = true) { trek.setCylinders(s.oxygen.cylinders.dropLast(1)) }
        Mu("The app only does the arithmetic. The flow is set by the guide or a doctor.") }
    CardBox { Hd("Ready for offline", "download on Wi-Fi, before you go", if (trek.deviceStatus == "available") G else Mut)
        Mu("Places: ${if (p != null) "saved" else "pick a route"} · Gemini Nano: ${trek.deviceStatus} · Tap form: always")
        if (trek.deviceStatus == "downloadable") SmallBtn("Download Gemini Nano") { (trek.adapters.inference as? FirebaseAiLogicInference)?.let { inf -> scope.launch { runCatching { inf.download().collect { } }; trek.checkDevice() } } }
        if (trek.deviceStatus == "unavailable") Mu("No Nano on this phone (needs Pixel 10/11 or Galaxy S26+). Checks use the 4-question tap form: same score, never a silent cloud call.") }
    if (demo) CardBox(Color(0xFFFFF5D6)) { Hd("Demo trip (synthetic)", "no trek nearby? load a replayed track", Color(0xFFA46B00))
        Mu("Dawa (guide), Sofia (58, Spanish) and Tom (26) on the Everest Base Camp trek: 3 days of GPS track, today Tengboche → Dingboche (+543 m), morning checks done.")
        SmallBtn("Load Dawa's group") { Demo.load(trek); go("today") }; SmallBtn("Erase this phone", ghost = true) { trek.reset() } }
}

@Composable private fun PlanChart(p: Plan, w: List<Warn?>) {
    val alts = listOf(p.startAltM) + p.days.map { it.altM ?: 0 }; val known = alts.filter { it > 0 }; if (known.isEmpty()) return
    val lo = (known.min() / 1000) * 1000f; val hi = ((known.max() + 500) / 1000 + 1) * 1000f
    Canvas(Modifier.fillMaxWidth().height(120.dp)) {
        fun X(i: Int) = size.width * i / maxOf(1, alts.size - 1)
        fun Y(a: Int) = size.height * (1 - (a - lo) / (hi - lo))
        if (3000 in lo.toInt()..hi.toInt()) drawRect(Color(0xFFFFF6E6), Offset(0f, 0f), androidx.compose.ui.geometry.Size(size.width, Y(3000)))
        val path = Path(); var first = true
        alts.forEachIndexed { i, a -> if (a > 0 && (i == 0 || !p.days[i - 1].visit)) { if (first) path.moveTo(X(i), Y(a)) else path.lineTo(X(i), Y(a)); first = false } }
        drawPath(path, Navy, style = Stroke(5f))
        alts.forEachIndexed { i, a -> val wi = if (i > 0) w[i - 1] else null
            val c = when { i == 0 -> Color(0xFF8A93A8); p.days[i - 1].visit -> Color(0xFF8B6CF0); wi?.lvl == "r" -> R; wi?.lvl == "a" -> A; p.days[i - 1].place.contains("rest", true) -> Cloud; else -> G }
            drawCircle(if (a > 0) c else Color.White, if (wi != null && wi.lvl != "i") 13f else 10f, Offset(X(i), if (a > 0) Y(a) else size.height)) }
    }
    Mu("● OK  ● watch (amber)  ● breaks a rule (red)  ● rest day (blue) · above 3,000 m: sleep max +500 m per night", 10)
}

// ---------- ③ Check ----------
@Composable
private fun CheckScreen(trek: TrekApp, personId: String, demo: Boolean, done: (String) -> Unit) {
    val p = trek.state.people.firstOrNull { it.id == personId } ?: return
    val scope = rememberCoroutineScope(); val lang = p.lang; val last = trek.lastCheck(p.id)
    var text by remember { mutableStateOf("") }; var said by remember { mutableStateOf<String?>(null) }; var busy by remember { mutableStateOf(false) }
    var w by remember { mutableStateOf<WordsResult?>(null) }; var x by remember { mutableStateOf<Scores?>(null) }; var follow by remember { mutableStateOf<Pair<String, String>?>(null) }
    var gait by remember { mutableStateOf<String?>(null) }; var spo2 by remember { mutableStateOf("") }; var note by remember { mutableStateOf("") }
    var bpm by remember { mutableStateOf<Int?>(null) }; var counting by remember { mutableStateOf(false) }; var breaths by remember { mutableIntStateOf(0) }; var left by remember { mutableIntStateOf(0) }
    val inPerson = dueNow(trek).firstOrNull { it.kind == "in_person" && it.person?.id == p.id }
    val speech = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { r -> r.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.let { text = it } }
    fun finish(wr: WordsResult, sc: Scores, withTests: Boolean) { busy = true; scope.launch {
        val rec = trek.finish(p.id, wr, sc, if (withTests) Tests(gait, bpm, emptyList(), spo2.toIntOrNull()?.takeIf { it in 50..100 }) else null, said ?: "")
        done(rec.id) } }
    fun hear(t0: String) { val t = t0.trim(); if (t.isEmpty()) return
        if (trek.isMedQ(t)) { trek.askMedicine(t, lang); text = ""; note = if (lang == "es") "Pregunta a un médico o a tu guía primero. Lo buscaré bien cuando haya señal." else "Ask a doctor or your guide first. I'll look it up properly when there's signal."; return }
        busy = true; said = t; scope.launch { val r = trek.words(p.id, t, lang); w = r; busy = false
            if (r.codeFlags.isNotEmpty()) { finish(r, Scores.ZERO, false); return@launch }
            x = r.scores ?: Scores.ZERO; follow = r.followup; if (r.needForm) note = "No on-device AI for these words: tap each symptom (same score, no AI)." } }
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(bottom = 8.dp)) { Avatar(p, trek.latest(p.id)?.verdict, 46.dp); Spacer(Modifier.width(10.dp))
        Column { T("${p.name}${p.age?.let { ", $it" } ?: ""}", 20, FontWeight.Black); Row(verticalAlignment = Alignment.CenterVertically) { Mu(if (lang == "es") "speaks Spanish · history" else "English · history"); Spark(trek.checksOf(p.id).reversed().map { it.total }) } } }
    inPerson?.let { Box2(it.why, A2, Color(0xFF6E4300)) }
    if (note.isNotEmpty()) Box2(note, Cloud2, Color(0xFF1F3F78))
    if (said == null) {
        Row(verticalAlignment = Alignment.Top) { Mascot(40.dp); Spacer(Modifier.width(8.dp))
            Column(Modifier.clip(RoundedCornerShape(4.dp, 18.dp, 18.dp, 18.dp)).background(Color.White).padding(10.dp)) { Badge("code", demo); T("“${opener(last, lang)}”", 15, FontWeight.Bold); if (lang == "es") Mu(opener(last, "en")) } }
        Btn("Speak (on this device)", Navy) { speech.launch(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, if (lang == "es") "es-ES" else "en-US").putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)) }
        OutlinedTextField(text, { text = it }, Modifier.fillMaxWidth(), placeholder = { Text(if (lang == "es") "Sus palabras…" else "Their words…") }, minLines = 2)
        Btn(if (busy) "Reading…" else "Read their words", enabled = !busy && text.isNotBlank()) { hear(text) }
        if (demo) { Mu("Demo: tap what they say"); (if (lang == "es") listOf("Solo cansada, un poco de dolor de cabeza", "Peor dolor de cabeza, vomité, me siento mareada", "¿Puedo tomar ibuprofeno con mis pastillas de la presión?")
            else listOf("Feel great, a bit tired from the climb", "Not great", "Bad headache and I am really wrecked", "I can't catch my breath even sitting down")).forEach { s ->
            T("“$s”", 13, m = Modifier.fillMaxWidth().padding(vertical = 3.dp).clip(RoundedCornerShape(16.dp)).background(Color.White).clickable { text = s; hear(s) }.padding(10.dp)) } }
        SmallBtn("No voice / no Nano? 4-question tap form", ghost = true) { said = if (lang == "es") "(formulario, sin IA)" else "(tap form, no AI)"; x = Scores.ZERO; w = WordsResult(emptyList(), null, emptyList(), "form", null, true, false, 0) }
        return
    }
    T("“$said”", 14, c = Color.White, m = Modifier.fillMaxWidth().padding(start = 30.dp, bottom = 8.dp).clip(RoundedCornerShape(18.dp, 18.dp, 4.dp, 18.dp)).background(Navy).padding(10.dp))
    val sc = x; val wr = w
    if (sc == null || wr == null) { Mu("Reading on this device…"); return }
    follow?.let { (sym, q) -> T(q, 15, FontWeight.Bold); Row { (0..3).forEach { n -> SmallBtn("$n", ghost = true) { x = when (sym) { "gi" -> sc.copy(gi = n); "fatigue" -> sc.copy(fatigue = n); "dizziness" -> sc.copy(dizziness = n); else -> sc.copy(headache = n) }; follow = null } } }; Mu("0 none · 1 mild · 2 moderate · 3 severe"); return }
    CardBox { Hd(if (wr.source == "form") "Tap each symptom" else "What I heard", "0 none → 3 severe · tap to fix", if (wr.source == "form") Code else G) { Badge(wr.source, demo) }
        val items = listOf("Headache" to sc.headache, "Nausea / vomit" to sc.gi, "Fatigue" to sc.fatigue, "Dizziness" to sc.dizziness)
        val was = last?.scores?.let { listOf(it.headache, it.gi, it.fatigue, it.dizziness) }
        items.chunked(2).forEachIndexed { r, row -> Row { row.forEachIndexed { c, (l, v) -> val idx = r * 2 + c
            Column(Modifier.weight(1f).padding(3.dp).clip(RoundedCornerShape(14.dp)).background(Bg).clickable { x = when (idx) { 0 -> sc.copy(headache = (v + 1) % 4); 1 -> sc.copy(gi = (v + 1) % 4); 2 -> sc.copy(fatigue = (v + 1) % 4); else -> sc.copy(dizziness = (v + 1) % 4) } }.padding(9.dp)) {
                Row { T(l, 12, FontWeight.Bold, m = Modifier.weight(1f)); T("$v", 15, FontWeight.Black) }
                Row(Modifier.padding(top = 4.dp)) { (1..3).forEach { n -> Box(Modifier.weight(1f).padding(end = 3.dp).height(6.dp).clip(RoundedCornerShape(3.dp)).background(if (v >= n) (if (v == 3) R else if (v == 2) A else Navy) else Color(0xFFDFE5EE))) } }
                was?.get(idx)?.takeIf { it != v }?.let { T(if (v > it) "↑ was $it" else "↓ was $it", 10, FontWeight.ExtraBold, if (v > it) R else G) } } } } } }
    val tests = needTests(sc, wr.hints, emptyList(), trek.rules) || inPerson != null
    if (tests) {
        CardBox { Hd("Heel-to-toe walk", "a few steps on a line, then turn around", R)
            Row { listOf("ok" to "Steady", "wobbly" to "Wobbly", "cannot" to "Can't").forEach { (k, l) -> Btn(l, if (gait == k) (if (k == "ok") G else if (k == "wobbly") A else R) else Color(0xFFB8C0CE), m = Modifier.weight(1f).padding(horizontal = 2.dp)) { gait = k } } }
            Mu("Compare with how they walked at home. Wobbly or can't = brain-swelling warning sign (UIAA).")
            if (!counting && left == 0) SmallBtn(bpm?.let { "Breath count: $it/min (again)" } ?: "+ 30-second breath count", ghost = true) { breaths = 0; left = 30; counting = true }
            if (counting) { LaunchedEffect(Unit) { while (left > 0) { delay(1000); left-- }; counting = false; bpm = breaths * 2; left = 0 }
                Btn("Tap each breath · $breaths  ($left s)", Navy) { breaths++ } }
            Field(spo2, "SpO₂ % (optional, trend only)") { spo2 = it.filter(Char::isDigit).take(3) } }
        Btn(if (busy) "…" else "See result", enabled = !busy && gait != null) { finish(wr, sc, true) }
    } else Btn(if (busy) "…" else "See result", enabled = !busy) { finish(wr, sc, false) }
}

// ---------- ④ Result ----------
@Composable
private fun ResultScreen(trek: TrekApp, id: String, demo: Boolean, voice: Voice, go: (String) -> Unit) {
    val c = trek.state.checks.firstOrNull { it.id == id } ?: return; val p = trek.state.people.firstOrNull { it.id == c.personId } ?: return
    val ctx = LocalContext.current
    LaunchedEffect(id) { if (c.verdict == "no_higher") Notify.scheduleRecheck(ctx, p.id, p.name, c.at + ((trek.rules.recheckHours["no_higher"] ?: 4.0) * 3_600_000).toLong()) }
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(Brush.verticalGradient(when (c.verdict) { "ok" -> listOf(Color(0xFF2BB673), Color(0xFF1B8A54)); "no_higher" -> listOf(Color(0xFFF3A83A), Color(0xFFD97E05)); else -> listOf(Color(0xFFE5503F), Color(0xFFB8271D)) })).padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Mascot(80.dp); T(VERDICT[c.verdict]!!, 28, FontWeight.Black, Color.White)
        T(when (c.verdict) { "ok" -> "Keep drinking. Check again this evening, or any time someone feels worse."; "no_higher" -> "Rest here, drink, no alcohol. Re-check in 4 h: alarm set, even at night."; else -> "Don't wait for morning. Don't let ${p.name} go alone." }, 14, c = Color.White, align = TextAlign.Center)
        T("${p.name} · score ${c.total}/12", 12, FontWeight.ExtraBold, Color.White, Modifier.padding(top = 8.dp).clip(RoundedCornerShape(50)).background(Color(0x30FFFFFF)).padding(horizontal = 9.dp, vertical = 4.dp)) }
    val evac = trek.state.jobs.firstOrNull { it.id == "e" + c.id }
    CardBox { T(when (c.verdict) { "no_higher" -> "Alarm set · re-check ${p.nextCheckAt?.let { hhmm(it) } ?: "in 4 h"}"; "go_down" -> "Evacuation request ${if (evac == null || evac.state == "sent") "sent" else "queued: sends by itself at the first signal, before anything else"}"; else -> "Next check: this evening" }, 14, FontWeight.Bold) }
    CardBox { Hd("Why", "fixed medical rules, not AI", Code); c.ruleIds.forEach { T(trek.rules.ruleText[it] ?: it, 13, m = Modifier.padding(vertical = 3.dp).fillMaxWidth().background(Bg).padding(8.dp)) }
        c.tests?.let { t -> t.gait?.let { Mu("Heel-to-toe walk: ${if (it == "ok") "steady" else it}${t.breathsPerMin?.let { b -> " · breathing $b/min" } ?: ""}${t.spo2?.let { o -> " · SpO₂ $o% (trend only)" } ?: ""}") } } }
    CardBox { Hd("History", "score at each check · altitude", Color(0xFF3D5A73)) { Badge("code", demo) }
        Row(verticalAlignment = Alignment.Bottom, modifier = Modifier.height(90.dp)) { trek.checksOf(p.id).reversed().takeLast(8).forEach { h -> Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
            T("${h.total}", 13, FontWeight.Bold); Box(Modifier.width(26.dp).height((6 + h.total * 4.5).dp).clip(RoundedCornerShape(7.dp, 7.dp, 3.dp, 3.dp)).background(if (h.total >= 10) R else if (h.total >= 3) A else G)); Mu(hhmm(h.at), 10) } } }
        trek.state.reviews[p.id]?.let { Box2("Cloud AI trip review: $it  (insight only: the rules decide)", Cloud2, Color(0xFF1F3F78)) } }
    CardBox { Hd("In plain words", "for ${p.name}${if (p.lang == "es") ", in Spanish" else ""}", if (c.explain.source == "device") G else Code) { Badge(c.explain.source, demo) }
        T("${c.explain.title}. ${c.explain.body}", 15); SmallBtn("Read aloud", ghost = true) { voice.say("${c.explain.title}. ${c.explain.body}", p.lang) }
        if (p.lang == "es") Templates.get(c.verdict, "en").let { (t, b) -> Mu("For the guide, in English: $t. $b") } }
    if (c.verdict == "go_down") Btn("Start going down", R) { if (trek.state.descent == null) trek.startDescent(p.id); go("down") } else Btn("Done, back to Today") { go("today") }
    Mu("Decision support from published guidelines (Lake Louise 2018, WMS 2024). A doctor or guide decides.")
}

// ---------- ⑤ Going down ----------
@Composable
private fun DownScreen(trek: TrekApp, demo: Boolean) {
    val s = trek.state; val d = s.descent
    if (d == null) { CardBox { Hd("Not going down", "this lights up only after a red result", Mut) }; return }
    val scope = rememberCoroutineScope(); val ctx = LocalContext.current
    val p = s.people.firstOrNull { it.id == d.personId }; val n = p?.name ?: "them"; val pr = trek.progress()!!; val f = trek.facts(); val ox = trek.oxy()
    val eta = d.etaMin?.let { (it * (1 - pr.pct / 100.0)).toInt() }; val fl = minutesToFirstLight(trek.now()); val ow = ox?.let { oxygenWarnings(it, eta, fl) } ?: emptyList()
    var walking by remember { mutableStateOf(false) }; var noteT by remember { mutableStateOf("") }; var flow by remember { mutableStateOf(s.oxygen.flowLpm?.toString() ?: "") }
    var gauge by remember { mutableStateOf("") }; var temp by remember { mutableStateOf("") }; var dialog by remember { mutableStateOf<Pair<String, String>?>(null) }
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(Brush.verticalGradient(listOf(Color(0xFFE5503F), Color(0xFFA8231A)))).padding(14.dp)) {
        T("With $n · don't go alone", 15, FontWeight.Bold, Color.White)
        Row(verticalAlignment = Alignment.Bottom) { T("${km(pr.cur)} m", 30, FontWeight.Black, Color.White); T("  → ${km(d.targetAltM)} m${d.targetName?.let { ", where $n slept well ($it)" } ?: ""}", 13, c = Color(0xDDFFFFFF)) }
        LinearProgressIndicator(progress = { pr.pct / 100f }, Modifier.fillMaxWidth().padding(vertical = 8.dp).height(12.dp).clip(RoundedCornerShape(50)), color = Color.White, trackColor = Color(0x40FFFFFF))
        T(if (pr.arrived) "Reached the target altitude. Keep watching; re-check in 1 h." else "−${pr.done} of −${pr.need} m${eta?.let { " · ETA ~${hm(it)} (your own track)" } ?: ""} · re-check ${if (d.nextAt > trek.now()) "in ${hm((d.nextAt - trek.now()) / 60_000)}" else "now"}", 12, c = Color.White)
        if (d.nextAt <= trek.now() && !pr.arrived) Row { listOf("better" to G, "same" to A, "worse" to Color(0xFF7A1D16)).forEach { (k, col) -> SmallBtn(k.replaceFirstChar(Char::uppercase), col) { trek.descentRecheck(k) } } }
        if (demo && !pr.arrived) Btn(if (walking) "walking down…" else "Walk down (demo: replays your track)", Color.White, enabled = !walking, fg = R) { walking = true; scope.launch { Demo.walkDown(trek); walking = false } }
        if (pr.arrived) Btn("End going-down mode", Color.White, fg = R) { trek.endDescent() }
    }
    CardBox { Hd("The way down", "the way you came up, reversed", R); TrackMap(trek, true); AltProfile(s.trail, f.nights, d.targetAltM) }
    CardBox { Hd("Oxygen", "approximate · fixed maths", Color(0xFF1D8A84)) { Badge("code", demo) }
        if (s.oxygen.cylinders.isEmpty()) Mu("No cylinders listed. Add them in Plan.")
        s.oxygen.cylinders.forEachIndexed { i, c -> val b = ox?.per?.get(i)?.bar ?: c.startBar.toInt()
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 3.dp)) { T("Cyl ${i + 1}${if (s.oxygen.inUse == i) " •" else ""}", 12, FontWeight.Bold, m = Modifier.width(56.dp))
                LinearProgressIndicator(progress = { (b / 300f).coerceIn(0f, 1f) }, Modifier.weight(1f).height(10.dp).clip(RoundedCornerShape(5.dp)), color = Color(0xFF2AA39B), trackColor = Color(0xFFE8EDF3))
                T("  $b bar  ${ox?.per?.get(i)?.minutes?.let { hm(it) } ?: "—"}", 12, FontWeight.Bold) } }
        Row(verticalAlignment = Alignment.CenterVertically) { Mu("Flow, set by the guide/doctor (L/min):"); Spacer(Modifier.width(6.dp)); Field(flow, "L/min", Modifier.width(90.dp)) { flow = it; trek.setFlow(it.toDoubleOrNull()) } }
        if (s.oxygen.cylinders.isNotEmpty() && s.oxygen.inUse == null) SmallBtn("Start cylinder 1", enabled = s.oxygen.flowLpm != null) { trek.startCylinder(0) }
        if (s.oxygen.inUse != null && ox != null) {
            T("Total left  ${hm(ox.totalMin)}", 22, FontWeight.Black)
            Row(verticalAlignment = Alignment.CenterVertically) { Field(gauge, "gauge bar", Modifier.width(110.dp)) { gauge = it }; Spacer(Modifier.width(4.dp)); Field(temp, "°C", Modifier.width(80.dp)) { temp = it }
                SmallBtn("Log gauge", ghost = true, enabled = (gauge.toDoubleOrNull() ?: 0.0) > 0) { trek.logGauge(gauge.toDouble(), temp.toDoubleOrNull() ?: 15.0); gauge = "" } }
            Mu(ox.measured?.let { "Based on $n's own gauge readings (${it.second}) → really ${"%.1f".format(it.first)} L/min" } ?: "Based on the set flow (${ox.setLpm} L/min). Log the gauge twice to use the real use.")
            if ("short_descent" in ow) Box2("May not last the way down: keep going, check the spare.", R2, Color(0xFF7A1D16))
            if ("short_night" in ow) Box2("Not enough oxygen for the night at this flow.", A2, Color(0xFF6E4300))
            if ("leak" in ow) Box2("Using more than the set ${ox.setLpm} L/min: check mask fit, tubing and regulator for leaks.", A2, Color(0xFF6E4300))
            if ("last_cylinder" in ow) Box2("Last cylinder.", A2, Color(0xFF6E4300))
            if (ow.isEmpty()) Box2("Enough for the way down${eta?.let { " (${hm(it)})" } ?: ""}${fl?.let { " and until first light (${hm(it)})" } ?: ""}", G2, G) }
        Mu("Oxygen buys time; going down is the treatment. The app never sets the flow.") }
    CardBox { Hd("Incident log", "talk: it becomes timed events", Color(0xFF8A3FC0)) { Badge("device", demo) }
        Row(verticalAlignment = Alignment.CenterVertically) { Field(noteT, "e.g. gave her oxygen, two litres, just now", Modifier.weight(1f)) { noteT = it }; SmallBtn("Add", enabled = noteT.isNotBlank()) { val t = noteT; noteT = ""; scope.launch { trek.incidentNote(t) } } }
        if (demo) listOf("Gave her oxygen, two litres, just now", "She vomited again but she's walking with help", "Gave her the dexamethasone the doctor prescribed").forEach { t -> T("“$t”", 13, m = Modifier.fillMaxWidth().padding(vertical = 3.dp).clip(RoundedCornerShape(14.dp)).background(Bg).clickable { scope.launch { trek.incidentNote(t) } }.padding(9.dp)) }
        s.events.filter { it.personId == d.personId || it.personId == null }.forEach { e -> Row(Modifier.padding(vertical = 3.dp)) { T(hhmm(e.at), 12, FontWeight.Bold, Navy, Modifier.width(48.dp)); T("${e.type} · ${e.detail}", 12) } }
        SmallBtn("Handover card for clinic / helicopter crew", ghost = true) { scope.launch { val (t, b, _) = trek.handover(d.personId); dialog = t to b } } }
    val c = trek.latest(d.personId); val sms = if (c != null && p != null) trek.evacSms(c, p) else ""
    val evac = c?.let { cc -> s.jobs.firstOrNull { it.id == "e" + cc.id } }; val sent = evac == null || evac.state == "sent"
    CardBox { Hd("Evacuation request", "SMS-size message (LLS = Lake Louise score)", R)
        T(sms, 11, c = Color(0xFF9FE8B0), m = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Color(0xFF101624)).padding(9.dp))
        T("${if (sent) "✓" else "✕"} Data / lodge Wi-Fi ${if (sent) "— sent" else "— waiting, sends by itself"}", 13, m = Modifier.padding(top = 6.dp))
        T("– SMS (you tap send; works with 1 bar)", 13, FontWeight.Bold, Cloud, Modifier.clickable { ctx.startActivity(Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:")).putExtra("sms_body", sms)) }.padding(vertical = 3.dp))
        T("✕ Satellite SOS: not confirmed in Nepal; share to inReach if you carry one", 13)
        T(if (trek.isOnline()) "Signal here now: the outbox is sending." else f.signal?.let { "Nearest signal: ${it.name ?: "a spot on your track"}${if (it.downMin >= 5) ", ~${hm(it.downMin)} away on your track" else ", just behind you"} · data worked there ${hhmm(it.at)}" } ?: "No signal spot measured on this trip yet.", 13, FontWeight.Bold)
        SmallBtn("Big-text card for a porter / lodge phone", ghost = true) { dialog = "EVACUATION" to "${p?.name ?: ""}${p?.age?.let { ", $it" } ?: ""} · Altitude illness${c?.flags?.takeIf { it.isNotEmpty() }?.let { " (${it.joinToString()})" } ?: ""}\nNear ${trek.placeHere() ?: "?"} ${km(pr.cur)} m\nGroup ${s.groupCode}\n\n$sms" } }
    dialog?.let { (t, b) -> AlertDialog(onDismissRequest = { dialog = null }, confirmButton = { TextButton({ dialog = null }) { Text("Close") } }, title = { Text(t, fontWeight = FontWeight.Black) }, text = { Text(b, fontSize = if (t == "EVACUATION") 20.sp else 14.sp) }) }
}

// ---------- ⑥ Pair ----------
@Composable
private fun PairScreen(trek: TrekApp) {
    val s = trek.state; val ctx = LocalContext.current; val scope = rememberCoroutineScope()
    val waiting = s.jobs.count { it.state != "sent" }
    val follow = "https://thinairbuddy.web.app/#/follow/${s.tripId}"
    CardBox { Hd("How it connects", "no account, no internet needed on the trail", Cloud)
        T("Own phones ──QR, offline──▶ This phone ──${if (trek.isOnline()) "signal" else "needs signal"}──▶ Family + agency (${s.followerLangs.size} language${if (s.followerLangs.size == 1) "" else "s"})", 12, FontWeight.Bold)
        Mu(if (waiting > 0) "$waiting update${if (waiting > 1) "s" else ""} waiting: sends by itself at the next signal." else s.lastSync?.let { "All sent. Last at ${hhmm(it)}${s.lastSyncPlace?.let { pl -> ", $pl" } ?: ""}." } ?: "Nothing to send yet.") }
    T("YOUR GROUP · ${s.people.size}", 11, FontWeight.ExtraBold, Mut, Modifier.padding(vertical = 6.dp))
    s.people.forEach { p -> val c = trek.latest(p.id); Row(Modifier.fillMaxWidth().padding(vertical = 3.dp).clip(RoundedCornerShape(16.dp)).background(Color.White).padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
        Avatar(p, c?.verdict, 32.dp); Spacer(Modifier.width(8.dp)); Column(Modifier.weight(1f)) { T(p.name, 15, FontWeight.Bold); Mu("${when (p.device) { "this" -> "this phone · leader"; "companion" -> if (p.paired) "own phone · paired" else "own phone · not paired"; else -> "no phone · you check them" }} · ${c?.let { "${if (it.by == "companion") "self-check" else "last check"} ${hhmm(it.at)} · ${it.total}/12" } ?: "no check yet"}") } } }
    var paste by remember { mutableStateOf("") }; var msg by remember { mutableStateOf("") }
    CardBox { Hd("Follow this trip", "family or agency scan once · read-only website", Cloud)
        Image(qrBitmap(follow).asImageBitmap(), "follow QR", Modifier.size(200.dp).align(Alignment.CenterHorizontally))
        Mu(follow); SmallBtn("Share the link") { ctx.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, follow), "Follow link")) } }
    CardBox { Hd("Receive a self-check", "a companion phone shows a TAB1|R|… code", Color(0xFF1F9D61))
        OutlinedTextField(paste, { paste = it }, Modifier.fillMaxWidth(), placeholder = { Text("paste or type the code") })
        SmallBtn("Use this code", enabled = paste.isNotBlank()) { scope.launch { msg = receiveResult(trek, paste.trim()); paste = "" } }
        if (msg.isNotEmpty()) Mu(msg) }
    CardBox { Row(verticalAlignment = Alignment.CenterVertically) { Checkbox(s.shareNames, { trek.setShareNames(it) }); Column { T("Show first names to followers", 14, FontWeight.Bold); Mu("Off: followers see person codes (P1, P2…).") } }
        Mu("Followers see scores, last position, evacuation requests. Never medicines, people's own words or the GPS trail.") }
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
    val a = trek.state.answers.firstOrNull { it.id == id } ?: return
    LaunchedEffect(id) { trek.markRead(id) }
    T("“${a.question}”", 14, c = Color.White, m = Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Navy).padding(10.dp))
    CardBox { Badge("cloud", trek.adapters.env == "demo"); T(a.caution, 14, FontWeight.Bold); T(a.answer, 14); if (a.sources.isNotEmpty()) Mu("Sources: " + a.sources.joinToString(" · ")); Mu("A headache at altitude can also be altitude sickness: do a check.") }
    Btn("OK") { go("today") }
}
