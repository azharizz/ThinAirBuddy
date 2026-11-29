package org.altitudetrekguard.features

import kotlinx.coroutines.delay
import org.altitudetrekguard.domain.*
import java.time.ZonedDateTime
import java.time.Instant
import java.time.ZoneId

// Demo trip (synthetic people only): the same as web/src/features/demo.ts. Dawa's EBC group, 3 days of replayed GPS
// track ending in Dingboche today, morning checks done. Everything after loading is the real app.
object Demo {
    private data class Wp(val name: String, val lat: Double, val lng: Double, val alt: Double, val data: Boolean = false)
    private val YESTERDAY = listOf(Wp("Namche", 27.8048, 86.714, 3440.0, true), Wp("Kyangjuma", 27.8195, 86.7349, 3550.0), Wp("Phunki Tenga", 27.8312, 86.7489, 3250.0), Wp("Tengboche", 27.8362, 86.7642, 3867.0))
    private val TODAY = listOf(Wp("Tengboche", 27.8362, 86.7642, 3867.0), Wp("Deboche", 27.8326, 86.7765, 3820.0), Wp("Pangboche", 27.8573, 86.7946, 3985.0, true), Wp("Somare", 27.87, 86.81, 4010.0), Wp("Orsho", 27.88, 86.82, 4190.0), Wp("Dingboche", 27.892, 86.831, 4410.0))
    private const val MIN = 60_000L
    private fun walk(w: List<Wp>, start: Long, end: Long): List<TrackPt> {
        val out = mutableListOf<TrackPt>(); val seg = (end - start) / (w.size - 1)
        for (i in 0 until w.size - 1) { val a = w[i]; val b = w[i + 1]; val n = maxOf(1L, seg / (10 * MIN)).toInt()
            for (k in 0 until n) { val f = k.toDouble() / n
                out += TrackPt(a.lat + (b.lat - a.lat) * f, a.lng + (b.lng - a.lng) * f, Math.round(a.alt + (b.alt - a.alt) * f).toDouble(), start + i * seg + (f * seg).toLong(), if (k == 0 && a.data) 3 else 0, k == 0 && a.data) } }
        w.last().let { out += TrackPt(it.lat, it.lng, it.alt, end, 1, false) }
        return out
    }
    private fun stay(w: Wp, from: Long, to: Long) = generateSequence(from) { it + 30 * MIN }.takeWhile { it <= to }.map { TrackPt(w.lat, w.lng, w.alt, it, 0, false) }.toList()
    private fun at(base: ZonedDateTime, dayOff: Long, h: Int, m: Int = 0) = base.plusDays(dayOff).withHour(h).withMinute(m).withSecond(0).withNano(0).toInstant().toEpochMilli()

    fun load(app: TrekApp) {
        val now = app.now(); val base = Instant.ofEpochMilli(now).atZone(ZoneId.systemDefault())
        var arrive = now - 50 * MIN; var leave = arrive - 250 * MIN
        val earliest = at(base, 0, 5, 30)
        if (leave < earliest) { leave = earliest; arrive = maxOf(leave + 60 * MIN, minOf(arrive, now - 20 * MIN)) }
        val trail = (stay(YESTERDAY[0], at(base, -2, 20), at(base, -1, 7, 30)) + walk(YESTERDAY, at(base, -1, 8), at(base, -1, 12, 30)) +
            stay(YESTERDAY[3], at(base, -1, 13), minOf(leave - 30 * MIN, at(base, 0, 7, 30))) + walk(TODAY, leave, arrive) + stay(TODAY[5], arrive + 10 * MIN, now - 5 * MIN)).sortedBy { it.t }
        val people = listOf(
            Person("demo-sofia", "P1", "Sofia", 58, "es", "blood-pressure tablet (amlodipine), daily", "first time at altitude", "none"),
            Person("demo-tom", "P2", "Tom", 26, "en", "", "wants to skip the rest day", "companion"),
            Person("demo-dawa", "P3", "Dawa", 31, "en", "", "guide, holds the group phone", "this", true))
        val morning = minOf(at(base, 0, 7, 10), leave - 20 * MIN); val evening = at(base, -1, 18, 30)
        fun chk(id: String, pid: String, t: Long, s: List<Int>) = CheckRec(id, pid, t, 3867, 27.8362, 86.7642, "", Scores(s[0], s[1], s[2], s[3]), null, emptyList(), "ok", listOf("R-OK"),
            s.sum(), false, "none", Explain("OK to continue", "", "template"), 0, "form")
        val checks = listOf(chk("d1", "demo-sofia", evening, listOf(0, 0, 1, 0)), chk("d2", "demo-tom", evening + 3 * MIN, listOf(0, 0, 0, 0)), chk("d3", "demo-dawa", evening + 5 * MIN, listOf(0, 0, 0, 0)),
            chk("d4", "demo-sofia", morning, listOf(0, 0, 1, 0)), chk("d5", "demo-tom", morning + 3 * MIN, listOf(0, 0, 0, 0)), chk("d6", "demo-dawa", morning + 5 * MIN, listOf(0, 0, 0, 0)))
        val startDate = base.plusDays(-4).toLocalDate().toString()
        val pang = trail.firstOrNull { it.data && it.t > leave }
        app.replace { s -> s.copy(plan = app.routes.plan("EBC classic", now, startDate), people = people, checks = checks, trail = trail, jobs = emptyList(), answers = emptyList(), events = emptyList(),
            descent = null, suggestion = null, recheckedAt = 0, report = null, reviewed = emptyMap(), reviews = emptyMap(), summaries = emptyMap(),
            oxygen = Oxygen(listOf(Cylinder(4.0, 300.0), Cylinder(4.0, 300.0))), lastSync = pang?.t, lastSyncPlace = pang?.let { "Pangboche" }, groupCode = "TAB-EBC7", shareNames = true) }
        app.recordPosition(TrackPt(27.892, 86.831, 4410.0, now - 4 * MIN))
        app.queueTrip()
        for (c in checks) app.queueCheck(c, people.first { it.id == c.personId })
    }

    /** Demo only: walk back down the recorded trail (the way down = the way up, reversed). Reaching a spot where data
     *  worked on the way up turns the simulated "no signal" off, as in the field. */
    suspend fun walkDown(app: TrekApp) {
        val d = app.state.descent ?: return
        val back = app.state.trail.reversed().filterIndexed { i, p -> i == 0 || p.data || kotlin.math.abs((p.alt ?: 0.0) - (app.state.trail.reversed()[i - 1].alt ?: 0.0)) > 8 }
        for (p in back.drop(1)) {
            app.recordPosition(p.copy(t = app.now(), data = false), replay = true)
            if (p.data && app.state.forceOffline) { app.setForceOffline(false); app.syncNow() }
            if ((p.alt ?: 0.0) <= d.targetAltM) { // reached the target altitude: stand still for two more fixes (altitude = median of the last 3)
                for (k in 1..2) app.recordPosition(p.copy(t = app.now() + k * 130_000L, data = false), replay = true)
                break
            }
            delay(900)
        }
    }
}
