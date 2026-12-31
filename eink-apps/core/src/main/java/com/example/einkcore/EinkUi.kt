package com.example.einkcore

import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mudita.mmd.components.buttons.ButtonDefaultsMMD
import com.mudita.mmd.components.buttons.ButtonMMD
import com.mudita.mmd.components.text.TextMMD

/**
 * Gemeinsame E-Ink-Bausteine für alle Apps der Familie (Fokus, Atem, …).
 * Hält Aussehen und Verhalten einheitlich: Lotos-Symbol, Abschluss-Screen,
 * Bildschirm-an-Halten. Schwarz/Weiß über die Mudita-Mindful-Design-Theme.
 */

/** Hält den Bildschirm an, solange `active` true ist (für laufende Timer). */
@Composable
fun KeepScreenOn(active: Boolean) {
    val view = LocalView.current
    DisposableEffect(active) {
        val window = (view.context as? ComponentActivity)?.window
        if (active) window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        else window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        onDispose { window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }
    }
}

/** Lotos – schlichter Umriss aus fünf Blütenblättern plus Wasserlinie. */
@Composable
fun LotusSymbol(modifier: Modifier = Modifier) {
    val fg = MaterialTheme.colorScheme.onBackground
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        val cx = w / 2f
        val baseY = h * 0.82f
        val strokeW = size.minDimension * 0.045f
        val stroke = Stroke(width = strokeW, cap = StrokeCap.Round, join = StrokeJoin.Round)

        fun petal(angleDeg: Float, length: Float, width: Float) {
            val a = Math.toRadians(angleDeg.toDouble())
            val bx = cx; val by = baseY
            val tx = cx + (Math.sin(a) * length).toFloat()
            val ty = baseY - (Math.cos(a) * length).toFloat()
            val perp = a + Math.PI / 2
            val mx = (bx + tx) / 2f; val my = (by + ty) / 2f
            val ox = (Math.sin(perp) * width).toFloat()
            val oy = (-Math.cos(perp) * width).toFloat()
            val path = Path().apply {
                moveTo(bx, by)
                quadraticBezierTo(mx + ox, my + oy, tx, ty)
                quadraticBezierTo(mx - ox, my - oy, bx, by)
            }
            drawPath(path, color = fg, style = stroke)
        }

        val unit = size.minDimension
        petal(0f, unit * 0.52f, unit * 0.15f)
        petal(-32f, unit * 0.49f, unit * 0.14f)
        petal(32f, unit * 0.49f, unit * 0.14f)
        petal(-60f, unit * 0.40f, unit * 0.125f)
        petal(60f, unit * 0.40f, unit * 0.125f)

        val water = Path().apply {
            moveTo(cx - unit * 0.33f, baseY + strokeW)
            quadraticBezierTo(cx, baseY + unit * 0.08f, cx + unit * 0.33f, baseY + strokeW)
        }
        drawPath(water, color = fg, style = stroke)
    }
}

/**
 * Ablaufender Ring: der gefüllte Bogen entspricht `fractionLeft` (1..0), oben
 * beginnend im Uhrzeigersinn. In der Mitte beliebiger Inhalt (z. B. die Zeit).
 * E-Ink-schonend – der Aufrufer aktualisiert nur im Sekundentakt.
 */
@Composable
fun DepletingRing(
    fractionLeft: Float,
    modifier: Modifier = Modifier,
    diameter: androidx.compose.ui.unit.Dp = 240.dp,
    center: @Composable () -> Unit,
) {
    val fg = MaterialTheme.colorScheme.onBackground
    Box(modifier = modifier.size(diameter), contentAlignment = Alignment.Center) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val stroke = 8f
            val inset = stroke / 2f
            drawCircle(color = fg, radius = size.minDimension / 2f - inset, style = Stroke(width = 2f))
            drawArc(
                color = fg,
                startAngle = -90f,
                sweepAngle = 360f * fractionLeft.coerceIn(0f, 1f),
                useCenter = false,
                topLeft = androidx.compose.ui.geometry.Offset(inset, inset),
                size = androidx.compose.ui.geometry.Size(size.width - stroke, size.height - stroke),
                style = Stroke(width = stroke),
            )
        }
        center()
    }
}

/**
 * Einheitlicher Abschluss-Screen: Lotos + "Geschafft", darunter "Abschließen"
 * und "Wiederholen". In allen Apps gleich.
 */
@Composable
fun CompletionScreen(
    onDone: () -> Unit,
    onSecondary: () -> Unit,
    secondaryLabel: String = "Wiederholen",
) {
    Column(
        modifier = Modifier.fillMaxSize().padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        LotusSymbol(modifier = Modifier.size(150.dp))
        Spacer(Modifier.height(32.dp))
        TextMMD(text = "Geschafft", fontSize = 44.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
        Spacer(Modifier.height(40.dp))
        ButtonMMD(onClick = onDone, modifier = Modifier.fillMaxWidth().height(72.dp)) {
            TextMMD(text = "Abschließen", fontSize = 26.sp, fontWeight = FontWeight.Bold)
        }
        Spacer(Modifier.height(16.dp))
        ButtonMMD(
            onClick = onSecondary,
            modifier = Modifier.fillMaxWidth().height(64.dp),
            colors = ButtonDefaultsMMD.outlinedButtonColors(),
        ) {
            TextMMD(text = secondaryLabel, fontSize = 22.sp)
        }
    }
}

/**
 * Auswahl-Knopf für die Timer-Apps: der gewählte Eintrag ist gefüllt, die
 * übrigen nur umrandet. Hält die Längen-/Dauer-Auswahl in allen Apps gleich.
 */
@Composable
fun ChoiceButtonMMD(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    ButtonMMD(
        onClick = onClick,
        modifier = modifier.height(56.dp),
        colors = if (selected) ButtonDefaultsMMD.buttonColors() else ButtonDefaultsMMD.outlinedButtonColors(),
    ) {
        TextMMD(text = label, fontSize = 18.sp)
    }
}

/**
 * Quadratischer Icon-Knopf (Umriss, ohne Innenabstand) für die Ecken-Symbole –
 * Statistik, Laden, Moduswechsel. Der Aufrufer zeichnet das Symbol als Inhalt.
 */
@Composable
fun IconButtonMMD(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    size: androidx.compose.ui.unit.Dp = 48.dp,
    content: @Composable () -> Unit,
) {
    ButtonMMD(
        onClick = onClick,
        modifier = modifier.size(size),
        colors = ButtonDefaultsMMD.outlinedButtonColors(),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(0.dp),
    ) { content() }
}
