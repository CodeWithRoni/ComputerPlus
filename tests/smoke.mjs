// API smoke test against the running server: admin, catalog, customer, checkout with coupon and tax, cancel.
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

console.log('health:', await (await fetch(base + '/health')).text());
const admin = await api('admin.sign_in', { login: 'admin', password: 'secret-pass' });
check('admin sign-in', admin.access_token?.length === 43);
const T = admin.access_token;
await expectError('wrong admin password', api('admin.sign_in', { login: 'admin', password: 'nope-nope' }), /Invalid username/);

const group = await api('admin.taxonomy.save', { kind: 'group', name: 'Component' }, T);
const cat = await api('admin.taxonomy.save', { kind: 'category', name: 'Processor', group_id: group.id }, T);
const brand = await api('admin.taxonomy.save', { kind: 'brand', name: 'Testbrand' }, T);
await expectError('duplicate group name', api('admin.taxonomy.save', { kind: 'group', name: 'Component' }, T), /already exists/);
const attr = await api('admin.attribute.save', { name: 'Socket' }, T);
const opt = await api('admin.attribute.value.save', { attribute_id: attr.id, name: 'AM5' }, T);
await expectError('duplicate option, other case', api('admin.attribute.value.save', { attribute_id: attr.id, name: 'am5' }, T), /already exists/);
for (const [id, price, stock] of [['cpu-a', 20000, 5], ['ram-b', 5000, 10]]) {
  await api('admin.product.upsert', { create_only: true, product: { id, name: id.toUpperCase() + ' test', price, stock, group_id: group.id,
    category_id: cat.id, brand_id: brand.id, description: 'Test', attribute_value_ids: id === 'cpu-a' ? [opt.id] : [] } }, T);
}
const catalog = await api('shop.catalog');
check('catalog lists products with attributes', catalog.products.length === 2 && catalog.products.find((p) => p.id === 'cpu-a').attribute_value_ids[0] === opt.id);
check('catalog prices are numbers', typeof catalog.products[0].price === 'number');
await api('admin.taxonomy.save', { kind: 'brand', id: brand.id, name: 'Testbrand', logo: 'https://cdn.example.com/testbrand.png' }, T);
check('brand logo is saved and shown in the catalog', (await api('shop.catalog')).brands.find((b) => b.id === brand.id)?.logo === 'https://cdn.example.com/testbrand.png');
await expectError('brand logo must be an https link', api('admin.taxonomy.save', { kind: 'brand', id: brand.id, name: 'Testbrand', logo: 'javascript:alert(1)' }, T), /HTTPS/);
await api('admin.product.upsert', { product: { id: 'cpu-a', name: 'CPU-A test', price: 20000, stock: 5, group_id: group.id, category_id: cat.id, brand_id: brand.id, description: 'Test', unit_cost: 17500.5 } }, T);
check('purchase cost saved from the product editor', (await api('admin.commerce.purchaseCosts', { ids: ['cpu-a'] }, T))['cpu-a'] == 17500.5);
check('purchase cost is not sent to the shop', !JSON.stringify(await api('shop.catalog')).includes('17500.5'));
await expectError('negative purchase cost', api('admin.product.upsert', { product: { id: 'cpu-a', name: 'CPU-A test', price: 20000, stock: 5, unit_cost: -1 } }, T), /purchase cost/);
await api('admin.product.upsert', { product: { id: 'cpu-a', name: 'CPU-A test', price: 20000, stock: 5, group_id: group.id, category_id: cat.id, brand_id: brand.id, description: 'Test', unit_cost: null } }, T);
check('purchase cost can be cleared', !Object.hasOwn(await api('admin.commerce.purchaseCosts', { ids: ['cpu-a'] }, T), 'cpu-a'));
await expectError('deleting a used brand', api('admin.taxonomy.delete', { kind: 'brand', id: brand.id }, T), /still in use/);

await api('admin.workspace.save', { section: 'coupons', data: { title: 'save10', rate: '10', status: 'Active', notes: '' } }, T);
await api('admin.workspace.save', { section: 'taxRules', data: { title: 'VAT', rate: '5', status: 'Active', notes: '' } }, T);
await expectError('second active tax rule', api('admin.workspace.save', { section: 'taxRules', data: { title: 'VAT2', rate: '7', status: 'Active', notes: '' } }, T), /Deactivate/);

const reg = await api('customer.register', { email: 'buyer@example.com', password: 'buyer-pass-1', profile: { first_name: 'Rahim', last_name: 'Uddin', phone: '01712345678' } });
check('register without SMTP returns a session', reg?.access_token?.length === 43);
await expectError('register same email again', api('customer.register', { email: 'buyer@example.com', password: 'buyer-pass-1', profile: { first_name: 'A', last_name: 'B', phone: '01712345678' } }), /already exists/);
const cust = await api('customer.sign_in', { email: 'buyer@example.com', password: 'buyer-pass-1' });
await expectError('customer token is not admin', api('admin.orders', {}, cust.access_token), /Unauthorized/);

const items = [{ product_id: 'cpu-a', qty: 1 }, { product_id: 'ram-b', qty: 2 }];
const q = await api('shop.order.quote', { items, area: 'inside', coupon: 'SAVE10' });
check('quote with coupon and tax', q.subtotal === 30000 && q.discount === 3000 && q.tax === 1350 && q.total === 30000 - 3000 + 1350 + 70, JSON.stringify(q));
await expectError('unknown coupon', api('shop.order.quote', { items, area: 'inside', coupon: 'NOPE1' }), /Coupon is unavailable/);
const order = { name: 'Rahim Uddin', phone: '01712345678', address: 'House 1, Road 2, Dhaka', area: 'inside', payment: 'cod', client_ref: 'ref-test-0001', items, coupon: 'SAVE10' };
await expectError('stale expected total is refused', api('shop.order.create', { ...order, client_ref: 'ref-test-0000', expected_total: 1 }, cust.access_token), /total changed/);
const placed = await api('shop.order.create', { ...order, expected_total: q.total }, cust.access_token);
check('order placed with server total', placed.total === q.total && placed.discount === 3000, JSON.stringify(placed));
const again = await api('shop.order.create', { ...order, expected_total: q.total }, cust.access_token);
check('retry returns the same order', again.order_no === placed.order_no);
let products = await api('admin.products', {}, T);
check('stock taken', products.find((p) => p.id === 'cpu-a').stock === 4 && products.find((p) => p.id === 'ram-b').stock === 8);
await expectError('order over stock', api('shop.order.create', { ...order, client_ref: 'ref-test-0002', coupon: '', items: [{ product_id: 'cpu-a', qty: 99 }] }), /out of stock/);

const mine = await api('customer.orders', { page: 0 }, cust.access_token);
check('customer sees own order', mine.count === 1 && mine.orders[0].items.length === 2);
const tracked = await api('shop.order.track', { order_no: placed.order_no, phone: '8801712345678' });
check('track by order and phone', tracked.order_no === placed.order_no && tracked.log.length === 1);

await api('admin.order.status', { order_no: placed.order_no, status: 'cancelled' }, T);
products = await api('admin.products', {}, T);
check('cancel puts stock back', products.find((p) => p.id === 'cpu-a').stock === 5 && products.find((p) => p.id === 'ram-b').stock === 10);
await api('admin.order.status', { order_no: placed.order_no, status: 'confirmed' }, T);
products = await api('admin.products', {}, T);
check('reopen takes stock again', products.find((p) => p.id === 'cpu-a').stock === 4);
await api('admin.order.status', { order_no: placed.order_no, status: 'delivered' }, T);

await api('admin.commerce.saveShipment', { order_no: placed.order_no, courier: 'Pathao', tracking: 'PX1', status: 'Delivered', cod_received: 1000 }, T);
const dash = await api('admin.dashboard', {}, T);
check('dashboard figures', dash.customerCount === 1 && dash.topProducts.length === 2 && dash.daily[0].cod_balance === 27420, JSON.stringify(dash.daily));
const today = new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10);
const sales = await api('admin.commerce.sales', { from: today, to: today }, T);
check('sales report for today (Dhaka)', sales.daily[0]?.delivered === 1 && sales.items.length === 2, JSON.stringify(sales.daily));
await api('admin.commerce.saveInventory', { rows: [{ id: 'ram-b', price: 4800, stock: 7, expected_price: 5000, expected_stock: 8, unit_cost: 4000, expected_cost: null }] }, T);
const hist = await api('admin.commerce.inventoryHistory', { id: 'ram-b' }, T);
check('inventory history records the admin', hist[0]?.actor === 'admin' && hist[0].new_price === 4800);
const activity = await api('admin.workspace.list', { section: 'activity' }, T);
check('activity log', activity.length >= 3);

await api('admin.workspace.createAdmin', { username: 'viewer1', email: 'viewer@example.com', password: 'viewer-pass-1' }, T);
const users = await api('admin.workspace.list', { section: 'adminUsers' }, T);
const viewer = users.find((u) => u.username === 'viewer1');
await api('admin.workspace.setRole', { id: viewer.id, role: 'viewer' }, T);
const V = (await api('admin.sign_in', { login: 'viewer1', password: 'viewer-pass-1' })).access_token;
await expectError('viewer cannot change orders', api('admin.order.status', { order_no: placed.order_no, status: 'new' }, V), /Administrator access/);
check('viewer can read orders', (await api('admin.orders', {}, V)).length === 1);

const backup = await api('admin.workspace.export', {}, T);
check('workspace export', backup.records.length === 2);
const refreshed = await api('customer.refresh', { refresh_token: cust.refresh_token });
await expectError('old refresh token is single-use', api('customer.refresh', { refresh_token: cust.refresh_token }), /expired/);
await api('customer.sign_out', { refresh_token: refreshed.refresh_token }, refreshed.access_token);
await expectError('signed-out token rejected', api('customer.orders', {}, refreshed.access_token), /log in/);
await api('admin.sign_out', {}, T);
await expectError('admin signed out', api('admin.orders', {}, T), /Unauthorized/);
const res = await fetch(base + '/api', { method: 'POST', headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' }, body: '{"action":"shop.catalog"}' });
check('other origins refused', res.status === 403);
