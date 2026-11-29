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

/** Same guarantees as web pipeline.test.ts: call budget, privacy guard, names never synced, automatic jobs on signal. */
class PipelineTest {
    private fun load(p: String) = Json.parseToJsonElement(File("../../shared/$p").readText()).jsonObject
    private val rules = Rules(load("rules/defaults.json"))
    private val schemas = listOf("symptoms", "followup", "explain", "answer", "medAnswer", "itinerary", "places", "planFill", "incident", "summary", "report", "recheck").associateWith { load("schemas/$it.json") }
    private val routes = org.altitudetrekguard.domain.Routes(load("routes/routes.json"))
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
    @Test fun oneLoopEndToEndNamesNeverSynced() = runTest {
        val sync = MemorySync(); val conn = FakeConnectivity(false)
        val dr = DemoReply(demo)
        val now = java.time.LocalDate.parse("2026-11-29").atStartOfDay(java.time.ZoneId.systemDefault()).toInstant().toEpochMilli() + 18 * 3_600_000
        val app = TrekApp(Adapters("test", FakeInference { dr.reply(it) }, sync, conn), rules, schemas, prompts, routes, null, { now })
        Demo.load(app); app.setShareNames(false)
        val f = app.facts()
        assertEquals(3867, f.lastNight?.sleepAltM); assertEquals(4410, f.curAltM); assertEquals(543, f.gainTodayM); assertNotNull(f.arrivedAt)
        assertEquals("Dingboche", app.planToday()?.place)
        assertEquals("check:demo-sofia", nextAction(app)?.to) // Today's Next button: the evening check is due
        val text = "Peor dolor de cabeza, vomité, y se tambalea"
        val w = app.words("demo-sofia", text, "es")
        val rec = app.finish("demo-sofia", w, w.scores, null, text)
        assertEquals("go_down", rec.verdict); assertEquals(3867, rec.descentAltM)
        conn.online = true; app.syncNow()
        val synced = sync.docs.values.toString()
        for (secret in listOf("Sofia", "amlodipine", "tambalea", "Peor")) assertFalse(secret, synced.contains(secret))
        assertTrue(sync.docs.keys.any { it.contains("/evac/") })
        assertEquals("draft", sync.docs["trips/${app.state.tripId}/report/current"]?.get("status")) // drafted by itself; the agency approves
        assertNotNull(app.state.suggestion) // automatic plan re-check on signal: a suggestion, applied only by a tap
    }
    @Test fun medicineQuestionNeverOnDevice() = runTest {
        val inf = FakeInference { DemoReply(demo).reply(it) }; val conn = FakeConnectivity(false)
        val app = TrekApp(Adapters("test", inf, MemorySync(), conn), rules, schemas, prompts, routes, null)
        assertTrue(app.isMedQ("Can Sofia take ibuprofen with her blood-pressure pills?"))
        app.askMedicine("Can Sofia take ibuprofen with her blood-pressure pills?", "en"); app.syncNow()
        assertTrue(inf.calls.none { it.task == "medq" })
        conn.online = true; app.syncNow()
        assertEquals("only_in_cloud", inf.calls.first { it.task == "medq" }.mode); assertFalse(app.state.answers.first().read)
    }
    @Test fun incidentNumbersNeverInvented() = runTest {
        val inf = FakeInference { if (it.task == "incident") j("""{"events":[{"type":"oxygen","detail":"Oxygen 2 L/min, 4 mg given","minutesAgo":null}]}""") else DemoReply(demo).reply(it) }
        val app = TrekApp(Adapters("test", inf, MemorySync(), FakeConnectivity(false)), rules, schemas, prompts, routes, null)
        Demo.load(app); app.startDescent("demo-sofia")
        app.incidentNote("gave her oxygen two litres")
        assertEquals("Oxygen 2 L/min, ? mg given", app.state.events.last().detail)
    }
}
