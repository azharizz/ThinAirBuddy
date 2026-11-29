package org.altitudetrekguard.domain

// Routing policy (PRODUCT.md §6.3), same as web/src/domain/router.ts. A sensitive task with no on-device model
// is NOT sent to the cloud ("no_device"): the app falls back to the tap form instead.
data class TaskPolicy(val sensitive: Boolean, val cloudOnly: Boolean, val schema: String, val model: String,
                      val deviceAccuracy: Double? = null, val cloudAccuracy: Double? = null, val grounding: String? = null, val deviceMs: Long? = null)
data class RouterCtx(val onDeviceAvailable: Boolean, val online: Boolean)
data class RouteDecision(val action: String, val mode: String?)

fun decide(task: String, ctx: RouterCtx, policy: Map<String, TaskPolicy>, barPoints: Int): RouteDecision {
    val p = policy[task] ?: return RouteDecision("block", null)
    if (p.cloudOnly) return if (ctx.online) RouteDecision("cloud", "only_in_cloud") else RouteDecision("queue", null)
    if (p.sensitive) return if (ctx.onDeviceAvailable) RouteDecision("device", "only_on_device") else RouteDecision("no_device", null)
    // No health data (PRODUCT.md §6.18): cloud with signal (PREFER_IN_CLOUD), Nano without. PREFER_ON_DEVICE is never used:
    // its silent cloud fallback is exactly what health text must never get.
    if (ctx.online) return RouteDecision("cloud", "prefer_in_cloud")
    val weak = p.deviceAccuracy != null && p.cloudAccuracy != null && p.cloudAccuracy - p.deviceAccuracy > barPoints
    return if (ctx.onDeviceAvailable) RouteDecision(if (weak) "device_draft" else "device", "only_on_device") else RouteDecision("queue", null)
}

/** Privacy guard: on-device only when the model is ready. */
fun isOnDeviceReady(availability: String) = availability == "available"
