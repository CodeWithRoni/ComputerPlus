import { randomUUID } from 'node:crypto';
import { pool, query, transaction, uniqueViolation } from './db.js';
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
    const [order] = await query(db, 'select order_no from orders where order_no = $1', [data.reference]);
    if (!order) throw new Error('Order number was not found');
  }
  const [existing] = await query(db, 'select section from admin_workspace_records where id = $1 for update', [id]);
  if (existing && existing.section !== section) throw new Error('Record belongs to another section');
  if (existing && importing) return false;
  const unique = section === 'taxRules' ? (data.status === 'Active' ? ["data->>'status' = 'Active'", null] : null)
    : section === 'coupons' ? ["data->>'title' = $3", data.title]
    : data.slug ? ["data->>'slug' = $3", data.slug] : null;
  if (unique) {
    // One lock serialises these checks so two admins cannot create the same code or slug at once.
    await query(db, 'select singleton from store_settings where singleton = 1 for update');
    const [condition, value] = unique;
    const [duplicate] = await query(db, `select id from admin_workspace_records where section = $1 and id <> $2 and ${condition} limit 1`,
      value === null ? [section, id] : [section, id, value]);
    if (duplicate) throw new Error(section === 'taxRules' ? 'Deactivate the current tax rule before activating another' : 'That code or slug already exists');
  }
  if (existing) await query(db, 'update admin_workspace_records set data = $1 where id = $2', [data, id]);
  else await query(db, 'insert into admin_workspace_records (id, section, data) values ($1, $2, $3)', [id, section, data]);
  return true;
}

export async function publishedContent({ section, slug }) {
  if (!['pages', 'articles'].includes(section) || !slugFormat.test(String(slug || ''))) throw new Error('Page not found');
  const [row] = await query(pool, `select data from admin_workspace_records where section = $1
    and data->>'slug' = $2 and data->>'status' = 'Published' order by updated_at desc, id limit 1`, [section, slug]);
  if (!row) throw new Error('Page not found');
  return { title: row.data.title, body: row.data.notes, updated_at: row.updated_at };
}

/** Published pages (for the footer) or articles (for the blog), newest first. */
export async function publishedList({ section }) {
  if (!['pages', 'articles'].includes(section)) throw new Error('Unknown content section');
  const rows = await query(pool, `select data->>'title' as title, data->>'slug' as slug, updated_at,
    left(data->>'notes', 400) as excerpt from admin_workspace_records
    where section = $1 and data->>'status' = 'Published' order by ${section === 'pages' ? "data->>'title'" : 'updated_at desc'}, id limit 100`, [section]);
  return rows.map(({ excerpt, ...row }) => section === 'pages' ? { title: row.title, slug: row.slug }
    : { ...row, excerpt: excerpt.replace(/^#+\s*/gm, '').replace(/^-\s+/gm, '').replace(/\s+/g, ' ').trim().slice(0, 220) });
}

export async function workspace(action, p, adminId) {
  const section = p.section;
  switch (action) {
    case 'list':
      if (section === 'adminUsers') return query(pool, `select a.id, a.username, a.email, coalesce(p.permission, r.role, 'admin') as role
        from accounts a left join admin_roles r on r.account_id = a.id left join admin_staff_permissions p on p.account_id = a.id
        where a.is_admin order by a.username, a.email`);
      if (section === 'activity') return query(pool, `select l.id, coalesce(a.username, a.email, 'Deleted admin') as actor, l.action, l.created_at
        from admin_activity l left join accounts a on a.id = l.admin_id order by l.id desc limit 200`);
      if (section === 'taxShipping') return query(pool, `select o.area, count(*) as orders, sum(o.delivery) as shipping,
        coalesce(sum(a.tax), 0) as tax from orders o left join order_adjustments a on a.order_no = o.order_no
        where o.status = 'delivered' group by o.area order by o.area`);
      if (!Object.hasOwn(sections, section)) throw new Error('Unknown workspace section');
      return query(pool, 'select id, data, updated_at from admin_workspace_records where section = $1 order by updated_at desc, id', [section]);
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
        await query(pool, `insert into accounts (id, email, username, password_hash, is_admin, verified, profile)
          values ($1, $2, $3, $4, true, true, '{}')`, [randomUUID(), email, username, await hashPassword(p.password)]);
      } catch (error) {
        if (uniqueViolation(error)) throw new Error('That username or email address is already in use');
        throw error;
      }
      return { saved: true };
    }
    case 'setRole':
      if (!['admin', 'viewer', 'orders', 'inventory', 'finance'].includes(p.role) || !uuidFormat.test(String(p.id)) || p.id === adminId)
        throw new Error('Choose another admin account and a valid role');
      return transaction(async (db) => {
        const [account] = await query(db, 'select id from accounts where id = $1 and is_admin for update', [p.id]);
        if (!account) throw new Error('Admin account was not found');
        if (p.role === 'viewer') await query(db, "insert into admin_roles values ($1, 'viewer') on conflict (account_id) do update set role = 'viewer'", [p.id]);
        else await query(db, 'delete from admin_roles where account_id = $1', [p.id]);
        await query(db, 'delete from admin_staff_permissions where account_id = $1', [p.id]);
        if (['orders', 'inventory', 'finance'].includes(p.role))
          await query(db, 'insert into admin_staff_permissions values ($1, $2)', [p.id, p.role]);
        return { saved: true };
      });
    case 'export':
      return { version: 1, records: await query(pool, 'select id, section, data from admin_workspace_records order by id') };
    case 'import': {
      if (p.version !== 1 || !Array.isArray(p.records) || p.records.length > 1000) throw new Error('Invalid workspace backup');
      return transaction(async (db) => {
        let added = 0;
        for (const row of p.records) {
          if (!uuidFormat.test(String(row?.id))) throw new Error('Invalid backup record ID');
          if (await recordSave(db, row.section, row.id, row.data, true)) added++;
        }
        return { added, skipped: p.records.length - added };
      });
    }
    case 'audit':
      return query(pool, 'insert into admin_activity (admin_id, action) values ($1, $2)', [adminId, String(p.action).slice(0, 100)]);
    default: throw new Error('Unknown workspace action');
  }
}
