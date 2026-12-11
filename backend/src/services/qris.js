// QRIS MPM dinamis lewat BI SNAP.
// 1) Backend meminta acquirer membuat QR untuk satu pesanan (qr-mpm-generate), nominal terkunci.
// 2) Aplikasi menampilkan QR. Pembeli memindai dengan aplikasi bank atau e-wallet apa pun (DANA, OVO,
//    GoPay, ShopeePay, BCA mobile, BRImo, dan lain-lain), karena QRIS interoperabel.
// 3) Acquirer mengirim qr-mpm-notify ke backend (tanda tangan asimetris), backend menandai lunas.
//    Bila notifikasi terlambat, backend bisa memanggil qr-mpm-query.
'use strict';
const cfg = require('../config');
const store = require('../store');
const sig = require('../snap/signature');
const { clientFor } = require('../snap/client');

async function createQris(order) {
  const p = cfg.providers.qris;
  const validityPeriod = sig.snapTimestamp(new Date(Date.now() + cfg.QRIS.validityMinutes * 60 * 1000));
  const res = await clientFor(p).call('generate', {
    partnerReferenceNo: order.id,
    amount: { value: order.amount.toFixed(2), currency: 'IDR' },
    merchantId: p.merchantId,
    terminalId: cfg.QRIS.terminalId,
    validityPeriod,
    additionalInfo: { description: order.title.slice(0, 40) },
  });
  if (res.responseCode !== '2004700') throw new Error(`QRIS: ${res.responseMessage}`);
  const q = { orderId: order.id, referenceNo: res.referenceNo, content: res.qrContent, amount: order.amount, expiredDate: validityPeriod, paid: false };
  store.db.qris = store.db.qris || {};
  store.db.qris[order.id] = q;
  store.save();
  return q;
}

/** Cek status ke acquirer (dipakai bila notifikasi belum datang). */
async function queryQris(orderId) {
  const q = store.db.qris && store.db.qris[orderId];
  if (!q) return null;
  return clientFor(cfg.providers.qris).call('query', {
    originalPartnerReferenceNo: orderId, originalReferenceNo: q.referenceNo, serviceCode: '47',
    merchantId: cfg.providers.qris.merchantId,
  });
}

module.exports = { createQris, queryQris };
