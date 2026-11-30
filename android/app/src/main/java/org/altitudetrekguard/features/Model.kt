package org.altitudetrekguard.features

import kotlinx.serialization.json.*
import org.altitudetrekguard.domain.*

// Plain data + hand-written JSON (no serialization plugin). Stored only in this phone's files (state.json).
// Mirrors web/src/features/app.ts State (v3: Today is home, plan optional, track, oxygen, descent, incident log).
data class Person(val id: String, val code: String, val name: String, val age: Int?, val lang: String, val meds: String, val notes: String,
                  val device: String = "none", val paired: Boolean = false, val nextCheckAt: Long? = null)
data class Explain(val title: String, val body: String, val source: String)
data class CheckRec(val id: String, val personId: String, val at: Long, val altM: Int?, val lat: Double?, val lng: Double?, val words: String,
                    val scores: Scores, val tests: Tests?, val flags: List<String>, val verdict: String, val ruleIds: List<String>, val total: Int, val ams: Boolean,
                    val band: String, val explain: Explain, val calls: Int, val inferredBy: String, val by: String = "group", val descentAltM: Int? = null,
                    /** A red flag stopped the check before scoring: total is not a score (never show it as 0/12). */
                    val unscored: Boolean = false)
/** "score 5/12", or "red flag, not scored". */
fun CheckRec.scoreText() = if (unscored) "red flag, not scored" else "score $total/12"
data class Descent(val personId: String, val startedAt: Long, val startAltM: Int, val targetAltM: Int, val targetName: String?, val reachLat: Double?, val reachLng: Double?,
                   val etaMin: Int?, val nextAt: Long)
data class Event(val id: String, val at: Long, val type: String, val detail: String, val source: String, val personId: String?)
data class SugItem(val day: Int, val action: String, val altM: Int?, val reason: String)
data class Suggestion(val note: String, val items: List<SugItem>)
data class Job(val id: String, val type: String, val createdAt: Long, val path: String?, val data: JsonObject?, val qText: String?, val qLang: String?, val state: String, val tries: Int, val sentAt: Long?)
data class Answer(val id: String, val question: String, val answer: String, val caution: String, val sources: List<String>, val at: Long, val read: Boolean = false)
data class State(
    val tripId: String = "", val groupCode: String = "", val plan: Plan? = null, val people: List<Person> = emptyList(), val checks: List<CheckRec> = emptyList(),
    val trail: List<TrackPt> = emptyList(), val jobs: List<Job> = emptyList(), val answers: List<Answer> = emptyList(), val oxygen: Oxygen = Oxygen(),
    val descent: Descent? = null, val descentEndedAt: Long? = null, val events: List<Event> = emptyList(), val followerLangs: List<String> = emptyList(), val suggestion: Suggestion? = null,
    val recheckedAt: Long = 0, val summaries: Map<String, Long> = emptyMap(), val reviewed: Map<String, Int> = emptyMap(), val reviews: Map<String, String> = emptyMap(),
    val report: String? = null, val shareNames: Boolean = false, val lastSync: Long? = null, val lastSyncPlace: String? = null, val forceOffline: Boolean = false,
    /** Places found online on this phone (name -> altitude, lat, lng), so they work offline later. */
    val places: Map<String, Geo> = emptyMap(),
    val weather: Weather? = null,
)

private fun JsonObject.dd(k: String) = (this[k] as? JsonPrimitive)?.doubleOrNull
private fun JsonObject.ll(k: String) = (this[k] as? JsonPrimitive)?.longOrNull
private fun JsonObject.arr(k: String) = (this[k] as? JsonArray)?.map { it.jsonObject } ?: emptyList()
private fun JsonObject.obj(k: String) = this[k] as? JsonObject
private fun JsonObjectBuilder.n(k: String, v: Number?) = put(k, v?.let { JsonPrimitive(it) } ?: JsonNull)
private fun JsonObjectBuilder.str(k: String, v: String?) = put(k, v?.let { JsonPrimitive(it) } ?: JsonNull)
private fun strs(l: List<String>) = JsonArray(l.map { JsonPrimitive(it) })
private fun <T> arr(l: List<T>, f: (T) -> JsonObject) = JsonArray(l.map(f))

fun Scores.toJson() = buildJsonObject { put("headache", headache); put("gi", gi); put("fatigue", fatigue); put("dizziness", dizziness) }
fun scoresOf(o: JsonObject) = Scores(o.i("headache")!!, o.i("gi")!!, o.i("fatigue")!!, o.i("dizziness")!!)
fun Tests.toJson() = buildJsonObject { str("gait", gait); n("breathsPerMin", breathsPerMin); put("observed", strs(observed)); n("spo2", spo2) }
private fun testsOf(o: JsonObject) = Tests(o.s("gait"), o.i("breathsPerMin"), o.strings("observed"), o.i("spo2"))
private fun PlanDay.toJson() = buildJsonObject { put("place", place); n("altM", altM); put("visit", visit); put("src", src); n("lat", lat); n("lng", lng) }
private fun planDayOf(o: JsonObject) = PlanDay(o.s("place") ?: "", o.i("altM"), o.b("visit") == true, o.s("src") ?: "manual", o.dd("lat"), o.dd("lng"))

fun State.toJson(): JsonObject = buildJsonObject {
    put("tripId", tripId); put("groupCode", groupCode)
    plan?.let { p -> put("plan", buildJsonObject { put("kind", p.kind); str("route", p.route); put("startPlace", p.startPlace); put("startAltM", p.startAltM); put("days", arr(p.days) { it.toJson() }); str("startDate", p.startDate); put("editedAt", p.editedAt) }) }
    put("people", arr(people) { p -> buildJsonObject { put("id", p.id); put("code", p.code); put("name", p.name); n("age", p.age); put("lang", p.lang); put("meds", p.meds); put("notes", p.notes); put("device", p.device); put("paired", p.paired); n("nextCheckAt", p.nextCheckAt) } })
    put("checks", arr(checks) { c -> buildJsonObject {
        put("id", c.id); put("personId", c.personId); put("at", c.at); n("altM", c.altM); n("lat", c.lat); n("lng", c.lng); put("words", c.words)
        put("scores", c.scores.toJson()); put("tests", c.tests?.toJson() ?: JsonNull); put("flags", strs(c.flags)); put("verdict", c.verdict); put("ruleIds", strs(c.ruleIds))
        put("total", c.total); put("ams", c.ams); put("band", c.band); put("explain", buildJsonObject { put("title", c.explain.title); put("body", c.explain.body); put("source", c.explain.source) })
        put("calls", c.calls); put("inferredBy", c.inferredBy); put("by", c.by); n("descentAltM", c.descentAltM); put("unscored", c.unscored) } })
    put("trail", arr(trail) { p -> buildJsonObject { put("lat", p.lat); put("lng", p.lng); n("alt", p.alt); put("t", p.t); n("sig", p.sig); put("data", p.data) } })
    put("jobs", arr(jobs) { j -> buildJsonObject { put("id", j.id); put("type", j.type); put("createdAt", j.createdAt); str("path", j.path); put("data", j.data ?: JsonNull); str("qText", j.qText); str("qLang", j.qLang); put("state", j.state); put("tries", j.tries); n("sentAt", j.sentAt) } })
    put("answers", arr(answers) { a -> buildJsonObject { put("id", a.id); put("question", a.question); put("answer", a.answer); put("caution", a.caution); put("sources", strs(a.sources)); put("at", a.at); put("read", a.read) } })
    put("oxygen", buildJsonObject { put("cylinders", arr(oxygen.cylinders) { c -> buildJsonObject { put("litres", c.litres); put("startBar", c.startBar) } }); n("inUse", oxygen.inUse); n("since", oxygen.since); n("flowLpm", oxygen.flowLpm)
        put("reads", arr(oxygen.reads) { r -> buildJsonObject { put("cyl", r.cyl); put("at", r.at); put("gaugeBar", r.gaugeBar); put("tempC", r.tempC) } }) })
    n("descentEndedAt", descentEndedAt)
    descent?.let { d -> put("descent", buildJsonObject { put("personId", d.personId); put("startedAt", d.startedAt); put("startAltM", d.startAltM); put("targetAltM", d.targetAltM); str("targetName", d.targetName); n("reachLat", d.reachLat); n("reachLng", d.reachLng); n("etaMin", d.etaMin); put("nextAt", d.nextAt) }) }
    put("events", arr(events) { e -> buildJsonObject { put("id", e.id); put("at", e.at); put("type", e.type); put("detail", e.detail); put("source", e.source); str("personId", e.personId) } })
    put("followerLangs", strs(followerLangs))
    suggestion?.let { sg -> put("suggestion", buildJsonObject { put("note", sg.note); put("items", arr(sg.items) { x -> buildJsonObject { put("day", x.day); put("action", x.action); n("altM", x.altM); put("reason", x.reason) } }) }) }
    put("recheckedAt", recheckedAt); put("summaries", JsonObject(summaries.mapValues { JsonPrimitive(it.value) })); put("reviewed", JsonObject(reviewed.mapValues { JsonPrimitive(it.value) }))
    put("reviews", JsonObject(reviews.mapValues { JsonPrimitive(it.value) })); str("report", report); put("shareNames", shareNames); n("lastSync", lastSync); str("lastSyncPlace", lastSyncPlace); put("forceOffline", forceOffline)
    weather?.let { put("weather", Wx.toJson(it)) }
    put("places", JsonObject(places.mapValues { (_, g) -> buildJsonArray { add(g.altM); add(g.lat); add(g.lng) } }))
}

fun stateOf(o: JsonObject): State = State(
    tripId = o.s("tripId") ?: "", groupCode = o.s("groupCode") ?: "",
    plan = o.obj("plan")?.let { p -> Plan(p.s("kind")!!, p.s("route"), p.s("startPlace")!!, p.i("startAltM")!!, p.arr("days").map(::planDayOf), p.s("startDate"), p.ll("editedAt") ?: 0) },
    people = o.arr("people").map { Person(it.s("id")!!, it.s("code")!!, it.s("name")!!, it.i("age"), it.s("lang")!!, it.s("meds") ?: "", it.s("notes") ?: "", it.s("device") ?: "none", it.b("paired") == true, it.ll("nextCheckAt")) },
    checks = o.arr("checks").map { c -> val e = c["explain"]!!.jsonObject
        CheckRec(c.s("id")!!, c.s("personId")!!, c.ll("at")!!, c.i("altM"), c.dd("lat"), c.dd("lng"), c.s("words") ?: "", scoresOf(c["scores"]!!.jsonObject),
            c.obj("tests")?.let(::testsOf), c.strings("flags"), c.s("verdict")!!, c.strings("ruleIds"), c.i("total")!!, c.b("ams")!!, c.s("band")!!,
            Explain(e.s("title")!!, e.s("body")!!, e.s("source")!!), c.i("calls")!!, c.s("inferredBy")!!, c.s("by") ?: "group", c.i("descentAltM"),
            unscored = c.b("unscored") ?: (c.s("verdict") == "go_down" && c.strings("flags").isNotEmpty() && c.i("total") == 0)) },
    trail = o.arr("trail").map { TrackPt(it.dd("lat")!!, it.dd("lng")!!, it.dd("alt"), it.ll("t")!!, it.i("sig"), it.b("data") == true) },
    jobs = o.arr("jobs").map { Job(it.s("id")!!, it.s("type")!!, it.ll("createdAt")!!, it.s("path"), it["data"] as? JsonObject, it.s("qText"), it.s("qLang"), it.s("state")!!, it.i("tries")!!, it.ll("sentAt")) },
    answers = o.arr("answers").map { Answer(it.s("id")!!, it.s("question")!!, it.s("answer")!!, it.s("caution")!!, it.strings("sources"), it.ll("at")!!, it.b("read") == true) },
    oxygen = o.obj("oxygen")?.let { x -> Oxygen(x.arr("cylinders").map { Cylinder(it.dd("litres")!!, it.dd("startBar")!!) }, x.i("inUse"), x.ll("since"), x.dd("flowLpm"),
        x.arr("reads").map { GaugeRead(it.i("cyl")!!, it.ll("at")!!, it.dd("gaugeBar")!!, it.dd("tempC")!!) }) } ?: Oxygen(),
    descentEndedAt = o.ll("descentEndedAt"),
    descent = o.obj("descent")?.let { d -> Descent(d.s("personId")!!, d.ll("startedAt")!!, d.i("startAltM")!!, d.i("targetAltM")!!, d.s("targetName"), d.dd("reachLat"), d.dd("reachLng"), d.i("etaMin"), d.ll("nextAt")!!) },
    events = o.arr("events").map { Event(it.s("id")!!, it.ll("at")!!, it.s("type")!!, it.s("detail")!!, it.s("source")!!, it.s("personId")) },
    followerLangs = o.strings("followerLangs"),
    suggestion = o.obj("suggestion")?.let { sg -> Suggestion(sg.s("note") ?: "", sg.arr("items").map { SugItem(it.i("day")!!, it.s("action")!!, it.i("altM"), it.s("reason") ?: "") }) },
    recheckedAt = o.ll("recheckedAt") ?: 0, summaries = o.obj("summaries")?.mapValues { it.value.jsonPrimitive.long } ?: emptyMap(),
    reviewed = o.obj("reviewed")?.mapValues { it.value.jsonPrimitive.int } ?: emptyMap(), reviews = o.obj("reviews")?.mapValues { it.value.jsonPrimitive.content } ?: emptyMap(),
    report = o.s("report"), shareNames = o.b("shareNames") == true, lastSync = o.ll("lastSync"), lastSyncPlace = o.s("lastSyncPlace"), forceOffline = o.b("forceOffline") == true,
    weather = o.obj("weather")?.let { runCatching { Wx.fromJson(it) }.getOrNull() },
    places = o.obj("places")?.mapValues { (_, v) -> val a = v.jsonArray; Geo(a[0].jsonPrimitive.intOrNull, a[1].jsonPrimitive.doubleOrNull, a[2].jsonPrimitive.doubleOrNull) } ?: emptyMap(),
)

/** JsonElement -> plain Kotlin values for Firestore. */
fun JsonElement.toAny(): Any? = when (this) {
    is JsonNull -> null
    is JsonObject -> mapValues { it.value.toAny() }
    is JsonArray -> map { it.toAny() }
    is JsonPrimitive -> if (isString) content else booleanOrNull ?: longOrNull ?: doubleOrNull
}
