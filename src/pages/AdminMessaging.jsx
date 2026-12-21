import { useEffect, useState } from 'react';

// Settings → Email & SMS. Saved passwords and API keys are never sent back here: the page only shows that
// one is saved, and an empty box keeps it.
const STEP_LABELS = [['new', 'Order received'], ['confirmed', 'Confirmed'], ['shipped', 'Handed to courier'], ['delivered', 'Delivered'], ['cancelled', 'Cancelled']];

export default function AdminMessaging({ call }) {
  const [view, setView] = useState(null);
  const [draft, setDraft] = useState(null);
  const [status, setStatus] = useState({ kind: '', text: '' });
  const [busy, setBusy] = useState(false);
  const [testTo, setTestTo] = useState({ email: '', sms: '' });

  const load = (data) => {
    setView(data);
    setDraft({ email: { ...data.email, password: '', clear_password: false }, sms: { ...data.sms, key: '', clear_key: false } });
  };
  useEffect(() => {
    call('admin.messaging.get').then(load).catch((error) => setStatus({ kind: 'bad', text: error.message }));
  }, [call]);

  if (!draft) return <section className="console-panel">{status.text ? <p className="console-alert" role="alert">{status.text}</p> : <p role="status">Loading…</p>}</section>;

  const setEmail = (patch) => setDraft((d) => ({ ...d, email: { ...d.email, ...patch } }));
  const setSms = (patch) => setDraft((d) => ({ ...d, sms: { ...d.sms, ...patch } }));
  const pickProvider = (provider) => {
    const preset = view.presets[provider];
    setSms({ provider, url: preset.url || draft.sms.url, ok: preset.ok });
  };
  const run = async (work, success) => {
    setBusy(true);
    setStatus({ kind: '', text: '' });
    try { await work(); setStatus({ kind: 'ok', text: success }); } catch (error) { setStatus({ kind: 'bad', text: error.message }); } finally { setBusy(false); }
  };
  const save = () => run(async () => load(await call('admin.messaging.save', draft)), 'Email and SMS settings saved');
  const test = (channel) => run(() => call('admin.messaging.test', { channel, to: testTo[channel] }),
    channel === 'sms' ? 'Test SMS sent. Check the phone.' : 'Test email sent. Check the inbox (and the spam folder).');
  const e = draft.email, s = draft.sms;
  const usesKey = s.url.includes('{key}'), usesSender = s.url.includes('{sender}');

  return <form className="console-settings" onSubmit={(event) => { event.preventDefault(); save(); }}>
    {(view.env_email || view.env_sms) && <p className="console-note">Email or SMS is now set in the server's env file. Once you save here, these settings are used instead.</p>}

    <section className="console-panel">
      <div className="console-panel-heading"><div><h2>Email (SMTP)</h2>
        <p>Used for account confirmation, password reset and order emails. With Gmail, turn on 2-step verification and create an <b>App password</b> to use here.</p></div>
        <label className="console-switch"><input type="checkbox" checked={e.enabled} onChange={(event) => setEmail({ enabled: event.target.checked })} /> Email on</label></div>
      <div className="console-settings-grid">
        <label className="field"><span>SMTP server</span><input value={e.host} placeholder="smtp.gmail.com" autoComplete="off" onChange={(event) => setEmail({ host: event.target.value })} /></label>
        <label className="field"><span>Security and port</span>
          <select value={`${e.security}:${e.port}`} onChange={(event) => { const [security, port] = event.target.value.split(':'); setEmail({ security, port: Number(port) }); }}>
            <option value="ssl:465">SSL — port 465</option><option value="starttls:587">STARTTLS — port 587</option>
            {![465, 587].includes(Number(e.port)) && <option value={`${e.security}:${e.port}`}>{e.security.toUpperCase()} — port {e.port}</option>}
          </select></label>
        <label className="field"><span>Username</span><input value={e.user} placeholder="you@gmail.com" autoComplete="off" onChange={(event) => setEmail({ user: event.target.value })} /></label>
        <label className="field"><span>Password {view.email.has_password && <small className="console-saved">saved</small>}</span>
          <input type="password" value={e.password} autoComplete="new-password" placeholder={view.email.has_password ? 'Leave empty to keep the saved password' : 'App password'}
            onChange={(event) => setEmail({ password: event.target.value, clear_password: false })} /></label>
        <label className="field"><span>Sender name</span><input value={e.from_name} placeholder="Computer Plus" onChange={(event) => setEmail({ from_name: event.target.value })} /></label>
        <label className="field"><span>Sender email</span><input type="email" value={e.from_address} placeholder="no-reply@computerplus.com.bd" onChange={(event) => setEmail({ from_address: event.target.value })} /></label>
        <label className="field"><span>New-order emails go to</span><input type="email" value={e.order_to} placeholder="orders@computerplus.com.bd (optional)" onChange={(event) => setEmail({ order_to: event.target.value })} /></label>
      </div>
      {view.email.has_password && <label className="console-check"><input type="checkbox" checked={e.clear_password} onChange={(event) => setEmail({ clear_password: event.target.checked, password: '' })} /> Remove the saved password</label>}
      <div className="console-test-row">
        <input type="email" aria-label="Send a test email to" placeholder="Send a test email to…" value={testTo.email} onChange={(event) => setTestTo((t) => ({ ...t, email: event.target.value }))} />
        <button type="button" className="btn" disabled={busy || !testTo.email} onClick={() => test('email')}>Send test email</button>
      </div>
      <small className="muted">Save first, then send a test.</small>
    </section>

    <section className="console-panel">
      <div className="console-panel-heading"><div><h2>SMS gateway</h2>
        <p>Customers get an SMS with a tracking link at the order steps you choose below.</p></div>
        <label className="console-switch"><input type="checkbox" checked={s.enabled} onChange={(event) => setSms({ enabled: event.target.checked })} /> SMS on</label></div>
      <div className="console-settings-grid">
        <label className="field"><span>SMS provider</span>
          <select value={s.provider} onChange={(event) => pickProvider(event.target.value)}>
            {Object.entries(view.presets).map(([id, preset]) => <option key={id} value={id}>{preset.label}</option>)}
          </select></label>
        {usesKey && <label className="field"><span>API key {view.sms.has_key && <small className="console-saved">saved</small>}</span>
          <input type="password" value={s.key} autoComplete="new-password" placeholder={view.sms.has_key ? 'Leave empty to keep the saved key' : 'From your SMS provider'}
            onChange={(event) => setSms({ key: event.target.value, clear_key: false })} /></label>}
        {usesSender && <label className="field"><span>Sender ID</span><input value={s.sender} placeholder="Approved sender ID or number" onChange={(event) => setSms({ sender: event.target.value })} /></label>}
        <label className="field console-wide"><span>Gateway address</span>
          <input value={s.url} spellCheck="false" onChange={(event) => setSms({ url: event.target.value, provider: 'custom' })} />
          <small className="muted">{'{to}'} is the number (8801…), {'{message}'} the text, {'{key}'} the API key and {'{sender}'} the sender ID. Write the key as {'{key}'}, not in the address itself.</small></label>
        <label className="field"><span>Send as</span><select value={s.method} onChange={(event) => setSms({ method: event.target.value })}><option>GET</option><option>POST</option></select></label>
        <label className="field"><span>The reply means "sent" when it contains</span><input value={s.ok} placeholder="for example 202" onChange={(event) => setSms({ ok: event.target.value })} /></label>
      </div>
      {view.sms.has_key && usesKey && <label className="console-check"><input type="checkbox" checked={s.clear_key} onChange={(event) => setSms({ clear_key: event.target.checked, key: '' })} /> Remove the saved API key</label>}
      <fieldset className="console-steps"><legend>Send an SMS when the order is</legend>
        {STEP_LABELS.map(([step, label]) => <label key={step} className="console-check"><input type="checkbox" checked={s.steps.includes(step)}
          onChange={(event) => setSms({ steps: event.target.checked ? [...s.steps, step] : s.steps.filter((x) => x !== step) })} /> {label}</label>)}
      </fieldset>
      <div className="console-test-row">
        <input inputMode="tel" aria-label="Send a test SMS to" placeholder="01XXXXXXXXX" value={testTo.sms} onChange={(event) => setTestTo((t) => ({ ...t, sms: event.target.value }))} />
        <button type="button" className="btn" disabled={busy || !testTo.sms} onClick={() => test('sms')}>Send test SMS</button>
      </div>
      <small className="muted">Save first, then send a test. Each test SMS uses your SMS balance.</small>
    </section>

    {status.text && <p className={status.kind === 'ok' ? 'console-success' : 'console-alert'} role={status.kind === 'ok' ? 'status' : 'alert'}>{status.text}</p>}
    <div className="console-settings-actions">
      <small>Passwords and keys stay on the server and are never shown again.</small>
      <button className="btn btn-primary" disabled={busy}>{busy ? 'Working…' : 'Save email and SMS settings'}</button>
    </div>
  </form>;
}
