// Automatic SEO text built from a product's own details. The admin panel shows it as the suggestion in
// each SEO box, and the server uses the same text for any box left empty, so the preview always
// matches what Google sees.

export const plainText = (value) => String(value ?? '').replace(/^#+\s*/gm, '').replace(/^[-*•]\s+/gm, '')
  .replace(/\s+/g, ' ').trim();

// Cuts text at a word boundary so it fits in max characters.
function fit(text, max) {
  if (text.length <= max) return text;
  return text.slice(0, max + 1).replace(/\s+\S*$/, '').replace(/[\s,;:.\-–|]+$/, '');
}

export function autoTitle({ name }, shop) {
  const product = String(name || '').trim() || 'Product name';
  for (const text of [`${product} Price in Bangladesh | ${shop}`, `${product} Price in BD | ${shop}`, `${product} Price in Bangladesh`])
    if (text.length <= 65) return text;
  return fit(`${product} Price in BD`, 65);
}

export function autoDescription({ name, description, brand }, shop) {
  const product = String(name || '').trim() || 'this product';
  const lead = `Buy ${product}${brand && !product.toLowerCase().includes(String(brand).toLowerCase()) ? ` by ${brand}` : ''} at the best price in Bangladesh from ${shop}.`;
  const details = plainText(description);
  const tail = details ? ` ${details}` : ' Genuine product with warranty and fast delivery across Bangladesh.';
  const text = fit(lead + tail, 158);
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

export function autoImageAlt({ name, brand }) {
  const product = String(name || '').trim();
  if (!product) return '';
  return fit(brand && !product.toLowerCase().includes(String(brand).toLowerCase()) ? `${brand} ${product}` : product, 125);
}

// Search phrases people are likely to type for this product, best first.
export function keywordIdeas({ name, sku, brand, category }) {
  const lower = (text) => String(text || '').toLowerCase().replace(/[^\p{L}\p{N}\s.+-]/gu, ' ').replace(/\s+/g, ' ').trim();
  const words = lower(name).split(' ').filter(Boolean);
  const modelAt = words.findIndex((word, i) => i > 0 && /\d/.test(word));
  const short = words.slice(0, modelAt > 0 ? modelAt + 1 : Math.min(words.length, 3)).join(' ');
  const cat = lower(category);
  const make = lower(brand) || (words[0] && !/\d/.test(words[0]) ? words[0] : '');
  const ideas = [
    short,
    cat && short && !short.includes(cat) ? `${short} ${cat}` : '',
    short ? `${short} price in bangladesh` : '',
    make && cat && make !== cat ? `${make} ${cat}` : '',
    cat ? `${cat} price in bangladesh` : '',
    words.length > 2 ? words.join(' ') : '',
    lower(name).includes(lower(sku).replace(/-/g, ' ')) ? '' : lower(sku),
    cat ? `best ${cat} in bangladesh` : '',
    make ? `${make} bangladesh` : '',
  ];
  return [...new Set(ideas.map((idea) => idea.trim()).filter((idea) => idea.length > 1 && idea.length <= 60))].slice(0, 9);
}
