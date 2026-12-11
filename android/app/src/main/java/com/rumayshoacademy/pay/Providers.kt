package com.rumayshoacademy.pay

/** Jenis kanal: wallet (tautkan akun + saldo + direct debit) atau Virtual Account bank. */
enum class Kind { WALLET, VA, QRIS }

data class Endpoint(val label: String, val path: String)

data class Instruction(val channel: String, val steps: List<String>)

/**
 * Data satu penyedia pembayaran: kode di backend, warna, endpoint, dan petunjuk bayar.
 * Menambah penyedia baru cukup dengan menambah entri di [Providers].
 */
data class ProviderSpec(
    /** kode penyedia di backend: gopay, dana, ovo, bca, bri, cimb */
    val code: String,
    /** metode checkout di backend: gopay, dana, ovo, va_bca, va_bri, va_cimb */
    val method: String,
    val name: String,
    val kind: Kind,
    val color: Long,
    /** standar/jalur integrasi, mis. "BI SNAP · DANA Widget" */
    val integration: String,
    /** penjelasan singkat alur untuk tab Akun > Tentang integrasi */
    val flowNotes: List<String>,
    val endpoints: List<Endpoint>,
    val docsUrl: String,
    val registerUrl: String,
    /** petunjuk bayar VA per kanal (hanya untuk Kind.VA) */
    val instructions: List<Instruction> = emptyList(),
)

/** Semua metode bayar yang tersedia di aplikasi. Urutan = urutan tampil di checkout. */
object Providers {
    val GOPAY = ProviderSpec(
        code = "gopay",
        method = "gopay",
        name = "GoPay",
        kind = Kind.WALLET,
        color = 0xFF00AA13,
        integration = "GoPay Tokenization · Midtrans Core API (milik GoTo)",
        flowNotes = listOf(
            "Backend membuat pay account (POST /v2/pay/account) dengan nomor HP pengguna.",
            "Pengguna menyetujui tautan di halaman GoPay / aplikasi Gojek (activation deeplink).",
            "Backend membaca saldo GOPAY_WALLET dari Get Pay Account setiap beranda dibuka.",
            "Bayar: POST /v2/charge dengan account_id dan payment_option_token; GoPay meminta PIN bila perlu.",
            "Midtrans mengirim HTTP notification; backend memeriksa signature_key (SHA-512) sebelum menandai lunas.",
        ),
        endpoints = listOf(
            Endpoint("Create Pay Account", "POST /v2/pay/account"),
            Endpoint("Get Pay Account (saldo)", "GET /v2/pay/account/{account_id}"),
            Endpoint("Charge", "POST /v2/charge"),
            Endpoint("Unbind", "POST /v2/pay/account/{account_id}/unbind"),
            Endpoint("Versi SNAP: Binding Inquiry (saldo)", "POST /v1.0/registration-account-inquiry"),
        ),
        docsUrl = "https://docs.midtrans.com/reference/gopay-tokenization-1",
        registerUrl = "https://midtrans.com/passport",
    )

    val DANA = ProviderSpec(
        code = "dana",
        method = "dana",
        name = "DANA",
        kind = Kind.WALLET,
        color = 0xFF118EEA,
        integration = "BI SNAP · DANA Widget (langsung, tanpa gateway)",
        flowNotes = listOf(
            "Backend menyusun URL Get Auth Code dengan scope QUERY_BALANCE.",
            "Pengguna login dan setuju di halaman DANA, lalu kembali ke rumayshoacademy://payment membawa authCode.",
            "Backend menukar authCode menjadi token pengguna (access token B2B2C) dan menyimpannya terenkripsi.",
            "Saldo dibaca lewat Balance Inquiry dengan header Authorization-Customer.",
            "Bayar lewat Direct Debit; PIN dimasukkan di halaman DANA; DANA mengirim notifikasi bertanda tangan.",
        ),
        endpoints = listOf(
            Endpoint("Access token B2B", "POST /v1.0/access-token/b2b.htm"),
            Endpoint("Apply token B2B2C", "POST /v1.0/access-token/b2b2c.htm"),
            Endpoint("Balance Inquiry", "POST /v1.0/balance-inquiry.htm"),
            Endpoint("Direct Debit", "POST /v1.0/debit/payment-host-to-host.htm"),
            Endpoint("Unbinding", "POST /v1.0/registration-account-unbinding.htm"),
        ),
        docsUrl = "https://dashboard.dana.id/api-docs-v2/",
        registerUrl = "https://dashboard.dana.id",
    )

    val OVO = ProviderSpec(
        code = "ovo",
        method = "ovo",
        name = "OVO",
        kind = Kind.WALLET,
        color = 0xFF4C3494,
        integration = "BI SNAP · OVO SNAP Open API v1.0.8 (langsung)",
        flowNotes = listOf(
            "Backend memanggil Account Binding; OVO mengembalikan redirectUrl untuk OTP/PIN.",
            "Pengguna menyetujui di halaman OVO, authCode kembali ke aplikasi lewat deep link.",
            "Backend menukar authCode menjadi token B2B2C.",
            "Saldo OVO dibaca lewat Balance Inquiry.",
            "Bayar lewat Direct Debit dengan PIN OVO; status akhir dari notifikasi atau cek status.",
        ),
        endpoints = listOf(
            Endpoint("Access token B2B", "POST /OVOSNAP/v3.0/access-token/b2b"),
            Endpoint("Access token B2B2C", "POST /OVOSNAP/v3.0/access-token/b2b2c"),
            Endpoint("Account Binding", "POST /v3.0/registration-account-binding"),
            Endpoint("Balance Inquiry", "POST /OVOSNAP/v3.0/balance-inquiry"),
            Endpoint("Direct Debit", "POST /OVOSNAP/v3.0/debit/payment-host-to-host"),
            Endpoint("Status / Refund", "POST /OVOSNAP/v3.0/debit/status · /debit/refund"),
        ),
        docsUrl = "https://www.ovo.id/partner-integration/payment-api/tech-doc",
        registerUrl = "mailto:partnerintegration@ovo.id",
    )

    val BCA = ProviderSpec(
        code = "bca",
        method = "va_bca",
        name = "BCA",
        kind = Kind.VA,
        color = 0xFF005BAA,
        integration = "BI SNAP · Virtual Account BCA (bill presentment)",
        flowNotes = listOf(
            "Nomor VA = company code BCA + nomor pelanggan; dibuat backend tanpa memanggil BCA.",
            "Nasabah membayar di BCA mobile, ATM, atau KlikBCA.",
            "BCA meminta token ke backend Rumaysho, lalu memanggil inquiry untuk menampilkan nama dan nominal.",
            "Setelah transfer, BCA memanggil payment; backend mencocokkan nominal dan menandai lunas.",
        ),
        endpoints = listOf(
            Endpoint("Token (dipanggil BCA)", "POST /openapi/v1.0/access-token/b2b"),
            Endpoint("Inquiry (dipanggil BCA)", "POST /openapi/v1.0/transfer-va/inquiry"),
            Endpoint("Payment flag (dipanggil BCA)", "POST /openapi/v1.0/transfer-va/payment"),
            Endpoint("Cek status (ke BCA)", "POST /openapi/v2.0/transfer-va/status"),
        ),
        docsUrl = "https://developer.bca.co.id/en/Dokumentasi",
        registerUrl = "https://webform.bca.co.id/api/registrasi-api",
        instructions = listOf(
            Instruction("BCA mobile (m-BCA)", listOf(
                "Buka BCA mobile, pilih m-BCA, masukkan kode akses.",
                "Pilih m-Transfer > BCA Virtual Account.",
                "Masukkan nomor {va}.",
                "Periksa nama Rumaysho Academy dan nominal {amount}.",
                "Masukkan PIN m-BCA.",
            )),
            Instruction("ATM BCA", listOf(
                "Masukkan kartu ATM dan PIN.",
                "Pilih Transaksi Lainnya > Transfer > ke Rek BCA Virtual Account.",
                "Masukkan nomor {va}.",
                "Periksa nama dan nominal {amount}, lalu pilih Ya.",
            )),
            Instruction("KlikBCA", listOf(
                "Login KlikBCA Individual.",
                "Pilih Transfer Dana > Transfer ke BCA Virtual Account.",
                "Masukkan nomor {va}.",
                "Konfirmasi nominal {amount} dengan respon KeyBCA.",
            )),
        ),
    )

    val BRI = ProviderSpec(
        code = "bri",
        method = "va_bri",
        name = "BRI",
        kind = Kind.VA,
        color = 0xFF00529C,
        integration = "BI SNAP · BRIVA WS (create VA + notifikasi)",
        flowNotes = listOf(
            "Backend meminta token B2B ke BRI.",
            "Backend membuat VA closed amount lewat create-va, berlaku 24 jam.",
            "Nasabah membayar di BRImo, ATM BRI, atau AgenBRILink.",
            "BRI mengirim notifikasi pembayaran; backend memverifikasi dan menandai lunas.",
        ),
        endpoints = listOf(
            Endpoint("Access token B2B", "POST /snap/v1.0/access-token/b2b"),
            Endpoint("Create VA", "POST /snap/v1.0/transfer-va/create-va"),
            Endpoint("Status VA", "POST /snap/v1.0/transfer-va/status"),
            Endpoint("Notifikasi pembayaran", "push notification BRIVA (lihat dokumentasi)"),
        ),
        docsUrl = "https://developers.bri.co.id/en/snap-bi/apidocs-virtual-account-briva-ws-snap-bi",
        registerUrl = "https://developers.bri.co.id",
        instructions = listOf(
            Instruction("BRImo", listOf(
                "Login BRImo.",
                "Pilih BRIVA.",
                "Masukkan nomor {va}.",
                "Periksa nama dan nominal {amount}.",
                "Masukkan PIN.",
            )),
            Instruction("ATM BRI", listOf(
                "Masukkan kartu ATM dan PIN.",
                "Pilih Transaksi Lain > Pembayaran > Lainnya > BRIVA.",
                "Masukkan nomor {va}.",
                "Periksa nominal {amount}, lalu pilih Ya.",
            )),
            Instruction("AgenBRILink", listOf(
                "Sebutkan nomor BRIVA {va} ke agen.",
                "Agen memproses pembayaran {amount}.",
                "Simpan struk sebagai bukti.",
            )),
        ),
    )

    val CIMB = ProviderSpec(
        code = "cimb",
        method = "va_cimb",
        name = "CIMB Niaga",
        kind = Kind.VA,
        color = 0xFF7A0A0A,
        integration = "BI SNAP · Virtual Account CIMB Niaga",
        flowNotes = listOf(
            "Backend meminta token B2B ke CIMB Niaga.",
            "Backend membuat VA lewat create-va dengan nominal tetap.",
            "Nasabah membayar di OCTO Mobile, ATM CIMB Niaga, atau transfer dari bank lain.",
            "CIMB Niaga mengirim notifikasi pembayaran; backend memverifikasi dan menandai lunas.",
        ),
        endpoints = listOf(
            Endpoint("Access token B2B", "POST /v1.0/access-token/b2b"),
            Endpoint("Create VA", "POST /v1.0/transfer-va/create-va"),
            Endpoint("Status VA", "POST /v1.0/transfer-va/status"),
            Endpoint("Notifikasi pembayaran", "path di portal api.cimbniaga.co.id"),
        ),
        docsUrl = "https://api.cimbniaga.co.id",
        registerUrl = "https://www.cimbniaga.co.id/id/business/layanan/api/api-cimb-niaga",
        instructions = listOf(
            Instruction("OCTO Mobile", listOf(
                "Login OCTO Mobile.",
                "Pilih Transfer > Virtual Account.",
                "Masukkan nomor {va}.",
                "Periksa nama dan nominal {amount}.",
                "Masukkan PIN.",
            )),
            Instruction("ATM CIMB Niaga", listOf(
                "Masukkan kartu ATM dan PIN.",
                "Pilih Pembayaran > Virtual Account.",
                "Masukkan nomor {va}.",
                "Periksa nominal {amount}, lalu konfirmasi.",
            )),
            Instruction("Bank lain", listOf(
                "Pilih transfer antarbank ke CIMB Niaga (kode 022).",
                "Masukkan nomor {va} sebagai rekening tujuan.",
                "Transfer tepat {amount}.",
            )),
        ),
    )

    val QRIS = ProviderSpec(
        code = "qris",
        method = "qris",
        name = "QRIS",
        kind = Kind.QRIS,
        color = 0xFFC8102E,
        integration = "BI SNAP · QRIS MPM dinamis lewat bank/PJP acquirer",
        flowNotes = listOf(
            "Rumaysho mendaftar sebagai merchant QRIS di satu acquirer (misalnya BRI, BCA, CIMB Niaga, atau PJP) dan mendapat NMID.",
            "Saat checkout, backend memanggil qr-mpm-generate; acquirer mengembalikan string QRIS dengan nominal terkunci.",
            "Aplikasi menampilkan string itu sebagai gambar QR. Berlaku 15 menit, sekali pakai.",
            "Pembeli memindai dari aplikasi bank atau e-wallet apa pun yang mendukung QRIS.",
            "Acquirer mengirim qr-mpm-notify bertanda tangan; backend mencocokkan nominal dan menandai lunas. qr-mpm-query dipakai bila notifikasi terlambat.",
        ),
        endpoints = listOf(
            Endpoint("Access token B2B", "POST /v1.0/access-token/b2b"),
            Endpoint("Generate QR", "POST /v1.0/qr/qr-mpm-generate"),
            Endpoint("Query status", "POST /v1.0/qr/qr-mpm-query"),
            Endpoint("Notifikasi (dipanggil acquirer)", "POST /v1.0/qr/qr-mpm-notify"),
            Endpoint("Contoh path BRI", "POST /v1.0/qr-dynamic-mpm/qr-mpm-generate-qr"),
        ),
        docsUrl = "https://apidevportal.aspi-indonesia.or.id/api-services",
        registerUrl = "https://developers.bri.co.id/en/snap-bi/apidocs-qris-mpm-dinamis-snap-bi",
    )

    val WALLETS = listOf(GOPAY, DANA, OVO)
    val BANKS = listOf(BCA, BRI, CIMB)
    val ALL = WALLETS + QRIS + BANKS

    fun byMethod(method: String) = ALL.first { it.method == method }
    fun byCode(code: String) = ALL.firstOrNull { it.code == code }
}
