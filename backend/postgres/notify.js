// Order messages: an email to the customer (when the order belongs to an account) and to the shop, and an
// SMS to the customer's mobile number. They are sent after the order is saved, never hold up checkout, and
// every attempt is written to order_notifications so the admin panel can show what went out.
// The email server and SMS gateway are set in the admin panel (Settings → Email & SMS); see messaging.js.
import { pool, query } from './db.js';
import { STEPS, mailer, messagingConfig, sendSms } from './messaging.js';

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

const headings = {
  new: (no) => `Thank you! We received your order ${no}.`,
  confirmed: (no) => `Your order ${no} is confirmed and being packed.`,
  shipped: (no) => `Your order ${no} is on its way.`,
  delivered: (no) => `Your order ${no} was delivered. Thank you!`,
  cancelled: (no) => `Your order ${no} was cancelled.`,
};

export function createNotifier(env) {
  async function record(order_no, channel, recipient, step, error) {
    await query(pool, `insert into order_notifications (order_no, channel, recipient, step, ok, error) values ($1, $2, $3, $4, $5, $6)`,
      [order_no, channel, recipient.slice(0, 254), step, !error, String(error || '').slice(0, 300)]).catch(() => {});
  }

  async function smsJob(sms, order_no, step, to, message) {
    const error = await sendSms(sms, to, message);
    if (error) console.error(`Order ${order_no}: SMS failed (${step}):`, error);
    await record(order_no, 'sms', to, step, error);
  }

  async function mailJob(mail, order_no, step, to, subject, text, html) {
    let error = '';
    try { await mail.sendMail({ to, subject, text, html }); } catch (failure) { error = String(failure.response || failure.code || failure.message); }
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
    const payment = order.payment === 'bkash' ? `bKash (${order.payment_status})` : order.payment === 'online' ? `Online (${order.payment_status})` : 'Cash on delivery';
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

  /** Sends the messages for one order step. Never throws: failures are logged and recorded. */
  async function orderStep(order_no, step) {
    try {
      if (!STEPS.includes(step)) return;
      const [config, mail, info] = await Promise.all([messagingConfig(env), mailer(env), details(order_no)]);
      if (!info) return;
      const { order, shop, track } = info;
      const jobs = [];
      const to = smsNumber(order.phone);
      if (config.sms && config.sms.steps.includes(step) && to) jobs.push(smsJob(config.sms, order_no, step, to, smsText(step, order, shop, track)));
      if (mail && order.account_email) {
        const { text, html } = receipt(info, headings[step](order.order_no));
        jobs.push(mailJob(mail, order_no, step, order.account_email, `${shop}: ${headings[step](order.order_no).replace(/[.!]$/, '')}`, text, html));
      }
      if (mail && mail.order_to && step === 'new') {
        const { text, html } = receipt(info, `New order ${order.order_no} from ${order.name} (${order.phone}).`);
        jobs.push(mailJob(mail, order_no, step, mail.order_to, `New order ${order.order_no} — ${money(order.total)}`, text, html));
      }
      await Promise.all(jobs);
    } catch (error) {
      console.error(`Order ${order_no}: messages not sent:`, error.message);
    }
  }

  return { orderStep };
}
