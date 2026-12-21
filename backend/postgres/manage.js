// Usage:
//   node backend/postgres/manage.js migrate        create or update the database tables
//   node backend/postgres/manage.js create-admin   add an administrator (asks for the details)
//   node backend/postgres/manage.js seed           add the starting categories, brands, filters and draft pages
//                                                  (entries that already exist are left alone)
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline';
import { hashPassword } from './auth.js';
import { pool, query, transaction, uniqueViolation } from './db.js';
import { attributes, brands, groups, pages } from './catalog-seed.js';

// One reader for every question; lines that arrive early (typed ahead or piped) wait in a queue.
let reader;
let muted = false;
let ended = false;
const lines = [];
const waiting = [];
function ask(question, hidden = false) {
  if (!reader) {
    reader = createInterface({ input: process.stdin, output: process.stdout, terminal: Boolean(process.stdin.isTTY) });
    const write = reader._writeToOutput.bind(reader);
    // Passwords are not echoed while they are typed.
    reader._writeToOutput = (text) => { if (!muted) write(text); };
    reader.on('line', (line) => (waiting.length ? waiting.shift().resolve(line) : lines.push(line)));
    reader.on('close', () => {
      ended = true;
      for (const { reject } of waiting.splice(0)) reject(new Error('Input ended before all details were entered'));
    });
  }
  process.stdout.write(question);
  muted = hidden;
  return new Promise((resolve, reject) => {
    const done = (line) => {
      if (hidden && process.stdin.isTTY) process.stdout.write('\n');
      muted = false;
      resolve(line.trim());
    };
    if (lines.length) done(lines.shift());
    else if (ended) reject(new Error('Input ended before all details were entered'));
    else waiting.push({ resolve: done, reject });
  });
}

async function migrate() {
  await pool.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
  console.log('Database is ready.');
}

async function createAdmin() {
  const username = (await ask('Admin username (3-32 letters, digits, . _ -): ')).toLowerCase();
  const email = (await ask('Admin email: ')).toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new Error('Enter a valid username and email address');
  const password = await ask('Password (8-72 characters): ', true);
  if (password !== await ask('Repeat the password: ', true)) throw new Error('The passwords do not match');
  try {
    await query(pool, `insert into accounts (id, email, username, password_hash, is_admin, verified, profile)
      values ($1, $2, $3, $4, true, true, '{}')`, [randomUUID(), email, username, await hashPassword(password)]);
  } catch (error) {
    if (uniqueViolation(error)) throw new Error('That username or email address is already in use');
    throw error;
  }
  console.log(`Administrator "${username}" created. Sign in at ${process.env.STORE_URL || 'your site'}admin.html`);
}

const slug = (name) => name.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function seed() {
  const added = await transaction(async (db) => {
    const count = { categories: 0, brands: 0, filters: 0, pages: 0 };
    const insert = async (key, sql, args) => { count[key] += (await db.query(sql, args)).rowCount; };
    for (const [name, categories] of groups) {
      await insert('categories', 'insert into product_groups (id, name) values ($1, $2) on conflict do nothing', [slug(name), name]);
      const [group] = await query(db, 'select id from product_groups where name = $1', [name]);
      for (const category of categories)
        await insert('categories', 'insert into product_categories (id, group_id, name) values ($1, $2, $3) on conflict do nothing',
          [slug(category), group.id, category]);
    }
    for (const name of brands)
      await insert('brands', 'insert into product_brands (id, name) values ($1, $2) on conflict do nothing', [slug(name), name]);
    for (const [name, values] of attributes) {
      await insert('filters', 'insert into attributes (id, name) values ($1, $2) on conflict do nothing', [randomUUID(), name]);
      const [attribute] = await query(db, 'select id from attributes where lower(name) = lower($1)', [name]);
      for (const value of values)
        await insert('filters', 'insert into attribute_values (id, attribute_id, name) values ($1, $2, $3) on conflict do nothing',
          [randomUUID(), attribute.id, value]);
    }
    for (const [title, pageSlug, notes] of pages) {
      const [existing] = await query(db, "select id from admin_workspace_records where section = 'pages' and data->>'slug' = $1", [pageSlug]);
      if (!existing) await insert('pages', "insert into admin_workspace_records (id, section, data) values ($1, 'pages', $2)",
        [randomUUID(), { status: 'Draft', title, slug: pageSlug, notes }]);
    }
    return count;
  });
  console.log(`Catalog ready: ${added.categories} categories and subcategories, ${added.brands} brands, `
    + `${added.filters} filters and options, ${added.pages} draft pages added.`);
}

const commands = { migrate, 'create-admin': createAdmin, seed };
const command = commands[process.argv[2]];
if (!command) {
  console.error('Commands: migrate, create-admin, seed');
  process.exit(2);
}
command().then(() => {
  reader?.close();
  return pool.end();
}).catch(async (error) => {
  reader?.close();
  console.error(error.message);
  await pool.end().catch(() => {});
  process.exit(1);
});
