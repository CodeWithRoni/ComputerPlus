import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import nodemailer from 'nodemailer';
import { registrationEmailTemplate } from '../../supabase/functions/geargrid-api/registration-email.js';
import { pool, query, transaction } from './connection.js';

const derive = promisify(scrypt);
const invalidLogin = 'Invalid username, email or password';
const expired = 'Your session has expired. Sign in again.';
const now = () => Math.floor(Date.now() / 1000);
const digest = (token) => createHash('sha256').update(token).digest();
const bearer = (header) => /^Bearer ([\w-]{43})$/i.exec(header || '')?.[1];
const publicUser = ({ id, email, profile }) => ({ id, email, user_metadata: profile });

function emailAddress(value) {
  const email = String(value || '').trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) throw new Error('Enter a valid email address');
  return email;
}

export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 72)
    throw new Error('Use a password between 8 and 72 characters');
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + (await derive(password, salt, 64)).toString('hex');
}

async function matches(password, hash) {
  if (typeof password !== 'string' || password.length > 72) return false;
  const [salt, key] = (hash || '00000000000000000000000000000000:' + '0'.repeat(128)).split(':');
  return timingSafeEqual(await derive(password, salt, 64), Buffer.from(key, 'hex')) && Boolean(hash);
}

async function token(db, id, purpose, ttl, email = null) {
  const value = randomBytes(32).toString('base64url');
  await query(db, 'INSERT INTO auth_tokens VALUES (?, ?, ?, ?, ?)', [digest(value), id, purpose, now() + ttl, email]);
  return value;
}

async function findToken(db, value, purpose, lock = false) {
  if (typeof value !== 'string' || !/^[\w-]{43}$/.test(value)) return;
  const [record] = await query(db, `SELECT a.*, t.email AS pending_email
    FROM auth_tokens t JOIN accounts a ON a.id = t.account_id
    WHERE t.token_hash = ? AND t.purpose = ? AND t.expires_at > ?${lock ? ' FOR UPDATE' : ''}`, [digest(value), purpose, now()]);
  return record;
}

async function session(db, account) {
  await query(db, 'DELETE FROM auth_tokens WHERE account_id = ? AND expires_at <= ?', [account.id, now()]);
  return {
    access_token: await token(db, account.id, 'access', 3600),
    refresh_token: await token(db, account.id, 'refresh', 30 * 86400),
    expires_at: now() + 3600,
    user: publicUser(account),
  };
}

export function createAuth(env) {
  const mailer = env.SMTP_URL && env.MAIL_FROM ? nodemailer.createTransport(env.SMTP_URL) : null;

  async function send(account, to, purpose) {
    if (!mailer) throw new Error('Account email is temporarily unavailable');
    const [{ settings }] = await query(pool, 'SELECT settings FROM store_settings WHERE singleton = 1');
    const value = await token(pool, account.id, purpose, purpose === 'reset' ? 1800 : 86400, to);
    const link = new URL(env.STORE_URL);
    link.searchParams.set('account', purpose === 'reset' ? 'recovery' : 'confirmed');
    link.hash = new URLSearchParams({ token: value, purpose }).toString();
    const message = purpose === 'confirm'
      ? registrationEmailTemplate(settings.registration_email || {})
      : { subject: purpose === 'reset' ? 'Reset your password' : 'Confirm your new email address' };
    try {
      await mailer.sendMail({
        from: env.MAIL_FROM, to, subject: message.subject, text: link.href,
        html: message.html?.replace('{{ .ConfirmationURL }}', link.href.replaceAll('&', '&amp;')),
      });
    } catch {
      await query(pool, 'DELETE FROM auth_tokens WHERE token_hash = ?', [digest(value)]);
      throw new Error('Account email is temporarily unavailable');
    }
  }

  async function signIn(login, password, admin = false) {
    const key = String(login || '').trim().toLowerCase().slice(0, 254);
    const [account] = await query(pool, admin
      ? 'SELECT * FROM accounts WHERE is_admin = 1 AND (email = ? OR username = ?)'
      : 'SELECT * FROM accounts WHERE email = ? AND is_admin = 0', admin ? [key, key] : [key]);
    if (!await matches(password, account?.password_hash) || !account.verified) throw new Error(invalidLogin);
    return transaction(async (db) => {
      const [current] = await query(db, 'SELECT * FROM accounts WHERE id = ? FOR UPDATE', [account.id]);
      if (!current?.verified || current.password_hash !== account.password_hash || Boolean(current.is_admin) !== admin) throw new Error(invalidLogin);
      return session(db, current);
    });
  }

  async function refresh(value, admin = false) {
    return transaction(async (db) => {
      const account = await findToken(db, value, 'refresh', true);
      if (!account?.verified || Boolean(account.is_admin) !== admin) throw new Error(expired);
      await query(db, 'DELETE FROM auth_tokens WHERE token_hash = ?', [digest(value)]);
      return session(db, account);
    });
  }

  return {
    signIn: (login, password) => signIn(login, password, true),
    refresh: (value) => refresh(value, true),
    async adminIdentity(header) {
      const account = await findToken(pool, bearer(header), 'access');
      if (!account?.verified || !account.is_admin) return null;
      const [role] = await query(pool, `SELECT COALESCE(p.permission, r.role, 'admin') AS role FROM accounts a
        LEFT JOIN admin_roles r ON r.account_id = a.id
        LEFT JOIN admin_staff_permissions p ON p.account_id = a.id WHERE a.id = ?`, [account.id]);
      return { id: account.id, role: role?.role || 'admin' };
    },
    async canManage(header) {
      const account = await findToken(pool, bearer(header), 'access');
      return Boolean(account?.verified && account.is_admin);
    },
    async customerId(header) {
      const account = await findToken(pool, bearer(header), 'access');
      return account?.verified && !account.is_admin ? account.id : null;
    },
    async customer(action, payload, request) {
      const access = bearer(request.headers.get('Authorization'));
      switch (action) {
        case 'customer.sign_in': return signIn(payload.email, payload.password);
        case 'customer.refresh': return refresh(payload.refresh_token);
        case 'customer.register': {
          const email = emailAddress(payload.email);
          const passwordHash = await hashPassword(payload.password);
          const profile = Object.fromEntries(['first_name', 'last_name', 'phone'].map((key) => [key, String(payload.profile?.[key] || '').trim().slice(0, 80)]));
          if (!profile.first_name || !profile.last_name || !/^\+?\d{8,15}$/.test(profile.phone)) throw new Error('Enter a valid name and mobile number');
          if (!mailer) throw new Error('Account email is temporarily unavailable');
          const account = { id: randomUUID(), email };
          try {
            await query(pool, 'INSERT INTO accounts (id, email, password_hash, profile) VALUES (?, ?, ?, ?)', [account.id, email, passwordHash, JSON.stringify(profile)]);
          } catch (error) {
            if (error.code !== 'ER_DUP_ENTRY') throw error;
            const [pending] = await query(pool, 'SELECT * FROM accounts WHERE email = ? AND verified = 0 AND is_admin = 0', [email]);
            if (pending && await matches(payload.password, pending.password_hash)) await send(pending, email, 'confirm');
            return null;
          }
          await send(account, email, 'confirm');
          return null;
        }
        case 'customer.forgot': {
          const email = emailAddress(payload.email);
          if (!mailer) throw new Error('Account email is temporarily unavailable');
          const [account] = await query(pool, 'SELECT * FROM accounts WHERE email = ? AND verified = 1 AND is_admin = 0', [email]);
          if (account) await send(account, email, 'reset');
          return null;
        }
        case 'customer.callback':
          return transaction(async (db) => {
            const { token: value, purpose } = payload;
            if (!['confirm', 'reset', 'email'].includes(purpose)) throw new Error('Invalid email link');
            const account = await findToken(db, value, purpose, true);
            if (!account || account.is_admin) throw new Error('This email link is invalid or expired');
            await query(db, 'DELETE FROM auth_tokens WHERE token_hash = ?', [digest(value)]);
            if (purpose === 'reset') return { recovery_token: await token(db, account.id, 'recovery', 600) };
            if (purpose === 'confirm') await query(db, 'UPDATE accounts SET verified = 1 WHERE id = ?', [account.id]);
            else {
              await query(db, 'UPDATE accounts SET email = ? WHERE id = ?', [account.pending_email, account.id]);
              await query(db, "DELETE FROM auth_tokens WHERE account_id = ? AND purpose IN ('email','reset','recovery')", [account.id]);
            }
            return null;
          });
        case 'customer.sign_out':
        case 'admin.sign_out': {
          const account = await findToken(pool, access, 'access') || await findToken(pool, payload.refresh_token, 'refresh');
          if (account && Boolean(account.is_admin) === action.startsWith('admin.')) {
            const hashes = [access, payload.refresh_token].filter((value) => typeof value === 'string' && value.length === 43).map(digest);
            for (const hash of hashes) await query(pool, 'DELETE FROM auth_tokens WHERE token_hash = ? AND account_id = ?', [hash, account.id]);
          }
          return null;
        }
        case 'customer.update': {
          const result = await transaction(async (db) => {
            const recovery = Boolean(payload.recovery_token);
            const account = await findToken(db, recovery ? payload.recovery_token : access, recovery ? 'recovery' : 'access', true);
            if (!account?.verified || account.is_admin) throw new Error(expired);
            if (recovery && !payload.password) throw new Error('A new password is required');
            if (payload.password !== undefined) {
              if (!recovery && !await matches(payload.current_password, account.password_hash)) throw new Error('Current password is incorrect');
              await query(db, 'UPDATE accounts SET password_hash = ? WHERE id = ?', [await hashPassword(payload.password), account.id]);
              await query(db, 'DELETE FROM auth_tokens WHERE account_id = ?', [account.id]);
            }
            if (recovery) return { session: null };
            if (payload.data && typeof payload.data === 'object') {
              for (const key of ['first_name', 'last_name', 'phone', 'fax', 'address_book', 'saved_pcs']) {
                if (Object.hasOwn(payload.data, key)) account.profile[key] = payload.data[key];
              }
              const encoded = JSON.stringify(account.profile);
              if (Buffer.byteLength(encoded) > 65536) throw new Error('Profile data is too large');
              await query(db, 'UPDATE accounts SET profile = ? WHERE id = ?', [encoded, account.id]);
            }
            const email = payload.email ? emailAddress(payload.email) : account.email;
            const updatedSession = payload.password !== undefined ? await session(db, account) : null;
            return { account, email, session: updatedSession };
          });
          if (result.account && result.email !== result.account.email) await send(result.account, result.email, 'email');
          return { session: result.session, user: result.account && publicUser(result.account) };
        }
        default: throw new Error('Unknown account action');
      }
    },
  };
}
