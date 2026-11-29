package org.altitudetrekguard.adapters

import android.content.Context
import com.google.firebase.Firebase
import com.google.firebase.FirebaseApp
import com.google.firebase.appcheck.appCheck
import com.google.firebase.appcheck.debug.DebugAppCheckProviderFactory
import com.google.firebase.appcheck.playintegrity.PlayIntegrityAppCheckProviderFactory
import com.google.firebase.auth.auth
import kotlinx.serialization.json.JsonObject
import org.altitudetrekguard.BuildConfig
import org.altitudetrekguard.ports.*

data class Adapters(val env: String, val inference: InferencePort, val sync: SyncPort, val connectivity: ConnectivityPort, val geo: GeoPort? = null)

/** No Firebase config: AI is off. The app never answers for the AI (checks use the tap form, the rules still decide). */
class NoInference : InferencePort {
    override suspend fun onDeviceStatus() = "no_api"
    override suspend fun generate(r: InferenceRequest): InferenceResult = error("AI not connected: add android/app/google-services.json")
}

/** AdapterFactory: prod (Firebase) or demo (no google-services.json). The only place adapters are built. */
object AdapterFactory {
    fun create(context: Context, demoPack: JsonObject): Adapters =
        if (FirebaseApp.getApps(context).isEmpty()) Adapters("demo", NoInference(), MemorySync(), HttpConnectivity(), OpenMeteoGeo()) // no config: no AI at all (never canned answers); tap form + rules still work
        else {
            // App Check is required for AI Logic: debug provider in debug builds (register the token), Play Integrity in release.
            Firebase.appCheck.installAppCheckProviderFactory(
                if (BuildConfig.DEBUG) DebugAppCheckProviderFactory.getInstance() else PlayIntegrityAppCheckProviderFactory.getInstance())
            Firebase.auth.signInAnonymously() // silent, no login screens; retried by the SDK
            Adapters("prod", FirebaseAiLogicInference(), FirestoreSync(), HttpConnectivity(), OpenMeteoGeo())
        }
}
