import { useEffect, useReducer, useState } from 'react';
import { fdatetime, money } from '../lib/format';
import { actionLabel, isReadAction } from '../lib/adminLabels';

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

// What one record is called on each page, for the "New …" button and the form title.
const singular = {
  returns: 'return', tickets: 'ticket', coupons: 'coupon', campaigns: 'campaign', pages: 'page', articles: 'article',
  payouts: 'payout', taxRules: 'tax rule', notifications: 'note',
};
const tone = (status) => /^(Active|Published|Resolved|Approved|Reconciled|Received|Read|Closed)$/.test(status) ? 'ok'
  : /^(Rejected|Inactive|Archived)$/.test(status) ? 'muted' : 'warn';

function AdminRecords({ tab, rows, submit, disabled }) {
  const [editing, setEditing] = useState(null);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const [statuses, fields] = formDefinitions[tab];
  const defaults = { status: tab === 'coupons' ? 'Active' : statuses[0], channel: 'Email' };
  const word = singular[tab] || 'record';
  const close = () => { setEditing(null); setOpen(false); };
  const shown = rows.filter((row) => !filter || [row.data.title, row.data.reference, row.data.slug].some((v) => String(v || '').toLowerCase().includes(filter.toLowerCase())));
  const formOpen = open || editing;
  return <>
    {formOpen && <section className="console-panel console-record-form">
      <div className="console-panel-heading"><div><h2>{editing ? `Edit ${word}` : `New ${word}`}</h2><p>{help[tab]}</p></div>
        <button type="button" className="btn" onClick={close}>Close</button></div>
      <form key={editing?.id || 'new'} className="console-settings" onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = Object.fromEntries(new FormData(form));
        submit('save', { id: editing?.id, section: tab, data }, () => { close(); form.reset(); });
      }}>
        <div className="console-settings-grid">
          {fields.map(([name, label, type]) => <label className={`field${name === 'notes' ? ' console-wide' : ''}`} key={name}><span>{label}</span>
            {name === 'notes' ? <textarea name={name} rows={name === 'notes' && ['pages', 'articles'].includes(tab) ? 12 : 5} maxLength={5000} defaultValue={editing?.data[name]} />
              : tab === 'coupons' && name === 'title' ? <span className="coupon-code-input">
                <input name={name} required maxLength={32} pattern="[A-Za-z0-9-]{3,32}" title="3 to 32 letters, numbers or dashes" placeholder="e.g. SAVE10"
                  defaultValue={editing?.data[name]} onInput={(event) => { event.currentTarget.value = event.currentTarget.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''); }} />
                <button type="button" className="btn" onClick={(event) => {
                  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
                  const random = Array.from(crypto.getRandomValues(new Uint32Array(6)), (n) => letters[n % letters.length]).join('');
                  event.currentTarget.previousElementSibling.value = `CP-${random}`;
                }}>✦ Generate</button>
              </span>
              : name === 'channel' ? <select name={name} defaultValue={editing?.data[name] || defaults.channel}><option>Email</option><option>SMS</option></select>
                : <input name={name} type={type || 'text'} step={type === 'number' ? '0.01' : undefined} min={type === 'number' ? 0 : undefined}
                  maxLength={160} required={name !== 'reference' || tab === 'returns'} defaultValue={editing?.data[name]} />}
          </label>)}
          <label className="field"><span>Status</span><select name="status" defaultValue={editing?.data.status || defaults.status}>{statuses.map((status) => <option key={status}>{status}</option>)}</select></label>
        </div>
        <div className="console-form-actions"><button type="button" className="btn" onClick={close}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={disabled}>{editing ? 'Save changes' : `Add ${word}`}</button></div>
      </form>
    </section>}
    <section className="console-panel">
      <div className="console-panel-heading">
        <div><h2>{rows.length} {rows.length === 1 ? word : word + 's'}</h2>{!formOpen && <p>{help[tab]}</p>}</div>
        {!formOpen && <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>+ New {word}</button>}
      </div>
      {rows.length > 5 && <div className="console-toolbar"><input type="search" aria-label={`Search ${word}s`} placeholder={`Search ${word}s`} value={filter} onChange={(e) => setFilter(e.target.value)} /></div>}
      {shown.length ? <div className="console-table-wrap"><table className="console-table"><thead><tr><th>{fields[0][1]}</th>{fields[1]?.[0] !== 'notes' && <th>{fields[1][1]}</th>}<th>Status</th><th>Updated</th><th className="console-actions-col">Actions</th></tr></thead>
        <tbody>{shown.map((row) => <tr key={row.id}><td><strong>{row.data.title}</strong></td>
          {fields[1]?.[0] !== 'notes' && <td>{fields[1][0] === 'rate' ? `${row.data.rate}%` : fields[1][0] === 'amount' ? money(row.data.amount, 'BDT') : row.data[fields[1][0]] || '—'}</td>}
          <td><span className={`console-badge console-badge-${tone(row.data.status)}`}>{row.data.status}</span></td><td>{fdatetime(row.updated_at)}</td><td>
          <div className="console-row-actions"><button type="button" className="btn btn-sm" onClick={() => { setOpen(false); setEditing(row); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Edit</button>
            {row.data.slug && row.data.status === 'Published' && <a className="btn btn-sm" href={'/content/' + tab + '/' + row.data.slug} target="_blank" rel="noreferrer">View</a>}
            {tab === 'campaigns' && <button type="button" className="btn btn-sm" onClick={() => download('campaign.txt', row.data.notes, 'text/plain')}>Export</button>}
          </div></td></tr>)}</tbody></table></div>
        : <div className="console-empty-state"><p><b>{rows.length ? 'Nothing matches your search.' : `No ${word}s yet.`}</b></p>
          {!rows.length && !formOpen && <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>+ New {word}</button>}</div>}
    </section>
  </>;
}

function AdminUsers({ rows, submit, busy }) {
  const [open, setOpen] = useState(false);
  return <>
    {open && <section className="console-panel console-record-form">
      <div className="console-panel-heading"><div><h2>New administrator</h2><p>They sign in at this admin page with the username or email and password you set. Give them a role in Roles &amp; Permissions.</p></div>
        <button type="button" className="btn" onClick={() => setOpen(false)}>Close</button></div>
      <form className="console-settings" onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        submit('createAdmin', Object.fromEntries(new FormData(form)), () => { form.reset(); setOpen(false); });
      }}><div className="console-settings-grid">{[['username', 'Username', 'text'], ['email', 'Email', 'email'], ['password', 'Password (at least 8 characters)', 'password']].map(([name, label, type]) =>
        <label className="field" key={name}><span>{label}</span><input required name={name} type={type} minLength={name === 'password' ? 8 : undefined} autoComplete={name === 'password' ? 'new-password' : 'off'} /></label>)}</div>
        <div className="console-form-actions"><button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>Add administrator</button></div>
      </form>
    </section>}
    <section className="console-panel">
      <div className="console-panel-heading"><div><h2>{rows.length} {rows.length === 1 ? 'person' : 'people'}</h2><p>Everyone who can sign in to this admin panel.</p></div>
        {!open && <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>+ Add administrator</button>}</div>
      <div className="console-table-wrap"><table className="console-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th></tr></thead>
        <tbody>{rows.map(({ id, username, email, role }) => <tr key={id}><td><span className="console-person"><span className="console-avatar" aria-hidden="true">{(username || email || '?')[0].toUpperCase()}</span><strong>{username || '—'}</strong></span></td><td>{email}</td>
          <td><span className={`console-badge console-badge-${role === 'admin' ? 'ok' : 'info'}`}>{{ admin: 'Administrator', viewer: 'Viewer', orders: 'Order operations', inventory: 'Inventory operations', finance: 'Finance reports' }[role] || role}</span></td></tr>)}</tbody></table></div>
    </section>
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

  const alerts = <>{error && <p className="console-alert" role="alert">{error}</p>}
    {notice && <p className="console-notice" role="status">{notice}</p>}</>;
  if (formDefinitions[tab] && rows !== null) return <>{alerts}<AdminRecords tab={tab} rows={rows} submit={submit} disabled={busy} /></>;
  if (tab === 'adminUsers' && rows !== null) return <>{alerts}<AdminUsers rows={rows} submit={submit} busy={busy} /></>;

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
        {tab === 'roles' && <><div className="console-panel-heading"><div><h2>Team roles</h2><p>Pick what each person can do. Changes apply the next time they sign in.</p></div></div>
          <ul className="console-role-guide">
            <li><b>Administrator</b> Everything, including settings, payments and the team.</li>
            <li><b>Order operations</b> Orders, status changes and couriers.</li>
            <li><b>Inventory operations</b> Products, prices and stock.</li>
            <li><b>Finance reports</b> Sales reports and payments.</li>
            <li><b>Viewer</b> Can look at everything, change nothing.</li>
          </ul></>}
        <div className="console-table-wrap"><table className="console-table"><thead><tr><th>Username</th><th>Email</th><th>Role</th></tr></thead>
          <tbody>{rows.map(({id,username,email,role}) => <tr key={id}><td>{username}</td><td>{email}</td><td>{tab === 'roles' ?
            <select aria-label={'Role for ' + (username || email)} value={role} disabled={busy} onChange={(event) => submit('setRole', { id, role: event.target.value })}>
              <option value="admin">Administrator</option><option value="viewer">Viewer</option>
              <option value="orders">Order operations</option><option value="inventory">Inventory operations</option>
              <option value="finance">Finance reports</option>
            </select> : role}</td></tr>)}</tbody></table></div>
      </> : tab === 'activity' ? <><div className="console-panel-heading"><div><h2>Recent changes</h2><p>Changes made in this admin panel (pages only opened are not listed).</p></div></div>{rows.length > 0 && <div className="console-table-wrap"><table className="console-table"><thead><tr><th>Who</th><th>What</th><th>When</th></tr></thead><tbody>
        {rows.filter((row) => !isReadAction(row.action)).map((row) => <tr key={row.id}><td><span className="console-person"><span className="console-avatar" aria-hidden="true">{String(row.actor || '?')[0].toUpperCase()}</span>{row.actor}</span></td><td>{actionLabel(row.action)}</td><td className="console-nowrap">{fdatetime(row.created_at)}</td></tr>)}</tbody></table></div>}</>
        : <><p>Tax and delivery charges on delivered orders, grouped by zone.</p>
          {rows.length ? <div className="console-table-wrap"><table className="console-table"><thead><tr><th>Zone</th><th>Orders</th><th>Delivery charges</th><th>Tax</th></tr></thead><tbody>
          {rows.map((row) => <tr key={row.area}><td>{row.area}</td><td>{row.orders}</td><td>{money(row.shipping, 'BDT')}</td><td>{money(row.tax, 'BDT')}</td></tr>)}</tbody></table></div> : <p>No delivered orders yet.</p>}</>}
  </section>;
}
