package org.altitudetrekguard.features

import kotlinx.serialization.json.*
import org.altitudetrekguard.domain.*

// Plain data + hand-written JSON (no serialization plugin). Stored only in this phone's files (state.json).
data class Day(val day: Int, val place: String, val sleepAltM: Int, val maxAltM: Int, val lat: Double?, val lng: Double?)
data class Place(val name: String, val type: String, val altM: Int?, val lat: Double, val lng: Double, val note: String)
data class Pack(val routeName: String, val itineraryText: String, val days: List<Day>, val places: List<Place>, val source: String, val bbox: List<Double>, val builtBy: String)
data class Person(val id: String, val code: String, val name: String, val age: Int?, val lang: String, val meds: String, val notes: String, val nextCheckAt: Long?)
data class Explain(val title: String, val body: String, val source: String)
data class CheckRec(val id: String, val personId: String, val at: Long, val dayIndex: Int, val altM: Int, val lat: Double?, val lng: Double?, val words: String,
                    val scores: Scores, val tests: Tests?, val flags: List<String>, val verdict: String, val ruleIds: List<String>, val total: Int, val ams: Boolean,
                    val band: String, val explain: Explain, val calls: Int, val inferredBy: String, val descentAltM: Int?)
data class Trip(val id: String, val pack: Pack, val startDate: String, val dayOffset: Int, val contactType: String, val contactLabel: String, val createdAt: Long)
data class Job(val id: String, val type: String, val createdAt: Long, val path: String?, val data: JsonObject?, val qText: String?, val qLang: String?, val state: String, val tries: Int, val sentAt: Long?)
data class Answer(val id: String, val question: String, val answer: String, val caution: String, val sources: List<String>, val at: Long)
data class Pending(val id: String, val question: String, val at: Long)
data class State(val trip: Trip? = null, val people: List<Person> = emptyList(), val checks: List<CheckRec> = emptyList(), val trail: List<Pt> = emptyList(),
                 val jobs: List<Job> = emptyList(), val answers: List<Answer> = emptyList(), val pending: List<Pending> = emptyList(),
                 val signalSpots: List<Pt> = emptyList(), val lastSync: Long? = null)

private fun JsonObject.dd(k: String) = (this[k] as? JsonPrimitive)?.doubleOrNull
private fun JsonObject.ll(k: String) = (this[k] as? JsonPrimitive)?.longOrNull
private fun JsonObject.arr(k: String) = (this[k] as? JsonArray)?.map { it.jsonObject } ?: emptyList()
private fun JsonObjectBuilder.n(k: String, v: Number?) = put(k, v?.let { JsonPrimitive(it) } ?: JsonNull)

fun Day.toJson() = buildJsonObject { put("day", day); put("place", place); put("sleepAltM", sleepAltM); put("maxAltM", maxAltM); n("lat", lat); n("lng", lng) }
fun dayOf(o: JsonObject) = Day(o.i("day")!!, o.s("place")!!, o.i("sleepAltM")!!, o.i("maxAltM")!!, o.dd("lat"), o.dd("lng"))
fun Place.toJson() = buildJsonObject { put("name", name); put("type", type); n("altM", altM); put("lat", lat); put("lng", lng); put("note", note) }
fun placeOf(o: JsonObject) = Place(o.s("name")!!, o.s("type")!!, o.i("altM"), o.dd("lat")!!, o.dd("lng")!!, o.s("note") ?: "")
fun Pack.toJson() = buildJsonObject { put("routeName", routeName); put("itineraryText", itineraryText); put("days", JsonArray(days.map { it.toJson() })); put("places", JsonArray(places.map { it.toJson() })); put("source", source); put("bbox", JsonArray(bbox.map { JsonPrimitive(it) })); put("builtBy", builtBy) }
fun packOf(o: JsonObject) = Pack(o.s("routeName")!!, o.s("itineraryText") ?: "", o.arr("days").map(::dayOf), o.arr("places").map(::placeOf), o.s("source") ?: "", (o["bbox"] as? JsonArray)?.map { it.jsonPrimitive.double } ?: emptyList(), o.s("builtBy") ?: "demo")

private fun Scores.toJson() = buildJsonObject { put("headache", headache); put("gi", gi); put("fatigue", fatigue); put("dizziness", dizziness) }
private fun scoresOf(o: JsonObject) = Scores(o.i("headache")!!, o.i("gi")!!, o.i("fatigue")!!, o.i("dizziness")!!)
fun Tests.toJson() = buildJsonObject { put("gait", gait); n("breathsPerMin", breathsPerMin); put("observed", JsonArray(observed.map { JsonPrimitive(it) })); n("spo2", spo2) }
private fun testsOf(o: JsonObject) = Tests(o.s("gait"), o.i("breathsPerMin"), o.strings("observed"), o.i("spo2"))
private fun strs(l: List<String>) = JsonArray(l.map { JsonPrimitive(it) })

fun State.toJson(): JsonObject = buildJsonObject {
    trip?.let { t -> put("trip", buildJsonObject { put("id", t.id); put("pack", t.pack.toJson()); put("startDate", t.startDate); put("dayOffset", t.dayOffset); put("contactType", t.contactType); put("contactLabel", t.contactLabel); put("createdAt", t.createdAt) }) }
    put("people", JsonArray(people.map { p -> buildJsonObject { put("id", p.id); put("code", p.code); put("name", p.name); n("age", p.age); put("lang", p.lang); put("meds", p.meds); put("notes", p.notes); n("nextCheckAt", p.nextCheckAt) } }))
    put("checks", JsonArray(checks.map { c -> buildJsonObject {
        put("id", c.id); put("personId", c.personId); put("at", c.at); put("dayIndex", c.dayIndex); put("altM", c.altM); n("lat", c.lat); n("lng", c.lng); put("words", c.words)
        put("scores", c.scores.toJson()); put("tests", c.tests?.toJson() ?: JsonNull); put("flags", strs(c.flags)); put("verdict", c.verdict); put("ruleIds", strs(c.ruleIds))
        put("total", c.total); put("ams", c.ams); put("band", c.band); put("explain", buildJsonObject { put("title", c.explain.title); put("body", c.explain.body); put("source", c.explain.source) })
        put("calls", c.calls); put("inferredBy", c.inferredBy); n("descentAltM", c.descentAltM) } }))
    put("trail", JsonArray(trail.map { p -> buildJsonObject { put("lat", p.lat); put("lng", p.lng); n("alt", p.alt); put("t", p.t) } }))
    put("signalSpots", JsonArray(signalSpots.map { p -> buildJsonObject { put("lat", p.lat); put("lng", p.lng); put("t", p.t) } }))
    put("jobs", JsonArray(jobs.map { j -> buildJsonObject { put("id", j.id); put("type", j.type); put("createdAt", j.createdAt); put("path", j.path); put("data", j.data ?: JsonNull); put("qText", j.qText); put("qLang", j.qLang); put("state", j.state); put("tries", j.tries); n("sentAt", j.sentAt) } }))
    put("answers", JsonArray(answers.map { a -> buildJsonObject { put("id", a.id); put("question", a.question); put("answer", a.answer); put("caution", a.caution); put("sources", strs(a.sources)); put("at", a.at) } }))
    put("pending", JsonArray(pending.map { q -> buildJsonObject { put("id", q.id); put("question", q.question); put("at", q.at) } }))
    n("lastSync", lastSync)
}

fun stateOf(o: JsonObject): State = State(
    trip = (o["trip"] as? JsonObject)?.let { t -> Trip(t.s("id")!!, packOf(t["pack"]!!.jsonObject), t.s("startDate")!!, t.i("dayOffset")!!, t.s("contactType")!!, t.s("contactLabel")!!, t.ll("createdAt")!!) },
    people = o.arr("people").map { Person(it.s("id")!!, it.s("code")!!, it.s("name")!!, it.i("age"), it.s("lang")!!, it.s("meds") ?: "", it.s("notes") ?: "", it.ll("nextCheckAt")) },
    checks = o.arr("checks").map { c -> val e = c["explain"]!!.jsonObject
        CheckRec(c.s("id")!!, c.s("personId")!!, c.ll("at")!!, c.i("dayIndex")!!, c.i("altM")!!, c.dd("lat"), c.dd("lng"), c.s("words") ?: "", scoresOf(c["scores"]!!.jsonObject),
            (c["tests"] as? JsonObject)?.let(::testsOf), c.strings("flags"), c.s("verdict")!!, c.strings("ruleIds"), c.i("total")!!, c.b("ams")!!, c.s("band")!!,
            Explain(e.s("title")!!, e.s("body")!!, e.s("source")!!), c.i("calls")!!, c.s("inferredBy")!!, c.i("descentAltM")) },
    trail = o.arr("trail").map { Pt(it.dd("lat")!!, it.dd("lng")!!, it.dd("alt"), it.ll("t")!!) },
    signalSpots = o.arr("signalSpots").map { Pt(it.dd("lat")!!, it.dd("lng")!!, null, it.ll("t")!!) },
    jobs = o.arr("jobs").map { Job(it.s("id")!!, it.s("type")!!, it.ll("createdAt")!!, it.s("path"), it["data"] as? JsonObject, it.s("qText"), it.s("qLang"), it.s("state")!!, it.i("tries")!!, it.ll("sentAt")) },
    answers = o.arr("answers").map { Answer(it.s("id")!!, it.s("question")!!, it.s("answer")!!, it.s("caution")!!, it.strings("sources"), it.ll("at")!!) },
    pending = o.arr("pending").map { Pending(it.s("id")!!, it.s("question")!!, it.ll("at")!!) },
    lastSync = o.ll("lastSync"),
)

/** JsonElement -> plain Kotlin values for Firestore. */
fun JsonElement.toAny(): Any? = when (this) {
    is JsonNull -> null
    is JsonObject -> mapValues { it.value.toAny() }
    is JsonArray -> map { it.toAny() }
    is JsonPrimitive -> if (isString) content else booleanOrNull ?: longOrNull ?: doubleOrNull
}
