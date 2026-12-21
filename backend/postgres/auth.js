import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { mailer as currentMailer } from './messaging.js';
import { registrationEmailTemplate } from '../../supabase/functions/geargrid-api/registration-email.js';
import { pool, query, transaction, uniqueViolation } from './db.js';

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
  // A dummy hash keeps the timing the same when the account does not exist.
  const [salt, key] = (hash || '00000000000000000000000000000000:' + '0'.repeat(128)).split(':');
  return timingSafeEqual(await derive(password, salt, 64), Buffer.from(key, 'hex')) && Boolean(hash);
}

async function token(db, id, purpose, ttl, email = null) {
  const value = randomBytes(32).toString('base64url');
  await query(db, 'insert into auth_tokens (token_hash, account_id, purpose, expires_at, email) values ($1, $2, $3, $4, $5)',
    [digest(value), id, purpose, now() + ttl, email]);
  return value;
}

async function findToken(db, value, purpose, lock = false) {
  if (typeof value !== 'string' || !/^[\w-]{43}$/.test(value)) return;
  const [record] = await query(db, `select a.*, t.email as pending_email
    from auth_tokens t join accounts a on a.id = t.account_id
    where t.token_hash = $1 and t.purpose = $2 and t.expires_at > $3${lock ? ' for update' : ''}`, [digest(value), purpose, now()]);
  return record;
}

async function session(db, account) {
  await query(db, 'delete from auth_tokens where account_id = $1 and expires_at <= $2', [account.id, now()]);
  return {
    access_token: await token(db, account.id, 'access', 3600),
    refresh_token: await token(db, account.id, 'refresh', 30 * 86400),
    expires_at: now() + 3600,
    user: publicUser(account),
  };
}

export function createAuth(env) {
  // The email server can change in the admin panel, so it is looked up each time.
  async function send(account, to, purpose) {
    const mailer = await currentMailer(env);
    if (!mailer) throw new Error('Account email is temporarily unavailable');
    const [{ settings }] = await query(pool, 'select settings from store_settings where singleton = 1');
    const value = await token(pool, account.id, purpose, purpose === 'reset' ? 1800 : 86400, to);
    const link = new URL(env.STORE_URL);
    link.searchParams.set('account', purpose === 'reset' ? 'recovery' : 'confirmed');
    link.hash = new URLSearchParams({ token: value, purpose }).toString();
    const message = purpose === 'confirm'
      ? registrationEmailTemplate(settings.registration_email || {})
      : { subject: purpose === 'reset' ? 'Reset your password' : 'Confirm your new email address' };
    try {
      await mailer.sendMail({
        to, subject: message.subject, text: link.href,
        html: message.html?.replace('{{ .ConfirmationURL }}', link.href.replaceAll('&', '&amp;')),
      });
    } catch (error) {
      console.error('Mail delivery failed:', error.code || error.message);
      await query(pool, 'delete from auth_tokens where token_hash = $1', [digest(value)]);
      throw new Error('Account email is temporarily unavailable');
    }
  }

  async function signIn(login, password, admin = false) {
    const key = String(login || '').trim().toLowerCase().slice(0, 254);
    const [account] = await query(pool, admin
      ? 'select * from accounts where is_admin and (email = $1 or username = $1)'
      : 'select * from accounts where email = $1 and not is_admin', [key]);
    if (!await matches(password, account?.password_hash) || !account.verified) throw new Error(invalidLogin);
    return transaction(async (db) => {
      const [current] = await query(db, 'select * from accounts where id = $1 for update', [account.id]);
      if (!current?.verified || current.password_hash !== account.password_hash || current.is_admin !== admin) throw new Error(invalidLogin);
      return session(db, current);
    });
  }

  async function refresh(value, admin = false) {
    return transaction(async (db) => {
      const account = await findToken(db, value, 'refresh', true);
      if (!account?.verified || account.is_admin !== admin) throw new Error(expired);
      await query(db, 'delete from auth_tokens where token_hash = $1', [digest(value)]);
      return session(db, account);
    });
  }

  return {
    emailEnabled: async () => Boolean(await currentMailer(env)),
    signIn: (login, password) => signIn(login, password, true),
    refresh: (value) => refresh(value, true),
    async adminIdentity(header) {
      const account = await findToken(pool, bearer(header), 'access');
      if (!account?.verified || !account.is_admin) return null;
      const [role] = await query(pool, `select coalesce(p.permission, r.role, 'admin') as role from accounts a
        left join admin_roles r on r.account_id = a.id
        left join admin_staff_permissions p on p.account_id = a.id where a.id = $1`, [account.id]);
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
      const mailer = ['customer.register', 'customer.forgot', 'customer.update'].includes(action) ? await currentMailer(env) : null;
      switch (action) {
        case 'customer.sign_in': return signIn(payload.email, payload.password);
        case 'customer.refresh': return refresh(payload.refresh_token);
        case 'customer.register': {
          const email = emailAddress(payload.email);
          const passwordHash = await hashPassword(payload.password);
          const profile = Object.fromEntries(['first_name', 'last_name', 'phone'].map((key) => [key, String(payload.profile?.[key] || '').trim().slice(0, 80)]));
          if (!profile.first_name || !profile.last_name || !/^\+?\d{8,15}$/.test(profile.phone)) throw new Error('Enter a valid name and mobile number');
          // Without outgoing email there is no way to confirm an address, so accounts are ready at once.
          const account = { id: randomUUID(), email, profile, verified: !mailer, is_admin: false };
          try {
            await query(pool, 'insert into accounts (id, email, password_hash, verified, profile) values ($1, $2, $3, $4, $5)',
              [account.id, email, passwordHash, account.verified, profile]);
          } catch (error) {
            if (!uniqueViolation(error)) throw error;
            const [pending] = await query(pool, 'select * from accounts where email = $1 and not verified and not is_admin', [email]);
            if (mailer && pending && await matches(payload.password, pending.password_hash)) await send(pending, email, 'confirm');
            if (!mailer) throw new Error('An account with this email already exists. Log in instead.');
            return null;
          }
          if (!mailer) return transaction((db) => session(db, account));
          await send(account, email, 'confirm');
          return null;
        }
        case 'customer.forgot': {
          const email = emailAddress(payload.email);
          if (!mailer) throw new Error('Password reset by email is not set up for this store yet. Contact the shop for help.');
          const [account] = await query(pool, 'select * from accounts where email = $1 and verified and not is_admin', [email]);
          if (account) await send(account, email, 'reset');
          return null;
        }
        case 'customer.callback':
          return transaction(async (db) => {
            const { token: value, purpose } = payload;
            if (!['confirm', 'reset', 'email'].includes(purpose)) throw new Error('Invalid email link');
            const account = await findToken(db, value, purpose, true);
            if (!account || account.is_admin) throw new Error('This email link is invalid or expired');
            await query(db, 'delete from auth_tokens where token_hash = $1', [digest(value)]);
            if (purpose === 'reset') return { recovery_token: await token(db, account.id, 'recovery', 600) };
            if (purpose === 'confirm') await query(db, 'update accounts set verified = true where id = $1', [account.id]);
            else {
              const [taken] = await query(db, 'select id from accounts where email = $1 and id <> $2', [account.pending_email, account.id]);
              if (taken) throw new Error('That email address is already used by another account');
              await query(db, 'update accounts set email = $1 where id = $2', [account.pending_email, account.id]);
              await query(db, "delete from auth_tokens where account_id = $1 and purpose in ('email', 'reset', 'recovery')", [account.id]);
            }
            return null;
          });
        case 'customer.sign_out':
        case 'admin.sign_out': {
          const account = await findToken(pool, access, 'access') || await findToken(pool, payload.refresh_token, 'refresh');
          if (account && account.is_admin === action.startsWith('admin.')) {
            const hashes = [access, payload.refresh_token].filter((value) => typeof value === 'string' && value.length === 43).map(digest);
            for (const hash of hashes) await query(pool, 'delete from auth_tokens where token_hash = $1 and account_id = $2', [hash, account.id]);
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
              await query(db, 'update accounts set password_hash = $1 where id = $2', [await hashPassword(payload.password), account.id]);
              await query(db, 'delete from auth_tokens where account_id = $1', [account.id]);
            }
            if (recovery) return { session: null };
            if (payload.data && typeof payload.data === 'object') {
              for (const key of ['first_name', 'last_name', 'phone', 'fax', 'address_book', 'saved_pcs']) {
                if (Object.hasOwn(payload.data, key)) account.profile[key] = payload.data[key];
              }
              if (Buffer.byteLength(JSON.stringify(account.profile)) > 65536) throw new Error('Profile data is too large');
              await query(db, 'update accounts set profile = $1 where id = $2', [account.profile, account.id]);
            }
            const email = payload.email ? emailAddress(payload.email) : account.email;
            if (email !== account.email && !mailer) throw new Error('Changing the email address needs store email, which is not set up yet');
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
