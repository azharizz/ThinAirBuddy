package org.altitudetrekguard.ports

import kotlinx.serialization.json.JsonObject

// Ports: features depend only on these. Adapters come from AdapterFactory.
data class InferenceRequest(val task: String, val prompt: String, val text: String?, val schema: JsonObject, val mode: String, val model: String,
                            val grounding: String? = null, val lat: Double? = null, val lng: Double? = null,
                            /** A photo (cloud only): mime type to base64 JPEG/PNG, e.g. an itinerary. */
                            val image: Pair<String, String>? = null)
data class GroundingPlace(val title: String?, val uri: String?, val placeId: String?)
data class InferenceResult(val raw: String, val source: String, val places: List<GroundingPlace> = emptyList())

/** Firebase AI Logic only. onDeviceStatus: available | downloadable | downloading | unavailable. */
interface InferencePort {
    suspend fun onDeviceStatus(): String
    suspend fun generate(r: InferenceRequest): InferenceResult
}
interface SyncPort {
    suspend fun put(path: String, data: Map<String, Any?>)
    suspend fun list(collection: String): List<Map<String, Any?>> = emptyList()
}
interface ConnectivityPort { suspend fun check(): Boolean }
/** A place found by name: altitude from the elevation grid at that point (not the gazetteer's own number). */
data class GeoHit(val name: String, val region: String, val lat: Double, val lng: Double, val altM: Int?)
/** Place search and ground altitude (Open-Meteo: no key; only public place names / points are sent). */
interface GeoPort {
    suspend fun search(q: String, lang: String): List<GeoHit>
    suspend fun elevation(pts: List<Pair<Double, Double>>): List<Int?>
    /** Raw Open-Meteo forecast JSON for these places (parsed by domain/Weather.kt). */
    suspend fun forecast(url: String): kotlinx.serialization.json.JsonElement
}
