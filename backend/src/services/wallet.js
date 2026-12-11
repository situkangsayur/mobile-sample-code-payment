// Layanan e-wallet: tautkan akun (binding), cek saldo, bayar (direct debit), lepas tautan.
// DANA dan OVO: BI SNAP (account binding + balance inquiry + direct debit).
// GoPay: GoPay Tokenization (pay account + charge), API milik GoTo Financial.
'use strict';
const crypto = require('crypto');
const cfg = require('../config');
const store = require('../store');
const sig = require('../snap/signature');
const { clientFor, httpJson } = require('../snap/client');

const WALLETS = ['gopay', 'dana', 'ovo'];
const pending = new Map(); // state -> { userId, provider, createdAt }

function returnUrl(kind, params) {
  const q = new URLSearchParams(params).toString();
  return `${cfg.APP_RETURN_SCHEME}/${kind}${q ? `?${q}` : ''}`;
}

function masked(phone) {
  return phone ? phone.replace(/^(\d{4})\d+(\d{3})$/, '$1****$2') : null;
}

// ---------- 1. Mulai penautan ----------
async function startLinking(userId, provider, phone) {
  const p = cfg.providers[provider];
  const state = crypto.randomUUID();
  pending.set(state, { userId, provider, createdAt: Date.now() });
  const redirect = returnUrl('wallet-linked', { provider });

  if (provider === 'dana') {
    // DANA: susun URL halaman otorisasi (Get Auth Code). Pengguna login & setuju di halaman DANA.
    const ts = sig.snapTimestamp();
    const q = new URLSearchParams({
      partnerId: p.clientKey,
      timestamp: ts,
      externalId: sig.externalId(),
      channelId: p.channelId,
      scopes: 'QUERY_BALANCE,DEFAULT_BASIC_PROFILE,MINI_DANA',
      redirectUrl: redirect,
      state,
    });
    if (phone) q.set('seamlessData', JSON.stringify({ mobileNumber: phone }));
    const authBase = process.env.DANA_AUTH_URL || p.baseUrl;
    return { redirectUrl: `${authBase}${p.paths.authPage}?${q}`, returnUrlPrefix: redirect.split('?')[0], state };
  }

  if (provider === 'ovo') {
    // SNAP Account Binding: penyedia mengembalikan redirectUrl untuk OTP/PIN pengguna.
    const res = await clientFor(p).call('binding', {
      phoneNo: phone || '',
      merchantId: p.merchantId,
      additionalInfo: { redirectUrl: redirect, state },
    });
    return { redirectUrl: res.redirectUrl, returnUrlPrefix: redirect.split('?')[0], state };
  }

  if (provider === 'gopay') {
    // GoPay Tokenization: buat pay account, buka activation-deeplink (aplikasi Gojek / halaman web).
    const { json } = await httpJson(`${p.baseUrl}/v2/pay/account`, {
      headers: gopayAuth(p),
      body: {
        payment_type: 'gopay',
        gopay_partner: { phone_number: (phone || '').replace(/^0/, ''), country_code: '62', redirect_url: `${redirect}&state=${state}` },
      },
    });
    if (!json.account_id) throw new Error(`GoPay: gagal membuat pay account (${json.status_message || json.status_code})`);
    pending.get(state).accountId = json.account_id;
    const deeplink = (json.actions || []).find((a) => a.name === 'activation-deeplink' || a.name === 'activation-link-url');
    return { redirectUrl: deeplink && deeplink.url, returnUrlPrefix: redirect.split('?')[0], state };
  }
  throw new Error(`Wallet tidak dikenal: ${provider}`);
}

// ---------- 2. Selesaikan penautan (setelah redirect kembali ke aplikasi) ----------
async function completeLinking(userId, provider, { authCode, state }) {
  const ctx = pending.get(state);
  if (!ctx || ctx.userId !== userId || ctx.provider !== provider) throw httpError(400, 'state tidak valid atau kedaluwarsa');
  pending.delete(state);
  const p = cfg.providers[provider];
  const rec = { provider, linkedAt: new Date().toISOString() };

  if (p.kind === 'snap') {
    const tok = await clientFor(p).exchangeAuthCode(authCode);
    rec.customerToken = tok.accessToken; // simpan terenkripsi di produksi
    rec.refreshToken = tok.refreshToken;
    rec.phone = tok.additionalInfo && tok.additionalInfo.phoneNo;
  } else {
    const { json } = await httpJson(`${p.baseUrl}/v2/pay/account/${ctx.accountId}`, { method: 'GET', headers: gopayAuth(p) });
    if (json.account_status !== 'ENABLED') throw httpError(409, `Akun GoPay belum aktif (${json.account_status})`);
    rec.accountId = ctx.accountId;
    rec.phone = json.metadata && json.metadata.phone_number;
  }
  store.db.wallets[store.walletKey(userId, provider)] = rec;
  store.save();
  return summary(userId, provider);
}

// ---------- 3. Cek saldo ----------
async function balance(userId, provider) {
  const rec = store.db.wallets[store.walletKey(userId, provider)];
  if (!rec) return null;
  const p = cfg.providers[provider];
  if (p.kind === 'snap') {
    const res = await clientFor(p).call('balance', {
      partnerReferenceNo: sig.externalId(),
      balanceTypes: ['BALANCE'],
      additionalInfo: { accessToken: rec.customerToken },
    }, { customerToken: rec.customerToken });
    const info = (res.accountInfos || [])[0] || {};
    return Number((info.availableBalance || info.amount || {}).value || 0);
  }
  const { json } = await httpJson(`${p.baseUrl}/v2/pay/account/${rec.accountId}`, { method: 'GET', headers: gopayAuth(p) });
  const opt = ((json.metadata || {}).payment_options || []).find((o) => o.name === 'GOPAY_WALLET');
  rec.paymentOptionToken = opt && opt.token;
  store.save();
  return opt ? Number(opt.balance.value) : null;
}

async function summary(userId, provider) {
  const rec = store.db.wallets[store.walletKey(userId, provider)];
  const base = { provider, name: cfg.providers[provider].name, linked: !!rec };
  if (!rec) return base;
  let bal = null; let error = null;
  try { bal = await balance(userId, provider); } catch (e) { error = e.message; }
  return { ...base, phone: masked(rec.phone), balance: bal, balanceCheckedAt: new Date().toISOString(), error };
}

async function listWallets(userId) {
  return Promise.all(WALLETS.map((w) => summary(userId, w)));
}

// ---------- 4. Bayar dengan wallet tertaut ----------
async function pay(userId, provider, order) {
  const rec = store.db.wallets[store.walletKey(userId, provider)];
  if (!rec) throw httpError(409, `${cfg.providers[provider].name} belum ditautkan`);
  const p = cfg.providers[provider];
  const finish = returnUrl('finish', { orderId: order.id });

  if (p.kind === 'snap') {
    const res = await clientFor(p).call('debit', {
      partnerReferenceNo: order.id,
      merchantId: p.merchantId,
      amount: { value: order.amount.toFixed(2), currency: 'IDR' },
      urlParams: [
        { url: finish, type: 'PAY_RETURN', isDeeplink: 'Y' },
        { url: `${cfg.APP_PUBLIC_URL}/snap/${provider}/v1.0/debit/notify`, type: 'NOTIFICATION', isDeeplink: 'N' },
      ],
      payOptionDetails: [{ payMethod: 'BALANCE', payOption: '', transAmount: { value: order.amount.toFixed(2), currency: 'IDR' } }],
      additionalInfo: { productCode: '51051000100000000001', order: { orderTitle: order.title } },
    }, { customerToken: rec.customerToken });
    order.providerRef = res.referenceNo;
    // Penyedia bisa langsung sukses atau meminta konfirmasi PIN/OTP lewat webRedirectUrl.
    return { redirectUrl: res.webRedirectUrl || null };
  }

  await balance(userId, provider); // menyegarkan payment_option_token
  const { json } = await httpJson(`${p.baseUrl}/v2/charge`, {
    headers: gopayAuth(p),
    body: {
      payment_type: 'gopay',
      transaction_details: { order_id: order.id, gross_amount: order.amount },
      item_details: [{ id: order.courseId, name: order.title.slice(0, 50), price: order.amount, quantity: 1 }],
      gopay: { account_id: rec.accountId, payment_option_token: rec.paymentOptionToken, callback_url: finish },
    },
  });
  order.providerRef = json.transaction_id;
  if (json.transaction_status === 'settlement') return { redirectUrl: null, settled: true };
  const verify = (json.actions || []).find((a) => a.name === 'verification-link-url');
  return { redirectUrl: verify ? verify.url : null };
}

// ---------- 5. Lepas tautan ----------
async function unlink(userId, provider) {
  const key = store.walletKey(userId, provider);
  const rec = store.db.wallets[key];
  if (!rec) return;
  const p = cfg.providers[provider];
  try {
    if (p.kind === 'snap') {
      await clientFor(p).call('unbinding', { partnerReferenceNo: sig.externalId(), merchantId: p.merchantId, additionalInfo: { accessToken: rec.customerToken } }, { customerToken: rec.customerToken });
    } else {
      await httpJson(`${p.baseUrl}/v2/pay/account/${rec.accountId}/unbind`, { headers: gopayAuth(p), body: {} });
    }
  } finally {
    delete store.db.wallets[key];
    store.save();
  }
}

function gopayAuth(p) {
  return { Authorization: `Basic ${Buffer.from(`${p.serverKey}:`).toString('base64')}`, Accept: 'application/json' };
}

function httpError(status, message) { const e = new Error(message); e.status = status; return e; }

module.exports = { WALLETS, startLinking, completeLinking, listWallets, summary, pay, unlink, httpError };
