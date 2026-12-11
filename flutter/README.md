# Rumaysho Pay (Flutter)

Fitur dan tampilan sama dengan aplikasi Kotlin di `../android`.

| Berkas | Isi |
|---|---|
| `lib/providers.dart` | data tujuh penyedia (sama dengan `Providers.kt`) |
| `lib/api/payment_api.dart` | klien backend |
| `lib/app_state.dart` | state, tautkan/lepas wallet, checkout, simulasi bank |
| `lib/main.dart` | beranda dan riwayat transaksi |
| `lib/screens/` | checkout, VA, struk, akun, log API, WebView penyedia |

```bash
flutter run                                   # atau --dart-define=BACKEND_URL=https://api.contoh.id
```

Paket: `http`, `webview_flutter`, `url_launcher`, `qr_flutter`. Untuk iOS tambahkan URL scheme `rumayshoacademy`
di `Info.plist` bila otorisasi dibuka di Safari atau aplikasi wallet.
