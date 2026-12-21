import { useEffect, useReducer, useState } from 'react';
import { fdatetime, money } from '../lib/format';

const statusLabels = { pending: 'Waiting', published: 'Published', hidden: 'Hidden' };

function Answer({ row, save, busy }) {
  const [answer, setAnswer] = useState(row.answer || '');
  return <form className="feedback-answer-form" onSubmit={(event) => { event.preventDefault(); save({ id: row.id, answer, status: 'published' }); }}>
    <label className="field"><span>Answer</span>
      <textarea rows={3} maxLength={2000} value={answer} onChange={(event) => setAnswer(event.target.value)} placeholder="Write the answer customers will see" required /></label>
    <div className="console-row-actions">
      <button type="submit" className="btn btn-primary" disabled={busy || !answer.trim()}>{row.status === 'published' ? 'Update answer' : 'Answer and publish'}</button>
      {row.status !== 'hidden' && <button type="button" className="btn" disabled={busy} onClick={() => save({ id: row.id, status: 'hidden' })}>Hide</button>}
    </div>
  </form>;
}

/** Approve, hide and answer customer reviews and product questions. */
export function AdminFeedback({ token, request, readOnly }) {
  const [kind, setKind] = useState('reviews');
  const [status, setStatus] = useState('pending');
  const [rows, setRows] = useState(null);
  const [counts, setCounts] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, reload] = useReducer((n) => n + 1, 0);

  useEffect(() => {
    let active = true;
    setRows(null);
    Promise.all([request(token, 'admin.feedback.list', { kind, status }), request(token, 'admin.feedback.counts', {})])
      .then(([list, totals]) => { if (active) { setRows(list); setCounts(totals); } })
      .catch((failure) => { if (active) { setRows([]); setError(failure.message); } });
    return () => { active = false; };
  }, [token, request, kind, status, revision]);

  const count = (k, s) => counts.find((row) => row.kind === k && row.status === s)?.count || 0;
  async function act(action, payload, message) {
    setBusy(true); setError(''); setNotice('');
    try {
      await request(token, 'admin.feedback.' + action, { kind, ...payload });
      setNotice(message);
      reload();
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  const moderate = (payload) => act('moderate', payload, payload.status === 'published' ? 'Published on the product page.' : payload.status === 'hidden' ? 'Hidden from the product page.' : 'Saved.');

  return <section className="console-panel">
    {error && <p className="console-alert" role="alert">{error}</p>}
    {notice && <p className="console-notice" role="status">{notice}</p>}
    <div className="console-status-filters" role="group" aria-label="Feedback type">
      {[['reviews', 'Reviews'], ['questions', 'Questions']].map(([value, label]) =>
        <button key={value} type="button" className="btn" aria-pressed={kind === value} onClick={() => { setKind(value); setNotice(''); }}>
          {label}{count(value, 'pending') > 0 && <span className="console-count"> · {count(value, 'pending')} waiting</span>}</button>)}
    </div>
    <div className="console-status-filters" role="group" aria-label="Status">
      {Object.entries(statusLabels).map(([value, label]) =>
        <button key={value} type="button" className="btn" aria-pressed={status === value} onClick={() => setStatus(value)}>{label} ({count(kind, value)})</button>)}
    </div>
    <p>{kind === 'reviews' ? 'New reviews wait here until you publish them. Editing a review sends it back for approval.'
      : 'Questions appear on the product page once you answer and publish them.'}</p>
    {rows === null ? <p role="status">Loading…</p> : rows.length === 0 ? <p className="console-empty">Nothing here.</p>
      : <ul className="console-feedback-list">{rows.map((row) => <li key={row.id}>
        <div className="console-feedback-head">
          <div><strong>{row.product || 'Deleted product'}</strong>
            <small>{[row.customer || 'Customer', row.email, fdatetime(row.created_at)].filter(Boolean).join(' · ')}</small></div>
          {kind === 'reviews' && <span className="console-rating" aria-label={`${row.rating} out of 5 stars`}>{'★'.repeat(row.rating)}<span aria-hidden="true">{'★'.repeat(5 - row.rating)}</span></span>}
        </div>
        <p className="console-feedback-body">{kind === 'reviews' ? row.body : row.question}</p>
        {!readOnly && (kind === 'questions' ? <Answer key={row.id + row.status} row={row} save={moderate} busy={busy} />
          : <div className="console-row-actions">
            {row.status !== 'published' && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => moderate({ id: row.id, status: 'published' })}>Publish</button>}
            {row.status !== 'hidden' && <button type="button" className="btn" disabled={busy} onClick={() => moderate({ id: row.id, status: 'hidden' })}>Hide</button>}
            <button type="button" className="btn console-danger" disabled={busy} onClick={() => {
              if (window.confirm('Delete this review permanently?')) act('delete', { id: row.id }, 'Review deleted.');
            }}>Delete</button>
          </div>)}
        {!readOnly && kind === 'questions' && <button type="button" className="console-text-button" disabled={busy} onClick={() => {
          if (window.confirm('Delete this question permanently?')) act('delete', { id: row.id }, 'Question deleted.');
        }}>Delete question</button>}
      </li>)}</ul>}
  </section>;
}

const localInput = (iso) => {
  if (!iso) return '';
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

/** Choose the products and end time of the homepage flash deal. */
export function AdminFlashDeal({ settings, products, busy, save }) {
  const current = settings.flash_deal || {};
  const [title, setTitle] = useState(current.title || '');
  const [ends, setEnds] = useState(localInput(current.ends_at));
  const [chosen, setChosen] = useState(current.product_ids || []);
  const [q, setQ] = useState('');
  const running = current.ends_at && new Date(current.ends_at) > new Date();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const offer = (p) => Number(p.compare_at_price) > Number(p.price);
  const list = products.filter((p) => p.active !== false && (chosen.includes(p.id) || words.every((w) => [p.name, p.sku, p.id].join(' ').toLowerCase().includes(w))))
    .sort((a, b) => Number(chosen.includes(b.id)) - Number(chosen.includes(a.id)) || Number(offer(b)) - Number(offer(a)) || a.name.localeCompare(b.name)).slice(0, 60);
  const toggle = (id) => setChosen((ids) => ids.includes(id) ? ids.filter((x) => x !== id) : ids.length >= 12 ? ids : [...ids, id]);

  return <form className="console-settings" onSubmit={(event) => {
    event.preventDefault();
    save({ title: title.trim(), ends_at: ends ? new Date(ends).toISOString() : '', product_ids: chosen });
  }}>
    <section className="console-panel">
      <div className="console-panel-heading"><div><h2>Flash deal</h2>
        <p>{running ? `Running until ${new Date(current.ends_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}.` : 'Not running.'} The deal shows on the homepage and the Offers page with a countdown, and disappears when it ends.</p></div></div>
      <div className="console-settings-grid">
        <label className="field"><span>Deal title</span><input value={title} maxLength={80} onChange={(event) => setTitle(event.target.value)} placeholder="Weekend gaming deals" /></label>
        <label className="field"><span>Ends at</span><input type="datetime-local" value={ends} onChange={(event) => setEnds(event.target.value)} /></label>
      </div>
      <p>Set each product's deal price in Products & Inventory: put the old price in “Regular price” and the deal price in “Price”. Products already on offer are listed first.</p>
      <label className="field"><span>Find products ({chosen.length} of 12 chosen)</span>
        <input type="search" value={q} onChange={(event) => setQ(event.target.value)} placeholder="Search by name or SKU" /></label>
      <div className="console-table-wrap"><table className="console-table console-flash-table"><thead><tr><th>In deal</th><th>Product</th><th>Price</th><th>Stock</th></tr></thead>
        <tbody>{list.map((p) => <tr key={p.id}>
          <td><input type="checkbox" aria-label={`Include ${p.name}`} checked={chosen.includes(p.id)} disabled={!chosen.includes(p.id) && chosen.length >= 12} onChange={() => toggle(p.id)} /></td>
          <td><strong>{p.name}</strong><small>{p.sku || p.id}</small></td>
          <td>{money(p.price, 'BDT')}{offer(p) && <small><s>{money(p.compare_at_price, 'BDT')}</s></small>}</td>
          <td>{p.stock}</td>
        </tr>)}</tbody></table></div>
    </section>
    <div className="console-settings-actions">
      <button type="button" className="btn" disabled={busy || !running} onClick={() => save({ title, ends_at: '', product_ids: [] })}>End deal now</button>
      <button className="btn btn-primary" disabled={busy || !ends || !chosen.length}>{busy ? 'Working…' : 'Save flash deal'}</button>
    </div>
  </form>;
}
