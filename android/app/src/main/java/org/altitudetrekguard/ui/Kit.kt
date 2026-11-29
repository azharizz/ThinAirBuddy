package org.altitudetrekguard.ui

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas as ACanvas
import androidx.compose.animation.core.*
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.caverock.androidsvg.SVG
import org.altitudetrekguard.features.Person

// The web app's design system (web/src/ui/styles.css :root, .card, .tile, .hd, .btn, .chipx, .badge), in Compose.
// Same colours, sizes and radii, so the phone app looks like the web phone view.
internal val Ink = Color(0xFF1D2742); internal val Mut = Color(0xFF535D74); internal val Line = Color(0xFFE5EAF1); internal val Navy = Color(0xFF27375A)
internal val Bg = Color(0xFFEEF4F8); internal val Soft = Color(0xFFF6F8FB); internal val Sun = Color(0xFFF6C445); internal val Sun2 = Color(0xFFFFF5D6); internal val Hat = Color(0xFFD23C2F)
internal val G = Color(0xFF1F9D61); internal val G2 = Color(0xFFE2F5EA); internal val GInk = Color(0xFF126B3E)
internal val A = Color(0xFFE8900C); internal val A2 = Color(0xFFFFF1DC); internal val AInk = Color(0xFF8A4F00)
internal val R = Color(0xFFD23C2F); internal val R2 = Color(0xFFFDE8E5); internal val RInk = Color(0xFFB0261B)
internal val Cloud = Color(0xFF2F6FD6); internal val Cloud2 = Color(0xFFE5EEFC); internal val CloudInk = Color(0xFF2156AD); internal val Code = Color(0xFF5B6478); internal val Code2 = Color(0xFFECEEF3)
internal val PageBg = Brush.verticalGradient(listOf(Color(0xFFE6F0F7), Color(0xFFF3F1EA)))
// buttons (WCAG >= 4.5:1 with white text): .btn.g / .btn.a / .btn.r
internal val BtnG = Color(0xFF17804C); internal val BtnA = Color(0xFFA35800); internal val BtnR = Color(0xFFC63226)

/** .t-* tile colours: background to icon colour. */
internal val TILE = mapOf(
    "check" to (R2 to Hat), "plan" to (Sun2 to Color(0xFFA46B00)), "pair" to (Cloud2 to Cloud), "oxy" to (Color(0xFFE4F4F3) to Color(0xFF1D8A84)),
    "night" to (Color(0xFFE9E8FB) to Color(0xFF5149C4)), "wx" to (Color(0xFFE3F1FB) to Color(0xFF2B7BBF)), "sig" to (G2 to G), "down" to (R to Color.White),
    "log" to (Color(0xFFF3E9FB) to Color(0xFF8A3FC0)), "gps" to (Color(0xFFEAF0F5) to Color(0xFF3D5A73)), "code" to (Code2 to Code), "cloud" to (Cloud2 to Cloud),
    "dev" to (G2 to G), "done" to (G to Color.White), "mute" to (Color(0xFFEEF1F5) to Color(0xFF6B7488)))

@Composable internal fun T(t: String, size: Number = 14, w: FontWeight = FontWeight.Normal, c: Color = Ink, m: Modifier = Modifier, align: TextAlign? = null) =
    Text(t, m, color = c, fontSize = size.toFloat().sp, fontWeight = w, textAlign = align, lineHeight = (size.toFloat() * 1.4f).sp)
@Composable internal fun Mu(t: String, size: Number = 12, m: Modifier = Modifier) = T(t, size, c = Mut, m = m)

/** .card: white, radius 18, padding 12, soft shadow. */
@Composable internal fun CardBox(bg: Color = Color.White, flat: Boolean = false, content: @Composable ColumnScope.() -> Unit) =
    Column(Modifier.fillMaxWidth().padding(bottom = 10.dp).then(if (flat) Modifier.border(1.5.dp, Line, RoundedCornerShape(18.dp)) else Modifier.shadow(3.dp, RoundedCornerShape(18.dp), ambientColor = Color(0x221D2742), spotColor = Color(0x221D2742)))
        .clip(RoundedCornerShape(18.dp)).background(bg).padding(12.dp), content = content)

/** .tile: 34 px rounded square with an icon. */
@Composable internal fun Tile(n: String, kind: String, sm: Boolean = false) {
    val (bg, fg) = TILE[kind] ?: TILE["mute"]!!
    Box(Modifier.size(if (sm) 28.dp else 34.dp).clip(RoundedCornerShape(if (sm) 9.dp else 11.dp)).background(bg), contentAlignment = Alignment.Center) { Ic(n, if (sm) 15 else 18, fg) }
}
/** .hd: tile + title (14, 800) + sub (11.5, muted) + optional right part. */
@Composable internal fun Hd(n: String, kind: String, title: String, sub: String? = null, right: @Composable () -> Unit = {}) =
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp)) {
        Tile(n, kind); Spacer(Modifier.width(9.dp))
        Column(Modifier.weight(1f)) { T(title, 14, FontWeight.ExtraBold); sub?.let { Mu(it, 11.5) } }
        right()
    }

/** .btn: full width, 14 padding, radius 15, 16 px 800. */
@Composable internal fun Btn(t: String, color: Color = Navy, icon: String? = null, enabled: Boolean = true, fg: Color = Color.White, m: Modifier = Modifier.fillMaxWidth(), onClick: () -> Unit) =
    Row(m.padding(top = 8.dp).then(if (enabled && color != Color.White) Modifier.shadow(4.dp, RoundedCornerShape(15.dp), spotColor = color.copy(alpha = .35f)) else Modifier)
        .clip(RoundedCornerShape(15.dp)).background(if (enabled) color else color.copy(alpha = .45f)).clickable(enabled = enabled, onClick = onClick).padding(horizontal = 14.dp, vertical = 14.dp),
        horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
        icon?.let { Ic(it, 18, fg); Spacer(Modifier.width(7.dp)) }; T(t, 16, FontWeight.ExtraBold, fg, align = TextAlign.Center)
    }
/** .btn.sm (inline; put several in a FlowRow so they sit side by side): padding 8x13, radius 12, 13 px. ghost = white with a border. */
@Composable internal fun SmallBtn(t: String, color: Color = Navy, ghost: Boolean = false, icon: String? = null, enabled: Boolean = true, onClick: () -> Unit) {
    val fg = if (ghost) Ink else Color.White
    Row(Modifier.padding(end = 6.dp, top = 6.dp).clip(RoundedCornerShape(12.dp)).then(if (ghost) Modifier.border(1.5.dp, Line, RoundedCornerShape(12.dp)) else Modifier)
        .background(if (ghost) Color.White else if (enabled) color else color.copy(alpha = .45f)).clickable(enabled = enabled, onClick = onClick).padding(horizontal = 13.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically) {
        icon?.let { Ic(it, 14, if (enabled) fg else fg.copy(alpha = .5f)); Spacer(Modifier.width(6.dp)) }
        T(t, 13, FontWeight.ExtraBold, if (enabled) fg else fg.copy(alpha = .5f))
    }
}
/** A row of buttons that wraps like the web (side by side, then the next line). */
@OptIn(ExperimentalLayoutApi::class)
@Composable internal fun BtnRow(content: @Composable FlowRowScope.() -> Unit) = FlowRow(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(0.dp), content = content)

/** .chipx: small pill with an icon (kind: "", "g", "a", "r", "hero"). */
@Composable internal fun Chip(t: String, icon: String? = null, kind: String = "") {
    val (bg, fg) = when (kind) { "g" -> G2 to GInk; "a" -> A2 to AInk; "r" -> R2 to RInk; "hero" -> Color(0x26FFFFFF) to Color.White; "sun" -> Color(0xFFFFCF4A) to Color(0xFF4A3200); else -> Color(0xFFF1F4F8) to Ink }
    Row(Modifier.padding(end = 6.dp, top = 6.dp).clip(RoundedCornerShape(50)).background(bg).padding(horizontal = 9.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        icon?.let { Ic(it, 12, fg, 2.6f); Spacer(Modifier.width(5.dp)) }; T(t, 11.5, FontWeight.ExtraBold, fg)
    }
}
/** .badge: where an answer came from (on-device AI, cloud AI, fixed code, tap form…). */
@Composable internal fun Badge(source: String?, short: Boolean = false) {
    if (source == null) return
    val (bg, fg, icon) = when (source) { "device" -> Triple(G2, GInk, "phone"); "cloud" -> Triple(Cloud2, CloudInk, "cloud"); else -> Triple(Code2, Code, "code") }
    val l = mapOf("device" to (if (short) "AI" else "on-device AI"), "cloud" to (if (short) "cloud" else "cloud AI"), "code" to "fixed code", "form" to "tap form", "template" to "fixed text", "route" to "route", "manual" to "typed", "lookup" to (if (short) "search" else "place search"), "map" to "map: check", "gps" to "GPS")[source] ?: source
    Row(Modifier.clip(RoundedCornerShape(50)).background(bg).padding(start = 6.dp, end = 7.dp, top = 2.dp, bottom = 2.dp), verticalAlignment = Alignment.CenterVertically) {
        Ic(icon, 10, fg, 2.8f); Spacer(Modifier.width(3.dp)); T(l, 10, FontWeight.ExtraBold, fg) }
}
/** .warn / .info / .rule boxes. */
@Composable internal fun Note(t: String, kind: String = "a", icon: String? = null) {
    val (bg, fg) = when (kind) { "r" -> R2 to Color(0xFF7A1D16); "g" -> G2 to GInk; "c" -> Cloud2 to Color(0xFF1F3F78); "code" -> Soft to Ink; else -> A2 to Color(0xFF6E4300) }
    Row(Modifier.fillMaxWidth().padding(top = 7.dp).clip(RoundedCornerShape(14.dp)).background(bg).padding(horizontal = 11.dp, vertical = 9.dp), verticalAlignment = Alignment.Top) {
        icon?.let { Ic(it, 14, fg, m = Modifier.padding(top = 2.dp)); Spacer(Modifier.width(6.dp)) }; T(t, 13, FontWeight.Bold, fg)
    }
}

// Person colours (web PCOL): white initials stay readable; no pure red/green/amber, so a person never looks like a verdict.
private val PCOL = listOf(0xFF3B5B86, 0xFFB5523A, 0xFF1D7F78, 0xFF8A5426, 0xFF5D5AA8, 0xFF2D6C99, 0xFF6A7A2A).map { Color(it) }
internal fun vCol(v: String?) = when (v) { "ok" -> G; "no_higher" -> A; "go_down" -> R; else -> Color(0xFFCFD6E1) }
@Composable internal fun Avatar(p: Person, v: String?, size: Dp = 38.dp, index: Int = 0) =
    Box(Modifier.size(size).border(3.dp, vCol(v), CircleShape).padding(3.dp).clip(CircleShape).background(PCOL[index.mod(PCOL.size)]), contentAlignment = Alignment.Center) {
        T(p.name.take(1).uppercase(), (size.value * .4f), FontWeight.ExtraBold, Color.White) }

// ---------- the chullo giraffe: the web's own SVG per mood (shared/ui/mascot/*.svg), drawn with AndroidSVG ----------
private val mascotCache = HashMap<String, Bitmap>()
private fun mascotBitmap(ctx: Context, mood: String, px: Int): Bitmap = mascotCache.getOrPut("$mood/$px") {
    val svg = SVG.getFromAsset(ctx.assets, "ui/mascot/${if (mood in MOODS) mood else "idle"}.svg")
    svg.documentWidth = px.toFloat(); svg.documentHeight = px.toFloat()
    Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888).also { svg.renderToCanvas(ACanvas(it)) }
}
internal val MOODS = listOf("idle", "happy", "worried", "alarm", "cold", "sleepy", "thinking", "listening")
/** Mascot with a mood. A gentle loop gives it life like the web (alarm and cold shake a little; others breathe). */
@Composable internal fun Mascot(mood: String = "idle", size: Dp = 34.dp, radius: Dp = size * 0.3f) {
    val ctx = LocalContext.current; val px = (size.value * ctx.resources.displayMetrics.density).toInt().coerceAtLeast(24)
    val bmp = remember(mood, px) { mascotBitmap(ctx, mood, px) }
    val loop = rememberInfiniteTransition(label = "mascot")
    val t by loop.animateFloat(0f, 1f, infiniteRepeatable(tween(if (mood == "alarm" || mood == "cold") 600 else 2400, easing = FastOutSlowInEasing), RepeatMode.Reverse), label = "t")
    Image(bmp.asImageBitmap(), "Thin Air Buddy ($mood)", Modifier.size(size).graphicsLayer {
        when (mood) { "alarm", "cold" -> rotationZ = (t - .5f) * 4f; "sleepy" -> translationY = t * 2f; else -> { scaleX = 1f + t * .02f; scaleY = 1f + t * .02f } }
    }.clip(RoundedCornerShape(radius)))
}
