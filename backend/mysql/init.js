import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { pool, query } from './connection.js';
import { hashPassword } from './auth.js';

try {
  const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  for (const statement of schema.split(';').map((part) => part.trim()).filter(Boolean)) await pool.query(statement);
  const { ADMIN_EMAIL, ADMIN_USERNAME, ADMIN_PASSWORD } = process.env;
  if (ADMIN_EMAIL || ADMIN_USERNAME || ADMIN_PASSWORD) {
    const email = ADMIN_EMAIL?.trim().toLowerCase();
    const username = ADMIN_USERNAME?.trim().toLowerCase();
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      || !/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username || '')) throw new Error('Set a valid ADMIN_EMAIL and ADMIN_USERNAME');
    const [account] = await query(pool, 'SELECT email, username, is_admin FROM accounts WHERE email = ? OR username = ?', [email, username]);
    if (!account) {
      await query(pool, 'INSERT INTO accounts VALUES (?, ?, ?, ?, 1, 1, JSON_OBJECT())',
        [randomUUID(), email, username, await hashPassword(ADMIN_PASSWORD)]);
    } else if (!account.is_admin || account.email !== email || account.username !== username) {
      throw new Error('Admin email or username is already in use');
    }
  }
  console.log('MySQL schema initialized');
} finally {
  await pool.end();
}
