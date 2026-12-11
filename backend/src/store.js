// Penyimpanan sederhana berbasis berkas JSON untuk demo.
// Di produksi ganti dengan PostgreSQL; token wallet WAJIB dienkripsi (KMS/Vault),
// jangan pernah dikirim ke aplikasi mobile.
'use strict';
const fs = require('fs');
const path = require('path');
const { ROOT } = require('./config');

const FILE = path.join(ROOT, 'data', 'store.json');
let db = { orders: {}, wallets: {}, vas: {}, seq: 1 };

function load() {
  if (fs.existsSync(FILE)) db = JSON.parse(fs.readFileSync(FILE, 'utf8'));
}
function save() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(db, null, 2));
}
load();

const courses = [
  { id: 'C-AQIDAH-01', title: 'Kitab Tauhid: Kajian Dasar Aqidah', price: 49000, lessons: 12 },
  { id: 'C-FIQIH-02', title: 'Fiqih Shalat dan Thaharah', price: 75000, lessons: 18 },
  { id: 'C-ADAB-03', title: 'Adab Penuntut Ilmu', price: 35000, lessons: 8 },
  { id: 'C-SIRAH-04', title: 'Sirah Nabawiyah (Kelas Lengkap)', price: 150000, lessons: 30 },
];

module.exports = {
  courses,
  get db() { return db; },
  save,
  nextOrderId() {
    const n = db.seq++;
    save();
    return `RA${new Date().toISOString().slice(0, 10).replace(/-/g, '')}${String(n).padStart(6, '0')}`;
  },
  walletKey: (userId, provider) => `${userId}:${provider}`,
};
