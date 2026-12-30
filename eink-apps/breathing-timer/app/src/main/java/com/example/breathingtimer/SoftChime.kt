package com.example.breathingtimer

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.sin

/**
 * Sanfter Übergangston, im Code erzeugt – kein schrilles Piepen.
 * Tiefe Grundfrequenz (330 Hz) + leise Quint, langes weiches Ausklingen.
 */
object SoftChime {

    private const val SAMPLE_RATE = 44_100

    /** Übergangston: ein einzelner, warmer Ton. */
    fun play() = render(buildTone())

    /**
     * Abschlusston: bewusst anders als der Übergangston. Zwei sanfte Töne
     * nacheinander, leicht absteigend (beruhigend, kein Jubel) – signalisiert
     * auditiv eindeutig das Ende, ohne schrill zu sein.
     */
    fun playFinish() = render(buildFinishTone())

    private fun render(samples: ShortArray) {
        Thread {
            try {
                val track = AudioTrack(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build(),
                    AudioFormat.Builder()
                        .setSampleRate(SAMPLE_RATE)
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build(),
                    samples.size * 2,
                    AudioTrack.MODE_STATIC,
                    AudioManager.AUDIO_SESSION_ID_GENERATE,
                )
                track.write(samples, 0, samples.size)
                track.setNotificationMarkerPosition(samples.size)
                track.setPlaybackPositionUpdateListener(object : AudioTrack.OnPlaybackPositionUpdateListener {
                    override fun onMarkerReached(t: AudioTrack?) {
                        try { t?.stop(); t?.release() } catch (_: Exception) {}
                    }
                    override fun onPeriodicNotification(t: AudioTrack?) {}
                })
                track.play()
            } catch (_: Exception) {
            }
        }.start()
    }

    private fun buildTone(): ShortArray {
        val durationSec = 2.6
        val count = (SAMPLE_RATE * durationSec).toInt()
        val out = ShortArray(count)

        val base = 330.0
        val fifth = base * 1.5

        val fadeOutSec = 1.8
        val fadeStart = count - (SAMPLE_RATE * fadeOutSec).toInt()

        for (i in 0 until count) {
            val t = i.toDouble() / SAMPLE_RATE
            val attack = (1.0 - exp(-t / 0.08)).coerceIn(0.0, 1.0)
            val decay = exp(-t / 0.95)
            var env = attack * decay
            if (i >= fadeStart) {
                val f = 1.0 - (i - fadeStart).toDouble() / (count - fadeStart)
                env *= f.coerceIn(0.0, 1.0)
            }
            val tone = sin(2 * PI * base * t) + 0.3 * sin(2 * PI * fifth * t)
            val v = env * tone * 0.22
            out[i] = (v * Short.MAX_VALUE).toInt()
                .coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt())
                .toShort()
        }
        return out
    }

    /**
     * Abschlusston: zwei sanfte Töne nacheinander, absteigend (z. B. 392 -> 294 Hz).
     * Dadurch klar vom einzelnen Übergangston unterscheidbar, aber weiterhin ruhig.
     */
    private fun buildFinishTone(): ShortArray {
        val freqs = doubleArrayOf(392.0, 294.0) // zwei Töne, der zweite tiefer
        val noteSec = 1.4
        val gapSec = 0.12
        val noteLen = (SAMPLE_RATE * noteSec).toInt()
        val gapLen = (SAMPLE_RATE * gapSec).toInt()
        val total = noteLen * freqs.size + gapLen * (freqs.size - 1)
        val out = ShortArray(total)

        var offset = 0
        for ((idx, f) in freqs.withIndex()) {
            val fifth = f * 1.5
            for (i in 0 until noteLen) {
                val t = i.toDouble() / SAMPLE_RATE
                val attack = (1.0 - exp(-t / 0.06)).coerceIn(0.0, 1.0)
                val decay = exp(-t / 0.7)
                // zusätzliches lineares Ausblenden im letzten Drittel jedes Tons
                val fadeStart = noteLen * 2 / 3
                var env = attack * decay
                if (i >= fadeStart) {
                    val ff = 1.0 - (i - fadeStart).toDouble() / (noteLen - fadeStart)
                    env *= ff.coerceIn(0.0, 1.0)
                }
                val tone = sin(2 * PI * f * t) + 0.25 * sin(2 * PI * fifth * t)
                val v = env * tone * 0.22
                out[offset + i] = (v * Short.MAX_VALUE).toInt()
                    .coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt())
                    .toShort()
            }
            offset += noteLen
            if (idx < freqs.size - 1) offset += gapLen // Stille zwischen den Tönen
        }
        return out
    }
}
