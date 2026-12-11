// SIMULATOR penyedia (hanya untuk demo/pengembangan, port 9090).
// Meniru perilaku sandbox: DANA & OVO (SNAP), GoPay Tokenization, serta bank BCA/BRI/CIMB (SNAP VA).
// Simulator memverifikasi signature merchant seperti penyedia asli, sehingga kode klien SNAP
// di backend teruji sebelum disambungkan ke sandbox resmi.
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const cfg = require('./config');
const sig = require('./snap/signature');
const { httpJson } = require('./snap/client');
const { createServer } = require('./http');

const sim = createServer('sim');
const merchantPublicKey = () => fs.readFileSync(path.join(cfg.KEY_DIR, 'merchant_public.pem'), 'utf8');
const providerPrivateKey = () => fs.readFileSync(path.join(cfg.KEY_DIR, 'provider_private.pem'), 'utf8');

// Akun dummy pengguna. Nomor & PIN ditampilkan di halaman login simulator.
const DEMO_PHONE = '081234567890';
const DEMO_PIN = '123456';
const accounts = {
  dana: { [DEMO_PHONE]: { name: 'Abdullah', balance: 250000 } },
  ovo: { [DEMO_PHONE]: { name: 'Abdullah', balance: 98000 } },
  gopay: { [DEMO_PHONE]: { name: 'Abdullah', balance: 175500 } },
};
const authCodes = new Map(); // authCode -> { wallet, phone }
const custTokens = new Map(); // B2B2C token -> { wallet, phone }
const b2bTokens = new Map(); // B2B token -> provider
const debits = new Map(); // id -> { wallet, phone, order, amount, notifyUrl, returnUrl }
const gopayAccounts = new Map();
const vaRegistry = new Map(); // nomor VA (BRI/CIMB) -> data create-va

const rupiah = (n) => 'Rp' + Number(n).toLocaleString('id-ID');
const resp = (ctx, http, svc, cs, msg, extra = {}) => ctx.send(http, { responseCode: `${http}${svc}${cs}`, responseMessage: msg, ...extra });

// ---------- Halaman HTML sederhana (meniru halaman otorisasi/PIN penyedia) ----------
const COLORS = { qris: '#C8102E', dana: '#118EEA', ovo: '#4C3494', gopay: '#00AA13', bca: '#005BAA', bri: '#00529C', cimb: '#7A0A0A' };
function page(wallet, title, inner) {
  const c = COLORS[wallet] || '#333';
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{font-family:system-ui,sans-serif;margin:0;background:#f4f5f7}header{background:${c};color:#fff;padding:18px 20px;font-weight:700;font-size:20px}
main{padding:20px}.card{background:#fff;border-radius:12px;padding:18px;box-shadow:0 1px 4px #0002;margin-bottom:14px}
label{display:block;font-size:13px;color:#555;margin:10px 0 4px}input{width:100%;box-sizing:border-box;padding:12px;font-size:17px;border:1px solid #ccc;border-radius:8px}
button{width:100%;padding:14px;margin-top:16px;border:0;border-radius:10px;background:${c};color:#fff;font-size:16px;font-weight:600}
.muted{color:#777;font-size:13px}.big{font-size:22px;font-weight:700}.tag{display:inline-block;background:#fff3;padding:2px 8px;border-radius:6px;font-size:12px;margin-left:6px}</style></head>
<body><header>${title}<span class="tag">SIMULATOR</span></header><main>${inner}</main></body></html>`;
}
const hidden = (obj) => Object.entries(obj).map(([k, v]) => `<input type="hidden" name="${k}" value="${String(v).replace(/"/g, '&quot;')}">`).join('');

// ---------- Verifikasi request merchant ----------
function verifyB2BRequest(ctx) {
  return sig.verifyAccessToken(merchantPublicKey(), ctx.headers['x-client-key'], ctx.headers['x-timestamp'], ctx.headers['x-signature']);
}
function verifyTransactional(ctx, providerCode, relPath) {
  const token = String(ctx.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (b2bTokens.get(token) !== providerCode) return 'Invalid Token (B2B)';
  const secret = cfg.providers[providerCode].clientSecret;
  if (!sig.verifyTransaction(secret, 'POST', relPath, token, ctx.raw, ctx.headers['x-timestamp'], ctx.headers['x-signature'])) return 'Unauthorized. Signature';
  return null;
}
function customerOf(ctx) {
  const t = String(ctx.headers['authorization-customer'] || '').replace(/^Bearer\s+/i, '');
  return custTokens.get(t);
}

// ======================= DANA & OVO (SNAP) =======================
for (const w of ['dana', 'ovo']) {
  const P = cfg.providers[w].paths;
  const base = `/mock/${w}`;

  sim.post(base + P.tokenB2B, (ctx) => {
    if (!verifyB2BRequest(ctx)) return resp(ctx, 401, '73', '00', 'Unauthorized. Signature');
    const token = crypto.randomBytes(24).toString('base64url');
    b2bTokens.set(token, w);
    return resp(ctx, 200, '73', '00', 'Successful', { accessToken: token, tokenType: 'Bearer', expiresIn: '900' });
  });

  sim.post(base + P.tokenB2B2C, (ctx) => {
    if (!verifyB2BRequest(ctx)) return resp(ctx, 401, '74', '00', 'Unauthorized. Signature');
    const a = authCodes.get(ctx.body.authCode);
    if (!a || a.wallet !== w) return resp(ctx, 401, '74', '01', 'Invalid Auth Code');
    authCodes.delete(ctx.body.authCode);
    const token = crypto.randomBytes(24).toString('base64url');
    custTokens.set(token, a);
    return resp(ctx, 200, '74', '00', 'Successful', {
      tokenType: 'Bearer', accessToken: token, accessTokenExpiryTime: sig.snapTimestamp(new Date(Date.now() + 30 * 86400e3)),
      refreshToken: crypto.randomBytes(16).toString('hex'), additionalInfo: { phoneNo: a.phone },
    });
  });

  // Halaman otorisasi (DANA: Get Auth Code; OVO: redirectUrl dari Account Binding)
  const authPath = w === 'dana' ? base + P.authPage : `${base}/binding-page`;
  sim.get(authPath, (ctx) => page(w, `${cfg.providers[w].name} · Hubungkan akun`, `
    <div class="card"><div class="big">Rumaysho Academy</div><p class="muted">ingin terhubung dengan akun ${cfg.providers[w].name} Anda untuk:</p>
    <ul><li>Melihat saldo</li><li>Membayar kelas tanpa keluar aplikasi</li></ul></div>
    <form class="card" method="post" action="${authPath}">${hidden({ state: ctx.query.state, redirectUrl: ctx.query.redirectUrl || ctx.query.redirect })}
      <label>Nomor HP</label><input name="phone" value="${DEMO_PHONE}" inputmode="numeric">
      <label>PIN ${cfg.providers[w].name} (demo: ${DEMO_PIN})</label><input name="pin" type="password" inputmode="numeric" maxlength="6">
      <button type="submit">Setuju &amp; Hubungkan</button></form>`));
  sim.post(authPath, (ctx) => {
    const { phone, pin, state, redirectUrl } = ctx.body;
    if (!accounts[w][phone] || pin !== DEMO_PIN) return page(w, 'Gagal', '<div class="card">Nomor/PIN salah. Kembali dan coba lagi.</div>');
    const authCode = crypto.randomBytes(16).toString('hex');
    authCodes.set(authCode, { wallet: w, phone });
    const sep = redirectUrl.includes('?') ? '&' : '?';
    return ctx.redirect(`${redirectUrl}${sep}authCode=${authCode}&state=${encodeURIComponent(state)}`);
  });

  if (P.binding) {
    sim.post(base + P.binding, (ctx) => {
      const err = verifyTransactional(ctx, w, P.binding);
      if (err) return resp(ctx, 401, '07', '00', err);
      const ai = ctx.body.additionalInfo || {};
      const q = new URLSearchParams({ state: ai.state || '', redirectUrl: ai.redirectUrl || '' });
      return resp(ctx, 200, '07', '00', 'Successful', { referenceNo: crypto.randomUUID(), redirectUrl: `${cfg.SIM_BASE}${base}/binding-page?${q}` });
    });
  }

  sim.post(base + P.balance, (ctx) => {
    const err = verifyTransactional(ctx, w, P.balance);
    if (err) return resp(ctx, 401, '11', '00', err);
    const c = customerOf(ctx);
    if (!c) return resp(ctx, 401, '11', '01', 'Invalid Customer Token');
    const acc = accounts[w][c.phone];
    const amt = { value: acc.balance.toFixed(2), currency: 'IDR' };
    return resp(ctx, 200, '11', '00', 'Successful', {
      referenceNo: crypto.randomUUID(), partnerReferenceNo: ctx.body.partnerReferenceNo, name: acc.name,
      accountInfos: [{ balanceType: 'BALANCE', amount: amt, availableBalance: amt, status: '0001' }],
    });
  });

  sim.post(base + P.debit, (ctx) => {
    const err = verifyTransactional(ctx, w, P.debit);
    if (err) return resp(ctx, 401, '54', '00', err);
    const c = customerOf(ctx);
    if (!c) return resp(ctx, 401, '54', '01', 'Invalid Customer Token');
    const amount = Number(ctx.body.amount.value);
    if (accounts[w][c.phone].balance < amount) return resp(ctx, 403, '54', '14', 'Insufficient Funds');
    const id = crypto.randomUUID();
    const urls = ctx.body.urlParams || [];
    debits.set(id, {
      wallet: w, phone: c.phone, order: ctx.body.partnerReferenceNo, amount, title: ((ctx.body.additionalInfo || {}).order || {}).orderTitle,
      returnUrl: (urls.find((u) => u.type === 'PAY_RETURN') || {}).url, notifyUrl: (urls.find((u) => u.type === 'NOTIFICATION') || {}).url,
    });
    return resp(ctx, 200, '54', '00', 'Successful', {
      referenceNo: id, partnerReferenceNo: ctx.body.partnerReferenceNo, webRedirectUrl: `${cfg.SIM_BASE}${base}/pay/${id}`,
    });
  });

  sim.get(`${base}/pay/:id`, (ctx) => {
    const d = debits.get(ctx.params.id);
    if (!d) return page(w, 'Tidak ditemukan', '<div class="card">Transaksi tidak ditemukan.</div>');
    return page(w, `${cfg.providers[w].name} · Konfirmasi Pembayaran`, `
      <div class="card"><div class="muted">Bayar ke</div><div class="big">Rumaysho Academy</div><div class="muted">${d.title || d.order}</div>
      <p class="big">${rupiah(d.amount)}</p><div class="muted">Saldo ${cfg.providers[w].name}: ${rupiah(accounts[w][d.phone].balance)}</div></div>
      <form class="card" method="post">${hidden({})}<label>Masukkan PIN (demo: ${DEMO_PIN})</label>
      <input name="pin" type="password" inputmode="numeric" maxlength="6"><button>Bayar ${rupiah(d.amount)}</button></form>`);
  });
  sim.post(`${base}/pay/:id`, async (ctx) => {
    const d = debits.get(ctx.params.id);
    if (!d || ctx.body.pin !== DEMO_PIN) return page(w, 'Gagal', '<div class="card">PIN salah.</div>');
    accounts[w][d.phone].balance -= d.amount;
    debits.delete(ctx.params.id);
    await sendDebitNotify(d, ctx.params.id); // penyedia memberi tahu merchant (server-to-server)
    return ctx.redirect(d.returnUrl);
  });

  if (P.unbinding) {
    sim.post(base + P.unbinding, (ctx) => {
      const err = verifyTransactional(ctx, w, P.unbinding);
      if (err) return resp(ctx, 401, '09', '00', err);
      const t = String(ctx.headers['authorization-customer'] || '').replace(/^Bearer\s+/i, '');
      custTokens.delete(t);
      return resp(ctx, 200, '09', '00', 'Successful', { referenceNo: crypto.randomUUID() });
    });
  }
}

async function sendDebitNotify(d, referenceNo) {
  const url = new URL(d.notifyUrl);
  const body = {
    originalPartnerReferenceNo: d.order, originalReferenceNo: referenceNo, latestTransactionStatus: '00',
    transactionStatusDesc: 'SUCCESS', amount: { value: d.amount.toFixed(2), currency: 'IDR' }, finishedTime: sig.snapTimestamp(),
  };
  const ts = sig.snapTimestamp();
  // path relatif dari sisi merchant (tanpa prefiks /snap/<wallet>)
  const rel = url.pathname.replace(/^\/snap\/\w+/, '');
  await httpJson(d.notifyUrl, {
    headers: {
      'X-TIMESTAMP': ts, 'X-SIGNATURE': sig.signNotify(providerPrivateKey(), 'POST', rel, body, ts),
      'X-PARTNER-ID': cfg.providers[d.wallet].partnerId, 'X-EXTERNAL-ID': sig.externalId(), 'CHANNEL-ID': '95221',
    },
    body,
  });
}

// ======================= GoPay Tokenization =======================
const gp = '/mock/gopay';
function gopayAuthOk(ctx) {
  const expected = `Basic ${Buffer.from(`${cfg.providers.gopay.serverKey}:`).toString('base64')}`;
  return ctx.headers.authorization === expected;
}
sim.post(`${gp}/v2/pay/account`, (ctx) => {
  if (!gopayAuthOk(ctx)) return ctx.send(401, { status_code: '401', status_message: 'Unauthorized' });
  const id = crypto.randomUUID();
  const partner = ctx.body.gopay_partner || {};
  gopayAccounts.set(id, { status: 'PENDING', phone: null, redirect: partner.redirect_url, token: crypto.randomUUID() });
  return ctx.send(201, {
    status_code: '201', payment_type: 'gopay', account_id: id, account_status: 'PENDING',
    actions: [{ name: 'activation-deeplink', method: 'GET', url: `${cfg.SIM_BASE}${gp}/activate/${id}` }],
  });
});
sim.get(`${gp}/activate/:id`, (ctx) => page('gopay', 'GoPay · Sambungkan akun', `
  <div class="card"><div class="big">Rumaysho Academy</div><p class="muted">meminta izin menautkan GoPay untuk melihat saldo dan membayar.</p></div>
  <form class="card" method="post"><label>Nomor HP Gojek</label><input name="phone" value="${DEMO_PHONE}">
  <label>PIN GoPay (demo: ${DEMO_PIN})</label><input name="pin" type="password" inputmode="numeric" maxlength="6"><button>Sambungkan</button></form>`));
sim.post(`${gp}/activate/:id`, (ctx) => {
  const a = gopayAccounts.get(ctx.params.id);
  if (!a || ctx.body.pin !== DEMO_PIN || !accounts.gopay[ctx.body.phone]) return page('gopay', 'Gagal', '<div class="card">Nomor/PIN salah.</div>');
  a.status = 'ENABLED'; a.phone = ctx.body.phone;
  return ctx.redirect(a.redirect);
});
sim.get(`${gp}/v2/pay/account/:id`, (ctx) => {
  if (!gopayAuthOk(ctx)) return ctx.send(401, { status_message: 'Unauthorized' });
  const a = gopayAccounts.get(ctx.params.id);
  if (!a) return ctx.send(404, { status_code: '404', status_message: 'Account not found' });
  return {
    status_code: '200', payment_type: 'gopay', account_id: ctx.params.id, account_status: a.status,
    metadata: {
      phone_number: a.phone,
      payment_options: a.status === 'ENABLED' ? [
        { name: 'GOPAY_WALLET', active: true, balance: { value: accounts.gopay[a.phone].balance.toFixed(2), currency: 'IDR' }, metadata: {}, token: a.token },
        { name: 'PAY_LATER', active: false, balance: { value: '0.00', currency: 'IDR' }, metadata: {}, token: crypto.randomUUID() },
      ] : [],
    },
  };
});
sim.post(`${gp}/v2/pay/account/:id/unbind`, (ctx) => {
  const a = gopayAccounts.get(ctx.params.id);
  if (a) a.status = 'DISABLED';
  return { status_code: '204', account_status: 'DISABLED' };
});
const gopayCharges = new Map();
sim.post(`${gp}/v2/charge`, (ctx) => {
  if (!gopayAuthOk(ctx)) return ctx.send(401, { status_message: 'Unauthorized' });
  const g = ctx.body.gopay || {}; const a = gopayAccounts.get(g.account_id);
  const amount = Number(ctx.body.transaction_details.gross_amount);
  if (!a || a.status !== 'ENABLED' || g.payment_option_token !== a.token) return ctx.send(400, { status_code: '412', status_message: 'Invalid account/token' });
  if (accounts.gopay[a.phone].balance < amount) return ctx.send(400, { status_code: '412', status_message: 'Insufficient balance' });
  const id = crypto.randomUUID();
  gopayCharges.set(id, { order: ctx.body.transaction_details.order_id, amount, phone: a.phone, callback: g.callback_url, title: (ctx.body.item_details || [{}])[0].name });
  // Di atas batas tertentu GoPay meminta PIN; simulator selalu meminta PIN agar alurnya terlihat.
  return ctx.send(201, {
    status_code: '201', transaction_id: id, order_id: ctx.body.transaction_details.order_id, gross_amount: amount.toFixed(2),
    payment_type: 'gopay', transaction_status: 'pending',
    actions: [{ name: 'verification-link-url', method: 'GET', url: `${cfg.SIM_BASE}${gp}/verify/${id}` }],
  });
});
sim.get(`${gp}/verify/:id`, (ctx) => {
  const c = gopayCharges.get(ctx.params.id);
  if (!c) return page('gopay', 'Tidak ditemukan', '<div class="card">Transaksi tidak ditemukan.</div>');
  return page('gopay', 'GoPay · Konfirmasi Pembayaran', `<div class="card"><div class="muted">Bayar ke</div><div class="big">Rumaysho Academy</div>
    <div class="muted">${c.title || c.order}</div><p class="big">${rupiah(c.amount)}</p><div class="muted">Saldo GoPay: ${rupiah(accounts.gopay[c.phone].balance)}</div></div>
    <form class="card" method="post"><label>PIN GoPay (demo: ${DEMO_PIN})</label><input name="pin" type="password" inputmode="numeric" maxlength="6"><button>Bayar</button></form>`);
});
sim.post(`${gp}/verify/:id`, async (ctx) => {
  const c = gopayCharges.get(ctx.params.id);
  if (!c || ctx.body.pin !== DEMO_PIN) return page('gopay', 'Gagal', '<div class="card">PIN salah.</div>');
  accounts.gopay[c.phone].balance -= c.amount;
  gopayCharges.delete(ctx.params.id);
  const n = { transaction_id: ctx.params.id, order_id: c.order, status_code: '200', gross_amount: c.amount.toFixed(2), transaction_status: 'settlement', payment_type: 'gopay' };
  n.signature_key = crypto.createHash('sha512').update(`${n.order_id}${n.status_code}${n.gross_amount}${cfg.providers.gopay.serverKey}`).digest('hex');
  await httpJson(`${cfg.APP_PUBLIC_URL}/gopay/notify`, { body: n });
  return ctx.redirect(c.callback);
});

// ======================= Bank (SNAP VA) =======================
for (const b of ['bri', 'cimb']) {
  const P = cfg.providers[b].paths;
  sim.post(`/mock/${b}${P.tokenB2B}`, (ctx) => {
    if (!verifyB2BRequest(ctx)) return resp(ctx, 401, '73', '00', 'Unauthorized. Signature');
    const token = crypto.randomBytes(24).toString('base64url');
    b2bTokens.set(token, b);
    return resp(ctx, 200, '73', '00', 'Successful', { accessToken: token, tokenType: 'Bearer', expiresIn: '900' });
  });
  sim.post(`/mock/${b}${P.createVa}`, (ctx) => {
    const err = verifyTransactional(ctx, b, P.createVa);
    if (err) return resp(ctx, 401, '27', '00', err);
    const no = ctx.body.virtualAccountNo.replace(/\s/g, '');
    vaRegistry.set(no, { ...ctx.body, bank: b });
    return resp(ctx, 200, '27', '00', 'Successful', { virtualAccountData: { ...ctx.body, trxId: ctx.body.trxId } });
  });
}

// "Aplikasi m-banking" tiruan: nasabah memasukkan nomor VA lalu membayar.
// Simulator lalu bertindak sebagai bank yang memanggil API SNAP merchant.
sim.get('/mock/bank', (ctx) => page(ctx.query.bank || 'bca', 'Simulator m-Banking', `
  <form class="card" method="post" action="/mock/bank/pay">
  <label>Bank</label><select name="bank" style="width:100%;padding:12px;font-size:16px">
  ${['bca', 'bri', 'cimb'].map((b) => `<option value="${b}" ${ctx.query.bank === b ? 'selected' : ''}>${cfg.providers[b].name}</option>`).join('')}</select>
  <label>Nomor Virtual Account</label><input name="va" value="${ctx.query.va || ''}">
  <label>Nominal</label><input name="amount" value="${ctx.query.amount || ''}"><button>Bayar</button></form>`));

sim.post('/mock/bank/pay', async (ctx) => {
  const { bank, va, amount } = ctx.body;
  try {
    const result = await bankPaysVa(bank, va.replace(/\s/g, ''), Number(amount));
    return page(bank, 'Hasil Transfer', `<div class="card"><div class="big">${result.ok ? 'Berhasil' : 'Gagal'}</div><p class="muted">${result.message}</p></div>`);
  } catch (e) {
    return page(bank, 'Gagal', `<div class="card">${e.message}</div>`);
  }
});
sim.post('/mock/bank/pay.json', async (ctx) => bankPaysVa(ctx.body.bank, String(ctx.body.va).replace(/\s/g, ''), Number(ctx.body.amount)));

async function bankPaysVa(bank, vaNo, amount) {
  const p = cfg.providers[bank];
  const merchantBase = `${cfg.APP_PUBLIC_URL}/snap/${bank}`;
  // 1) bank minta token ke merchant (signature asimetris dengan kunci bank)
  const ts = sig.snapTimestamp();
  const tok = await httpJson(merchantBase + p.paths.tokenB2B, {
    headers: { 'X-TIMESTAMP': ts, 'X-CLIENT-KEY': p.clientKey, 'X-SIGNATURE': sig.signAccessToken(providerPrivateKey(), p.clientKey, ts) },
    body: { grantType: 'client_credentials' },
  });
  const token = tok.json.accessToken;
  if (!token) return { ok: false, message: `Token ditolak: ${tok.json.responseMessage}` };
  const prefix = bank === 'bca' ? '/openapi' : (bank === 'bri' ? '/snap' : '');
  const call = async (rel, body) => {
    const t = sig.snapTimestamp();
    return httpJson(merchantBase + rel, {
      headers: {
        Authorization: `Bearer ${token}`, 'X-TIMESTAMP': t, 'X-SIGNATURE': sig.signTransaction(p.clientSecret, 'POST', rel, token, body, t),
        'X-PARTNER-ID': cfg.VA_PREFIX[bank], 'X-EXTERNAL-ID': sig.externalId(), 'CHANNEL-ID': '95231',
      },
      body,
    });
  };
  const partnerServiceId = cfg.VA_PREFIX[bank].padStart(8, ' ');
  const customerNo = vaNo.slice(cfg.VA_PREFIX[bank].length);
  const ids = { partnerServiceId, customerNo, virtualAccountNo: partnerServiceId + customerNo };
  // 2) BCA: inquiry dulu (bill presentment). BRI/CIMB: VA sudah terdaftar via create-va.
  if (bank === 'bca') {
    const inq = await call(`${prefix}/v1.0/transfer-va/inquiry`, { ...ids, inquiryRequestId: crypto.randomUUID(), channelCode: 6011, trxDateInit: sig.snapTimestamp() });
    if (inq.json.responseCode !== '2002400') return { ok: false, message: `Inquiry: ${inq.json.responseMessage}` };
    amount = amount || Number(inq.json.virtualAccountData.totalAmount.value);
  } else {
    const reg = vaRegistry.get(vaNo);
    if (!reg) return { ok: false, message: 'Nomor VA tidak terdaftar di bank' };
    amount = amount || Number(reg.totalAmount.value);
  }
  const pay = await call(`${prefix}/v1.0/transfer-va/payment`, {
    ...ids, paymentRequestId: crypto.randomUUID(), channelCode: 6011, paidAmount: { value: amount.toFixed(2), currency: 'IDR' },
    totalAmount: { value: amount.toFixed(2), currency: 'IDR' }, trxDateTime: sig.snapTimestamp(),
  });
  const ok = pay.json.responseCode === '2002500';
  return { ok, message: ok ? `${rupiah(amount)} ke VA ${vaNo} berhasil. Merchant menerima notifikasi.` : `Ditolak merchant: ${pay.json.responseMessage}` };
}

// ======================= QRIS MPM dinamis (acquirer, SNAP) =======================
// String QRIS mengikuti EMVCo MPM: TLV (ID 2 digit, panjang 2 digit, nilai) dan CRC16-CCITT di tag 63.
const tlv = (id, v) => `${id}${String(v.length).padStart(2, '0')}${v}`;
function crc16(str) {
  let crc = 0xffff;
  for (const ch of Buffer.from(str, 'utf8')) {
    crc ^= ch << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
function buildQris({ amount, reference }) {
  const Q = cfg.QRIS;
  const body = tlv('00', '01') + tlv('01', '12') // 12 = QR dinamis (sekali pakai)
    + tlv('26', tlv('00', 'ID.CO.QRIS.WWW') + tlv('01', '936000000000000001') + tlv('02', Q.nmid) + tlv('03', 'UMI'))
    + tlv('51', tlv('00', 'ID.CO.QRIS.WWW') + tlv('02', Q.nmid) + tlv('03', 'UMI'))
    + tlv('52', Q.mcc) + tlv('53', '360') + tlv('54', String(amount)) + tlv('58', 'ID')
    + tlv('59', Q.merchantName.slice(0, 25)) + tlv('60', Q.merchantCity.slice(0, 15)) + tlv('61', '16111')
    + tlv('62', tlv('01', reference.slice(0, 25)) + tlv('07', Q.terminalId)) + '6304';
  return body + crc16(body);
}
function parseQris(s) {
  const out = {};
  for (let i = 0; i < s.length;) { const id = s.slice(i, i + 2); const n = Number(s.slice(i + 2, i + 4)); out[id] = s.slice(i + 4, i + 4 + n); i += 4 + n; }
  return out;
}
const qrRegistry = new Map(); // qrContent -> { partnerReferenceNo, amount, referenceNo, notifyUrl, exp, paid }
{
  const P = cfg.providers.qris.paths; const base = '/mock/qris';
  sim.post(base + P.tokenB2B, (ctx) => {
    if (!verifyB2BRequest(ctx)) return resp(ctx, 401, '73', '00', 'Unauthorized. Signature');
    const token = crypto.randomBytes(24).toString('base64url');
    b2bTokens.set(token, 'qris');
    return resp(ctx, 200, '73', '00', 'Successful', { accessToken: token, tokenType: 'Bearer', expiresIn: '900' });
  });
  sim.post(base + P.generate, (ctx) => {
    const err = verifyTransactional(ctx, 'qris', P.generate);
    if (err) return resp(ctx, 401, '47', '00', err);
    const amount = Math.round(Number(ctx.body.amount.value));
    const referenceNo = 'QR' + Date.now() + crypto.randomInt(100, 999);
    const qrContent = buildQris({ amount, reference: ctx.body.partnerReferenceNo });
    qrRegistry.set(qrContent, { partnerReferenceNo: ctx.body.partnerReferenceNo, amount, referenceNo, paid: false,
      exp: Date.parse(ctx.body.validityPeriod) || Date.now() + 900_000, notifyUrl: `${cfg.APP_PUBLIC_URL}/snap/qris/v1.0/qr/qr-mpm-notify` });
    return resp(ctx, 200, '47', '00', 'Successful', { referenceNo, partnerReferenceNo: ctx.body.partnerReferenceNo, qrContent, merchantName: cfg.QRIS.merchantName });
  });
  sim.post(base + P.query, (ctx) => {
    const err = verifyTransactional(ctx, 'qris', P.query);
    if (err) return resp(ctx, 401, '51', '00', err);
    const q = [...qrRegistry.values()].find((x) => x.partnerReferenceNo === ctx.body.originalPartnerReferenceNo);
    if (!q) return resp(ctx, 404, '51', '01', 'Transaction Not Found');
    return resp(ctx, 200, '51', '00', 'Successful', { originalReferenceNo: q.referenceNo, originalPartnerReferenceNo: q.partnerReferenceNo,
      serviceCode: '47', latestTransactionStatus: q.paid ? '00' : '03', transactionStatusDesc: q.paid ? 'Success' : 'Pending', amount: { value: q.amount.toFixed(2), currency: 'IDR' } });
  });
}

// "Aplikasi pembayar" tiruan: pengguna memindai QRIS dari aplikasi bank/e-wallet lain lalu membayar.
const ISSUERS = ['DANA', 'OVO', 'GoPay', 'ShopeePay', 'LinkAja', 'BCA mobile', 'BRImo', 'Livin\' by Mandiri', 'OCTO Mobile'];
sim.get('/mock/qris/pay', (ctx) => {
  const qr = String(ctx.query.qr || '');
  const q = qrRegistry.get(qr);
  if (!q) return page('qris', 'Scan QRIS', '<div class="card">QR tidak dikenal atau sudah kedaluwarsa.</div>');
  const t = parseQris(qr);
  return page('qris', 'Scan QRIS', `<div class="card"><div class="muted">Bayar ke</div><div class="big">${t['59']}</div>
    <div class="muted">${t['60']} · NMID ${cfg.QRIS.nmid}</div><p class="big">${rupiah(t['54'])}</p>
    <div class="muted">QR dinamis, nominal terkunci. CRC ${t['63']} ${t['63'] === crc16(qr.slice(0, -4)) ? 'valid' : 'TIDAK valid'}</div></div>
    <form class="card" method="post" action="/mock/qris/pay">${hidden({ qr })}
    <label>Bayar dengan aplikasi</label><select name="issuer" style="width:100%;padding:12px;font-size:16px">${ISSUERS.map((i) => `<option>${i}</option>`).join('')}</select>
    <label>PIN (demo: ${DEMO_PIN})</label><input name="pin" type="password" inputmode="numeric" maxlength="6"><button>Bayar</button></form>`);
});
sim.post('/mock/qris/pay', async (ctx) => {
  const r = await qrisPay(ctx.body.qr, ctx.body.issuer, ctx.body.pin);
  return page('qris', r.ok ? 'Pembayaran QRIS berhasil' : 'Gagal', `<div class="card"><div class="big">${r.ok ? 'Berhasil' : 'Gagal'}</div><p class="muted">${r.message}</p></div>`);
});
sim.post('/mock/qris/pay.json', async (ctx) => qrisPay(ctx.body.qr, ctx.body.issuer || 'DANA', ctx.body.pin || DEMO_PIN));

async function qrisPay(qr, issuer, pin) {
  const q = qrRegistry.get(qr);
  if (!q) return { ok: false, message: 'QR tidak dikenal' };
  if (pin !== DEMO_PIN) return { ok: false, message: 'PIN salah' };
  if (q.paid) return { ok: false, message: 'QR sudah dibayar' };
  if (Date.now() > q.exp) return { ok: false, message: 'QR kedaluwarsa' };
  q.paid = true;
  // acquirer -> merchant: qr-mpm-notify, ditandatangani kunci privat acquirer
  const rel = '/v1.0/qr/qr-mpm-notify';
  const body = {
    originalReferenceNo: q.referenceNo, originalPartnerReferenceNo: q.partnerReferenceNo, latestTransactionStatus: '00',
    transactionStatusDesc: 'Success', amount: { value: q.amount.toFixed(2), currency: 'IDR' },
    additionalInfo: { issuerName: issuer, rrn: String(crypto.randomInt(1e11, 1e12 - 1)), paidTime: sig.snapTimestamp() },
  };
  const ts = sig.snapTimestamp();
  const r = await httpJson(q.notifyUrl, {
    headers: { 'X-TIMESTAMP': ts, 'X-SIGNATURE': sig.signNotify(providerPrivateKey(), 'POST', rel, body, ts),
      'X-PARTNER-ID': cfg.providers.qris.partnerId, 'X-EXTERNAL-ID': sig.externalId(), 'CHANNEL-ID': '95221' },
    body,
  });
  const ok = r.json.responseCode === '2005200';
  return { ok, message: ok ? `${rupiah(q.amount)} dibayar dari ${issuer}. Merchant menerima notifikasi QRIS.` : `Ditolak merchant: ${r.json.responseMessage}` };
}

sim.get('/mock', () => page('dana', 'Simulator Penyedia Pembayaran', `<div class="card">
  <p>Akun demo: <b>${DEMO_PHONE}</b>, PIN <b>${DEMO_PIN}</b></p>
  <p>Saldo saat ini: DANA ${rupiah(accounts.dana[DEMO_PHONE].balance)} · OVO ${rupiah(accounts.ovo[DEMO_PHONE].balance)} · GoPay ${rupiah(accounts.gopay[DEMO_PHONE].balance)}</p>
  <p><a href="/mock/bank">Simulator m-Banking (bayar VA)</a></p></div>`));

module.exports = sim;
