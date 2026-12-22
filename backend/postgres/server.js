// Computer Plus on a VPS: serves the built storefront and admin (dist/), the JSON API at /api and images at /media.
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createHandler } from '../../supabase/functions/geargrid-api/handler.js';
import { readMedia } from '../../supabase/functions/geargrid-api/media.js';
import { createAuth } from './auth.js';
import { pool, query } from './db.js';
import { storeData, placed } from './store.js';
import { createNotifier } from './notify.js';
import { messagingConfig, messagingView, saveMessaging, testMessaging } from './messaging.js';
import { availableCouriers, bookParcel, courierView, pathaoStores, refreshParcel, saveCouriers, steadfastBalance, steadfastWebhook, syncParcels } from './couriers.js';
import { abandonPayment, confirmPayment, onlinePayment, saveSslcommerz, sslcommerzView, startPayment } from './payments.js';
import { workspace, publishedContent, publishedList } from './workspace.js';
import { askQuestion, feedbackAdmin, productFeedback, saveReview } from './feedback.js';
import { commerceAdmin } from './commerce.js';
import { consoleData } from './console.js';
import { robots, sitemap, storePage } from './seo.js';

const env = process.env;
if (!env.DATABASE_URL || !env.STORE_URL) {
  console.error('Set DATABASE_URL and STORE_URL (see deploy/computerplus.env.example).');
  process.exit(1);
}
const port = Number(env.PORT || 3001);
const storeUrl = new URL(env.STORE_URL);
const origin = storeUrl.origin;
const trustProxy = env.TRUST_PROXY === '1';
const config = { ...env, STORE_URL: storeUrl.href, ALLOWED_ORIGIN: origin, GEARGRID_AUTH_CONFIG_TOKEN: '' };
const auth = createAuth(config);
const notifier = createNotifier(config);
// Order messages go out after the answer, so checkout and the admin panel never wait for them.
async function storeWithMessages(action, payload, customerId) {
  const result = await storeData(action, payload, customerId);
  // An order paid online is announced once the payment is confirmed (see /pay/sslcommerz below).
  if (action === 'place_order' && payload.payment === 'online') return result;
  if (result?.[placed]) setImmediate(() => notifier.orderStep(result.order_no, action === 'place_order' ? 'new' : result.status));
  return result;
}
// Courier updates move the order along the same way the admin panel does, so the customer gets their SMS/email.
const setOrderStatus = (order_no, status) => storeWithMessages('update_order_status', { order_no, status });
const handle = createHandler(config, storeWithMessages, auth, consoleData, async (file) => {
  const { type, bytes } = await readMedia(file);
  const id = randomUUID();
  await query(pool, 'insert into media (id, content_type, content) values ($1, $2, $3)', [id, type, Buffer.from(bytes)]);
  return { url: new URL('/media/' + id, origin).href };
}, {
  workspace, publishedContent, publishedList, commerceAdmin,
  couriers: {
    view: () => courierView(config), save: (payload) => saveCouriers(payload, config), available: availableCouriers,
    test: (payload) => (payload.courier === 'pathao' ? pathaoStores(config).then((stores) => ({ stores })) : steadfastBalance(config)),
    book: (payload) => bookParcel(payload, config, setOrderStatus), refresh: (payload) => refreshParcel(payload.order_no, config, setOrderStatus),
  },
  payments: { online: onlinePayment, start: (payload) => startPayment(payload, config), view: sslcommerzView, save: saveSslcommerz },
  messaging: { view: () => messagingView(config), save: (payload) => saveMessaging(payload, config), test: (payload) => testMessaging(payload, config) },
  feedback: { product: productFeedback, review: saveReview, ask: askQuestion, admin: feedbackAdmin },
});

// Sign-in, registration and email-link attempts: 30 per address per 15 minutes.
const attempts = new Map();
const windowMs = 15 * 60 * 1000;
setInterval(() => {
  for (const [key, value] of attempts) if (value.until <= Date.now()) attempts.delete(key);
}, windowMs).unref();

function clientAddress(req) {
  // Behind nginx every connection comes from 127.0.0.1; nginx passes the visitor's address in X-Real-IP.
  const forwarded = trustProxy && req.headers['x-real-ip'];
  return typeof forwarded === 'string' && forwarded.length <= 45 ? forwarded : req.socket.remoteAddress;
}

function rateLimited(address, limit = 30) {
  let entry = attempts.get(address);
  if (!entry || entry.until <= Date.now()) {
    if (attempts.size >= 10000 && !entry) return true;
    entry = { count: 0, until: Date.now() + windowMs };
    attempts.set(address, entry);
  }
  return ++entry.count > limit;
}

function failure(res, status, error) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': origin, Vary: 'Origin' });
  res.end(JSON.stringify({ ok: false, error }));
}

const staticTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};
const pageHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
};

async function staticFile(req, res, path) {
  if (!['GET', 'HEAD'].includes(req.method)) return false;
  const file = path === '/admin' ? 'admin.html' : path.slice(1);
  const extension = extname(file);
  if (!Object.hasOwn(staticTypes, extension) || !/^(?:assets\/)?[a-z0-9_.-]+$/i.test(file) || file.includes('..')) return false;
  const url = new URL('../../dist/' + file, import.meta.url);
  const info = await stat(url).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!info?.isFile()) return false;
  res.writeHead(200, {
    ...pageHeaders,
    'Content-Type': staticTypes[extension], 'Content-Length': info.size,
    'Cache-Control': file.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  if (req.method === 'HEAD') res.end();
  else await pipeline(createReadStream(url), res);
  return true;
}

const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    const media = /^\/media\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/.exec(path);
    if (media && ['GET', 'HEAD'].includes(req.method)) {
      const [file] = await query(pool, 'select content_type, content from media where id = $1', [media[1]]);
      if (!file) return failure(res, 404, 'Image not found');
      res.writeHead(200, { 'Content-Type': file.content_type, 'Content-Length': file.content.length,
        'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
      return res.end(req.method === 'HEAD' ? undefined : file.content);
    }
    // SSLCommerz sends the customer back here (a form POST from its payment page) and calls /ipn from its
    // servers. Every payment is checked with SSLCommerz's validation API before the order is marked paid.
    const pay = /^\/pay\/sslcommerz\/(success|fail|cancel|ipn)$/.exec(path);
    if (pay) {
      if (req.method !== 'POST') { res.writeHead(303, { Location: '/' }); return res.end(); }
      // The IPN comes from SSLCommerz's own servers, so only customers' returns are limited.
      if (pay[1] !== 'ipn' && rateLimited('pay:' + clientAddress(req), 60)) return failure(res, 429, 'Too many requests');
      const chunks = [];
      let length = 0;
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        length += chunk.length;
        if (length > 64 * 1024) return failure(res, 413, 'Request is too large');
        chunks.push(chunk);
      }
      const fields = Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString('utf8')));
      const step = pay[1];
      let order_no = null, outcome = step === 'cancel' ? 'cancelled' : 'failed';
      if (step === 'success' || step === 'ipn' || fields.status === 'VALID') {
        const result = await confirmPayment(fields, config);
        order_no = result.order_no;
        if (result.paid) outcome = 'paid';
        if (result.newlyPaid) setImmediate(() => notifier.orderStep(result.order_no, 'new'));
      }
      if (outcome !== 'paid' && step !== 'ipn') order_no = await abandonPayment(fields, step) || order_no;
      if (step === 'ipn') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end(outcome === 'paid' ? 'OK' : 'NOT VALID'); }
      res.writeHead(303, { Location: order_no ? `/done/${encodeURIComponent(order_no)}?payment=${outcome}` : '/' });
      return res.end();
    }
    if (path === '/courier/steadfast/webhook' && req.method === 'POST') {
      const chunks = [];
      let length = 0;
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        length += chunk.length;
        if (length > 64 * 1024) return failure(res, 413, 'Request is too large');
        chunks.push(chunk);
      }
      let body = {};
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { return failure(res, 400, 'Invalid JSON'); }
      const { status } = await steadfastWebhook(req.headers.authorization, body, setOrderStatus);
      res.writeHead(status, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(status === 200 ? { status: 'success', message: 'Webhook received successfully.' } : { status: 'error', message: 'Unauthorized' }));
    }
    // The admin panel lives at /admin; old /admin.html links (bookmarks, emails) move there.
    if ((path === '/admin.html' || path === '/admin/') && ['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(301, { Location: '/admin' + new URL(req.url, 'http://localhost').search, 'Cache-Control': 'public, max-age=86400' });
      return res.end();
    }
    if (path === '/health' && req.method === 'GET') {
      const [settings] = await query(pool, 'select singleton from store_settings where singleton = 1');
      if (!settings) return failure(res, 503, 'Database initialization required');
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end('{"ok":true}');
    }
    if (path !== '/api') {
      if (!['GET', 'HEAD'].includes(req.method)) return failure(res, 404, 'Not found');
      if (path === '/robots.txt' || path === '/sitemap.xml') {
        const body = path === '/robots.txt' ? robots(origin) : await sitemap(origin);
        res.writeHead(200, { 'Content-Type': path === '/robots.txt' ? 'text/plain; charset=utf-8' : 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
        return res.end(req.method === 'HEAD' ? undefined : body);
      }
      if (await staticFile(req, res, path)) return;
      // A missing file is a 404; every other address is a store page (the app decides what it shows).
      if (Object.hasOwn(staticTypes, extname(path)) && !path.startsWith('/p/')) return failure(res, 404, 'Not found');
      const page = await storePage(path, new URL(req.url, 'http://localhost').search, origin);
      res.writeHead(page.status, { ...pageHeaders, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      return res.end(req.method === 'HEAD' ? undefined : page.html);
    }
    if (req.headers.origin && req.headers.origin !== origin) return failure(res, 403, 'Origin not allowed');
    const options = { method: req.method, headers: req.headers };
    if (req.method === 'POST') {
      const multipart = req.headers['content-type']?.startsWith('multipart/form-data');
      const max = multipart ? 3 * 1024 * 1024 + 16384 : 128 * 1024;
      if (Number(req.headers['content-length']) > max) return failure(res, 413, 'Request is too large');
      const chunks = [];
      let length = 0;
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        length += chunk.length;
        if (length > max) {
          res.setHeader('Connection', 'close');
          return failure(res, 413, 'Request is too large');
        }
        chunks.push(chunk);
      }
      options.body = Buffer.concat(chunks);
      if (!multipart) {
        let action;
        try { action = JSON.parse(options.body).action; }
        catch { return failure(res, 400, 'Invalid request'); }
        if (['admin.sign_in', 'customer.sign_in', 'customer.register', 'customer.forgot', 'customer.callback', 'customer.update'].includes(action)
          && rateLimited(clientAddress(req))) return failure(res, 429, 'Too many attempts. Try again shortly.');
        // Reviews and questions have their own allowance, so they never lock anyone out of signing in.
        if (action === 'shop.payment.start' && rateLimited('paystart:' + clientAddress(req)))
          return failure(res, 429, 'Too many attempts. Try again shortly.');
        if (['customer.review.save', 'customer.question.ask'].includes(action) && rateLimited('feedback:' + clientAddress(req)))
          return failure(res, 429, 'Too many submissions. Try again shortly.');
      }
    }
    const response = await handle(new Request('http://localhost/api', options));
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) await pipeline(Readable.fromWeb(response.body), res);
    else res.end();
  } catch (error) {
    if (res.destroyed) return;
    console.error(error.code || error.message);
    if (!res.headersSent) failure(res, 503, 'The store service is temporarily unavailable');
    else res.destroy();
  }
});

// Parcels on the way: ask the couriers for news every 30 minutes.
setInterval(() => syncParcels(config, setOrderStatus), 30 * 60 * 1000).unref();

server.listen(port, env.HOST || '127.0.0.1', () => {
  console.log(`Computer Plus listening on ${env.HOST || '127.0.0.1'}:${port} for ${origin}`);
  messagingConfig(config).then(({ email, sms, source }) => {
    console.log(`Email ${email ? 'on' : 'off'}, SMS ${sms ? 'on' : 'off'} (settings from ${source === 'panel' ? 'the admin panel' : 'the env file'})`);
    if (!email) console.log('Store email is off: new customer accounts are ready without email confirmation.');
  }).catch((error) => console.error('Could not read email and SMS settings:', error.message));
});

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    server.close(() => pool.end().finally(() => process.exit(0)));
    setTimeout(() => process.exit(0), 10000).unref();
  });
}
