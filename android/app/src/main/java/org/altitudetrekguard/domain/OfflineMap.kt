package org.altitudetrekguard.domain

import kotlin.math.*

// Offline maps for any area (mirrors web/src/features/maps.ts): OpenFreeMap vector tiles for the plan's own area.
// OpenFreeMap terms: each user-started download <= 3,000 tiles and <= 50 MB, <= 4 parallel requests, app user agent.
object OfflineMap {
    const val MAX_TILES = 3000; const val MAX_BYTES = 50_000_000L; const val PARALLEL = 4
    const val MIN_Z = 5; const val MAX_Z = 14; const val FLOOR_Z = 11; const val MARGIN_KM = 8.0; const val EST_TILE_BYTES = 7_000L

    /** west, south, east, north */
    data class Box(val w: Double, val s: Double, val e: Double, val n: Double) {
        fun has(lat: Double, lng: Double) = lng in w..e && lat in s..n
        fun covers(o: Box) = w <= o.w + 1e-3 && s <= o.s + 1e-3 && e >= o.e - 1e-3 && n >= o.n - 1e-3
        val id get() = listOf(w, s, e, n).joinToString("_") { "%.3f".format(java.util.Locale.US, it) }
    }
    data class Area(val id: String, val box: Box, val maxZ: Int, val tiles: Int, val estBytes: Long)

    private fun tx(lng: Double, z: Int) = floor((lng + 180) / 360 * (1 shl z)).toInt().coerceIn(0, (1 shl z) - 1)
    private fun ty(lat: Double, z: Int): Int { val r = Math.toRadians(lat.coerceIn(-85.0, 85.0))
        return floor((1 - ln(tan(r) + 1 / cos(r)) / PI) / 2 * (1 shl z)).toInt().coerceIn(0, (1 shl z) - 1) }
    fun tiles(b: Box, maxZ: Int, minZ: Int = MIN_Z): List<Triple<Int, Int, Int>> =
        (minZ..maxZ).flatMap { z -> (tx(b.w, z)..tx(b.e, z)).flatMap { x -> (ty(b.n, z)..ty(b.s, z)).map { y -> Triple(z, x, y) } } }
    fun count(b: Box, maxZ: Int) = (MIN_Z..maxZ).sumOf { z -> (tx(b.e, z) - tx(b.w, z) + 1) * (ty(b.s, z) - ty(b.n, z) + 1) }
    /** The deepest zoom (<= 14) that keeps one download within the tile limit, or null if even zoom 11 is too big. */
    fun fitZoom(b: Box): Int? = (MAX_Z downTo FLOOR_Z).firstOrNull { count(b, it) <= MAX_TILES }
    private fun pad(b: Box, km: Double): Box { val dLat = km / 111; val dLng = km / (111 * max(0.2, cos(Math.toRadians((b.s + b.n) / 2))))
        return Box(b.w - dLng, b.s - dLat, b.e + dLng, b.n + dLat) }
    private fun boxOf(p: List<Pair<Double, Double>>) = Box(p.minOf { it.second }, p.minOf { it.first }, p.maxOf { it.second }, p.maxOf { it.first })
    /** The plan's places (lat to lng, in order) as one or more download areas, each within the limit at zoom >= 12. */
    fun planAreas(pts: List<Pair<Double, Double>>): List<Area> {
        val out = mutableListOf<Area>(); var group = mutableListOf<Pair<Double, Double>>()
        fun close() { if (group.isEmpty()) return; val b = pad(boxOf(group), MARGIN_KM); val z = fitZoom(b) ?: FLOOR_Z; val n = count(b, z)
            out += Area(b.id, b, z, n, n * EST_TILE_BYTES); group = mutableListOf() }
        for (p in pts) { val z = fitZoom(pad(boxOf(group + p), MARGIN_KM)); if (group.isNotEmpty() && (z == null || z < 12)) close(); group += p }
        close(); return out
    }
}
