package org.altitudetrekguard

import android.app.Application
import com.google.firebase.Firebase
import com.google.firebase.FirebaseApp
import com.google.firebase.remoteconfig.remoteConfig
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.*
import org.altitudetrekguard.adapters.AdapterFactory
import org.altitudetrekguard.domain.Rules
import org.altitudetrekguard.features.TrekApp
import java.io.File

class AtgApp : Application() {
    lateinit var trek: TrekApp
    lateinit var demoPack: JsonObject
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    override fun onCreate() {
        super.onCreate()
        val read = { p: String -> assets.open(p).bufferedReader().readText() }
        demoPack = Json.parseToJsonElement(read("demo/ebc-pack.json")).jsonObject
        val adapters = AdapterFactory.create(this, demoPack)
        // Remote Config: last activated values now (works offline), fresh ones for the next start. Key-by-key merge.
        val defaults = Json.parseToJsonElement(read("rules/defaults.json")).jsonObject
        val remote = if (FirebaseApp.getApps(this).isEmpty()) null else Firebase.remoteConfig.run { fetchAndActivate(); getString("rules").takeIf { it.isNotBlank() } }
        val merged = remote?.let { r -> runCatching { val o = Json.parseToJsonElement(r).jsonObject
            JsonObject(defaults + o + ("routerPolicy" to JsonObject(defaults["routerPolicy"]!!.jsonObject + (o["routerPolicy"] as? JsonObject ?: JsonObject(emptyMap()))))) }.getOrNull() } ?: defaults
        val schemas = listOf("symptoms", "followup", "explain", "answer", "medAnswer", "itinerary", "places", "planFill", "incident", "summary", "report", "recheck").associateWith { Json.parseToJsonElement(read("schemas/$it.json")).jsonObject }
        val prompts = Json.parseToJsonElement(read("prompts/pack.json")).jsonObject["tasks"]!!.jsonObject.mapValues { it.value.jsonPrimitive.content }
        val routes = org.altitudetrekguard.domain.Routes(Json.parseToJsonElement(read("routes/routes.json")).jsonObject)
        // Help places bundled offline for the demo route (clinics in season, helipads): OSM-style data, never Google Maps output.
        val help = demoPack["places"]!!.jsonArray.map { it.jsonObject }.filter { it["type"]!!.jsonPrimitive.content in setOf("clinic", "helipad") }
            .map { it["name"]!!.jsonPrimitive.content to org.altitudetrekguard.domain.Geo(it["altM"]?.jsonPrimitive?.intOrNull, it["lat"]!!.jsonPrimitive.double, it["lng"]!!.jsonPrimitive.double) }
        trek = TrekApp(adapters, Rules(merged), schemas, prompts, routes, File(filesDir, "state3.json"), help = help)
        scope.launch { trek.checkDevice(); trek.router.warm() } // first check fast: Nano loaded before anyone speaks
        scope.launch { while (true) { runCatching { trek.syncNow() }; delay(30_000) } } // outbox + automatic jobs: by themselves when signal returns
    }
}
