import { randomUUID } from 'node:crypto';
import { changed, foreignKeyViolation, pool, query, transaction, uniqueViolation } from './db.js';
import { recordInventoryChange } from './commerce.js';

const taxonomy = { group: 'product_groups', category: 'product_categories', brand: 'product_brands' };

function groupBy(rows, key) {
  const groups = new Map();
  for (const row of rows) groups.set(row[key], [...(groups.get(row[key]) || []), row]);
  return groups;
}

async function snapshot() {
  const [[{ settings }], groups, categoryRows, brands, attributes, optionRows] = await Promise.all([
    query(pool, 'select settings from store_settings where singleton = 1'),
    query(pool, 'select id, name from product_groups order by name'),
    query(pool, 'select id, name, group_id from product_categories order by name'),
    query(pool, 'select id, name, logo from product_brands order by name'),
    query(pool, 'select id, name from attributes order by name, id'),
    query(pool, 'select id, name, attribute_id from attribute_values order by name, id'),
  ]);
  const categories = groupBy(categoryRows, 'group_id');
  const options = groupBy(optionRows, 'attribute_id');
  return {
    settings, brands,
    groups: groups.map((group) => ({ ...group, categories: (categories.get(group.id) || []).map(({ id, name }) => ({ id, name })) })),
    attributes: attributes.map((attribute) => ({ ...attribute, values: (options.get(attribute.id) || []).map(({ id, name }) => ({ id, name })) })),
  };
}

async function importTaxonomy({ kind, rows }) {
  return transaction(async (db) => {
    let added = 0;
    for (const row of rows) {
      const name = typeof row?.name === 'string' ? row.name.trim() : '';
      if (!name || name.length > 100) throw new Error('Each name must contain 1 to 100 characters');
      if (kind === 'category') {
        const parent = typeof row.group_name === 'string' ? row.group_name.trim() : '';
        if (!parent || parent.length > 100) throw new Error('Each subcategory needs a parent category name');
        const [group] = await query(db, 'select id from product_groups where name = $1', [parent]);
        if (!group) throw new Error('Parent category "' + parent + '" was not found');
        added += await changed(db, 'insert into product_categories (id, group_id, name) values ($1, $2, $3) on conflict do nothing',
          [randomUUID(), group.id, name]);
      } else {
        added += await changed(db, `insert into ${taxonomy[kind]} (id, name) values ($1, $2) on conflict do nothing`, [randomUUID(), name]);
      }
    }
    return { added, skipped: rows.length - added };
  });
}

async function saveProduct(p) {
  return transaction(async (db) => {
    const [old] = await query(db, 'select price, stock, pc_specs, compare_at_price, gallery, seo, features, specs from products where id = $1 for update', [p.id]);
    if (old && p.create_only) throw new Error('This product ID is already in use');
    if (p.expected_stock != null && p.expected_stock !== old?.stock)
      throw new Error('Stock changed since you opened this product. Reopen it to see the latest stock');
    const specs = Object.hasOwn(p, 'pc_specs') ? p.pc_specs : old?.pc_specs;
    const previousPrice = Object.hasOwn(p, 'compare_at_price') ? p.compare_at_price : old?.compare_at_price;
    const fields = [p.name, p.sku, p.description, p.price, p.stock, p.group_id || null, p.category_id || null,
      p.brand_id || null, p.unit, p.image, Boolean(p.active), specs ? JSON.stringify(specs) : null, previousPrice ?? null, p.id];
    const gallery = JSON.stringify(Object.hasOwn(p, 'gallery') ? p.gallery : (old?.gallery ?? []));
    const seo = JSON.stringify(Object.hasOwn(p, 'seo') ? p.seo : (old?.seo ?? {}));
    const features = JSON.stringify(Object.hasOwn(p, 'features') ? p.features : (old?.features ?? []));
    const specRows = JSON.stringify(Object.hasOwn(p, 'specs') ? p.specs : (old?.specs ?? []));
    if (old) {
      await query(db, `update products set name = $1, sku = $2, description = $3, price = $4, stock = $5, group_id = $6,
        category_id = $7, brand_id = $8, unit = $9, image = $10, active = $11, pc_specs = $12, compare_at_price = $13, gallery = $15, seo = $16, features = $17, specs = $18
        where id = $14`, [...fields, gallery, seo, features, specRows]);
    } else {
      await query(db, `insert into products
        (name, sku, description, price, stock, group_id, category_id, brand_id, unit, image, active, pc_specs, compare_at_price, id, gallery, seo, features, specs)
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)`, [...fields, gallery, seo, features, specRows]);
    }
    await recordInventoryChange(db, p.actor, p.id, old, p);
    if (Object.hasOwn(p, 'unit_cost')) {
      if (p.unit_cost === null) await query(db, 'delete from product_purchase_costs where product_id = $1', [p.id]);
      else await query(db, `insert into product_purchase_costs (product_id, unit_cost) values ($1, $2)
        on conflict (product_id) do update set unit_cost = excluded.unit_cost`, [p.id, p.unit_cost]);
    }
    if (p.attribute_value_ids) {
      await query(db, 'delete from product_attribute_values where product_id = $1', [p.id]);
      for (const value of p.attribute_value_ids)
        await query(db, 'insert into product_attribute_values (product_id, value_id) values ($1, $2)', [p.id, value]);
    }
    return { id: p.id };
  });
}

async function manageAttributes(action, p) {
  const option = action.startsWith('attribute_value_');
  const table = option ? 'attribute_values' : 'attributes';
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  if (option && !uuid.test(String(p.attribute_id || ''))) throw new Error('Choose an attribute');
  if (p.id && !uuid.test(String(p.id))) throw new Error('This attribute or option no longer exists');
  const where = option ? 'id = $1 and attribute_id = $2' : 'id = $1';
  const args = option ? [p.id, p.attribute_id] : [p.id];
  if (action.endsWith('_delete')) {
    if (!p.id || !await changed(pool, `delete from ${table} where ${where}`, args)) throw new Error('This attribute or option no longer exists');
    return { id: p.id };
  }
  const name = typeof p.name === 'string' ? p.name.trim() : '';
  if (!name || name.length > 80) throw new Error('Enter a name of 1 to 80 characters');
  if (p.id) {
    const placeholders = option ? 'id = $2 and attribute_id = $3' : 'id = $2';
    if (!await changed(pool, `update ${table} set name = $1 where ${placeholders}`, [name, ...args]))
      throw new Error('This attribute or option no longer exists');
    return { id: p.id };
  }
  const id = randomUUID();
  if (option) await query(pool, 'insert into attribute_values (id, attribute_id, name) values ($1, $2, $3)', [id, p.attribute_id, name]);
  else await query(pool, 'insert into attributes (id, name) values ($1, $2)', [id, name]);
  return { id };
}

async function saveTaxonomy(action, p) {
  const table = taxonomy[p.kind];
  const category = p.kind === 'category';
  const keys = category ? [p.id, p.group_id] : [p.id];
  const where = category ? 'id = $1 and group_id = $2' : 'id = $1';
  if (action === 'taxonomy_delete') {
    await query(pool, `delete from ${table} where ${where}`, keys);
    return { id: p.id };
  }
  await transaction(async (db) => {
    const [row] = await query(db, `select id from ${table} where ${where} for update`, keys);
    const nameParam = '$' + (keys.length + 1);
    if (p.kind === 'brand') await query(db, `insert into product_brands (id, name, logo) values ($1, $2, $3)
      on conflict (id) do update set name = excluded.name, logo = excluded.logo`, [p.id, p.name, p.logo || '']);
    else if (row) await query(db, `update ${table} set name = ${nameParam} where ${where}`, [...keys, p.name]);
    else if (category) await query(db, 'insert into product_categories (id, group_id, name) values ($1, $2, $3)', [...keys, p.name]);
    else await query(db, `insert into ${table} (id, name) values ($1, $2)`, [...keys, p.name]);
  });
  return { id: p.id };
}

export async function consoleData(action, p = {}) {
  try {
    switch (action) {
      case 'snapshot': return await snapshot();
      case 'settings_patch':
        return await transaction(async (db) => {
          const [{ settings }] = await query(db, 'select settings from store_settings where singleton = 1 for update');
          const updated = { ...settings, ...p };
          await query(db, 'update store_settings set settings = $1 where singleton = 1', [updated]);
          return updated;
        });
      case 'product_save': return await saveProduct(p);
      case 'product_delete':
        await query(pool, 'delete from products where id = $1', [p.id]);
        return { id: p.id };
      case 'taxonomy_import': return await importTaxonomy(p);
      case 'taxonomy_save':
      case 'taxonomy_delete': return await saveTaxonomy(action, p);
      case 'attribute_save':
      case 'attribute_delete':
      case 'attribute_value_save':
      case 'attribute_value_delete': return await manageAttributes(action, p);
      default: throw new Error('Unknown store operation');
    }
  } catch (error) {
    if (uniqueViolation(error)) throw new Error('An entry with this name or ID already exists');
    if (foreignKeyViolation(error)) {
      if (/^update or delete/.test(error.message)) throw new Error('This entry is still in use. Reassign the related items first');
      throw new Error('A selected entry no longer exists. Refresh and choose it again');
    }
    throw error;
  }
}
