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

data class Adapters(val env: String, val inference: InferencePort, val sync: SyncPort, val connectivity: ConnectivityPort)

/** AdapterFactory: prod (Firebase) or demo (no google-services.json). The only place adapters are built. */
object AdapterFactory {
    fun create(context: Context, demoPack: JsonObject): Adapters =
        if (FirebaseApp.getApps(context).isEmpty()) Adapters("demo", FakeInference("available") { DemoReply(demoPack).reply(it) }, MemorySync(), HttpConnectivity())
        else {
            // App Check is required for AI Logic: debug provider in debug builds (register the token), Play Integrity in release.
            Firebase.appCheck.installAppCheckProviderFactory(
                if (BuildConfig.DEBUG) DebugAppCheckProviderFactory.getInstance() else PlayIntegrityAppCheckProviderFactory.getInstance())
            Firebase.auth.signInAnonymously() // silent, no login screens; retried by the SDK
            Adapters("prod", FirebaseAiLogicInference(), FirestoreSync(), HttpConnectivity())
        }
}
