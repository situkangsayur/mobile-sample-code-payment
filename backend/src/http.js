// Router HTTP minimal tanpa dependensi (Node >= 18).
'use strict';
const http = require('http');

function createServer(name) {
  const routes = [];
  const add = (method, pattern, handler) => {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/\//g, '\\/').replace(/\./g, '\\.').replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    routes.push({ method, re, keys, handler });
  };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://local');
    const raw = await new Promise((resolve) => { let d = ''; req.on('data', (c) => { d += c; }); req.on('end', () => resolve(d)); });
    let body = {};
    const ctype = req.headers['content-type'] || '';
    if (raw && ctype.includes('application/json')) { try { body = JSON.parse(raw); } catch { body = {}; } }
    else if (raw && ctype.includes('application/x-www-form-urlencoded')) body = Object.fromEntries(new URLSearchParams(raw));
    const ctx = { req, res, url, query: Object.fromEntries(url.searchParams), body, raw, path: url.pathname, headers: req.headers };
    const send = (status, payload, headers = {}) => {
      if (name === 'app' && /^\/(snap|gopay)\//.test(url.pathname)) {
        require('./trace').push({ dir: 'in', provider: require('./trace').providerOf(url.pathname), method: req.method, path: url.pathname, status, code: (payload && (payload.responseCode || '')) || '', message: (payload && (payload.responseMessage || '')) || '' });
      }
      const isStr = typeof payload === 'string';
      res.writeHead(status, { 'Content-Type': isStr ? 'text/html; charset=utf-8' : 'application/json', ...headers });
      res.end(isStr ? payload : JSON.stringify(payload));
    };
    ctx.send = send;
    ctx.redirect = (location) => { res.writeHead(302, { Location: location }); res.end(); };
    for (const r of routes) {
      if (r.method !== req.method) continue;
      const m = url.pathname.match(r.re);
      if (!m) continue;
      ctx.params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      try {
        const out = await r.handler(ctx);
        if (out !== undefined && !res.headersSent) send(200, out);
      } catch (e) {
        console.error(`[${name}] ${req.method} ${url.pathname}:`, e.message);
        if (!res.headersSent) send(e.status || 500, { error: e.message, snap: e.snap });
      }
      return;
    }
    send(404, { error: `Tidak ditemukan: ${req.method} ${url.pathname}` });
  });
  return { server, get: (p, h) => add('GET', p, h), post: (p, h) => add('POST', p, h), del: (p, h) => add('DELETE', p, h) };
}

module.exports = { createServer };
