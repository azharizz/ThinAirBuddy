package org.altitudetrekguard.ui

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.serialization.json.*
import org.altitudetrekguard.domain.Pt
import org.altitudetrekguard.features.Pack
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.geometry.LatLngBounds
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style
import java.io.File

/** Offline map (F7): pack places, your GPS trail and (red Result) the way down = your trail in reverse.
 *  Only GeoJSON overlays + an optional local PMTiles basemap file, so nothing is fetched from the network.
 *  Labels are listed under the map in Compose (no font glyphs needed). */
data class DownTarget(val lat: Double, val lng: Double, val name: String)

private fun line(coords: List<Pair<Double, Double>>) = buildJsonObject {
    put("type", "Feature"); put("properties", JsonObject(emptyMap()))
    put("geometry", buildJsonObject { put("type", "LineString"); put("coordinates", JsonArray(coords.map { (lat, lng) -> JsonArray(listOf(JsonPrimitive(lng), JsonPrimitive(lat))) })) })
}
private fun points(ps: List<Triple<Double, Double, String>>) = buildJsonObject {
    put("type", "FeatureCollection")
    put("features", JsonArray(ps.map { (lat, lng, kind) -> buildJsonObject { put("type", "Feature"); put("properties", buildJsonObject { put("kind", kind) })
        put("geometry", buildJsonObject { put("type", "Point"); put("coordinates", JsonArray(listOf(JsonPrimitive(lng), JsonPrimitive(lat)))) }) } }))
}

fun styleJson(pack: Pack, trail: List<Pt>, me: Pt?, signal: List<Pt>, down: DownTarget?, basemap: File?): String {
    val sources = mutableMapOf<String, JsonElement>()
    val layers = mutableListOf<JsonElement>(buildJsonObject { put("id", "bg"); put("type", "background"); put("paint", buildJsonObject { put("background-color", "#E8E3D8") }) })
    if (basemap?.exists() == true) { // ⚠️ MapLibre Native PMTiles support: pmtiles:// with a local file URL
        sources["base"] = buildJsonObject { put("type", "vector"); put("url", "pmtiles://file://${basemap.absolutePath}") }
        fun fill(id: String, color: String) = buildJsonObject { put("id", id); put("type", "fill"); put("source", "base"); put("source-layer", id); put("paint", buildJsonObject { put("fill-color", color) }) }
        layers += fill("earth", "#EDE8DC"); layers += fill("water", "#A9CBE8")
        layers += buildJsonObject { put("id", "roads"); put("type", "line"); put("source", "base"); put("source-layer", "roads"); put("paint", buildJsonObject { put("line-color", "#8A7F6B"); put("line-width", 1.4) }) }
    }
    fun geo(id: String, data: JsonObject) { sources[id] = buildJsonObject { put("type", "geojson"); put("data", data) } }
    fun lineLayer(id: String, color: String, width: Double, dashed: Boolean = false) = buildJsonObject {
        put("id", id); put("type", "line"); put("source", id)
        put("paint", buildJsonObject { put("line-color", color); put("line-width", width); if (dashed) put("line-dasharray", JsonArray(listOf(JsonPrimitive(1), JsonPrimitive(2)))) })
    }
    geo("route", line(pack.days.filter { it.lat != null }.map { it.lat!! to it.lng!! })); layers += lineLayer("route", "#13212E", 2.0, true)
    geo("trail", line(trail.map { it.lat to it.lng })); layers += lineLayer("trail", "#2563C9", 4.0)
    if (down != null) {
        val from = me ?: trail.lastOrNull()
        val back = if (trail.size >= 2) trail.reversed().map { it.lat to it.lng } else listOfNotNull(from?.let { it.lat to it.lng }, down.lat to down.lng)
        geo("down", line(back)); layers += lineLayer("down", "#C62233", 6.0)
    }
    val pts = pack.places.map { Triple(it.lat, it.lng, it.type) } + signal.map { Triple(it.lat, it.lng, "signal") } +
        listOfNotNull(down?.let { Triple(it.lat, it.lng, "target") }, me?.let { Triple(it.lat, it.lng, "me") })
    geo("pts", points(pts))
    layers += buildJsonObject { put("id", "pts"); put("type", "circle"); put("source", "pts"); put("paint", buildJsonObject {
        put("circle-radius", 7); put("circle-stroke-width", 2); put("circle-stroke-color", "#FFFFFF")
        put("circle-color", Json.parseToJsonElement("""["match",["get","kind"],"helipad","#C62233","clinic","#C62233","signal","#2563C9","target","#C62233","me","#2563C9","#13212E"]"""))
    }) }
    return buildJsonObject { put("version", 8); put("sources", JsonObject(sources)); put("layers", JsonArray(layers)) }.toString()
}

@Composable
fun MapPanel(pack: Pack, trail: List<Pt>, me: Pt?, signal: List<Pt>, down: DownTarget?, basemap: File?, height: Dp) {
    val json = styleJson(pack, trail, me, signal, down, basemap)
    AndroidView(modifier = Modifier.fillMaxWidth().height(height), factory = { c ->
        MapView(c).apply { onCreate(null); onStart(); onResume() }
    }, update = { v ->
        v.getMapAsync { map ->
            map.setStyle(Style.Builder().fromJson(json)) {
                val focus = listOfNotNull(me?.let { LatLng(it.lat, it.lng) }, down?.let { LatLng(it.lat, it.lng) })
                val box = if (focus.size == 2) focus else if (pack.bbox.size == 4) listOf(LatLng(pack.bbox[1], pack.bbox[0]), LatLng(pack.bbox[3], pack.bbox[2])) else emptyList()
                if (box.size == 2) map.moveCamera(CameraUpdateFactory.newLatLngBounds(LatLngBounds.Builder().include(box[0]).include(box[1]).build(), 60))
            }
        }
    }, onRelease = { it.onPause(); it.onStop(); it.onDestroy() })
}
