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
check('robots.txt', robots.status === 200 && robots.text.includes('Disallow: /admin') && robots.text.includes('Sitemap: http://127.0.0.1:3001/sitemap.xml'));
check('admin panel served at /admin', (await get('/admin')).text.includes('admin'));
const old = await fetch(base + '/admin.html?x=1', { redirect: 'manual' });
check('old /admin.html link moves to /admin', old.status === 301 && old.headers.get('location') === '/admin?x=1');

// SEO fields set on the product in the admin panel take over the automatic ones.
const api = async (action, payload = {}, token) => {
  const res = await fetch(base + '/api', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify({ action, payload }) });
  const body = await res.json();
  if (!body.ok) throw new Error(body.error);
  return body.data;
};
const T = (await api('admin.sign_in', { login: 'admin', password: 'secret-pass' })).access_token;
const loq = (await api('admin.products', {}, T)).find((p) => p.id === 'lenovo-loq-15');
await api('admin.product.upsert', { product: { ...loq, seo: { title: 'Lenovo LOQ 15 RTX 4050 Gaming Laptop Best Price BD', description: 'Buy the Lenovo LOQ 15 with Core i5 and RTX 4050 in Bangladesh. Official warranty, fast delivery and EMI-free cash price.', keyword: 'lenovo loq 15', image_alt: 'Lenovo LOQ 15 front view' } } }, T);
const custom = await get('/p/lenovo-loq-15');
check('SEO title from the admin panel', title(custom.text) === 'Lenovo LOQ 15 RTX 4050 Gaming Laptop Best Price BD', title(custom.text));
check('meta description from the admin panel', meta(custom.text, 'description').startsWith('Buy the Lenovo LOQ 15 with Core i5'));
await api('admin.product.upsert', { product: { ...loq, seo: { keyword: 'lenovo loq 15', keywords: ['Gaming Laptop Price in Bangladesh', 'lenovo laptop', 'lenovo laptop'] } } }, T);
const tagged = (await api('admin.products', {}, T)).find((p) => p.id === 'lenovo-loq-15').seo.keywords;
check('related keywords are saved, lower case and without repeats', JSON.stringify(tagged) === '["gaming laptop price in bangladesh","lenovo laptop"]', JSON.stringify(tagged));
check('keywords meta tag on the product page', meta((await get('/p/lenovo-loq-15')).text, 'keywords') === 'lenovo loq 15, gaming laptop price in bangladesh, lenovo laptop');
let tooMany = '';
try { await api('admin.product.upsert', { product: { ...loq, seo: { keywords: Array.from({ length: 11 }, (_, i) => `word ${i}`) } } }, T); } catch (e) { tooMany = e.message; }
check('more than 10 related keywords are refused', /up to 10/.test(tooMany), tooMany);
await api('admin.product.upsert', { product: { ...loq, seo: { title: 'Lenovo LOQ 15 RTX 4050 Gaming Laptop Best Price BD', description: 'Buy the Lenovo LOQ 15 with Core i5 and RTX 4050 in Bangladesh. Official warranty, fast delivery and EMI-free cash price.', keyword: 'lenovo loq 15', image_alt: 'Lenovo LOQ 15 front view' } } }, T);
const { seo: _keepSeo, ...loqNoSeo } = loq;
await api('admin.product.upsert', { product: { ...loqNoSeo, features: ['  Connectivity:  Wireless ', 'Connectivity: Wireless', '', 'Spill-resistant design'] } }, T);
check('key features are saved, cleaned and sent to the shop', JSON.stringify((await api('shop.catalog')).products.find((p) => p.id === 'lenovo-loq-15').features) === '["Connectivity: Wireless","Spill-resistant design"]');
await api('admin.product.upsert', { product: { ...loqNoSeo, specs: [{ group: 'Main Features', name: ' Interface ', value: 'USB' }, { name: 'Warranty', value: '03 Year Warranty' }, { name: 'Dimensions', value: 'Height: 155 mm\nWidth: 450 mm' }, { name: '', value: 'x' }] } }, T);
const savedSpecs = (await api('shop.catalog')).products.find((p) => p.id === 'lenovo-loq-15').specs;
check('extra specification rows are saved, cleaned and sent to the shop', JSON.stringify(savedSpecs.map(({ group, name, value }) => [group, name, value])) === JSON.stringify([['Main Features', 'Interface', 'USB'], ['', 'Warranty', '03 Year Warranty'], ['', 'Dimensions', 'Height: 155 mm\nWidth: 450 mm']]), JSON.stringify(savedSpecs));
let longFeature = '';
try { await api('admin.product.upsert', { product: { ...loqNoSeo, features: ['x'.repeat(121)] } }, T); } catch (e) { longFeature = e.message; }
check('a too long key feature is refused', /120 characters/.test(longFeature), longFeature);
check('SEO fields kept when other fields are saved', (await api('admin.products', {}, T)).find((p) => p.id === 'lenovo-loq-15').seo.keyword === 'lenovo loq 15');
let refused = '';
try { await api('admin.product.upsert', { product: { ...loq, seo: { title: 'x'.repeat(71) } } }, T); } catch (e) { refused = e.message; }
check('too long SEO title is refused', /up to 70 characters/.test(refused), refused);
await api('admin.product.upsert', { product: { ...loq, seo: {} } }, T);
const autoPage = (await get('/p/lenovo-loq-15')).text;
check('empty SEO fields fall back to the automatic title', /Price in Bangladesh \| Computer Plus/.test(title(autoPage)));
check('automatic meta description starts with the product', meta(autoPage, 'description').startsWith('Buy Lenovo LOQ 15 Gaming Laptop at the best price in Bangladesh from Computer Plus.'), meta(autoPage, 'description'));
check('homepage title', title((await get('/')).text) === 'Computer Plus - Nationwide Computer, IT &amp; Accessories Retail Store In Bangladesh', title((await get('/')).text));
await api('admin.settings.save', { site_title: 'Computer Plus | Laptop & PC Shop in Dhaka', site_description: 'Laptops, desktops and accessories with official warranty.' }, T);
const home = (await get('/')).text;
check('site title from Store Settings', title(home) === 'Computer Plus | Laptop &amp; PC Shop in Dhaka' && meta(home, 'description') === 'Laptops, desktops and accessories with official warranty.', title(home));
check('site title is sent to the storefront', (await api('shop.catalog')).settings.site_title === 'Computer Plus | Laptop & PC Shop in Dhaka');
await api('admin.settings.save', { site_title: '', site_description: '' }, T);
check('empty site title falls back to the built-in one', title((await get('/')).text).startsWith('Computer Plus - Nationwide'));
