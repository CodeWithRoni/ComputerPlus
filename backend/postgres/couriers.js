// Courier booking with Steadfast and Pathao.
//
// The main administrator connects the couriers in Settings → Courier Services; keys and passwords are kept
// in private_settings and never sent back to the browser. From an order in the admin panel, staff book the
// parcel with one button; the consignment and tracking code are saved on the order's shipment and the order
// moves to "shipped". Parcel status comes back through Steadfast's webhook, the "Check status" button and a
// half-hourly check, and a delivered parcel marks the order delivered (which sends the customer's SMS/email).
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { pool, query } from './db.js';

const STEADFAST = 'https://portal.packzy.com/api/v1';
const PATHAO_LIVE = 'https://api-hermes.pathao.com';
const PATHAO_SANDBOX = 'https://courier-api-sandbox.pathao.com';
const NAMES = { steadfast: 'Steadfast', pathao: 'Pathao' };

async function saved() {
  const [row] = await query(pool, "select value from private_settings where name = 'couriers'");
  return row?.value || {};
}
async function store(name, value) {
  await query(pool, `insert into private_settings (name, value) values ($1, $2)
    on conflict (name) do update set value = excluded.value, updated_at = now()`, [name, value]);
}
const text = (value, max) => String(value ?? '').trim().slice(0, max);
const keep = (next, old) => (typeof next === 'string' && next.trim() ? next.trim().slice(0, 300) : old || '');
const ready = {
  steadfast: (c) => Boolean(c?.enabled && c.api_key && c.secret_key),
  pathao: (c) => Boolean(c?.enabled && c.client_id && c.client_secret && c.username && c.password && c.store_id),
};

export async function courierView(env) {
  const s = await saved();
  const sf = s.steadfast || {}, pa = s.pathao || {};
  return {
    steadfast: { enabled: Boolean(sf.enabled), has_api_key: Boolean(sf.api_key), has_secret_key: Boolean(sf.secret_key),
      webhook_url: new URL('/courier/steadfast/webhook', env.STORE_URL).href, webhook_token: sf.webhook_token || '' },
    pathao: { enabled: Boolean(pa.enabled), sandbox: pa.sandbox !== false, client_id: pa.client_id || '', has_client_secret: Boolean(pa.client_secret),
      username: pa.username || '', has_password: Boolean(pa.password), store_id: pa.store_id || '', weight: pa.weight || 0.5 },
  };
}

export async function saveCouriers(payload, env) {
  const old = await saved();
  const sf = payload.steadfast || {}, pa = payload.pathao || {};
  const steadfast = {
    enabled: sf.enabled === true,
    api_key: sf.clear ? '' : keep(sf.api_key, old.steadfast?.api_key),
    secret_key: sf.clear ? '' : keep(sf.secret_key, old.steadfast?.secret_key),
    // The token Steadfast sends with each status update, so nobody else can post fake updates.
    webhook_token: old.steadfast?.webhook_token || randomBytes(24).toString('base64url'),
  };
  const weight = Number(pa.weight ?? 0.5);
  const pathao = {
    enabled: pa.enabled === true, sandbox: pa.sandbox !== false,
    client_id: text(pa.client_id, 100), client_secret: pa.clear ? '' : keep(pa.client_secret, old.pathao?.client_secret),
    username: text(pa.username, 254), password: pa.clear ? '' : keep(pa.password, old.pathao?.password),
    store_id: text(pa.store_id, 20), weight: Number.isFinite(weight) && weight >= 0.5 && weight <= 10 ? weight : 0.5,
  };
  if (pathao.store_id && !/^\d+$/.test(pathao.store_id)) throw new Error('The Pathao store ID is a number');
  if (steadfast.enabled && !ready.steadfast(steadfast)) throw new Error('To turn on Steadfast, enter the API key and secret key');
  if (pathao.enabled && !ready.pathao(pathao)) throw new Error('To turn on Pathao, fill in the client ID and secret, merchant email, password and store');
  // New Pathao login details need a new access token.
  if (pathao.client_id !== old.pathao?.client_id || pathao.username !== old.pathao?.username || pathao.password !== old.pathao?.password
    || pathao.client_secret !== old.pathao?.client_secret || pathao.sandbox !== (old.pathao?.sandbox !== false))
    await query(pool, "delete from private_settings where name = 'pathao_token'");
  await store('couriers', { steadfast, pathao });
  return courierView(env);
}

/** Which couriers can book parcels (for the order screen). */
export async function availableCouriers() {
  const s = await saved();
  return Object.keys(NAMES).filter((id) => ready[id](s[id])).map((id) => ({ id, name: NAMES[id], weight: id === 'pathao' ? s.pathao.weight || 0.5 : undefined }));
}

async function call(url, options = {}) {
  let res;
  try {
    res = await fetch(url, { ...options, signal: AbortSignal.timeout(20000),
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...options.headers } });
  } catch {
    throw new Error('The courier did not answer. Please try again.');
  }
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}
// Courier error messages come as { message, errors: { field: [..] } }; show them to the admin as one line.
function reason(body, fallback) {
  const fields = body?.errors && typeof body.errors === 'object' ? Object.values(body.errors).flat().join(' ') : '';
  return String(fields || body?.message || fallback).slice(0, 300);
}

// ---- Steadfast ----
const steadfastBase = (env) => env.STEADFAST_API_BASE || STEADFAST;
const steadfastHeaders = (c) => ({ 'Api-Key': c.api_key, 'Secret-Key': c.secret_key });

async function steadfastBook(c, order, input, env) {
  const { status, body } = await call(steadfastBase(env) + '/create_order', { method: 'POST', headers: steadfastHeaders(c), body: JSON.stringify({
    invoice: order.order_no, recipient_name: order.name.slice(0, 100), recipient_phone: order.phone, recipient_address: order.address.slice(0, 250),
    cod_amount: input.cod_amount, note: input.note, item_description: input.description,
  }) });
  const parcel = body?.consignment;
  if (status !== 200 || !parcel?.consignment_id) throw new Error('Steadfast: ' + reason(body, 'the parcel was not booked'));
  return { consignment_id: String(parcel.consignment_id), tracking: String(parcel.tracking_code || parcel.consignment_id), courier_status: String(parcel.status || 'in_review') };
}
async function steadfastStatus(c, consignment, env) {
  const { status, body } = await call(`${steadfastBase(env)}/status_by_cid/${encodeURIComponent(consignment)}`, { headers: steadfastHeaders(c) });
  if (status !== 200 || !body?.delivery_status) throw new Error('Steadfast: ' + reason(body, 'status not available'));
  return String(body.delivery_status);
}

// ---- Pathao ----
const pathaoBase = (c, env) => env.PATHAO_API_BASE || (c.sandbox !== false ? PATHAO_SANDBOX : PATHAO_LIVE);

async function pathaoToken(c, env) {
  const [row] = await query(pool, "select value from private_settings where name = 'pathao_token'");
  const token = row?.value;
  if (token?.access_token && token.expires_at > Date.now() + 60000) return token.access_token;
  const attempt = async (grant) => {
    const { status, body } = await call(pathaoBase(c, env) + '/aladdin/api/v1/issue-token', { method: 'POST',
      body: JSON.stringify({ client_id: c.client_id, client_secret: c.client_secret, ...grant }) });
    return status === 200 && body?.access_token ? body : null;
  };
  const fresh = (token?.refresh_token && await attempt({ grant_type: 'refresh_token', refresh_token: token.refresh_token }))
    || await attempt({ grant_type: 'password', username: c.username, password: c.password });
  if (!fresh) throw new Error('Pathao did not accept the login. Check the client ID, secret, email and password.');
  await store('pathao_token', { access_token: fresh.access_token, refresh_token: fresh.refresh_token || '',
    expires_at: Date.now() + Number(fresh.expires_in || 3600) * 1000 });
  return fresh.access_token;
}
async function pathaoCall(c, env, path, options = {}) {
  const auth = { Authorization: 'Bearer ' + await pathaoToken(c, env) };
  return call(pathaoBase(c, env) + path, { ...options, headers: auth });
}
async function pathaoBook(c, order, input, env) {
  const { status, body } = await pathaoCall(c, env, '/aladdin/api/v1/orders', { method: 'POST', body: JSON.stringify({
    store_id: Number(c.store_id), merchant_order_id: order.order_no, recipient_name: order.name.slice(0, 100), recipient_phone: order.phone,
    recipient_address: order.address.slice(0, 220), delivery_type: 48, item_type: 2, item_quantity: input.quantity,
    item_weight: input.weight, amount_to_collect: Math.round(input.cod_amount), item_description: input.description, special_instruction: input.note,
  }) });
  const data = body?.data;
  if (![200, 201].includes(status) || !data?.consignment_id) throw new Error('Pathao: ' + reason(body, 'the parcel was not booked'));
  return { consignment_id: String(data.consignment_id), tracking: String(data.consignment_id), courier_status: String(data.order_status || 'Pending') };
}
async function pathaoStatus(c, consignment, env) {
  const { status, body } = await pathaoCall(c, env, `/aladdin/api/v1/orders/${encodeURIComponent(consignment)}/info`);
  const value = body?.data?.order_status_slug || body?.data?.order_status;
  if (status !== 200 || !value) throw new Error('Pathao: ' + reason(body, 'status not available'));
  return String(value);
}
export async function pathaoStores(env) {
  const c = (await saved()).pathao || {};
  if (!c.client_id || !c.client_secret || !c.username || !c.password) throw new Error('Save the Pathao client ID, secret, email and password first');
  const { status, body } = await pathaoCall(c, env, '/aladdin/api/v1/stores');
  if (status !== 200) throw new Error('Pathao: ' + reason(body, 'stores not available'));
  return (body?.data?.data || []).map((s) => ({ store_id: String(s.store_id), name: String(s.store_name || s.store_id) }));
}
export async function steadfastBalance(env) {
  const c = (await saved()).steadfast || {};
  if (!c.api_key || !c.secret_key) throw new Error('Save the Steadfast API key and secret key first');
  const { status, body } = await call(steadfastBase(env) + '/get_balance', { headers: steadfastHeaders(c) });
  if (status !== 200 || body?.current_balance === undefined) throw new Error('Steadfast did not accept the keys: ' + reason(body, 'no answer'));
  return { balance: Number(body.current_balance) };
}

/** A courier's own status word → the shop's shipment status. */
export function shipmentStatus(courierStatus) {
  const s = String(courierStatus).toLowerCase();
  if (/return|cancel/.test(s)) return 'Returned';
  if (/fail/.test(s)) return 'Failed';
  if (/deliver/.test(s) && !/approval_pending/.test(s)) return 'Delivered';
  return 'Dispatched';
}

/** Books the order's parcel. Returns the saved shipment. */
export async function bookParcel(p, env, setOrderStatus) {
  const courier = p.courier;
  const settings = await saved();
  if (!NAMES[courier] || !ready[courier](settings[courier])) throw new Error('This courier is not connected. Set it up in Settings → Courier Services.');
  const [order] = await query(pool, 'select * from orders where order_no = $1', [String(p.order_no || '')]);
  if (!order) throw new Error('Order not found');
  if (order.status === 'cancelled') throw new Error('This order was cancelled');
  const [existing] = await query(pool, 'select consignment_id, courier from admin_shipments where order_no = $1', [order.order_no]);
  if (existing?.consignment_id) throw new Error(`Already booked with ${existing.courier} (consignment ${existing.consignment_id})`);
  const cod = Number(p.cod_amount ?? 0);
  if (!Number.isFinite(cod) || cod < 0 || cod > Number(order.total)) throw new Error('COD amount must be between 0 and the order total');
  const weight = Number(p.weight ?? settings.pathao?.weight ?? 0.5);
  const items = await query(pool, 'select name, qty from order_items where order_no = $1 order by name', [order.order_no]);
  const input = {
    cod_amount: Math.round(cod * 100) / 100, note: text(p.note, 200), weight: Number.isFinite(weight) && weight >= 0.5 && weight <= 10 ? weight : 0.5,
    quantity: Math.max(1, items.reduce((sum, item) => sum + Math.ceil(Number(item.qty)), 0)),
    description: items.map((i) => `${i.name} × ${Number(i.qty)}`).join(', ').slice(0, 200),
  };
  const parcel = courier === 'steadfast' ? await steadfastBook(settings.steadfast, order, input, env) : await pathaoBook(settings.pathao, order, input, env);
  await query(pool, `insert into admin_shipments (order_no, courier, tracking, status, consignment_id, courier_status, cod_amount)
    values ($1, $2, $3, 'Dispatched', $4, $5, $6)
    on conflict (order_no) do update set courier = excluded.courier, tracking = excluded.tracking, status = excluded.status,
      consignment_id = excluded.consignment_id, courier_status = excluded.courier_status, cod_amount = excluded.cod_amount`,
    [order.order_no, NAMES[courier], parcel.tracking, parcel.consignment_id, parcel.courier_status, input.cod_amount]);
  if (p.mark_shipped !== false && ['new', 'confirmed'].includes(order.status)) await setOrderStatus(order.order_no, 'shipped');
  return shipmentRow(order.order_no);
}

async function shipmentRow(order_no) {
  const [row] = await query(pool, `select courier, tracking, status, cod_received, consignment_id, courier_status, cod_amount, updated_at
    from admin_shipments where order_no = $1`, [order_no]);
  return row || null;
}

/** Records a courier status; a delivered parcel marks the order delivered. */
async function applyStatus(order_no, courierStatus, setOrderStatus) {
  const status = shipmentStatus(courierStatus);
  const changedRows = await query(pool, `update admin_shipments set courier_status = $2, status = $3
    where order_no = $1 and (courier_status <> $2 or status <> $3) returning order_no`, [order_no, String(courierStatus).slice(0, 60), status]);
  if (status === 'Delivered') {
    const [order] = await query(pool, 'select status from orders where order_no = $1', [order_no]);
    if (order && !['delivered', 'cancelled'].includes(order.status)) await setOrderStatus(order_no, 'delivered');
  }
  return changedRows.length > 0;
}

/** Asks the courier for the parcel's status now. */
export async function refreshParcel(order_no, env, setOrderStatus) {
  const [row] = await query(pool, 'select courier, consignment_id from admin_shipments where order_no = $1', [String(order_no || '')]);
  if (!row?.consignment_id) throw new Error('This order was not booked through a courier connection');
  const settings = await saved();
  const id = row.courier === 'Steadfast' ? 'steadfast' : row.courier === 'Pathao' ? 'pathao' : null;
  if (!id || !settings[id]?.enabled) throw new Error(`${row.courier} is not connected`);
  const value = id === 'steadfast' ? await steadfastStatus(settings.steadfast, row.consignment_id, env) : await pathaoStatus(settings.pathao, row.consignment_id, env);
  await applyStatus(order_no, value, setOrderStatus);
  return shipmentRow(order_no);
}

/** Checks parcels still on the way (every 30 minutes). Never throws. */
export async function syncParcels(env, setOrderStatus) {
  try {
    const rows = await query(pool, `select order_no from admin_shipments where consignment_id <> '' and status = 'Dispatched'
      and updated_at > now() - interval '30 days' order by updated_at limit 100`);
    for (const { order_no } of rows) await refreshParcel(order_no, env, setOrderStatus).catch(() => {});
  } catch (error) { console.error('Courier status check failed:', error.message); }
}

/** Steadfast's status update: Authorization: Bearer <the shop's webhook token>. */
export async function steadfastWebhook(authorization, body, setOrderStatus) {
  const expected = (await saved()).steadfast?.webhook_token || '';
  const given = String(authorization || '').replace(/^Bearer\s+/i, '');
  if (!expected || given.length !== expected.length || !timingSafeEqual(Buffer.from(given), Buffer.from(expected))) return { status: 401 };
  const consignment = String(body?.consignment_id ?? '');
  const value = String(body?.status || body?.delivery_status || '');
  if (!consignment || !value) return { status: 200 };
  const [row] = await query(pool, "select order_no from admin_shipments where consignment_id = $1 and courier = 'Steadfast'", [consignment]);
  if (row) await applyStatus(row.order_no, value, setOrderStatus);
  return { status: 200 };
}

