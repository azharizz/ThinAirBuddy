package org.altitudetrekguard.features

import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.*
import org.altitudetrekguard.adapters.Adapters
import org.altitudetrekguard.domain.*
import java.io.File
import java.time.Instant
import java.time.ZoneId

/** App controller (PRODUCT.md §6.9): Today is home, nothing blocks it. Mirrors web/src/features/app.ts.
 *  Names, medicines, own words, voice notes and the raw GPS trail live ONLY in this phone's state file;
 *  the outbox sends person codes, scores, rule ids, the last GPS point and code-assembled facts. */
class TrekApp(
    val adapters: Adapters, val rules: Rules, schemas: Map<String, JsonObject>, prompts: Map<String, String>, val routes: Routes,
    private val file: File?, val now: () -> Long = System::currentTimeMillis, val help: List<Pair<String, Geo>> = emptyList(),
) {
    var state: State = runCatching { stateOf(Json.parseToJsonElement(file!!.readText()).jsonObject) }.getOrDefault(State()); private set
    init { routes.forgetLearned(); state.places.forEach { (k, g) -> if (g.lat != null && g.lng != null) routes.learn(k, g.altM, g.lat, g.lng) } }
    var online: Boolean? = null; private set
    var deviceStatus = "unknown"; private set
    var pos: TrackPt? = null; private set
    val logs = mutableListOf<RunLog>()
    private val listeners = mutableListOf<() -> Unit>()
    /** Compose reads this in every screen: the screens get the same TrekApp instance, so they redraw because this changes. */
    private val ver = androidx.compose.runtime.mutableIntStateOf(0)
    val v: Int get() = ver.intValue
    private fun changed() { ver.intValue++; listeners.forEach { it() } }
    fun listen(f: () -> Unit) { listeners += f }
    private fun set(f: (State) -> State) {
        synchronized(this) { state = f(state) }
        file?.let { runCatching { it.writeText(state.toJson().toString()) } }
        changed()
    }
    fun replace(f: (State) -> State) = set(f)
    val router = InferenceRouter(adapters.inference, rules, schemas, prompts, { isOnline() }) { synchronized(logs) { logs += it; if (logs.size > 200) logs.removeAt(0) } }
    fun isOnline() = online == true && !state.forceOffline

    private fun hex(n: Int) = (java.util.UUID.randomUUID().toString() + java.util.UUID.randomUUID().toString()).replace("-", "").take(n)
    fun newId() = hex(16)
    init { if (state.tripId.isEmpty()) set { it.copy(tripId = "t-" + hex(20), groupCode = "TAB-" + hex(4).uppercase()) } }

    // ---------- derived (all code) ----------
    fun named(): List<Pair<String, Geo>> = state.plan?.days.orEmpty().filter { it.lat != null }.map { it.place.replace(Regex("\\s*\\(.*\\)"), "") to Geo(it.altM, it.lat, it.lng) }
    fun nameOf(p: TrackPt) = placeName(p.lat, p.lng, named(), routes)
    /** A stop of the plan within 1 km: arriving there counts after 15 min (elsewhere 60 min, e.g. a tea break). */
    fun atStop(p: TrackPt) = named().any { (_, g) -> haversineM(p.lat, p.lng, g.lat!!, g.lng!!) <= 1000 }
    fun facts() = trackFacts(state.trail, now(), ::nameOf, atStop = ::atStop)
    fun checksOf(pid: String) = state.checks.filter { it.personId == pid }.sortedByDescending { it.at }
    fun latest(pid: String) = checksOf(pid).firstOrNull()
    fun lastCheck(pid: String) = latest(pid)?.let { LastCheck(it.at, it.scores, it.total) }
    fun planTodayIndex(): Int? {
        val p = state.plan ?: return null
        planDayIndex(p, now())?.let { return it }
        val h = pos ?: state.trail.lastOrNull() ?: return null
        val n = nameOf(h) ?: return null
        return p.days.indexOfFirst { it.place.replace(Regex("\\s*\\(.*\\)"), "") == n }.takeIf { it >= 0 }
    }
    fun planToday() = planTodayIndex()?.let { state.plan!!.days[it] }
    fun altNow(): Int? = facts().curAltM ?: planToday()?.altM
    /** Where we are, from GPS: a known place within 2.5 km, else "near X" within 8 km; the plan only when there is no GPS at all. */
    fun placeHere(): String? { val h = pos ?: state.trail.lastOrNull() ?: return null /* no fix: never claim a place from the plan */
        return nameOf(h) ?: placeName(h.lat, h.lng, named(), routes, 8000.0)?.let { "near $it" } }
    /** A GPS fix must be near the trip (<= 50 km from a known trip place) to go into an evacuation message. */
    fun usablePos(): TrackPt? { val p = pos ?: return null; val pts = named(); return if (pts.isNotEmpty() && pts.minOf { haversineM(p.lat, p.lng, it.second.lat!!, it.second.lng!!) } <= 50_000) p else null }
    fun oxy() = oxygenPlan(state.oxygen, now())
    fun counts() = synchronized(logs) { logs.count { it.source == "device" } to logs.count { it.source == "cloud" } }

    // ---------- plan (F1, F3, F14) ----------
    fun setPlan(p: Plan?) { set { it.copy(plan = p, suggestion = null) }; queueTrip() }
    fun pickRoute(name: String) = setPlan(routes.plan(name, now(), state.plan?.startDate))
    fun editDay(i: Int, d: PlanDay, src: String = "manual") = state.plan?.let { p ->
        // A new place name gets its own position (and altitude, if still empty) from the offline list: never the old place's.
        val old = p.days.getOrNull(i)
        val fixed = if (old != null && old.place != d.place && d.lat == old.lat && d.lng == old.lng) routes.lookup(d.place).let { g -> d.copy(lat = g?.lat, lng = g?.lng, altM = if (d.altM == null && old.altM == null) g?.altM else d.altM) } else d
        setPlan(p.copy(days = p.days.mapIndexed { k, x -> if (k == i) fixed.copy(src = src) else x }, editedAt = now())) }

    // ---------- places anywhere in the world (Open-Meteo search + elevation grid); mirrors web/src/features/app.ts ----------
    private fun learn(name: String, altM: Int?, lat: Double, lng: Double) {
        routes.learn(name, altM, lat, lng)
        set { it.copy(places = it.places + (name.replace(Regex("\\s*\\(.*\\)"), "").trim().lowercase() to Geo(altM, lat, lng))) }
    }
    /** The point a search should be near: the closest earlier place with a position, else the start, else here. i = -1: the start. */
    fun nearFor(i: Int): Pair<Double, Double>? {
        val p = state.plan
        if (p != null && i >= 0) for (k in i - 1 downTo 0) { val d = p.days[k]; if (d.lat != null && d.lng != null) return d.lat to d.lng }
        p?.let { routes.lookup(it.startPlace) }?.let { g -> if (g.lat != null && g.lng != null) return g.lat to g.lng }
        if (p != null && i < 0) p.days.firstOrNull { it.lat != null && it.lng != null }?.let { return it.lat!! to it.lng!! }
        return pos?.let { it.lat to it.lng }
    }
    private val searchCache = java.util.concurrent.ConcurrentHashMap<String, List<org.altitudetrekguard.ports.GeoHit>>()
    /** Matches for a typed name, nearest to the trip first. Empty offline or on error. */
    suspend fun findPlaces(q: String, near: Pair<Double, Double>?): List<org.altitudetrekguard.ports.GeoHit> {
        val key = q.trim().lowercase(); val geo = adapters.geo
        if (key.length < 2 || geo == null || !isOnline()) return emptyList()
        val hits = searchCache[key] ?: runCatching { geo.search(q.trim(), "en") }.getOrNull()?.also { searchCache[key] = it } ?: return emptyList()
        return if (near == null) hits else hits.sortedBy { haversineM(it.lat, it.lng, near.first, near.second) }
    }
    /** The guide picked a match: name, position and altitude together (the altitude stays editable). i = -1: the start. */
    fun pickPlace(i: Int, h: org.altitudetrekguard.ports.GeoHit) {
        learn(h.name, h.altM, h.lat, h.lng)
        val p = state.plan ?: return
        if (i < 0) { setPlan(p.copy(startPlace = h.name, startAltM = h.altM ?: p.startAltM, editedAt = now())); return }
        val d = p.days[i]; val rest = if (Regex("\\(rest\\)", RegexOption.IGNORE_CASE).containsMatchIn(d.place)) " (rest)" else ""
        editDay(i, d.copy(place = h.name + rest, lat = h.lat, lng = h.lng, altM = h.altM ?: d.altM), "lookup")
    }
    /** A map pin: the position, plus the ground altitude there if the day has none yet (marked "from the map"). */
    suspend fun setDayPosition(i: Int, lat: Double, lng: Double): Int? {
        val d0 = state.plan?.days?.getOrNull(i) ?: return null
        editDay(i, d0.copy(lat = lat, lng = lng))
        val geo = adapters.geo
        if (d0.altM != null || geo == null || !isOnline()) return null
        val alt = runCatching { geo.elevation(listOf(lat to lng)).firstOrNull() }.getOrNull() ?: return null
        val d = state.plan?.days?.getOrNull(i)?.takeIf { it.lat == lat } ?: return null
        editDay(i, d.copy(altM = alt), "map")
        if (d.place.isNotBlank()) learn(d.place, alt, lat, lng)
        return alt
    }
    /** Days the offline list doesn't know: looked up online (nearest match to the day before, within 300 km). */
    private suspend fun lookUpUnknownDays(days: List<PlanDay>): List<PlanDay> {
        if (adapters.geo == null || !isOnline()) return days
        val out = mutableListOf<PlanDay>(); var near = nearFor(0)
        for (d in days) {
            var day = d; val prev = out.lastOrNull()
            if (Regex("\\(rest\\)", RegexOption.IGNORE_CASE).containsMatchIn(d.place) && prev?.lat != null) day = d.copy(lat = prev.lat, lng = prev.lng, altM = d.altM ?: prev.altM)
            else if (d.lat == null && d.place.isNotBlank()) {
                val h = findPlaces(d.place.replace(Regex("\\s*\\(.*\\)"), ""), near).firstOrNull()
                if (h != null && (near == null || haversineM(h.lat, h.lng, near.first, near.second) < 300_000)) { day = d.copy(lat = h.lat, lng = h.lng, altM = h.altM ?: d.altM); learn(h.name, h.altM, h.lat, h.lng) }
            }
            if (day.lat != null && day.lng != null) near = day.lat!! to day.lng!!
            out += day
        }
        return out
    }
    fun addRest(i: Int) = state.plan?.let { p -> setPlan(p.copy(days = addRestAfter(p.days, i), editedAt = now())) }
    fun delDay(i: Int) = state.plan?.let { p -> setPlan(p.copy(days = p.days.filterIndexed { k, _ -> k != i }, editedAt = now())) }
    /** AI fill: cloud with signal (PREFER_IN_CLOUD), Nano offline. AI only names places; altitudes come from the offline gazetteer. */
    /** A photo of the itinerary: cloud only (Gemini reads images). Same code half after: the gazetteer gives the altitudes. */
    suspend fun fillPlan(text: String, image: Pair<String, String>? = null): Pair<Boolean, String?> {
        val r = if (image != null) router.run("planPhoto", null, Extra(image = image)) else router.run("planFill", text)
        if (r.status != "ok" && r.status != "draft") return false to r.status
        val items = r.data!!["days"]!!.jsonArray.map { it.jsonObject }
        if (items.isEmpty()) return false to "empty"
        val src = if (r.source == "cloud") "ai_cloud" else "ai_device"
        val days = lookUpUnknownDays(routes.daysFromNames(items.map { (it.s("place") ?: "") to (it.b("rest") == true) }, src))
        val start = state.plan?.let { it.startPlace to it.startAltM } ?: ((placeHere() ?: "Start") to (altNow() ?: 1400))
        setPlan(Plan(state.plan?.kind ?: "A", null, start.first, start.second, days, state.plan?.startDate, now()))
        return true to r.source
    }
    fun applySuggestion(k: Int) {
        val sg = state.suggestion ?: return; val p = state.plan ?: return; val it = sg.items.getOrNull(k) ?: return
        var days = p.days
        if (it.action == "add_rest" && it.day < days.size) days = addRestAfter(days, it.day)
        if (it.action == "set_alt" && it.altM != null && it.day < days.size) days = days.mapIndexed { i, d -> if (i == it.day) d.copy(altM = it.altM, src = "ai_cloud") else d }
        val rest = sg.items.filterIndexed { i, _ -> i != k }
        set { s -> s.copy(plan = p.copy(days = days, editedAt = now()), recheckedAt = now() + 1, suggestion = if (rest.isEmpty()) null else sg.copy(items = rest)) }
        queueTrip()
    }
    fun dismissSuggestion() = set { it.copy(suggestion = null, recheckedAt = now() + 1) }

    // ---------- people ----------
    fun addPerson(name: String, age: Int?, lang: String, meds: String, device: String): String {
        val id = newId(); set { s -> s.copy(people = s.people + Person(id, "P${(s.people.maxOfOrNull { it.code.drop(1).toIntOrNull() ?: 0 } ?: 0) + 1}", name, age, lang, meds, "", device)) }; queueTrip(); return id
    }
    fun removePerson(id: String) = set { s -> s.copy(people = s.people.filter { it.id != id }) }

    // ---------- check (F2, F4) ----------
    private fun context(pid: String) = "${lastCheckText(lastCheck(pid))}; trip: ${factsText(facts())}"
    suspend fun words(pid: String, text: String, lang: String) = analyzeWords(text, lang, router, rules, context(pid))
    suspend fun finish(personId: String, w: WordsResult, scores: Scores?, tests: Tests?, text: String, at: Long = now()): CheckRec {
        val person = state.people.first { it.id == personId }
        val last = latest(personId)
        val o = finishCheck(scores, w.codeFlags, tests, last?.let { Prev(it.total, it.ams) }, person.lang, w.calls, w.source, router, rules, factsText(facts()))
        val alt = altNow(); val p = usablePos(); val f = facts()
        val okAlts = checksOf(personId).filter { it.verdict == "ok" && it.altM != null }.map { it.altM!! }
        val nightAlts = f.nights.map { it.sleepAltM }.reversed().ifEmpty { state.plan?.let { pl -> listOf(pl.startAltM) + pl.days.mapNotNull { it.altM } } ?: emptyList() }
        val rec = CheckRec(newId(), personId, at, alt, p?.lat, p?.lng, text, o.scores, tests, o.flags, o.d.verdict, o.d.ruleIds, o.d.total, o.d.ams, o.d.band, o.explain, o.calls, o.inferredBy,
            "group", if (o.d.verdict == "go_down" && alt != null) descentTarget(alt, okAlts, nightAlts, rules) else null,
            unscored = scores == null && o.d.verdict == "go_down")
        val hours = rules.recheckHours[o.d.verdict]
        set { s -> s.copy(checks = s.checks + rec, people = s.people.map { if (it.id == personId) it.copy(nextCheckAt = if (o.d.verdict == "no_higher" && hours != null) rec.at + (hours * 3_600_000).toLong() else null) else it }) }
        queueCheck(rec, person)
        return rec
    }
    fun evacSms(c: CheckRec, p: Person) = smsEncode(state.groupCode, p.code, c.verdict, if (c.unscored) null else c.total, c.flags, c.lat, c.lng, c.at, c.altM)
    fun queueCheck(rec: CheckRec, person: Person) {
        val tid = state.tripId; val name = if (state.shareNames) person.name.substringBefore(' ') else null
        val data = buildJsonObject {
            put("personCode", person.code); put("name", name); put("time", rec.at); put("altM", rec.altM); put("lat", rec.lat); put("lng", rec.lng)
            if (rec.unscored) put("lls", JsonNull) else put("lls", buildJsonObject { put("headache", rec.scores.headache); put("gi", rec.scores.gi); put("fatigue", rec.scores.fatigue); put("dizziness", rec.scores.dizziness); put("total", rec.total) })
            put("tests", rec.tests?.let { t -> buildJsonObject { put("gait", t.gait); put("breathsPerMin", t.breathsPerMin); put("spo2", t.spo2) } } ?: JsonNull)
            put("redFlags", JsonArray(rec.flags.map { JsonPrimitive(it) })); put("verdict", rec.verdict); put("ruleIds", JsonArray(rec.ruleIds.map { JsonPrimitive(it) })); put("inferredBy", rec.inferredBy); put("by", rec.by)
        }
        val jobs = mutableListOf(Job(rec.id, "check", rec.at, "trips/$tid/checks/${rec.id}", data, null, null, "waiting", 0, null))
        if (rec.verdict == "go_down") jobs.add(0, Job("e" + rec.id, "evac", rec.at, "trips/$tid/evac/${rec.id}", buildJsonObject {
            put("personCode", person.code); put("name", name); put("verdict", rec.verdict); if (rec.unscored) put("total", JsonNull) else put("total", rec.total); put("redFlags", JsonArray(rec.flags.map { JsonPrimitive(it) }))
            put("ruleIds", JsonArray(rec.ruleIds.map { JsonPrimitive(it) })); put("altM", rec.altM); put("lat", rec.lat); put("lng", rec.lng); put("place", placeHere()); put("createdAt", rec.at); put("status", "open"); put("sms", evacSms(rec, person)) },
            null, null, "waiting", 0, null))
        set { s -> s.copy(jobs = s.jobs + jobs) }
    }
    fun isMedQ(t: String) = isMedicineQuestion(t, rules)
    /** Medicine questions are never answered on the device: "ask a doctor" now, a grounded cloud answer later (F9). */
    fun askMedicine(text: String, lang: String) = set { s -> s.copy(jobs = s.jobs + Job(newId(), "question", now(), null, null, text, lang, "waiting", 0, null)) }
    fun markRead(id: String) = set { s -> s.copy(answers = s.answers.map { if (it.id == id) it.copy(read = true) else it }) }

    // ---------- going down (F6, F12, F13) ----------
    fun startDescent(personId: String) {
        val c = latest(personId); val f = facts()
        val start = altNow() ?: c?.altM ?: 0
        val target = c?.descentAltM ?: descentTarget(start, emptyList(), f.nights.map { it.sleepAltM }.reversed(), rules)
        val d = descentInfo(state.trail, target, ::nameOf)
        val night = state.trail.lastOrNull { it.alt != null && kotlin.math.abs(it.alt - target) <= 30 && Instant.ofEpochMilli(it.t).atZone(ZoneId.systemDefault()).hour.let { h -> h >= 22 || h < 5 } }
        set { it.copy(descent = Descent(personId, now(), start, target, night?.let(::nameOf) ?: d?.name, d?.lat, d?.lng, d?.estDownMin, now() + 30 * 60_000)) }
    }
    fun descentRecheck(how: String) { val d = state.descent ?: return; set { it.copy(descent = d.copy(nextAt = now() + 30 * 60_000)) }; addEvent("symptom", "30-min re-check during descent: $how", "code") }
    fun endDescent() = set { it.copy(descent = null, descentEndedAt = now()) }
    data class Progress(val cur: Int, val done: Int, val need: Int, val pct: Int, val arrived: Boolean)
    fun progress(): Progress? { val d = state.descent ?: return null; val cur = facts().curAltM ?: d.startAltM; val need = maxOf(1, d.startAltM - d.targetAltM); val done = maxOf(0, d.startAltM - cur)
        return Progress(cur, done, need, minOf(100, 100 * done / need), cur <= d.targetAltM) }
    fun setFlow(v: Double?) = set { it.copy(oxygen = it.oxygen.copy(flowLpm = v)) }
    fun setCylinders(c: List<Cylinder>) = set { it.copy(oxygen = it.oxygen.copy(cylinders = c)) }
    fun startCylinder(i: Int) { val c = state.oxygen.cylinders.getOrNull(i) ?: return
        set { s -> s.copy(oxygen = s.oxygen.copy(inUse = i, since = now(), reads = s.oxygen.reads + GaugeRead(i, now(), c.startBar, tempCurrent()?.toDouble() ?: 15.0))) }
        addEvent("oxygen", "Cylinder ${i + 1} started${state.oxygen.flowLpm?.let { " at $it L/min (as set by the guide)" } ?: ""}", "code") }
    fun logGauge(bar: Double, tempC: Double) { val i = state.oxygen.inUse ?: return; set { s -> s.copy(oxygen = s.oxygen.copy(reads = s.oxygen.reads + GaugeRead(i, now(), bar, tempC))) } }
    fun addEvent(type: String, detail: String, source: String, at: Long = now()) {
        val e = Event(newId(), at, type, detail.take(200), source, state.descent?.personId)
        set { s -> s.copy(events = s.events + e, jobs = if (type == "medicine" || type == "note") s.jobs else s.jobs + Job(e.id, "event", e.at, "trips/${s.tripId}/events/${e.id}",
            buildJsonObject { put("at", e.at); put("type", e.type); put("detail", e.detail); put("personCode", s.people.firstOrNull { it.id == e.personId }?.code) }, null, null, "waiting", 0, null)) }
    }
    /** Voice/typed incident note -> events with Nano (ONLY_ON_DEVICE). Numbers that were not said become "?" (0 invented doses). */
    suspend fun incidentNote(text: String): Pair<Int, String> {
        val r = router.run("incident", text)
        val evs = r.data?.get("events")?.jsonArray?.map { it.jsonObject }.orEmpty()
        if (r.status != "ok" || evs.isEmpty()) { addEvent("note", text.take(200), "form"); return 1 to "form" }
        val said = spokenNumbers(text)
        // A time shift only when they actually said when ("20 min ago", "an hour ago", "hace…"); otherwise it happened now.
        val timeSaid = Regex("\\b(ago|minutes?|mins?|hours?|hrs?|hace|minutos?|horas?)\\b", RegexOption.IGNORE_CASE).containsMatchIn(text)
        for (e in evs) addEvent(e.s("type") ?: "other", keepSaidNumbers(e.s("detail") ?: "", said), r.source ?: "device", now() - (if (timeSaid) minOf(e.i("minutesAgo") ?: 0, 720) else 0) * 60_000L)
        return evs.size to (r.source ?: "device")
    }
    fun incidentFacts(pid: String, withMeds: Boolean): List<String> {
        val p = state.people.firstOrNull { it.id == pid }; val f = facts(); val out = mutableListOf<String>()
        if (p != null) out += "Person ${if (withMeds) "${p.name}, " else ""}code ${p.code}${p.age?.takeIf { withMeds || state.shareNames }?.let { ", age $it" } ?: ""}."
        if (f.nights.isNotEmpty()) out += "Slept at: ${f.nights.takeLast(3).joinToString { "${it.sleepAltM} m" }}; now ${f.curAltM ?: "?"} m${f.gainTodayM?.let { " (+$it m since last night)" } ?: ""}."
        for (c in checksOf(pid).reversed()) out += "${hhmm(c.at)} check: ${if (c.unscored) "not scored (a red flag stopped the check)" else "Lake Louise ${c.total}/12"}${c.tests?.gait?.let { ", heel-to-toe $it" } ?: ""}${if (c.flags.isNotEmpty()) ", red flags ${c.flags.joinToString("+")}" else ""} -> ${c.verdict} (${c.ruleIds.joinToString()})."
        state.descent?.takeIf { it.personId == pid }?.let { out += "${hhmm(it.startedAt)} descent started from ${it.startAltM} m toward ${it.targetAltM} m." }
        for (e in state.events.filter { it.personId == pid && (withMeds || (it.type != "medicine" && it.type != "note")) }) out += "${hhmm(e.at)} ${e.type}: ${e.detail}."
        if (withMeds && p?.meds?.isNotBlank() == true) out += "Own medicines (from the person's list): ${p.meds}."
        return out
    }
    /** Handover card: Nano writes sentences from code facts (ONLY_ON_DEVICE), template otherwise. */
    suspend fun handover(pid: String): Triple<String, String, String> {
        val f = incidentFacts(pid, true)
        val r = router.run("handover", f.joinToString("\n"), Extra(mapOf("lang" to "English")))
        return if (r.status == "ok") Triple(r.data!!.s("title")!!, r.data.s("body")!!, r.source ?: "device") else Triple("Handover", f.joinToString(" "), "template")
    }

    // ---------- signal + outbox (F8) + automatic jobs on signal (§6.18) ----------
    private val mutex = Mutex()
    suspend fun syncNow() = mutex.withLock {
        val on = !state.forceOffline && adapters.connectivity.check()
        online = on; changed()
        if (!on) return@withLock
        val before = state.jobs
        val r = flush(before, adapters.sync, object : org.altitudetrekguard.ports.ConnectivityPort { override suspend fun check() = true }, router, rules.outboxPriority, now)
        set { s ->
            val merged = s.jobs.map { j -> if (before.any { it === j }) r.jobs.firstOrNull { it.id == j.id } ?: j else j } // re-queued meanwhile: keep
            s.copy(jobs = merged.filter { it.state != "sent" || now() - (it.sentAt ?: 0) < 86_400_000 }, answers = s.answers + r.answers,
                trail = if (s.trail.isEmpty()) s.trail else s.trail.dropLast(1) + s.trail.last().copy(data = true), lastSync = now(), lastSyncPlace = placeHere())
        }
        afterSync()
    }
    private var lastBeat = 0L
    private suspend fun safePut(path: String, data: Map<String, Any?>) = runCatching { adapters.sync.put(path, data + ("updatedAt" to now())) }.isSuccess
    private suspend fun afterSync() {
        if (now() - lastBeat > 5 * 60_000) { lastBeat = now(); val p = usablePos()
            safePut("trips/${state.tripId}", mapOf("lastSeen" to mapOf("at" to now(), "place" to placeHere(), "altM" to altNow(), "lat" to p?.lat, "lng" to p?.lng, "lowC" to tempNow(), "lowAt" to state.weather?.savedAt),
                "oxygen" to (if (state.oxygen.inUse != null) mapOf("inUse" to true, "minutesLeft" to (oxy()?.totalMin?.toInt() ?: 0), "at" to now()) else null),
                "descent" to state.descent?.let { d -> mapOf("personCode" to state.people.firstOrNull { it.id == d.personId }?.code, "startedAt" to d.startedAt, "targetAltM" to d.targetAltM, "targetName" to d.targetName) })) }
        runCatching { adapters.sync.list("trips/${state.tripId}/followers") }.getOrNull()?.let { l -> set { s -> s.copy(followerLangs = l.mapNotNull { it["lang"] as? String }.distinct()) } }
        refreshWeather(); recheckPlan(); writeSummaries(); writeReviews(); draftReport()
    }
    // ---------- weather: a live forecast for every planned place ----------
    private fun weatherPlaces(): List<WxPlace> {
        val seen = mutableSetOf<String>(); val out = mutableListOf<WxPlace>()
        named().forEach { (n, g) -> if (seen.add(n.lowercase()) && g.lat != null && g.lng != null) out += WxPlace(n, g.lat, g.lng, g.altM) }
        val h = pos; val hn = placeHere()
        if (h != null && (hn == null || hn.lowercase() !in seen)) out += WxPlace(hn ?: "Here", h.lat, h.lng, altNow())
        return out.take(30)
    }
    /** On signal: a new forecast every 3 h, and at once when the plan's places change. A simulated forecast stays. */
    suspend fun refreshWeather(force: Boolean = false) {
        val geo = adapters.geo ?: return; val pts = weatherPlaces(); val w = state.weather
        if (pts.isEmpty() || w?.source == "sim") return
        if (!force && w != null && now() - w.savedAt < Wx.REFRESH_MS && w.key == Wx.key(pts)) return
        val fresh = runCatching { Wx.parse(geo.forecast(Wx.url(pts)), pts, now()) }.getOrNull() ?: return
        set { it.copy(weather = Wx.merge(it.weather, fresh)) }
    }
    private fun dateOf(t: Long) = java.time.Instant.ofEpochMilli(t).atZone(java.time.ZoneId.systemDefault()).toLocalDate().toString()
    /** Tonight's forecast where we are (or tonight's planned place). */
    fun tonightWx(): WxNight? = Wx.nightAt(state.weather, placeHere() ?: planToday()?.place, dateOf(now()))
    fun wxStale() = state.weather?.let { now() - it.savedAt > Wx.STALE_MS } == true
    /** Tonight's low: cold tips and the giraffe's cold mood. Always the newest forecast. */
    fun tempNow(): Int? = tonightWx()?.lowC
    /** Temperature now (fresh forecast only) for the oxygen gauge's cold correction; else tonight's low, the cautious side. */
    fun tempCurrent(): Int? { val w = state.weather; val n = (placeHere() ?: planToday()?.place)?.replace(Regex("\\s*\\(.*\\)"), "")?.lowercase()
        return (if (w != null && now() - w.savedAt < Wx.NOW_FRESH_MS) w.now.entries.firstOrNull { it.key.lowercase() == n }?.value else null) ?: tempNow() }
    /** The forecast night for a planned day (index) at its date. */
    fun dayWx(i: Int): WxNight? { val p = state.plan ?: return null; val sd = p.startDate ?: return null; val d = p.days.getOrNull(i) ?: return null
        return Wx.nightAt(state.weather, d.place, runCatching { java.time.LocalDate.parse(sd).plusDays(i.toLong()).toString() }.getOrNull() ?: return null) }
    fun queueTrip() {
        val p = state.plan; val s = state
        val expected = p?.startDate?.let { sd -> p.days.mapIndexed { i, d -> mapOf("day" to i, "date" to java.time.LocalDate.parse(sd).plusDays(i.toLong()).toString(), "place" to d.place, "altM" to d.altM) } } ?: emptyList()
        val data = buildJsonObject { put("routeName", p?.route ?: if (p != null) "Own plan" else null); put("kind", p?.kind); put("startDate", p?.startDate); put("groupCode", s.groupCode)
            put("expected", JsonArray(expected.map { e -> buildJsonObject { e.forEach { (k, v) -> when (v) { is Int -> put(k, v); is String -> put(k, v); else -> put(k, JsonNull) } } } }))
            put("people", JsonArray(s.people.map { x -> buildJsonObject { put("code", x.code); put("name", if (s.shareNames) x.name.substringBefore(' ') else null); put("age", if (s.shareNames) x.age else null) } })) }
        set { st -> st.copy(jobs = st.jobs.filter { it.id != "trip" } + Job("trip", "trip", now(), "trips/${st.tripId}", data, null, null, "waiting", 0, null)) }
    }
    private suspend fun recheckPlan() {
        val p = state.plan ?: return
        if (p.days.isEmpty() || p.editedAt <= state.recheckedAt) return
        val w = planWarnings(p.days, p.startAltM, rules)
        val notOk = state.people.filter { latest(it.id)?.verdict?.let { v -> v != "ok" } == true }.joinToString { it.code }
        val text = (listOf("start ${p.startPlace} ${p.startAltM} m") + p.days.mapIndexed { i, d -> "day $i: ${d.place} ${d.altM ?: "unknown"} m${if (d.visit) " (day visit)" else ""}${w[i]?.let { " [code warning ${it.rule}]" } ?: ""}" } +
            listOf("today index ${planTodayIndex() ?: "unknown"}", "not OK today: ${notOk.ifEmpty { "none" }}", "track: ${factsText(facts())}")).joinToString("\n")
        val r = router.run("recheck", text)
        set { it.copy(recheckedAt = now()) }
        if (r.status != "ok") return
        val items = r.data!!["suggestions"]!!.jsonArray.map { it.jsonObject }.map { SugItem(it.i("day")!!, it.s("action")!!, it.i("altM"), it.s("reason") ?: "") }
            .filter { it.day in p.days.indices && (it.action == "add_rest" || (it.altM != null && it.altM > 0 && p.days[it.day].altM == null)) }.take(3)
        // No concrete, code-validated change: show nothing (an AI "looks fine" note must never contradict the rule warnings).
        set { it.copy(suggestion = if (items.isEmpty()) null else Suggestion(r.data.s("note") ?: "", items)) }
    }
    private suspend fun writeSummaries() {
        val lastChange = (state.checks.map { it.at } + state.events.map { it.at } + listOfNotNull(state.descent?.startedAt)).maxOrNull() ?: return
        for (lang in state.followerLangs) {
            if ((state.summaries[lang] ?: 0) >= lastChange) continue
            val lines = state.people.map { p -> val c = latest(p.id); "${if (state.shareNames) p.name.substringBefore(' ') else p.code}: ${c?.let { "${it.scoreText()}, result \"${verdictWords(it.verdict)}\" at ${hhmm(it.at)}, ${it.altM ?: "?"} m" } ?: "no check yet"}" } + listOf("times are the group's local time", if (state.descent != null) "" else if (state.descentEndedAt != null) "going down: done, reached the target altitude at ${hhmm(state.descentEndedAt!!)}" else "going down: not started") .filter { it.isNotEmpty() } +
                listOfNotNull(state.descent?.let { "going down toward ${it.targetName ?: "${it.targetAltM} m"}${if (state.oxygen.inUse != null) ", on oxygen" else ""}" }, "last place ${placeHere() ?: "unknown"}")
            val r = router.run("summary", lines.joinToString("\n"), Extra(mapOf("lang" to if (lang == "es") "Spanish" else "English", "who" to "the family at home")))
            if (r.status == "ok" && safePut("trips/${state.tripId}/summaries/$lang", mapOf("text" to r.data!!.s("text"), "at" to now(), "lang" to lang))) set { it.copy(summaries = it.summaries + (lang to now())) }
        }
    }
    private suspend fun writeReviews() {
        for (p in state.people) {
            val cs = checksOf(p.id).reversed()
            if (cs.size < 3 || state.reviewed[p.id] == cs.size) continue
            val r = router.run("review", cs.joinToString("\n") { "${hhmm(it.at)} ${it.altM ?: "?"} m ${if (it.unscored) "red flag, not scored" else "score ${it.total}"} ${it.verdict} ${it.ruleIds.joinToString(",")}" } + "\ntrack: ${factsText(facts())}", Extra(mapOf("lang" to "English")))
            if (r.status != "ok") continue
            val text = r.data!!.s("text")!!
            set { it.copy(reviewed = it.reviewed + (p.id to cs.size), reviews = it.reviews + (p.id to text)) }
            safePut("trips/${state.tripId}/reviews/${p.code}", mapOf("text" to text, "basedOnChecks" to cs.size, "scores" to cs.map { mapOf("at" to it.at, "total" to it.total, "altM" to it.altM) }, "createdAt" to now()))
        }
    }
    private suspend fun draftReport() {
        if (state.report != null) return
        val evac = state.checks.firstOrNull { c -> c.verdict == "go_down" && state.jobs.none { it.id == "e" + c.id && it.state != "sent" } } ?: return
        val lines = incidentFacts(evac.personId, false)
        val r = router.run("report", lines.joinToString("\n"))
        val doc = if (r.status == "ok") mapOf("summary" to r.data!!.s("summary"), "lines" to r.data["lines"]!!.jsonArray.map { it.jsonPrimitive.content }, "source" to "cloud")
            else mapOf("summary" to "Draft from the phone records (no AI).", "lines" to lines, "source" to "code")
        if (safePut("trips/${state.tripId}/report/current", doc + mapOf("status" to "draft", "createdAt" to now(), "personCode" to state.people.firstOrNull { it.id == evac.personId }?.code))) set { it.copy(report = "draft") }
    }

    // ---------- GPS ----------
    /** replay = the demo's synthetic walk (points seconds apart): skips the glitch filter. Real GPS never does. */
    fun recordPosition(p: TrackPt, replay: Boolean = false): Boolean {
        // A fix that implies > 300 km/h from the last point is a GPS glitch (or a stale fix from home): never part of the track.
        if (!replay) state.trail.lastOrNull()?.let { prev -> if (p.t - prev.t < 1_800_000 && haversineM(prev.lat, prev.lng, p.lat, p.lng) / maxOf(1.0, (p.t - prev.t) / 1000.0) > 83) return false }
        pos = p
        set { s -> val last = s.trail.lastOrNull()
            if (last == null || haversineM(last.lat, last.lng, p.lat, p.lng) >= 25 || p.t - last.t >= 120_000) s.copy(trail = (s.trail + p).takeLast(20_000)) else s }
        // Tonight's place has no altitude in the plan: the measured sleeping altitude fills it.
        planTodayIndex()?.let { i -> val d = state.plan!!.days[i]; if (d.altM == null) { val f = facts(); if (f.arrivedAt != null && f.curAltM != null) editDay(i, d.copy(altM = f.curAltM), "gps") } }
        return true
    }
    suspend fun checkDevice(): String { deviceStatus = adapters.inference.onDeviceStatus(); changed(); return deviceStatus }
    fun setForceOffline(v: Boolean) { set { it.copy(forceOffline = v) }; if (v) online = false }
    fun setShareNames(v: Boolean) { set { s -> s.copy(shareNames = v, jobs = if (v) s.jobs else s.jobs.map { j -> if (j.state == "sent" || j.data == null) j else j.copy(data = JsonObject(j.data.mapValues { (k, x) -> if (k == "name" || k == "age") JsonNull else x })) }) }; queueTrip() }
    fun reset() = set { routes.forgetLearned(); State(tripId = "t-" + hex(20), groupCode = "TAB-" + hex(4).uppercase()) }
}

private fun verdictWords(v: String) = when (v) { "ok" -> "OK to continue"; "no_higher" -> "don't go higher, rest"; else -> "go down now" }
