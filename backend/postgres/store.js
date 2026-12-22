import { pool, query, transaction } from './db.js';
import { ratingSummary } from './feedback.js';

// Marks a result that changed an order (a new order, a new status), so its messages are sent once.
export const placed = Symbol('order changed');

const orderFields = 'order_no, status, created_at, delivery, total, payment, payment_status';
const receiptFields = 'order_no, total, delivery, payment';
const dhakaDay = "to_char(o.created_at at time zone 'Asia/Dhaka', 'YYYY-MM-DD')";

async function orderDetails(db, order, customer = false) {
  const columns = customer ? 'product_id, name, qty, price, total' : 'name, unit, qty, total';
  return { ...order, items: await query(db, `select ${columns} from order_items where order_no = $1 order by name, product_id`, [order.order_no]) };
}

const round = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

async function pricing(db, subtotal, delivery, coupon) {
  const rows = await query(db, `select section, data from admin_workspace_records
    where section in ('coupons', 'taxRules') and data->>'status' = 'Active' order by updated_at desc, id`);
  const promotion = rows.find((row) => row.section === 'coupons' && row.data.title === coupon);
  if (coupon && !promotion) throw new Error('Coupon is unavailable');
  const rule = rows.find(({ section }) => section === 'taxRules');
  const discount = round(subtotal * Number(promotion?.data.rate || 0) / 100);
  const tax = round((subtotal - discount) * Number(rule?.data.rate || 0) / 100);
  return { subtotal, delivery, discount, tax, tax_label: rule?.data.title || '', total: round(subtotal - discount + tax + delivery) };
}

async function quote(payload) {
  let subtotal = 0;
  for (const [id, qty] of Object.entries(payload.quantities)) {
    const [product] = await query(pool, 'select price, stock from products where id = $1 and active', [id]);
    if (!product || product.stock < qty) throw new Error('Product no longer sold or out of stock: ' + id);
    subtotal += round(product.price * qty);
  }
  return pricing(pool, round(subtotal), payload.delivery, payload.coupon);
}

async function placeOrder(payload, customerId) {
  const { order_no, client_ref, name, phone, address, area, note, payment, bkash_sender, bkash_trx, delivery, quantities } = payload;
  return transaction(async (db) => {
    // A retried checkout (same client_ref) returns the first receipt instead of placing a second order.
    const [created] = await query(db, `insert into orders
      (order_no, client_ref, customer_id, name, phone, address, area, note, payment, bkash_sender, bkash_trx, delivery, total)
      values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12)
      on conflict (client_ref) do nothing returning order_no`,
    [order_no, client_ref, customerId ?? null, name, phone, address, area, note, payment, bkash_sender, bkash_trx, delivery]);
    if (!created) {
      const [previous] = await query(db, `select ${receiptFields}, customer_id from orders where client_ref = $1 for update`, [client_ref]);
      if (!previous) throw new Error('Your order could not be placed. Please try again.');
      if (previous.customer_id !== (customerId ?? null)) throw new Error('Checkout session changed. Use the same account to retry this order.');
      const { customer_id, ...receipt } = previous;
      const [adjustment] = await query(db, 'select discount, tax from order_adjustments where order_no = $1', [receipt.order_no]);
      return { ...receipt, ...adjustment };
    }
    for (const id of Object.keys(quantities).sort()) {
      const qty = quantities[id];
      const [item] = await query(db, `update products set stock = stock - $1 where id = $2 and active and stock >= $1
        returning id, name, unit, price`, [qty, id]);
      if (!item) throw new Error('Product no longer sold or out of stock: ' + id);
      await query(db, `insert into order_items (order_no, product_id, name, unit, qty, price, total)
        values ($1, $2, $3, $4, $5::integer, $6::numeric, $6::numeric * $5::integer)`, [order_no, item.id, item.name, item.unit, qty, item.price]);
      await query(db, `insert into order_purchase_costs (order_no, product_id, unit_cost)
        select $1, product_id, unit_cost from product_purchase_costs where product_id = $2`, [order_no, id]);
    }
    const [{ subtotal }] = await query(db, 'select sum(total) as subtotal from order_items where order_no = $1', [order_no]);
    const adjustment = await pricing(db, subtotal, delivery, payload.coupon);
    if (payload.expectedTotal !== undefined && adjustment.total !== payload.expectedTotal)
      throw new Error('The checkout total changed. Review the updated total and try again.');
    await query(db, 'update orders set total = $1 where order_no = $2', [adjustment.total, order_no]);
    await query(db, 'insert into order_adjustments (order_no, coupon, discount, tax) values ($1, $2, $3, $4)',
      [order_no, payload.coupon || '', adjustment.discount, adjustment.tax]);
    await query(db, "insert into order_log (order_no, status) values ($1, 'new')", [order_no]);
    const [receipt] = await query(db, `select ${receiptFields} from orders where order_no = $1`, [order_no]);
    return { ...receipt, discount: adjustment.discount, tax: adjustment.tax, [placed]: true };
  });
}

async function updateStatus({ order_no, status, actor }) {
  return transaction(async (db) => {
    const [order] = await query(db, 'select order_no, status from orders where order_no = $1 for update', [order_no]);
    if (!order) throw new Error('Order not found');
    if (order.status === status) return { order_no, status };
    // Cancelling puts the items back on the shelf; reopening a cancelled order takes them again.
    const items = await query(db, 'select product_id, qty from order_items where order_no = $1 order by product_id', [order_no]);
    if (status === 'cancelled') {
      for (const { product_id, qty } of items) await query(db, 'update products set stock = stock + $1 where id = $2', [qty, product_id]);
    } else if (order.status === 'cancelled') {
      for (const { product_id, qty } of items) {
        const [taken] = await query(db, 'update products set stock = stock - $1 where id = $2 and stock >= $1 returning id', [qty, product_id]);
        if (!taken) throw new Error('Not enough stock to reopen this order: ' + product_id);
      }
    }
    await query(db, 'update orders set status = $1 where order_no = $2', [status, order_no]);
    await query(db, 'insert into order_log (order_no, status) values ($1, $2)', [order_no, status]);
    if (actor) await query(db, 'insert into admin_activity (admin_id, action) values ($1, $2)',
      [actor, `Order ${order_no}: ${order.status} → ${status}`.slice(0, 100)]);
    return { order_no, status, [placed]: true };
  });
}

async function withAttributes(db, activeOnly) {
  const [products, mappings, ratings] = await Promise.all([
    query(db, `select * from products ${activeOnly ? 'where active' : ''} order by created_at desc, id`),
    query(db, 'select product_id, value_id from product_attribute_values order by value_id'),
    ratingSummary(db),
  ]);
  const values = new Map();
  for (const { product_id, value_id } of mappings) values.set(product_id, [...(values.get(product_id) || []), value_id]);
  return products.map((product) => ({
    ...product, attribute_value_ids: values.get(product.id) || [],
    ...(ratings.get(product.id) || { rating: null, reviews: 0 }),
  }));
}

export async function storeData(action, payload, customerId) {
  switch (action) {
    case 'catalog': return withAttributes(pool, true);
    case 'admin_products': return withAttributes(pool, false);
    case 'quote': return quote(payload);
    case 'place_order': return placeOrder(payload, customerId);
    case 'track': {
      const [order] = await query(pool, `select ${orderFields} from orders where order_no = $1 and phone = $2`, [payload.order_no, payload.phone]);
      if (!order) throw new Error('Order not found');
      return { ...await orderDetails(pool, order), log: await query(pool, 'select status, at from order_log where order_no = $1 order by at, id', [order.order_no]) };
    }
    case 'customer_orders': {
      const { p_customer_id: id, p_page: page } = payload;
      const [{ count }] = await query(pool, 'select count(*) as count from orders where customer_id = $1', [id]);
      const orders = await query(pool, `select ${orderFields} from orders where customer_id = $1
        order by created_at desc, order_no limit 20 offset $2`, [id, page * 20]);
      return { count, orders: await Promise.all(orders.map((order) => orderDetails(pool, order, true))) };
    }
    case 'admin_dashboard': {
      const [daily, [customers], topCustomers, topProducts] = await Promise.all([
        query(pool, `select ${dhakaDay} as day, o.status, count(*) as count, sum(o.total) as total, sum(o.delivery) as delivery,
          sum(case when o.payment = 'cod' and o.status <> 'cancelled' and coalesce(s.status, '') not in ('Returned', 'Failed')
            then greatest(o.total - coalesce(s.cod_received, 0), 0) else 0 end) as cod_balance
          from orders o left join admin_shipments s on s.order_no = o.order_no
          group by 1, 2 order by 1`),
        query(pool, 'select count(*) as count from accounts where verified and not is_admin'),
        query(pool, `select max(name) as name, count(*) as orders from orders where status <> 'cancelled'
          group by phone order by orders desc, phone limit 5`),
        query(pool, `select i.product_id as id, coalesce(max(p.name), max(i.name)) as name, max(p.image) as image,
          sum(i.qty) as sold, sum(i.total) as total
          from order_items i join orders o on o.order_no = i.order_no left join products p on p.id = i.product_id
          where o.status = 'delivered' group by i.product_id order by sold desc, total desc, i.product_id limit 5`),
      ]);
      // For the overview's breakdowns: payment method and delivery zone, sales by category, and new customers
      // (the day of each phone number's first order). Cancelled orders are left out.
      const [mix, categories, newCustomers] = await Promise.all([
        query(pool, `select ${dhakaDay} as day, o.payment, o.area, count(*)::int as count, sum(o.total) as total
          from orders o where o.status <> 'cancelled' group by 1, 2, 3 order by 1`),
        query(pool, `select ${dhakaDay} as day, coalesce(g.name, 'Other') as name, sum(i.total) as total, sum(i.qty) as qty
          from order_items i join orders o on o.order_no = i.order_no left join products p on p.id = i.product_id
          left join product_groups g on g.id = p.group_id where o.status <> 'cancelled' group by 1, 2 order by 1`),
        query(pool, `select to_char(first at time zone 'Asia/Dhaka', 'YYYY-MM-DD') as day, count(*)::int as count
          from (select min(created_at) as first from orders where status <> 'cancelled' group by phone) f group by 1 order by 1`),
      ]);
      return { daily, customerCount: customers.count, topCustomers, topProducts, mix, categories, newCustomers };
    }
    case 'admin_orders':
      return query(pool, `select o.order_no, o.name, o.phone, o.address, o.area, o.payment, o.payment_status, o.delivery,
        o.total, o.status, o.created_at, s.status as shipment_status, s.courier, s.tracking, s.cod_received
        from orders o left join admin_shipments s on s.order_no = o.order_no
        order by o.created_at desc, o.order_no limit 200`);
    case 'update_order_status': return updateStatus(payload);
    default: throw new Error('Unknown database operation');
  }
}
