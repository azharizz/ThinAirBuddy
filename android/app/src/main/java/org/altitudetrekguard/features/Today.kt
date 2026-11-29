package org.altitudetrekguard.features

import org.altitudetrekguard.domain.*
import java.time.Instant
import java.time.ZoneId

// Today = the day as a timeline with one NOW step and one "Next" button (PRODUCT.md §6.15, §6.18). Same as web/src/features/today.ts.
// Next priority: going down -> night re-check due -> check due (in person / evening / morning) -> plan change -> medicine answer.
data class Due(val key: String, val kind: String, val person: Person?, val why: String)
data class Next(val label: String, val to: String)
data class Step(val id: String, val state: String, val title: String, val sub: String)

private fun hour(t: Long) = Instant.ofEpochMilli(t).atZone(ZoneId.systemDefault()).hour
private fun startOfDay(t: Long, h: Int = 0) = Instant.ofEpochMilli(t).atZone(ZoneId.systemDefault()).withHour(h).withMinute(0).withSecond(0).withNano(0).toInstant().toEpochMilli()

fun dueNow(app: TrekApp): List<Due> {
    val s = app.state; val now = app.now(); val f = app.facts(); val out = mutableListOf<Due>()
    s.descent?.takeIf { it.nextAt <= now }?.let { d -> out += Due("descent:${d.nextAt}", "descent", s.people.firstOrNull { it.id == d.personId }, "30-min re-check while going down.") }
    for (p in s.people) if (p.nextCheckAt != null && p.nextCheckAt <= now && s.descent == null)
        out += Due("night:${p.id}:${p.nextCheckAt}", "night", p, "They were amber. Oxygen is lowest during sleep, so it often gets worse at night.")
    for (p in s.people) {
        if (out.any { it.person?.id == p.id }) continue
        val last = app.latest(p.id)
        if (last?.by == "companion" && last.verdict != "ok") { out += Due("inperson:${last.id}", "in_person", p, "Self-check ${last.total}/12 on their own phone. Check in person: the walk test matters."); continue }
        if (f.arrivedAt != null && now - f.arrivedAt >= app.rules.eveningAfterArrivalMin * 60_000L && (last == null || last.at < f.arrivedAt))
            out += Due("evening:${p.id}:${f.arrivedAt}", "evening", p, "Altitude sickness usually starts 2–12 h after arriving higher (CDC).")
        else if (f.arrivedAt == null && hour(now) in app.rules.morningHour until 12 && (last == null || last.at < startOfDay(now, 4)) && s.checks.isNotEmpty())
            out += Due("morning:${p.id}:${startOfDay(now)}", "morning", p, "Morning check before you walk higher.")
    }
    return out
}

fun nextAction(app: TrekApp): Next? {
    val s = app.state; val due = dueNow(app)
    fun first(n: String) = n.substringBefore(' ')
    if (s.descent != null) return Next("Back to going down", "down")
    // A "go down" result nobody has acted on yet: the most important button, until the descent starts.
    s.people.firstNotNullOfOrNull { p -> app.latest(p.id)?.takeIf { it.verdict == "go_down" && it.at > (s.descentEndedAt ?: 0L) }?.let { p to it } }
        ?.let { (p, c) -> return Next("Start going down with ${first(p.name)}", "result:${c.id}") }
    due.firstOrNull { it.kind == "night" }?.let { return Next("Re-check ${first(it.person!!.name)} now", "check:${it.person.id}") }
    (due.firstOrNull { it.kind == "in_person" } ?: due.firstOrNull { it.kind == "evening" || it.kind == "morning" })?.let {
        return Next(if (it.kind == "in_person") "Check ${first(it.person!!.name)} in person" else "Check ${first(it.person!!.name)}", "check:${it.person.id}") }
    if (s.suggestion?.items?.isNotEmpty() == true) return Next("Review plan change (cloud)", "today")
    s.answers.firstOrNull { !it.read }?.let { return Next("Read medicine answer", "answer:${it.id}") }
    if (s.people.isEmpty()) return Next("Add the people with you", "plan")
    return null
}

fun timeline(app: TrekApp): List<Step> {
    val s = app.state; val now = app.now(); val f = app.facts(); val due = dueNow(app); val today0 = startOfDay(now, 4)
    // ponytail: "morning" = before noon; a second arrival the same day (after going down) must not turn evening checks into morning ones.
    val morning = s.checks.filter { it.at >= today0 && java.util.Calendar.getInstance().apply { timeInMillis = it.at }.get(java.util.Calendar.HOUR_OF_DAY) < 12 && (f.arrivedAt == null || it.at < f.arrivedAt) }
    val steps = mutableListOf<Step>()
    steps += if (morning.isNotEmpty()) Step("morning", "done", "Morning check · ${hhmm(morning.minOf { it.at })}",
        if (morning.all { it.verdict == "ok" }) "${if (morning.size >= s.people.size) "Everyone" else "${morning.size} of ${s.people.size}"} OK${morning[0].altM?.let { " at ${"%,d".format(it)} m" } ?: ""}." else "Someone was not OK: see the people below.")
        else if (app.state.checks.none { it.at < today0 }) Step("morning", "skip", "Morning check", "Starts tomorrow. The first check is this evening, after you arrive.")
        else Step("morning", if (due.any { it.kind == "morning" }) "now" else if (f.arrivedAt != null) "skip" else "next", "Morning check · %02d:00".format(app.rules.morningHour), "A reminder rings by itself. Check everyone before walking higher.")
    val walked = f.arrivedAt != null
    steps += if (walked) Step("walk", "done", "Arrived at ${app.placeHere() ?: "here"}", listOfNotNull(f.gainTodayM?.let { "${if (it >= 0) "+" else ""}$it m" }, f.signal?.takeIf { it.at > today0 }?.let { "data worked at ${it.name ?: "a spot"}" }).joinToString(" · ").ifEmpty { "Recorded by GPS, no internet needed." })
        else Step("walk", "next", app.planToday()?.let { "Walk to ${it.place.replace(Regex("\\s*\\(.*\\)"), "")}" } ?: "Today's walk", "GPS records the way, no internet needed.")
    val eve = due.filter { it.kind == "evening" || it.kind == "in_person" }
    val checked = if (walked) s.people.count { (app.latest(it.id)?.at ?: 0) >= f.arrivedAt!! } else 0
    steps += Step("evening", if (!walked) "next" else if (eve.isNotEmpty()) "now" else "done", "Evening check${if (walked) " · $checked/${s.people.size}" else ""}",
        if (walked) "The reminder rang on arrival. Altitude sickness usually starts 2–12 h after arriving higher (CDC)." else "A reminder rings by itself when you arrive. Altitude sickness usually starts 2–12 h after arriving higher (CDC).")
    val timers = s.people.filter { it.nextCheckAt != null }
    steps += Step("night", when { s.descent != null -> "done"; due.any { it.kind == "night" } -> "now"; timers.isNotEmpty() -> "next"; walked && eve.isEmpty() -> "skip"; else -> "next" },
        "Night re-check${if (timers.isNotEmpty()) " · ${hhmm(timers.minOf { it.nextCheckAt!! })}" else ""}",
        if (timers.isNotEmpty()) "Only ${timers.joinToString { it.name.substringBefore(' ') }}: amber this evening. Oxygen is lowest during sleep, so it often gets worse at night." else if (walked && eve.isEmpty()) "Not needed tonight: nobody is amber." else "Only for anyone amber in the evening check.")
    steps += Step("tomorrow", "next", "Tomorrow", "")
    return steps
}
