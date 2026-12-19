// Usage:
//   node backend/postgres/manage.js migrate        create or update the database tables
//   node backend/postgres/manage.js create-admin   add an administrator (asks for the details)
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline';
import { hashPassword } from './auth.js';
import { pool, query, uniqueViolation } from './db.js';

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

const commands = { migrate, 'create-admin': createAdmin };
const command = commands[process.argv[2]];
if (!command) {
  console.error('Commands: migrate, create-admin');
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
