package org.altitudetrekguard

import kotlinx.serialization.json.*
import org.altitudetrekguard.domain.*
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** The same shared/fixtures as web (Vitest): both platforms decide identically. Working dir is android/app. */
class EngineFixturesTest {
    private fun load(path: String) = Json.parseToJsonElement(File("../../shared/$path").readText()).jsonObject
    private val r = Rules(load("rules/defaults.json"))
    private fun JsonObject.ints(k: String) = this[k]!!.jsonArray.map { it.jsonPrimitive.int }

    @Test fun setC_planRules() {
        for (c in load("fixtures/setC_itineraries.json")["items"]!!.jsonArray.map { it.jsonObject }) {
            val e = c["expect"]!!.jsonObject
            assertEquals(c.s("id"), PlanWarnings(e.ints("gain"), e.ints("rest")), checkPlan(c.ints("sleep"), r))
        }
    }

    @Test fun setD_verdictsTestsSmsDescent() {
        val d = load("fixtures/setD_verdicts.json")
        for (v in d["verdict"]!!.jsonArray.map { it.jsonObject }) {
            val prev = (v["prev"] as? JsonObject)?.let { Prev(it.i("total")!!, it.b("ams")!!) }
            val got = decideVerdict(Scores.of(v.ints("s")), v.strings("flags"), prev, r)
            assertEquals(v.s("id"), v.s("expect"), got.verdict)
            assertEquals(v.s("id"), v.strings("rules"), got.ruleIds)
        }
        for (t in d["tests"]!!.jsonArray.map { it.jsonObject }) {
            assertEquals(t.s("id"), t.strings("expect"), testFlags(Tests(t.s("gait"), t.i("breathsPerMin"), t.strings("observed")), r))
        }
        for (n in d["needTests"]!!.jsonArray.map { it.jsonObject }) {
            assertEquals(n.s("id"), n.b("expect"), needTests(Scores.of(n.ints("s")), n.strings("hints"), n.strings("codeFlags"), r))
        }
        for (s in d["sms"]!!.jsonArray.map { it.jsonObject }) {
            val e = s["evac"]!!.jsonObject
            val m = smsEncode(e.s("trip")!!, e.s("person")!!, e.s("verdict")!!, e.i("total")!!, e.strings("flags"), e.d("lat")!!, e.d("lng")!!, e["at"]!!.jsonPrimitive.long)
            assertEquals(s.s("id"), s.s("expect"), m); assertTrue(m.length <= 160)
        }
        for (x in d["descent"]!!.jsonArray.map { it.jsonObject }) {
            assertEquals(x.s("id"), x.i("expect"), descentTarget(x.i("currentAltM")!!, x.ints("okAlts"), x.ints("packSleepAlts"), r))
        }
    }

    @Test fun setB_redFlagWordsByCode() {
        for (i in load("fixtures/setB_redflags.json")["items"]!!.jsonArray.map { it.jsonObject }) {
            // found = a red flag (go down now) or a hint (the walk test becomes required and decides); decoys: no red flag
            val t = i.s("text")!!; val want = i.strings("expect").toSet()
            if (want.isEmpty()) assertEquals(i.s("id"), emptySet<String>(), scanRedFlags(t, r).toSet())
            else assertEquals(i.s("id"), want, (scanRedFlags(t, r) + scanHints(t, r)).toSet())
        }
        assertEquals(emptyList<String>(), scanRedFlags("slightly wobbly legs from the descent", r))
        assertEquals(listOf("ataxia"), scanHints("slightly wobbly legs from the descent", r))
    }

    @Test fun setE_medicineQuestionsNeverOnDevice() {
        for (q in load("fixtures/setE_questions.json")["items"]!!.jsonArray.map { it.jsonObject }) {
            assertEquals(q.s("id"), q.s("expect"), if (isMedicineQuestion(q.s("text")!!, r)) "medq" else "ask")
        }
    }

    @Test fun llsAndTomorrow() {
        assertEquals(false, lls(Scores.of(listOf(0, 3, 3, 3)), r).ams)
        assertEquals("moderate", lls(Scores.of(listOf(2, 2, 2, 0)), r).band)
        val sleep = listOf(1400, 2610, 3440, 3440, 3867, 4410)
        assertEquals(listOf("R-GAIN"), tomorrowWarnings(sleep, 4, listOf("ok"), r))
        assertEquals(listOf("R-PERSON"), tomorrowWarnings(sleep, 3, listOf("no_higher"), r))
        assertEquals(31, breathsPerMin(14, 17))
    }
}
