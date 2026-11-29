package org.altitudetrekguard.adapters

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.*
import org.altitudetrekguard.ports.GeoHit
import org.altitudetrekguard.ports.GeoPort
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/** Open-Meteo HTTP GET (no key). One user agent for every outside service this app calls. */
internal suspend fun getJson(url: String): JsonElement = withContext(Dispatchers.IO) {
    val c = URL(url).openConnection() as HttpURLConnection
    c.connectTimeout = 8000; c.readTimeout = 8000; c.setRequestProperty("User-Agent", USER_AGENT)
    try { if (c.responseCode !in 200..299) error("http ${c.responseCode}"); Json.parseToJsonElement(c.inputStream.bufferedReader().readText()) } finally { c.disconnect() }
}
const val USER_AGENT = "ThinAirBuddy-Android/1.0 (+https://thinairbuddy.web.app)"

/** Place search + elevation grid. Mirrors web/src/adapters/openMeteo.ts. */
class OpenMeteoGeo : GeoPort {
    override suspend fun search(q: String, lang: String): List<GeoHit> {
        val rows = getJson("https://geocoding-api.open-meteo.com/v1/search?name=${URLEncoder.encode(q, "UTF-8")}&count=8&language=$lang&format=json")
            .jsonObject["results"]?.jsonArray?.map { it.jsonObject } ?: return emptyList()
        if (rows.isEmpty()) return emptyList()
        val pts = rows.map { it["latitude"]!!.jsonPrimitive.double to it["longitude"]!!.jsonPrimitive.double }
        // The gazetteer's own elevation can be far off: the 90 m elevation grid decides.
        val dem = runCatching { elevation(pts) }.getOrElse { pts.map { null } }
        return rows.mapIndexed { i, r ->
            val region = listOf("admin2", "admin1", "country").mapNotNull { r[it]?.jsonPrimitive?.contentOrNull }.distinct().joinToString(", ")
            GeoHit(r["name"]!!.jsonPrimitive.content, region, Math.round(pts[i].first * 1e5) / 1e5, Math.round(pts[i].second * 1e5) / 1e5,
                dem.getOrNull(i) ?: r["elevation"]?.jsonPrimitive?.doubleOrNull?.let { Math.round(it).toInt() })
        }
    }
    override suspend fun forecast(url: String) = getJson(url)
    override suspend fun elevation(pts: List<Pair<Double, Double>>): List<Int?> {
        if (pts.isEmpty()) return emptyList()
        val f = { x: Double -> "%.5f".format(java.util.Locale.US, x) }
        val j = getJson("https://api.open-meteo.com/v1/elevation?latitude=${pts.joinToString(",") { f(it.first) }}&longitude=${pts.joinToString(",") { f(it.second) }}")
        return j.jsonObject["elevation"]?.jsonArray?.map { it.jsonPrimitive.doubleOrNull?.takeIf { d -> !d.isNaN() }?.let { d -> Math.round(d).toInt() } } ?: pts.map { null }
    }
}
