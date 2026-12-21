// Order messages: an email to the customer (when the order belongs to an account) and to the shop, and an
// SMS to the customer's mobile number. They are sent after the order is saved, never hold up checkout, and
// every attempt is written to order_notifications so the admin panel can show what went out.
//
// Settings (in /etc/computerplus/computerplus.env, never in the browser):
//   SMTP_URL, MAIL_FROM          the same mail server used for account emails
//   ORDER_EMAIL_TO               where new-order emails for the shop go (default SHOP_EMAIL)
//   SMS_URL                      the SMS provider's send address, with {to} and {message} where the number
//                                and text go, for example (BulkSMSBD):
//                                https://bulksmsbd.net/api/smsapi?api_key=KEY&type=text&senderid=ID&number={to}&message={message}
//   SMS_METHOD                   GET (default) or POST (the query part is then sent as a form body)
//   SMS_OK                       text the provider's reply contains when the SMS was accepted (optional)
//   ORDER_SMS_STATUSES           which order steps send an SMS (default: new,confirmed,shipped,delivered,cancelled)
import nodemailer from 'nodemailer';
import { pool, query } from './db.js';

const STEPS = ['new', 'confirmed', 'shipped', 'delivered', 'cancelled'];
const money = (n) => 'BDT ' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** 01XXXXXXXXX → 8801XXXXXXXXX, the form Bangladeshi SMS gateways expect. */
export const smsNumber = (phone) => {
  const digits = String(phone || '').replace(/\D/g, '').replace(/^880/, '0');
  return /^01[3-9]\d{8}$/.test(digits) ? '88' + digits : '';
};

export function smsText(step, order, shop, trackUrl) {
  const lines = {
    new: `${shop}: Order ${order.order_no} received. Total ${money(order.total)}. We will call you to confirm.`,
    confirmed: `${shop}: Order ${order.order_no} is confirmed and being packed.`,
    shipped: `${shop}: Order ${order.order_no} has been handed to the courier.${order.tracking ? ` Tracking: ${order.tracking}` : ''}`,
    delivered: `${shop}: Order ${order.order_no} was delivered. Thank you for shopping with us!`,
    cancelled: `${shop}: Order ${order.order_no} was cancelled. Call us if you have a question.`,
  };
  return `${lines[step]} Track: ${trackUrl}`;
}

export function createNotifier(env, fetcher = fetch) {
  const mailer = env.SMTP_URL && env.MAIL_FROM ? nodemailer.createTransport(env.SMTP_URL) : null;
  const smsUrl = env.SMS_URL && /\{to\}/.test(env.SMS_URL) && /\{message\}/.test(env.SMS_URL) ? env.SMS_URL : '';
  const smsSteps = new Set((env.ORDER_SMS_STATUSES || STEPS.join(',')).split(',').map((s) => s.trim()).filter((s) => STEPS.includes(s)));
  const shopInbox = env.ORDER_EMAIL_TO || env.SHOP_EMAIL || '';
  if (env.SMS_URL && !smsUrl) console.error('SMS_URL needs {to} and {message} in it; order SMS is off.');

  async function record(order_no, channel, recipient, step, error) {
    await query(pool, `insert into order_notifications (order_no, channel, recipient, step, ok, error) values ($1, $2, $3, $4, $5, $6)`,
      [order_no, channel, recipient.slice(0, 254), step, !error, String(error || '').slice(0, 300)]).catch(() => {});
  }

  async function sendSms(order_no, step, to, text) {
    const filled = smsUrl.replace('{to}', encodeURIComponent(to)).replace('{message}', encodeURIComponent(text));
    let error = '';
    try {
      const url = new URL(filled);
      const post = (env.SMS_METHOD || 'GET').toUpperCase() === 'POST';
      const body = post ? url.searchParams.toString() : undefined;
      if (post) url.search = '';
      const res = await fetcher(url, { method: post ? 'POST' : 'GET', body, signal: AbortSignal.timeout(15000),
        headers: post ? { 'Content-Type': 'application/x-www-form-urlencoded' } : undefined });
      const reply = (await res.text()).slice(0, 300);
      if (!res.ok) error = `HTTP ${res.status}: ${reply}`;
      else if (env.SMS_OK && !reply.includes(env.SMS_OK)) error = reply || 'The SMS provider did not accept the message';
    } catch (failure) {
      error = failure.name === 'TimeoutError' ? 'The SMS provider did not answer' : failure.message;
    }
    // Never log the provider address: it holds the API key.
    if (error) console.error(`Order ${order_no}: SMS failed (${step}):`, error.replace(smsUrl.split('?')[0], '[SMS_URL]'));
    await record(order_no, 'sms', to, step, error);
  }

  async function sendMail(order_no, step, to, subject, text, html) {
    let error = '';
    try { await mailer.sendMail({ from: env.MAIL_FROM, to, subject, text, html }); } catch (failure) { error = failure.code || failure.message; }
    if (error) console.error(`Order ${order_no}: email failed (${step}):`, error);
    await record(order_no, 'email', to, step, error);
  }

  async function details(order_no) {
    const [order] = await query(pool, `select o.*, a.email as account_email, coalesce(j.discount, 0) as discount, coalesce(j.tax, 0) as tax,
      (select nullif(trim(s.courier || ' ' || s.tracking), '') from admin_shipments s where s.order_no = o.order_no) as tracking
      from orders o left join accounts a on a.id = o.customer_id left join order_adjustments j on j.order_no = o.order_no
      where o.order_no = $1`, [order_no]);
    if (!order) return null;
    const items = await query(pool, 'select name, qty, unit, total from order_items where order_no = $1 order by name', [order_no]);
    const [{ settings }] = await query(pool, 'select settings from store_settings where singleton = 1');
    const shop = settings.shop_name || env.SHOP_NAME || 'Computer Plus';
    const track = new URL('/track', env.STORE_URL);
    track.searchParams.set('no', order.order_no);
    track.searchParams.set('phone', order.phone);
    return { order, items, shop, track: track.href };
  }

  function receipt({ order, items, shop, track }, heading) {
    const rows = items.map((i) => [`${i.name} × ${Number(i.qty)}`, money(i.total)]);
    const extra = [['Delivery', money(order.delivery)], ...(Number(order.discount) ? [['Discount', '-' + money(order.discount)]] : []),
      ...(Number(order.tax) ? [['Tax', money(order.tax)]] : []), ['Total', money(order.total)]];
    const payment = order.payment === 'bkash' ? `bKash (${order.payment_status})` : 'Cash on delivery';
    const text = [heading, '', ...rows.map((r) => r.join(': ')), ...extra.map((r) => r.join(': ')), '',
      `Payment: ${payment}`, `Deliver to: ${order.name}, ${order.phone}, ${order.address}`, '', `Track your order: ${track}`, '', shop].join('\n');
    const cell = 'padding:6px 0;border-bottom:1px solid #e5e9ef';
    const html = `<div style="font-family:Arial,sans-serif;max-width:560px;color:#13212f">
<h2 style="color:#e0531f;margin:0 0 6px">${escapeHtml(shop)}</h2><p style="font-size:16px">${escapeHtml(heading)}</p>
<table style="width:100%;border-collapse:collapse;font-size:14px">${rows.map(([a, b]) => `<tr><td style="${cell}">${escapeHtml(a)}</td><td style="${cell};text-align:right">${escapeHtml(b)}</td></tr>`).join('')}
${extra.map(([a, b]) => `<tr><td style="padding:4px 0">${escapeHtml(a)}</td><td style="padding:4px 0;text-align:right${a === 'Total' ? ';font-weight:bold' : ''}">${escapeHtml(b)}</td></tr>`).join('')}</table>
<p style="font-size:14px">Payment: ${escapeHtml(payment)}<br>Deliver to: ${escapeHtml(order.name)}, ${escapeHtml(order.phone)}<br>${escapeHtml(order.address)}</p>
<p><a href="${escapeHtml(track)}" style="background:#e0531f;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;display:inline-block">Track your order</a></p></div>`;
    return { text, html };
  }

  const headings = {
    new: (no) => `Thank you! We received your order ${no}.`,
    confirmed: (no) => `Your order ${no} is confirmed and being packed.`,
    shipped: (no) => `Your order ${no} is on its way.`,
    delivered: (no) => `Your order ${no} was delivered. Thank you!`,
    cancelled: (no) => `Your order ${no} was cancelled.`,
  };

  /** Sends the messages for one order step. Never throws: failures are logged and recorded. */
  async function orderStep(order_no, step) {
    try {
      if (!STEPS.includes(step)) return;
      const info = await details(order_no);
      if (!info) return;
      const { order, shop, track } = info;
      const jobs = [];
      if (smsUrl && smsSteps.has(step)) {
        const to = smsNumber(order.phone);
        if (to) jobs.push(sendSms(order_no, step, to, smsText(step, { ...order, total: order.total }, shop, track)));
      }
      if (mailer && order.account_email) {
        const { text, html } = receipt(info, headings[step](order.order_no));
        jobs.push(sendMail(order_no, step, order.account_email, `${shop}: ${headings[step](order.order_no).replace(/[.!]$/, '')}`, text, html));
      }
      if (mailer && shopInbox && step === 'new') {
        const { text, html } = receipt(info, `New order ${order.order_no} from ${order.name} (${order.phone}).`);
        jobs.push(sendMail(order_no, step, shopInbox, `New order ${order.order_no} — ${money(order.total)}`, text, html));
      }
      await Promise.all(jobs);
    } catch (error) {
      console.error(`Order ${order_no}: messages not sent:`, error.message);
    }
  }

  return { orderStep, enabled: { sms: Boolean(smsUrl), email: Boolean(mailer) } };
}
