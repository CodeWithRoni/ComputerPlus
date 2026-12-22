import { useEffect, useState } from 'react';

// Settings → Courier Services: connect Steadfast and Pathao. Keys and passwords are write-only.
export default function AdminCouriers({ call }) {
  const [view, setView] = useState(null);
  const [draft, setDraft] = useState(null);
  const [status, setStatus] = useState({ kind: '', text: '' });
  const [busy, setBusy] = useState(false);
  const [stores, setStores] = useState(null);
  const load = (data) => {
    setView(data);
    setDraft({ steadfast: { enabled: data.steadfast.enabled, api_key: '', secret_key: '', clear: false },
      pathao: { ...data.pathao, client_secret: '', password: '', clear: false } });
  };
  useEffect(() => { call('admin.couriers.get').then(load).catch((e) => setStatus({ kind: 'bad', text: e.message })); }, [call]);
  if (!draft) return <section className="console-panel">{status.text ? <p className="console-alert" role="alert">{status.text}</p> : <p role="status">Loading…</p>}</section>;
  const setSf = (patch) => setDraft((d) => ({ ...d, steadfast: { ...d.steadfast, ...patch } }));
  const setPa = (patch) => setDraft((d) => ({ ...d, pathao: { ...d.pathao, ...patch } }));
  const run = async (work, success) => {
    setBusy(true); setStatus({ kind: '', text: '' });
    try { const text = await work(); setStatus({ kind: 'ok', text: text || success }); } catch (e) { setStatus({ kind: 'bad', text: e.message }); } finally { setBusy(false); }
  };
  const save = () => run(async () => load(await call('admin.couriers.save', draft)), 'Courier settings saved');
  const sf = draft.steadfast, pa = draft.pathao;
  const copy = (value) => navigator.clipboard?.writeText(value).catch(() => {});

  return <form className="console-settings" onSubmit={(e) => { e.preventDefault(); save(); }}>
    <section className="console-panel">
      <div className="console-panel-heading"><div><h2>Steadfast</h2>
        <p>Find the API key and secret key in the Steadfast merchant panel (API section), or ask Steadfast support.</p></div>
        <label className="console-switch"><input type="checkbox" checked={sf.enabled} onChange={(e) => setSf({ enabled: e.target.checked })} /> Steadfast on</label></div>
      <div className="console-settings-grid">
        <label className="field"><span>API key {view.steadfast.has_api_key && <small className="console-saved">saved</small>}</span>
          <input type="password" autoComplete="new-password" value={sf.api_key} placeholder={view.steadfast.has_api_key ? 'Leave empty to keep the saved key' : 'Api-Key'} onChange={(e) => setSf({ api_key: e.target.value })} /></label>
        <label className="field"><span>Secret key {view.steadfast.has_secret_key && <small className="console-saved">saved</small>}</span>
          <input type="password" autoComplete="new-password" value={sf.secret_key} placeholder={view.steadfast.has_secret_key ? 'Leave empty to keep the saved key' : 'Secret-Key'} onChange={(e) => setSf({ secret_key: e.target.value })} /></label>
      </div>
      {view.steadfast.webhook_token && <div className="console-note" style={{ marginTop: 14 }}>
        For live status updates, enter these in the Steadfast merchant panel's webhook settings:<br />
        Callback URL: <code>{view.steadfast.webhook_url}</code> <button type="button" className="btn btn-small" onClick={() => copy(view.steadfast.webhook_url)}>Copy</button><br />
        Auth token (Bearer): <code>{view.steadfast.webhook_token}</code> <button type="button" className="btn btn-small" onClick={() => copy(view.steadfast.webhook_token)}>Copy</button>
      </div>}
      {(view.steadfast.has_api_key || view.steadfast.has_secret_key) && <label className="console-check"><input type="checkbox" checked={sf.clear} onChange={(e) => setSf({ clear: e.target.checked })} /> Remove the saved Steadfast keys</label>}
      <div className="console-test-row"><button type="button" className="btn" disabled={busy} onClick={() => run(async () => {
        const { balance } = await call('admin.couriers.test', { courier: 'steadfast' });
        return `Steadfast connected. Balance: ${balance.toLocaleString('en-IN')} BDT`;
      })}>Check Steadfast connection</button></div>
      <small className="muted">Save first, then check.</small>
    </section>

    <section className="console-panel">
      <div className="console-panel-heading"><div><h2>Pathao</h2>
        <p>Find the client ID and client secret in the Pathao merchant panel → Developers API. The email and password are your merchant panel login.</p></div>
        <label className="console-switch"><input type="checkbox" checked={pa.enabled} onChange={(e) => setPa({ enabled: e.target.checked })} /> Pathao on</label></div>
      <div className="console-settings-grid">
        <label className="field"><span>Mode</span><select value={pa.sandbox ? 'sandbox' : 'live'} onChange={(e) => setPa({ sandbox: e.target.value === 'sandbox' })}>
          <option value="sandbox">Sandbox (testing)</option><option value="live">Live (real parcels)</option></select></label>
        <label className="field"><span>Client ID</span><input value={pa.client_id} autoComplete="off" onChange={(e) => setPa({ client_id: e.target.value })} /></label>
        <label className="field"><span>Client secret {view.pathao.has_client_secret && <small className="console-saved">saved</small>}</span>
          <input type="password" autoComplete="new-password" value={pa.client_secret} placeholder={view.pathao.has_client_secret ? 'Leave empty to keep the saved secret' : ''} onChange={(e) => setPa({ client_secret: e.target.value })} /></label>
        <label className="field"><span>Merchant email</span><input type="email" value={pa.username} autoComplete="off" onChange={(e) => setPa({ username: e.target.value })} /></label>
        <label className="field"><span>Merchant password {view.pathao.has_password && <small className="console-saved">saved</small>}</span>
          <input type="password" autoComplete="new-password" value={pa.password} placeholder={view.pathao.has_password ? 'Leave empty to keep the saved password' : ''} onChange={(e) => setPa({ password: e.target.value })} /></label>
        <label className="field"><span>Pickup store</span>
          {stores?.length ? <select value={pa.store_id} onChange={(e) => setPa({ store_id: e.target.value })}>
            <option value="">Choose a store</option>{stores.map((s) => <option key={s.store_id} value={s.store_id}>{s.name} ({s.store_id})</option>)}</select>
            : <input value={pa.store_id} inputMode="numeric" placeholder="Store ID, or press “Load my stores”" onChange={(e) => setPa({ store_id: e.target.value })} />}</label>
        <label className="field"><span>Usual parcel weight (kg)</span><input type="number" min="0.5" max="10" step="0.5" value={pa.weight} onChange={(e) => setPa({ weight: Number(e.target.value) })} /></label>
      </div>
      {(view.pathao.has_password || view.pathao.has_client_secret) && <label className="console-check"><input type="checkbox" checked={pa.clear} onChange={(e) => setPa({ clear: e.target.checked })} /> Remove the saved Pathao secret and password</label>}
      <div className="console-test-row"><button type="button" className="btn" disabled={busy} onClick={() => run(async () => {
        const { stores: list } = await call('admin.couriers.test', { courier: 'pathao' });
        setStores(list);
        return `Pathao connected. ${list.length} pickup store${list.length === 1 ? '' : 's'} found${list.length ? ': choose one above and save' : ''}.`;
      })}>Load my stores (checks the connection)</button></div>
      <small className="muted">Save the login details first, then load your stores.</small>
    </section>

    {status.text && <p className={status.kind === 'ok' ? 'console-success' : 'console-alert'} role={status.kind === 'ok' ? 'status' : 'alert'}>{status.text}</p>}
    <div className="console-settings-actions">
      <small>Keys and passwords stay on the server and are never shown again.</small>
      <button className="btn btn-primary" disabled={busy}>{busy ? 'Working…' : 'Save courier settings'}</button>
    </div>
  </form>;
}
