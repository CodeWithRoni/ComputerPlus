import { paymentAttempts } from './payments.js';
import { pool, query, transaction } from './db.js';

export const shipmentStatuses = ['Preparing', 'Dispatched', 'Delivered', 'Returned', 'Failed'];
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (value) => datePattern.test(value) && Number.isFinite(Date.parse(value))
  && new Date(value).toISOString().slice(0, 10) === value;
const money = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value < 1e14 && Number(value.toFixed(2)) === value;

// Report days are Dhaka calendar days: from 00:00 on `from` to 24:00 on `to`, Asia/Dhaka.
const dateFilter = "o.created_at >= ($1::date::timestamp at time zone 'Asia/Dhaka') and o.created_at < (($2::date + 1)::timestamp at time zone 'Asia/Dhaka')";
const dhakaDay = "to_char(o.created_at at time zone 'Asia/Dhaka', 'YYYY-MM-DD')";

export async function commerceAdmin(operation, p, actor) {
  switch (operation) {
    case 'sales': {
      if (!validDate(p.from) || !validDate(p.to) || p.from > p.to) throw new Error('Choose a valid date range');
      const range = [p.from, p.to];
      const [daily, items, [profit]] = await Promise.all([
        query(pool, `select ${dhakaDay} as day, count(*) as orders, count(*) filter (where o.status = 'delivered') as delivered,
          coalesce(sum(o.total) filter (where o.status = 'delivered'), 0) as amount
          from orders o where ${dateFilter} group by 1 order by 1 desc`, range),
        query(pool, `select i.product_id, max(i.name) as name, max(c.name) as category, sum(i.qty) as quantity, sum(i.total) as amount
          from order_items i join orders o on o.order_no = i.order_no
          left join products p on p.id = i.product_id
          left join product_categories c on c.id = p.category_id and c.group_id = p.group_id
          where o.status = 'delivered' and ${dateFilter} group by i.product_id order by amount desc, i.product_id`, range),
        query(pool, `select count(*) as orders,
          count(*) filter (where costs.complete) as covered,
          coalesce(sum(costs.revenue - coalesce(a.discount, 0) - costs.cost) filter (where costs.complete), 0) as amount
          from orders o left join order_adjustments a on a.order_no = o.order_no
          join (select i.order_no, count(c.product_id) = count(*) as complete, sum(i.total) as revenue, sum(i.qty * c.unit_cost) as cost
            from orders o join order_items i on i.order_no = o.order_no
            left join order_purchase_costs c on c.order_no = i.order_no and c.product_id = i.product_id
            where o.status = 'delivered' and ${dateFilter} group by i.order_no) costs on costs.order_no = o.order_no`, range),
      ]);
      return { daily, items, profit };
    }
    case 'payments':
      return paymentAttempts(p.order_no);
    case 'messages':
      return query(pool, `select channel, recipient, step, ok, error, created_at from order_notifications
        where order_no = $1 order by created_at, id limit 50`, [String(p.order_no ?? '')]);
    case 'shipment': {
      const [row] = await query(pool, `select courier, tracking, status, cod_received, consignment_id, courier_status, cod_amount, updated_at
        from admin_shipments where order_no = $1`, [String(p.order_no ?? '')]);
      return row || null;
    }
    case 'saveShipment': {
      const courier = typeof p.courier === 'string' ? p.courier.trim() : '';
      const tracking = typeof p.tracking === 'string' ? p.tracking.trim() : '';
      const received = p.cod_received ?? null;
      if (!courier || courier.length > 100 || tracking.length > 120 || !shipmentStatuses.includes(p.status)
        || (received !== null && !money(received)))
        throw new Error('Enter valid courier and COD details');
      return transaction(async (db) => {
        const [order] = await query(db, 'select payment, total from orders where order_no = $1 for update', [String(p.order_no ?? '')]);
        if (!order) throw new Error('Order not found');
        if (received !== null && (order.payment.toLowerCase() !== 'cod' || received > Number(order.total)))
          throw new Error('COD received must be within the cash-on-delivery order total');
        await query(db, `insert into admin_shipments (order_no, courier, tracking, status, cod_received) values ($1, $2, $3, $4, $5)
          on conflict (order_no) do update set courier = excluded.courier, tracking = excluded.tracking,
          status = excluded.status, cod_received = excluded.cod_received`, [p.order_no, courier, tracking, p.status, received]);
        return { courier, tracking, status: p.status, cod_received: received };
      });
    }
    case 'purchaseCosts': {
      if (!Array.isArray(p.ids) || !p.ids.length || p.ids.length > 100 || !p.ids.every((id) => typeof id === 'string'))
        throw new Error('Choose up to 100 products');
      const rows = await query(pool, 'select product_id, unit_cost from product_purchase_costs where product_id = any($1)', [p.ids]);
      return Object.fromEntries(rows.map((row) => [row.product_id, row.unit_cost]));
    }
    case 'inventoryHistory':
      return query(pool, `select h.id, h.old_price, h.new_price, h.old_stock, h.new_stock, h.created_at,
        coalesce(a.username, a.email, 'Deleted admin') as actor from admin_inventory_changes h
        left join accounts a on a.id = h.actor where h.product_id = $1 order by h.id desc limit 100`, [String(p.id ?? '')]);
    case 'saveInventory': {
      if (!Array.isArray(p.rows) || !p.rows.length || p.rows.length > 100
        || new Set(p.rows.map((row) => row?.id)).size !== p.rows.length) throw new Error('Select 1 to 100 distinct products');
      return transaction(async (db) => {
        for (const row of [...p.rows].sort((a, b) => String(a?.id).localeCompare(String(b?.id)))) {
          if (!row || typeof row.id !== 'string' || !Number.isSafeInteger(row.stock) || row.stock < 0
            || row.stock > 2147483647 || !money(row.price)) throw new Error('Invalid price or stock');
          const [old] = await query(db, 'select price, stock, compare_at_price from products where id = $1 for update', [row.id]);
          if (!old || old.price !== row.expected_price || old.stock !== row.expected_stock)
            throw new Error('Price or stock changed. Refresh and retry your edit.');
          if (old.compare_at_price !== null && row.price >= old.compare_at_price)
            throw new Error('Selling price must be lower than the regular price for ' + row.id);
          if (Object.hasOwn(row, 'unit_cost')) {
            const cost = row.unit_cost;
            if (cost !== null && !money(cost)) throw new Error('Invalid purchase cost');
            const [previousCost] = await query(db, 'select unit_cost from product_purchase_costs where product_id = $1 for update', [row.id]);
            if ((previousCost ? previousCost.unit_cost : null) !== row.expected_cost)
              throw new Error('Purchase cost changed. Reopen quick edit and retry.');
            if (cost === null && previousCost) await query(db, 'delete from product_purchase_costs where product_id = $1', [row.id]);
            if (cost !== null) await query(db, `insert into product_purchase_costs (product_id, unit_cost) values ($1, $2)
              on conflict (product_id) do update set unit_cost = excluded.unit_cost`, [row.id, cost]);
          }
          if (row.price === old.price && row.stock === old.stock) continue;
          await query(db, 'update products set price = $1, stock = $2 where id = $3', [row.price, row.stock, row.id]);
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
  await query(db, `insert into admin_inventory_changes (product_id, actor, old_price, new_price, old_stock, new_stock)
    values ($1, $2, $3, $4, $5, $6)`, [id, actor, old.price, current.price, old.stock, current.stock]);
}
