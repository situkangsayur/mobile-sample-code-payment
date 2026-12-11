# Rumaysho Pay (Kotlin)

Aplikasi Jetpack Compose. Satu activity, satu ViewModel, semua metode bayar.

| Berkas | Isi |
|---|---|
| `Providers.kt` | data tujuh penyedia: kode backend, warna, alur, endpoint, tautan, petunjuk bayar VA |
| `PaymentApi.kt` | klien backend (OkHttp + org.json) |
| `PayViewModel.kt` | state layar, tautkan/lepas wallet, checkout, polling status, log API |
| `PayUi.kt` | beranda, checkout, QRIS (render QR dengan ZXing), VA, struk, transaksi, akun, WebView penyedia, lembar log API |
| `MainActivity.kt` | menangkap deep link `rumayshoacademy://payment` |

```bash
JAVA_HOME=/path/ke/jdk-17 ./gradlew installDebug
```

Menambah penyedia: tambah entri di `Providers.kt`, lalu pastikan backend punya kode yang sama.
