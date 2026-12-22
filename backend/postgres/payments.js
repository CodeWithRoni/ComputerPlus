// Online payment with SSLCommerz (cards, bKash, Nagad, Rocket, internet banking).
//
// 1. The customer places an order with payment "online"; it is saved unpaid, like any other order.
// 2. shop.payment.start opens an SSLCommerz session for the order's total and returns the payment page.
// 3. SSLCommerz sends the customer back to /pay/sslcommerz/{success,fail,cancel} and also calls
//    /pay/sslcommerz/ipn from its own servers. Nothing it sends is trusted: the payment is checked with
//    SSLCommerz's validation API (status, transaction, amount, currency) before the order is marked paid.
//
// The store ID and password are set by the main administrator (Settings → Payment Gateways) and kept in
// private_settings; the password is never sent back to the browser.
import { pool, query, transaction } from './db.js';

const LIVE = 'https://securepay.sslcommerz.com';
const SANDBOX = 'https://sandbox.sslcommerz.com';
let cached = null;

async function savedSettings() {
  const [row] = await query(pool, "select value from private_settings where name = 'sslcommerz'");
  return row?.value || {};
}

export async function sslcommerzConfig() {
  if (cached) return cached;
  const saved = await savedSettings();
  cached = saved.enabled && saved.store_id && saved.store_password ? saved : null;
  return cached;
}

/** What the storefront may know: whether online payment is offered. */
export async function onlinePayment() {
  return Boolean(await sslcommerzConfig());
}

export async function sslcommerzView() {
  const saved = await savedSettings();
  return { enabled: Boolean(saved.enabled), sandbox: saved.sandbox !== false, store_id: saved.store_id || '', has_password: Boolean(saved.store_password) };
}

export async function saveSslcommerz(payload) {
  const old = await savedSettings();
  const value = {
    enabled: payload.enabled === true,
    sandbox: payload.sandbox !== false,
    store_id: String(payload.store_id ?? '').trim().slice(0, 100),
    store_password: payload.clear_password ? '' : (typeof payload.store_password === 'string' && payload.store_password.trim()
      ? payload.store_password.trim().slice(0, 200) : old.store_password || ''),
  };
  if (value.store_id && !/^[\w.@-]+$/.test(value.store_id)) throw new Error('The store ID has letters, numbers, dots or dashes only');
  if (value.enabled && (!value.store_id || !value.store_password)) throw new Error('To turn on SSLCommerz, enter the store ID and store password');
  await query(pool, `insert into private_settings (name, value) values ('sslcommerz', $1)
    on conflict (name) do update set value = excluded.value, updated_at = now()`, [value]);
  cached = null;
  return sslcommerzView();
}

const apiBase = (config, env) => env.SSLCOMMERZ_API_BASE || (config.sandbox !== false ? SANDBOX : LIVE);
const amountText = (value) => Number(value).toFixed(2);

/** Opens a payment session for an unpaid online order. Returns the SSLCommerz page to send the customer to. */
export async function startPayment({ order_no, phone }, env, fetcher = fetch) {
  const config = await sslcommerzConfig();
  if (!config) throw new Error('Online payment is not available right now');
  const [order] = await query(pool, `select o.*, a.email from orders o left join accounts a on a.id = o.customer_id
    where o.order_no = $1 and o.phone = $2`, [String(order_no || ''), String(phone || '')]);
  if (!order) throw new Error('Order not found');
  if (order.payment !== 'online') throw new Error('This order is not paid online');
  if (order.payment_status === 'paid') throw new Error('This order is already paid');
  if (order.status === 'cancelled') throw new Error('This order was cancelled');
  const [{ count }] = await query(pool, 'select count(*)::int as count from payment_attempts where order_no = $1', [order.order_no]);
  if (count >= 20) throw new Error('Too many payment attempts for this order. Please call the shop.');

  const tran_id = `${order.order_no}-${count + 1}`;
  const items = await query(pool, 'select name, qty from order_items where order_no = $1 order by name', [order.order_no]);
  const back = (step) => new URL(`/pay/sslcommerz/${step}`, env.STORE_URL).href;
  const form = new URLSearchParams({
    store_id: config.store_id, store_passwd: config.store_password,
    total_amount: amountText(order.total), currency: 'BDT', tran_id,
    success_url: back('success'), fail_url: back('fail'), cancel_url: back('cancel'), ipn_url: back('ipn'),
    cus_name: order.name.slice(0, 50), cus_email: order.email || 'customer@' + new URL(env.STORE_URL).hostname,
    cus_add1: order.address.slice(0, 50), cus_city: order.area === 'inside' ? 'Dhaka' : 'Bangladesh', cus_postcode: '1000',
    cus_country: 'Bangladesh', cus_phone: order.phone,
    shipping_method: 'NO', num_of_item: String(items.length || 1),
    product_name: (items.map((i) => i.name).join(', ') || 'Order ' + order.order_no).slice(0, 255),
    product_category: 'Electronics', product_profile: 'general', value_a: order.order_no,
  });
  await query(pool, `insert into payment_attempts (tran_id, order_no, amount) values ($1, $2, $3)`, [tran_id, order.order_no, order.total]);

  let session;
  try {
    const res = await fetcher(apiBase(config, env) + '/gwprocess/v4/api.php', { method: 'POST', body: form,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(20000) });
    session = await res.json();
  } catch {
    await query(pool, "update payment_attempts set status = 'failed', detail = 'No answer from SSLCommerz' where tran_id = $1", [tran_id]);
    throw new Error('The payment service did not answer. Please try again.');
  }
  const pageOk = /^https:\/\//.test(session?.GatewayPageURL || '') || (env.SSLCOMMERZ_API_BASE && /^http:\/\/127\.0\.0\.1[:/]/.test(session?.GatewayPageURL || ''));
  if (session?.status !== 'SUCCESS' || !pageOk) {
    const reason = String(session?.failedreason || 'Payment could not be started').slice(0, 200);
    await query(pool, "update payment_attempts set status = 'failed', detail = $2 where tran_id = $1", [tran_id, reason]);
    console.error(`Order ${order.order_no}: SSLCommerz session failed:`, reason);
    throw new Error('Online payment could not be started. Please try again or choose another payment method.');
  }
  await query(pool, 'update payment_attempts set session_key = $2 where tran_id = $1', [tran_id, String(session.sessionkey || '').slice(0, 100)]);
  return { url: session.GatewayPageURL };
}

/**
 * Checks a returned payment with SSLCommerz and records it. Safe to run more than once for the same
 * payment (the customer's return and the IPN usually both arrive). Returns { order_no, paid, newlyPaid }.
 */
export async function confirmPayment(fields, env, fetcher = fetch) {
  const tran_id = String(fields.tran_id || '');
  const [attempt] = await query(pool, 'select * from payment_attempts where tran_id = $1', [tran_id]);
  if (!attempt) return { order_no: null, paid: false };
  const config = await sslcommerzConfig() || await savedSettings();
  const val_id = String(fields.val_id || '');
  let result = null, reason = '';
  if (val_id && config.store_id) {
    try {
      const url = new URL(apiBase(config, env) + '/validator/api/validationserverAPI.php');
      url.search = new URLSearchParams({ val_id, store_id: config.store_id, store_passwd: config.store_password || '', format: 'json' });
      const res = await fetcher(url, { signal: AbortSignal.timeout(20000) });
      result = await res.json();
    } catch { reason = 'SSLCommerz validation did not answer'; }
  } else reason = 'No validation ID';

  // The order was charged in BDT; currency_type/currency_amount are what the customer paid in.
  const okStatus = Boolean(result) && ['VALID', 'VALIDATED'].includes(result.status) && result.tran_id === tran_id;
  const currency = result?.currency_type || result?.currency;
  const paid = result?.currency_amount ?? result?.amount;
  const valid = okStatus && currency === 'BDT' && amountText(paid) === amountText(attempt.amount);
  if (result && !valid) reason = okStatus ? 'Paid amount does not match the order' : `SSLCommerz says ${String(result.status || 'not valid')}`;

  if (!valid) {
    await query(pool, `update payment_attempts set status = case when status = 'paid' then status else 'failed' end, detail = $2, updated_at = now()
      where tran_id = $1`, [tran_id, reason.slice(0, 200)]);
    return { order_no: attempt.order_no, paid: false };
  }
  const risky = String(result.risk_level) === '1';
  return transaction(async (db) => {
    await db.query(`update payment_attempts set status = 'paid', val_id = $2, bank_tran_id = $3, card_type = $4, risk = $5,
      detail = $6, updated_at = now() where tran_id = $1`,
      [tran_id, val_id.slice(0, 100), String(result.bank_tran_id || '').slice(0, 100), String(result.card_type || '').slice(0, 60),
        risky, risky ? String(result.risk_title || 'Marked risky by SSLCommerz').slice(0, 200) : '']);
    const { rowCount } = await db.query(`update orders set payment_status = 'paid' where order_no = $1 and payment_status <> 'paid'`, [attempt.order_no]);
    return { order_no: attempt.order_no, paid: true, newlyPaid: rowCount === 1, risky };
  });
}

/** The customer came back without paying (failed or cancelled at SSLCommerz). */
export async function abandonPayment(fields, step) {
  const tran_id = String(fields.tran_id || '');
  const [attempt] = await query(pool, `update payment_attempts set status = $2, detail = $3, updated_at = now()
    where tran_id = $1 and status = 'started' returning order_no`, [tran_id, step === 'cancel' ? 'cancelled' : 'failed', String(fields.error || '').slice(0, 200)]);
  if (attempt) await query(pool, `update orders set payment_status = $2 where order_no = $1 and payment_status in ('pending', 'failed', 'cancelled')`,
    [attempt.order_no, step === 'cancel' ? 'cancelled' : 'failed']);
  const [row] = await query(pool, 'select order_no from payment_attempts where tran_id = $1', [tran_id]);
  return row?.order_no || null;
}

/** For the admin panel: payment attempts of one order. */
export function paymentAttempts(order_no) {
  return query(pool, `select tran_id, amount, status, card_type, bank_tran_id, risk, detail, created_at, updated_at
    from payment_attempts where order_no = $1 order by created_at, tran_id`, [String(order_no || '')]);
}
