package com.example.muditaeink

import android.os.Bundle
import android.widget.Button
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity

/**
 * Minimal E-Ink demo for the Mudita Kompakt.
 * Pure black-on-white, large touch targets, no animation.
 */
class MainActivity : AppCompatActivity() {

    private var count = 0

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        val counter = findViewById<TextView>(R.id.counter)
        val btnPlus = findViewById<Button>(R.id.btnPlus)
        val btnReset = findViewById<Button>(R.id.btnReset)

        fun render() {
            counter.text = count.toString()
        }

        btnPlus.setOnClickListener {
            count++
            render()
        }

        btnReset.setOnClickListener {
            count = 0
            render()
        }

        render()
    }
}
