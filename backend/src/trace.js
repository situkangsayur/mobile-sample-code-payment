// Jejak panggilan API ke/dari penyedia (hanya untuk demo/pengembangan).
// Aplikasi contoh menampilkannya di panel "Log API" agar alur tiap penyedia terlihat.
'use strict';
const MAX = 300;
const entries = [];
let seq = 0;

function providerOf(url) {
  const cfg = require('./config');
  for (const p of Object.values(cfg.providers)) if (p.baseUrl && url.startsWith(p.baseUrl)) return p.code;
  const m = url.match(/\/(?:snap|mock)\/(\w+)\//);
  if (m) return m[1];
  if (url.includes('/gopay/')) return 'gopay';
  return 'other';
}

function push(e) {
  entries.push({ id: ++seq, at: new Date().toISOString(), ...e });
  if (entries.length > MAX) entries.shift();
}

function list({ provider, since = 0, limit = 50 } = {}) {
  return entries.filter((e) => e.id > since && (!provider || e.provider === provider)).slice(-limit);
}

module.exports = { push, list, providerOf };
