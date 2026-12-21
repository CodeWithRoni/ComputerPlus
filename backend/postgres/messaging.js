// Email (SMTP) and SMS gateway settings, set by the main administrator in the admin panel
// (Settings → Email & SMS) and kept in the private_settings table, which the storefront never reads.
// Passwords and API keys are write-only: the admin panel only learns whether one is saved.
// Until the panel has been saved, the env file (SMTP_URL, MAIL_FROM, SMS_URL …) is used, as before.
import nodemailer from 'nodemailer';
import { pool, query } from './db.js';

export const STEPS = ['new', 'confirmed', 'shipped', 'delivered', 'cancelled'];

// Ready-made send addresses for common Bangladeshi SMS gateways. {key}, {sender}, {to} and {message}
// are filled in when a message goes out. "ok" is text the gateway's reply contains when it accepted it.
export const SMS_PRESETS = {
  bulksmsbd: { label: 'BulkSMSBD', url: 'https://bulksmsbd.net/api/smsapi?api_key={key}&type=text&senderid={sender}&number={to}&message={message}', ok: '202' },
  alpha: { label: 'Alpha SMS (sms.net.bd)', url: 'https://api.sms.net.bd/sendsms?api_key={key}&msg={message}&to={to}&sender_id={sender}', ok: '"error":0' },
  mimsms: { label: 'MiM SMS', url: 'https://api.mimsms.com/api/SmsSending/SMS?ApiKey={key}&SenderName={sender}&TransactionType=T&MobileNumber={to}&Message={message}', ok: '200' },
  custom: { label: 'Other (your own address)', url: '', ok: '' },
};

let cached = null;
let transport = null;

const text = (value, max) => String(value ?? '').trim().slice(0, max);
const emailFormat = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

function fromEnv(env) {
  const sms = env.SMS_URL && env.SMS_URL.includes('{to}') && env.SMS_URL.includes('{message}') ? {
    enabled: true, provider: 'custom', url: env.SMS_URL, key: '', sender: '', method: (env.SMS_METHOD || 'GET').toUpperCase(),
    ok: env.SMS_OK || '', steps: (env.ORDER_SMS_STATUSES || STEPS.join(',')).split(',').map((s) => s.trim()).filter((s) => STEPS.includes(s)),
  } : null;
  const email = env.SMTP_URL && env.MAIL_FROM ? { enabled: true, url: env.SMTP_URL, from: env.MAIL_FROM, order_to: env.ORDER_EMAIL_TO || env.SHOP_EMAIL || '' } : null;
  return { email, sms, source: 'env' };
}

/** The settings in use: the admin panel's once saved, otherwise the env file's. */
export async function messagingConfig(env = process.env) {
  if (cached) return cached;
  const [row] = await query(pool, "select value from private_settings where name = 'messaging'");
  const saved = row?.value;
  const fallback = fromEnv(env);
  cached = !saved ? fallback : {
    source: 'panel',
    email: saved.email?.enabled && saved.email.host && saved.email.from_address ? {
      enabled: true, host: saved.email.host, port: saved.email.port, secure: saved.email.security === 'ssl',
      user: saved.email.user, password: saved.email.password || '',
      from: saved.email.from_name ? `"${saved.email.from_name.replace(/"/g, '')}" <${saved.email.from_address}>` : saved.email.from_address,
      order_to: saved.email.order_to || '',
    } : null,
    sms: saved.sms?.enabled && saved.sms.url ? { ...saved.sms } : null,
  };
  transport = null;
  return cached;
}

/** The mail sender in use, or null when email is off. */
export async function mailer(env = process.env) {
  const { email } = await messagingConfig(env);
  if (!email) return null;
  transport ||= nodemailer.createTransport(email.url || {
    host: email.host, port: email.port, secure: email.secure, requireTLS: !email.secure,
    auth: email.user ? { user: email.user, pass: email.password } : undefined,
    connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000,
  });
  const sender = transport;
  return { from: email.from, order_to: email.order_to, sendMail: (message) => sender.sendMail({ from: email.from, ...message }) };
}

/** Fills the send address; {key} and {sender} only from the saved settings. */
export function smsAddress(sms, to, message) {
  return sms.url.replaceAll('{key}', encodeURIComponent(sms.key || '')).replaceAll('{sender}', encodeURIComponent(sms.sender || ''))
    .replace('{to}', encodeURIComponent(to)).replace('{message}', encodeURIComponent(message));
}

/** Sends one SMS; returns '' when the gateway accepted it, otherwise the reason. The key is never in the reason. */
export async function sendSms(sms, to, message, fetcher = fetch) {
  let error = '';
  try {
    const url = new URL(smsAddress(sms, to, message));
    const post = sms.method === 'POST';
    const body = post ? url.searchParams.toString() : undefined;
    if (post) url.search = '';
    const res = await fetcher(url, { method: post ? 'POST' : 'GET', body, signal: AbortSignal.timeout(15000),
      headers: post ? { 'Content-Type': 'application/x-www-form-urlencoded' } : undefined });
    const reply = (await res.text()).slice(0, 300);
    if (!res.ok) error = `HTTP ${res.status}: ${reply}`;
    else if (sms.ok && !reply.includes(sms.ok)) error = reply || 'The SMS gateway did not accept the message';
  } catch (failure) {
    error = failure.name === 'TimeoutError' ? 'The SMS gateway did not answer' : failure.message;
  }
  for (const secret of [sms.key, sms.url.split('?')[0]].filter((s) => s && s.length > 3)) error = error.replaceAll(secret, '•••');
  return error.slice(0, 300);
}

/** What the admin panel may see: everything except saved passwords and keys. */
export async function messagingView(env = process.env) {
  const [row] = await query(pool, "select value, updated_at from private_settings where name = 'messaging'");
  const saved = row?.value;
  const current = await messagingConfig(env);
  const email = saved?.email || {};
  const sms = saved?.sms || {};
  return {
    source: current.source,
    env_email: !saved && Boolean(current.email), env_sms: !saved && Boolean(current.sms),
    presets: Object.fromEntries(Object.entries(SMS_PRESETS).map(([id, { label, url, ok }]) => [id, { label, url, ok }])),
    email: { enabled: Boolean(email.enabled), host: email.host || '', port: email.port || 465, security: email.security || 'ssl', user: email.user || '',
      has_password: Boolean(email.password), from_name: email.from_name || '', from_address: email.from_address || '', order_to: email.order_to || '' },
    sms: { enabled: Boolean(sms.enabled), provider: sms.provider || 'bulksmsbd', url: sms.url || SMS_PRESETS.bulksmsbd.url, has_key: Boolean(sms.key),
      sender: sms.sender || '', method: sms.method || 'GET', ok: sms.ok ?? SMS_PRESETS.bulksmsbd.ok, steps: sms.steps || STEPS },
    updated_at: row?.updated_at || null,
  };
}

/** Saves the panel's settings. A blank password or key keeps the saved one; clear_password / clear_key remove it. */
export async function saveMessaging(payload, env = process.env) {
  const [row] = await query(pool, "select value from private_settings where name = 'messaging'");
  const old = row?.value || {};
  const e = payload.email || {}, s = payload.sms || {};

  const port = Number(e.port || 465);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Enter a valid SMTP port');
  const email = {
    enabled: e.enabled === true, host: text(e.host, 200).toLowerCase(), port, security: e.security === 'starttls' ? 'starttls' : 'ssl',
    user: text(e.user, 200), password: e.clear_password ? '' : (typeof e.password === 'string' && e.password ? e.password.slice(0, 500) : old.email?.password || ''),
    from_name: text(e.from_name, 80), from_address: text(e.from_address, 254).toLowerCase(), order_to: text(e.order_to, 254).toLowerCase(),
  };
  if (email.host && !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(email.host)) throw new Error('Enter the SMTP server name, for example smtp.gmail.com');
  if (email.from_address && !emailFormat.test(email.from_address)) throw new Error('Enter a valid sender email address');
  if (email.order_to && !emailFormat.test(email.order_to)) throw new Error('Enter a valid email address for new-order emails');
  if (email.enabled && (!email.host || !email.from_address)) throw new Error('To turn on email, fill in the SMTP server and the sender address');

  const provider = Object.hasOwn(SMS_PRESETS, s.provider) ? s.provider : 'custom';
  const url = text(s.url || SMS_PRESETS[provider].url, 1000);
  const sms = {
    enabled: s.enabled === true, provider, url, key: s.clear_key ? '' : (typeof s.key === 'string' && s.key ? s.key.trim().slice(0, 300) : old.sms?.key || ''),
    sender: text(s.sender, 40), method: s.method === 'POST' ? 'POST' : 'GET', ok: text(s.ok, 100),
    steps: Array.isArray(s.steps) ? STEPS.filter((step) => s.steps.includes(step)) : STEPS,
  };
  if (url) {
    let parsed;
    try { parsed = new URL(url.replace(/\{\w+\}/g, 'x')); } catch { throw new Error('Enter the SMS gateway address as a full https:// link'); }
    if (parsed.protocol !== 'https:' && !(env.SMS_ALLOW_LOCAL === '1' && parsed.hostname === '127.0.0.1')) throw new Error('The SMS gateway address must start with https://');
    if (!url.includes('{to}') || !url.includes('{message}')) throw new Error('The SMS gateway address needs {to} and {message} where the number and text go');
  }
  if (sms.enabled && !url) throw new Error('To turn on SMS, fill in the gateway address');

  await query(pool, `insert into private_settings (name, value) values ('messaging', $1)
    on conflict (name) do update set value = excluded.value, updated_at = now()`, [{ email, sms }]);
  cached = null;
  transport = null;
  return messagingView(env);
}

/** Sends a test email or SMS with the saved settings and reports what happened. */
export async function testMessaging({ channel, to }, env = process.env) {
  const config = await messagingConfig(env);
  if (channel === 'sms') {
    if (!config.sms) throw new Error('Turn on SMS and save first');
    const digits = String(to || '').replace(/\D/g, '').replace(/^880/, '0');
    if (!/^01[3-9]\d{8}$/.test(digits)) throw new Error('Enter a Bangladeshi mobile number, for example 01712345678');
    const error = await sendSms(config.sms, '88' + digits, 'Computer Plus: this is a test SMS from your store.');
    if (error) throw new Error('SMS not sent: ' + error);
    return { sent: true };
  }
  const mail = await mailer(env);
  if (!mail) throw new Error('Turn on email and save first');
  const address = text(to, 254).toLowerCase();
  if (!emailFormat.test(address)) throw new Error('Enter a valid email address');
  try {
    await mail.sendMail({ to: address, subject: 'Test email from your store', text: 'Email from your store works.' });
  } catch (failure) {
    throw new Error('Email not sent: ' + String(failure.response || failure.code || failure.message).slice(0, 200));
  }
  return { sent: true };
}

/** For tests: forget the cached settings. */
export function resetMessagingCache() { cached = null; transport = null; }
