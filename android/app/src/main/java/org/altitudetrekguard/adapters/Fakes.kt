package org.altitudetrekguard.adapters

import org.altitudetrekguard.ports.*

class FakeInference(var status: String = "available", val reply: suspend (InferenceRequest) -> InferenceResult = { InferenceResult("{}", if (it.mode.endsWith("cloud")) "cloud" else "device") }) : InferencePort {
    val calls = mutableListOf<InferenceRequest>()
    override suspend fun onDeviceStatus() = status
    override suspend fun generate(r: InferenceRequest): InferenceResult { calls += r; return reply(r) }
}
class MemorySync : SyncPort {
    val docs = linkedMapOf<String, Map<String, Any?>>()
    var fail = false
    override suspend fun put(path: String, data: Map<String, Any?>) { if (fail) error("offline"); docs[path] = (docs[path] ?: emptyMap()) + data }
    override suspend fun list(collection: String) = docs.filterKeys { it.startsWith("$collection/") && !it.removePrefix("$collection/").contains('/') }.map { (k, v) -> v + ("id" to k.substringAfterLast('/')) }
}
class FakeConnectivity(var online: Boolean = true) : ConnectivityPort { override suspend fun check() = online }
