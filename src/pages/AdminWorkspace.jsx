import { useEffect, useReducer, useState } from 'react';
import { fdatetime, money } from '../lib/format';

const formDefinitions = {
  returns: [['Requested','Approved','Received','Closed','Rejected'], [['title','Reason'],['reference','Order number'],['notes','Return or exchange details']]],
  tickets: [['Open','In progress','Resolved'], [['title','Subject'],['reference','Customer contact'],['notes','Conversation notes']]],
  coupons: [['Draft','Active','Inactive'], [['title','Coupon code'],['rate','Discount (%)','number'],['notes','Terms']]],
  campaigns: [['Draft','Ready','Archived'], [['title','Campaign name'],['channel','Channel'],['notes','Message']]],
  pages: [['Draft','Published','Archived'], [['title','Page title'],['slug','URL slug'],['notes','Page content']]],
  articles: [['Draft','Published','Archived'], [['title','Article title'],['slug','URL slug'],['notes','Article content']]],
  payouts: [['Pending','Recorded','Reconciled'], [['title','Payee or reference'],['amount','Amount (BDT)','number'],['notes','Payment notes']]],
  taxRules: [['Draft','Active','Inactive'], [['title','Rule name'],['rate','Tax rate (%)','number'],['notes','Rule notes']]],
  notifications: [['Unread','Read','Archived'], [['title','Title'],['notes','Message']]],
};

const help = {
  returns: 'Record returns and exchanges against an existing order.',
  tickets: 'Log customer issues and track their resolution.',
  coupons: 'Active codes apply a percentage discount to merchandise at checkout.',
  campaigns: 'Draft email or SMS copy and export it for delivery through your provider.',
  pages: 'Published pages appear in the storefront footer. In the content, a blank line starts a new paragraph, "## " starts a heading and "- " a bullet point.',
  articles: 'Published articles appear on the Blog page and the homepage. Use "## " for headings and "- " for bullet points.',
  payouts: 'Record and reconcile payouts processed outside Computer Plus.',
  taxRules: 'The single active rate applies to merchandise after coupon discounts.',
  notifications: 'Leave and track internal notifications for store admins.',
};

const download = (name, body, type) => {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 500);
};

function AdminRecords({ tab, rows, submit, disabled }) {
  const [editing, setEditing] = useState(null);
  const [statuses, fields] = formDefinitions[tab];
  const defaults = { status: statuses[0], channel: 'Email' };
  return <>
    <p>{help[tab]}</p>
    <form key={editing?.id || 'new'} className="console-settings" onSubmit={(event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = Object.fromEntries(new FormData(form));
      submit('save', { id: editing?.id, section: tab, data }, () => { setEditing(null); form.reset(); });
    }}>
      <div className="console-settings-grid">
        {fields.map(([name, label, type]) => <label className="field" key={name}><span>{label}</span>
          {name === 'notes' ? <textarea name={name} rows={4} maxLength={5000} defaultValue={editing?.data[name]} />
            : name === 'channel' ? <select name={name} defaultValue={editing?.data[name] || defaults.channel}><option>Email</option><option>SMS</option></select>
              : <input name={name} type={type || 'text'} step={type === 'number' ? '0.01' : undefined} min={type === 'number' ? 0 : undefined}
                maxLength={160} required={name !== 'reference' || tab === 'returns'} defaultValue={editing?.data[name]} />}
        </label>)}
        <label className="field"><span>Status</span><select name="status" defaultValue={editing?.data.status || defaults.status}>{statuses.map((status) => <option key={status}>{status}</option>)}</select></label>
      </div>
      <div className="console-row-actions"><button type="submit" className="btn btn-primary" disabled={disabled}>{editing ? 'Save changes' : 'Add record'}</button>
        {editing && <button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button>}</div>
    </form>
    {rows.length ? <div className="console-table-wrap"><table className="console-table"><thead><tr><th>Title</th><th>Status</th><th>Updated</th><th>Actions</th></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.id}><td>{row.data.title}</td><td>{row.data.status}</td><td>{fdatetime(row.updated_at)}</td><td>
        <div className="console-row-actions"><button type="button" className="btn" onClick={() => setEditing(row)}>Edit</button>
          {row.data.slug && row.data.status === 'Published' && <a href={'./#/content/' + tab + '/' + row.data.slug} target="_blank" rel="noreferrer">View page</a>}
          {tab === 'campaigns' && <button type="button" className="btn" onClick={() => download('campaign.txt', row.data.notes, 'text/plain')}>Export message</button>}
        </div></td></tr>)}</tbody></table></div> : <p>No records yet.</p>}
  </>;
}

export default function AdminWorkspace({ tab, token, request }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [backup, setBackup] = useState(null);
  const [revision, reload] = useReducer((value) => value + 1, 0);
  useEffect(() => {
    if (tab === 'backup') return;
    let active = true;
    request(token, 'admin.workspace.list', { section: tab === 'roles' ? 'adminUsers' : tab })
      .then((data) => { if (active) setRows(data); })
      .catch((failure) => { if (active) { setRows([]); setError(failure.message); } });
    return () => { active = false; };
  }, [tab, token, request, revision]);

  async function submit(action, payload, done) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const data = await request(token, 'admin.workspace.' + action, payload);
      done?.(data);
      if (action !== 'export') setNotice(action === 'import' ? data.added + ' restored, ' + data.skipped + ' existing.' : 'Saved.');
      reload();
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <section className="console-panel">
    {error && <p className="console-alert" role="alert">{error}</p>}
    {notice && <p className="console-notice" role="status">{notice}</p>}
    {tab === 'backup' ? <>
      <p>Back up workspace records as JSON. Restore adds missing records and skips existing ones.</p>
      <button type="button" className="btn" disabled={busy} onClick={() => submit('export', {}, (data) => download('computerplus-workspace.json', JSON.stringify(data, null, 2), 'application/json'))}>Download workspace backup</button>
      <label className="field"><span>Workspace backup file</span><input type="file" accept=".json,application/json" onChange={async (event) => {
        setBackup(null);
        setError('');
        try {
          const file = event.target.files[0];
          if (!file) return;
          if (file.size > 120000) throw new Error('Choose a backup up to 120 KB');
          const data = JSON.parse(await file.text());
          if (data.version !== 1 || !Array.isArray(data.records)) throw new Error('Invalid workspace backup');
          setBackup(data);
        } catch (failure) { setError(failure.message); }
      }} /></label>
      {backup && <p>{backup.records.length} records in this backup.</p>}
      <button type="button" className="btn btn-primary" disabled={!backup || busy} onClick={() => submit('import', backup, () => setBackup(null))}>Restore missing records</button>
    </> : rows === null ? <p role="status">Loading…</p> : formDefinitions[tab] ? <AdminRecords tab={tab} rows={rows} submit={submit} disabled={busy} />
      : tab === 'adminUsers' || tab === 'roles' ? <>
        {tab === 'adminUsers' && <form className="console-settings" onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          submit('createAdmin', Object.fromEntries(new FormData(form)), () => form.reset());
        }}><div className="console-settings-grid">{[['username','Username','text'],['email','Email','email'],['password','Password','password']].map(([name,label,type]) =>
          <label className="field" key={name}><span>{label}</span><input required name={name} type={type} minLength={name === 'password' ? 8 : undefined} autoComplete={name === 'password' ? 'new-password' : undefined} /></label>)}</div>
          <button type="submit" className="btn btn-primary" disabled={busy}>Add administrator</button>
        </form>}
        {tab === 'roles' && <p>Administrators can make changes. Viewers can read store data and workspace records.</p>}
        <div className="console-table-wrap"><table className="console-table"><thead><tr><th>Username</th><th>Email</th><th>Role</th></tr></thead>
          <tbody>{rows.map(({id,username,email,role}) => <tr key={id}><td>{username}</td><td>{email}</td><td>{tab === 'roles' ?
            <select aria-label={'Role for ' + (username || email)} value={role} disabled={busy} onChange={(event) => submit('setRole', { id, role: event.target.value })}>
              <option value="admin">Administrator</option><option value="viewer">Viewer</option>
              <option value="orders">Order operations</option><option value="inventory">Inventory operations</option>
              <option value="finance">Finance reports</option>
            </select> : role}</td></tr>)}</tbody></table></div>
      </> : tab === 'activity' ? <><p>Latest 200 recorded admin actions.</p>{rows.length > 0 && <div className="console-table-wrap"><table className="console-table"><thead><tr><th>Admin</th><th>Action</th><th>Time</th></tr></thead><tbody>
        {rows.map((row) => <tr key={row.id}><td>{row.actor}</td><td>{row.action}</td><td>{fdatetime(row.created_at)}</td></tr>)}</tbody></table></div>}</>
        : <><p>Tax and delivery charges on delivered orders, grouped by zone.</p>
          {rows.length ? <div className="console-table-wrap"><table className="console-table"><thead><tr><th>Zone</th><th>Orders</th><th>Delivery charges</th><th>Tax</th></tr></thead><tbody>
          {rows.map((row) => <tr key={row.area}><td>{row.area}</td><td>{row.orders}</td><td>{money(row.shipping, 'BDT')}</td><td>{money(row.tax, 'BDT')}</td></tr>)}</tbody></table></div> : <p>No delivered orders yet.</p>}</>}
  </section>;
}
