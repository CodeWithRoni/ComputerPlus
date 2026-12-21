// Email flows against a server started with SMTP_URL=smtp://127.0.0.1:2525: confirm, reset, email change.
import { SMTPServer } from 'smtp-server';
import { createServer } from 'node:http';

const base = 'http://127.0.0.1:3002';
const inbox = [];
const smtp = new SMTPServer({
  authOptional: true, disabledCommands: ['STARTTLS'],
  onData(stream, session, done) {
    let text = '';
    stream.on('data', (chunk) => { text += chunk; });
    stream.on('end', () => { inbox.push(text); done(); });
  },
});
await new Promise((resolve) => smtp.listen(2525, '127.0.0.1', resolve));

async function api(action, payload = {}, token) {
  const headers = { 'Content-Type': 'application/json', Origin: base };
  if (token) headers.Authorization = `Bearer ${token}`;
  const body = await (await fetch(base + '/api', { method: 'POST', headers, body: JSON.stringify({ action, payload }) })).json();
  if (!body.ok) throw new Error(`${action}: ${body.error}`);
  return body.data;
}
const check = (label, condition, detail = '') => {
  console.log((condition ? 'PASS ' : 'FAIL ') + label + (detail ? ' — ' + detail : ''));
  if (!condition) process.exitCode = 1;
};
async function lastLink() {
  for (let i = 0; i < 50 && !inbox.length; i++) await new Promise((r) => setTimeout(r, 100));
  const mail = inbox.pop().replace(/=\r?\n/g, '').replace(/=3D/g, '=');
  const match = /token=([\w-]{43})&(?:amp;)?purpose=(\w+)/.exec(mail);
  return { token: match?.[1], purpose: match?.[2], mail };
}
const expectFail = async (label, promise, pattern) => { try { await promise; check(label, false, 'no error'); } catch (e) { check(label, pattern.test(e.message), e.message); } };
const failsWith = async (promise, pattern) => { try { await promise; return false; } catch (e) { return pattern.test(e.message); } };

const email = 'mail-user@example.com';
const reg = await api('customer.register', { email, password: 'first-pass-1', profile: { first_name: 'Mina', last_name: 'Akter', phone: '01812345678' } });
check('register with SMTP waits for confirmation', reg === null);
check('cannot sign in before confirming', await failsWith(api('customer.sign_in', { email, password: 'first-pass-1' }), /Invalid/));
const confirm = await lastLink();
check('confirmation email has a link to the shop', confirm.purpose === 'confirm' && confirm.mail.includes('account=confirmed'));
await api('customer.callback', { token: confirm.token, purpose: 'confirm' });
check('confirmation link works once', await failsWith(api('customer.callback', { token: confirm.token, purpose: 'confirm' }), /invalid or expired/));
const s1 = await api('customer.sign_in', { email, password: 'first-pass-1' });
check('sign in after confirming', s1.access_token?.length === 43);

await api('customer.forgot', { email });
const reset = await lastLink();
check('reset email', reset.purpose === 'reset' && reset.mail.includes('account=recovery'));
const { recovery_token } = await api('customer.callback', { token: reset.token, purpose: 'reset' });
await api('customer.update', { recovery_token, password: 'second-pass-2' });
check('old sessions end after reset', await failsWith(api('customer.orders', {}, s1.access_token), /log in/));
check('old password refused', await failsWith(api('customer.sign_in', { email, password: 'first-pass-1' }), /Invalid/));
const s2 = await api('customer.sign_in', { email, password: 'second-pass-2' });
check('new password works', s2.access_token?.length === 43);
await api('customer.forgot', { email: 'nobody@example.com' });
await new Promise((r) => setTimeout(r, 500));
check('no email for unknown address (no account hints)', inbox.length === 0);

await api('customer.update', { email: 'new-address@example.com' }, s2.access_token);
const change = await lastLink();
check('email change sends a link', change.purpose === 'email' && change.mail.includes('new-address@example.com'));
await api('customer.callback', { token: change.token, purpose: 'email' });
const s3 = await api('customer.sign_in', { email: 'new-address@example.com', password: 'second-pass-2' });
check('sign in with the new address', s3.user.email === 'new-address@example.com');

// Order messages: the customer gets an email and SMS, the shop gets an email (SHOP_EMAIL), and the admin
// panel lists them. SMS goes to a test gateway at :2526 (SMS_URL in run.sh).
const texts = [];
const gateway = createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  texts.push({ to: url.searchParams.get('to'), msg: url.searchParams.get('msg'), raw: req.url });
  res.end(url.searchParams.get('to') === '8801999999999' ? 'ERROR: blocked number' : 'SMS SUBMITTED');
});
await new Promise((resolve) => gateway.listen(2526, '127.0.0.1', resolve));
const wait = async (test) => { for (let i = 0; i < 50 && !test(); i++) await new Promise((r) => setTimeout(r, 100)); };
inbox.length = 0;
const stocked = (await api('shop.catalog')).products.find((p) => p.in_stock);
const receipt = await api('shop.order.create', { name: 'Mina Akter', phone: '01812345678', address: 'House 5, Mirpur, Dhaka', area: 'inside',
  payment: 'cod', client_ref: 'ref-mail-0001', items: [{ product_id: stocked.id, qty: 1 }] }, s3.access_token);
await wait(() => inbox.length >= 2 && texts.length >= 1);
const decoded = inbox.map((m) => m.replace(/=\r?\n/g, '').replace(/=3D/g, '='));
const toCustomer = decoded.find((m) => /^To: new-address@example\.com/m.test(m));
const toShop = decoded.find((m) => /^To: orders@example\.com/m.test(m));
check('order email to the customer', toCustomer?.includes(receipt.order_no) && toCustomer.includes(stocked.name) && toCustomer.includes('/track?no='));
check('new-order email to the shop', toShop?.includes('New order ' + receipt.order_no) && toShop.includes('01812345678'));
check('order SMS to the customer', texts[0]?.to === '8801812345678' && texts[0].msg.includes(receipt.order_no) && texts[0].msg.includes('received'), JSON.stringify(texts[0]));
const A = (await api('admin.sign_in', { login: 'admin', password: 'secret-pass' })).access_token;
await api('admin.order.status', { order_no: receipt.order_no, status: 'confirmed' }, A);
await wait(() => texts.length >= 2);
check('status change sends an SMS', texts[1]?.msg.includes('confirmed'));
await api('admin.order.status', { order_no: receipt.order_no, status: 'confirmed' }, A);
await new Promise((r) => setTimeout(r, 500));
check('same status again sends nothing', texts.length === 2);
const log = await api('admin.commerce.messages', { order_no: receipt.order_no }, A);
check('admin sees the messages', log.filter((m) => m.ok).length >= 4 && log.some((m) => m.channel === 'sms' && m.step === 'confirmed'), JSON.stringify(log.map((m) => m.channel + ':' + m.step)));
const blocked = await api('shop.order.create', { name: 'Test', phone: '01999999999', address: 'House 6, Mirpur, Dhaka', area: 'inside',
  payment: 'cod', client_ref: 'ref-mail-0002', items: [{ product_id: stocked.id, qty: 1 }] });
await wait(() => texts.length >= 3);
await new Promise((r) => setTimeout(r, 300));
const failed = await api('admin.commerce.messages', { order_no: blocked.order_no }, A);
check('a refused SMS is shown as failed', failed.some((m) => m.channel === 'sms' && !m.ok && m.error.includes('blocked')), JSON.stringify(failed));
check('guest order: no customer email', !inbox.some((m) => m.includes(blocked.order_no) && /^To: (?!orders@)/m.test(m)));
// Email & SMS set from the admin panel: keys are write-only, a blank box keeps them, the panel's settings win.
const view0 = await api('admin.messaging.get', {}, A);
check('panel shows the env settings are in use', view0.source === 'env' && view0.env_sms && view0.env_email);
await api('admin.messaging.save', {
  email: { enabled: false, host: 'smtp.example.com', port: 587, security: 'starttls', user: 'shop@example.com', password: 'mail-secret-1', from_address: 'shop@example.com' },
  sms: { enabled: true, provider: 'custom', url: 'http://127.0.0.1:2526/send?key={key}&from={sender}&to={to}&msg={message}', key: 'panel-key-123', sender: 'CPLUS', ok: 'SUBMITTED', steps: ['new', 'shipped'] },
}, A);
const view1 = await api('admin.messaging.get', {}, A);
check('saved password and key are never sent back', !JSON.stringify(view1).includes('panel-key-123') && !JSON.stringify(view1).includes('mail-secret-1')
  && view1.sms.has_key && view1.email.has_password && view1.source === 'panel');
await api('admin.messaging.save', { email: { ...view1.email, password: '' }, sms: { ...view1.sms, key: '', sender: 'CPLUS2' } }, A);
texts.length = 0;
await api('admin.messaging.test', { channel: 'sms', to: '01712345678' }, A);
check('test SMS uses the saved key (blank box kept it)', texts[0]?.to === '8801712345678' && /key=panel-key-123/.test(texts[0].raw) && /from=CPLUS2/.test(texts[0].raw), texts[0]?.raw);
await expectFail('test SMS needs a valid number', api('admin.messaging.test', { channel: 'sms', to: '12345' }, A), /mobile number/);
await expectFail('gateway address must be https', api('admin.messaging.save', { sms: { enabled: true, url: 'http://evil.example.com/?to={to}&m={message}' } }, A), /https/);
await expectFail('gateway address needs {to} and {message}', api('admin.messaging.save', { sms: { enabled: true, url: 'https://sms.example.com/send' } }, A), /\{to\}/);
await expectFail('panel email is off, so a test email is refused', api('admin.messaging.test', { channel: 'email', to: 'a@example.com' }, A), /Turn on email/);
const refused = await api('admin.messaging.test', { channel: 'sms', to: '01999999999' }, A).then(() => '', (e) => e.message);
check('a refused test SMS says why, without the key', refused.includes('blocked') && !refused.includes('panel-key-123'), refused);
texts.length = 0;
const third = await api('shop.order.create', { name: 'Mina Akter', phone: '01812345678', address: 'House 5, Mirpur, Dhaka', area: 'inside',
  payment: 'cod', client_ref: 'ref-mail-0003', items: [{ product_id: stocked.id, qty: 1 }] }, s3.access_token);
await wait(() => texts.length >= 1);
await api('admin.order.status', { order_no: third.order_no, status: 'confirmed' }, A);
await new Promise((r) => setTimeout(r, 600));
check('order SMS now goes through the panel gateway, only for chosen steps', texts.length === 1 && /key=panel-key-123/.test(texts[0].raw) && texts[0].msg.includes(third.order_no));

gateway.close();

smtp.close();
