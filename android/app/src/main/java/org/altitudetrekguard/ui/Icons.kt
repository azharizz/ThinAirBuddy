package org.altitudetrekguard.ui

import android.content.Context
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.unit.dp
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

// The web app's icon set (shared/ui/icons.json: the same SVG snippets web/src/ui/kit.tsx draws), turned into Compose
// vectors once: 24x24, stroke only, round caps and joins. One icon set for both apps.
object Icons {
    private var svg: Map<String, String> = emptyMap()
    private val cache = HashMap<String, ImageVector>()
    fun load(ctx: Context) {
        if (svg.isNotEmpty()) return
        val o = Json.parseToJsonElement(ctx.assets.open("ui/icons.json").bufferedReader().readText()).jsonObject["icons"]!!.jsonObject
        svg = o.mapValues { it.value.jsonPrimitive.content }
    }
    private val attr = Regex("""([\w-]+)="([^"]*)"""")
    private fun num(m: Map<String, String>, k: String) = m[k]?.toFloatOrNull() ?: 0f
    /** One SVG element -> path data. */
    private fun pathData(tag: String, a: Map<String, String>): String? = when (tag) {
        "path" -> a["d"]
        "line" -> "M${num(a, "x1")} ${num(a, "y1")}L${num(a, "x2")} ${num(a, "y2")}"
        "polyline", "polygon" -> a["points"]?.trim()?.split(Regex("[\\s,]+"))?.chunked(2)?.filter { it.size == 2 }
            ?.mapIndexed { i, (x, y) -> "${if (i == 0) "M" else "L"}$x $y" }?.joinToString("")?.plus(if (tag == "polygon") "Z" else "")
        "circle" -> { val cx = num(a, "cx"); val cy = num(a, "cy"); val r = num(a, "r"); "M${cx - r} ${cy}a$r $r 0 1 0 ${2 * r} 0a$r $r 0 1 0 ${-2 * r} 0Z" }
        "rect" -> { val x = num(a, "x"); val y = num(a, "y"); val w = num(a, "width"); val h = num(a, "height"); val r = minOf(num(a, "rx"), w / 2, h / 2)
            if (r <= 0f) "M$x ${y}h${w}v${h}h${-w}Z"
            else "M${x + r} ${y}h${w - 2 * r}a$r $r 0 0 1 $r ${r}v${h - 2 * r}a$r $r 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a$r $r 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a$r $r 0 0 1 $r ${-r}Z" }
        else -> null
    }
    fun vector(name: String, stroke: Float = 2.2f): ImageVector? = cache.getOrPut("$name/$stroke") {
        val s = svg[name] ?: return null
        val b = ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f)
        Regex("""<(\w+)([^>]*)/?>""").findAll(s).forEach { m ->
            val d = pathData(m.groupValues[1], attr.findAll(m.groupValues[2]).associate { it.groupValues[1] to it.groupValues[2] }) ?: return@forEach
            b.addPath(PathParser().parsePathString(d).toNodes(), stroke = SolidColor(Color.Black), strokeLineWidth = stroke,
                strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round)
        }
        b.build()
    }
}

/** Same as the web's <Ic n=… s=… />: a stroke icon tinted with [color]. */
@Composable fun Ic(n: String, size: Int = 18, color: Color, stroke: Float = 2.2f, m: Modifier = Modifier) {
    val v = Icons.vector(n, stroke) ?: return
    Icon(v, null, m.size(size.dp), tint = color)
}
