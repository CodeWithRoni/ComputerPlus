// Browser checks for compare, spec filters, reviews, questions, offers, brands, pages and admin moderation.
// Runs after demo-data.mjs on the same server.
import { chromium } from '@playwright/test';

const base = 'http://127.0.0.1:3001';
const check = (label, condition, detail = '') => {
  console.log((condition ? 'PASS ' : 'FAIL ') + label + (detail ? ' — ' + detail : ''));
  if (!condition) process.exitCode = 1;
};
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const problems = [];
function watch(page, label) {
  page.on('pageerror', (error) => problems.push(`${label}: ${error.message}`));
  page.on('response', async (response) => {
    if (response.url().endsWith('/api') && response.status() >= 400) {
      const body = await response.json().catch(() => ({}));
      problems.push(`${label} API ${response.status()}: ${body.error}`);
    }
  });
}

const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
watch(page, 'shop');

// Spec filters
await page.goto(base + '/#/products?g=laptop');
await page.getByText('5 products').first().waitFor();
await page.locator('summary', { hasText: /^Graphics$/ }).click();
await page.getByRole('checkbox', { name: /RTX 4060/ }).check();
await page.getByText('2 products').first().waitFor();
check('spec filter narrows laptops to RTX 4060', true);
await page.getByRole('checkbox', { name: /Intel Core i7/ }).check();
await page.getByText('1 product', { exact: true }).first().waitFor();
check('second filter narrows further (AND across filters)', /f=/.test(page.url()));
await page.getByRole('button', { name: /Remove filter Processor: Intel Core i7/ }).click();
await page.getByText('2 products').first().waitFor();
check('removing a filter chip widens the results', true);
await page.getByRole('button', { name: 'Clear filters' }).click();
await page.getByText('5 products').first().waitFor();

// Compare
for (const name of ['Lenovo LOQ', 'ASUS TUF']) await page.getByRole('button', { name: new RegExp('^Compare.*' + name) }).click();
check('compare bar shows the picks', await page.locator('.compare-bar').getByText('2 of 4').isVisible());
await page.getByRole('link', { name: 'Compare now' }).click();
await page.getByRole('heading', { name: 'Compare products' }).waitFor();
const columns = await page.locator('.compare-table thead th').count();
check('compare page shows two products', columns === 2, String(columns));
check('compare shows specifications', await page.locator('.compare-table tbody th', { hasText: 'Graphics' }).isVisible());
await page.getByPlaceholder('Search by name or model').fill('victus');
await page.locator('.compare-suggestions button').first().click();
check('add a third product from the compare page', await page.locator('.compare-table thead th').count() === 3);
await page.getByLabel('Show only differences').check();
const shownRows = await page.locator('.compare-table tbody th').allTextContents();
check('"only differences" hides equal rows', !shownRows.includes('Panel Type') && shownRows.includes('Processor'), shownRows.join(','));
await page.reload();
await page.getByRole('heading', { name: 'Compare products' }).waitFor();
check('compare list survives a reload', await page.locator('.compare-table thead th').count() === 3);
await page.getByRole('button', { name: /Remove HP Victus/ }).click();
check('remove from compare', await page.locator('.compare-table thead th').count() === 2);

// Offers and flash deal
await page.goto(base + '/#/offers');
await page.getByRole('heading', { name: 'Weekend gaming deals' }).waitFor();
const first = await page.locator('.countdown b').last().textContent();
await page.waitForTimeout(1500);
check('flash deal countdown ticks', first !== await page.locator('.countdown b').last().textContent());
check('offers page lists discounted products', await page.locator('.offers-page .pcard').count() >= 8);
check('save badge on offer cards', await page.locator('.pcard-save').first().isVisible());

// Brands, pages, blog
await page.goto(base + '/#/brands');
await page.getByRole('heading', { name: 'All brands' }).waitFor();
await page.getByRole('link', { name: /^Lenovo/ }).click();
await page.waitForURL(/b=lenovo/);
check('brand page links to its products', await page.getByText('Lenovo LOQ 15 Gaming Laptop').first().isVisible());
await page.goto(base + '/#/');
await page.locator('footer').getByRole('link', { name: 'Warranty Policy' }).click();
await page.getByRole('heading', { name: 'Warranty Policy', level: 1 }).waitFor();
check('footer links to published page; headings rendered', await page.getByRole('heading', { name: 'How to claim warranty' }).isVisible());
check('bullet list rendered', await page.locator('.rich-text ul li').count() >= 3);
check('draft page not in footer', !(await page.locator('footer').getByRole('link', { name: 'Privacy Policy' }).count()));
await page.goto(base + '/#/content/pages/privacy-policy');
await page.getByText('This page is not available').waitFor();
check('draft page is not public', true);
await page.goto(base + '/#/blog');
await page.getByRole('link', { name: /Gaming laptop buying guide/ }).click();
await page.getByRole('heading', { name: 'Gaming laptop buying guide', level: 1 }).waitFor();
check('article link in body', await page.locator('.rich-text a[href="https://example.com/specs"]').count() === 1);

// Reviews and questions as a signed-in customer
await page.goto(base + '/#/p/acer-nitro-v');
await page.getByRole('link', { name: 'Log in' }).first().waitFor();
check('signed-out shoppers are asked to log in to review', true);
await page.goto(base + '/#/account/login');
await page.locator('input[type=email]').fill('a@example.com');
await page.locator('input[type=password]').fill('buyer-pass-1');
await page.locator('.account-form button[type=submit]').click();
await page.waitForURL(/account\/profile/);
await page.goto(base + '/#/p/acer-nitro-v');
await page.getByRole('button', { name: 'Write a review' }).click();
await page.locator('.rating-input label').nth(3).click();
await page.getByLabel('Your review').fill('Good value laptop for the price.');
await page.getByRole('button', { name: 'Submit review' }).click();
await page.getByText('Your review will appear after our team checks it').waitFor();
check('customer submits a review (waits for approval)', await page.getByText('Your review is waiting for approval.').waitFor({ timeout: 5000 }).then(() => true, () => false));
await page.getByRole('tab', { name: /Questions/ }).click();
await page.getByLabel('Your question').fill('Does it have a backlit keyboard?');
await page.getByRole('button', { name: 'Ask question' }).click();
await page.getByText('Your question will appear here with our answer').waitFor();
check('customer asks a question', true);

// Admin moderation
const admin = await browser.newPage({ viewport: { width: 1280, height: 900 } });
watch(admin, 'admin');
await admin.goto(base + '/admin.html');
await admin.getByLabel('Username or email').fill('admin');
await admin.getByLabel('Password').fill('secret-pass');
await admin.getByRole('button', { name: 'Sign in' }).click();
await admin.getByRole('heading', { name: 'Overview' }).waitFor({ timeout: 15000 });
await admin.locator('#admin-menu').getByRole('button', { name: 'Products', exact: true }).click().catch(() => {});
await admin.getByRole('button', { name: 'Reviews & Questions' }).click();
await admin.getByText('Good value laptop for the price.').waitFor();
await admin.getByRole('button', { name: 'Publish', exact: true }).click();
await admin.getByText('Published on the product page.').waitFor();
await admin.getByRole('button', { name: /^Questions/ }).click();
await admin.getByText('Does it have a backlit keyboard?').waitFor();
await admin.getByLabel('Answer').fill('Yes, it has a white backlit keyboard.');
await admin.getByRole('button', { name: 'Answer and publish' }).click();
await admin.getByText('Published on the product page.').waitFor();
check('admin publishes the review and answers the question', true);
await admin.locator('#admin-menu').getByRole('button', { name: 'Marketing' }).click().catch(() => {});
await admin.getByRole('button', { name: 'Flash Deal' }).click();
await admin.getByText(/Running until/).waitFor();
check('admin flash deal page shows the running deal', await admin.getByLabel('Include Lenovo LOQ 15 Gaming Laptop').isChecked());
await admin.getByRole('button', { name: 'End deal now' }).click();
await admin.getByText('Flash deal ended').waitFor();

await page.reload();
await page.getByText('Good value laptop for the price.').waitFor();
check('published review shows on the product page', await page.locator('.pdp-rating').isVisible());
await page.getByRole('tab', { name: /Questions/ }).click();
check('answer shows on the product page', await page.getByText('Yes, it has a white backlit keyboard.').isVisible());
await page.goto(base + '/#/');
await page.getByRole('heading', { name: 'Hot deals' }).waitFor();
check('ended flash deal is gone from the homepage', !(await page.locator('.flash-deal').count()));

// Phone layout: nothing wider than the screen
const phone = await browser.newPage({ viewport: { width: 375, height: 800 } });
watch(phone, 'phone');
for (const path of ['', '#/offers', '#/compare', '#/brands', '#/p/lenovo-loq-15', '#/products?g=laptop', '#/content/pages/warranty-policy']) {
  await phone.goto(base + '/' + path);
  await phone.waitForTimeout(700);
  const wide = await phone.evaluate(() => document.documentElement.scrollWidth);
  check(`phone fits ${path || 'home'}`, wide <= 375, String(wide));
}
// The draft-page check above asks for a page that must not be found.
const unexpected = problems.filter((p) => !p.endsWith('API 400: Page not found'));
check('no errors in the browser', unexpected.length === 0, unexpected.join(' | '));
await browser.close();
