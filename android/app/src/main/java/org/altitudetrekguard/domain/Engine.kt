package org.altitudetrekguard.domain

import kotlinx.serialization.json.*
import java.text.Normalizer
import java.util.Calendar
import java.util.TimeZone
import kotlin.math.*

// The rules engine: every DECISION lives here as plain code from published guidelines (PRODUCT.md §5.4).
// AI never decides. 1:1 mirror of web/src/domain/engine.ts; both run shared/fixtures/setB..E.

/** shared/rules/defaults.json (Remote Config can override it). */
class Rules(val json: JsonObject) {
    private fun o(k: String) = json[k]!!.jsonObject
    val amsMin = o("lls").i("amsMin")!!
    val headacheMin = o("lls").i("headacheMin")!!
    val bands = o("lls")["bands"]!!.jsonObject.mapValues { it.value.jsonArray.map { x -> x.jsonPrimitive.int } }
    val ruleAboveM = o("plan").i("ruleAboveM")!!
    val maxSleepGainM = o("plan").i("maxSleepGainM")!!
    val maxAscendingNightsInRow = o("plan").i("maxAscendingNightsInRow")!!
    val minDropM = o("descent").i("minDropM")!!
    val maxDropM = o("descent").i("maxDropM")!!
    val breathWarnPerMin = o("breath").i("warnPerMin")!!
    val recheckHours = o("recheckHours").mapValues { it.value.jsonPrimitive.double }
    val tokenBudget = json.i("tokenBudget")!!
    val checkBudget = o("callBudget").i("check")!!
    val deviceMs = o("timeouts").i("deviceMs")!!.toLong()
    val cloudMs = o("timeouts").i("cloudMs")!!.toLong()
    val accuracyBarPoints = json.i("accuracyBarPoints")!!
    val models = o("models").mapValues { it.value.jsonPrimitive.content }
    val routerPolicy = o("routerPolicy").mapValues { (_, v) -> v.jsonObject.let { TaskPolicy(it.b("sensitive")!!, it.b("cloudOnly")!!, it.s("schema")!!, it.s("model")!!, it.d("deviceAccuracy"), it.d("cloudAccuracy"), it.s("grounding"), it.i("deviceMs")?.toLong()) } }
    val ruleText = o("ruleText").mapValues { it.value.jsonPrimitive.content }
    val redFlagRule = o("redFlagRule").mapValues { it.value.jsonPrimitive.content }
    val negations = json.strings("negations")
    val redFlagKeywords = o("redFlagKeywords").mapValues { it.value.jsonArray.map { x -> x.jsonPrimitive.content } }
    val redFlagHintKeywords = o("redFlagHintKeywords").filterKeys { it != "_about" }.mapValues { it.value.jsonArray.map { x -> x.jsonPrimitive.content } }
    val medicineWords = json.strings("medicineWords")
    val outboxPriority = o("outboxPriority").mapValues { it.value.jsonPrimitive.int }
    val morningHour = o("reminders").i("morningHour")!!
    val eveningAfterArrivalMin = o("reminders").i("eveningAfterArrivalMin")!!
    val overdueHours = o("followers").i("overdueHours")!!
    val coldTipBelowC = o("cold").i("tipBelowC")!!
    companion object { fun parse(text: String) = Rules(Json.parseToJsonElement(text).jsonObject) }
}

data class Scores(val headache: Int, val gi: Int, val fatigue: Int, val dizziness: Int) {
    fun with(symptom: String, v: Int) = when (symptom) { "headache" -> copy(headache = v); "gi" -> copy(gi = v); "fatigue" -> copy(fatigue = v); else -> copy(dizziness = v) }
    companion object { val ZERO = Scores(0, 0, 0, 0); fun of(a: List<Int>) = Scores(a[0], a[1], a[2], a[3]) }
}
data class Lls(val total: Int, val ams: Boolean, val band: String)
data class Tests(val gait: String?, val breathsPerMin: Int?, val observed: List<String>, val spo2: Int? = null)
data class Prev(val total: Int, val ams: Boolean)
data class Decision(val verdict: String, val ruleIds: List<String>, val total: Int, val ams: Boolean, val band: String)

/** Lowercase, strip accents, keep letters/digits/apostrophes, single spaces. */
fun normalize(s: String): String = Normalizer.normalize(s.lowercase(), Normalizer.Form.NFD).replace(Regex("\\p{Mn}+"), "")
    .replace('’', '\'').replace('`', '\'').replace(Regex("[^a-z0-9' ]+"), " ").replace(Regex("\\s+"), " ").trim()

private fun findPhrase(text: String, phrase: String, negations: List<String>): Boolean {
    val t = " $text "; val p = " ${normalize(phrase)} "
    var i = t.indexOf(p)
    while (i >= 0) {
        val before = t.substring(0, i).trim().split(' ').takeLast(3)
        if (before.none { it in negations }) return true
        i = t.indexOf(p, i + 1)
    }
    return false
}

/** Step 0 of every check: red-flag words found by code, before any AI. */
fun scanRedFlags(text: String, r: Rules): List<String> {
    val t = normalize(text)
    return r.redFlagKeywords.filter { (_, phrases) -> phrases.any { findPhrase(t, it, r.negations) } }.keys.toList()
}

/** Ambiguous words ("wobbly legs"): never a red flag by themselves, they make the walk test required. */
fun scanHints(text: String, r: Rules): List<String> {
    val t = normalize(text)
    return r.redFlagHintKeywords.filter { (_, phrases) -> phrases.any { findPhrase(t, it, r.negations) } }.keys.toList()
}

/** 2018 Lake Louise AMS score: AMS = total >= 3 including >= 1 point of headache. */
fun lls(s: Scores, r: Rules): Lls {
    val total = s.headache + s.gi + s.fatigue + s.dizziness
    val ams = total >= r.amsMin && s.headache >= r.headacheMin
    val band = when { !ams -> "none"; total >= r.bands.getValue("severe")[0] -> "severe"; total >= r.bands.getValue("moderate")[0] -> "moderate"; else -> "mild" }
    return Lls(total, ams, band)
}

fun testFlags(t: Tests, r: Rules): List<String> {
    val f = mutableListOf<String>()
    if (t.gait == "wobbly" || t.gait == "cannot") f += "ataxia"
    if (t.breathsPerMin != null && t.breathsPerMin > r.breathWarnPerMin) f += "fast_breathing"
    t.observed.forEach { if (it !in f) f += it }
    return f
}
fun breathsPerMin(c1: Int, c2: Int? = null) = if (c2 == null) c1 * 2 else c1 + c2

fun needTests(s: Scores, hints: List<String>, codeFlags: List<String>, r: Rules): Boolean {
    if (codeFlags.isNotEmpty()) return false
    return hints.isNotEmpty() || lls(s, r).ams || s.dizziness >= 2 || s.fatigue >= 2
}

fun decideVerdict(s: Scores, flags: List<String>, prev: Prev?, r: Rules): Decision {
    val l = lls(s, r)
    if (flags.isNotEmpty()) return Decision("go_down", flags.map { r.redFlagRule.getValue(it) }.distinct(), l.total, l.ams, l.band)
    if (l.ams && prev?.ams == true && l.total > prev.total) return Decision("go_down", listOf("R-WORSE"), l.total, l.ams, l.band)
    if (l.ams) return Decision("no_higher", listOf("R-AMS"), l.total, l.ams, l.band)
    return Decision("ok", listOf("R-OK"), l.total, l.ams, l.band)
}

data class PlanWarnings(val gain: List<Int>, val rest: List<Int>)
fun checkPlan(sleep: List<Int>, r: Rules): PlanWarnings {
    val gain = mutableListOf<Int>(); val rest = mutableListOf<Int>()
    var streak = 0
    for (i in 1 until sleep.size) {
        val cur = sleep[i]; val prev = sleep[i - 1]
        if (cur > r.ruleAboveM && cur - prev > r.maxSleepGainM) gain += i
        streak = if (cur > prev && cur > r.ruleAboveM) streak + 1 else 0
        if (streak > r.maxAscendingNightsInRow) rest += i
    }
    return PlanWarnings(gain, rest)
}

fun tomorrowWarnings(sleep: List<Int>, today: Int, todayVerdicts: List<String>, r: Rules): List<String> {
    val t = today + 1
    if (t >= sleep.size) return emptyList()
    val plan = checkPlan(sleep, r); val w = mutableListOf<String>()
    if (t in plan.gain) w += "R-GAIN"
    if (t in plan.rest) w += "R-REST"
    if (sleep[t] > sleep[today] && todayVerdicts.any { it != "ok" }) w += "R-PERSON"
    return w
}

fun descentTarget(currentAltM: Int, okAlts: List<Int>, packSleepAlts: List<Int>, r: Rules): Int {
    val ok = okAlts.firstOrNull { currentAltM - it >= r.minDropM }
    val lower = packSleepAlts.filter { currentAltM - it >= r.minDropM }
    val target = ok ?: lower.maxOrNull() ?: (currentAltM - r.minDropM)
    return max(target, currentAltM - r.maxDropM)
}

fun isMedicineQuestion(text: String, r: Rules): Boolean {
    val t = " ${normalize(text)} "
    return r.medicineWords.any { t.contains(" ${normalize(it)} ") }
}

fun smsEncode(trip: String, person: String, verdict: String, total: Int?, flags: List<String>, lat: Double?, lng: Double?, at: Long, altM: Int? = null): String {
    val c = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply { timeInMillis = at }
    val hhmm = "%02d%02d".format(c.get(Calendar.HOUR_OF_DAY), c.get(Calendar.MINUTE))
    val s = "TAB EVAC $trip $person ${verdict.uppercase()} LLS${total ?: "-"} ${flags.joinToString("+").ifEmpty { "-" }}${altM?.let { " ${it}m" } ?: ""} ${if (lat != null && lng != null) "${"%.4f".format(java.util.Locale.US, lat)},${"%.4f".format(java.util.Locale.US, lng)}" else "GPS?"} ${hhmm}Z"
    return s.take(160)
}

// ---- geo ----
data class Pt(val lat: Double, val lng: Double, val alt: Double? = null, val t: Long = 0)
fun haversineM(aLat: Double, aLng: Double, bLat: Double, bLng: Double): Double {
    val rad = PI / 180; val dLat = (bLat - aLat) * rad; val dLng = (bLng - aLng) * rad
    val h = sin(dLat / 2).pow(2) + cos(aLat * rad) * cos(bLat * rad) * sin(dLng / 2).pow(2)
    return 2 * 6371000 * asin(sqrt(h))
}
fun addTrailPoint(trail: List<Pt>, p: Pt, minMoveM: Double = 25.0, minGapMs: Long = 120_000): List<Pt> {
    val last = trail.lastOrNull()
    if (last != null && haversineM(last.lat, last.lng, p.lat, p.lng) < minMoveM && p.t - last.t < minGapMs) return trail
    return trail + p
}
