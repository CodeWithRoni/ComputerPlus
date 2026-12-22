// Search engines and link previews (Google, Facebook, WhatsApp) read the page before any JavaScript runs.
// So every store page is sent as index.html with its own title, description, canonical address, preview
// image and, for products, structured data (price, stock, rating). Also /sitemap.xml and /robots.txt.
import { readFile, stat } from 'node:fs/promises';
import { pool, query } from './db.js';
import { autoDescription, autoTitle } from '../../supabase/functions/geargrid-api/seo-auto.js';

const indexFile = new URL('../../dist/index.html', import.meta.url);
let template = '';
let templateTime = 0;
async function indexHtml() {
  const info = await stat(indexFile);
  if (!template || info.mtimeMs !== templateTime) {
    template = await readFile(indexFile, 'utf8');
    templateTime = info.mtimeMs;
  }
  return template;
}

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plain = (value, max) => {
  const text = String(value ?? '').replace(/^#+\s*/gm, '').replace(/^[-*•]\s+/gm, '').replace(/\s+/g, ' ').trim();
  return text.length > max ? text.slice(0, max - 1).replace(/\s+\S*$/, '') + '…' : text;
};
const httpsImage = (value) => (/^https:\/\/[^\s"'<>]+$/i.test(String(value || '')) ? value : '');

// Pages people search for, and pages only for the visitor (kept out of search results).
const publicPage = /^\/(?:products|brands|offers|blog|pc-builder)?$/;
const privatePage = /^\/(?:account(?:\/.*)?|cart|checkout|track|wishlist|compare|done\/[^/]+)$/;

async function shopName() {
  const [{ settings }] = await query(pool, 'select settings from store_settings where singleton = 1');
  return { name: settings.shop_name || process.env.SHOP_NAME || 'Computer Plus', settings };
}

async function describe(path, params, origin) {
  const { name: shop, settings } = await shopName();
  const page = {
    status: 200, index: true, title: settings.site_title || `${shop} - Nationwide Computer, IT & Accessories Retail Store In Bangladesh`,
    description: settings.site_description || settings.banner_text || 'Computer, IT and networking products in Bangladesh — order online, cash on delivery or bKash.',
    image: httpsImage(settings.banner_image) || new URL('/apple-touch-icon.png', origin).href,
    canonical: new URL(path, origin).href, type: 'website', data: null,
  };

  const product = /^\/p\/([^/]+)$/.exec(path);
  if (product) {
    const id = decodeURIComponent(product[1]);
    const [p] = await query(pool, `select p.id, p.name, p.sku, p.description, p.price, p.compare_at_price, p.stock, p.image, p.gallery, p.seo,
      b.name as brand, coalesce(c.name, g.name) as category,
      (select round(avg(rating)::numeric, 1) from product_reviews r where r.product_id = p.id and r.status = 'published') as rating,
      (select count(*) from product_reviews r where r.product_id = p.id and r.status = 'published') as reviews
      from products p left join product_brands b on b.id = p.brand_id left join product_groups g on g.id = p.group_id
      left join product_categories c on c.group_id = p.group_id and c.id = p.category_id
      where p.id = $1 and p.active`, [id]);
    if (!p) return { ...page, status: 404, index: false, title: `Product not found | ${shop}` };
    const url = new URL(`/p/${encodeURIComponent(p.id)}`, origin).href;
    return {
      ...page, type: 'product', canonical: url,
      title: p.seo?.title || autoTitle(p, shop),
      description: p.seo?.description || autoDescription(p, shop),
      keywords: [p.seo?.keyword, ...(p.seo?.keywords || [])].filter(Boolean),
      image: httpsImage(p.image) || page.image,
      data: {
        '@context': 'https://schema.org', '@type': 'Product', name: p.name, url, sku: p.sku || p.id,
        ...(httpsImage(p.image) ? { image: [p.image, ...(p.gallery || []).filter(httpsImage)] } : {}),
        ...(p.description ? { description: plain(p.description, 500) } : {}),
        ...(p.brand ? { brand: { '@type': 'Brand', name: p.brand } } : {}),
        ...(p.category ? { category: p.category } : {}),
        offers: {
          '@type': 'Offer', url, priceCurrency: 'BDT', price: Number(p.price).toFixed(2),
          availability: p.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
          itemCondition: 'https://schema.org/NewCondition', seller: { '@type': 'Organization', name: shop },
        },
        ...(p.reviews > 0 ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: Number(p.rating), reviewCount: p.reviews } } : {}),
      },
    };
  }

  const content = /^\/content\/(pages|articles)\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(path);
  if (content) {
    const [row] = await query(pool, `select data from admin_workspace_records where section = $1 and data->>'slug' = $2
      and data->>'status' = 'Published' order by updated_at desc limit 1`, [content[1], content[2]]);
    if (!row) return { ...page, status: 404, index: false, title: `Page not found | ${shop}` };
    return { ...page, type: content[1] === 'articles' ? 'article' : 'website', title: `${row.data.title} | ${shop}`,
      description: plain(row.data.notes, 155) || page.description };
  }

  if (privatePage.test(path)) return { ...page, index: false };
  if (!publicPage.test(path)) return { ...page, status: 404, index: false, title: `Page not found | ${shop}` };

  if (path === '/products') {
    // Category and brand pages: their own title and a canonical address with only those filters.
    const g = params.get('g') || '', c = params.get('c') || '', b = params.get('b') || '';
    const [names] = await query(pool, `select (select name from product_groups where id = $1) as g,
      (select name from product_categories where group_id = $1 and id = $2) as c,
      (select name from product_brands where id = $3) as b`, [g, c, b]);
    const canonical = new URL('/products', origin);
    if (names.g) canonical.searchParams.set('g', g);
    if (names.c) canonical.searchParams.set('c', c);
    if (names.b) canonical.searchParams.set('b', b);
    const subject = [names.b, names.c || names.g].filter(Boolean).join(' ');
    if (params.get('q')) return { ...page, index: false, title: `Search: ${params.get('q')} | ${shop}`, canonical: canonical.href };
    return { ...page, canonical: canonical.href,
      title: subject ? `${subject} Price in Bangladesh | ${shop}` : `All products | ${shop}`,
      description: subject ? `Buy ${subject} at the best price in Bangladesh from ${shop}. Compare specifications and order online with delivery across Bangladesh.` : page.description };
  }
  const titles = { '/brands': 'All brands', '/offers': 'Latest offers and flash deals', '/blog': 'Tech tips & guides', '/pc-builder': 'PC Builder: build your own PC' };
  return { ...page, title: titles[path] ? `${titles[path]} | ${shop}` : page.title };
}

/** The store's index.html with this page's title, description, preview and structured data. */
export async function storePage(path, search, origin) {
  const page = await describe(path, new URLSearchParams(search), origin);
  const tags = [
    `<link rel="canonical" href="${escapeHtml(page.canonical)}" />`,
    page.index ? '' : '<meta name="robots" content="noindex" />',
    page.keywords?.length ? `<meta name="keywords" content="${escapeHtml(page.keywords.join(', '))}" />` : '',
    `<meta property="og:type" content="${page.type}" />`,
    `<meta property="og:title" content="${escapeHtml(page.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(page.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(page.canonical)}" />`,
    `<meta property="og:image" content="${escapeHtml(page.image)}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    page.data ? `<script type="application/ld+json">${JSON.stringify(page.data).replace(/</g, '\\u003c')}</script>` : '',
  ].filter(Boolean).join('\n    ');
  const html = (await indexHtml())
    .replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(page.title)}</title>`)
    .replace(/<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${escapeHtml(page.description)}" />`)
    .replace('</head>', `    ${tags}\n  </head>`);
  return { status: page.status, html };
}

export async function sitemap(origin) {
  const [products, groups, categories, brands, content] = await Promise.all([
    query(pool, 'select id, created_at from products where active order by created_at desc, id limit 45000'),
    query(pool, 'select distinct group_id as id from products where active and group_id is not null'),
    query(pool, 'select distinct group_id, category_id from products where active and category_id is not null'),
    query(pool, 'select distinct brand_id as id from products where active and brand_id is not null'),
    query(pool, `select section, data->>'slug' as slug, updated_at from admin_workspace_records
      where section in ('pages', 'articles') and data->>'status' = 'Published'`),
  ]);
  const url = (path, lastmod) => `  <url><loc>${escapeHtml(new URL(path, origin).href)}</loc>${lastmod ? `<lastmod>${new Date(lastmod).toISOString().slice(0, 10)}</lastmod>` : ''}</url>`;
  const params = (entries) => '/products?' + new URLSearchParams(entries).toString();
  const lines = [
    url('/'), url('/products'), url('/offers'), url('/brands'), url('/pc-builder'),
    ...(content.some((row) => row.section === 'articles') ? [url('/blog')] : []),
    ...groups.map(({ id }) => url(params({ g: id }))),
    ...categories.map(({ group_id, category_id }) => url(params({ g: group_id, c: category_id }))),
    ...brands.map(({ id }) => url(params({ b: id }))),
    ...products.map(({ id, created_at }) => url(`/p/${encodeURIComponent(id)}`, created_at)),
    ...content.map(({ section, slug, updated_at }) => url(`/content/${section}/${slug}`, updated_at)),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${lines.join('\n')}\n</urlset>\n`;
}

export function robots(origin) {
  return ['User-agent: *', 'Disallow: /admin', 'Disallow: /api', 'Disallow: /account', 'Disallow: /cart',
    'Disallow: /checkout', 'Disallow: /compare', 'Disallow: /done/', 'Disallow: /pay/', 'Disallow: /courier/', '', `Sitemap: ${new URL('/sitemap.xml', origin).href}`, ''].join('\n');
}
