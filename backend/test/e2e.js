// Uji ujung-ke-ujung terhadap backend + simulator (jalankan `npm start` dulu di terminal lain).
// Meniru apa yang dilakukan aplikasi mobile: tautkan wallet, baca saldo, bayar, dan bayar VA.
'use strict';
const assert = require('assert');
const APP = process.env.APP || 'http://127.0.0.1:8787';
const SCHEME = 'rumayshoacademy://payment';

async function api(method, path, body) {
  const r = await fetch(APP + path, { method, headers: { 'Content-Type': 'application/json', 'X-User-Id': 'u-test' }, body: body && JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(`${method} ${path}: ${JSON.stringify(j)}`);
  return j;
}

// Mengisi form halaman simulator seperti pengguna di WebView, mengembalikan URL deep link akhir.
async function submitForm(pageUrl, fields) {
  const html = await (await fetch(pageUrl)).text();
  const action = (html.match(/<form[^>]*action="([^"]+)"/) || [])[1];
  const hidden = Object.fromEntries([...html.matchAll(/type="hidden" name="(\w+)" value="([^"]*)"/g)].map((m) => [m[1], m[2].replace(/&quot;/g, '"')]));
  const target = action ? new URL(action, pageUrl).href : pageUrl;
  const r = await fetch(target, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ...hidden, ...fields }) });
  return r.headers.get('location');
}

(async () => {
  for (const w of ['dana', 'ovo', 'gopay']) {
    const start = await api('POST', `/api/wallets/${w}/link`, { phone: '081234567890' });
    const back = await submitForm(start.redirectUrl, { phone: '081234567890', pin: '123456' });
    assert(back.startsWith(`${SCHEME}/wallet-linked`), `${w}: redirect balik salah: ${back}`);
    const q = new URL(back.replace(SCHEME, 'http://x')).searchParams;
    const linked = await api('POST', `/api/wallets/${w}/link/complete`, { authCode: q.get('authCode'), state: q.get('state') });
    assert.equal(linked.linked, true);
    console.log(`✓ ${w} tertaut, saldo Rp${linked.balance}`);

    const order = await api('POST', '/api/checkout', { courseId: 'C-ADAB-03', method: w });
    assert.equal(order.status, 'PENDING', JSON.stringify(order));
    const fin = await submitForm(order.redirectUrl, { pin: '123456' });
    assert(fin.startsWith(`${SCHEME}/finish`), fin);
    const after = await api('GET', `/api/orders/${order.id}`);
    assert.equal(after.status, 'PAID');
    const w2 = await api('GET', `/api/wallets/${w}`);
    assert.equal(w2.balance, linked.balance - 35000);
    console.log(`✓ ${w} bayar Rp35.000 -> LUNAS, saldo kini Rp${w2.balance}`);
  }

  for (const b of ['bca', 'bri', 'cimb']) {
    const order = await api('POST', '/api/checkout', { courseId: 'C-FIQIH-02', method: `va_${b}` });
    assert.equal(order.status, 'PENDING', JSON.stringify(order));
    const r = await (await fetch('http://127.0.0.1:9797/mock/bank/pay.json', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bank: b, va: order.va.number, amount: 75000 }) })).json();
    assert(r.ok, JSON.stringify(r));
    assert.equal((await api('GET', `/api/orders/${order.id}`)).status, 'PAID');
    console.log(`✓ VA ${b} ${order.va.number} dibayar -> LUNAS`);
  }

  const qo = await api('POST', '/api/checkout', { courseId: 'C-ADAB-03', method: 'qris' });
  assert.equal(qo.status, 'PENDING', JSON.stringify(qo));
  assert(qo.qris.content.startsWith('000201010212'), qo.qris.content);
  const qp = await (await fetch('http://127.0.0.1:9797/mock/qris/pay.json', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ qr: qo.qris.content, issuer: 'ShopeePay' }) })).json();
  assert(qp.ok, JSON.stringify(qp));
  assert.equal((await api('GET', `/api/orders/${qo.id}`)).status, 'PAID');
  console.log(`✓ QRIS ${qo.id} dipindai ShopeePay -> LUNAS`);

  const wrong = await api('POST', '/api/checkout', { courseId: 'C-FIQIH-02', method: 'va_bca' });
  const r = await (await fetch('http://127.0.0.1:9797/mock/bank/pay.json', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bank: 'bca', va: wrong.va.number, amount: 1000 }) })).json();
  assert(!r.ok); console.log('✓ VA BCA nominal salah ditolak:', r.message);

  for (const w of ['dana', 'ovo', 'gopay']) await api('DELETE', `/api/wallets/${w}`);
  console.log('✓ semua wallet dilepas. SELESAI');
})().catch((e) => { console.error('✗', e.message); process.exit(1); });
