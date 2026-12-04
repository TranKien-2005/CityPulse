import express from 'express';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.js';
import { createApi } from './http.js';

const dev = process.argv.includes('--dev');
const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? 4173);
const loopback = ['127.0.0.1', '::1', 'localhost'].includes(host);
const origin = process.env.CITYPULSE_ORIGIN;
const demo = loopback && !origin && process.env.CITYPULSE_DEMO !== '0' && !process.env.STAFF_PASSWORD;
const seed = process.env.CITYPULSE_SEED ? process.env.CITYPULSE_SEED === '1' : demo;
const secure = process.env.CITYPULSE_SECURE_COOKIE === '1';
const staff = process.env.STAFF_PASSWORD ? {
  username: process.env.STAFF_USER ?? 'vanhanh', password: process.env.STAFF_PASSWORD,
} : demo ? { username: 'vanhanh', password: 'CityPulseDemo!' } : null;

if (process.env.STAFF_PASSWORD && process.env.STAFF_PASSWORD.length < 12) {
  throw new Error('STAFF_PASSWORD needs at least 12 characters.');
}

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
if (!dev && !existsSync(new URL('../dist/index.html', import.meta.url))) {
  throw new Error('Chạy npm run build trước khi khởi động.');
}

const store = openStore(process.env.CITYPULSE_DB ?? fileURLToPath(new URL('../data/citypulse.sqlite', import.meta.url)), { seed });
const app = express();
app.disable('x-powered-by');
app.use('/api', createApi(store, { staff, demo, secure, origin }));

if (dev) {
  const { createServer } = await import('vite');
  const vite = await createServer({ server: { middlewareMode: true } });
  app.use(vite.middlewares);
} else {
  app.use(express.static(dist, { setHeaders: (res, path) => {
    if (path.endsWith('sw.js') || path.endsWith('index.html')) res.set('Cache-Control', 'no-cache');
  } }));
  app.get('/{*route}', (req, res, next) => {
    if (!req.accepts('html') || /\.[^/]+$/.test(req.path)) return next();
    res.sendFile('index.html', { root: dist, headers: { 'Cache-Control': 'no-cache' } });
  });
}

const server = app.listen(port, host, () => {
  console.log(`CityPulse · http://${host.includes(':') ? `[${host}]` : host}:${server.address().port}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    server.close(() => { store.close(); process.exit(0); });
    server.closeAllConnections();
  });
}
