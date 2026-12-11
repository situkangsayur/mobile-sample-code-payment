package com.rumayshoacademy.pay

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

data class Course(val id: String, val title: String, val price: Long, val lessons: Int)

data class WalletInfo(val linked: Boolean, val phone: String?, val balance: Long?, val error: String?)

data class VaInfo(val bank: String, val number: String, val expiredDate: String)
/** QRIS dinamis: [content] adalah string EMVCo yang dirender menjadi gambar QR di aplikasi. */
data class QrisInfo(val content: String, val expiredDate: String, val merchantName: String, val nmid: String, val issuer: String?)

data class Order(
    val id: String,
    val title: String,
    val amount: Long,
    val method: String,
    val status: String,
    val createdAt: String,
    val paidAt: String?,
    val redirectUrl: String?,
    val va: VaInfo?,
    val qris: QrisInfo? = null,
    val error: String?,
)

data class LinkStart(val redirectUrl: String, val state: String)

/** Satu baris log panggilan API antara backend dan penyedia (fitur demo). */
data class TraceEntry(val id: Int, val at: String, val provider: String, val dir: String, val method: String, val path: String, val status: Int, val code: String, val message: String)

/**
 * Klien backend Rumaysho Pay. Aplikasi tidak memegang client secret, private key,
 * maupun token wallet; semua tanda tangan BI SNAP dibuat di server.
 */
class PaymentApi(private val baseUrl: String, private val userId: String) {
    private val http = OkHttpClient.Builder().connectTimeout(15, TimeUnit.SECONDS).readTimeout(30, TimeUnit.SECONDS).build()
    private val json = "application/json".toMediaType()

    private suspend fun call(method: String, path: String, body: JSONObject? = null): String = withContext(Dispatchers.IO) {
        val req = Request.Builder().url(baseUrl + path)
            .header("X-User-Id", userId) // demo; produksi: Authorization: Bearer <token login>
            .method(method, body?.toString()?.toRequestBody(json)).build()
        http.newCall(req).execute().use { res ->
            val text = res.body?.string().orEmpty()
            if (!res.isSuccessful) {
                val msg = runCatching { JSONObject(text).optString("error") }.getOrNull()
                throw IllegalStateException(msg?.ifBlank { null } ?: "HTTP ${res.code}")
            }
            text
        }
    }

    suspend fun courses() = JSONArray(call("GET", "/api/courses")).objects().map {
        Course(it.getString("id"), it.getString("title"), it.getLong("price"), it.getInt("lessons"))
    }

    suspend fun wallet(provider: String) = parseWallet(JSONObject(call("GET", "/api/wallets/$provider")))

    suspend fun startLink(provider: String, phone: String): LinkStart {
        val o = JSONObject(call("POST", "/api/wallets/$provider/link", JSONObject().put("phone", phone)))
        return LinkStart(o.getString("redirectUrl"), o.getString("state"))
    }

    suspend fun completeLink(provider: String, authCode: String?, state: String) = parseWallet(
        JSONObject(call("POST", "/api/wallets/$provider/link/complete", JSONObject().put("authCode", authCode ?: "").put("state", state)))
    )

    suspend fun unlink(provider: String) { call("DELETE", "/api/wallets/$provider") }

    suspend fun checkout(courseId: String, method: String, customerName: String) = parseOrder(
        JSONObject(call("POST", "/api/checkout", JSONObject().put("courseId", courseId).put("method", method).put("customerName", customerName)))
    )

    suspend fun order(id: String) = parseOrder(JSONObject(call("GET", "/api/orders/$id")))

    suspend fun orders() = JSONArray(call("GET", "/api/orders")).objects().map(::parseOrder)

    suspend fun trace() = JSONArray(call("GET", "/api/debug/trace?limit=60")).objects().map {
        TraceEntry(it.getInt("id"), it.getString("at"), it.optString("provider"), it.getString("dir"), it.getString("method"), it.getString("path"),
            it.optInt("status"), it.optString("code"), it.optString("message"))
    }

    private fun parseWallet(o: JSONObject) = WalletInfo(
        linked = o.optBoolean("linked"),
        phone = o.str("phone"),
        balance = if (o.has("balance") && !o.isNull("balance")) o.getDouble("balance").toLong() else null,
        error = o.str("error"),
    )

    private fun parseOrder(o: JSONObject) = Order(
        id = o.getString("id"), title = o.getString("title"), amount = o.getLong("amount"),
        method = o.getString("method"), status = o.getString("status"), createdAt = o.optString("createdAt"),
        paidAt = o.str("paidAt"), redirectUrl = o.str("redirectUrl"),
        va = o.optJSONObject("va")?.let { VaInfo(it.getString("bank"), it.getString("number"), it.getString("expiredDate")) },
        qris = o.optJSONObject("qris")?.let { QrisInfo(it.getString("content"), it.getString("expiredDate"), it.optString("merchantName"), it.optString("nmid"), it.optString("issuer").ifBlank { null }) },
        error = o.str("error"),
    )
}

private fun JSONObject.str(k: String): String? = if (has(k) && !isNull(k)) getString(k) else null
private fun JSONArray.objects(): List<JSONObject> = (0 until length()).map { getJSONObject(it) }

fun rupiah(v: Long?): String = if (v == null) "-" else "Rp" + "%,d".format(v).replace(',', '.')
