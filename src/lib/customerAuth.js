// Customer accounts on GearGrid's own API (customer.* actions). Offers the small part of the
// Supabase Auth client that the storefront uses, so pages work the same on the self-hosted server.
import { api } from './api';

const storageKey = 'computerplus_customer_session';
const recoveryKey = 'computerplus_customer_recovery';
const listeners = new Set();
const nowSeconds = () => Math.floor(Date.now() / 1000);
const failure = (issue) => ({ message: issue?.message || 'The account service could not be reached. Try again.' });

function read(storage, key) {
  try { return JSON.parse(storage.getItem(key) || 'null'); } catch { return null; }
}
function write(storage, key, value) {
  try {
    if (value) storage.setItem(key, JSON.stringify(value));
    else storage.removeItem(key);
  } catch { /* private browsing: the session lasts for this page only */ }
}

let session = read(localStorage, storageKey);
let recoveryToken = read(sessionStorage, recoveryKey);
let renewTimer;

function notify(event) {
  for (const listener of listeners) listener(event, session);
}

function setSession(next, event) {
  session = next?.access_token ? next : null;
  write(localStorage, storageKey, session);
  clearTimeout(renewTimer);
  // Access tokens last an hour; renew two minutes early so open pages keep working.
  if (session?.refresh_token) renewTimer = setTimeout(() => { renew().catch(() => {}); },
    Math.max(0, (session.expires_at - 120) * 1000 - Date.now()));
  notify(event || (session ? 'SIGNED_IN' : 'SIGNED_OUT'));
}

let renewing;
function renew() {
  renewing ||= api('customer.refresh', { refresh_token: session?.refresh_token })
    .then((next) => setSession(next, 'TOKEN_REFRESHED'))
    .catch((issue) => {
      // A rejected refresh token means the session is over; a network error keeps it for a later try.
      if (!/Cannot reach|temporarily unavailable/.test(issue.message)) setSession(null);
      else throw issue;
    })
    .finally(() => { renewing = null; });
  return renewing;
}

// Email links arrive as ?account=confirmed|recovery#token=...&purpose=...  Read the token before the
// router sees it, and take it out of the address bar at once.
const link = new URLSearchParams(window.location.hash.slice(1));
const linkToken = link.get('token');
const linkPurpose = link.get('purpose');
if (linkToken && linkPurpose) {
  const clean = new URL(window.location.href);
  clean.hash = '';
  window.history.replaceState(window.history.state, '', clean);
}

const ready = (async () => {
  if (linkToken && linkPurpose) {
    try {
      const result = await api('customer.callback', { token: linkToken, purpose: linkPurpose });
      if (linkPurpose === 'reset') {
        recoveryToken = result?.recovery_token || null;
        write(sessionStorage, recoveryKey, recoveryToken);
      }
    } catch { /* an invalid or used link simply leaves the visitor signed out */ }
  }
  if (session?.refresh_token && session.expires_at - 120 <= nowSeconds()) await renew().catch(() => {});
  else if (session) setSession(session, 'INITIAL_SESSION');
})();

export const customerAuth = {
  onAuthStateChange(callback) {
    listeners.add(callback);
    ready.then(() => { if (listeners.has(callback)) callback('INITIAL_SESSION', session); });
    return { data: { subscription: { unsubscribe: () => listeners.delete(callback) } } };
  },

  async getSession() {
    await ready;
    if (session && session.expires_at - 60 <= nowSeconds()) await renew().catch(() => {});
    return { data: { session }, error: null };
  },

  /** True while a password-reset link has been opened and the new password is not set yet. */
  hasRecovery: () => Boolean(recoveryToken),

  async signInWithPassword({ email, password }) {
    try {
      setSession(await api('customer.sign_in', { email, password }));
      return { data: { session, user: session.user }, error: null };
    } catch (issue) { return { data: { session: null, user: null }, error: failure(issue) }; }
  },

  async signUp({ email, password, options = {} }) {
    try {
      // The server returns a ready session when the store has no email set up; otherwise it sends a confirmation link.
      const created = await api('customer.register', { email, password, profile: options.data || {} });
      if (created?.access_token) setSession(created);
      return { data: { session: created?.access_token ? session : null, user: session?.user || null }, error: null };
    } catch (issue) { return { data: { session: null, user: null }, error: failure(issue) }; }
  },

  async resetPasswordForEmail(email) {
    try {
      await api('customer.forgot', { email });
      return { data: {}, error: null };
    } catch (issue) { return { data: null, error: failure(issue) }; }
  },

  async updateUser(attributes = {}) {
    try {
      if (recoveryToken && attributes.password) {
        await api('customer.update', { recovery_token: recoveryToken, password: attributes.password });
        recoveryToken = null;
        write(sessionStorage, recoveryKey, null);
        setSession(null);
        return { data: { user: null }, error: null };
      }
      const { data: { session: current } } = await this.getSession();
      if (!current) return { data: { user: null }, error: { message: 'Please log in again.' } };
      const { data, email, password, current_password } = attributes;
      const result = await api('customer.update', { data, email, password, current_password }, current.access_token);
      if (result?.session) setSession(result.session, 'USER_UPDATED');
      else if (result?.user) setSession({ ...session, user: result.user }, 'USER_UPDATED');
      return { data: { user: session?.user || null }, error: null };
    } catch (issue) { return { data: { user: null }, error: failure(issue) }; }
  },

  async signOut() {
    const current = session;
    setSession(null);
    if (current) await api('customer.sign_out', { refresh_token: current.refresh_token }, current.access_token).catch(() => {});
    return { error: null };
  },
};

export function accountRedirect(action) {
  const url = new URL(window.location.href);
  url.hash = '';
  url.search = '';
  url.pathname = '/';
  url.searchParams.set('account', action);
  return url.href;
}
