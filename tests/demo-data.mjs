// Fills the seeded test store with sample products, offers, reviews, a flash deal and pages, for screenshots.
const base = process.argv[2] || 'http://127.0.0.1:3001';
async function api(action, payload = {}, token) {
  const headers = { 'Content-Type': 'application/json', Origin: base };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(base + '/api', { method: 'POST', headers, body: JSON.stringify({ action, payload }) });
  const body = await res.json();
  if (!body.ok) throw new Error(`${action}: ${body.error}`);
  return body.data;
}
const T = (await api('admin.sign_in', { login: 'admin', password: 'secret-pass' })).access_token;
const store = await api('admin.store', {}, T);
const gid = (name) => store.groups.find((g) => g.name === name).id;
const cid = (group, name) => store.groups.find((g) => g.name === group).categories.find((c) => c.name === name).id;
const value = (attr, name) => store.attributes.find((a) => a.name === attr).values.find((v) => v.name === name).id;
const laptops = [
  ['lenovo-loq-15', 'Lenovo LOQ 15 Gaming Laptop', 'lenovo', 132500, 139000, ['Intel Core i5', '16GB', '512GB', 'NVIDIA GeForce RTX 4050', '15.6"', '144Hz', 'IPS', 'Windows 11 Home']],
  ['asus-tuf-a15', 'ASUS TUF Gaming A15', 'asus', 145000, 152000, ['AMD Ryzen 7', '16GB', '1TB', 'NVIDIA GeForce RTX 4060', '15.6"', '144Hz', 'IPS', 'Windows 11 Home']],
  ['hp-victus-16', 'HP Victus 16 Gaming Laptop', 'hp', 158900, null, ['Intel Core i7', '16GB', '1TB', 'NVIDIA GeForce RTX 4060', '16"', '165Hz', 'IPS', 'Windows 11 Home']],
  ['msi-thin-15', 'MSI Thin 15 Gaming Laptop', 'msi', 104500, 112000, ['Intel Core i5', '8GB', '512GB', 'NVIDIA GeForce RTX 3050', '15.6"', '144Hz', 'IPS', 'FreeDOS']],
  ['acer-nitro-v', 'Acer Nitro V 15', 'acer', 118000, null, ['Intel Core i5', '16GB', '512GB', 'NVIDIA GeForce RTX 4050', '15.6"', '144Hz', 'IPS', 'Windows 11 Home']],
];
for (const [id, name, brand, price, was, specs] of laptops) {
  const [cpu, ram, storage, gpu, size, hz, panel, os] = specs;
  await api('admin.product.upsert', { product: { id, name, price, stock: 6, group_id: 'laptop', category_id: 'gaming-laptop', brand_id: brand, sku: id.toUpperCase(),
    description: `${name} with ${cpu}, ${ram} RAM and ${gpu}.`, compare_at_price: was ?? '',
    attribute_value_ids: [value('Processor', cpu), value('RAM', ram), value('Storage Capacity', storage), value('Graphics', gpu), value('Display Size', size),
      value('Refresh Rate', hz), value('Panel Type', panel), value('Operating System', os), value('Storage Type', 'NVMe SSD')] } }, T);
}
const monitors = [
  ['aoc-24g4', 'AOC 24G4 24" 180Hz Gaming Monitor', 'aoc', 17500, 19500, ['23.8"', 'Full HD (1920×1080)', '180Hz', 'IPS']],
  ['lg-27gs65f', 'LG UltraGear 27" QHD Gaming Monitor', 'lg', 32500, null, ['27"', 'QHD (2560×1440)', '180Hz', 'IPS']],
  ['samsung-s24', 'Samsung 24" Essential Monitor', 'samsung', 11900, 12900, ['23.8"', 'Full HD (1920×1080)', '100Hz', 'IPS']],
];
for (const [id, name, brand, price, was, [size, res, hz, panel]] of monitors) {
  await api('admin.product.upsert', { product: { id, name, price, stock: 9, group_id: 'monitor', category_id: id === 'samsung-s24' ? 'office-monitor' : 'gaming-monitor', brand_id: brand, sku: id.toUpperCase(),
    description: name, compare_at_price: was ?? '',
    attribute_value_ids: [value('Display Size', size), value('Resolution', res), value('Refresh Rate', hz), value('Panel Type', panel)] } }, T);
}
for (const [id, name, brand, price, was, group, cat] of [
  ['tplink-archer-ax23', 'TP-Link Archer AX23 Wi-Fi 6 Router', 'tp-link', 7200, 7900, 'networking', 'router'],
  ['logitech-g102', 'Logitech G102 Lightsync Gaming Mouse', 'logitech', 1950, null, 'accessories', 'mouse'],
  ['kingston-nv3-1tb', 'Kingston NV3 1TB NVMe SSD', 'kingston', 8400, 9200, gid('Component'), cid('Component', 'SSD')],
  ['apc-bx1100', 'APC Back-UPS 1100VA', 'apc', 11800, null, 'ups-and-power', 'offline-ups'],
]) await api('admin.product.upsert', { product: { id, name, price, stock: 12, group_id: group, category_id: cat, brand_id: brand, sku: id.toUpperCase(), description: name, compare_at_price: was ?? '' } }, T);

for (const [i, email] of ['a@example.com', 'b@example.com', 'c@example.com'].entries()) {
  const session = await api('customer.register', { email, password: 'buyer-pass-1', profile: { first_name: ['Karim', 'Nusrat', 'Tanvir'][i], last_name: ['Ahmed', 'Jahan', 'Hasan'][i], phone: '0171234567' + i } });
  for (const [product, rating, body] of [['lenovo-loq-15', 5 - (i === 2), 'Runs games smoothly and stays cool.'], ['aoc-24g4', 4 + (i === 0), 'Sharp picture and very smooth at 180Hz.'], ['asus-tuf-a15', 4, 'Solid build, battery could be better.']])
    await api('customer.review.save', { product_id: product, rating, body }, session.access_token);
  if (i === 0) await api('customer.question.ask', { product_id: 'lenovo-loq-15', question: 'Can I upgrade the RAM to 32GB?' }, session.access_token);
}
for (const row of await api('admin.feedback.list', { kind: 'reviews', status: 'pending' }, T))
  await api('admin.feedback.moderate', { kind: 'reviews', id: row.id, status: 'published' }, T);
const [question] = await api('admin.feedback.list', { kind: 'questions', status: 'pending' }, T);
await api('admin.feedback.moderate', { kind: 'questions', id: question.id, status: 'published', answer: 'Yes. It has two RAM slots and supports up to 32GB DDR5.' }, T);
await api('admin.flash_deal.save', { title: 'Weekend gaming deals', ends_at: new Date(Date.now() + 2 * 86400e3 + 5 * 3600e3).toISOString(),
  product_ids: ['lenovo-loq-15', 'msi-thin-15', 'aoc-24g4', 'kingston-nv3-1tb'] }, T);
for (const row of await api('admin.workspace.list', { section: 'pages' }, T))
  if (['warranty-policy', 'refund-and-return-policy', 'about-us'].includes(row.data.slug))
    await api('admin.workspace.save', { id: row.id, section: 'pages', data: { ...row.data, status: 'Published' } }, T);
await api('admin.workspace.save', { section: 'articles', data: { status: 'Published', title: 'Gaming laptop buying guide', slug: 'gaming-laptop-buying-guide',
  notes: 'Choosing a gaming laptop starts with the graphics card.\n\n## Graphics card\n- RTX 4050: Full HD gaming\n- RTX 4060: high settings\n\n## Screen\nA 144Hz screen makes games feel smoother. See https://example.com/specs for details.' } }, T);
console.log('demo data ready');
