import { pool, query, transaction } from './connection.js';

export const shipmentStatuses = ['Preparing', 'Dispatched', 'Delivered', 'Returned', 'Failed'];
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (value) => datePattern.test(value) && Number.isFinite(Date.parse(value))
  && new Date(value).toISOString().slice(0, 10) === value;

export async function commerceAdmin(operation, p, actor) {
  switch (operation) {
    case 'sales': {
      if (!validDate(p.from) || !validDate(p.to) || p.from > p.to) throw new Error('Choose a valid date range');
      const range = [p.from, p.to];
      const dateFilter = 'o.created_at >= ? - INTERVAL 6 HOUR AND o.created_at < ? + INTERVAL 18 HOUR';
      return transaction(async (db) => {
        const daily = await query(db, `SELECT DATE_FORMAT(o.created_at + INTERVAL 6 HOUR, '%Y-%m-%d') AS day,
          COUNT(*) AS orders, SUM(o.status = 'delivered') AS delivered,
          SUM(CASE WHEN o.status = 'delivered' THEN o.total ELSE 0 END) AS amount
          FROM orders o WHERE ${dateFilter} GROUP BY day ORDER BY day DESC`, range);
        const items = await query(db, `SELECT i.product_id, MAX(i.name) AS name, MAX(c.name) AS category,
          SUM(i.qty) AS quantity, SUM(i.total) AS amount
          FROM order_items i JOIN orders o ON o.order_no = i.order_no
          LEFT JOIN products p ON p.id = i.product_id
          LEFT JOIN product_categories c ON c.id = p.category_id AND c.group_id = p.group_id
          WHERE o.status = 'delivered' AND ${dateFilter} GROUP BY i.product_id ORDER BY amount DESC, i.product_id`, range);
        const [profit] = await query(db, `SELECT COUNT(*) AS orders,
          COALESCE(SUM(costs.complete), 0) AS covered,
          COALESCE(SUM(CASE WHEN costs.complete THEN costs.revenue - COALESCE(a.discount, 0) - costs.cost ELSE 0 END), 0) AS amount
          FROM orders o LEFT JOIN order_adjustments a ON a.order_no = o.order_no
          JOIN (SELECT i.order_no, COUNT(c.product_id) = COUNT(*) AS complete, SUM(i.total) AS revenue,
            SUM(i.qty * c.unit_cost) AS cost
            FROM orders o JOIN order_items i ON i.order_no = o.order_no
            LEFT JOIN order_purchase_costs c ON c.order_no = i.order_no AND c.product_id = i.product_id
            WHERE o.status = 'delivered' AND ${dateFilter} GROUP BY i.order_no) costs ON costs.order_no = o.order_no`, range);
        return { daily, items, profit };
      });
    }
    case 'shipment': {
      const [row] = await query(pool, 'SELECT courier, tracking, status, cod_received FROM admin_shipments WHERE order_no = ?', [p.order_no ?? '']);
      return row || null;
    }
    case 'saveShipment': {
      const courier = typeof p.courier === 'string' ? p.courier.trim() : '';
      const tracking = typeof p.tracking === 'string' ? p.tracking.trim() : '';
      const received = p.cod_received;
      if (!courier || courier.length > 100 || tracking.length > 120 || !shipmentStatuses.includes(p.status)
        || (received !== null && (typeof received !== 'number' || !Number.isFinite(received) || received < 0)))
        throw new Error('Enter valid courier and COD details');
      return transaction(async (db) => {
        const [order] = await query(db, 'SELECT payment, total FROM orders WHERE order_no = ? FOR UPDATE', [p.order_no ?? '']);
        if (!order) throw new Error('Order not found');
        if (received !== null && (order.payment.toLowerCase() !== 'cod' || received > Number(order.total)))
          throw new Error('COD received must be within the cash-on-delivery order total');
        await query(db, `INSERT INTO admin_shipments (order_no, courier, tracking, status, cod_received)
          VALUES (?, ?, ?, ?, ?) AS incoming ON DUPLICATE KEY UPDATE courier = incoming.courier,
          tracking = incoming.tracking, status = incoming.status, cod_received = incoming.cod_received`,
        [p.order_no, courier, tracking, p.status, received]);
        return { courier, tracking, status: p.status, cod_received: received };
      });
    }
    case 'purchaseCosts': {
      if (!Array.isArray(p.ids) || !p.ids.length || p.ids.length > 100 || !p.ids.every((id) => typeof id === 'string'))
        throw new Error('Choose up to 100 products');
      const rows = await query(pool, 'SELECT product_id, unit_cost FROM product_purchase_costs WHERE product_id IN (' + p.ids.map(() => '?').join(',') + ')', p.ids);
      return Object.fromEntries(rows.map((row) => [row.product_id, row.unit_cost]));
    }
    case 'inventoryHistory':
      return query(pool, `SELECT h.id, h.old_price, h.new_price, h.old_stock, h.new_stock, h.created_at,
        COALESCE(a.username, 'Deleted admin') AS actor FROM admin_inventory_changes h
        LEFT JOIN accounts a ON a.id = h.actor WHERE h.product_id = ? ORDER BY h.id DESC LIMIT 100`, [p.id ?? '']);
    case 'saveInventory': {
      if (!Array.isArray(p.rows) || !p.rows.length || p.rows.length > 100
        || new Set(p.rows.map((row) => row?.id)).size !== p.rows.length) throw new Error('Select 1 to 100 distinct products');
      return transaction(async (db) => {
        for (const row of [...p.rows].sort((a, b) => String(a?.id).localeCompare(String(b?.id)))) {
          if (!row || typeof row.id !== 'string' || !Number.isSafeInteger(row.stock) || row.stock < 0
            || row.stock > 2147483647 || typeof row.price !== 'number' || !Number.isFinite(row.price) || row.price < 0
            || Number(row.price.toFixed(2)) !== row.price || row.price >= 1e14) throw new Error('Invalid price or stock');
          const [old] = await query(db, 'SELECT price, stock, compare_at_price FROM products WHERE id = ? FOR UPDATE', [row.id]);
          if (!old || Number(old.price) !== row.expected_price || Number(old.stock) !== row.expected_stock)
            throw new Error('Price or stock changed. Refresh and retry your edit.');
          if (old.compare_at_price !== null && row.price >= Number(old.compare_at_price))
            throw new Error('Selling price must be lower than the regular price for ' + row.id);
          if (Object.hasOwn(row, 'unit_cost')) {
            const cost = row.unit_cost;
            if (cost !== null && (typeof cost !== 'number' || !Number.isFinite(cost) || cost < 0
              || cost >= 1e14 || Number(cost.toFixed(2)) !== cost)) throw new Error('Invalid purchase cost');
            const [previousCost] = await query(db, 'SELECT unit_cost FROM product_purchase_costs WHERE product_id = ? FOR UPDATE', [row.id]);
            if ((previousCost ? Number(previousCost.unit_cost) : null) !== row.expected_cost)
              throw new Error('Purchase cost changed. Reopen quick edit and retry.');
            if (cost === null && previousCost) await query(db, 'DELETE FROM product_purchase_costs WHERE product_id = ?', [row.id]);
            if (cost !== null) await query(db, `INSERT INTO product_purchase_costs (product_id, unit_cost)
              VALUES (?, ?) AS incoming ON DUPLICATE KEY UPDATE unit_cost = incoming.unit_cost`, [row.id, cost]);
          }
          if (row.price === Number(old.price) && row.stock === Number(old.stock)) continue;
          await query(db, 'UPDATE products SET price = ?, stock = ? WHERE id = ?', [row.price, row.stock, row.id]);
          await recordInventoryChange(db, actor, row.id, old, row);
        }
        return { saved: true };
      });
    }
    default: throw new Error('Unknown commerce operation');
  }
}

export async function recordInventoryChange(db, actor, id, old, current) {
  if (!actor || !old || (Number(old.price) === Number(current.price) && Number(old.stock) === Number(current.stock))) return;
  await query(db, `INSERT INTO admin_inventory_changes (product_id, actor, old_price, new_price, old_stock, new_stock)
    VALUES (?, ?, ?, ?, ?, ?)`, [id, actor, old.price, current.price, old.stock, current.stock]);
}
