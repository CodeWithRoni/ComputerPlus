// Steadfast and Pathao against stand-ins at :2528 (STEADFAST_API_BASE and PATHAO_API_BASE in run.sh).
import { createServer } from 'node:http';

const base = 'http://127.0.0.1:3001';
const check = (label, condition, detail = '') => {
  console.log((condition ? 'PASS ' : 'FAIL ') + label + (detail ? ' — ' + detail : ''));
  if (!condition) process.exitCode = 1;
};
async function api(action, payload = {}, token) {
  const res = await fetch(base + '/api', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify({ action, payload }) });
  const body = await res.json();
  if (!body.ok) throw new Error(body.error);
  return body.data;
}
const fails = async (label, promise, pattern) => { try { await promise; check(label, false, 'no error'); } catch (e) { check(label, pattern.test(e.message), e.message); } };

const seen = { steadfast: [], pathao: [], tokens: 0 };
let pathaoStatus = 'In_Transit';
const fake = createServer(async (req, res) => {
  let raw = ''; for await (const chunk of req) raw += chunk;
  const body = raw ? JSON.parse(raw) : {};
  const url = new URL(req.url, 'http://x');
  const send = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
  if (url.pathname.startsWith('/sf/')) {
    if (req.headers['api-key'] !== 'sf-key' || req.headers['secret-key'] !== 'sf-secret') return send(401, { status: 401, message: 'Unauthorized' });
    if (url.pathname === '/sf/get_balance') return send(200, { status: 200, current_balance: 1500 });
    if (url.pathname === '/sf/create_order') {
      seen.steadfast.push(body);
      if (body.recipient_phone === '01999999999') return send(422, { status: 400, errors: { recipient_phone: ['The recipient phone is not valid.'] } });
      return send(200, { status: 200, consignment: { consignment_id: 9000 + seen.steadfast.length, invoice: body.invoice, tracking_code: 'SF' + body.invoice.slice(-6), status: 'in_review' } });
    }
    const st = /^\/sf\/status_by_cid\/(\d+)$/.exec(url.pathname);
    if (st) return send(200, { status: 200, delivery_status: 'hold' });
  }
  if (url.pathname === '/pa/aladdin/api/v1/issue-token') {
    seen.tokens++;
    const ok = body.client_id === 'pa-id' && body.client_secret === 'pa-secret' && body.grant_type === 'password' && body.username === 'shop@example.com' && body.password === 'pa-pass';
    return ok ? send(200, { token_type: 'Bearer', expires_in: 432000, access_token: 'pa-token', refresh_token: 'pa-refresh' }) : send(401, { message: 'Unauthorized' });
  }
  if (url.pathname.startsWith('/pa/')) {
    if (req.headers.authorization !== 'Bearer pa-token') return send(401, { message: 'Unauthenticated.' });
    if (url.pathname === '/pa/aladdin/api/v1/stores') return send(200, { code: 200, data: { data: [{ store_id: 77, store_name: 'Mirpur shop' }] } });
    if (url.pathname === '/pa/aladdin/api/v1/orders') {
      seen.pathao.push(body);
      return send(200, { code: 200, message: 'Order Created Successfully', data: { consignment_id: 'DL1222', merchant_order_id: body.merchant_order_id, order_status: 'Pending', delivery_fee: 60 } });
    }
    if (url.pathname === '/pa/aladdin/api/v1/orders/DL1222/info') return send(200, { code: 200, data: { consignment_id: 'DL1222', order_status: pathaoStatus, order_status_slug: pathaoStatus } });
  }
  send(404, { message: 'Not found' });
});
await new Promise((resolve) => fake.listen(2528, '127.0.0.1', resolve));

const A = (await api('admin.sign_in', { login: 'admin', password: 'secret-pass' })).access_token;
const product = (await api('shop.catalog')).products.find((p) => p.in_stock);
let n = 0;
const order = (phone = '01712345678') => api('shop.order.create', { name: 'Sumi Akter', phone, address: 'House 9, Road 4, Uttara, Dhaka', area: 'inside',
  payment: 'cod', client_ref: `courier-ref-${String(++n).padStart(4, '0')}`, items: [{ product_id: product.id, qty: 1 }] });
const track = (no, phone = '01712345678') => api('shop.order.track', { order_no: no, phone });

check('no courier connected at first', (await api('admin.courier.available', {}, A)).length === 0);
const first = await order();
await fails('booking refused before setup', api('admin.courier.book', { order_no: first.order_no, courier: 'steadfast', cod_amount: 0 }, A), /not connected/);
await fails('Steadfast needs both keys', api('admin.couriers.save', { steadfast: { enabled: true, api_key: 'sf-key' } }, A), /API key and secret key/);
await api('admin.couriers.save', { steadfast: { enabled: true, api_key: 'sf-key', secret_key: 'sf-secret' }, pathao: { enabled: false } }, A);
const view = await api('admin.couriers.get', {}, A);
check('keys are never sent back; webhook token made', !JSON.stringify(view).includes('sf-secret') && !JSON.stringify(view).includes('sf-key')
  && view.steadfast.has_api_key && view.steadfast.webhook_token.length > 20 && view.steadfast.webhook_url === base + '/courier/steadfast/webhook');
check('Steadfast connection check shows the balance', (await api('admin.couriers.test', { courier: 'steadfast' }, A)).balance === 1500);

const total = Number((await track(first.order_no)).total);
const booked = await api('admin.courier.book', { order_no: first.order_no, courier: 'steadfast', cod_amount: total, note: 'Call first' }, A);
const sent = seen.steadfast.at(-1);
check('Steadfast gets the order, phone, address and COD', sent.invoice === first.order_no && sent.recipient_phone === '01712345678' && sent.cod_amount === total
  && sent.note === 'Call first' && sent.item_description.includes(product.name), JSON.stringify(sent));
check('consignment and tracking saved', booked.courier === 'Steadfast' && booked.consignment_id === '9001' && booked.tracking.startsWith('SF') && booked.status === 'Dispatched');
check('order moved to shipped', (await track(first.order_no)).status === 'shipped');
await fails('cannot book twice', api('admin.courier.book', { order_no: first.order_no, courier: 'steadfast', cod_amount: 0 }, A), /Already booked/);
await fails('COD cannot exceed the total', api('admin.courier.book', { order_no: (await order()).order_no, courier: 'steadfast', cod_amount: total + 1 }, A), /COD amount/);
const refreshed = await api('admin.courier.refresh', { order_no: first.order_no }, A);
check('status check asks Steadfast', refreshed.courier_status === 'hold' && refreshed.status === 'Dispatched');

const hook = (token, data) => fetch(base + '/courier/steadfast/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(data) });
check('webhook with a wrong token is refused', (await hook('wrong-token', { consignment_id: 9001, status: 'delivered' })).status === 401 && (await track(first.order_no)).status === 'shipped');
const res = await hook(view.steadfast.webhook_token, { consignment_id: 9001, invoice: first.order_no, status: 'delivered', cod_amount: total });
check('webhook "delivered" marks the order delivered', res.status === 200 && (await track(first.order_no)).status === 'delivered');
check('shipment shows delivered', (await api('admin.commerce.shipment', { order_no: first.order_no }, A)).status === 'Delivered');

const bad = await order('01999999999');
await fails('courier error is shown in words', api('admin.courier.book', { order_no: bad.order_no, courier: 'steadfast', cod_amount: 0 }, A), /recipient phone is not valid/);
check('failed booking leaves the order as it was', (await track(bad.order_no, '01999999999')).status === 'new' && !(await api('admin.commerce.shipment', { order_no: bad.order_no }, A)));

await fails('Pathao needs all login details', api('admin.couriers.save', { steadfast: { enabled: true }, pathao: { enabled: true, client_id: 'pa-id' } }, A), /Pathao/);
await api('admin.couriers.save', { steadfast: { enabled: true }, pathao: { enabled: false, sandbox: true, client_id: 'pa-id', client_secret: 'pa-secret', username: 'shop@example.com', password: 'pa-pass' } }, A);
const { stores } = await api('admin.couriers.test', { courier: 'pathao' }, A);
check('Pathao login works and lists pickup stores', stores.length === 1 && stores[0].store_id === '77');
await api('admin.couriers.save', { steadfast: { enabled: true }, pathao: { enabled: true, sandbox: true, client_id: 'pa-id', username: 'shop@example.com', store_id: '77', weight: 1 } }, A);
check('both couriers available; Steadfast keys kept', (await api('admin.courier.available', {}, A)).map((c) => c.id).join() === 'steadfast,pathao'
  && (await api('admin.couriers.test', { courier: 'steadfast' }, A)).balance === 1500);
const second = await order();
const paBooked = await api('admin.courier.book', { order_no: second.order_no, courier: 'pathao', cod_amount: 1234.6, weight: 2 }, A);
const paSent = seen.pathao.at(-1);
check('Pathao gets store, order, whole-taka COD and weight', paSent.store_id === 77 && paSent.merchant_order_id === second.order_no && paSent.amount_to_collect === 1235
  && paSent.item_weight === 2 && paSent.delivery_type === 48 && paSent.recipient_phone === '01712345678', JSON.stringify(paSent));
check('Pathao consignment saved', paBooked.courier === 'Pathao' && paBooked.consignment_id === 'DL1222');
check('token is reused, not asked for on every call', seen.tokens === 1, String(seen.tokens));
let pa = await api('admin.courier.refresh', { order_no: second.order_no }, A);
check('Pathao in transit stays dispatched', pa.status === 'Dispatched' && pa.courier_status === 'In_Transit' && (await track(second.order_no)).status === 'shipped');
pathaoStatus = 'Delivered';
pa = await api('admin.courier.refresh', { order_no: second.order_no }, A);
check('Pathao delivered marks the order delivered', pa.status === 'Delivered' && (await track(second.order_no)).status === 'delivered');

await api('admin.couriers.save', { steadfast: { enabled: false }, pathao: { enabled: false } }, A);
fake.close();
