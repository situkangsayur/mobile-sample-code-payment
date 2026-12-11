package com.rumayshoacademy.pay

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels

/**
 * Aplikasi contoh Rumaysho Academy (Kotlin): satu aplikasi dengan semua metode bayar,
 * yaitu GoPay, DANA, OVO (tautkan akun, saldo, direct debit) dan VA BCA, BRI, CIMB Niaga (BI SNAP).
 */
class MainActivity : ComponentActivity() {
    private val vm: PayViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent { RumayshoPayApp(vm) }
        handleDeepLink(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleDeepLink(intent)
    }

    // Bila halaman wallet dibuka di Custom Tab / aplikasi wallet, penyedia kembali lewat
    // rumayshoacademy://payment/... dan intent-filter di manifest membawa URI ke sini.
    private fun handleDeepLink(intent: Intent?) {
        val uri = intent?.data ?: return
        if (uri.scheme == "rumayshoacademy") vm.onReturn(uri)
    }
}
