// API checks for reviews, questions, flash deal, content lists and the catalog seed.
// Runs after smoke.mjs on the same database (it reuses buyer@example.com and the cpu-a product).
const base = process.argv[2] || 'http://127.0.0.1:3001';
async function api(action, payload = {}, token) {
  const headers = { 'Content-Type': 'application/json', Origin: base };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(base + '/api', { method: 'POST', headers, body: JSON.stringify({ action, payload }) });
  const body = await res.json();
  if (!body.ok) throw Object.assign(new Error(`${action}: ${res.status} ${body.error}`), { status: res.status });
  return body.data;
}
const check = (label, condition, detail = '') => {
  console.log((condition ? 'PASS ' : 'FAIL ') + label + (detail ? ' — ' + detail : ''));
  if (!condition) process.exitCode = 1;
};
const expectError = async (label, promise, pattern) => {
  try { await promise; check(label, false, 'no error'); } catch (error) { check(label, pattern.test(error.message), error.message); }
};

const T = (await api('admin.sign_in', { login: 'admin', password: 'secret-pass' })).access_token;
const C = (await api('customer.sign_in', { email: 'buyer@example.com', password: 'buyer-pass-1' })).access_token;

// Seeded catalog
const catalog = await api('shop.catalog');
check('seed: 14+ categories with subcategories', catalog.groups.length >= 14 && catalog.groups.find((g) => g.id === 'laptop')?.categories.length >= 5);
check('seed: brands and filters', catalog.brands.length >= 80 && catalog.attributes.find((a) => a.name === 'RAM')?.values.length >= 6);
check('catalog products carry rating fields', catalog.products.every((p) => p.reviews === 0 && p.rating === null));
check('draft pages are not public', Array.isArray(catalog.pages) && catalog.pages.length === 0);

// Reviews
await expectError('review needs sign-in', api('customer.review.save', { product_id: 'cpu-a', rating: 5, body: 'Great' }), /log in/);
await expectError('rating must be 1-5', api('customer.review.save', { product_id: 'cpu-a', rating: 6, body: 'Great' }, C), /1 to 5/);
await expectError('review text required', api('customer.review.save', { product_id: 'cpu-a', rating: 4, body: '  ' }, C), /Write your review/);
await expectError('review unknown product', api('customer.review.save', { product_id: 'nope', rating: 4, body: 'Hi' }, C), /not available/);
check('review saved as pending', (await api('customer.review.save', { product_id: 'cpu-a', rating: 4, body: 'Fast and cool.' }, C)).status === 'pending');
let feedback = await api('shop.feedback', { product_id: 'cpu-a' }, C);
check('pending review hidden from public, visible to author', feedback.reviews.length === 0 && feedback.mine?.status === 'pending' && feedback.mine.rating === 4);
check('anonymous feedback has no "mine"', (await api('shop.feedback', { product_id: 'cpu-a' })).mine === null);
await api('customer.review.save', { product_id: 'cpu-a', rating: 5, body: 'Updated: excellent.' }, C);
let pending = await api('admin.feedback.list', { kind: 'reviews', status: 'pending' }, T);
check('editing keeps one review', pending.length === 1 && pending[0].rating === 5 && pending[0].product === 'CPU-A test');
await api('admin.feedback.moderate', { kind: 'reviews', id: pending[0].id, status: 'published' }, T);
feedback = await api('shop.feedback', { product_id: 'cpu-a' });
check('published review is public with short name', feedback.reviews.length === 1 && feedback.reviews[0].name === 'Rahim U.' && feedback.reviews[0].rating === 5);
check('verified buyer flag (order was delivered in smoke test)', typeof feedback.reviews[0].verified === 'boolean', String(feedback.reviews[0].verified));
const rated = (await api('shop.catalog')).products.find((p) => p.id === 'cpu-a');
check('catalog shows average rating', rated.rating === 5 && rated.reviews === 1);

// Questions
await expectError('question needs sign-in', api('customer.question.ask', { product_id: 'cpu-a', question: 'Cooler included?' }), /log in/);
await api('customer.question.ask', { product_id: 'cpu-a', question: 'Is a cooler included?' }, C);
pending = await api('admin.feedback.list', { kind: 'questions', status: 'pending' }, T);
check('question waits for an answer', pending.length === 1 && (await api('shop.feedback', { product_id: 'cpu-a' })).questions.length === 0);
await expectError('cannot publish without answer', api('admin.feedback.moderate', { kind: 'questions', id: pending[0].id, status: 'published' }, T), /Write an answer/);
await api('admin.feedback.moderate', { kind: 'questions', id: pending[0].id, status: 'published', answer: 'Yes, a stock cooler is in the box.' }, T);
feedback = await api('shop.feedback', { product_id: 'cpu-a' });
check('answered question is public', feedback.questions.length === 1 && feedback.questions[0].answer.startsWith('Yes') && feedback.questions[0].name === 'Rahim');
const counts = await api('admin.feedback.counts', {}, T);
check('feedback counts', counts.some((row) => row.kind === 'reviews' && row.status === 'published' && row.count === 1));
await expectError('customer cannot moderate', api('admin.feedback.list', { kind: 'reviews' }, C), /Unauthorized/);

// Flash deal
await expectError('flash deal needs products', api('admin.flash_deal.save', { title: 'Weekend deal', ends_at: new Date(Date.now() + 3600e3).toISOString(), product_ids: [] }, T), /at least one/);
await expectError('flash deal end within a year', api('admin.flash_deal.save', { title: 'X', ends_at: '2099-01-01T00:00:00Z', product_ids: ['cpu-a'] }, T), /next year/);
const ends = new Date(Date.now() + 3600e3).toISOString();
await api('admin.flash_deal.save', { title: 'Weekend deal', ends_at: ends, product_ids: ['cpu-a', 'cpu-a'] }, T);
const deal = (await api('shop.catalog')).settings.flash_deal;
check('flash deal published to storefront', deal.title === 'Weekend deal' && deal.ends_at === ends && deal.product_ids.length === 1);

// Pages and articles
const pages = await api('admin.workspace.list', { section: 'pages' }, T);
const warranty = pages.find((row) => row.data.slug === 'warranty-policy');
check('seeded draft pages exist', pages.length === 7 && warranty?.data.status === 'Draft');
await api('admin.workspace.save', { id: warranty.id, section: 'pages', data: { ...warranty.data, status: 'Published' } }, T);
check('published page appears in catalog list', (await api('shop.catalog')).pages.some((p) => p.slug === 'warranty-policy' && p.title === 'Warranty Policy'));
check('page content readable', (await api('shop.content', { section: 'pages', slug: 'warranty-policy' })).body.includes('## How to claim warranty'));
await api('admin.workspace.save', { section: 'articles', data: { status: 'Published', title: 'How to choose a UPS', slug: 'how-to-choose-a-ups', notes: '## Start with watts\nAdd up the power your PC and monitor use.' } }, T);
const articles = await api('shop.content.list', { section: 'articles' });
check('article list with excerpt', articles.length === 1 && articles[0].excerpt.startsWith('Start with watts') && articles[0].slug === 'how-to-choose-a-ups');
await expectError('unknown content section', api('shop.content.list', { section: 'returns' }), /Unknown content/);

// More product pictures and homepage slides
const cpu = (await api('admin.products', {}, T)).find((p) => p.id === 'cpu-a');
await api('admin.product.upsert', { product: { ...cpu, image: 'https://img.example.com/cpu-1.jpg', gallery: ['https://img.example.com/cpu-2.jpg', '', 'https://img.example.com/cpu-2.jpg'] } }, T);
check('product pictures: main first, then gallery (no blanks or repeats)',
  JSON.stringify((await api('shop.catalog')).products.find((p) => p.id === 'cpu-a').images) === '["https://img.example.com/cpu-1.jpg","https://img.example.com/cpu-2.jpg"]');
const kept = (await api('admin.products', {}, T)).find((p) => p.id === 'cpu-a');
await api('admin.product.upsert', { product: { ...kept, gallery: undefined, name: kept.name } }, T);
check('saving without gallery keeps pictures', (await api('shop.catalog')).products.find((p) => p.id === 'cpu-a').images.length === 2);
await expectError('picture must be HTTPS', api('admin.product.upsert', { product: { ...kept, gallery: ['http://insecure.example.com/x.jpg'] } }, T), /HTTPS/);
await expectError('too many pictures', api('admin.product.upsert', { product: { ...kept, gallery: Array(9).fill('https://img.example.com/a.jpg') } }, T), /up to 8/);
await api('admin.settings.save', { banner_slides: [{ image: 'https://img.example.com/slide.jpg', link: '/products?g=laptop', alt: 'Laptop deals' }, { image: 'https://img.example.com/s2.jpg' }] }, T);
const slides = (await api('shop.catalog')).settings.banner_slides;
await expectError('slide link must be safe', api('admin.settings.save', { banner_slides: [{ image: 'https://img.example.com/s.jpg', link: 'javascript:alert(1)' }] }, T), /HTTPS/);
check('homepage slides saved', slides.length === 2 && slides[0].link === '/products?g=laptop' && slides[1].link === '');
await expectError('slide needs an image', api('admin.settings.save', { banner_slides: [{ image: 'not a link' }] }, T), /HTTPS/);
await api('admin.settings.save', { banner_slides: [] }, T);
