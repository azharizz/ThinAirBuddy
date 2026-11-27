package org.altitudetrekguard.features

import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.*
import org.altitudetrekguard.adapters.Adapters
import org.altitudetrekguard.domain.*
import java.io.File
import java.time.LocalDate
import java.time.ZoneId

/** App controller: state + the actions of the one loop (Setup -> Today -> Check -> Result -> Today). Mirrors web/src/features/app.ts.
 *  Names, medicines, notes, words and the GPS trail live ONLY in this phone's state file; the outbox sends codes and scores. */
class TrekApp(
    val adapters: Adapters, val rules: Rules, schemas: Map<String, JsonObject>, prompts: Map<String, String>,
    private val file: File?, private val now: () -> Long = System::currentTimeMillis,
) {
    var state: State = runCatching { stateOf(Json.parseToJsonElement(file!!.readText()).jsonObject) }.getOrDefault(State()); private set
    var online: Boolean? = null; private set
    var deviceStatus = "unknown"; private set
    var pos: Pt? = null; private set
    val logs = mutableListOf<RunLog>()
    private val listeners = mutableListOf<() -> Unit>()
    fun listen(f: () -> Unit) { listeners += f }
    private fun set(f: (State) -> State) {
        synchronized(this) { state = f(state) }
        file?.let { runCatching { it.writeText(state.toJson().toString()) } }
        listeners.forEach { it() }
    }
    val router = InferenceRouter(adapters.inference, rules, schemas, prompts, { online == true }) { synchronized(logs) { logs += it; if (logs.size > 200) logs.removeAt(0) } }

    private fun hex(n: Int) = java.util.UUID.randomUUID().toString().replace("-", "").take(n)
    private fun newId() = hex(16)
    private fun newTripId() = "t-" + (hex(20) + hex(20)).take(20)

    // ---- derived ----
    fun dayIndex(s: State = state): Int {
        val t = s.trip ?: return 0
        val start = LocalDate.parse(t.startDate).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
        val i = Math.floorDiv(now() - start, 86_400_000L).toInt() + t.dayOffset
        return i.coerceIn(0, t.pack.days.size - 1)
    }
    fun today(): Day? = state.trip?.pack?.days?.getOrNull(dayIndex())
    fun checksOf(pid: String) = state.checks.filter { it.personId == pid }.sortedByDescending { it.at }
    fun latest(pid: String) = checksOf(pid).firstOrNull()
    /** GPS only when it is near the trek (<= 50 km from a pack place): a fix at home or a bad fix must never go into an evacuation message. */
    fun usablePos(): Pt? {
        val p = pos ?: return null
        val pts = state.trip?.pack?.days?.filter { it.lat != null && it.lng != null } ?: return null
        return if (pts.isNotEmpty() && pts.minOf { haversineM(p.lat, p.lng, it.lat!!, it.lng!!) } <= 50_000) p else null
    }
    fun verdictsToday() = state.people.mapNotNull { latest(it.id) }.filter { it.dayIndex == dayIndex() }.map { it.verdict }
    fun counts() = synchronized(logs) { logs.count { it.source == "device" } to logs.count { it.source == "cloud" } }

    // ---- setup ----
    suspend fun makePack(text: String) = buildPack(text, router, rules)
    fun createTrip(pack: Pack, people: List<Triple<String, Int?, String>>, meds: List<String>, contactType: String, contactLabel: String, startDate: String) {
        val trip = Trip(newTripId(), pack, startDate, 0, contactType, contactLabel, now())
        val ps = people.mapIndexed { i, (name, age, lang) -> Person(newId(), "P${i + 1}", name, age, lang, meds.getOrElse(i) { "" }, "", null) }
        val job = Job(newId(), "trip", now(), "trips/${trip.id}", buildJsonObject { put("routeName", pack.routeName); put("startDate", startDate); put("packVersion", 1); put("people", ps.size) }, null, null, "waiting", 0, null)
        set { State(trip = trip, people = ps, jobs = listOf(job)) }
    }
    fun shiftDay(d: Int) = set { s -> s.trip?.let { s.copy(trip = it.copy(dayOffset = it.dayOffset + d)) } ?: s }

    // ---- check ----
    suspend fun words(text: String, lang: String) = analyzeWords(text, lang, router, rules)
    suspend fun finish(personId: String, w: WordsResult, scores: Scores?, tests: Tests?, text: String): CheckRec {
        val person = state.people.first { it.id == personId }
        val last = latest(personId)
        val o = finishCheck(scores, w.codeFlags, tests, last?.let { Prev(it.total, it.ams) }, person.lang, w.calls, w.source, router, rules)
        val day = today()!!; val p = usablePos(); val idx = dayIndex(); val trip = state.trip!!
        val okAlts = checksOf(personId).filter { it.verdict == "ok" }.map { it.altM }
        val descent = if (o.d.verdict == "go_down") descentTarget(day.sleepAltM, okAlts, trip.pack.days.take(idx + 1).map { it.sleepAltM }, rules) else null
        val rec = CheckRec(newId(), personId, now(), idx, day.sleepAltM, p?.lat ?: day.lat, p?.lng ?: day.lng, text, o.scores, tests, o.flags, o.d.verdict, o.d.ruleIds,
            o.d.total, o.d.ams, o.d.band, o.explain, o.calls, o.inferredBy, descent)
        val data = buildJsonObject {
            put("personCode", person.code); put("time", rec.at); put("altM", rec.altM); put("lat", rec.lat); put("lng", rec.lng)
            put("lls", buildJsonObject { put("headache", o.scores.headache); put("gi", o.scores.gi); put("fatigue", o.scores.fatigue); put("dizziness", o.scores.dizziness); put("total", o.d.total) })
            put("tests", tests?.let { t -> buildJsonObject { put("gait", t.gait); put("breathsPerMin", t.breathsPerMin); put("spo2", t.spo2) } } ?: JsonNull)
            put("redFlags", JsonArray(o.flags.map { JsonPrimitive(it) })); put("verdict", o.d.verdict); put("ruleIds", JsonArray(o.d.ruleIds.map { JsonPrimitive(it) })); put("inferredBy", o.inferredBy)
        }
        val jobs = mutableListOf(Job(rec.id, "check", rec.at, "trips/${trip.id}/checks/${rec.id}", data, null, null, "waiting", 0, null))
        if (o.d.verdict == "go_down") {
            val sms = smsEncode(trip.id, person.code, o.d.verdict, o.d.total, o.flags, rec.lat ?: 0.0, rec.lng ?: 0.0, rec.at)
            jobs.add(0, Job("e" + rec.id, "evac", rec.at, "trips/${trip.id}/evac/${rec.id}", buildJsonObject {
                put("personCode", person.code); put("verdict", o.d.verdict); put("total", o.d.total); put("redFlags", JsonArray(o.flags.map { JsonPrimitive(it) }))
                put("lat", rec.lat); put("lng", rec.lng); put("createdAt", rec.at); put("status", "open"); put("sms", sms) }, null, null, "waiting", 0, null))
        }
        val hours = rules.recheckHours[o.d.verdict]
        set { s -> s.copy(checks = s.checks + rec, jobs = s.jobs + jobs, people = s.people.map { if (it.id == personId) it.copy(nextCheckAt = hours?.let { h -> rec.at + (h * 3_600_000).toLong() }) else it }) }
        return rec
    }

    // ---- questions (F9) ----
    fun packFacts(): String {
        val t = state.trip ?: return ""; val i = dayIndex()
        val days = t.pack.days.joinToString("\n") { "day ${it.day}${if (it.day == i) " (today)" else ""}: sleep ${it.place} ${it.sleepAltM} m, highest ${it.maxAltM} m" }
        val places = t.pack.places.joinToString("\n") { "${it.type}: ${it.name}${it.altM?.let { a -> " $a m" } ?: ""}, ${it.note}" }
        return "$days\n$places".take(rules.tokenBudget * 3)
    }
    /** Returns (kind, text, source). Medicine questions are queued for the cloud, never answered on the device. */
    suspend fun ask(text: String, lang: String): Triple<String, String, String?> {
        if (isMedicineQuestion(text, rules)) {
            val id = newId()
            set { s -> s.copy(pending = s.pending + Pending(id, text, now()), jobs = s.jobs + Job(id, "question", now(), null, null, text, lang, "waiting", 0, null)) }
            return Triple("medq", if (lang == "es") "Pregunta a un médico o a tu guía ahora. Lo revisaremos con Gemini en la nube cuando haya señal." else "Ask a doctor or your guide now. We'll check this with cloud Gemini when there's signal.", "code")
        }
        val r = router.run("ask", text, Extra(mapOf("lang" to if (lang == "es") "Spanish" else "English", "facts" to packFacts())))
        return if (r.status == "ok") Triple("answer", r.data!!.s("answer")!!, r.source) else Triple("none", "Not available right now (no on-device model and no signal).", null)
    }

    // ---- outbox + signal ----
    private val mutex = Mutex()
    suspend fun syncNow() = mutex.withLock {
        val r = flush(state.jobs, adapters.sync, adapters.connectivity, router, rules.outboxPriority, now)
        online = r.online
        set { s ->
            val sentIds = r.jobs.filter { it.state == "sent" }.map { it.id }.toSet()
            val merged = s.jobs.map { j -> r.jobs.firstOrNull { it.id == j.id } ?: j }
            val spot = usablePos()?.let { if (r.sent > 0) listOf(it.copy(t = now())) else emptyList() } ?: emptyList()
            s.copy(jobs = merged.filter { it.state != "sent" || now() - (it.sentAt ?: 0) < 86_400_000 }, answers = s.answers + r.answers,
                pending = s.pending.filter { it.id !in sentIds }, signalSpots = (s.signalSpots + spot).takeLast(50), lastSync = if (r.sent > 0) now() else s.lastSync)
        }
    }
    suspend fun checkDevice(): String { deviceStatus = adapters.inference.onDeviceStatus(); listeners.forEach { it() }; return deviceStatus }
    fun recordPosition(p: Pt) { pos = p; set { s -> s.copy(trail = addTrailPoint(s.trail, p)) } }
}
