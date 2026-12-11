// Klien SNAP sisi merchant (Rumaysho Academy -> penyedia).
// Menangani access token B2B (di-cache), token B2B2C milik pengguna, dan
// pemanggilan API transaksi dengan header SNAP lengkap.
'use strict';
const sig = require('./signature');
const { merchantPrivateKey } = require('../config');
const trace = require('../trace');

async function httpJson(url, { method = 'POST', headers = {}, body } = {}) {
  const payload = body === undefined ? undefined : sig.minify(body);
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: payload,
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = { raw: text }; }
  // panggilan ke endpoint merchant sendiri dicatat di sisi server (http.js)
  if (!/\/(snap|gopay)\/[^]*$/.test(new URL(url).pathname) || new URL(url).pathname.startsWith('/mock')) {
    const u = new URL(url);
    trace.push({ dir: 'out', provider: trace.providerOf(url), method, path: u.pathname, status: res.status, code: json.responseCode || json.status_code || '', message: json.responseMessage || json.status_message || '' });
  }
  if (process.env.LOG_SNAP !== 'false') {
    console.log(`[snap] ${method} ${url} -> ${res.status} ${json.responseCode || ''} ${json.responseMessage || ''}`);
  }
  return { status: res.status, json };
}

class SnapClient {
  constructor(provider) {
    this.p = provider;
    this.b2bToken = null;
    this.b2bExpiry = 0;
  }

  // POST /v1.0/access-token/b2b  (signature asimetris: clientKey|timestamp)
  async getB2BToken() {
    if (this.b2bToken && Date.now() < this.b2bExpiry - 60_000) return this.b2bToken;
    const ts = sig.snapTimestamp();
    const { json } = await httpJson(this.p.baseUrl + this.p.paths.tokenB2B, {
      headers: {
        'X-TIMESTAMP': ts,
        'X-CLIENT-KEY': this.p.clientKey,
        'X-SIGNATURE': sig.signAccessToken(merchantPrivateKey(), this.p.clientKey, ts),
      },
      body: { grantType: 'client_credentials' },
    });
    if (!json.accessToken) throw snapError('Gagal mengambil token B2B', json);
    this.b2bToken = json.accessToken;
    this.b2bExpiry = Date.now() + Number(json.expiresIn || 900) * 1000;
    return this.b2bToken;
  }

  // POST /v1.0/access-token/b2b2c  menukar authCode hasil binding menjadi token milik pengguna.
  async exchangeAuthCode(authCode) {
    const ts = sig.snapTimestamp();
    const { json } = await httpJson(this.p.baseUrl + this.p.paths.tokenB2B2C, {
      headers: {
        'X-TIMESTAMP': ts,
        'X-CLIENT-KEY': this.p.clientKey,
        'X-SIGNATURE': sig.signAccessToken(merchantPrivateKey(), this.p.clientKey, ts),
      },
      body: { grantType: 'AUTHORIZATION_CODE', authCode, refreshToken: '', additionalInfo: {} },
    });
    if (!json.accessToken) throw snapError('Gagal menukar authCode', json);
    return json; // accessToken, refreshToken, accessTokenExpiryTime, ...
  }

  // Panggilan transaksi: Authorization (B2B) + Authorization-Customer (B2B2C, opsional)
  async call(pathKey, body, { customerToken, extraHeaders = {} } = {}) {
    const path = this.p.paths[pathKey];
    const token = await this.getB2BToken();
    const ts = sig.snapTimestamp();
    const headers = {
      Authorization: `Bearer ${token}`,
      'X-TIMESTAMP': ts,
      'X-SIGNATURE': sig.signTransaction(this.p.clientSecret, 'POST', path, token, body, ts),
      'X-PARTNER-ID': this.p.partnerId,
      'X-EXTERNAL-ID': sig.externalId(),
      'CHANNEL-ID': this.p.channelId,
      ...extraHeaders,
    };
    if (customerToken) headers['Authorization-Customer'] = `Bearer ${customerToken}`;
    const { status, json } = await httpJson(this.p.baseUrl + path, { headers, body });
    if (!String(json.responseCode || '').startsWith('200') && !String(json.responseCode || '').startsWith('202')) {
      throw snapError(`SNAP ${pathKey} gagal`, json, status);
    }
    return json;
  }
}

function snapError(message, json, status) {
  const e = new Error(`${message}: ${json.responseCode || status || ''} ${json.responseMessage || ''}`.trim());
  e.snap = json;
  return e;
}

const clients = {};
function clientFor(provider) {
  if (!clients[provider.code]) clients[provider.code] = new SnapClient(provider);
  return clients[provider.code];
}

module.exports = { SnapClient, clientFor, httpJson };
