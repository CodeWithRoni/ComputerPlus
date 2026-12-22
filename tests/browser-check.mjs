// Real browser against the VPS server on :3001 (data from smoke.mjs): customer journey, then every admin page.
import { chromium } from '@playwright/test';

const base = 'http://127.0.0.1:3001';
const check = (label, condition, detail = '') => {
  console.log((condition ? 'PASS ' : 'FAIL ') + label + (detail ? ' — ' + detail : ''));
  if (!condition) process.exitCode = 1;
};
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });

function watch(page, label) {
  const problems = [];
  page.on('pageerror', (error) => problems.push(`${label} page error: ${error.message}`));
  page.on('response', async (response) => {
    if (response.url().endsWith('/api') && response.status() >= 400) {
      const body = await response.json().catch(() => ({}));
      problems.push(`${label} API ${response.status()}: ${body.error}`);
    }
  });
  return problems;
}

// Customer: register, sign out, sign in, shop, checkout with coupon, see the order.
const shopper = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const shopProblems = watch(shopper, 'shop');
await shopper.goto(base + '/#/account/register');
await shopper.getByPlaceholder('First Name').fill('Karim');
await shopper.getByPlaceholder('Last Name').fill('Hasan');
await shopper.getByPlaceholder('E-Mail').fill(`karim${Date.now()}@example.com`);
await shopper.getByPlaceholder('Mobile').fill('01912345678');
await shopper.locator('input[name=consent]').check();
await shopper.locator('.account-form button[type=submit]').click();
await shopper.locator('input[name=password]').fill('karim-pass-1');
await shopper.locator('input[name=confirm]').fill('karim-pass-1');
await shopper.locator('.account-form button[type=submit]').click();
await shopper.getByRole('heading', { name: 'Your account is ready' }).waitFor();
check('register in the browser (no email setup): account ready at once', true);
await shopper.goto(base + '/#/account/profile');
await shopper.waitForTimeout(800);
check('signed in after registering', /\/account\/profile/.test(shopper.url()), shopper.url());

await shopper.goto(base + '/#/products');
await shopper.getByText('CPU-A test').first().waitFor();
await shopper.goto(base + '/#/p/cpu-a');
await shopper.getByRole('button', { name: 'Add to cart', exact: true }).first().click();
await shopper.goto(base + '/#/checkout');
await shopper.getByRole('heading', { name: 'Checkout' }).waitFor();
await shopper.getByLabel('Full address').fill('House 5, Road 7, Dhanmondi, Dhaka');
await shopper.getByLabel('Promo code').fill('save10');
await shopper.getByRole('button', { name: 'Apply' }).click();
await shopper.getByText('Coupon SAVE10').first().waitFor();
await shopper.locator('aside.summary').getByText('−BDT 2,000').waitFor();
const summary = await shopper.locator('aside.summary').innerText();
check('checkout shows coupon discount and VAT from the server', /Coupon SAVE10\s*−BDT 2,000/.test(summary) && /VAT\s*BDT 900/.test(summary) && /Total\s*BDT 18,970/.test(summary), summary.replace(/\s+/g, ' '));
await shopper.getByLabel('Promo code', { exact: true }).count().then((n) => check('coupon box replaced by applied coupon', n === 0));
const button = await shopper.getByRole('button', { name: /Place order/ }).innerText();
check('place-order button shows the server total', /BDT 18,970/.test(button), button);
await shopper.getByRole('button', { name: /Place order/ }).click();
await shopper.waitForURL(/\/done\//, { timeout: 15000 });
const orderNo = shopper.url().split('/done/')[1];
check('order placed', /^EE-/.test(orderNo), orderNo);
await shopper.goto(base + '/#/account/profile/orders');
await shopper.getByText(orderNo).first().waitFor({ timeout: 10000 });
check('order appears in account order history', true);

await shopper.goto(base + '/#/account/login');
await shopper.waitForTimeout(500);
const loggedIn = /account\/profile/.test(shopper.url());
check('login page sends a signed-in visitor to the account', loggedIn, shopper.url());
check('no storefront errors', shopProblems.length === 0, shopProblems.join(' | '));

// Bad coupon shows a message and keeps the normal total.
const second = await browser.newPage();
await second.goto(base + '/#/p/ram-b');
await second.getByRole('button', { name: 'Add to cart', exact: true }).first().click();
await second.goto(base + '/#/checkout');
await second.getByLabel('Promo code').fill('WRONG1');
await second.getByRole('button', { name: 'Apply' }).click();
await second.getByText('“WRONG1” is not a valid promo code.').waitFor();
check('invalid coupon message', true);
await second.goto(base + '/cart');
await second.getByLabel('Promo code', { exact: true }).fill('save10');
await second.getByRole('button', { name: 'Apply' }).click();
await second.locator('.promo-applied').getByText('SAVE10').waitFor();
await second.goto(base + '/checkout');
await second.locator('aside.summary').getByText('Coupon SAVE10').waitFor();
check('promo code applied in the cart carries over to checkout', true);
second.once('dialog', (dialog) => dialog.accept());
await second.goto(base + '/cart');
await second.getByRole('button', { name: 'Clear cart' }).click();
await second.getByText('Your cart is empty').waitFor();
check('clear cart empties the cart in one click', true);

// Admin: sign in and open every page in the menu.
const admin = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const adminProblems = watch(admin, 'admin');
await admin.goto(base + '/admin');
await admin.getByLabel('Username or email').fill('admin');
await admin.getByLabel('Password').fill('secret-pass');
await admin.getByRole('button', { name: 'Sign in' }).click();
await admin.getByRole('heading', { name: 'Overview' }).waitFor({ timeout: 15000 });
check('admin signs in to Overview', true);
const groups = await admin.locator('#admin-menu .console-nav-group').count();
let visited = 0;
for (let g = 0; g < groups; g++) {
  const group = admin.locator('#admin-menu .console-nav-group').nth(g);
  const toggle = group.locator('button').first();
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
  const pages = group.locator('.console-submenu-button');
  const count = await pages.count();
  for (let p = 0; p < count; p++) {
    await pages.nth(p).click();
    await admin.waitForTimeout(400);
    visited++;
  }
}
check(`opened all ${visited} admin pages`, visited > 20, String(visited));
await admin.locator('#admin-menu').getByRole('button', { name: 'Orders' }).first().click().catch(() => {});
check('no admin errors on any page', adminProblems.length === 0, adminProblems.join(' | '));

// Image upload is stored in PostgreSQL and served from /media.
const token = await admin.evaluate(() => JSON.parse(Object.entries(sessionStorage).find(([k]) => k.startsWith('computerplus_admin_session'))[1]).access_token);
const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');
const form = new FormData();
form.set('file', new Blob([png], { type: 'image/png' }), 'dot.png');
const uploaded = await (await fetch(base + '/api', { method: 'POST', headers: { Authorization: 'Bearer ' + token, Origin: base }, body: form })).json();
const media = uploaded.ok ? await fetch(uploaded.data.url) : null;
check('image upload saved and served', media?.status === 200 && media.headers.get('content-type') === 'image/png', JSON.stringify(uploaded));

await admin.getByRole('button', { name: 'Sign out' }).click();
await admin.getByRole('heading', { name: 'Store administration' }).waitFor();
check('admin sign out', true);
await browser.close();
