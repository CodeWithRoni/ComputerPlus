export function httpsUrl(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  let url;
  try { url = new URL(text); } catch { throw new Error('Enter a valid HTTPS URL'); }
  if (url.protocol !== 'https:' || url.username || url.password || text.length > 2000)
    throw new Error('Enter a valid HTTPS URL');
  return url.href;
}

// A store page (/products?…, /p/<id>, /offers, /brands, /pc-builder; older settings wrote them as #/…) or an HTTPS address.
function bannerDestination(link) {
  if (link.length <= 2000 && /^#?\/(?:products(?:\?[^#]*)?|p\/[^/?#]+|offers|brands|pc-builder)$/.test(link)) return link;
  return httpsUrl(link);
}

export function cleanSettings(payload) {
  const limit = Number(payload.low_stock_threshold ?? 5);
  if (!Number.isInteger(limit) || limit < 0 || limit > 100000)
    throw new Error('Low stock threshold must be a whole number from 0 to 100,000');
  const bannerLink = String(payload.banner_link || '').trim();
  const slides = Array.isArray(payload.banner_slides) ? payload.banner_slides : [];
  if (slides.length > 6) throw new Error('The homepage can show up to 6 slides');
  const cleaned = {
    shop_name: String(payload.shop_name || '').trim().slice(0, 80),
    low_stock_threshold: limit,
    // Browser title and search-result text for the homepage (empty = the built-in ones).
    site_title: String(payload.site_title || '').replace(/\s+/g, ' ').trim().slice(0, 120),
    site_description: String(payload.site_description || '').replace(/\s+/g, ' ').trim().slice(0, 200),
    header_logo: httpsUrl(payload.header_logo),
    favicon: httpsUrl(payload.favicon),
    banner_image: httpsUrl(payload.banner_image),
    banner_title: String(payload.banner_title || '').trim().slice(0, 100),
    banner_text: String(payload.banner_text || '').trim().slice(0, 250),
    banner_button: String(payload.banner_button || '').trim().slice(0, 40),
    banner_link: bannerDestination(bannerLink),
    // Picture slides above the homepage banner, each with an optional link and description.
    banner_slides: slides.map((slide, index) => {
      const image = httpsUrl(slide?.image);
      if (!image) throw new Error(`Slide ${index + 1} needs an HTTPS image`);
      return { image, link: bannerDestination(String(slide.link || '').trim()), alt: String(slide.alt || '').trim().slice(0, 120) };
    }),
  };
  return Object.fromEntries(Object.entries(cleaned).filter(([key]) => Object.hasOwn(payload, key)));
}

function footerLink(value) {
  const text = String(value || '').trim();
  if (text.length <= 2000 && /^#?\/(?:[a-z0-9_\/-]+)?(?:\?[^#]*)?$/i.test(text) && !text.startsWith('//')) return text;
  return httpsUrl(text);
}

export function cleanFooter(payload) {
  const field = (name, max = 100) => String(payload[name] || '').trim().slice(0, max);
  const links = Array.isArray(payload.links) ? payload.links : [];
  if (links.length > 18) throw new Error('The footer can contain up to 18 navigation links');
  const email = field('email', 254);
  const phone = field('phone', 32);
  if (email && !/^[^\s@?#]+@[^\s@?#]+\.[^\s@?#]+$/.test(email)) throw new Error('Enter a valid contact email');
  if (phone && !/^\+?[\d ()-]{3,31}$/.test(phone)) throw new Error('Enter a valid support phone number');

  return {
    support_heading: field('support_heading'), links_heading: field('links_heading'),
    contact_heading: field('contact_heading'), support_hours: field('support_hours'), phone,
    locator_label: field('locator_label'), locator_title: field('locator_title'), locator_url: footerLink(payload.locator_url),
    company: field('company'), address: field('address', 450), email, email_label: field('email_label'),
    logo: httpsUrl(payload.logo), payment_image: httpsUrl(payload.payment_image),
    links: links.map((item) => ({
      label: String(item?.label || '').trim().slice(0, 100), url: footerLink(item?.url),
    })).filter(({ label, url }) => label && url),
    app_prompt: field('app_prompt'), play_label: field('play_label'), play_url: httpsUrl(payload.play_url),
    app_store_label: field('app_store_label'), app_store_url: httpsUrl(payload.app_store_url),
    facebook: httpsUrl(payload.facebook), whatsapp: httpsUrl(payload.whatsapp),
    instagram: httpsUrl(payload.instagram), youtube: httpsUrl(payload.youtube),
    copyright: field('copyright', 200), powered_by: field('powered_by', 150),
    powered_url: footerLink(payload.powered_url),
  };
}

export function cleanFlashDeal(payload) {
  const title = String(payload.title || '').trim().slice(0, 80);
  const ids = Array.isArray(payload.product_ids) ? payload.product_ids : [];
  if (ids.length > 12 || ids.some((id) => typeof id !== 'string' || !id || id.length > 191))
    throw new Error('Choose up to 12 products for the flash deal');
  const products = [...new Set(ids)];
  if (!payload.ends_at) return { title, ends_at: '', product_ids: products };
  const ends = new Date(payload.ends_at);
  if (Number.isNaN(ends.getTime()) || ends.getTime() > Date.now() + 366 * 24 * 3600 * 1000)
    throw new Error('Choose an end time within the next year');
  if (!products.length) throw new Error('Choose at least one product for the flash deal');
  return { title, ends_at: ends.toISOString(), product_ids: products };
}
