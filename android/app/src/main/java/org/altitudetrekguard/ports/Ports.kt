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
