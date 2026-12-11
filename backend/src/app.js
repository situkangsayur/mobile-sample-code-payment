// API backend Rumaysho Academy:
//  /api/*   dipanggil aplikasi Android/Flutter (tidak pernah memegang kunci/secret penyedia)
//  /snap/*  dipanggil penyedia (bank & wallet): token B2B, inquiry/payment VA, notifikasi debit
//  /gopay/* notifikasi GoPay Tokenization
'use strict';
const crypto = require('crypto');
const cfg = require('./config');
const store = require('./store');
const sig = require('./snap/signature');
const wallet = require('./services/wallet');
const bank = require('./services/bank');
const qris = require('./services/qris');
const { createServer } = require('./http');

const app = createServer('app');
const METHODS = [...wallet.WALLETS, ...bank.BANKS.map((b) => `va_${b}`), 'qris'];

// Demo: identitas pengguna dari header. Di produksi ambil dari sesi/JWT login aplikasi.
const userOf = (ctx) => ctx.headers['x-user-id'] || 'u-demo';

// ---------------- API untuk aplikasi ----------------
app.get('/api/debug/trace', (ctx) => require('./trace').list({ provider: ctx.query.provider, since: Number(ctx.query.since || 0), limit: Number(ctx.query.limit || 50) }));
app.get('/api/health', () => ({ ok: true, mock: cfg.MOCK_MODE }));
app.get('/api/courses', () => store.courses);
app.get('/api/payment-methods', () => METHODS.map((m) => ({ code: m, name: m.startsWith('va_') ? `VA ${cfg.providers[m.slice(3)].name}` : cfg.providers[m].name, type: m.startsWith('va_') ? 'VA' : (m === 'qris' ? 'QRIS' : 'WALLET') })));

app.get('/api/wallets', (ctx) => wallet.listWallets(userOf(ctx)));
app.get('/api/wallets/:p', (ctx) => wallet.summary(userOf(ctx), mustWallet(ctx.params.p)));
app.post('/api/wallets/:p/link', (ctx) => wallet.startLinking(userOf(ctx), mustWallet(ctx.params.p), ctx.body.phone));
app.post('/api/wallets/:p/link/complete', (ctx) => wallet.completeLinking(userOf(ctx), mustWallet(ctx.params.p), ctx.body));
app.del('/api/wallets/:p', async (ctx) => { await wallet.unlink(userOf(ctx), mustWallet(ctx.params.p)); return { linked: false }; });

app.post('/api/checkout', async (ctx) => {
  const userId = userOf(ctx);
  const course = store.courses.find((c) => c.id === ctx.body.courseId);
  if (!course) throw wallet.httpError(404, 'Kelas tidak ditemukan');
  const method = ctx.body.method;
  if (!METHODS.includes(method)) throw wallet.httpError(400, `Metode tidak didukung: ${method}`);
  const order = {
    id: store.nextOrderId(), userId, courseId: course.id, title: course.title, amount: course.price,
    method, status: 'PENDING', createdAt: new Date().toISOString(),
  };
  store.db.orders[order.id] = order;
  try {
    if (method.startsWith('va_')) {
      const va = await bank.createVa(method.slice(3), order, ctx.body.customerName || 'Santri Rumaysho');
      order.va = { bank: cfg.providers[va.bank].name, number: va.displayNo, expiredDate: va.expiredDate };
    } else if (method === 'qris') {
      const q = await qris.createQris(order);
      order.qris = { content: q.content, referenceNo: q.referenceNo, expiredDate: q.expiredDate, merchantName: cfg.QRIS.merchantName, nmid: cfg.QRIS.nmid };
    } else {
      const r = await wallet.pay(userId, method, order);
      order.redirectUrl = r.redirectUrl;
      if (r.settled) markPaid(order.id, 'gopay-instant');
    }
  } catch (e) {
    order.status = 'FAILED'; order.error = e.message;
  }
  store.save();
  return order;
});

app.get('/api/orders', (ctx) => Object.values(store.db.orders).filter((o) => o.userId === userOf(ctx)).reverse());
app.get('/api/orders/:id', (ctx) => {
  const o = store.db.orders[ctx.params.id];
  if (!o || o.userId !== userOf(ctx)) throw wallet.httpError(404, 'Pesanan tidak ditemukan');
  return o;
});

function mustWallet(p) {
  if (!wallet.WALLETS.includes(p)) throw wallet.httpError(404, `Wallet tidak dikenal: ${p}`);
  return p;
}

function markPaid(orderId, source) {
  const o = store.db.orders[orderId];
  if (!o || o.status === 'PAID') return o; // idempoten: notifikasi bisa dikirim ulang
  o.status = 'PAID'; o.paidAt = new Date().toISOString(); o.paidVia = source;
  store.save();
  console.log(`[app] pesanan ${orderId} LUNAS via ${source}`);
  return o;
}

// ---------------- Endpoint SNAP sisi merchant (dipanggil bank/wallet) ----------------
const issuedTokens = new Map(); // token -> { provider, exp }

function snapResp(ctx, httpStatus, service, caseCode, message, extra = {}) {
  ctx.send(httpStatus, { responseCode: `${httpStatus}${service}${caseCode}`, responseMessage: message, ...extra });
}

// Bank meminta token ke merchant (BCA memakai prefiks /openapi).
for (const b of bank.BANKS) {
  const p = cfg.providers[b];
  app.post(`/snap/${b}${p.paths.tokenB2B}`, (ctx) => {
    const ts = ctx.headers['x-timestamp']; const key = ctx.headers['x-client-key'];
    const ok = key === p.clientKey && sig.verifyAccessToken(p.providerPublicKey(), key, ts, ctx.headers['x-signature']);
    if (!ok) return snapResp(ctx, 401, '73', '00', 'Unauthorized. Signature');
    const token = crypto.randomBytes(24).toString('base64url');
    issuedTokens.set(token, { provider: b, exp: Date.now() + 900_000 });
    return snapResp(ctx, 200, '73', '00', 'Successful', { accessToken: token, tokenType: 'Bearer', expiresIn: '900' });
  });
}

// Verifikasi Authorization + X-SIGNATURE simetris untuk panggilan dari bank.
function verifyBankCall(ctx, b, service) {
  const p = cfg.providers[b];
  const token = String(ctx.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const t = issuedTokens.get(token);
  if (!t || t.provider !== b || t.exp < Date.now()) { snapResp(ctx, 401, service, '01', 'Invalid Token (B2B)'); return false; }
  const ok = sig.verifyTransaction(p.clientSecret, 'POST', ctx.path.replace(`/snap/${b}`, ''), token, ctx.raw, ctx.headers['x-timestamp'], ctx.headers['x-signature']);
  if (!ok) { snapResp(ctx, 401, service, '00', 'Unauthorized. Signature'); return false; }
  return true;
}

function vaData(va, extra = {}) {
  return {
    partnerServiceId: va.partnerServiceId, customerNo: va.customerNo, virtualAccountNo: va.virtualAccountNo,
    virtualAccountName: va.name, totalAmount: { value: va.amount.toFixed(2), currency: 'IDR' }, ...extra,
  };
}

// BCA -> merchant: inquiry tagihan
app.post('/snap/bca/openapi/v1.0/transfer-va/inquiry', (ctx) => {
  if (!verifyBankCall(ctx, 'bca', '24')) return;
  const va = bank.findVa(ctx.body.virtualAccountNo);
  if (!va) return snapResp(ctx, 404, '24', '12', 'Invalid Bill/Virtual Account');
  if (va.paid) return snapResp(ctx, 404, '24', '14', 'Paid Bill');
  return snapResp(ctx, 200, '24', '00', 'Successful', {
    virtualAccountData: vaData(va, { inquiryStatus: '00', inquiryReason: { english: 'Success', indonesia: 'Sukses' }, inquiryRequestId: ctx.body.inquiryRequestId, billDetails: [] }),
  });
});

// Bank -> merchant: pembayaran VA (BCA: payment flag; BRI/CIMB: notifikasi)
for (const b of bank.BANKS) {
  const prefix = b === 'bca' ? '/openapi' : (b === 'bri' ? '/snap' : '');
  app.post(`/snap/${b}${prefix}/v1.0/transfer-va/payment`, (ctx) => {
    if (!verifyBankCall(ctx, b, '25')) return;
    const va = bank.findVa(ctx.body.virtualAccountNo);
    if (!va) return snapResp(ctx, 404, '25', '12', 'Invalid Bill/Virtual Account');
    const paidAmount = Number((ctx.body.paidAmount || ctx.body.totalAmount || {}).value);
    if (paidAmount !== va.amount) return snapResp(ctx, 404, '25', '13', 'Invalid Amount');
    va.paid = true; va.paymentRequestId = ctx.body.paymentRequestId;
    markPaid(va.orderId, `VA ${cfg.providers[b].name}`);
    return snapResp(ctx, 200, '25', '00', 'Successful', {
      virtualAccountData: vaData(va, { paymentFlagStatus: '00', paymentFlagReason: { english: 'Success', indonesia: 'Sukses' }, paymentRequestId: ctx.body.paymentRequestId, paidAmount: ctx.body.paidAmount }),
    });
  });
}

// Wallet -> merchant: notifikasi hasil direct debit (signature asimetris dari penyedia)
for (const w of ['dana', 'ovo']) {
  app.post(`/snap/${w}/v1.0/debit/notify`, (ctx) => {
    const p = cfg.providers[w];
    const ok = sig.verifyNotify(p.providerPublicKey(), 'POST', ctx.path.replace(`/snap/${w}`, ''), ctx.raw, ctx.headers['x-timestamp'], ctx.headers['x-signature']);
    if (!ok) return snapResp(ctx, 401, '56', '00', 'Unauthorized. Signature');
    const o = store.db.orders[ctx.body.originalPartnerReferenceNo];
    if (!o) return snapResp(ctx, 404, '56', '01', 'Transaction Not Found');
    if (Number(ctx.body.amount.value) !== o.amount) return snapResp(ctx, 400, '56', '01', 'Invalid Amount');
    if (ctx.body.latestTransactionStatus === '00') markPaid(o.id, p.name);
    else { o.status = 'FAILED'; store.save(); }
    return snapResp(ctx, 200, '56', '00', 'Successful');
  });
}

// Acquirer QRIS -> merchant: notifikasi pembayaran QR (signature asimetris dari acquirer)
app.post('/snap/qris/v1.0/qr/qr-mpm-notify', (ctx) => {
  const p = cfg.providers.qris;
  const ok = sig.verifyNotify(p.providerPublicKey(), 'POST', ctx.path.replace('/snap/qris', ''), ctx.raw, ctx.headers['x-timestamp'], ctx.headers['x-signature']);
  if (!ok) return snapResp(ctx, 401, '52', '00', 'Unauthorized. Signature');
  const o = store.db.orders[ctx.body.originalPartnerReferenceNo];
  if (!o || o.method !== 'qris') return snapResp(ctx, 404, '52', '01', 'Transaction Not Found');
  if (Number(ctx.body.amount.value) !== o.amount) return snapResp(ctx, 400, '52', '01', 'Invalid Amount');
  if (ctx.body.latestTransactionStatus === '00') {
    const issuer = (ctx.body.additionalInfo || {}).issuerName;
    o.qris.issuer = issuer;
    markPaid(o.id, issuer ? `QRIS (${issuer})` : 'QRIS');
  } else { o.status = 'FAILED'; store.save(); }
  return snapResp(ctx, 200, '52', '00', 'Successful');
});

// GoPay Tokenization -> merchant: HTTP notification. signature_key = SHA512(order_id+status_code+gross_amount+ServerKey)
app.post('/gopay/notify', (ctx) => {
  const b = ctx.body; const key = cfg.providers.gopay.serverKey;
  const expected = crypto.createHash('sha512').update(`${b.order_id}${b.status_code}${b.gross_amount}${key}`).digest('hex');
  if (!sig.safeEqual(expected, b.signature_key)) return ctx.send(401, { error: 'signature tidak valid' });
  const o = store.db.orders[b.order_id];
  if (o && ['settlement', 'capture'].includes(b.transaction_status) && Number(b.gross_amount) === o.amount) markPaid(o.id, 'GoPay');
  else if (o && ['deny', 'cancel', 'expire'].includes(b.transaction_status)) { o.status = 'FAILED'; store.save(); }
  return { ok: true };
});

module.exports = app;
