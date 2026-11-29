package org.altitudetrekguard.ui

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.PointF
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.content.pm.PackageManager
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.*
import org.altitudetrekguard.domain.MapArea
import org.altitudetrekguard.domain.TrackPt
import org.maplibre.android.MapLibre
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.geometry.LatLngBounds
import org.maplibre.android.maps.MapLibreMap
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style
import org.maplibre.android.style.layers.CircleLayer
import org.maplibre.android.style.layers.LineLayer
import org.maplibre.android.style.layers.Property
import org.maplibre.android.style.layers.PropertyFactory.*
import org.maplibre.android.style.sources.GeoJsonSource
import org.maplibre.geojson.Feature
import org.maplibre.geojson.FeatureCollection
import org.maplibre.geojson.LineString
import org.maplibre.geojson.Point
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

// The real map on the phone (MapLibre + OpenStreetMap data), same sources as the web (features/maps.ts):
// a route area saved on the phone ("Download map", works with no signal) > the area online > OpenStreetMap online > the
// drawn map. Place labels are Compose pills over the map (no map fonts to download), like the web's HTML pills.
object Maps {
    private const val BASE = "https://thinairbuddy.web.app/maps/"
    var areas: List<MapArea> = emptyList()
    /** Bumped when a map is saved or removed, so screens recompose. */
    var version by mutableIntStateOf(0)
    private fun file(ctx: Context, a: MapArea) = File(ctx.filesDir, "maps/${a.file}")
    fun areaAt(lat: Double, lng: Double) = areas.firstOrNull { it.has(lat, lng) }
    fun areaFor(pts: List<Pair<Double, Double>>) = areas.maxByOrNull { a -> pts.count { (la, lo) -> a.has(la, lo) } }?.takeIf { a -> pts.any { (la, lo) -> a.has(la, lo) } }
    fun isSaved(ctx: Context, a: MapArea) = file(ctx, a).let { it.exists() && it.length() > 0 }
    /** MapLibre style source URL, or null (draw the map from the trail). "osm" = OpenStreetMap's standard tiles. */
    fun source(ctx: Context, lat: Double, lng: Double, online: Boolean): String? {
        val a = areaAt(lat, lng)
        if (a != null && isSaved(ctx, a)) return "pmtiles://file://${file(ctx, a).absolutePath}"
        if (!online) return null
        return if (a != null) "pmtiles://$BASE${a.file}" else "osm"
    }
    suspend fun download(ctx: Context, a: MapArea, progress: (Int) -> Unit): Boolean = withContext(Dispatchers.IO) {
        runCatching {
            val c = URL(BASE + a.file).openConnection() as HttpURLConnection
            val total = c.contentLengthLong.takeIf { it > 0 } ?: a.bytes; val tmp = File(ctx.filesDir, "maps/${a.file}.part").apply { parentFile?.mkdirs() }
            c.inputStream.use { inp -> tmp.outputStream().use { out -> val buf = ByteArray(64 * 1024); var got = 0L
                while (true) { val n = inp.read(buf); if (n < 0) break; out.write(buf, 0, n); got += n; withContext(Dispatchers.Main) { progress((100 * got / total).toInt().coerceAtMost(100)) } } } }
            // Only a real map file is saved: a PMTiles archive starts with "PMTiles" (a missing file can come back as a web page).
            val ok = tmp.inputStream().use { String(it.readNBytes(7)) } == "PMTiles"
            if (!ok) { tmp.delete(); return@runCatching false }
            tmp.renameTo(file(ctx, a))
        }.getOrDefault(false)
    }
    fun delete(ctx: Context, a: MapArea) { file(ctx, a).delete() }
    /** Downloads run in the app's scope: leaving the screen doesn't stop them. file -> percent while downloading. */
    val progress = androidx.compose.runtime.mutableStateMapOf<String, Int>()
    private val appScope = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.SupervisorJob() + Dispatchers.Main)
    fun start(ctx: Context, a: MapArea, done: (Boolean) -> Unit) {
        if (a.file in progress) return
        progress[a.file] = 0
        appScope.launch { val ok = download(ctx.applicationContext, a) { progress[a.file] = it }; progress.remove(a.file); version++; done(ok) }
    }
    private var style: JsonArray? = null
    fun styleJson(ctx: Context, src: String): String {
        if (src == "osm") return """{"version":8,"sources":{"base":{"type":"raster","tiles":["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],"tileSize":256,"maxzoom":19,"attribution":"© OpenStreetMap"}},"layers":[{"id":"base","type":"raster","source":"base"}]}"""
        val layers = style ?: Json.parseToJsonElement(ctx.assets.open("ui/map-style.json").bufferedReader().readText()).jsonObject["layers"]!!.jsonArray.also { style = it }
        return buildJsonObject { put("version", 8); putJsonObject("sources") { putJsonObject("base") { put("type", "vector"); put("url", src); put("attribution", "© OpenStreetMap · Protomaps") } }; put("layers", layers) }.toString()
    }
}

data class MapPoint(val name: String, val lat: Double, val lng: Double)

@Composable
fun RealMap(src: String, trail: List<TrackPt>, help: List<MapPoint>, target: MapPoint?, here: String?, down: Boolean) {
    val ctx = LocalContext.current; val density = LocalDensity.current
    remember { MapLibre.getInstance(ctx) }
    val cur = trail.lastOrNull() ?: return
    val near = { la: Double, lo: Double -> kotlin.math.abs(la - cur.lat) < .15 && kotlin.math.abs(lo - cur.lng) < .15 }
    val pts = trail.filter { near(it.lat, it.lng) }; val aid = help.filter { near(it.lat, it.lng) }
    var map by remember { mutableStateOf<MapLibreMap?>(null) }
    var cam by remember { mutableIntStateOf(0) }
    // TextureView mode: the map layers like a normal view (a SurfaceView would draw over the Check button and bottom bar).
    val view = remember { MapView(ctx, org.maplibre.android.maps.MapLibreMapOptions.createFromAttributes(ctx).textureMode(true)).apply { onCreate(null); onStart(); onResume() } }
    DisposableEffect(Unit) { onDispose { view.onPause(); view.onStop(); view.onDestroy() } }
    LaunchedEffect(src) { view.getMapAsync { m -> m.uiSettings.isRotateGesturesEnabled = false; m.uiSettings.isTiltGesturesEnabled = false
        m.setStyle(Style.Builder().fromJson(Maps.styleJson(ctx, src))) { st -> map = m; m.addOnCameraMoveListener { cam++ }; m.addOnCameraIdleListener { cam++ } ; drawOverlays(st, pts, aid, target, cur, trail, down); frame(m, pts, aid, target, cur); cam++ } } }
    LaunchedEffect(trail.size, target) { map?.style?.let { drawOverlays(it, pts, aid, target, cur, trail, down) } }
    Box(Modifier.fillMaxWidth().height(230.dp).clip(RoundedCornerShape(14.dp)).background(Color(0xFFEEF2EA))) {
        AndroidView({ view }, Modifier.matchParentSize())
        // labels (priority: you > target > aid post), dropped when they would cover another
        val m = map
        if (m != null && cam >= 0) {
            val placed = mutableListOf<Pair<PointF, Float>>()
            val labels = listOfNotNull(Triple(cur.lat to cur.lng, "${here ?: "Here"}${cur.alt?.let { " · %,d m".format(it.toInt()) } ?: ""}", if (down) "r" else "n"), target?.let { Triple(it.lat to it.lng, "${it.name} · target altitude", "g") }) + aid.map { Triple(it.lat to it.lng, it.name.replace(" HRA aid post", " aid post"), "r") }
            labels.forEach { (ll, t, k) -> val p = m.projection.toScreenLocation(LatLng(ll.first, ll.second)); val w = t.length * 6.6f * density.density
                if (placed.any { (q, qw) -> p.x < q.x + qw && q.x < p.x + w && kotlin.math.abs(q.y - p.y) < 22 * density.density }) return@forEach
                placed += p to w
                T(t, 11, FontWeight.ExtraBold, if (k == "n" || k == "r" || k == "g") Color.White else Ink, Modifier.offset { IntOffset((p.x + 8 * density.density).toInt(), (p.y - 26 * density.density).toInt()) }
                    .clip(RoundedCornerShape(50)).background(when (k) { "r" -> Color(0xFFD23C2F); "g" -> Color(0xFF1F9D61); else -> Color(0xFF27375A) }).padding(horizontal = 8.dp, vertical = 3.dp)) }
        }
    }
}

private fun line(pts: List<Pair<Double, Double>>) = Feature.fromGeometry(LineString.fromLngLats(pts.map { Point.fromLngLat(it.second, it.first) }))
private fun drawOverlays(st: Style, pts: List<TrackPt>, aid: List<MapPoint>, target: MapPoint?, cur: TrackPt, trail: List<TrackPt>, down: Boolean) {
    fun src(id: String, fc: FeatureCollection) { (st.getSourceAs<GeoJsonSource>(id))?.setGeoJson(fc) ?: st.addSource(GeoJsonSource(id, fc)) }
    var downPath = emptyList<TrackPt>()
    if (target != null) { val j = trail.indexOfLast { kotlin.math.abs(it.lat - target.lat) < 1e-4 && kotlin.math.abs(it.lng - target.lng) < 1e-4 }; if (j >= 0) downPath = trail.drop(j) }
    src("track", FeatureCollection.fromFeatures(if (pts.size > 1) listOf(line(pts.map { it.lat to it.lng })) else emptyList()))
    src("down", FeatureCollection.fromFeatures(if (downPath.size > 1) listOf(line(downPath.map { it.lat to it.lng })) else emptyList()))
    src("aid", FeatureCollection.fromFeatures(aid.map { Feature.fromGeometry(Point.fromLngLat(it.lng, it.lat)) }))
    src("me", FeatureCollection.fromFeatures(listOf(Feature.fromGeometry(Point.fromLngLat(cur.lng, cur.lat)))))
    if (st.getLayer("track") == null) {
        st.addLayer(LineLayer("track-halo", "track").withProperties(lineColor("#ffffff"), lineWidth(7f), lineCap(Property.LINE_CAP_ROUND), lineJoin(Property.LINE_JOIN_ROUND)))
        st.addLayer(LineLayer("track", "track").withProperties(lineColor("#27375a"), lineWidth(3.6f), lineCap(Property.LINE_CAP_ROUND), lineJoin(Property.LINE_JOIN_ROUND)))
        st.addLayer(LineLayer("down", "down").withProperties(lineColor("#d23c2f"), lineWidth(5f), lineDasharray(arrayOf(0.2f, 1.6f)), lineCap(Property.LINE_CAP_ROUND)))
        st.addLayer(CircleLayer("aid", "aid").withProperties(circleColor("#d23c2f"), circleRadius(7f), circleStrokeColor("#ffffff"), circleStrokeWidth(2f)))
        st.addLayer(CircleLayer("me", "me").withProperties(circleColor(if (down) "#d23c2f" else "#2f6fd6"), circleRadius(8f), circleStrokeColor("#ffffff"), circleStrokeWidth(2.5f)))
    }
}
private fun frame(m: MapLibreMap, pts: List<TrackPt>, aid: List<MapPoint>, target: MapPoint?, cur: TrackPt) {
    val all = pts.map { LatLng(it.lat, it.lng) } + aid.map { LatLng(it.lat, it.lng) } + listOfNotNull(target?.let { LatLng(it.lat, it.lng) }) + LatLng(cur.lat, cur.lng)
    if (all.size < 2) { m.moveCamera(CameraUpdateFactory.newLatLngZoom(LatLng(cur.lat, cur.lng), 13.0)); return }
    val b = LatLngBounds.Builder().apply { all.forEach { include(it) } }.build()
    runCatching { m.moveCamera(CameraUpdateFactory.newLatLngBounds(b, 120)) }.onFailure { m.moveCamera(CameraUpdateFactory.newLatLngZoom(LatLng(cur.lat, cur.lng), 13.0)) }
    if (m.cameraPosition.zoom > 14.0) m.moveCamera(CameraUpdateFactory.zoomTo(14.0))
}

/** Barometer (Android only; web browsers have no pressure sensor): a steadier altitude between GPS fixes. GPS altitude
 *  calibrates it (sea-level pressure is re-fitted on each GPS fix with an altitude), so weather drift can't fool it for long. */
object Barometer : SensorEventListener {
    @Volatile var hPa: Float? = null; private set
    private var started = false
    fun available(ctx: Context) = (ctx.getSystemService(Context.SENSOR_SERVICE) as SensorManager).getDefaultSensor(Sensor.TYPE_PRESSURE) != null
    fun start(ctx: Context) { if (started) return; val sm = ctx.getSystemService(Context.SENSOR_SERVICE) as SensorManager
        sm.getDefaultSensor(Sensor.TYPE_PRESSURE)?.let { sm.registerListener(this, it, SensorManager.SENSOR_DELAY_NORMAL); started = true } }
    override fun onSensorChanged(e: SensorEvent) { hPa = e.values[0] }
    override fun onAccuracyChanged(s: Sensor?, a: Int) {}
    private var seaLevel = SensorManager.PRESSURE_STANDARD_ATMOSPHERE
    /** GPS gave an altitude: fit the sea-level pressure so the barometer agrees with it now. */
    private var calibrated = false
    fun calibrate(gpsAltM: Double) { val p = hPa ?: return; seaLevel = (p / Math.pow(1 - gpsAltM / 44330.0, 5.255)).toFloat(); calibrated = true }
    /** Only after a GPS altitude has calibrated it: an uncalibrated barometer can be off by hundreds of metres. */
    fun calibratedAltitude(): Double? = if (calibrated) altitude() else null
    /** Altitude from pressure (metres), or null without a sensor. */
    fun altitude(): Double? = hPa?.let { SensorManager.getAltitude(seaLevel, it).toDouble() }
}

@SuppressLint("MissingPermission")
fun Gps.allowed(ctx: Context) = ctx.checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
    ctx.checkSelfPermission(android.Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

/** Pick mode: OpenStreetMap's own map (it has place names to find the spot by); a tap sets the point. */
@Composable
fun PickMap(center: Pair<Double, Double>, at: Pair<Double, Double>?, onPick: (Double, Double) -> Unit) {
    val ctx = LocalContext.current
    remember { MapLibre.getInstance(ctx) }
    val view = remember { MapView(ctx, org.maplibre.android.maps.MapLibreMapOptions.createFromAttributes(ctx).textureMode(true)).apply { onCreate(null); onStart(); onResume() } }
    DisposableEffect(Unit) { onDispose { view.onPause(); view.onStop(); view.onDestroy() } }
    LaunchedEffect(Unit) { view.getMapAsync { m -> m.uiSettings.isRotateGesturesEnabled = false; m.uiSettings.isTiltGesturesEnabled = false
        m.setStyle(Style.Builder().fromJson(Maps.styleJson(ctx, "osm"))) { st ->
            val pt = { la: Double, lo: Double -> FeatureCollection.fromFeatures(listOf(Feature.fromGeometry(Point.fromLngLat(lo, la)))) }
            st.addSource(GeoJsonSource("pick", at?.let { pt(it.first, it.second) } ?: FeatureCollection.fromFeatures(emptyList())))
            st.addLayer(CircleLayer("pick", "pick").withProperties(circleColor("#2f6fd6"), circleRadius(9f), circleStrokeColor("#ffffff"), circleStrokeWidth(3f)))
            m.moveCamera(CameraUpdateFactory.newLatLngZoom(LatLng(center.first, center.second), if (at != null) 13.0 else 11.0))
            m.addOnMapClickListener { ll -> st.getSourceAs<GeoJsonSource>("pick")?.setGeoJson(pt(ll.latitude, ll.longitude)); onPick(Math.round(ll.latitude * 1e5) / 1e5, Math.round(ll.longitude * 1e5) / 1e5); true }
        } } }
    AndroidView({ view }, Modifier.fillMaxWidth().height(320.dp).clip(RoundedCornerShape(14.dp)))
}
