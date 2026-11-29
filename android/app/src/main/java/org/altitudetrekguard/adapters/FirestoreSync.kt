package org.altitudetrekguard.adapters

import com.google.firebase.Firebase
import com.google.firebase.firestore.SetOptions
import com.google.firebase.firestore.firestore
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeout
import org.altitudetrekguard.ports.SyncPort

/** Firestore adapter (reused from Nobody Missing). Doc id = job id, so retries are idempotent. */
class FirestoreSync : SyncPort {
    override suspend fun put(path: String, data: Map<String, Any?>) {
        // A write that never settles (weak signal) must not freeze the outbox: fail it, retry next pass.
        withTimeout(20_000) { Firebase.firestore.document(path).set(data + ("updatedAt" to System.currentTimeMillis()), SetOptions.merge()).await() }
    }
    override suspend fun list(collection: String) = withTimeout(20_000) { Firebase.firestore.collection(collection).get().await() }.documents.map { (it.data ?: emptyMap()) + ("id" to it.id) }
}
