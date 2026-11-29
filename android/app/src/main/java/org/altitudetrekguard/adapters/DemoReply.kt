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
                put("fatigue", lvl(t, listOf("tired", "exhausted", "wrecked", "weak", "drained", "cansad", "agotad", "debil")))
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
            "planFill" -> out(buildJsonObject { put("days", buildJsonArray {
                for (part in (r.text ?: "").split(Regex(",|\\bthen\\b|\\band\\b|\\.|;", RegexOption.IGNORE_CASE)).map { it.trim() }.filter { it.isNotEmpty() }) {
                    if (Regex("\\b(rest|descanso)\\b", RegexOption.IGNORE_CASE).containsMatchIn(part)) add(buildJsonObject { put("place", ""); put("rest", true); put("altM", JsonNull) })
                    else { val name = part.replace(Regex("\\b(tomorrow|today|there|we go|go|to|then)\\b", RegexOption.IGNORE_CASE), "").replace(Regex("\\s+"), " ").trim()
                        if (name.isNotEmpty()) add(buildJsonObject { put("place", name); put("rest", false); put("altM", if (src == "cloud" && name.contains("thukla", true)) JsonPrimitive(4620) else JsonNull) }) }
                } }) })
            "incident" -> out(buildJsonObject { var n = 0; put("events", buildJsonArray {
                if (Regex("oxyg|oxig").containsMatchIn(t)) { n++; add(buildJsonObject { put("type", "oxygen"); put("detail", if (Regex("two litres|2 litres|dos litros").containsMatchIn(t)) "Oxygen started, 2 L/min (as stated)" else "Oxygen started (flow not stated)"); put("minutesAgo", JsonNull) }) }
                if (t.contains("vomit")) { n++; add(buildJsonObject { put("type", "symptom"); put("detail", if (Regex("help|support|ayuda").containsMatchIn(t)) "Vomited again; walking with support" else "Vomited again"); put("minutesAgo", JsonNull) }) }
                if (Regex("dexa|acetazol|diamox|gave her the|gave him the").containsMatchIn(t)) { n++; add(buildJsonObject { put("type", "medicine"); put("detail", "${if (t.contains("dexa")) "Dexamethasone" else "Medicine"} given (as stated). Dose: not stated"); put("minutesAgo", JsonNull) }) }
                if (n == 0) add(buildJsonObject { put("type", "other"); put("detail", (r.text ?: "").take(110)); put("minutesAgo", JsonNull) })
            }) })
            "handover" -> out(buildJsonObject { put("title", "Handover: altitude illness"); put("body", (r.text ?: "").lines().take(8).joinToString(" ")) })
            "summary" -> { val es = r.prompt.contains("Spanish"); val down = (r.text ?: "").contains("descending")
                out(buildJsonObject { put("text", if (es) (if (down) "El grupo está bajando con el guía porque una persona empeoró por la noche. La agencia tiene la solicitud de evacuación. Próxima actualización cuando el teléfono encuentre señal." else "Todo normal según la última actualización. Próxima actualización cuando el teléfono encuentre señal.")
                    else (if (down) "One person got worse overnight; the group is descending with the guide. The evacuation request is open with the agency. Next update when the phone finds signal." else "No issues at the last update. Next update when the phone finds signal.")) }) }
            "review" -> out(buildJsonObject { put("text", if (Regex("go_down|no_higher").containsMatchIn(r.text ?: "")) "Symptoms began on the first night above 4,000 m, right after the biggest climb of the trip. The score rose while staying at the same altitude, which is why the rule said go down. Next trip: slower days above 3,500 m."
                else "No altitude sickness so far: every check was OK, including the first night after the biggest climb. Keep the same pace and keep checking twice a day.") })
            "report" -> out(buildJsonObject { put("summary", "Altitude illness during an EBC trek. Symptoms rose at about 4,400 m; the fixed rules said go down; the group descended with the guide. Every line keeps its original time and rule."); put("lines", JsonArray((r.text ?: "").lines().filter { it.isNotBlank() }.map { JsonPrimitive(it) })) })
            "recheck" -> out(buildJsonObject { put("note", "Places and altitudes checked with Google Maps. HRA Pheriche aid post is usually open in the autumn season."); put("suggestions", buildJsonArray {
                for (l in (r.text ?: "").lines()) { val m = Regex("^day (\\d+): (.*?) (\\d+|unknown) m").find(l) ?: continue
                    if (m.groupValues[3] == "unknown" && m.groupValues[2].contains("thukla", true)) add(buildJsonObject { put("day", m.groupValues[1].toInt()); put("action", "set_alt"); put("altM", 4620); put("reason", "Thukla is about 4,620 m (Google Maps).") })
                    else if (l.contains("[code warning R-GAIN]") && m.groupValues[2].contains("lobuche", true)) add(buildJsonObject { put("day", m.groupValues[1].toInt()); put("action", "add_rest"); put("altM", JsonNull); put("reason", "${m.groupValues[2]} is a big climb with no rest day after: add one.") }) }
            }) })
            else -> out(JsonObject(emptyMap()))
        }
    }
}
