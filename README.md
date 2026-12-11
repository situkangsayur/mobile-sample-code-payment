# mobile-sample-code-payment

Contoh integrasi pembayaran untuk aplikasi **Rumaysho Academy**. Isinya satu backend dan dua aplikasi
Android dengan fitur yang sama: satu ditulis dengan Kotlin (Jetpack Compose), satu dengan Flutter.

| Folder | Isi |
|---|---|
| `backend/` | Node.js 18+ tanpa dependensi (modul bawaan `http`, `crypto`, `fetch`). API untuk aplikasi, klien BI SNAP, endpoint VA/notifikasi, simulator penyedia untuk demo |
| `android/` | Aplikasi Kotlin **Rumaysho Pay (Kotlin)**, paket `com.rumayshoacademy.pay.kotlin` |
| `flutter/` | Aplikasi Flutter **Rumaysho Pay (Flutter)**, paket `com.rumayshoacademy.pay.flutter` |

Kedua aplikasi memuat tujuh metode bayar:

| Metode | Jalur | Yang dicontohkan |
|---|---|---|
| GoPay | GoPay Tokenization (Midtrans Core API) | tautkan akun, saldo dari Get Pay Account, charge, notifikasi |
| DANA | BI SNAP, DANA Widget | Get Auth Code, token B2B2C, balance inquiry, direct debit |
| OVO | BI SNAP, OVO SNAP Open API | account binding, token B2B2C, balance inquiry, direct debit |
| QRIS | BI SNAP, QRIS MPM dinamis lewat acquirer | qr-mpm-generate, QR ditampilkan di aplikasi, qr-mpm-notify, qr-mpm-query |
| VA BCA | BI SNAP, bill presentment | BCA memanggil inquiry dan payment ke backend Rumaysho |
| VA BRI | BI SNAP, BRIVA WS | create-va dan notifikasi pembayaran |
| VA CIMB Niaga | BI SNAP | create-va dan notifikasi pembayaran |

## Alur di aplikasi

1. Beranda menampilkan kartu "Dompet tertaut" berisi saldo GoPay, DANA, dan OVO. Wallet yang belum
   tertaut menampilkan tombol Hubungkan.
2. Pilih kelas, lalu checkout. Wallet tertaut tampil dengan saldonya. Bila saldo kurang, tombol bayar
   nonaktif dan aplikasi menunjukkan kekurangannya. Wallet pertama yang saldonya cukup terpilih otomatis.
3. Bayar dengan wallet: PIN dimasukkan di halaman penyedia (WebView), lalu struk menampilkan sisa saldo.
4. Bayar dengan VA: halaman berisi hitung mundur 24 jam, nomor VA dan nominal yang bisa disalin, serta
   petunjuk bayar per kanal (m-banking, ATM, internet banking/agen). Halaman pindah ke struk begitu
   backend menerima notifikasi bank.
5. Bayar dengan QRIS: backend meminta QR dinamis ke acquirer (nominal terkunci, berlaku 15 menit),
   aplikasi menggambar QR dari string EMVCo-nya. Pembeli memindai dari aplikasi bank atau e-wallet
   apa pun. Struk mencatat aplikasi pembayar (issuer) dari notifikasi acquirer.
6. Tab Transaksi berisi riwayat. Tab Akun berisi wallet tertaut (lepas/hubungkan) dan ringkasan
   integrasi tiap penyedia: alur, endpoint, tautan dokumentasi, dan tautan registrasi.
7. Ikon `<>` di beranda membuka Log API, daftar panggilan backend ke penyedia dan sebaliknya
   beserta kode respons SNAP. Log ini hanya untuk demo.

| Kotlin | | | |
|---|---|---|---|
| ![](docs/screenshots/kotlin-1-beranda.jpg) | ![](docs/screenshots/kotlin-2-checkout.jpg) | ![](docs/screenshots/kotlin-8-qris.jpg) | ![](docs/screenshots/kotlin-5-va-bca.jpg) |

| Flutter | | | |
|---|---|---|---|
| ![](docs/screenshots/flutter-1-beranda.jpg) | ![](docs/screenshots/flutter-7-qris.jpg) | ![](docs/screenshots/flutter-4-va-bri.jpg) | ![](docs/screenshots/flutter-5-log-api.jpg) |

## Menjalankan demo

Butuh Node.js 18+, JDK 17, Android SDK, dan Flutter 3.38+ untuk aplikasi Flutter.

```bash
# 1. backend + simulator penyedia (port 8787 dan 9797)
cd backend && npm start

# 2. HP lewat USB atau emulator: arahkan port HP ke laptop
adb reverse tcp:8787 tcp:8787 && adb reverse tcp:9797 tcp:9797

# 3a. aplikasi Kotlin
cd android && ./gradlew installDebug

# 3b. aplikasi Flutter
cd flutter && flutter run
```

Akun demo semua wallet: nomor `081234567890`, PIN `123456`. Saldo awal DANA Rp250.000,
OVO Rp98.000, GoPay Rp175.500. Pembayaran VA disimulasikan lewat tombol
"Simulasi bayar dari m-banking (demo)" di halaman VA, dan pembayaran QRIS lewat tombol
"Simulasi scan dari aplikasi lain (demo)" yang meniru aplikasi pembayar.

Backend di server lain: `./gradlew installDebug -PBACKEND_URL=https://api.contoh.id` atau
`flutter run --dart-define=BACKEND_URL=https://api.contoh.id`.

## Prinsip yang dipegang

- Aplikasi tidak menyimpan client secret, private key, atau token wallet. Semua ada di backend.
- Status lunas hanya dari notifikasi server-to-server yang tanda tangannya valid, bukan dari redirect.
- PIN wallet dimasukkan di halaman penyedia, aplikasi Rumaysho tidak pernah menerimanya.
- Kembali dari halaman penyedia memakai deep link `rumayshoacademy://payment/...`; WebView
  mencegatnya, dan intent filter di manifest menangkapnya bila halaman dibuka di browser atau aplikasi wallet.

Langkah ke sandbox dan produksi ada di [backend/README.md](backend/README.md).
