// Utilitas tanda tangan BI SNAP (Standar Nasional Open API Pembayaran).
// Semua penyedia (DANA, OVO, BCA, BRI, CIMB Niaga) memakai pola yang sama:
//  - Asymmetric  : SHA256withRSA, dipakai untuk minta access token dan untuk notifikasi.
//  - Symmetric   : HMAC-SHA512 memakai client secret, dipakai untuk API transaksi.
'use strict';
const crypto = require('crypto');

// X-TIMESTAMP wajib ISO-8601 dengan offset zona waktu, contoh 2026-12-11T10:15:30+07:00
function snapTimestamp(date = new Date()) {
  const wib = new Date(date.getTime() + 7 * 3600 * 1000);
  return wib.toISOString().replace(/\.\d{3}Z$/, '+07:00');
}

// Body harus di-minify (tanpa spasi/baris baru) sebelum di-hash.
function minify(body) {
  if (body === undefined || body === null || body === '') return '';
  if (typeof body === 'string') {
    try { return JSON.stringify(JSON.parse(body)); } catch { return body; }
  }
  return JSON.stringify(body);
}

function sha256HexLower(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex').toLowerCase();
}

// stringToSign untuk access token: <X-CLIENT-KEY>|<X-TIMESTAMP>
function signAccessToken(privateKeyPem, clientKey, timestamp) {
  return crypto.sign('sha256', Buffer.from(`${clientKey}|${timestamp}`), privateKeyPem).toString('base64');
}

function verifyAccessToken(publicKeyPem, clientKey, timestamp, signature) {
  try {
    return crypto.verify('sha256', Buffer.from(`${clientKey}|${timestamp}`), publicKeyPem, Buffer.from(signature, 'base64'));
  } catch { return false; }
}

// stringToSign transaksi: METHOD:PATH:ACCESS_TOKEN:lower(hex(sha256(minify(body)))):TIMESTAMP
function transactionStringToSign(method, path, accessToken, body, timestamp) {
  return `${method.toUpperCase()}:${path}:${accessToken}:${sha256HexLower(minify(body))}:${timestamp}`;
}

function signTransaction(clientSecret, method, path, accessToken, body, timestamp) {
  const s = transactionStringToSign(method, path, accessToken, body, timestamp);
  return crypto.createHmac('sha512', clientSecret).update(s, 'utf8').digest('base64');
}

function verifyTransaction(clientSecret, method, path, accessToken, body, timestamp, signature) {
  const expected = signTransaction(clientSecret, method, path, accessToken, body, timestamp);
  return safeEqual(expected, signature);
}

// stringToSign notifikasi (tanpa token): METHOD:PATH:lower(hex(sha256(minify(body)))):TIMESTAMP
function notifyStringToSign(method, path, body, timestamp) {
  return `${method.toUpperCase()}:${path}:${sha256HexLower(minify(body))}:${timestamp}`;
}

function signNotify(privateKeyPem, method, path, body, timestamp) {
  return crypto.sign('sha256', Buffer.from(notifyStringToSign(method, path, body, timestamp)), privateKeyPem).toString('base64');
}

function verifyNotify(publicKeyPem, method, path, body, timestamp, signature) {
  try {
    return crypto.verify('sha256', Buffer.from(notifyStringToSign(method, path, body, timestamp)), publicKeyPem, Buffer.from(signature || '', 'base64'));
  } catch { return false; }
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// X-EXTERNAL-ID harus unik per hari per partner (maks 36 karakter, numerik disarankan).
function externalId() {
  return `${Date.now()}${crypto.randomInt(100000, 999999)}`;
}

module.exports = {
  snapTimestamp, minify, sha256HexLower,
  signAccessToken, verifyAccessToken,
  transactionStringToSign, signTransaction, verifyTransaction,
  notifyStringToSign, signNotify, verifyNotify,
  externalId, safeEqual,
};
