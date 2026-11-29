package org.altitudetrekguard.features

import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.*
import org.altitudetrekguard.domain.*
import org.altitudetrekguard.ports.*

data class RunLog(val task: String, val status: String, val source: String?, val why: String, val ms: Long)
data class RouteResult(val status: String, val data: JsonObject? = null, val source: String? = null, val raw: String? = null,
                       val errors: List<String> = emptyList(), val places: List<GroundingPlace> = emptyList())
data class Extra(val vars: Map<String, String> = emptyMap(), val lat: Double? = null, val lng: Double? = null, val image: Pair<String, String>? = null)

/** The ONLY way features call AI. Same order as web: decide -> token budget -> privacy guard -> AI Logic -> timeout -> validate. */
class InferenceRouter(
    private val inference: InferencePort, private val rules: Rules, private val schemas: Map<String, JsonObject>,
    private val prompts: Map<String, String>, private val online: () -> Boolean, private val onLog: (RunLog) -> Unit = {},
) {
    private fun prompt(task: String, vars: Map<String, String>) = vars.entries.fold(prompts[task] ?: "") { s, (k, v) -> s.replace("{$k}", v) }

    private suspend fun call(task: String, p: TaskPolicy, mode: String, text: String?, x: Extra): InferenceResult {
        val primary = rules.models[p.model] ?: p.model
        val req = InferenceRequest(task, prompt(task, x.vars), text, schemas.getValue(p.schema), mode, primary, p.grounding, x.lat, x.lng, x.image)
        val isDevice = mode.endsWith("device")
        // The model is still loading: wait (loading doesn't count), but at most one device timeout; still loading = stuck -> tap form.
        if (isDevice && kotlinx.coroutines.withTimeoutOrNull(rules.deviceMs * 3L) { warming.withLock { } } == null) throw IllegalStateException("on-device model not ready")
        val cloudMs = if (x.image != null) rules.cloudMs * 3 else rules.cloudMs // reading a photo takes longer
        return try { withTimeout(if (isDevice) p.deviceMs ?: rules.deviceMs else cloudMs) { inference.generate(req) } } catch (e: Exception) {
            val backup = rules.models.getValue("cloudLite")
            if (!isDevice && primary != backup && e !is TimeoutCancellationException) withTimeout(cloudMs) { inference.generate(req.copy(model = backup)) } else throw e
        }
    }

    suspend fun run(task: String, text: String? = null, extra: Extra = Extra()): RouteResult {
        val t0 = System.currentTimeMillis()
        val (r, why) = route(task, text, extra)
        onLog(RunLog(task, r.status, r.source, why, System.currentTimeMillis() - t0))
        return r
    }

    private suspend fun route(task: String, text0: String?, x: Extra): Pair<RouteResult, String> {
        val p = rules.routerPolicy[task] ?: return RouteResult("blocked") to "no_device"
        val on = online()
        val d = decide(task, RouterCtx(isOnDeviceReady(inference.onDeviceStatus()), on), rules.routerPolicy, rules.accuracyBarPoints)
        when (d.action) { "no_device" -> return RouteResult("no_device") to "no_device"; "queue" -> return RouteResult("queued") to "no_signal"; "block" -> return RouteResult("blocked") to "no_device" }
        var mode = d.mode ?: return RouteResult("blocked") to "no_device"
        var why = when { p.cloudOnly -> "needs_cloud"; mode == "prefer_in_cloud" -> "cloud_first"; p.sensitive -> "private"; else -> "offline_device" }
        var text = text0
        // Token budget (measured, PRODUCT.md §2.2): ~4 characters per token.
        val tokens = (prompt(task, x.vars).length + (text?.length ?: 0)) / 4
        if (mode.endsWith("device") && tokens > rules.tokenBudget) {
            if (p.sensitive) text = text?.take(maxOf(200, rules.tokenBudget * 4 - prompt(task, x.vars).length))
            else if (on) { mode = "only_in_cloud"; why = "too_big" }
        }
        val res = try { call(task, p, mode, text, x) } catch (e: Exception) {
            val deviceTried = mode.endsWith("device")
            // Health words never fall back to the cloud: the caller uses the tap form / fixed text.
            if (deviceTried && p.sensitive) return RouteResult("error", errors = listOf(e.toString())) to "device_slow"
            if (deviceTried && on) { why = "device_slow"; runCatching { call(task, p, "only_in_cloud", text, x) }.getOrElse { return RouteResult("error", errors = listOf(it.toString())) to why } }
            // Cloud slow although "online": no health data here, so Nano may take it.
            else if (mode == "prefer_in_cloud" && isOnDeviceReady(inference.onDeviceStatus())) { why = "cloud_slow"; runCatching { call(task, p, "only_on_device", text, x) }.getOrElse { return RouteResult("error", errors = listOf(it.toString())) to why } }
            else return RouteResult(if (e is TimeoutCancellationException && !deviceTried) "queued" else "error", errors = listOf(e.toString())) to why
        }
        // Privacy guard post-check: an on-device-only request must never be answered by the cloud.
        if (mode == "only_on_device" && res.source != "device") return RouteResult("blocked", errors = listOf("cloud answered an on-device-only request")) to "no_device"
        if (why == "cloud_first" && res.source == "device") why = "cloud_fallback"
        val v = parseAndValidate(res.raw, schemas.getValue(p.schema))
        if (!v.valid) return RouteResult("invalid", source = res.source, raw = res.raw, errors = v.errors) to why
        return RouteResult(if (d.action == "device_draft") "draft" else "ok", v.value!!.jsonObject, res.source, places = res.places) to why
    }

    private val warming = Mutex()
    /** Load Gemini Nano at app start so the first check isn't slow. No user data. Device calls wait while it loads. */
    suspend fun warm(): Boolean = warming.withLock {
        if (inference.onDeviceStatus() != "available") return@withLock false
        runCatching { withTimeout(rules.deviceMs * 3) { inference.generate(InferenceRequest("warm", "Reply with {}", null, buildJsonObject { put("type", "object") }, "only_on_device", rules.models.getValue("cloudLite"))) } }.isSuccess
    }
}
