package org.altitudetrekguard.domain

// QR codes shared with the web app, same text as web/src/features/pairing.ts (TAB1|…). Offline, no account.
//   join code: a URL a trekker's own phone opens (the web app becomes their companion phone)
//   plan code: the plan made on the website, scanned by this phone

private const val V = "TAB1"
private fun clean(s: String) = s.replace(Regex("[|;:]"), " ").trim()
const val WEB = "https://thinairbuddy.web.app"

fun encodeJoin(tripId: String, personId: String, name: String, lang: String, leader: String, plan: String): String =
    "$WEB/#/join/" + java.net.URLEncoder.encode(listOf(V, "J", tripId, personId, clean(name), lang, clean(leader), plan).joinToString("|"), "UTF-8").replace("+", "%20")

fun encodePlan(p: Plan): String =
    listOf(V, "P", p.kind, clean(p.route ?: ""), p.startDate ?: "", "${clean(p.startPlace)}:${p.startAltM}",
        p.days.joinToString(";") { "${clean(it.place)}:${it.altM ?: ""}${if (it.visit) ":v" else ""}" }).joinToString("|")

/** A plan code, or null when it is not one or a field is odd (code validates every field). */
fun decodePlan(raw: String, now: Long): Plan? {
    val a = raw.trim().split('|')
    if (a.size != 7 || a[0] != V || a[1] != "P" || a[2] !in listOf("A", "B", "C")) return null
    val st = a[5].split(':'); val sa = st.getOrNull(1)?.toIntOrNull() ?: return null
    val days = if (a[6].isEmpty()) emptyList() else a[6].split(';').map { d -> val x = d.split(':'); PlanDay(x[0], x.getOrNull(1)?.toIntOrNull(), x.getOrNull(2) == "v") }
    if (days.any { it.place.isBlank() || (it.altM != null && it.altM !in -100..8900) }) return null
    return Plan(a[2], a[3].ifEmpty { null }, st[0], sa, days, a[4].takeIf { Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(it) }, now)
}
