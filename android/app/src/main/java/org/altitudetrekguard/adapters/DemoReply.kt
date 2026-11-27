package org.altitudetrekguard.adapters

import kotlinx.serialization.json.*
import org.altitudetrekguard.domain.normalize
import org.altitudetrekguard.ports.InferenceRequest
import org.altitudetrekguard.ports.InferenceResult

/** DEMO mode only (no google-services.json): canned, deterministic "AI" so the loop can be tried without a project.
 *  Badged "demo" in the UI. Same behaviour as web/src/adapters/demoReply.ts. */
class DemoReply(private val demoPack: JsonObject) {
    private fun lvl(t: String, words: List<String>): Int {
        val hit = words.firstOrNull { t.contains(it) } ?: return 0
        val i = t.indexOf(hit); val ctx = t.substring(maxOf(0, i - 25), minOf(t.length, i + hit.length + 25))
        return when {
            Regex("worst|unbearable|splitting|can't get up|insoportable|peor").containsMatchIn(ctx) -> 3
            Regex("bad|really|very|pounding|throbbing|moderate|a lot|mucho|fuerte|muy|moderad").containsMatchIn(ctx) -> 2
            else -> 1
        }
    }
    fun reply(r: InferenceRequest): InferenceResult {
        val src = if (r.mode.endsWith("device")) "device" else "cloud"
        val t = normalize(r.text ?: "")
        fun out(o: JsonElement) = InferenceResult(o.toString(), src)
        return when (r.task) {
            "extract" -> out(buildJsonObject {
                val noHead = Regex("(no|sin) (headache|dolor de cabeza)").containsMatchIn(t)
                put("headache", if (noHead) 0 else lvl(t, listOf("headache", "head hurts", "head is pounding", "dolor de cabeza", "cabeza")))
                put("gi", lvl(t, listOf("nause", "threw up", "vomit", "didn't eat", "not hungry", "no appetite", "queasy", "sin hambre")))
                put("fatigue", lvl(t, listOf("tired", "exhausted", "weak", "drained", "cansad", "agotad", "debil")))
                put("dizziness", lvl(t, listOf("dizzy", "lightheaded", "faint", "spinning", "marea")))
                put("hints", buildJsonArray { if (Regex("wobbl|unsteady|stumbl").containsMatchIn(t)) add("ataxia") })
                put("unclear", Regex("^(not great|meh|so so|regular|mas o menos)$").matches(t))
            })
            "followup" -> out(buildJsonObject { put("symptom", "headache"); put("question", if (r.prompt.contains("Spanish")) "¿Te duele la cabeza ahora?" else "Do you have a headache right now?") })
            "explain" -> {
                val d = runCatching { Json.parseToJsonElement(r.text ?: "{}").jsonObject["decision"]?.jsonPrimitive?.content }.getOrNull()
                out(buildJsonObject {
                    when (d) {
                        "go_down" -> { put("title", "Go down now"); put("body", "A danger sign was found. Go down now with someone; even 300 to 1,000 m lower helps a lot.") }
                        "no_higher" -> { put("title", "Don't go higher today"); put("body", "This is altitude sickness. Rest here, drink, and check again in 4 hours. If it gets worse, go down.") }
                        else -> { put("title", "You can continue"); put("body", "No altitude sickness by the score. Go slow, drink, and check again this evening.") }
                    }
                })
            }
            "ask" -> out(buildJsonObject { put("answer", "Demo mode: trip answers come from your pack (altitudes, villages, helipads, signal spots)."); put("fromPack", true) })
            "medq" -> InferenceResult(buildJsonObject { put("answer", "Demo mode: a real build asks cloud Gemini with Google Search grounding and shows the sources."); put("caution", "Confirm with a doctor or pharmacist.") }.toString(), "cloud")
            "packRead", "packFix" -> out(buildJsonObject { put("routeName", demoPack["routeName"]!!); put("days", demoPack["days"]!!) })
            "packPlaces" -> out(buildJsonObject { put("places", demoPack["places"]!!) })
            else -> out(JsonObject(emptyMap()))
        }
    }
}
