package com.example.focustimer

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.sin

/**
 * Erzeugt einen sanften Übergangston direkt im Code – kein schrilles Piepen.
 *
 * Bewusst weich gehalten: tiefe Grundfrequenz (~396 Hz), eine leise Quint
 * darüber für Wärme, langsames Ein- und Ausblenden (Hüllkurve), kurze Dauer.
 * Passt zur ruhigen Mudita-Philosophie.
 */
object SoftChime {

    private const val SAMPLE_RATE = 44_100

    fun play() {
        // In einem eigenen Thread abspielen, damit die UI nicht blockiert.
        Thread {
            try {
                val samples = buildTone()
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
                // Ton ist optional; bei Problemen einfach still bleiben.
            }
        }.start()
    }

    private fun buildTone(): ShortArray {
        val durationSec = 1.1
        val count = (SAMPLE_RATE * durationSec).toInt()
        val out = ShortArray(count)

        val base = 396.0      // tiefe, warme Grundfrequenz
        val fifth = base * 1.5 // sanfte Quint, leiser beigemischt

        for (i in 0 until count) {
            val t = i.toDouble() / SAMPLE_RATE
            // Weiche Hüllkurve: schnelles, aber nicht hartes Einblenden,
            // langes exponentielles Ausklingen – kein abruptes Klicken.
            val attack = (1.0 - exp(-t / 0.04)).coerceIn(0.0, 1.0)
            val decay = exp(-t / 0.42)
            val env = attack * decay

            val tone = sin(2 * PI * base * t) + 0.35 * sin(2 * PI * fifth * t)
            val v = env * tone * 0.28 // insgesamt leise
            out[i] = (v * Short.MAX_VALUE).toInt()
                .coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt())
                .toShort()
        }
        return out
    }
}
