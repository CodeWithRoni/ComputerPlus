// Recommended picture sizes for every image the admin can set. Each entry says how big to make
// the file, what shape it should be, which formats work, and where it shows up on the site.
const square = 'Square (1 : 1)';

export const imageSpecs = {
  product: {
    title: 'Product main picture', width: 500, height: 500, shape: square, formats: 'JPG, WebP or PNG', weight: 'best under 150 KB',
    note: 'Product in the middle of a plain white background, filling about 80% of the frame. Used on product cards, the product page, zoom and Google results.',
  },
  gallery: {
    title: 'Extra product pictures', width: 500, height: 500, shape: square, formats: 'JPG, WebP or PNG', weight: 'best under 150 KB',
    note: 'Other angles, ports, box contents. Use the same size as the main picture so the thumbnails line up.',
  },
  header_logo: {
    title: 'Header logo', width: 600, height: 180, shape: 'Wide (10 : 3)', formats: 'PNG or WebP with a transparent background',
    note: 'Shown about 138 × 42 px in the top bar (35 px tall on phones). Crop away empty space around the logo.',
  },
  favicon: {
    title: 'Browser tab icon (favicon)', width: 512, height: 512, shape: square, formats: 'PNG or .ico',
    note: 'Shown at 16–32 px in browser tabs, bookmarks and phone home screens. Use the simple mark, no small text.',
  },
  slide: {
    title: 'Homepage slide', width: 1280, height: 440, shape: 'Wide (32 : 11)', formats: 'JPG or WebP', weight: 'best under 400 KB',
    note: 'Fills the whole slider and is cut to this shape. On phones it is much smaller, so keep text and products near the middle and large.',
  },
  banner_image: {
    title: 'Homepage banner picture', width: 800, height: 600, shape: 'Landscape (4 : 3)', formats: 'PNG or WebP with a transparent background',
    note: 'Sits on the right half of the banner beside the title text (only when there are no slides). A product cut-out without background looks best.',
  },
  footer_logo: {
    title: 'Footer logo', width: 600, height: 180, shape: 'Wide (10 : 3)', formats: 'PNG or WebP with a transparent background',
    note: 'Shown 38 px tall and up to 180 px wide at the bottom of every page. The header logo file works here too.',
  },
  payment_image: {
    title: 'Footer payment methods picture', width: 1600, height: 180, shape: 'Very wide (about 9 : 1)', formats: 'PNG or WebP',
    note: 'Shown in the middle of the footer\'s bottom bar. The SSLCommerz "Pay With" banner is set by default; clear the box to hide it.',
  },
  email_logo: {
    title: 'Email logo or icon', width: 96, height: 96, shape: square, formats: 'PNG or JPG (many email apps do not show WebP or SVG)',
    note: 'Shown 48 × 48 px beside the shop name in emails sent to customers.',
  },
  brand_logo: {
    title: 'Brand logo', width: 400, height: 200, shape: 'Wide (2 : 1)', formats: 'PNG or WebP, transparent or white background',
    note: 'Shown on the Brands page, in the homepage "Popular brands" row and on product pages. Leave a little space around the logo.',
  },
};

export const uploadLimit = 'Up to 3 MB';

// Compares a loaded picture with its recommended size and says whether it fits.
export function checkImage(spec, width, height) {
  if (!spec || !width || !height) return null;
  const want = spec.width / spec.height;
  const off = Math.abs(width / height - want) / want;
  const text = `Your picture: ${width} × ${height} px`;
  if (off > 0.08) return { ok: false, text: `${text} — a different shape, so it will be cut or show empty space. Use ${spec.width} × ${spec.height} px.` };
  if (width < spec.width * 0.8) return { ok: false, text: `${text} — smaller than recommended, it may look blurry.` };
  return { ok: true, text: `${text} — good fit.` };
}
