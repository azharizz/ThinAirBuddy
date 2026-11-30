package org.altitudetrekguard.ui

import org.altitudetrekguard.BuildConfig

import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.telephony.TelephonyManager
import com.google.zxing.BarcodeFormat
import com.google.zxing.qrcode.QRCodeWriter
import org.altitudetrekguard.R
import org.altitudetrekguard.domain.TrackPt
import java.util.Locale

/** Local reminders (F5): re-check alarms that ring even if the phone sleeps (inexact alarm, no special permission),
 *  plus notifications posted while the app is open (morning check, evening check on arrival, descent re-check). */
object Notify {
    private const val CHANNEL = "checks"
    fun post(c: Context, title: String, body: String, id: Int = title.hashCode()) {
        val nm = c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.createNotificationChannel(NotificationChannel(CHANNEL, "Checks and re-checks", NotificationManager.IMPORTANCE_HIGH))
        val open = PendingIntent.getActivity(c, 0, Intent(c, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val n = android.app.Notification.Builder(c, CHANNEL).setSmallIcon(org.altitudetrekguard.R.drawable.ic_notify).setContentTitle("Thin Air Buddy · $title")
            .setContentText(body).setStyle(android.app.Notification.BigTextStyle().bigText(body)).setContentIntent(open).setAutoCancel(true).build()
        runCatching { nm.notify(id, n) }
    }
    fun scheduleRecheck(c: Context, personId: String, name: String, at: Long) {
        val i = Intent(c, RecheckReceiver::class.java).putExtra("name", name)
        val pi = PendingIntent.getBroadcast(c, personId.hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        (c.getSystemService(Context.ALARM_SERVICE) as AlarmManager).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
    }
}

class RecheckReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, intent: Intent) =
        Notify.post(c, "Re-check ${intent.getStringExtra("name")} now", "They were amber. Oxygen is lowest during sleep, so it often gets worse at night.")
}

/** GPS track + the measured signal level at each point. Works with no data connection. Battery-light (2 min / 25 m). */
object Gps {
    private var listener: LocationListener? = null
    @SuppressLint("MissingPermission")
    fun start(c: Context, onPoint: (TrackPt) -> Unit) {
        if (listener != null) return
        val lm = c.getSystemService(Context.LOCATION_SERVICE) as LocationManager
        val tm = c.getSystemService(Context.TELEPHONY_SERVICE) as TelephonyManager
        val l = LocationListener { loc ->
            val sig = if (Build.VERSION.SDK_INT >= 28) runCatching { tm.signalStrength?.level }.getOrNull() else null // 0-4 bars, no permission needed
            // Altitude: GPS when it measured one (and it calibrates the barometer); else the calibrated barometer; else none.
            val alt = if (loc.hasAltitude()) loc.altitude.also { Barometer.calibrate(it) } else Barometer.calibratedAltitude()
            onPoint(TrackPt(loc.latitude, loc.longitude, alt, System.currentTimeMillis(), sig?.coerceAtMost(3)))
        }
        listener = l
        for (p in listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)) runCatching {
            if (lm.isProviderEnabled(p)) { lm.requestLocationUpdates(p, if (BuildConfig.DEBUG) 3_000L else 120_000L, if (BuildConfig.DEBUG) 0f else 25f, l, Looper.getMainLooper()); lm.getLastKnownLocation(p)?.let { l.onLocationChanged(it) } }
        }
    }
}

/** Read aloud with the phone's own voice (on-device TTS, not AI). */
class Voice(c: Context) {
    private var ready = false
    private val tts = TextToSpeech(c) { ready = it == TextToSpeech.SUCCESS }
    fun say(text: String, lang: String) { if (!ready) return; tts.language = if (lang == "es") Locale("es", "ES") else Locale.US; tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "tab") }
}

/** QR code bitmap (zxing, offline). */
fun qrBitmap(text: String, size: Int = 512): Bitmap {
    val m = QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, size, size)
    val px = IntArray(size * size) { if (m[it % size, it / size]) 0xFF101624.toInt() else 0xFFFFFFFF.toInt() }
    return Bitmap.createBitmap(px, size, size, Bitmap.Config.ARGB_8888)
}
