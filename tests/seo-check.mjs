// What search engines and link previews see: each page's own title, description, canonical address and
// product data, plus sitemap.xml and robots.txt. Runs after demo-data.mjs (uses lenovo-loq-15 and the
// warranty-policy page published by feature-smoke.mjs).
const base = process.argv[2] || 'http://127.0.0.1:3001';
const check = (label, condition, detail = '') => {
  console.log((condition ? 'PASS ' : 'FAIL ') + label + (detail ? ' — ' + detail : ''));
  if (!condition) process.exitCode = 1;
};
const get = async (path) => { const res = await fetch(base + path); return { status: res.status, type: res.headers.get('content-type'), text: await res.text() }; };
const title = (html) => /<title>([^<]*)<\/title>/.exec(html)?.[1];
const meta = (html, name) => new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`).exec(html)?.[1];

const product = await get('/p/lenovo-loq-15');
check('product page loads', product.status === 200 && product.text.includes('id="root"'));
check('product title', /Lenovo LOQ.* Price in Bangladesh \| Computer Plus/.test(title(product.text)), title(product.text));
check('product canonical', product.text.includes('<link rel="canonical" href="http://127.0.0.1:3001/p/lenovo-loq-15" />'));
check('product preview tags', meta(product.text, 'og:type') === 'product' && /Lenovo LOQ/.test(meta(product.text, 'og:title')));
const data = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(product.text)?.[1] || '{}');
check('product structured data', data['@type'] === 'Product' && data.offers?.priceCurrency === 'BDT' && Number(data.offers.price) > 0
  && data.offers.availability === 'https://schema.org/InStock' && data.brand?.name === 'Lenovo', JSON.stringify(data.offers));
check('product rating in structured data', data.aggregateRating?.reviewCount > 0, JSON.stringify(data.aggregateRating));
check('only one title and description', product.text.match(/<title>/g).length === 1 && product.text.match(/name="description"/g).length === 1);

const missing = await get('/p/no-such-product');
check('missing product is 404 and not indexed', missing.status === 404 && missing.text.includes('noindex') && missing.text.includes('id="root"'));
check('unknown address is 404', (await get('/no-such-page')).status === 404);
check('missing file is 404', (await get('/assets/missing.js')).status === 404);

const category = await get('/products?g=laptop&c=gaming-laptop&sort=price&f=x');
check('category title', title(category.text) === 'Gaming Laptop Price in Bangladesh | Computer Plus', title(category.text));
check('category canonical drops sorting and filters', category.text.includes('href="http://127.0.0.1:3001/products?g=laptop&amp;c=gaming-laptop"'));
const search = await get('/products?q=lenovo');
check('search results are not indexed', search.status === 200 && search.text.includes('noindex'));
check('account pages are not indexed', (await get('/account/login')).text.includes('noindex'));

const page = await get('/content/pages/warranty-policy');
check('published page has its title', title(page.text) === 'Warranty Policy | Computer Plus', title(page.text));
check('draft or unknown page is 404', (await get('/content/pages/refund-policy')).status === 404);
const hostile = await get('/products?q=%3C/title%3E%3Cscript%3Ealert(1)%3C/script%3E');
check('search words are escaped', !hostile.text.includes('<script>alert(1)') && hostile.text.includes('&lt;/title&gt;'));

const sitemap = await get('/sitemap.xml');
check('sitemap', sitemap.status === 200 && /xml/.test(sitemap.type) && sitemap.text.includes('<loc>http://127.0.0.1:3001/p/lenovo-loq-15</loc>')
  && sitemap.text.includes('/content/pages/warranty-policy') && sitemap.text.includes('/products?g=laptop&amp;c=gaming-laptop')
  && !sitemap.text.includes('refund-policy'));
const robots = await get('/robots.txt');
check('robots.txt', robots.status === 200 && robots.text.includes('Disallow: /admin.html') && robots.text.includes('Sitemap: http://127.0.0.1:3001/sitemap.xml'));
check('admin page still served', (await get('/admin.html')).text.includes('admin'));
