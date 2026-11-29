package org.altitudetrekguard.features

import kotlinx.serialization.json.*
import org.altitudetrekguard.domain.*
import org.altitudetrekguard.ports.ConnectivityPort
import org.altitudetrekguard.ports.SyncPort

// Same pipelines as web/src/features/{check,outbox}.ts.

// ---- Check: max 3 Nano calls, code decides ----
data class WordsResult(val codeFlags: List<String>, val scores: Scores?, val hints: List<String>, val source: String,
                       val followup: Pair<String, String>?, val needForm: Boolean, val needTests: Boolean, val calls: Int)
data class Outcome(val d: Decision, val flags: List<String>, val scores: Scores, val explain: Explain, val calls: Int, val inferredBy: String)

private fun madeCall(s: String) = s !in setOf("no_device", "queued", "blocked")
private fun langName(l: String) = if (l == "es") "Spanish" else "English"

/** context: the last check + ~150-token track facts (code-made), so "worse than before" is understood. Never names. */
suspend fun analyzeWords(text: String, lang: String, router: InferenceRouter, rules: Rules, context: String = "no earlier check"): WordsResult {
    val codeFlags = scanRedFlags(text, rules); val codeHints = scanHints(text, rules)
    if (codeFlags.isNotEmpty()) return WordsResult(codeFlags, null, emptyList(), "code", null, false, false, 0)
    val r = router.run("extract", text, Extra(mapOf("context" to context)))
    if (r.status != "ok" && r.status != "draft") return WordsResult(emptyList(), null, codeHints, "form", null, true, codeHints.isNotEmpty(), if (madeCall(r.status)) 1 else 0)
    val o = r.data!!
    val scores = Scores(o.i("headache")!!, o.i("gi")!!, o.i("fatigue")!!, o.i("dizziness")!!)
    val hints = (codeHints + o.strings("hints")).distinct()
    var calls = 1
    var followup: Pair<String, String>? = null
    if (o.b("unclear") == true) {
        val f = router.run("followup", text, Extra(mapOf("lang" to langName(lang))))
        if (madeCall(f.status)) calls++
        followup = if (f.status == "ok") f.data!!.s("symptom")!! to f.data.s("question")!! else Templates.followup(lang)
    }
    return WordsResult(emptyList(), scores, hints, r.source ?: "device", followup, false, needTests(scores, hints, emptyList(), rules), calls)
}

suspend fun finishCheck(scores: Scores?, codeFlags: List<String>, tests: Tests?, prev: Prev?, lang: String, callsSoFar: Int, inferredBy: String, router: InferenceRouter, rules: Rules, facts: String = ""): Outcome {
    val s = scores ?: Scores.ZERO
    val flags = (codeFlags + (tests?.let { testFlags(it, rules) } ?: emptyList())).distinct()
    val d = decideVerdict(s, flags, prev, rules)
    val (tt, tb) = Templates.get(d.verdict, lang)
    var explain = Explain(tt, tb, "template")
    var calls = callsSoFar
    if (calls < rules.checkBudget) {
        val facts = buildJsonObject { put("decision", d.verdict); put("score", d.total); put("band", d.band); put("reasons", JsonArray(d.ruleIds.map { JsonPrimitive(rules.ruleText[it]) })); put("trip", facts) }.toString()
        val e = router.run("explain", facts, Extra(mapOf("lang" to langName(lang))))
        if (madeCall(e.status)) calls++
        if (e.status == "ok" && e.source != null) explain = Explain(e.data!!.s("title")!!, e.data.s("body")!!, e.source)
    }
    return Outcome(d, flags, s, explain, calls, inferredBy)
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
        } catch (e: Exception) { byId[j.id] = j.copy(state = "failed", tries = j.tries + 1)
            if (e is kotlinx.coroutines.TimeoutCancellationException) break } // signal too weak right now: the rest waits for the next pass
    }
    return FlushResult(byId.values.toList(), answers, true, sent)
}
