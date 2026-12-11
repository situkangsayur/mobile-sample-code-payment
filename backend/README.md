# backend

Contoh backend integrasi pembayaran **Rumaysho Academy** tanpa payment gateway pihak ketiga
(kecuali GoPay, yang jalur resminya lewat GoPay Tokenization di platform Midtrans milik GoTo).

| Kanal | Standar | Fitur di contoh ini |
|---|---|---|
| DANA | BI SNAP (DANA Widget) | tautkan akun (Get Auth Code), apply token B2B2C, **cek saldo** (`balance-inquiry.htm`), direct debit, notify, unbinding |
| OVO | BI SNAP (OVO SNAP Open API v1.0.8) | account binding, token B2B2C, **cek saldo**, direct debit, unbinding |
| GoPay | GoPay Tokenization (Midtrans Core API) | create pay account, **saldo dari Get Pay Account**, charge, HTTP notification |
| BCA | BI SNAP VA (bill presentment) | endpoint merchant: token B2B, `transfer-va/inquiry`, `transfer-va/payment` |
| BRI | BI SNAP BRIVA WS | `create-va` + notifikasi pembayaran |
| CIMB Niaga | BI SNAP VA | `create-va` + notifikasi pembayaran |
| QRIS | BI SNAP QRIS MPM dinamis (acquirer) | `qr-mpm-generate`, `qr-mpm-query`, menerima `qr-mpm-notify`; simulator membuat string EMVCo dengan CRC16 |

## Menjalankan demo (tanpa kredensial)

```bash
npm start          # app API :8787 + simulator penyedia :9797 (MOCK_MODE=true)
npm test           # uji ujung-ke-ujung: link 3 wallet, saldo, bayar, VA 3 bank
```

Simulator memverifikasi tanda tangan SNAP sungguhan (SHA256withRSA untuk token,
HMAC-SHA512 untuk transaksi), jadi kode klien di `src/snap/` teruji sebelum masuk sandbox.
Akun demo: `081234567890`, PIN `123456`. Halaman simulator: http://127.0.0.1:9797/mock

## Pindah ke sandbox/produksi

1. Buat kunci merchant: `openssl genrsa -out keys/merchant_private.pem 2048` lalu
   `openssl rsa -in keys/merchant_private.pem -pubout -out keys/merchant_public.pem`;
   unggah public key ke portal tiap penyedia.
2. Simpan public key penyedia di `keys/` dan set variabel lingkungan, contoh:
   ```
   MOCK_MODE=false
   APP_PUBLIC_URL=https://pay.rumayshoacademy.com
   DANA_BASE_URL=https://api.sandbox.dana.id   DANA_CLIENT_ID=...  DANA_CLIENT_SECRET=...  DANA_PARTNER_ID=...  DANA_MERCHANT_ID=...  DANA_PUBLIC_KEY=keys/dana_public.pem
   OVO_BASE_URL=https://app.byte-stack.net     OVO_CLIENT_ID=...   OVO_CLIENT_SECRET=...   OVO_PUBLIC_KEY=keys/ovo_public.pem
   GOPAY_BASE_URL=https://api.sandbox.midtrans.com  GOPAY_SERVER_KEY=SB-Mid-server-...
   BCA_CLIENT_ID=...  BCA_CLIENT_SECRET=...  BCA_COMPANY_CODE=...  BCA_PUBLIC_KEY=keys/bca_public.pem
   BRI_BASE_URL=https://sandbox.partner.api.bri.co.id  BRI_CLIENT_ID=...  BRI_CLIENT_SECRET=...  BRI_PARTNER_SERVICE_ID=...
   CIMB_BASE_URL=<host sandbox dari portal api.cimbniaga.co.id>  CIMB_CLIENT_ID=...  CIMB_CLIENT_SECRET=...
   QRIS_BASE_URL=<host acquirer>  QRIS_CLIENT_ID=...  QRIS_CLIENT_SECRET=...  QRIS_MERCHANT_ID=...  QRIS_NMID=...  QRIS_MERCHANT_NAME=...  QRIS_MERCHANT_CITY=...
   ```
3. Cocokkan path endpoint di `src/config.js` dengan dokumentasi versi terbaru tiap penyedia
   (path bisa berbeda per environment, misalnya prefiks `/rest/redirection/` di DANA pre-production).
4. Daftarkan URL notifikasi ke penyedia: `/snap/<penyedia>/...` dan `/gopay/notify`, wajib HTTPS.

## Struktur

```
src/snap/signature.js   tanda tangan & verifikasi SNAP
src/snap/client.js      klien SNAP (token B2B cache, token B2B2C, header lengkap)
src/services/wallet.js  link, saldo, bayar, unlink untuk GoPay/DANA/OVO
src/services/bank.js    pembuatan VA BCA/BRI/CIMB
src/services/qris.js    QRIS MPM dinamis (generate, query)
src/app.js              API untuk aplikasi + endpoint inbound SNAP (VA & notifikasi)
src/simulator.js        simulator penyedia (hanya untuk demo)
test/e2e.js             uji ujung-ke-ujung
```

## Catatan keamanan

- Private key, client secret, dan token wallet pengguna hanya di server (gunakan KMS/Vault, enkripsi kolom).
- Status lunas hanya dari notifikasi server-to-server yang tanda tangannya valid, bukan dari redirect aplikasi.
- Notifikasi bersifat idempoten (`markPaid` mengabaikan pesanan yang sudah PAID) dan nominal selalu dicocokkan.
- `X-User-Id` hanya untuk demo; produksi memakai sesi/JWT login aplikasi.
