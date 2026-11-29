package org.altitudetrekguard.domain

import kotlinx.serialization.json.*

// Night lows as a live forecast (F5), mirrored from web/src/features/weather.ts: refetched every 3 h on signal and when the
// plan's places change, compared with the earlier forecast (a change of 3 °C or more is kept and shown), aged honestly.
// Open-Meteo: no key, `elevation` corrects to the village's height. Only public place coordinates are sent.

/** One night at one place. prevC/prevAt: the earlier forecast for the same night, kept while it differs by CHANGE_C or more. */
data class WxNight(val place: String, val date: String, val lowC: Int, val prevC: Int? = null, val prevAt: Long? = null)
data class Weather(val savedAt: Long, val source: String, val nights: List<WxNight>, val now: Map<String, Int> = emptyMap(), val key: String? = null)
data class WxPlace(val name: String, val lat: Double, val lng: Double, val altM: Int?)

object Wx {
    const val CHANGE_C = 3
    const val REFRESH_MS = 3 * 3_600_000L
    const val STALE_MS = 48 * 3_600_000L
    const val NOW_FRESH_MS = 3 * 3_600_000L
    const val DAYS = 16
    fun key(places: List<WxPlace>) = places.joinToString("|") { "${it.name}@${"%.3f".format(java.util.Locale.US, it.lat)},${"%.3f".format(java.util.Locale.US, it.lng)}" }
    fun url(places: List<WxPlace>): String {
        val f = { x: Double -> "%.3f".format(java.util.Locale.US, x) }
        return "https://api.open-meteo.com/v1/forecast?latitude=${places.joinToString(",") { f(it.lat) }}&longitude=${places.joinToString(",") { f(it.lng) }}" +
            (if (places.all { it.altM != null }) "&elevation=${places.joinToString(",") { it.altM.toString() }}" else "") +
            "&daily=temperature_2m_min&current=temperature_2m&timezone=auto&forecast_days=$DAYS"
    }
    /** One location answers an object, several an array. */
    fun parse(j: JsonElement, places: List<WxPlace>, now: Long): Weather? {
        val list = if (j is JsonArray) j.map { it.jsonObject } else listOf(j.jsonObject)
        val nights = list.flatMapIndexed { i, x -> val d = x["daily"]?.jsonObject ?: return@flatMapIndexed emptyList()
            val t = d["time"]!!.jsonArray; val m = d["temperature_2m_min"]!!.jsonArray
            t.indices.mapNotNull { k -> m[k].jsonPrimitive.doubleOrNull?.let { WxNight(places[i].name, t[k].jsonPrimitive.content, Math.round(it).toInt()) } } }
        val cur = list.mapIndexedNotNull { i, x -> x["current"]?.jsonObject?.get("temperature_2m")?.jsonPrimitive?.doubleOrNull?.let { places[i].name to Math.round(it).toInt() } }.toMap()
        return if (nights.isEmpty()) null else Weather(now, "open-meteo", nights, cur, key(places))
    }
    fun merge(old: Weather?, fresh: Weather): Weather {
        if (old == null || old.source != "open-meteo") return fresh
        val before = old.nights.associateBy { "${it.place}|${it.date}" }
        return fresh.copy(nights = fresh.nights.map { n -> val o = before["${n.place}|${n.date}"]
            when {
                o == null -> n
                kotlin.math.abs(o.lowC - n.lowC) >= CHANGE_C -> n.copy(prevC = o.lowC, prevAt = old.savedAt)
                o.prevC != null && kotlin.math.abs(o.prevC - n.lowC) >= CHANGE_C -> n.copy(prevC = o.prevC, prevAt = o.prevAt)
                else -> n
            } })
    }
    private fun norm(s: String) = s.replace(Regex("\\s*\\(.*\\)"), "").trim().lowercase()
    fun nightAt(w: Weather?, place: String?, date: String): WxNight? = if (w == null || place == null) null else w.nights.firstOrNull { it.date == date && norm(it.place) == norm(place) }
    fun lastDate(w: Weather?): String? = w?.nights?.maxOfOrNull { it.date }
    fun changeText(n: WxNight?): String? = n?.prevC?.let { p -> "${if (n.lowC < p) "Colder" else "Warmer"} than the earlier forecast: $p → ${n.lowC} °C" }

    fun toJson(w: Weather) = buildJsonObject {
        put("savedAt", w.savedAt); put("source", w.source); w.key?.let { put("key", it) }
        put("now", JsonObject(w.now.mapValues { JsonPrimitive(it.value) }))
        put("nights", buildJsonArray { w.nights.forEach { n -> add(buildJsonObject { put("place", n.place); put("date", n.date); put("lowC", n.lowC); n.prevC?.let { put("prevC", it) }; n.prevAt?.let { put("prevAt", it) } }) } })
    }
    fun fromJson(o: JsonObject) = Weather(o["savedAt"]!!.jsonPrimitive.long, o["source"]!!.jsonPrimitive.content,
        o["nights"]!!.jsonArray.map { val n = it.jsonObject; WxNight(n["place"]!!.jsonPrimitive.content, n["date"]!!.jsonPrimitive.content, n["lowC"]!!.jsonPrimitive.int, n["prevC"]?.jsonPrimitive?.intOrNull, n["prevAt"]?.jsonPrimitive?.longOrNull) },
        o["now"]?.jsonObject?.mapValues { it.value.jsonPrimitive.int } ?: emptyMap(), o["key"]?.jsonPrimitive?.contentOrNull)
}
