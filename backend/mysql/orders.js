import { pool, query, transaction } from './connection.js';

const orderFields = 'order_no, status, created_at, delivery, total, payment, payment_status';
const receiptFields = 'order_no, total, delivery, payment';

async function orderDetails(db, order, customer = false) {
  const columns = customer ? 'product_id, name, qty, price, total' : 'name, unit, qty, total';
  return { ...order, items: await query(db, `SELECT ${columns} FROM order_items WHERE order_no = ? ORDER BY name, product_id`, [order.order_no]) };
}

const round = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

async function pricing(db, subtotal, delivery, coupon) {
  const rows = await query(db, `SELECT section, data FROM admin_workspace_records
    WHERE section IN ('coupons','taxRules') AND data->>'$.status' = 'Active' ORDER BY updated_at DESC, id`);
  const promotion = rows.find((row) => row.section === 'coupons' && row.data.title === coupon);
  if (coupon && !promotion) throw new Error('Coupon is unavailable');
  const rule = rows.find(({ section }) => section === 'taxRules');
  const discount = round(subtotal * Number(promotion?.data.rate || 0) / 100);
  const tax = round((subtotal - discount) * Number(rule?.data.rate || 0) / 100);
  return { subtotal, delivery, discount, tax, total: round(subtotal - discount + tax + delivery) };
}

async function quote(payload) {
  return transaction(async (db) => {
    let subtotal = 0;
    for (const [id, qty] of Object.entries(payload.quantities)) {
      const [product] = await query(db, 'SELECT price, stock FROM products WHERE id = ? AND active = 1', [id]);
      if (!product || product.stock < qty) throw new Error('Product no longer sold or out of stock: ' + id);
      subtotal += round(product.price * qty);
    }
    return pricing(db, round(subtotal), payload.delivery, payload.coupon);
  });
}
async function placeOrder(payload, customerId) {
  const { order_no, client_ref, name, phone, address, area, note, payment, bkash_sender, bkash_trx, delivery, quantities } = payload;
  return transaction(async (db) => {
    try {
      await query(db, `INSERT INTO orders
        (order_no, client_ref, customer_id, name, phone, address, area, note, payment, bkash_sender, bkash_trx, delivery, total)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [order_no, client_ref, customerId ?? null, name, phone, address, area, note, payment, bkash_sender, bkash_trx, delivery, delivery]);
    } catch (error) {
      if (error.code !== 'ER_DUP_ENTRY') throw error;
      const [previous] = await query(db, `SELECT ${receiptFields}, customer_id FROM orders WHERE client_ref = ? FOR UPDATE`, [client_ref]);
      if (!previous) throw error;
      if (previous.customer_id !== (customerId ?? null)) throw new Error('Checkout session changed. Use the same account to retry this order.');
      const { customer_id, ...receipt } = previous;
      const [adjustment] = await query(db, 'SELECT discount, tax FROM order_adjustments WHERE order_no = ?', [receipt.order_no]);
      return { ...receipt, ...adjustment };
    }
    for (const id of Object.keys(quantities).sort()) {
      const qty = quantities[id];
      const stock = await query(db, 'UPDATE products SET stock = stock - ? WHERE id = ? AND active = 1 AND stock >= ?', [qty, id, qty]);
      if (!stock.affectedRows) throw new Error('Product no longer sold or out of stock: ' + id);
      await query(db, `INSERT INTO order_items (order_no, product_id, name, unit, qty, price, total)
        SELECT ?, id, name, unit, ?, price, price * ? FROM products WHERE id = ?`, [order_no, qty, qty, id]);
      await query(db, `INSERT INTO order_purchase_costs (order_no, product_id, unit_cost)
        SELECT ?, product_id, unit_cost FROM product_purchase_costs WHERE product_id = ?`, [order_no, id]);
    }
    const [{ subtotal }] = await query(db, 'SELECT SUM(total) AS subtotal FROM order_items WHERE order_no = ?', [order_no]);
    const adjustment = await pricing(db, subtotal, delivery, payload.coupon);
    if (payload.expectedTotal !== undefined && adjustment.total !== payload.expectedTotal) throw new Error('The checkout total changed. Review the updated quote and try again.');
    await query(db, 'UPDATE orders SET total = ? WHERE order_no = ?', [adjustment.total, order_no]);
    await query(db, 'INSERT INTO order_adjustments VALUES (?, ?, ?, ?)', [order_no, payload.coupon || '', adjustment.discount, adjustment.tax]);
    await query(db, "INSERT INTO order_log (order_no, status) VALUES (?, 'new')", [order_no]);
    const [receipt] = await query(db, `SELECT ${receiptFields} FROM orders WHERE order_no = ?`, [order_no]);
    return { ...receipt, discount: adjustment.discount, tax: adjustment.tax };
  });
}

export async function storeData(action, payload, customerId) {
  switch (action) {
    case 'catalog':
    case 'admin_products':
      return transaction(async (db) => {
        const products = await query(db, `SELECT * FROM products ${action === 'catalog' ? 'WHERE active = 1' : ''} ORDER BY created_at DESC, id`);
        const mappings = await query(db, 'SELECT product_id, value_id FROM product_attribute_values ORDER BY value_id');
        const values = Map.groupBy(mappings, (entry) => entry.product_id);
        return products.map((product) => ({ ...product, attribute_value_ids: (values.get(product.id) || []).map(({ value_id }) => value_id) }));
      });
    case 'quote': return quote(payload);
    case 'place_order': return placeOrder(payload, customerId);
    case 'track': {
      const [order] = await query(pool, `SELECT ${orderFields} FROM orders WHERE order_no = ? AND phone = ?`, [payload.order_no, payload.phone]);
      if (!order) throw new Error('Order not found');
      return { ...await orderDetails(pool, order), log: await query(pool, 'SELECT status, at FROM order_log WHERE order_no = ? ORDER BY at, id', [order.order_no]) };
    }
    case 'customer_orders': {
      const { p_customer_id: id, p_page: page } = payload;
      return transaction(async (db) => {
        const [{ count }] = await query(db, 'SELECT COUNT(*) AS count FROM orders WHERE customer_id = ?', [id]);
        const orders = await query(db, `SELECT ${orderFields} FROM orders WHERE customer_id = ? ORDER BY created_at DESC, order_no LIMIT 20 OFFSET ?`, [id, page * 20]);
        return { count, orders: await Promise.all(orders.map((order) => orderDetails(db, order, true))) };
      });
    }
    case 'admin_dashboard':
      return transaction(async (db) => {
        const daily = await query(db, `SELECT DATE_FORMAT(o.created_at + INTERVAL 6 HOUR, '%Y-%m-%d') AS day,
          o.status, COUNT(*) AS count, SUM(o.total) AS total, SUM(o.delivery) AS delivery,
          SUM(CASE WHEN o.payment = 'cod' AND o.status <> 'cancelled'
            AND COALESCE(s.status, '') NOT IN ('Returned', 'Failed')
            THEN GREATEST(o.total - COALESCE(s.cod_received, 0), 0) ELSE 0 END) AS cod_balance
          FROM orders o LEFT JOIN admin_shipments s ON s.order_no = o.order_no
          GROUP BY day, o.status ORDER BY day`);
        const [customers] = await query(db, 'SELECT COUNT(*) AS count FROM accounts WHERE verified = 1 AND is_admin = 0');
        const topCustomers = await query(db, `SELECT MAX(name) AS name, COUNT(*) AS orders
          FROM orders WHERE status <> 'cancelled' GROUP BY phone ORDER BY orders DESC, phone LIMIT 5`);
        const topProducts = await query(db, `SELECT i.product_id AS id, COALESCE(MAX(p.name), MAX(i.name)) AS name,
          MAX(p.image) AS image, SUM(i.qty) AS sold, SUM(i.total) AS total
          FROM order_items i JOIN orders o ON o.order_no = i.order_no
          LEFT JOIN products p ON p.id = i.product_id WHERE o.status = 'delivered'
          GROUP BY i.product_id ORDER BY sold DESC, total DESC, i.product_id LIMIT 5`);
        return { daily, customerCount: customers.count, topCustomers, topProducts };
      });
    case 'admin_orders':
      return query(pool, `SELECT o.order_no, o.name, o.phone, o.address, o.area, o.payment, o.payment_status,
        o.total, o.status, o.created_at, s.status AS shipment_status, s.courier, s.tracking, s.cod_received
        FROM orders o LEFT JOIN admin_shipments s ON s.order_no = o.order_no
        ORDER BY o.created_at DESC, o.order_no LIMIT 200`);
    case 'update_order_status':
      return transaction(async (db) => {
        const { order_no, status, actor } = payload;
        const [order] = await query(db, 'SELECT order_no, status FROM orders WHERE order_no = ? FOR UPDATE', [order_no]);
        if (!order) throw new Error('Order not found');
        if (order.status === status) return { order_no, status };
        await query(db, 'UPDATE orders SET status = ? WHERE order_no = ?', [status, order_no]);
        await query(db, 'INSERT INTO order_log (order_no, status) VALUES (?, ?)', [order_no, status]);
        if (actor) await query(db, 'INSERT INTO admin_activity (admin_id, action) VALUES (?, ?)',
          [actor, `Order ${order_no}: ${order.status} → ${status}`]);
        return { order_no, status };
      });
    default: throw new Error('Unknown database operation');
  }
}
