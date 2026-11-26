import { randomUUID } from 'node:crypto';
import { pool, query, transaction } from './connection.js';

import { recordInventoryChange } from './commerce-admin.js';

const taxonomy = { group: 'product_groups', category: 'product_categories', brand: 'product_brands' };

async function snapshot() {
  return transaction(async (db) => {
    const [{ settings }] = await query(db, 'SELECT settings FROM store_settings WHERE singleton = 1');
    const groups = await query(db, 'SELECT id, name FROM product_groups ORDER BY name');
    const categories = Map.groupBy(await query(db, 'SELECT id, name, group_id FROM product_categories ORDER BY name'), (row) => row.group_id);
    const brands = await query(db, 'SELECT id, name FROM product_brands ORDER BY name');
    const attributes = await query(db, 'SELECT id, name FROM attributes ORDER BY name, id');
    const options = Map.groupBy(await query(db, 'SELECT id, name, attribute_id FROM attribute_values ORDER BY name, id'), (row) => row.attribute_id);
    return {
      settings, brands,
      groups: groups.map((group) => ({ ...group, categories: (categories.get(group.id) || []).map(({ id, name }) => ({ id, name })) })),
      attributes: attributes.map((attribute) => ({ ...attribute, values: (options.get(attribute.id) || []).map(({ id, name }) => ({ id, name })) })),
    };
  });
}

async function importTaxonomy({ kind, rows }) {
  return transaction(async (db) => {
    let added = 0;
    for (const row of rows) {
      const name = typeof row?.name === 'string' ? row.name.trim() : '';
      if (!name || name.length > 100) throw new Error('Each name must contain 1 to 100 characters');
      try {
        if (kind === 'category') {
          const parent = typeof row.group_name === 'string' ? row.group_name.trim() : '';
          if (!parent || parent.length > 100) throw new Error('Each subcategory needs a parent category name');
          const [group] = await query(db, 'SELECT id FROM product_groups WHERE name = ?', [parent]);
          if (!group) throw new Error('Parent category "' + parent + '" was not found');
          await query(db, 'INSERT INTO product_categories (id, group_id, name) VALUES (?, ?, ?)', [randomUUID(), group.id, name]);
        } else {
          await query(db, `INSERT INTO ${taxonomy[kind]} (id, name) VALUES (?, ?)`, [randomUUID(), name]);
        }
        added++;
      } catch (error) {
        if (error.code !== 'ER_DUP_ENTRY') throw error;
      }
    }
    return { added, skipped: rows.length - added };
  });
}

async function saveProduct(p) {
  return transaction(async (db) => {
    const [old] = await query(db, 'SELECT price, stock, pc_specs, compare_at_price FROM products WHERE id = ? FOR UPDATE', [p.id]);
    if (old && p.create_only) throw new Error('This product ID is already in use');
    if (p.expected_stock != null && p.expected_stock !== old?.stock)
      throw new Error('Stock changed since you opened this product. Reopen it to see the latest stock');
    const specs = Object.hasOwn(p, 'pc_specs') ? p.pc_specs : old?.pc_specs;
    const previousPrice = Object.hasOwn(p, 'compare_at_price') ? p.compare_at_price : old?.compare_at_price;
    const fields = [p.name, p.sku, p.description, p.price, p.stock, p.group_id || null, p.category_id || null,
      p.brand_id || null, p.unit, p.image, p.active, specs ? JSON.stringify(specs) : null, previousPrice ?? null, p.id];
    if (old) {
      await query(db, `UPDATE products SET name=?, sku=?, description=?, price=?, stock=?, group_id=?, category_id=?,
        brand_id=?, unit=?, image=?, active=?, pc_specs=?, compare_at_price=? WHERE id=?`, fields);
    } else {
      await query(db, `INSERT INTO products
        (name, sku, description, price, stock, group_id, category_id, brand_id, unit, image, active, pc_specs, compare_at_price, id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, fields);
    }
    await recordInventoryChange(db, p.actor, p.id, old, p);
    if (p.attribute_value_ids) {
      await query(db, 'DELETE FROM product_attribute_values WHERE product_id = ?', [p.id]);
      for (const value of p.attribute_value_ids)
        await query(db, 'INSERT INTO product_attribute_values (product_id, value_id) VALUES (?, ?)', [p.id, value]);
    }
    return { id: p.id };
  });
}

async function manageAttributes(action, p) {
  const option = action.startsWith('attribute_value_');
  const table = option ? 'attribute_values' : 'attributes';
  const where = option ? 'id = ? AND attribute_id = ?' : 'id = ?';
  const args = option ? [p.id, p.attribute_id] : [p.id];
  if (option && !p.attribute_id) throw new Error('Choose an attribute');
  if (action.endsWith('_delete')) {
    const result = await query(pool, `DELETE FROM ${table} WHERE ${where}`, args.map((value) => value ?? null));
    if (!result.affectedRows) throw new Error('This attribute or option no longer exists');
    return { id: p.id };
  }
  const name = typeof p.name === 'string' ? p.name.trim() : '';
  if (!name || name.length > 80) throw new Error('Enter a name of 1 to 80 characters');
  if (p.id) {
    const result = await query(pool, `UPDATE ${table} SET name = ? WHERE ${where}`, [name, ...args]);
    if (!result.affectedRows) throw new Error('This attribute or option no longer exists');
    return { id: p.id };
  }
  const id = randomUUID();
  if (option) await query(pool, 'INSERT INTO attribute_values (id, attribute_id, name) VALUES (?, ?, ?)', [id, p.attribute_id, name]);
  else await query(pool, 'INSERT INTO attributes (id, name) VALUES (?, ?)', [id, name]);
  return { id };
}

export async function consoleData(action, p = {}) {
  try {
    switch (action) {
      case 'snapshot': return await snapshot();
      case 'settings_patch':
        return await transaction(async (db) => {
          const [{ settings }] = await query(db, 'SELECT settings FROM store_settings WHERE singleton = 1 FOR UPDATE');
          const updated = { ...settings, ...p };
          await query(db, 'UPDATE store_settings SET settings = ? WHERE singleton = 1', [JSON.stringify(updated)]);
          return updated;
        });
      case 'product_save': return await saveProduct(p);
      case 'product_delete':
        await query(pool, 'DELETE FROM products WHERE id = ?', [p.id]);
        return { id: p.id };
      case 'taxonomy_import': return await importTaxonomy(p);
      case 'taxonomy_save':
      case 'taxonomy_delete': {
        const table = taxonomy[p.kind];
        const category = p.kind === 'category';
        const keys = category ? [p.id, p.group_id] : [p.id];
        const where = category ? 'id = ? AND group_id = ?' : 'id = ?';
        if (action === 'taxonomy_delete') await query(pool, `DELETE FROM ${table} WHERE ${where}`, keys);
        else await transaction(async (db) => {
          const [row] = await query(db, `SELECT id FROM ${table} WHERE ${where} FOR UPDATE`, keys);
          if (row) await query(db, `UPDATE ${table} SET name = ? WHERE ${where}`, [p.name, ...keys]);
          else if (category) await query(db, 'INSERT INTO product_categories (id, group_id, name) VALUES (?, ?, ?)', [...keys, p.name]);
          else await query(db, `INSERT INTO ${table} (id, name) VALUES (?, ?)`, [...keys, p.name]);
        });
        return { id: p.id };
      }
      case 'attribute_save':
      case 'attribute_delete':
      case 'attribute_value_save':
      case 'attribute_value_delete': return await manageAttributes(action, p);
      default: throw new Error('Unknown store operation');
    }
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') throw new Error('An entry with this name or ID already exists');
    if (error.code === 'ER_ROW_IS_REFERENCED_2') throw new Error('This entry is still in use. Reassign the related items first');
    if (error.code === 'ER_NO_REFERENCED_ROW_2') throw new Error('A selected entry no longer exists. Refresh and choose it again');
    throw error;
  }
}
