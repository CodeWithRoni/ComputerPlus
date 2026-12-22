// SSLCommerz online payment against a stand-in SSLCommerz at :2527 (SSLCOMMERZ_API_BASE in run.sh).
// The store must only mark an order paid after the validation API confirms the transaction and amount.
import { createServer } from 'node:http';
import { chromium } from '@playwright/test';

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

// Stand-in SSLCommerz: session API, a payment page that posts back like the real one, and validation.
const sessions = new Map();
const gateway = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/gwprocess/v4/api.php') {
    let body = ''; for await (const chunk of req) body += chunk;
    const form = Object.fromEntries(new URLSearchParams(body));
    sessions.set(form.tran_id, form);
    const ok = form.store_id === 'testbox' && form.store_passwd === 'qwerty';
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify(ok ? { status: 'SUCCESS', sessionkey: 'S' + form.tran_id, GatewayPageURL: `http://127.0.0.1:2527/page/${form.tran_id}` }
      : { status: 'FAILED', failedreason: 'Store Credential Error Or Store is De-active' }));
  }
  const page = /^\/page\/(.+)$/.exec(url.pathname);
  if (page) {
    const form = sessions.get(page[1]);
    res.setHeader('Content-Type', 'text/html');
    return res.end(`<h1>Test gateway</h1><p>Amount ${form.total_amount}</p>
      <form method="post" action="${form.success_url}"><input type="hidden" name="tran_id" value="${form.tran_id}"><input type="hidden" name="val_id" value="good-${form.tran_id}"><input type="hidden" name="status" value="VALID"><button>Pay</button></form>
      <form method="post" action="${form.cancel_url}"><input type="hidden" name="tran_id" value="${form.tran_id}"><button>Cancel</button></form>`);
  }
  if (url.pathname === '/validator/api/validationserverAPI.php') {
    const val = url.searchParams.get('val_id') || '';
    const [kind, ...rest] = val.split('-');
    const tran = rest.join('-');
    const form = sessions.get(tran);
    res.setHeader('Content-Type', 'application/json');
    if (!form || !['good', 'cheap', 'risky'].includes(kind) || url.searchParams.get('store_passwd') !== 'qwerty') return res.end(JSON.stringify({ status: 'INVALID_TRANSACTION' }));
    const amount = kind === 'cheap' ? (Number(form.total_amount) - 1).toFixed(2) : form.total_amount;
    return res.end(JSON.stringify({ status: 'VALID', tran_id: tran, val_id: val, amount, currency: 'BDT', currency_type: 'BDT', currency_amount: amount,
      card_type: 'BKASH-BKash', bank_tran_id: 'B' + tran, risk_level: kind === 'risky' ? '1' : '0', risk_title: kind === 'risky' ? 'Risky' : 'Safe' }));
  }
  res.statusCode = 404; res.end();
});
await new Promise((resolve) => gateway.listen(2527, '127.0.0.1', resolve));

const A = (await api('admin.sign_in', { login: 'admin', password: 'secret-pass' })).access_token;
check('online payment is off until set up', (await api('shop.catalog')).shop.online === false);
await fails('online order refused while off', api('shop.order.create', { name: 'Rafi', phone: '01712345678', address: 'House 1, Road 2, Dhaka', payment: 'online', client_ref: 'pay-ref-0000', items: [{ product_id: 'x', qty: 1 }] }), /payment method/);
await fails('turning on needs the store details', api('admin.payments.sslcommerz.save', { enabled: true, store_id: 'testbox' }, A), /store ID and store password/);
await api('admin.payments.sslcommerz.save', { enabled: true, sandbox: true, store_id: 'testbox', store_password: 'qwerty' }, A);
const view = await api('admin.payments.sslcommerz.get', {}, A);
check('store password is never sent back', view.has_password && !JSON.stringify(view).includes('qwerty') && view.store_id === 'testbox');
await api('admin.payments.sslcommerz.save', { enabled: true, sandbox: true, store_id: 'testbox', store_password: '' }, A);
check('blank password keeps the saved one; storefront offers online payment', (await api('shop.catalog')).shop.online === true);

const catalog = await api('shop.catalog');
const product = catalog.products.find((p) => p.in_stock);
let refNo = 1;
const order = () => api('shop.order.create', { name: 'Rafi Ahmed', phone: '01712345678', address: 'House 1, Road 2, Dhaka', area: 'inside',
  payment: 'online', client_ref: `pay-ref-${String(refNo++).padStart(4, '0')}`, items: [{ product_id: product.id, qty: 1 }] });
const post = (step, fields) => fetch(`${base}/pay/sslcommerz/${step}`, { method: 'POST', redirect: 'manual',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields) });
const track = (no) => api('shop.order.track', { order_no: no, phone: '01712345678' });

const first = await order();
const saved = await api('shop.order.track', { order_no: first.order_no, phone: '01712345678' });
check('online order saved unpaid', saved.payment === 'online' && saved.payment_status === 'pending', JSON.stringify(saved));
await fails('paying needs the order phone', api('shop.payment.start', { order_no: first.order_no, phone: '01800000000' }), /not found/);
const start = await api('shop.payment.start', { order_no: first.order_no, phone: '01712345678' });
const tran = `${first.order_no}-1`;
const sent = sessions.get(tran);
check('session opened for the order total, with return addresses', start.url.endsWith('/page/' + tran) && sent.total_amount === Number(first.total).toFixed(2)
  && sent.currency === 'BDT' && sent.success_url === base + '/pay/sslcommerz/success' && sent.ipn_url === base + '/pay/sslcommerz/ipn', JSON.stringify(sent));

let res = await post('success', { tran_id: tran, status: 'VALID' });
check('a "success" without a validation ID is not paid', res.headers.get('location') === `/done/${first.order_no}?payment=failed` && (await track(first.order_no)).payment_status !== 'paid');
res = await post('success', { tran_id: tran, val_id: 'cheap-' + tran, status: 'VALID' });
check('a payment for less than the total is not paid', res.headers.get('location').endsWith('payment=failed') && (await track(first.order_no)).payment_status !== 'paid');
res = await post('success', { tran_id: tran, val_id: 'forged-' + tran, status: 'VALID' });
check('a payment SSLCommerz does not know is not paid', (await track(first.order_no)).payment_status !== 'paid');
const second = await api('shop.payment.start', { order_no: first.order_no, phone: '01712345678' });
const tran2 = `${first.order_no}-2`;
res = await post('ipn', { tran_id: tran2, val_id: 'good-' + tran2, status: 'VALID' });
check('IPN with a valid payment marks the order paid', (await res.text()) === 'OK' && (await track(first.order_no)).payment_status === 'paid' && second.url.endsWith(tran2));
res = await post('success', { tran_id: tran2, val_id: 'good-' + tran2, status: 'VALID' });
check('customer return after the IPN goes to the paid page', res.status === 303 && res.headers.get('location') === `/done/${first.order_no}?payment=paid`);
await fails('a paid order cannot be paid again', api('shop.payment.start', { order_no: first.order_no, phone: '01712345678' }), /already paid/);
const attempts = await api('admin.commerce.payments', { order_no: first.order_no }, A);
check('admin sees each attempt', attempts.length === 2 && attempts[1].status === 'paid' && attempts[1].card_type === 'BKASH-BKash' && attempts[0].status === 'failed', JSON.stringify(attempts.map((a) => a.status)));

const cancelled = await order();
await api('shop.payment.start', { order_no: cancelled.order_no, phone: '01712345678' });
res = await post('cancel', { tran_id: `${cancelled.order_no}-1` });
check('cancel at the gateway leaves the order unpaid', res.headers.get('location') === `/done/${cancelled.order_no}?payment=cancelled` && (await track(cancelled.order_no)).payment_status === 'cancelled');
const risky = await order();
await api('shop.payment.start', { order_no: risky.order_no, phone: '01712345678' });
await post('success', { tran_id: `${risky.order_no}-1`, val_id: `risky-${risky.order_no}-1` });
check('a risky payment is paid but flagged for the admin', (await api('admin.commerce.payments', { order_no: risky.order_no }, A))[0].risk === true);

await api('admin.payments.sslcommerz.save', { enabled: true, sandbox: true, store_id: 'wrongbox', store_password: '' }, A);
const wrong = await order();
await fails('wrong store details: a clear message, order kept', api('shop.payment.start', { order_no: wrong.order_no, phone: '01712345678' }), /could not be started/);
await api('admin.payments.sslcommerz.save', { enabled: true, sandbox: true, store_id: 'testbox', store_password: '' }, A);

// The whole journey in a browser: checkout → gateway page → back to the store.
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const shopper = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
shopper.on('pageerror', (error) => errors.push(error.message));
await shopper.goto(base + '/p/' + product.id);
await shopper.getByRole('button', { name: 'Buy now' }).click();
await shopper.waitForURL(/\/cart/);
await shopper.getByRole('button', { name: 'Checkout' }).click();
await shopper.getByLabel('Your name').fill('Rafi Ahmed');
await shopper.getByLabel('Mobile number').fill('01712345678');
await shopper.getByLabel('Full address').fill('House 1, Road 2, Dhaka');
await shopper.getByText('Pay online').click();
await shopper.getByRole('button', { name: /Place order and pay/ }).click();
await shopper.getByRole('heading', { name: 'Test gateway' }).waitFor({ timeout: 15000 });
await shopper.getByRole('button', { name: 'Cancel' }).click();
await shopper.getByRole('heading', { name: /not paid yet/ }).waitFor({ timeout: 15000 });
check('cancelled in the browser: order saved, try again offered', await shopper.getByRole('button', { name: 'Try the payment again' }).isVisible());
await shopper.getByRole('button', { name: 'Try the payment again' }).click();
await shopper.getByRole('heading', { name: 'Test gateway' }).waitFor({ timeout: 15000 });
await shopper.getByRole('button', { name: 'Pay' }).click();
await shopper.getByRole('heading', { name: 'Payment received. Thank you!' }).waitFor({ timeout: 15000 });
const no = shopper.url().match(/\/done\/([^?]+)/)[1];
check('paid in the browser: thank-you page, order paid', (await track(decodeURIComponent(no))).payment_status === 'paid');
await shopper.goto(`${base}/track?no=${no}&phone=01712345678`);
await shopper.getByText('Paid online').waitFor();
check('tracking shows "Paid online", no pay button', !(await shopper.getByRole('button', { name: 'Pay now' }).count()) && !errors.length, errors.join('; '));
await browser.close();

await api('admin.payments.sslcommerz.save', { enabled: false, sandbox: true, store_id: 'testbox', store_password: '' }, A);
check('turned off again', (await api('shop.catalog')).shop.online === false);
gateway.close();
