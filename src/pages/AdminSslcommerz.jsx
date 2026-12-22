import { useEffect, useState } from 'react';

// Settings → Payment Gateways: SSLCommerz online payment. The store password is write-only.
export default function AdminSslcommerz({ call }) {
  const [view, setView] = useState(null);
  const [draft, setDraft] = useState(null);
  const [status, setStatus] = useState({ kind: '', text: '' });
  const [busy, setBusy] = useState(false);
  const load = (data) => { setView(data); setDraft({ ...data, store_password: '', clear_password: false }); };
  useEffect(() => { call('admin.payments.sslcommerz.get').then(load).catch((e) => setStatus({ kind: 'bad', text: e.message })); }, [call]);
  if (!draft) return <section className="console-panel">{status.text ? <p className="console-alert" role="alert">{status.text}</p> : <p role="status">Loading…</p>}</section>;
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const save = async (event) => {
    event.preventDefault();
    setBusy(true); setStatus({ kind: '', text: '' });
    try { load(await call('admin.payments.sslcommerz.save', draft)); setStatus({ kind: 'ok', text: 'SSLCommerz settings saved' }); }
    catch (e) { setStatus({ kind: 'bad', text: e.message }); } finally { setBusy(false); }
  };
  const site = window.location.origin;

  return <form className="console-panel" onSubmit={save}>
    <div className="console-panel-heading"><div><h2>SSLCommerz online payment</h2>
      <p>Customers pay by card, bKash, Nagad, Rocket or internet banking. Orders are marked paid only after SSLCommerz confirms the payment.</p></div>
      <label className="console-switch"><input type="checkbox" checked={draft.enabled} onChange={(e) => set({ enabled: e.target.checked })} /> Online payment on</label></div>
    <div className="console-settings-grid">
      <label className="field"><span>Mode</span>
        <select value={draft.sandbox ? 'sandbox' : 'live'} onChange={(e) => set({ sandbox: e.target.value === 'sandbox' })}>
          <option value="sandbox">Sandbox (testing, no real money)</option><option value="live">Live (real payments)</option>
        </select></label>
      <label className="field"><span>Store ID</span><input value={draft.store_id} autoComplete="off" spellCheck="false" placeholder="From SSLCommerz" onChange={(e) => set({ store_id: e.target.value })} /></label>
      <label className="field"><span>Store password {view.has_password && <small className="console-saved">saved</small>}</span>
        <input type="password" value={draft.store_password} autoComplete="new-password" placeholder={view.has_password ? 'Leave empty to keep the saved password' : 'Store password (API key)'}
          onChange={(e) => set({ store_password: e.target.value, clear_password: false })} /></label>
    </div>
    {view.has_password && <label className="console-check"><input type="checkbox" checked={draft.clear_password} onChange={(e) => set({ clear_password: e.target.checked, store_password: '' })} /> Remove the saved password</label>}
    <div className="console-note" style={{ marginTop: 14 }}>
      In the SSLCommerz merchant panel (My Store → IPN Settings), set the IPN address to <code>{site}/pay/sslcommerz/ipn</code>.
      Sandbox and live use different store IDs and passwords.
    </div>
    {status.text && <p className={status.kind === 'ok' ? 'console-success' : 'console-alert'} role={status.kind === 'ok' ? 'status' : 'alert'} style={{ marginTop: 12 }}>{status.text}</p>}
    <div className="console-settings-actions" style={{ marginTop: 14 }}>
      <small>{!draft.sandbox && draft.enabled ? 'Live mode: customers pay real money.' : 'The password stays on the server and is never shown again.'}</small>
      <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save SSLCommerz settings'}</button>
    </div>
  </form>;
}
