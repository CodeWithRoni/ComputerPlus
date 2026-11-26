import { randomUUID } from 'node:crypto';
import { pool, query, transaction } from './connection.js';
import { hashPassword } from './auth.js';

const sections = {
  returns: { statuses: ['Requested', 'Approved', 'Received', 'Closed', 'Rejected'], fields: ['title', 'reference', 'notes'] },
  tickets: { statuses: ['Open', 'In progress', 'Resolved'], fields: ['title', 'reference', 'notes'] },
  coupons: { statuses: ['Draft', 'Active', 'Inactive'], fields: ['title', 'rate', 'notes'] },
  campaigns: { statuses: ['Draft', 'Ready', 'Archived'], fields: ['title', 'channel', 'notes'] },
  pages: { statuses: ['Draft', 'Published', 'Archived'], fields: ['title', 'slug', 'notes'] },
  articles: { statuses: ['Draft', 'Published', 'Archived'], fields: ['title', 'slug', 'notes'] },
  payouts: { statuses: ['Pending', 'Recorded', 'Reconciled'], fields: ['title', 'amount', 'notes'] },
  taxRules: { statuses: ['Draft', 'Active', 'Inactive'], fields: ['title', 'rate', 'notes'] },
  notifications: { statuses: ['Unread', 'Read', 'Archived'], fields: ['title', 'notes'] },
};

const slugFormat = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const uuidFormat = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function clean(section, input) {
  const schema = Object.hasOwn(sections, section) && sections[section];
  if (!schema || !input || !schema.statuses.includes(input.status)) throw new Error('Invalid workspace record');
  const record = { status: input.status };
  for (const field of schema.fields) {
    const value = String(input[field] ?? '').trim();
    if (value.length > (field === 'notes' ? 5000 : 160)) throw new Error('Field is too long');
    record[field] = value;
  }
  if (!record.title) throw new Error('Enter a title');
  if (section === 'returns' && !record.reference) throw new Error('Enter an order number');
  if (section === 'coupons') {
    record.title = record.title.toUpperCase();
    if (!/^[A-Z0-9-]{3,32}$/.test(record.title)) throw new Error('Enter a valid coupon code');
  }
  if (record.slug !== undefined && !slugFormat.test(record.slug)) throw new Error('Enter a valid slug, such as about-us');
  if (record.channel !== undefined && !['Email', 'SMS'].includes(record.channel)) throw new Error('Choose Email or SMS');
  for (const field of ['amount', 'rate']) {
    if (record[field] === undefined) continue;
    const value = Number(record[field]);
    if (!record[field] || !Number.isFinite(value) || value < 0 || value > (field === 'rate' ? 100 : 100000000)) throw new Error('Enter a valid ' + field);
    record[field] = value;
  }
  return record;
}

async function recordSave(db, section, id, input, importing = false) {
  const data = clean(section, input);
  if (section === 'returns') {
    const [order] = await query(db, 'SELECT order_no FROM orders WHERE order_no = ?', [data.reference]);
    if (!order) throw new Error('Order number was not found');
  }
  const [existing] = await query(db, 'SELECT section FROM admin_workspace_records WHERE id = ? FOR UPDATE', [id]);
  if (existing && existing.section !== section) throw new Error('Record belongs to another section');
  if (existing && importing) return false;
  if (data.slug || section === 'coupons' || (section === 'taxRules' && data.status === 'Active')) {
    await query(db, 'SELECT singleton FROM store_settings WHERE singleton = 1 FOR UPDATE');
    const [duplicate] = await query(db, `SELECT id FROM admin_workspace_records WHERE section = ? AND id <> ?
      AND CASE WHEN ? = 'taxRules' THEN data->>'$.status' = 'Active'
               WHEN ? = 'coupons' THEN data->>'$.title' = ?
               ELSE data->>'$.slug' = ? END LIMIT 1 FOR UPDATE`, [section, id, section, section, data.title, data.slug ?? null]);
    if (duplicate) throw new Error(section === 'taxRules' ? 'Deactivate the current tax rule before activating another' : 'That code or slug already exists');
  }
  if (existing) await query(db, 'UPDATE admin_workspace_records SET data = ? WHERE id = ?', [JSON.stringify(data), id]);
  else await query(db, 'INSERT INTO admin_workspace_records (id, section, data) VALUES (?, ?, ?)', [id, section, JSON.stringify(data)]);
  return true;
}

export async function publishedContent({ section, slug }) {
  if (!['pages', 'articles'].includes(section) || !slugFormat.test(String(slug || ''))) throw new Error('Page not found');
  const [row] = await query(pool, `SELECT data FROM admin_workspace_records WHERE section = ?
    AND data->>'$.slug' = ? AND data->>'$.status' = 'Published' ORDER BY updated_at DESC, id LIMIT 1`, [section, slug]);
  if (!row) throw new Error('Page not found');
  return { title: row.data.title, body: row.data.notes };
}

export async function workspace(action, p, adminId) {
  const section = p.section;
  switch (action) {
    case 'list':
      if (section === 'adminUsers') return query(pool, `SELECT a.id, a.username, a.email, COALESCE(p.permission, r.role, 'admin') AS role
        FROM accounts a LEFT JOIN admin_roles r ON r.account_id = a.id LEFT JOIN admin_staff_permissions p ON p.account_id = a.id WHERE a.is_admin = 1 ORDER BY a.username, a.email`);
      if (section === 'activity') return query(pool, `SELECT l.id, COALESCE(a.username, a.email, 'Deleted admin') AS actor, l.action, l.created_at
        FROM admin_activity l LEFT JOIN accounts a ON a.id = l.admin_id ORDER BY l.id DESC LIMIT 200`);
      if (section === 'taxShipping') return query(pool, `SELECT o.area, COUNT(*) AS orders, SUM(o.delivery) AS shipping,
        COALESCE(SUM(a.tax), 0) AS tax FROM orders o LEFT JOIN order_adjustments a ON a.order_no = o.order_no
        WHERE o.status = 'delivered' GROUP BY o.area ORDER BY o.area`);
      if (!Object.hasOwn(sections, section)) throw new Error('Unknown workspace section');
      return query(pool, 'SELECT id, data, updated_at FROM admin_workspace_records WHERE section = ? ORDER BY updated_at DESC, id', [section]);
    case 'save': {
      const id = p.id || randomUUID();
      if (!uuidFormat.test(id)) throw new Error('Invalid record ID');
      await transaction((db) => recordSave(db, section, id, p.data));
      return { id };
    }
    case 'createAdmin': {
      const email = String(p.email || '').trim().toLowerCase();
      const username = String(p.username || '').trim().toLowerCase();
      if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username) || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid username and email address');
      try {
        await query(pool, 'INSERT INTO accounts VALUES (?, ?, ?, ?, 1, 1, JSON_OBJECT())', [randomUUID(), email, username, await hashPassword(p.password)]);
      } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') throw new Error('That username or email address is already in use');
        throw error;
      }
      return { saved: true };
    }
    case 'setRole':
      if (!['admin', 'viewer', 'orders', 'inventory', 'finance'].includes(p.role) || !uuidFormat.test(p.id) || p.id === adminId)
        throw new Error('Choose another admin account and a valid role');
      return transaction(async (db) => {
        const [account] = await query(db, 'SELECT id FROM accounts WHERE id = ? AND is_admin = 1 FOR UPDATE', [p.id]);
        if (!account) throw new Error('Admin account was not found');
        if (p.role === 'viewer') await query(db, "INSERT INTO admin_roles VALUES (?, 'viewer') ON DUPLICATE KEY UPDATE role = 'viewer'", [p.id]);
        else await query(db, 'DELETE FROM admin_roles WHERE account_id = ?', [p.id]);
        await query(db, 'DELETE FROM admin_staff_permissions WHERE account_id = ?', [p.id]);
        if (['orders', 'inventory', 'finance'].includes(p.role))
          await query(db, 'INSERT INTO admin_staff_permissions VALUES (?, ?)', [p.id, p.role]);
        return { saved: true };
      });
    case 'export':
      return { version: 1, records: await query(pool, 'SELECT id, section, data FROM admin_workspace_records ORDER BY id') };
    case 'import': {
      if (p.version !== 1 || !Array.isArray(p.records) || p.records.length > 1000) throw new Error('Invalid workspace backup');
      return transaction(async (db) => {
        let added = 0;
        for (const row of p.records) {
          if (!uuidFormat.test(row?.id)) throw new Error('Invalid backup record ID');
          if (await recordSave(db, row.section, row.id, row.data, true)) added++;
        }
        return { added, skipped: p.records.length - added };
      });
    }
    case 'audit':
      return query(pool, 'INSERT INTO admin_activity (admin_id, action) VALUES (?, ?)', [adminId, p.action]);
    default: throw new Error('Unknown workspace action');
  }
}
