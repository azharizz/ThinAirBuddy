package org.altitudetrekguard

import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.*
import org.altitudetrekguard.adapters.DemoReply
import org.altitudetrekguard.adapters.FakeConnectivity
import org.altitudetrekguard.adapters.FakeInference
import org.altitudetrekguard.adapters.MemorySync
import org.altitudetrekguard.adapters.Adapters
import org.altitudetrekguard.domain.Rules
import org.altitudetrekguard.features.*
import org.altitudetrekguard.ports.InferenceRequest
import org.altitudetrekguard.ports.InferenceResult
import org.junit.Assert.*
import org.junit.Test
import java.io.File

/** Same guarantees as web pipeline.test.ts: call budget, privacy guard, pack <= 3 rounds, names never synced. */
class PipelineTest {
    private fun load(p: String) = Json.parseToJsonElement(File("../../shared/$p").readText()).jsonObject
    private val rules = Rules(load("rules/defaults.json"))
    private val schemas = listOf("symptoms", "followup", "explain", "answer", "medAnswer", "itinerary", "places").associateWith { load("schemas/$it.json") }
    private val prompts = load("prompts/pack.json")["tasks"]!!.jsonObject.mapValues { it.value.jsonPrimitive.content }
    private val demo = load("demo/ebc-pack.json")
    private fun j(o: String, src: String = "device") = InferenceResult(o, src)
    private fun router(inf: FakeInference, online: Boolean = true) = InferenceRouter(inf, rules, schemas, prompts, { online })
    private val sym = """{"headache":1,"gi":1,"fatigue":1,"dizziness":0,"hints":[],"unclear":false}"""
    private val explain = """{"title":"Rest","body":"Rest here."}"""

    @Test fun normalCheckIsTwoCalls() = runTest {
        val inf = FakeInference { if (it.task == "extract") j(sym) else j(explain) }
        val w = analyzeWords("mild headache, bit nauseous, tired", "en", router(inf), rules)
        val o = finishCheck(w.scores, w.codeFlags, null, null, "en", w.calls, w.source, router(inf), rules)
        assertEquals("no_higher", o.d.verdict); assertEquals(2, o.calls)
        assertEquals(listOf("extract", "explain"), inf.calls.map { it.task })
    }
    @Test fun unclearIsThreeCallsMax() = runTest {
        val inf = FakeInference { when (it.task) { "extract" -> j(sym.replace("\"unclear\":false", "\"unclear\":true")); "followup" -> j("""{"symptom":"headache","question":"Headache now?"}"""); else -> j(explain) } }
        val r = router(inf)
        val w = analyzeWords("not great", "en", r, rules)
        val o = finishCheck(w.scores, w.codeFlags, null, null, "en", w.calls, w.source, r, rules)
        assertEquals(3, o.calls); assertTrue(inf.calls.size <= rules.checkBudget)
    }
    @Test fun redFlagWordsSkipExtraction() = runTest {
        val inf = FakeInference { j(explain) }
        val w = analyzeWords("She's wobbly and can't walk straight", "en", router(inf), rules)
        val o = finishCheck(w.scores, w.codeFlags, null, null, "en", w.calls, w.source, router(inf), rules)
        assertEquals("go_down", o.d.verdict); assertEquals(listOf("explain"), inf.calls.map { it.task })
    }
    @Test fun healthWordsNeverGoToCloud() = runTest {
        val noNano = FakeInference("unavailable") { j(sym, "cloud") }
        assertTrue(analyzeWords("bad headache", "en", router(noNano), rules).needForm); assertTrue(noNano.calls.isEmpty())
        val sdkBug = FakeInference { j(sym, "cloud") } // ONLY_ON_DEVICE answered by the cloud (SDK#10635)
        assertTrue(analyzeWords("bad headache", "en", router(sdkBug), rules).needForm)
    }
    @Test fun packAgentAtMostThreeRounds() = runTest {
        val dr = DemoReply(demo)
        val ok = FakeInference { dr.reply(it) }
        val r = buildPack(demo["itineraryText"]!!.jsonPrimitive.content, router(ok), rules)
        assertEquals("ok", r.status); assertEquals(2, r.calls); assertEquals(listOf(2, 5, 7), r.warnings.gain)
        val bad = FakeInference { if (it.task == "packRead") j("""{"routeName":"x","days":[{"day":0,"place":"A","sleepAltM":1400,"maxAltM":1000}]}""", "cloud") else dr.reply(it) }
        val r2 = buildPack("...", router(bad), rules)
        assertEquals(3, r2.calls); assertEquals(listOf("packRead", "packFix", "packPlaces"), bad.calls.map { it.task })
        assertEquals("needs_signal", buildPack("...", router(FakeInference { dr.reply(it) }, online = false), rules).status)
    }
    @Test fun oneLoopEndToEndNamesNeverSynced() = runTest {
        val sync = MemorySync(); val conn = FakeConnectivity(false)
        val dr = DemoReply(demo)
        val app = TrekApp(Adapters("test", FakeInference { dr.reply(it) }, sync, conn), rules, schemas, prompts, null) { java.time.LocalDate.parse("2026-11-29").atStartOfDay(java.time.ZoneId.systemDefault()).toInstant().toEpochMilli() + 18 * 3_600_000 }
        app.createTrip(packOf(demo), listOf(Triple("Sofia Ruiz", 58, "es")), listOf("amlodipine"), "agency", "Kathmandu office", "2026-11-24")
        assertEquals("Dingboche", app.today()!!.place)
        val pid = app.state.people[0].id
        val text = "Peor dolor de cabeza, vomité, y se tambalea"
        val w = app.words(text, "es")
        val rec = app.finish(pid, w, w.scores, null, text)
        assertEquals("go_down", rec.verdict); assertEquals(3867, rec.descentAltM)
        conn.online = true; app.syncNow()
        val synced = sync.docs.values.toString()
        assertFalse(synced.contains("Sofia")); assertFalse(synced.contains("amlodipine")); assertFalse(synced.contains("tambalea"))
        assertTrue(sync.docs.keys.any { it.contains("/evac/") })
        assertEquals("medq", app.ask("Can Sofia take ibuprofen with her blood-pressure pills?", "en").first)
    }
}
