import { api } from './api';

const key = 'geargrid_node_customer_session';
const listeners = new Set();
let recoveryToken;
let renewing;
let timer;
let handlingLink;

function read() {
  try { return JSON.parse(localStorage.getItem(key)); }
  catch { return null; }
}

function schedule(session) {
  clearTimeout(timer);
  if (session) {
    timer = setTimeout(() => {
      getSession().then(({ error }) => {
        if (error) timer = setTimeout(() => schedule(read()), 30000);
      });
    }, Math.max(0, session.expires_at * 1000 - Date.now() - 60000));
  }
}

function store(session, event) {
  if (session) localStorage.setItem(key, JSON.stringify(session));
  else localStorage.removeItem(key);
  schedule(session);
  for (const listener of listeners) listener(event, session);
}

async function getSession() {
  try {
    const session = read();
    if (!session || session.expires_at * 1000 - Date.now() > 60000) return { data: { session } };
    function refresh() {
      const current = read();
      if (!current || current.refresh_token !== session.refresh_token) return current;
      return api('customer.refresh', { refresh_token: session.refresh_token }).then((next) => {
        if (read()?.refresh_token === session.refresh_token) store(next, 'TOKEN_REFRESHED');
        return read();
      }).catch((error) => {
        if (error.status !== 401) throw error;
        if (read()?.refresh_token === session.refresh_token) store(null, 'SIGNED_OUT');
        return read();
      });
    }
    renewing ||= (navigator.locks ? navigator.locks.request(key, refresh) : Promise.resolve().then(refresh))
      .finally(() => { renewing = null; });
    return { data: { session: await renewing } };
  } catch (error) {
    return { data: { session: null }, error };
  }
}

window.addEventListener('storage', (event) => {
  if (event.key !== key) return;
  const session = read();
  schedule(session);
  for (const listener of listeners) listener('SESSION_CHANGED', session);
});

async function result(work) {
  try { return { data: await work(), error: null }; }
  catch (error) { return { data: null, error }; }
}

export const customerAuth = {
  getSession,
  onAuthStateChange(listener) {
    listeners.add(listener);
    getSession().then(({ data }) => {
      schedule(data.session);
      if (listeners.has(listener)) listener('INITIAL_SESSION', data.session);
    });
    return { data: { subscription: { unsubscribe: () => listeners.delete(listener) } } };
  },
  signInWithPassword: ({ email, password }) => result(async () => {
    const session = await api('customer.sign_in', { email, password });
    store(session, 'SIGNED_IN');
    return { session };
  }),
  signUp: ({ email, password, options }) => result(async () => {
    await api('customer.register', { email, password, profile: options?.data });
    return { session: null };
  }),
  resetPasswordForEmail: (email) => result(() => api('customer.forgot', { email })),
  completeEmailLink(token, purpose) {
    if (handlingLink?.token !== token) {
      handlingLink = { token, promise: result(async () => {
        const data = await api('customer.callback', { token, purpose });
        recoveryToken = data?.recovery_token;
        return data;
      }) };
    }
    return handlingLink.promise;
  },
  canRecover: () => Boolean(recoveryToken),
  resetPassword: (password) => result(async () => {
    await api('customer.update', { password, recovery_token: recoveryToken });
    recoveryToken = null;
    store(null, 'SIGNED_OUT');
  }),
  updateUser: (payload) => result(async () => {
    const { data, error } = await getSession();
    if (error) throw error;
    const session = data.session;
    if (!session) throw new Error('Please sign in again');
    const updated = await api('customer.update', payload, session.access_token);
    if (read()?.user.id === session.user.id)
      store(updated.session || { ...read(), user: updated.user }, 'USER_UPDATED');
    return { user: updated.user };
  }),
  signOut: () => result(async () => {
    const session = read();
    if (session) await api('customer.sign_out', { refresh_token: session.refresh_token }, session.access_token);
    store(null, 'SIGNED_OUT');
  }),
};
