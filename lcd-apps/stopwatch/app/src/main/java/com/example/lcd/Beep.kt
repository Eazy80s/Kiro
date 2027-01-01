package com.example.lcd

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import kotlin.math.PI
import kotlin.math.sin

/**
 * Kurzer, höherer Piepston im Tastentelefon-Stil – bewusst etwas "billig" und
 * schrill, anders als der sanfte Ton der E-Ink-Apps. Im Code erzeugt.
 */
object Beep {

    private const val SAMPLE_RATE = 44_100

    /** Einzelner kurzer Tastenton. */
    fun key() = render(tone(1_800.0, 0.045, 0.18))

    /** Timer-Ende: drei schnelle Pieptöne (Nokia-Alarm-Anmutung). */
    fun alarm() {
        val beep = tone(2_200.0, 0.10, 0.5)
        val gap = ShortArray((SAMPLE_RATE * 0.06).toInt())
        val out = ArrayList<Short>(beep.size * 3 + gap.size * 2)
        repeat(3) { i ->
            beep.forEach { out.add(it) }
            if (i < 2) gap.forEach { out.add(it) }
        }
        render(out.toShortArray())
    }

    private fun tone(freq: Double, seconds: Double, amp: Double): ShortArray {
        val count = (SAMPLE_RATE * seconds).toInt()
        val out = ShortArray(count)
        val fade = (SAMPLE_RATE * 0.008).toInt().coerceAtLeast(1)
        for (i in 0 until count) {
            val t = i.toDouble() / SAMPLE_RATE
            // Rechteck-nahe Wellenform für den "piepsigen" Retro-Klang.
            val raw = if (sin(2 * PI * freq * t) >= 0) 1.0 else -1.0
            var env = amp
            if (i < fade) env *= i.toDouble() / fade
            if (i > count - fade) env *= (count - i).toDouble() / fade
            out[i] = (raw * env * Short.MAX_VALUE).toInt()
                .coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort()
        }
        return out
    }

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
}
