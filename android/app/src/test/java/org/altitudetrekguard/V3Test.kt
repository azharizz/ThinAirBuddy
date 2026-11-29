package org.altitudetrekguard

import kotlinx.serialization.json.*
import org.altitudetrekguard.domain.*
import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.time.LocalDateTime
import java.time.ZoneId

/** Same golden cases as web/src/domain/v3.test.ts (sets C/M plan, H/L oxygen, K history, G track facts). */
class V3Test {
    private fun load(p: String) = Json.parseToJsonElement(File("../../shared/$p").readText()).jsonObject
    private val rules = Rules(load("rules/defaults.json")); private val routes = Routes(load("routes/routes.json"))
    private val z = ZoneId.systemDefault()
    private fun at(d: Int, h: Int, m: Int = 0) = LocalDateTime.of(2026, 11, d, h, m).atZone(z).toInstant().toEpochMilli()

    @Test fun planWarningsEbc() {
        val p = routes.plan("EBC classic", 0)
        val w = planWarnings(p.days, p.startAltM, rules)
        assertEquals("a", w[1]?.lvl); assertEquals("a", w[4]?.lvl); assertEquals("r", w[6]?.lvl); assertEquals("R-GAIN", w[6]?.rule)
    }
    @Test fun restDayTurnsRedAmber() {
        val d = listOf(PlanDay("A", 3500), PlanDay("B", 4100), PlanDay("C", 4500))
        assertEquals("r", planWarnings(d, 3300, rules)[1]?.lvl); assertEquals("a", planWarnings(addRestAfter(d, 1), 3300, rules)[1]?.lvl)
    }
    @Test fun visitJumpMissing() {
        val c = routes.plan("Jade Dragon cable car", 0)
        val w = planWarnings(c.days, c.startAltM, rules); assertEquals("R-VISIT", w[1]?.rule); assertNull(w[2])
        assertEquals("R-JUMP", planWarnings(listOf(PlanDay("Lhasa", 3650)), 1400, rules)[0]?.rule)
        assertEquals("R-MISSING", planWarnings(listOf(PlanDay("Thukla camp", null)), 4410, rules)[0]?.rule)
        assertEquals(listOf(4410, 4410, null, 4940), routes.daysFromNames(listOf("dingboche" to false, "" to true, "Thukla camp" to false, "Lobuche" to false), "ai_device").map { it.altM })
    }
    @Test fun oxygenProductExample() {
        val o = Oxygen(listOf(Cylinder(4.0, 300.0), Cylinder(4.0, 300.0)), 0, at(27, 2, 30), 2.0)
        val p = oxygenPlan(o, at(27, 2, 30))!!
        assertEquals(504, Math.round(p.per[0].minutes).toInt()); assertEquals(1008, Math.round(p.totalMin).toInt())
        assertNull(oxygenPlan(o.copy(flowLpm = null), at(27, 3)))
    }
    @Test fun coldIsNotALeakButRealUseIs() {
        val base = Oxygen(listOf(Cylinder(4.0, 300.0), Cylinder(4.0, 300.0)), 0, at(27, 2, 30), 2.0)
        val cold = base.copy(reads = listOf(GaugeRead(0, at(27, 2, 30), 300.0, 15.0), GaugeRead(0, at(27, 3, 30), Math.round((300 - 2 * 60 / 4.0) * 264 / 288).toDouble(), -9.0)))
        assertFalse(oxygenPlan(cold, at(27, 3, 30))!!.leak)
        val leak = base.copy(reads = listOf(GaugeRead(0, at(27, 2, 30), 300.0, 15.0), GaugeRead(0, at(27, 3, 30), 300 - 3 * 60 / 4.0, 15.0)))
        assertTrue(oxygenPlan(leak, at(27, 3, 30))!!.leak)
        val small = Oxygen(listOf(Cylinder(2.0, 100.0)), 0, at(27, 22), 4.0)
        assertEquals(listOf("short_descent", "short_night", "last_cylinder"), oxygenWarnings(oxygenPlan(small, at(27, 22))!!, 120, minutesToFirstLight(at(27, 22), z)))
    }
    @Test fun openerFromLastCheck() {
        val last = LastCheck(at(27, 18, 30), Scores(1, 0, 2, 0), 3)
        assertEquals("At 18:30 you had a mild headache. Better, same or worse? Any nausea, tiredness, dizziness?", opener(last, "en", z))
        assertTrue(opener(last, "es", z).contains("A las 18:30 tenías dolor de cabeza leve"))
    }
    @Test fun trackFactsReplayed() {
        fun P(d: Int, h: Int, m: Int, lat: Double, lng: Double, alt: Double, data: Boolean = false) = TrackPt(lat, lng, alt, at(d, h, m), if (data) 3 else 0, data)
        val t = listOf(P(25, 22, 0, 27.8048, 86.714, 3445.0), P(25, 23, 30, 27.8048, 86.714, 3436.0), P(26, 2, 0, 27.8048, 86.714, 3440.0),
            P(26, 8, 0, 27.8048, 86.714, 3440.0, true), P(26, 9, 0, 27.8195, 86.7349, 3550.0), P(26, 10, 30, 27.825, 86.75, 3250.0), P(26, 12, 30, 27.8362, 86.7642, 3867.0),
            P(26, 22, 30, 27.8362, 86.7642, 3870.0), P(27, 1, 0, 27.8362, 86.7642, 3864.0),
            P(27, 8, 0, 27.8362, 86.7642, 3867.0), P(27, 8, 50, 27.8326, 86.7765, 3820.0), P(27, 9, 40, 27.8573, 86.7946, 3985.0, true),
            P(27, 10, 30, 27.87, 86.81, 4010.0), P(27, 11, 20, 27.88, 86.82, 4190.0), P(27, 12, 10, 27.892, 86.831, 4410.0), P(27, 12, 20, 27.8921, 86.8311, 4412.0), P(27, 12, 40, 27.892, 86.8312, 4408.0))
        val name = { p: TrackPt -> placeName(p.lat, p.lng, emptyList(), routes) }
        val f = trackFacts(t, at(27, 18), name, z)
        assertEquals(listOf(3440, 3867), f.nights.map { it.sleepAltM }); assertEquals(543, f.gainTodayM); assertEquals(970, f.gain2DaysM)
        assertEquals(at(27, 12, 10), f.arrivedAt); // 6 h later: arrival even at an unknown place
        assertNull(arrivedAt(t, at(27, 12, 20), z))
        assertEquals(at(27, 12, 10), arrivedAt(t, at(27, 12, 26), z) { haversineM(it.lat, it.lng, 27.892, 86.831) <= 1000 }); assertNull(arrivedAt(t, at(27, 12, 40), z)) // unknown place: 60 min
        val d = descentInfo(t, 3867, name)!!; assertEquals("Deboche", d.name); assertEquals(200, d.upMin); assertEquals(120, d.estDownMin)
        assertEquals("Pangboche", f.signal?.name); assertEquals(90, f.signal?.downMin)
    }

    @Test fun learnedPlacesFillOfflineAfterTheBundledList() {
        assertEquals(null, routes.lookup("Huaraz"))
        routes.learn("Huaraz", 3051, -9.526, -77.529)
        assertEquals(3051, routes.lookup("huaraz (rest)")?.altM)
        assertEquals(3440, routes.lookup("Namche Bazaar")?.altM) // the bundled list still wins
        routes.forgetLearned(); assertEquals(null, routes.lookup("Huaraz"))
    }

    @Test fun forecastKeepsTheEarlierValueOnABigChange() {
        fun w(vararg lows: Int, at: Long = 0) = Weather(at, "open-meteo", lows.mapIndexed { k, c -> WxNight("Namche", "2026-12-0${k + 1}", c) })
        val m = Wx.merge(w(-8, -9, at = 1), w(-13, -10, at = 2))
        assertEquals(-8, m.nights[0].prevC); assertEquals(null, m.nights[1].prevC)
        assertEquals("Colder than the earlier forecast: -8 → -13 °C", Wx.changeText(m.nights[0]))
        assertEquals(-8, Wx.merge(m, w(-12, at = 3)).nights[0].prevC)
        assertEquals(null, Wx.merge(Weather(0, "sim", listOf(WxNight("Namche", "2026-12-01", 5))), w(-10)).nights[0].prevC)
        val j = Json.parseToJsonElement("""[{"current":{"temperature_2m":-7.4},"daily":{"time":["2026-12-01","2026-12-02"],"temperature_2m_min":[-9.6,null]}},{"daily":{"time":["2026-12-01"],"temperature_2m_min":[10.2]}}]""")
        val p = Wx.parse(j, listOf(WxPlace("Namche", 27.8, 86.7, 3440), WxPlace("Huaraz", -9.5, -77.5, 3051)), 5)!!
        assertEquals(2, p.nights.size); assertEquals(mapOf("Namche" to -7), p.now); assertEquals(-10, Wx.nightAt(p, "Namche (rest)", "2026-12-01")?.lowC)
        assertEquals(p, Wx.fromJson(Wx.toJson(p)))
    }

    @Test fun offlineMapAreasStayWithinTheProviderLimits() {
        val trek = listOf(-9.53 to -77.53, -9.16 to -77.37, -9.02 to -77.47, -9.01 to -77.58)
        val a = OfflineMap.planAreas(trek)
        assertEquals(1, a.size); assertTrue(a[0].maxZ >= 13); assertEquals(a[0].tiles, OfflineMap.tiles(a[0].box, a[0].maxZ).size); assertTrue(a[0].tiles <= 3000)
        val long = (0 until 30).map { 28 + it * 0.2 to 77 + it * 0.2 }
        val b = OfflineMap.planAreas(long)
        assertTrue(b.size > 1); b.forEach { assertTrue(it.tiles <= 3000); assertTrue(it.maxZ >= 12) }
        assertEquals(null, OfflineMap.fitZoom(OfflineMap.Box(70.0, 20.0, 90.0, 40.0)))
    }

    @Test fun planQrMatchesWeb() {
        val web = "TAB1|P|A|EBC classic|2026-11-23|Lukla:2860|Phakding:2610;Namche Bazaar (rest):3440:v;Camp:"
        val p = decodePlan(web, 5)!!
        assertEquals("Lukla", p.startPlace); assertEquals(2860, p.startAltM); assertEquals("2026-11-23", p.startDate)
        assertEquals(listOf(2610, 3440, null), p.days.map { it.altM }); assertTrue(p.days[1].visit)
        assertEquals(web, encodePlan(p))
        val r = routes.plan("EBC classic", 0); assertEquals(r.days.map { it.altM }, decodePlan(encodePlan(r), 0)!!.days.map { it.altM })
        assertNull(decodePlan("TAB1|P|A|x||Lukla:2860|Camp:9999", 0)); assertNull(decodePlan("hello", 0))
        assertTrue(encodeJoin("t-0123456789abcdef0123", "p3", "Tom Lee", "en", "Dawa", "EBC classic").startsWith("$WEB/#/join/TAB1%7CJ%7Ct-0123456789abcdef0123%7Cp3%7CTom%20Lee"))
    }

    @Test fun restNightsFromRepeatedPlaces() {
        val nano = listOf("Lukla" to true, "Phakding" to true, "Namche Bazaar" to true, "Namche Bazaar" to true, "Tengboche" to true, "Dingboche" to true)
        assertEquals(listOf("Lukla", "Phakding", "Namche Bazaar", "Namche Bazaar (rest)", "Tengboche", "Dingboche"), routes.daysFromNames(nano, "ai_device").map { it.place })
    }
}
