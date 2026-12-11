// Menjalankan backend aplikasi (APP_PORT) dan, bila MOCK_MODE=true, simulator penyedia (SIM_PORT).
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');

// Buat pasangan kunci RSA demo bila belum ada. Di produksi: kunci merchant dibuat sekali,
// public key diunggah ke portal penyedia; public key penyedia diunduh dari portal mereka.
function ensureKeys() {
  fs.mkdirSync(cfg.KEY_DIR, { recursive: true });
  for (const who of ['merchant', 'provider']) {
    const priv = path.join(cfg.KEY_DIR, `${who}_private.pem`);
    if (fs.existsSync(priv)) continue;
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    fs.writeFileSync(priv, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
    fs.writeFileSync(path.join(cfg.KEY_DIR, `${who}_public.pem`), publicKey.export({ type: 'spki', format: 'pem' }));
    console.log(`[keys] kunci ${who} dibuat di ${cfg.KEY_DIR}`);
  }
}

if (cfg.MOCK_MODE) ensureKeys();
require('./app').server.listen(cfg.APP_PORT, '0.0.0.0', () => console.log(`[app] backend Rumaysho Pay di http://0.0.0.0:${cfg.APP_PORT}`));
if (cfg.MOCK_MODE) {
  require('./simulator').server.listen(cfg.SIM_PORT, '0.0.0.0', () => console.log(`[sim] simulator penyedia di http://0.0.0.0:${cfg.SIM_PORT}/mock`));
}
