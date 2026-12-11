// Virtual Account BI SNAP untuk BCA, BRI, CIMB Niaga.
// Dua pola yang dipakai bank:
//  1) BCA (bill presentment): merchant TIDAK membuat VA lewat API. Nomor VA = company code + nomor
//     pelanggan; saat nasabah membayar, BCA memanggil API merchant: /transfer-va/inquiry lalu
//     /transfer-va/payment. Merchant bertindak sebagai server SNAP.
//  2) BRI & CIMB Niaga: merchant membuat VA lewat /transfer-va/create-va, lalu bank mengirim
//     notifikasi pembayaran ke merchant (/transfer-va/payment atau notify).
'use strict';
const cfg = require('../config');
const store = require('../store');
const sig = require('../snap/signature');
const { clientFor } = require('../snap/client');

const BANKS = ['bca', 'bri', 'cimb'];

function pad(n, len) { return String(n).padStart(len, '0'); }

async function createVa(bank, order, customerName) {
  const p = cfg.providers[bank];
  const partnerServiceId = cfg.VA_PREFIX[bank].padStart(8, ' '); // SNAP: 8 karakter, rata kanan
  const customerNo = pad(Math.floor(Math.random() * 1e10), 10);
  const virtualAccountNo = `${partnerServiceId}${customerNo}`;
  const expiredDate = sig.snapTimestamp(new Date(Date.now() + 24 * 3600 * 1000));
  const va = {
    bank, orderId: order.id, partnerServiceId, customerNo, virtualAccountNo,
    displayNo: virtualAccountNo.trim(), name: customerName, amount: order.amount, expiredDate, paid: false,
  };

  if (bank !== 'bca') {
    const res = await clientFor(p).call('createVa', {
      partnerServiceId,
      customerNo,
      virtualAccountNo,
      virtualAccountName: customerName,
      trxId: order.id,
      totalAmount: { value: order.amount.toFixed(2), currency: 'IDR' },
      virtualAccountTrxType: 'C', // closed amount: nominal harus tepat
      expiredDate,
      additionalInfo: { description: order.title.slice(0, 40) },
    });
    va.providerRef = res.virtualAccountData && res.virtualAccountData.trxId;
  }
  store.db.vas[va.displayNo] = va;
  store.save();
  return va;
}

function findVa(virtualAccountNo) {
  return store.db.vas[String(virtualAccountNo || '').replace(/\s/g, '')];
}

module.exports = { BANKS, createVa, findVa };
