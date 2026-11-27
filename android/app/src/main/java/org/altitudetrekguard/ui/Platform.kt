package org.altitudetrekguard.ui

import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.location.LocationListener
import android.location.LocationManager
import android.os.Looper
import android.speech.tts.TextToSpeech
import org.altitudetrekguard.domain.Pt
import java.util.Locale

/** Re-check alarms (F5): an inexact alarm (no special permission) that shows a notification, also at night. */
object Recheck {
    const val CHANNEL = "recheck"
    fun schedule(c: Context, personId: String, name: String, at: Long) {
        val i = Intent(c, RecheckReceiver::class.java).putExtra("name", name)
        val pi = PendingIntent.getBroadcast(c, personId.hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        (c.getSystemService(Context.ALARM_SERVICE) as AlarmManager).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
    }
}

class RecheckReceiver : BroadcastReceiver() {
    @SuppressLint("MissingPermission")
    override fun onReceive(c: Context, intent: Intent) {
        val nm = c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.createNotificationChannel(NotificationChannel(Recheck.CHANNEL, "Re-check alarms", NotificationManager.IMPORTANCE_HIGH))
        val open = PendingIntent.getActivity(c, 0, Intent(c, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val n = android.app.Notification.Builder(c, Recheck.CHANNEL).setSmallIcon(org.altitudetrekguard.R.drawable.ic_pika)
            .setContentTitle("Altitude Trek Guard").setContentText("Time to re-check ${intent.getStringExtra("name")}").setContentIntent(open).setAutoCancel(true).build()
        runCatching { nm.notify(System.currentTimeMillis().toInt(), n) }
    }
}

/** GPS trail: works with no signal. Battery-light (2 min / 25 m); the domain filters again. */
object Gps {
    private var listener: LocationListener? = null
    @SuppressLint("MissingPermission")
    fun start(c: Context, onPoint: (Pt) -> Unit) {
        if (listener != null) return
        val lm = c.getSystemService(Context.LOCATION_SERVICE) as LocationManager
        val l = LocationListener { loc -> onPoint(Pt(loc.latitude, loc.longitude, if (loc.hasAltitude()) loc.altitude else null, System.currentTimeMillis())) }
        listener = l
        for (p in listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)) runCatching {
            if (lm.isProviderEnabled(p)) { lm.requestLocationUpdates(p, 120_000L, 25f, l, Looper.getMainLooper()); lm.getLastKnownLocation(p)?.let { l.onLocationChanged(it) } }
        }
    }
}

/** Read aloud with the phone's own voice (on-device TTS, not AI). */
class Voice(c: Context) {
    private var ready = false
    private val tts = TextToSpeech(c) { ready = it == TextToSpeech.SUCCESS }
    fun say(text: String, lang: String) { if (!ready) return; tts.language = if (lang == "es") Locale("es", "ES") else Locale.US; tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "atg") }
}
