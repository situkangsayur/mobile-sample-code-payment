package com.rumayshoacademy.pay

import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

sealed interface Screen {
    data object Tabs : Screen
    data class Checkout(val course: Course) : Screen
    data class Web(val url: String, val title: String, val purpose: Purpose) : Screen
    data class Va(val orderId: String) : Screen
    data class Qris(val orderId: String) : Screen
    data class Receipt(val orderId: String) : Screen
}

sealed interface Purpose {
    /** setelah tautan berhasil, kembali ke checkout bila ada kelas yang sedang dibeli */
    data class Link(val spec: ProviderSpec, val state: String, val resume: Course?) : Purpose
    data class Pay(val orderId: String) : Purpose
    data class BankSimulator(val orderId: String) : Purpose
    data class QrisSimulator(val orderId: String) : Purpose
}

enum class Tab { HOME, ORDERS, ACCOUNT }

/**
 * Satu ViewModel untuk semua metode bayar. Aplikasi hanya bicara dengan backend Rumaysho;
 * backend yang memanggil GoPay, DANA, OVO, BCA, BRI, dan CIMB Niaga.
 */
class PayViewModel : ViewModel() {
    val api = PaymentApi(BuildConfig.BACKEND_URL, userId = "demo-kotlin")
    val customerName = "Abdullah"
    private val demoPhone = "081234567890"

    var screen by mutableStateOf<Screen>(Screen.Tabs); private set
    var tab by mutableStateOf(Tab.HOME)
    var courses by mutableStateOf<List<Course>>(emptyList()); private set
    var wallets by mutableStateOf<Map<String, WalletInfo>>(emptyMap()); private set
    var orders by mutableStateOf<List<Order>>(emptyList()); private set
    var current by mutableStateOf<Order?>(null); private set
    var selected by mutableStateOf<ProviderSpec?>(null)
    var trace by mutableStateOf<List<TraceEntry>>(emptyList()); private set
    var loading by mutableStateOf(false); private set
    var message by mutableStateOf<String?>(null)
    private var pendingPurpose: Purpose? = null
    private var pollJob: Job? = null

    init { refresh() }

    fun refresh() = launchSafe {
        courses = api.courses()
        loadWallets()
        orders = api.orders()
    }

    /** Saldo semua wallet tertaut dibaca paralel (balance inquiry / Get Pay Account di backend). */
    private suspend fun loadWallets() {
        val pairs = Providers.WALLETS.map { w -> viewModelScope.async { w.code to runCatching { api.wallet(w.code) }.getOrNull() } }.awaitAll()
        wallets = pairs.mapNotNull { (k, v) -> v?.let { k to it } }.toMap()
    }

    fun walletOf(spec: ProviderSpec) = wallets[spec.code]

    // ---------- Tautkan & lepas wallet ----------
    fun link(spec: ProviderSpec, resume: Course? = null) = launchSafe {
        val s = api.startLink(spec.code, demoPhone)
        openWeb(s.redirectUrl, "Hubungkan ${spec.name}", Purpose.Link(spec, s.state, resume))
    }

    fun unlink(spec: ProviderSpec) = launchSafe {
        api.unlink(spec.code)
        loadWallets()
        message = "Akun ${spec.name} dilepas"
    }

    // ---------- Checkout ----------
    fun openCheckout(c: Course) {
        // pilih otomatis wallet tertaut pertama yang saldonya cukup, seperti aplikasi merchant pada umumnya
        selected = Providers.WALLETS.firstOrNull { (walletOf(it)?.balance ?: -1) >= c.price } ?: selected
        screen = Screen.Checkout(c)
    }

    fun pay(c: Course) = launchSafe {
        val spec = selected ?: return@launchSafe
        val o = api.checkout(c.id, spec.method, customerName)
        current = o
        when {
            o.status == "FAILED" -> message = "Pembayaran gagal: ${o.error}"
            spec.kind == Kind.VA -> { screen = Screen.Va(o.id); watch(o.id) }
            spec.kind == Kind.QRIS -> { screen = Screen.Qris(o.id); watch(o.id) }
            o.redirectUrl != null -> openWeb(o.redirectUrl, "Konfirmasi ${spec.name}", Purpose.Pay(o.id))
            else -> { screen = Screen.Receipt(o.id); watch(o.id) }
        }
    }

    fun openOrder(o: Order) {
        current = o
        screen = when {
            o.status == "PENDING" && o.va != null -> Screen.Va(o.id)
            o.status == "PENDING" && o.qris != null -> Screen.Qris(o.id)
            else -> Screen.Receipt(o.id)
        }
        if (o.status == "PENDING") watch(o.id)
    }

    fun simulateBankPayment(o: Order) {
        val bank = Providers.byMethod(o.method).code
        val sim = BuildConfig.BACKEND_URL.replace(":8787", ":9797")
        openWeb("$sim/mock/bank?bank=$bank&va=${o.va?.number}&amount=${o.amount}", "Simulasi m-Banking", Purpose.BankSimulator(o.id))
    }

    /** Demo: meniru pembeli yang memindai QR dari aplikasi bank/e-wallet lain. */
    fun simulateQrisScan(o: Order) {
        val sim = BuildConfig.BACKEND_URL.replace(":8787", ":9797")
        openWeb("$sim/mock/qris/pay?qr=${Uri.encode(o.qris?.content)}", "Simulasi scan QRIS", Purpose.QrisSimulator(o.id))
    }

    private fun openWeb(url: String, title: String, p: Purpose) {
        pendingPurpose = p
        screen = Screen.Web(url, title, p)
    }

    /** Dipanggil WebView (atau intent deep link) saat penyedia mengarahkan ke rumayshoacademy://payment/... */
    fun onReturn(uri: Uri, purpose: Purpose? = pendingPurpose) = launchSafe {
        pendingPurpose = null
        when (purpose) {
            is Purpose.Link -> {
                val w = api.completeLink(purpose.spec.code, uri.getQueryParameter("authCode"), uri.getQueryParameter("state") ?: purpose.state)
                wallets = wallets + (purpose.spec.code to w)
                message = "${purpose.spec.name} terhubung · saldo ${rupiah(w.balance)}"
                if (purpose.resume != null) { selected = purpose.spec; screen = Screen.Checkout(purpose.resume) } else screen = Screen.Tabs
            }
            is Purpose.Pay -> { screen = Screen.Receipt(purpose.orderId); watch(purpose.orderId) }
            is Purpose.BankSimulator -> { screen = Screen.Va(purpose.orderId); watch(purpose.orderId) }
            is Purpose.QrisSimulator -> { screen = Screen.Qris(purpose.orderId); watch(purpose.orderId) }
            null -> {}
        }
    }

    fun closeWeb() {
        when (val p = pendingPurpose) {
            is Purpose.BankSimulator -> { screen = Screen.Va(p.orderId); watch(p.orderId) }
            is Purpose.QrisSimulator -> { screen = Screen.Qris(p.orderId); watch(p.orderId) }
            is Purpose.Pay -> { screen = Screen.Receipt(p.orderId); watch(p.orderId) }
            is Purpose.Link -> screen = p.resume?.let { Screen.Checkout(it) } ?: Screen.Tabs
            null -> back()
        }
        pendingPurpose = null
    }

    /** Status lunas selalu dibaca dari backend (yang menerima notifikasi server-to-server). */
    private fun watch(orderId: String) {
        pollJob?.cancel()
        pollJob = viewModelScope.launch {
            repeat(150) {
                runCatching { api.order(orderId) }.getOrNull()?.let { o ->
                    current = o
                    if (o.status == "PAID" && (screen is Screen.Va || screen is Screen.Qris)) screen = Screen.Receipt(o.id)
                    if (o.status != "PENDING") { loadWallets(); orders = api.orders(); return@launch }
                }
                delay(2000)
            }
        }
    }

    fun pollTrace(): Job = viewModelScope.launch {
        while (isActive) {
            runCatching { api.trace() }.getOrNull()?.let { trace = it.reversed() }
            delay(1500)
        }
    }

    fun back() {
        screen = Screen.Tabs
        refresh()
    }

    private fun launchSafe(block: suspend () -> Unit) = viewModelScope.launch {
        loading = true
        try { block() } catch (e: Exception) { message = e.message ?: e.toString() } finally { loading = false }
    }
}
