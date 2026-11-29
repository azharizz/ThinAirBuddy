package org.altitudetrekguard.adapters

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.altitudetrekguard.ports.ConnectivityPort
import java.net.HttpURLConnection
import java.net.URL

/** Real internet check with a short timeout; never trusts the OS "connected" flag (6.10). */
class HttpConnectivity(private val timeoutMs: Int = 4000) : ConnectivityPort {
    /** Two tries: one slow or dropped request on a busy phone must not flip the app to "No signal". */
    override suspend fun check(): Boolean = withContext(Dispatchers.IO) {
        repeat(2) {
            if (runCatching {
                (URL("https://firestore.googleapis.com/").openConnection() as HttpURLConnection).run {
                    connectTimeout = timeoutMs; readTimeout = timeoutMs; requestMethod = "HEAD"; responseCode; disconnect(); true
                }
            }.getOrDefault(false)) return@withContext true
        }
        false
    }
}
