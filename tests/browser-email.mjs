// Opens real confirmation and password-reset links in the browser (server on :3002 with SMTP on :2525).
import { SMTPServer } from 'smtp-server';
import { chromium } from '@playwright/test';

const base = 'http://127.0.0.1:3002';
const inbox = [];
const smtp = new SMTPServer({ authOptional: true, disabledCommands: ['STARTTLS'], onData(stream, s, done) {
  let text = ''; stream.on('data', (c) => { text += c; }); stream.on('end', () => { inbox.push(text); done(); });
} });
await new Promise((r) => smtp.listen(2525, '127.0.0.1', r));
const check = (label, condition, detail = '') => {
  console.log((condition ? 'PASS ' : 'FAIL ') + label + (detail ? ' — ' + detail : ''));
  if (!condition) process.exitCode = 1;
};
async function link() {
  for (let i = 0; i < 50 && !inbox.length; i++) await new Promise((r) => setTimeout(r, 100));
  const mail = inbox.pop().replace(/=\r?\n/g, '').replace(/=3D/g, '=').replace(/&amp;/g, '&');
  return /(http:\/\/127\.0\.0\.1:3002\/\?account=\w+#token=[\w-]{43}&purpose=\w+)/.exec(mail)?.[1];
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const email = `link${Date.now()}@example.com`;

await page.goto(base + '/#/account/register');
await page.getByPlaceholder('First Name').fill('Link');
await page.getByPlaceholder('Last Name').fill('Tester');
await page.getByPlaceholder('E-Mail').fill(email);
await page.getByPlaceholder('Mobile').fill('01612345678');
await page.locator('input[name=consent]').check();
await page.locator('.account-form button[type=submit]').click();
await page.locator('input[name=password]').fill('link-pass-1');
await page.locator('input[name=confirm]').fill('link-pass-1');
await page.locator('.account-form button[type=submit]').click();
await page.getByRole('heading', { name: 'Please confirm your email' }).waitFor();
check('register with email: asks to confirm', true);

const confirmLink = await link();
check('confirmation email link', Boolean(confirmLink), confirmLink);
await page.goto(confirmLink);
await page.waitForURL(/#\/account\/login/, { timeout: 10000 });
check('confirm link lands on login with a clean address', !page.url().includes('token='), page.url());
await page.getByPlaceholder('E-Mail').fill(email);
await page.getByPlaceholder('Password').fill('link-pass-1');
await page.locator('.account-form button[type=submit]').click();
await page.waitForURL(/#\/account\/profile/, { timeout: 10000 });
check('sign in after confirming', true);

// Sign out, then reset the password from the email link.
await page.evaluate(() => localStorage.removeItem('computerplus_customer_session'));
await page.goto(base + '/#/account/forgot');
await page.reload();
await page.getByPlaceholder('E-Mail').fill(email);
await page.locator('.account-form button[type=submit]').click();
await page.getByText('check your inbox').waitFor();
const resetLink = await link();
check('reset email link', /account=recovery/.test(resetLink || ''), resetLink);
await page.goto(resetLink);
await page.waitForURL(/#\/account\/reset/, { timeout: 10000 });
await page.locator('input[name=password]').fill('link-pass-2');
await page.locator('input[name=confirm]').fill('link-pass-2');
await page.locator('.account-form button[type=submit]').click();
await page.waitForURL(/#\/account\/login/, { timeout: 10000 });
check('new password saved from the reset link', true);
await page.getByPlaceholder('E-Mail').fill(email);
await page.getByPlaceholder('Password').fill('link-pass-2');
await page.locator('.account-form button[type=submit]').click();
await page.waitForURL(/#\/account\/profile/, { timeout: 10000 });
check('sign in with the new password', true);
await page.goto(resetLink);
await page.waitForURL(/#\/account\/(reset|profile)/, { timeout: 10000 });
const reused = await page.getByText('This reset link is unavailable or expired').count() + (page.url().includes('/profile') ? 1 : 0);
check('used reset link does not work again', reused > 0, page.url());
check('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
smtp.close();
