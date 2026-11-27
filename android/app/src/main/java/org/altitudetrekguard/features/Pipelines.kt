package org.altitudetrekguard.features

import kotlinx.serialization.json.*
import org.altitudetrekguard.domain.*
import org.altitudetrekguard.ports.ConnectivityPort
import org.altitudetrekguard.ports.SyncPort

// Same pipelines as web/src/features/{check,pack,outbox}.ts.

// ---- Check: max 3 Nano calls, code decides ----
data class WordsResult(val codeFlags: List<String>, val scores: Scores?, val hints: List<String>, val source: String,
                       val followup: Pair<String, String>?, val needForm: Boolean, val needTests: Boolean, val calls: Int)
data class Outcome(val d: Decision, val flags: List<String>, val scores: Scores, val explain: Explain, val calls: Int, val inferredBy: String)

private fun madeCall(s: String) = s !in setOf("no_device", "queued", "blocked")
private fun langName(l: String) = if (l == "es") "Spanish" else "English"

suspend fun analyzeWords(text: String, lang: String, router: InferenceRouter, rules: Rules): WordsResult {
    val codeFlags = scanRedFlags(text, rules)
    if (codeFlags.isNotEmpty()) return WordsResult(codeFlags, null, emptyList(), "code", null, false, false, 0)
    val r = router.run("extract", text)
    if (r.status != "ok" && r.status != "draft") return WordsResult(emptyList(), null, emptyList(), "form", null, true, false, if (madeCall(r.status)) 1 else 0)
    val o = r.data!!
    val scores = Scores(o.i("headache")!!, o.i("gi")!!, o.i("fatigue")!!, o.i("dizziness")!!)
    val hints = o.strings("hints")
    var calls = 1
    var followup: Pair<String, String>? = null
    if (o.b("unclear") == true) {
        val f = router.run("followup", text, Extra(mapOf("lang" to langName(lang))))
        if (madeCall(f.status)) calls++
        followup = if (f.status == "ok") f.data!!.s("symptom")!! to f.data.s("question")!! else Templates.followup(lang)
    }
    return WordsResult(emptyList(), scores, hints, r.source ?: "device", followup, false, needTests(scores, hints, emptyList(), rules), calls)
}

suspend fun finishCheck(scores: Scores?, codeFlags: List<String>, tests: Tests?, prev: Prev?, lang: String, callsSoFar: Int, inferredBy: String, router: InferenceRouter, rules: Rules): Outcome {
    val s = scores ?: Scores.ZERO
    val flags = (codeFlags + (tests?.let { testFlags(it, rules) } ?: emptyList())).distinct()
    val d = decideVerdict(s, flags, prev, rules)
    val (tt, tb) = Templates.get(d.verdict, lang)
    var explain = Explain(tt, tb, "template")
    var calls = callsSoFar
    if (calls < rules.checkBudget) {
        val facts = buildJsonObject { put("decision", d.verdict); put("score", d.total); put("band", d.band); put("reasons", JsonArray(d.ruleIds.map { JsonPrimitive(rules.ruleText[it]) })) }.toString()
        val e = router.run("explain", facts, Extra(mapOf("lang" to langName(lang))))
        if (madeCall(e.status)) calls++
        if (e.status == "ok" && e.source != null) explain = Explain(e.data!!.s("title")!!, e.data.s("body")!!, e.source)
    }
    return Outcome(d, flags, s, explain, calls, inferredBy)
}

// ---- Trek Pack agent: <= 3 cloud rounds, code validates ----
data class PackResult(val status: String, val pack: Pack?, val calls: Int, val warnings: PlanWarnings, val errors: List<String>)

fun validateDays(days: List<Day>): List<String> {
    val e = mutableListOf<String>()
    if (days.isEmpty()) e += "no days"
    days.forEachIndexed { i, d -> if (d.day != i) e += "day $i: expected day number $i"; if (d.maxAltM < d.sleepAltM) e += "day $i: maxAltM < sleepAltM" }
    return e
}

suspend fun buildPack(itinerary: String, router: InferenceRouter, rules: Rules): PackResult {
    var calls = 0
    val empty = PlanWarnings(emptyList(), emptyList())
    val read = router.run("packRead", itinerary); calls++
    if (read.status == "queued") return PackResult("needs_signal", null, 0, empty, listOf("no signal"))
    var plan = if (read.status == "ok") read.data else null
    var days = plan?.let { p -> p["days"]!!.jsonArray.map { dayOf(it.jsonObject) } } ?: emptyList()
    var errors = if (plan != null) validateDays(days) else read.errors.ifEmpty { listOf("invalid") }
    if (errors.isNotEmpty()) {
        val fix = router.run("packFix", read.raw ?: plan.toString(), Extra(mapOf("errors" to errors.joinToString("; ")))); calls++
        plan = if (fix.status == "ok") fix.data else null
        days = plan?.let { p -> p["days"]!!.jsonArray.map { dayOf(it.jsonObject) } } ?: emptyList()
        errors = if (plan != null) validateDays(days) else fix.errors.ifEmpty { listOf("invalid") }
        if (errors.isNotEmpty()) return PackResult("failed", null, calls, empty, errors)
    }
    val anchor = days.firstOrNull { it.lat != null && it.sleepAltM > 2000 } ?: days.firstOrNull { it.lat != null }
    val route = days.joinToString("\n") { "day ${it.day}: ${it.place} (${it.sleepAltM} m)" }
    val pl = router.run("packPlaces", route, Extra(lat = anchor?.lat?.let { Math.round(it * 100) / 100.0 }, lng = anchor?.lng?.let { Math.round(it * 100) / 100.0 })); calls++
    val pts = days.filter { it.lat != null && it.lng != null }
    val places = if (pl.status == "ok") pl.data!!["places"]!!.jsonArray.map { placeOf(it.jsonObject) }
        .filter { p -> pts.isEmpty() || pts.minOf { haversineM(p.lat, p.lng, it.lat!!, it.lng!!) } <= 25_000 } else emptyList()
    val lats = pts.map { it.lat!! } + places.map { it.lat }; val lngs = pts.map { it.lng!! } + places.map { it.lng }
    val bbox = if (lats.isEmpty()) emptyList() else listOf(lngs.min() - 0.04, lats.min() - 0.04, lngs.max() + 0.04, lats.max() + 0.04)
    val pack = Pack(plan!!.s("routeName") ?: "My trek", itinerary, days, places, "Built by Gemini with Google Maps grounding. Check altitudes with your guide.", bbox, "cloud")
    return PackResult("ok", pack, calls, checkPlan(days.map { it.sleepAltM }, rules), if (pl.status == "ok") emptyList() else listOf("places: ${pl.status}"))
}

// ---- Outbox: evac > checks > questions; sent automatically when signal returns ----
data class FlushResult(val jobs: List<Job>, val answers: List<Answer>, val online: Boolean, val sent: Int)

fun orderJobs(jobs: List<Job>, prio: Map<String, Int>) = jobs.filter { it.state != "sent" }.sortedWith(compareBy({ prio[it.type] ?: prio.getValue("other") }, { it.createdAt }))

suspend fun flush(jobs: List<Job>, sync: SyncPort, connectivity: ConnectivityPort, router: InferenceRouter, prio: Map<String, Int>, now: () -> Long): FlushResult {
    if (!connectivity.check()) return FlushResult(jobs, emptyList(), false, 0)
    val byId = LinkedHashMap(jobs.associateBy { it.id })
    val answers = mutableListOf<Answer>(); var sent = 0
    for (j in orderJobs(jobs, prio)) {
        try {
            if (j.type == "question") {
                val r = router.run("medq", j.qText, Extra(mapOf("lang" to langName(j.qLang ?: "en"))))
                if (r.status != "ok") error(r.status)
                answers += Answer(j.id, j.qText!!, r.data!!.s("answer")!!, r.data.s("caution")!!, r.places.mapNotNull { it.uri }, now())
            } else @Suppress("UNCHECKED_CAST") sync.put(j.path!!, (j.data!!.toAny() as Map<String, Any?>) + ("updatedAt" to now()))
            byId[j.id] = j.copy(state = "sent", sentAt = now()); sent++
        } catch (e: Exception) { byId[j.id] = j.copy(state = "failed", tries = j.tries + 1) }
    }
    return FlushResult(byId.values.toList(), answers, true, sent)
}
