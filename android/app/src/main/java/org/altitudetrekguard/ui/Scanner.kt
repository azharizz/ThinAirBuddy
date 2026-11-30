package org.altitudetrekguard.ui

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Matrix
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.google.zxing.BinaryBitmap
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/** Camera QR scanner, on the phone (zxing, offline). Calls onCode once with the first QR text it reads.
 *  The view shows the same frames the scanner reads (grey), not a separate preview stream: one camera stream,
 *  and it also draws on devices and emulators whose preview surface stays black. */
@Composable
fun QrCamera(m: Modifier, onDenied: () -> Unit, onCode: (String) -> Unit) {
    val ctx = LocalContext.current; val owner = LocalLifecycleOwner.current
    var allowed by remember { mutableStateOf(ctx.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { allowed = it; if (!it) onDenied() }
    LaunchedEffect(Unit) { if (!allowed) ask.launch(Manifest.permission.CAMERA) }
    var frame by remember { mutableStateOf<ImageBitmap?>(null) }
    var read by remember { mutableStateOf(false) }
    if (allowed) DisposableEffect(Unit) {
        val done = AtomicBoolean(false); val exec = Executors.newSingleThreadExecutor(); val main = ContextCompat.getMainExecutor(ctx)
        val future = ProcessCameraProvider.getInstance(ctx)
        future.addListener({
            val reader = QRCodeReader()
            val analysis = ImageAnalysis.Builder().setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build()
            analysis.setAnalyzer(exec) { img ->
                img.use {
                    if (done.get()) return@use
                    val p = it.planes[0]; val buf = p.buffer; val data = ByteArray(buf.remaining()).also(buf::get)
                    val src = PlanarYUVLuminanceSource(data, p.rowStride, it.height, 0, 0, it.width, it.height, false)
                    val text = runCatching { reader.decode(BinaryBitmap(HybridBinarizer(src))).text }.getOrNull()
                        ?: runCatching { reader.decode(BinaryBitmap(HybridBinarizer(src.invert()))).text }.getOrNull()
                    reader.reset()
                    val px = src.renderThumbnail() // half size, grey ARGB
                    var bmp = Bitmap.createBitmap(px, src.thumbnailWidth, src.thumbnailHeight, Bitmap.Config.ARGB_8888)
                    val rot = it.imageInfo.rotationDegrees
                    if (rot != 0) bmp = Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, Matrix().apply { postRotate(rot.toFloat()) }, false)
                    val shown = bmp.asImageBitmap()
                    if (text != null && done.compareAndSet(false, true)) {
                        // Hold the frame that was read for a moment, outlined: people see what was scanned before the screen changes.
                        main.execute { frame = shown; read = true }
                        android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({ onCode(text) }, 1000)
                    } else main.execute { frame = shown }
                }
            }
            // A hidden preview stream next to the analysis one: some camera drivers (the Android emulator's) send no frames without it.
            val hidden = Preview.Builder().build().also { pv -> pv.setSurfaceProvider(exec) { req ->
                val st = android.graphics.SurfaceTexture(0).apply { setDefaultBufferSize(req.resolution.width, req.resolution.height) }
                val sf = android.view.Surface(st); req.provideSurface(sf, exec) { sf.release(); st.release() } } }
            runCatching { future.get().unbindAll(); future.get().bindToLifecycle(owner, CameraSelector.DEFAULT_BACK_CAMERA, hidden, analysis) }.onFailure { onDenied() }
        }, main)
        onDispose { done.set(true); runCatching { future.get().unbindAll() }; exec.shutdown() }
    }
    Box(m.background(Color(0xFF101624)).then(if (read) Modifier.border(4.dp, Color(0xFF2E9E5B)) else Modifier)) { frame?.let { Image(it, "camera", Modifier.fillMaxSize(), contentScale = ContentScale.Crop) } }
}
