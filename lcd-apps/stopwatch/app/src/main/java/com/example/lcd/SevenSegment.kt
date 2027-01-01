package com.example.lcd

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * Siebensegment-Anzeige im Retro-LCD-Stil.
 *
 * Kern des Looks: JEDES Segment ist immer sichtbar – inaktive Segmente als
 * schwacher "Geist" (helleres Grün-Grau), aktive kräftig dunkel. So ahnt man
 * hinter jeder Ziffer die "88:88", genau wie auf alten STN-LCDs.
 *
 * Segment-Anordnung (Standard a..g):
 *      a
 *    f   b
 *      g
 *    e   c
 *      d
 */

// LCD-Farbwelt (kein reines Schwarz/Weiß – echtes LCD ist nie ganz schwarz).
val LcdBackground = Color(0xFFC7D1A6)   // blass grün-grauer Grund
val LcdGhost = Color(0xFFB2BC90)        // inaktive Segmente (Geist)
val LcdActive = Color(0xFF2B2F22)       // aktive Segmente (dunkel)
val LcdShadow = Color(0x33000000)       // leichter Schatten/Versatz

/** Welche Segmente (a..g) je Ziffer leuchten. */
private val DIGIT_SEGMENTS: Map<Char, BooleanArray> = mapOf(
    //                     a      b      c      d      e      f      g
    '0' to booleanArrayOf(true,  true,  true,  true,  true,  true,  false),
    '1' to booleanArrayOf(false, true,  true,  false, false, false, false),
    '2' to booleanArrayOf(true,  true,  false, true,  true,  false, true),
    '3' to booleanArrayOf(true,  true,  true,  true,  false, false, true),
    '4' to booleanArrayOf(false, true,  true,  false, false, true,  true),
    '5' to booleanArrayOf(true,  false, true,  true,  false, true,  true),
    '6' to booleanArrayOf(true,  false, true,  true,  true,  true,  true),
    '7' to booleanArrayOf(true,  true,  true,  false, false, false, false),
    '8' to booleanArrayOf(true,  true,  true,  true,  true,  true,  true),
    '9' to booleanArrayOf(true,  true,  true,  true,  false, true,  true),
    ' ' to booleanArrayOf(false, false, false, false, false, false, false),
)

/** Eine einzelne Siebensegment-Ziffer. */
@Composable
fun LcdDigit(char: Char, width: Dp = 54.dp, height: Dp = 96.dp) {
    val segs = DIGIT_SEGMENTS[char] ?: DIGIT_SEGMENTS[' ']!!
    Canvas(modifier = Modifier.width(width).height(height)) {
        val w = size.width
        val h = size.height
        val t = w * 0.16f                 // Segmentdicke
        val gap = t * 0.28f               // Lücke zwischen Segmenten
        val pad = t * 0.5f                // Rand innerhalb der Zelle

        fun horiz(cx: Float, cy: Float, len: Float): Path = Path().apply {
            val half = len / 2f
            val ht = t / 2f
            moveTo(cx - half + ht, cy - ht)
            lineTo(cx + half - ht, cy - ht)
            lineTo(cx + half, cy)
            lineTo(cx + half - ht, cy + ht)
            lineTo(cx - half + ht, cy + ht)
            lineTo(cx - half, cy)
            close()
        }
        fun vert(cx: Float, cy: Float, len: Float): Path = Path().apply {
            val half = len / 2f
            val ht = t / 2f
            moveTo(cx - ht, cy - half + ht)
            lineTo(cx, cy - half)
            lineTo(cx + ht, cy - half + ht)
            lineTo(cx + ht, cy + half - ht)
            lineTo(cx, cy + half)
            lineTo(cx - ht, cy + half - ht)
            close()
        }

        val left = pad + t / 2f
        val right = w - pad - t / 2f
        val top = pad + t / 2f
        val bottom = h - pad - t / 2f
        val midY = h / 2f
        val hLen = right - left - gap * 2f
        val vLen = (midY - top) - gap * 2f
        val cxMid = (left + right) / 2f

        // Reihenfolge a..g mit ihren Pfaden.
        val paths = listOf(
            horiz(cxMid, top, hLen),                          // a
            vert(right, (top + midY) / 2f, vLen),             // b
            vert(right, (midY + bottom) / 2f, vLen),          // c
            horiz(cxMid, bottom, hLen),                       // d
            vert(left, (midY + bottom) / 2f, vLen),           // e
            vert(left, (top + midY) / 2f, vLen),              // f
            horiz(cxMid, midY, hLen),                         // g
        )

        paths.forEachIndexed { i, p ->
            // Geist zuerst (immer), aktive Segmente darüber kräftig.
            drawPath(p, color = if (segs[i]) LcdActive else LcdGhost)
        }
    }
}

/** Der Doppelpunkt zwischen MM und SS – zwei Punkte, als Geist oder aktiv. */
@Composable
fun LcdColon(on: Boolean, height: Dp = 96.dp) {
    Canvas(modifier = Modifier.width(22.dp).height(height)) {
        val r = size.width * 0.22f
        val cx = size.width / 2f
        val color = if (on) LcdActive else LcdGhost
        drawCircle(color = color, radius = r, center = Offset(cx, size.height * 0.36f))
        drawCircle(color = color, radius = r, center = Offset(cx, size.height * 0.64f))
    }
}

/**
 * Zeigt "MM:SS" groß im LCD-Look. [text] muss genau "MM:SS" sein (5 Zeichen).
 * [colonOn] steuert, ob der Doppelpunkt kräftig (an) oder als Geist (aus) ist.
 */
@Composable
fun LcdClock(text: String, colonOn: Boolean, digitWidth: Dp = 54.dp, digitHeight: Dp = 96.dp) {
    Row {
        text.forEach { ch ->
            if (ch == ':') {
                LcdColon(on = colonOn, height = digitHeight)
            } else {
                LcdDigit(char = ch, width = digitWidth, height = digitHeight)
                Spacer(Modifier.width(6.dp))
            }
        }
    }
}
