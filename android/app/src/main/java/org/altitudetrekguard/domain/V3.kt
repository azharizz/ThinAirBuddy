package org.altitudetrekguard.domain

import kotlinx.serialization.json.*
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.roundToInt

// v3 code features, mirrored 1:1 from web/src/domain/{plan,oxygen,track,history}.ts. Same golden cases (V3Test.kt).

// ---------------- Plan (F1/F3, §6.17) ----------------
data class PlanDay(val place: String, val altM: Int?, val visit: Boolean = false, val src: String = "manual", val lat: Double? = null, val lng: Double? = null)
data class Plan(val kind: String, val route: String?, val startPlace: String, val startAltM: Int, val days: List<PlanDay>, val startDate: String?, val editedAt: Long)
data class Warn(val lvl: String, val rule: String, val msg: String)
data class Geo(val altM: Int?, val lat: Double?, val lng: Double?)

/** routes.json: bundled routes + offline gazetteer (shared with web). */
class Routes(json: JsonObject) {
    val kinds: Map<String, Triple<String, String, List<String>>> = json["kinds"]!!.jsonObject.mapValues { (_, v) -> val o = v.jsonObject; Triple(o.s("label")!!, o.s("hint")!!, o.strings("routes")) }
    val kindIcon: Map<String, String> = json["kinds"]!!.jsonObject.mapValues { (_, v) -> v.jsonObject.s("icon") ?: "map" }
    /** Offline map areas (routes.json "maps"): id to file, bbox [w, s, e, n], bytes. */
    val maps: List<MapArea> = (json["maps"]?.jsonObject ?: JsonObject(emptyMap())).filterKeys { it != "_about" }.map { (id, v) -> val o = v.jsonObject; val b = o["bbox"]!!.jsonArray.map { it.jsonPrimitive.double }
        MapArea(id, o.s("file")!!, b[0], b[1], b[2], b[3], o["bytes"]?.jsonPrimitive?.longOrNull ?: 0L) }
    private val routes = json["routes"]!!.jsonObject
    private val gaz: Map<String, Geo> = json["gazetteer"]!!.jsonObject.mapValues { (_, v) -> val a = v.jsonArray; Geo(a[0].jsonPrimitive.intOrNull, a[1].jsonPrimitive.doubleOrNull, a[2].jsonPrimitive.doubleOrNull) }
    val named: List<Pair<String, Geo>> = gaz.filter { it.value.lat != null }.map { (k, v) -> k.split(' ').joinToString(" ") { w -> w.replaceFirstChar(Char::uppercase) } to v }
    fun names() = routes.keys.toList()
    /** "Namche Bazaar (rest)" -> namche. Unknown -> null (never invented). */
    /** Places found online on this phone (place search / map pin), kept for offline use: exact name match only. */
    private val learned = java.util.concurrent.ConcurrentHashMap<String, Geo>()
    fun placeKey(name: String) = normalize(name.replace(Regex("\\(.*?\\)"), ""))
    fun learn(name: String, altM: Int?, lat: Double, lng: Double) { val k = placeKey(name); if (k.isNotEmpty()) learned[k] = Geo(altM, lat, lng) }
    fun forgetLearned() = learned.clear()
    fun lookup(name: String): Geo? {
        val n = placeKey(name); if (n.isEmpty()) return null
        val k = gaz.keys.sortedByDescending { it.length }.firstOrNull { n == it || n.contains(it) } ?: return learned[n]
        return gaz[k]
    }
    fun plan(name: String, now: Long, startDate: String? = null): Plan {
        val r = routes[name]!!.jsonObject; val st = r["start"]!!.jsonObject
        return Plan(r.s("kind")!!, name, st.s("place")!!, st.i("altM")!!, r["days"]!!.jsonArray.map { d -> val a = d.jsonArray
            val place = a[0].jsonPrimitive.content; val g = lookup(place)
            PlanDay(place, a[1].jsonPrimitive.int, a.getOrNull(2)?.jsonPrimitive?.booleanOrNull == true, "route", g?.lat, g?.lng) }, startDate, now)
    }
    fun daysFromNames(items: List<Pair<String, Boolean>>, src: String): List<PlanDay> {
        val out = mutableListOf<PlanDay>()
        for ((place, rest) in items) {
            val prev = out.lastOrNull(); val n = place.trim()
            // A rest night = the same place as the night before (or no place); the model's own rest flag is not trusted
            // (Nano marks almost every night "rest"). Same rule as web/src/domain/plan.ts.
            fun base(s: String) = s.replace(Regex("\\s*\\(.*?\\)"), "").trim().lowercase()
            if (prev != null && (n.isEmpty() || Regex("^rest( day)?$", RegexOption.IGNORE_CASE).matches(n) || base(n) == base(prev.place))) { out += prev.copy(place = prev.place.replace(Regex("\\s*\\(rest\\)", RegexOption.IGNORE_CASE), "") + " (rest)", src = src); continue }
            if (n.isEmpty()) continue
            val g = lookup(n)
            out += PlanDay(n.split(' ').joinToString(" ") { it.replaceFirstChar(Char::uppercase) }, g?.altM, false, src, g?.lat, g?.lng)
        }
        return out
    }
}

fun planWarnings(days: List<PlanDay>, startAltM: Int, r: Rules): List<Warn?> {
    val above = r.ruleAboveM; val maxGain = r.maxSleepGainM; val maxRow = r.maxAscendingNightsInRow
    var streak = 0; var last = startAltM
    return days.mapIndexed { i, d ->
        val alt = d.altM
        if (alt == null || alt == 0) return@mapIndexed Warn("r", "R-MISSING", "Altitude missing: type it in (the app never guesses).")
        if (d.visit) return@mapIndexed Warn("i", "R-VISIT", "Day visit to ${"%,d".format(alt)} m, not a night there. Check at the top; anyone unwell takes the next car down. Heart or lung illness, or pregnancy: ask a doctor first.")
        val gain = alt - last; val next = days.getOrNull(i + 1)
        val restAfter = next?.altM != null && !next.visit && next.altM <= alt
        var w: Warn? = when {
            alt > above && gain > 1500 -> Warn("a", "R-JUMP", "+${"%,d".format(gain)} m in one go (by vehicle) can't be split. Rest 48 h, don't go higher; sleep lower first if you can (CDC).")
            alt > above && gain > maxGain -> if (restAfter) Warn("a", "R-GAIN", "+$gain m above 3,000 m (rule: max $maxGain m). A rest day follows, which helps.")
                else Warn("r", "R-GAIN", "+$gain m above 3,000 m (rule: max $maxGain m) and no rest day after.")
            else -> null
        }
        streak = if (alt > above && gain > 0) streak + 1 else 0
        if (streak > maxRow && w == null) w = Warn("a", "R-REST", "Climbing night $streak in a row above 3,000 m: add a rest day (WMS).")
        last = alt
        w
    }
}
fun addRestAfter(days: List<PlanDay>, i: Int): List<PlanDay> {
    val d = days[i]
    return days.take(i + 1) + d.copy(place = d.place.replace(Regex("\\s*\\(rest\\)", RegexOption.IGNORE_CASE), "") + " (rest)", src = "manual", visit = false) + days.drop(i + 1)
}
fun planDayIndex(p: Plan, now: Long): Int? {
    val sd = p.startDate ?: return null
    val start = LocalDate.parse(sd).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
    val i = Math.floorDiv(now - start, 86_400_000L).toInt()
    return if (i in p.days.indices) i else null
}

// ---------------- Oxygen (F12, §6.13) ----------------
data class Cylinder(val litres: Double, val startBar: Double)
data class GaugeRead(val cyl: Int, val at: Long, val gaugeBar: Double, val tempC: Double)
data class Oxygen(val cylinders: List<Cylinder> = emptyList(), val inUse: Int? = null, val since: Long? = null, val flowLpm: Double? = null, val reads: List<GaugeRead> = emptyList())
data class CylLeft(val bar: Int, val minutes: Double)
data class OxyPlan(val per: List<CylLeft>, val totalMin: Double, val flowLpm: Double, val setLpm: Double, val measured: Pair<Double, Int>?, val leak: Boolean, val lastCylinder: Boolean)

fun to15(bar: Double, tempC: Double) = bar * 288 / (273 + tempC)
fun measuredFlow(o: Oxygen): Pair<Double, Int>? {
    val i = o.inUse ?: return null
    val r = o.reads.filter { it.cyl == i }.sortedBy { it.at }
    if (r.size < 2) return null
    val a = r.first(); val b = r.last(); val min = (b.at - a.at) / 60_000.0
    if (min < 5) return null
    val lpm = (to15(a.gaugeBar, a.tempC) - to15(b.gaugeBar, b.tempC)) * o.cylinders[i].litres / min
    return if (lpm > 0) lpm to r.size else null
}
fun oxygenPlan(o: Oxygen, now: Long, reserveBar: Double = 20.0, margin: Double = 0.9, leakFactor: Double = 1.15): OxyPlan? {
    val set = o.flowLpm ?: return null
    if (set <= 0) return null
    val m = measuredFlow(o); val flow = m?.first ?: set
    val per = o.cylinders.mapIndexed { i, c ->
        var bar = c.startBar
        if (i == o.inUse) {
            val last = o.reads.filter { it.cyl == i }.maxByOrNull { it.at }
            val (b0, t0) = if (last != null) to15(last.gaugeBar, last.tempC) to last.at else c.startBar to (o.since ?: now)
            bar = b0 - flow * ((now - t0) / 60_000.0) / c.litres
        }
        bar = maxOf(0.0, bar)
        CylLeft(bar.roundToInt(), maxOf(0.0, (bar - reserveBar) * c.litres * margin / flow))
    }
    val othersEmpty = per.withIndex().none { (i, p) -> i != o.inUse && p.minutes > 0 }
    return OxyPlan(per, per.sumOf { it.minutes }, flow, set, m, m != null && m.first > set * leakFactor, o.inUse != null && othersEmpty)
}
fun oxygenWarnings(p: OxyPlan, descentMin: Int?, minToFirstLight: Int?): List<String> = buildList {
    if (descentMin != null && p.totalMin < descentMin * 1.5) add("short_descent")
    if (minToFirstLight != null && p.totalMin < minToFirstLight) add("short_night")
    if (p.lastCylinder) add("last_cylinder")
    if (p.leak) add("leak")
}
fun minutesToFirstLight(now: Long, zone: ZoneId = ZoneId.systemDefault()): Int? {
    val t = Instant.ofEpochMilli(now).atZone(zone); val h = t.hour
    if (h in 6..17) return null
    val fl = (if (h >= 18) t.plusDays(1) else t).withHour(6).withMinute(0).withSecond(0).withNano(0)
    return ((fl.toInstant().toEpochMilli() - now) / 60_000).toInt()
}

// ---------------- Track facts (F7, §6.12) ----------------
/** A breadcrumb: GPS + measured signal (0-3 bars, null = unknown) + whether data actually worked here. */
data class TrackPt(val lat: Double, val lng: Double, val alt: Double?, val t: Long, val sig: Int? = null, val data: Boolean = false)
data class Night(val date: String, val sleepAltM: Int)
data class Signal(val name: String?, val at: Long, val downMin: Int, val lat: Double, val lng: Double)
data class Facts(val nights: List<Night>, val lastNight: Night?, val curAltM: Int?, val gainTodayM: Int?, val gain2DaysM: Int?, val restNights: Int, val arrivedAt: Long?, val signal: Signal?)
data class DescentInfo(val distKm: Double, val upMin: Int, val estDownMin: Int, val name: String?, val lat: Double, val lng: Double)

private fun local(t: Long, zone: ZoneId) = Instant.ofEpochMilli(t).atZone(zone)
private fun dayOf(t: Long, zone: ZoneId) = local(t, zone).toLocalDate().toString()
private fun median(a: List<Double>): Double { val s = a.sorted(); val m = s.size / 2; return if (s.size % 2 == 1) s[m] else (s[m - 1] + s[m]) / 2 }
private fun d(a: TrackPt, b: TrackPt) = haversineM(a.lat, a.lng, b.lat, b.lng)

fun placeName(lat: Double, lng: Double, extra: List<Pair<String, Geo>>, routes: Routes, maxM: Double = 2500.0): String? =
    (extra + routes.named).filter { it.second.lat != null }.map { it.first to haversineM(lat, lng, it.second.lat!!, it.second.lng!!) }.minByOrNull { it.second }?.takeIf { it.second <= maxM }?.first

fun nights(trail: List<TrackPt>, zone: ZoneId = ZoneId.systemDefault()): List<Night> =
    trail.filter { it.alt != null && local(it.t, zone).hour.let { h -> h >= 22 || h < 5 } }
        .groupBy { if (local(it.t, zone).hour < 5) dayOf(it.t - 6 * 3_600_000, zone) else dayOf(it.t, zone) }
        .toSortedMap().map { (k, v) -> Night(k, median(v.map { it.alt!! }).roundToInt()) }

fun currentAlt(trail: List<TrackPt>): Int? = trail.filter { it.alt != null }.takeLast(3).map { it.alt!! }.takeIf { it.isNotEmpty() }?.let { median(it).roundToInt() }

/** Minutes actually walking: segments that moved >= 50 m in < 2 h (stops and nights don't count). */
fun movingMin(trail: List<TrackPt>, from: Int, to: Int): Int {
    var ms = 0L
    for (i in maxOf(1, from + 1)..to) { val dt = trail[i].t - trail[i - 1].t; if (dt <= 7_200_000 && d(trail[i - 1], trail[i]) >= 50) ms += dt }
    return (ms / 60_000).toInt()
}
/** Evening-check trigger: walked > 1 km today and stayed within 250 m for >= 15 min. */
/** Stayed within 250 m for >= 15 min at a known place (a named stop), >= 60 min anywhere else (a tea break is not an arrival). */
fun arrivedAt(trail: List<TrackPt>, now: Long, zone: ZoneId = ZoneId.systemDefault(), atStop: (TrackPt) -> Boolean = { false }): Long? {
    val today = trail.filter { dayOf(it.t, zone) == dayOf(now, zone) && local(it.t, zone).hour >= 5 }
    if (today.size < 3) return null
    var k = today.size - 1
    while (k > 0 && d(today[k - 1], today.last()) <= 250) k--
    val walked = today.take(k + 1).maxOf { d(it, today[k]) }
    return if (walked > 1000 && now - today[k].t >= (if (atStop(today[k])) 15 else 60) * 60_000L) today[k].t else null
}
fun nearestSignal(trail: List<TrackPt>, name: (TrackPt) -> String?): Signal? {
    val end = trail.lastOrNull() ?: return null
    for (j in trail.indices.reversed()) { val p = trail[j]; if (p.data && d(p, end) > 300) return Signal(name(p), p.t, (movingMin(trail, j, trail.size - 1) * 0.6).roundToInt(), p.lat, p.lng) }
    return null
}
fun descentInfo(trail: List<TrackPt>, targetAltM: Int, name: (TrackPt) -> String?): DescentInfo? {
    for (j in trail.indices.reversed()) {
        val p = trail[j]
        if (p.alt != null && p.alt <= targetAltM + 30) {
            var m = 0.0; for (i in j + 1 until trail.size) m += d(trail[i - 1], trail[i])
            val up = movingMin(trail, j, trail.size - 1)
            return DescentInfo((m / 100).roundToInt() / 10.0, up, (up * 0.6).roundToInt(), name(p), p.lat, p.lng)
        }
    }
    return null
}
fun trackFacts(trail: List<TrackPt>, now: Long, name: (TrackPt) -> String?, zone: ZoneId = ZoneId.systemDefault(), atStop: (TrackPt) -> Boolean = { false }): Facts {
    val today = dayOf(now, zone)
    val ns = nights(trail, zone).filter { it.date < today || local(now, zone).hour >= 22 }
    val past = ns.filter { it.date < today }; val last = past.lastOrNull(); val prev2 = past.getOrNull(past.size - 2)
    val cur = currentAlt(trail)
    val rest = (1 until ns.size).count { kotlin.math.abs(ns[it].sleepAltM - ns[it - 1].sleepAltM) < 50 }
    return Facts(ns, last, cur, if (cur != null && last != null) cur - last.sleepAltM else null, if (cur != null && prev2 != null) cur - prev2.sleepAltM else null, rest, arrivedAt(trail, now, zone, atStop), nearestSignal(trail, name))
}
fun factsText(f: Facts): String = listOfNotNull(
    f.nights.takeLast(3).joinToString(", ") { "${it.date.drop(5)} ${it.sleepAltM} m" }.takeIf { it.isNotEmpty() }?.let { "slept at: $it" },
    f.curAltM?.let { "now $it m" }, f.gainTodayM?.let { "${updown(it)} since last night" }, f.gain2DaysM?.let { "${updown(it)} in 2 days" }, "rest nights ${f.restNights}").joinToString("; ")

// ---------------- History (§6.14) ----------------
data class LastCheck(val at: Long, val scores: Scores, val total: Int)
private val SEV = mapOf("en" to listOf("", "mild", "moderate", "bad"), "es" to listOf("", "leve", "moderado", "fuerte"))
fun hhmm(t: Long, zone: ZoneId = ZoneId.systemDefault()) = local(t, zone).let { "%02d:%02d".format(it.hour, it.minute) }
fun opener(last: LastCheck?, lang: String, zone: ZoneId = ZoneId.systemDefault()): String {
    val es = lang == "es"
    if (last == null) return if (es) "¿Cómo te sientes? ¿Dolor de cabeza, náuseas o poco apetito, cansancio, mareo?" else "How do you feel? Any headache, nausea or poor appetite, tiredness, dizziness?"
    val t = hhmm(last.at, zone); val h = last.scores.headache
    return if (es) { if (h > 0) "A las $t tenías dolor de cabeza ${SEV["es"]!![h]}. ¿Está mejor, igual o peor? ¿Náuseas, cansancio, mareo?" else "A las $t estabas ${if (last.total > 0) "un poco cansada o cansado" else "bien"}, sin dolor de cabeza. ¿Cómo te sientes ahora? ¿Te duele la cabeza?" }
    else { if (h > 0) "At $t you had a ${SEV["en"]!![h]} headache. Better, same or worse? Any nausea, tiredness, dizziness?" else "At $t you felt ${if (last.total > 0) "a bit tired" else "fine"}, no headache. How do you feel now? Any headache?" }
}
fun lastCheckText(last: LastCheck?, zone: ZoneId = ZoneId.systemDefault()) = last?.let { "last check ${hhmm(it.at, zone)}: headache ${it.scores.headache}, nausea ${it.scores.gi}, fatigue ${it.scores.fatigue}, dizziness ${it.scores.dizziness} (0-3)" } ?: "no earlier check"

private val WORD_NUM = mapOf("one" to "1", "two" to "2", "three" to "3", "four" to "4", "five" to "5", "six" to "6", "seven" to "7", "eight" to "8", "nine" to "9", "ten" to "10", "half" to "0.5",
    "uno" to "1", "una" to "1", "dos" to "2", "tres" to "3", "cuatro" to "4", "cinco" to "5", "seis" to "6", "siete" to "7", "ocho" to "8", "nueve" to "9", "diez" to "10")
/** Numbers the person actually said, as digits ("two litres" -> 2). Anything else the AI writes becomes "?". */
fun spokenNumbers(t: String): Set<String> = (Regex("\\d+(?:[.,]\\d+)?").findAll(t).map { it.value } + t.lowercase().split(Regex("[^a-záéíóúñ]+")).mapNotNull { WORD_NUM[it] }).toSet()
fun keepSaidNumbers(detail: String, said: Set<String>) = detail.replace(Regex("\\d+(?:[.,]\\d+)?")) { if (it.value in said) it.value else "?" }

data class MapArea(val id: String, val file: String, val west: Double, val south: Double, val east: Double, val north: Double, val bytes: Long) {
    fun has(lat: Double, lng: Double) = lng in west..east && lat in south..north
}

/** Signed metres as words: a small model misreads "gain -261 m" as a climb. */
private fun updown(m: Int): String = if (m > 0) "went up $m m" else if (m < 0) "went down ${-m} m" else "same altitude"
