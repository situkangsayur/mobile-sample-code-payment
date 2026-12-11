// Konfigurasi penyedia pembayaran. Nilai default mengarah ke simulator lokal (port 9090)
// sehingga demo bisa jalan tanpa kredensial. Untuk sandbox/produksi, isi variabel
// lingkungan (lihat .env.example) dan ganti *_BASE_URL ke host resmi penyedia.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const env = (k, d) => (process.env[k] !== undefined && process.env[k] !== '' ? process.env[k] : d);
const readKey = (p) => (p && fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null);

const APP_PORT = Number(env('APP_PORT', 8787));
const SIM_PORT = Number(env('SIM_PORT', 9797));
const SIM_BASE = env('SIM_PUBLIC_URL', `http://127.0.0.1:${SIM_PORT}`);
const APP_PUBLIC_URL = env('APP_PUBLIC_URL', `http://127.0.0.1:${APP_PORT}`);
// Deep link aplikasi. Aplikasi mencegat URL ini dari WebView/Custom Tab.
const APP_RETURN_SCHEME = env('APP_RETURN_SCHEME', 'rumayshoacademy://payment');

const KEY_DIR = env('KEY_DIR', path.join(ROOT, 'keys'));
const merchantPrivateKey = () => readKey(env('MERCHANT_PRIVATE_KEY', path.join(KEY_DIR, 'merchant_private.pem')));

// Satu entri per penyedia SNAP. Path endpoint mengikuti dokumentasi masing-masing
// (DANA memakai sufiks .htm, BCA memakai prefiks /openapi, BRI memakai /snap).
function snapProvider(code, defaults) {
  const U = code.toUpperCase();
  return {
    code,
    kind: 'snap',
    name: defaults.name,
    baseUrl: env(`${U}_BASE_URL`, `${SIM_BASE}/mock/${code}`),
    clientKey: env(`${U}_CLIENT_ID`, `RUMAYSHO-${U}-CLIENT`),
    partnerId: env(`${U}_PARTNER_ID`, `RUMAYSHO-${U}-PARTNER`),
    clientSecret: env(`${U}_CLIENT_SECRET`, `mock-secret-${code}`),
    channelId: env(`${U}_CHANNEL_ID`, defaults.channelId || '95221'),
    merchantId: env(`${U}_MERCHANT_ID`, `216620000${code.length}`),
    providerPublicKey: () => readKey(env(`${U}_PUBLIC_KEY`, path.join(KEY_DIR, 'provider_public.pem'))),
    paths: defaults.paths,
  };
}

const providers = {
  dana: snapProvider('dana', {
    name: 'DANA',
    paths: {
      tokenB2B: '/v1.0/access-token/b2b.htm',
      tokenB2B2C: '/v1.0/access-token/b2b2c.htm',
      // DANA: binding memakai halaman OAuth (Get Auth Code), bukan API binding.
      authPage: '/v1.0/get-auth-code',
      unbinding: '/v1.0/registration-account-unbinding.htm',
      balance: '/v1.0/balance-inquiry.htm',
      debit: '/v1.0/debit/payment-host-to-host.htm',
      debitStatus: '/v1.0/debit/status.htm',
    },
  }),
  // OVO SNAP Open API v1.0.8 (staging https://app.byte-stack.net, produksi https://apigw.ovo.id)
  ovo: snapProvider('ovo', {
    name: 'OVO',
    paths: {
      tokenB2B: '/OVOSNAP/v3.0/access-token/b2b',
      tokenB2B2C: '/OVOSNAP/v3.0/access-token/b2b2c',
      binding: '/v3.0/registration-account-binding',
      unbinding: '/v3.0/registration-account-unbinding',
      balance: '/OVOSNAP/v3.0/balance-inquiry',
      debit: '/OVOSNAP/v3.0/debit/payment-host-to-host',
      debitStatus: '/OVOSNAP/v3.0/debit/status',
    },
  }),
  // Mode GoPay default memakai GoPay Tokenization (API milik GoTo/Midtrans).
  gopay: {
    code: 'gopay',
    kind: 'gopay-tokenization',
    name: 'GoPay',
    baseUrl: env('GOPAY_BASE_URL', `${SIM_BASE}/mock/gopay`), // sandbox: https://api.sandbox.midtrans.com
    serverKey: env('GOPAY_SERVER_KEY', 'SB-Mid-server-MOCK'),
  },
  bca: snapProvider('bca', {
    name: 'BCA',
    channelId: '95231', // BCA VA: CHANNEL-ID 95231, X-PARTNER-ID = company code
    paths: { tokenB2B: '/openapi/v1.0/access-token/b2b' },
  }),
  bri: snapProvider('bri', {
    name: 'BRI',
    paths: {
      tokenB2B: '/snap/v1.0/access-token/b2b',
      createVa: '/snap/v1.0/transfer-va/create-va',
      vaStatus: '/snap/v1.0/transfer-va/status',
    },
  }),
  cimb: snapProvider('cimb', {
    name: 'CIMB Niaga',
    paths: {
      tokenB2B: '/v1.0/access-token/b2b',
      createVa: '/v1.0/transfer-va/create-va',
      vaStatus: '/v1.0/transfer-va/status',
    },
  }),
  // QRIS MPM dinamis (BI SNAP) lewat bank/PJP acquirer. Path mengikuti standar SNAP BI;
  // tiap acquirer bisa menambah prefiks (contoh BRI: /v1.0/qr-dynamic-mpm/...), sesuaikan saat onboarding.
  qris: snapProvider('qris', {
    name: 'QRIS',
    paths: {
      tokenB2B: '/v1.0/access-token/b2b',
      generate: '/v1.0/qr/qr-mpm-generate',
      query: '/v1.0/qr/qr-mpm-query',
    },
  }),
};

// Data merchant QRIS: NMID, nama, kota, MCC diberikan acquirer setelah merchant terdaftar.
const QRIS = {
  acquirer: env('QRIS_ACQUIRER_NAME', 'Bank acquirer'),
  merchantName: env('QRIS_MERCHANT_NAME', 'RUMAYSHO ACADEMY'),
  merchantCity: env('QRIS_MERCHANT_CITY', 'BOGOR'),
  nmid: env('QRIS_NMID', 'ID1026000000001'),
  mcc: env('QRIS_MCC', '8299'), // 8299: jasa pendidikan
  terminalId: env('QRIS_TERMINAL_ID', 'A01'),
  validityMinutes: Number(env('QRIS_VALIDITY_MINUTES', 15)),
};

// Kode perusahaan (prefix VA) per bank: diberikan bank saat onboarding.
const VA_PREFIX = {
  bca: env('BCA_COMPANY_CODE', '12345'),
  bri: env('BRI_PARTNER_SERVICE_ID', '77777'),
  cimb: env('CIMB_PARTNER_SERVICE_ID', '88888'),
};

module.exports = {
  ROOT, APP_PORT, SIM_PORT, SIM_BASE, APP_PUBLIC_URL, APP_RETURN_SCHEME, KEY_DIR,
  merchantPrivateKey, providers, VA_PREFIX, QRIS,
  MOCK_MODE: env('MOCK_MODE', 'true') === 'true',
};
