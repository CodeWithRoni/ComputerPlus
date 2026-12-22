import { ShipmentEditor } from './AdminCommerce';
import { paymentMethod, paymentState } from '../lib/adminLabels';
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { money, fdatetime } from '../lib/format';
import { imageSpecs } from '../lib/imageSpecs';

export function LiveMonitoring({ orders, lowStock, refresh, lastSync, busy }) {
  const [auto, setAuto] = useState(false);
  useEffect(() => {
    if (!auto || busy) return;
    const id = setTimeout(refresh, 30000);
    return () => clearTimeout(id);
  }, [auto, busy, refresh]);
  return <section className="console-panel">
    <div className="console-panel-heading"><div><h2>Orders and stock alerts</h2><p>Last synced {lastSync?.toLocaleString()}</p></div>
      <label className="console-visibility"><input type="checkbox" checked={auto} onChange={(event) => setAuto(event.target.checked)} /> Refresh every 30 seconds</label>
    </div>
    <h3>Latest orders</h3>
    {orders.length ? orders.slice(0, 10).map((order) => <div className="console-row" key={order.order_no}><strong>{order.order_no}</strong><span>{order.status} · {fdatetime(order.created_at)}</span></div>) : <p>No recent orders.</p>}
    <h3>Low stock</h3>
    {lowStock.length ? lowStock.map((product) => <div className="console-row" key={product.id}><span>{product.name}</span><strong>{product.stock} left</strong></div>) : <p>No low-stock products.</p>}
  </section>;
}

export function OrderDocuments({ orders, settings }) {
  const [id, setId] = useState('');
  const [kind, setKind] = useState('invoice');
  const [document, setDocument] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const order = orders.find(({ order_no }) => order_no === id);
  return <section className="console-panel console-documents">
    <form className="console-toolbar" onSubmit={async (event) => {
      event.preventDefault();
      if (!order || busy) return;
      setBusy(true);
      setError('');
      try { setDocument({ ...order, ...await api('shop.order.track', { order_no: id, phone: order.phone }), kind }); }
      catch (issue) { setError(issue.message); }
      finally { setBusy(false); }
    }}>
      <select aria-label="Order for document" required value={id} disabled={busy} onChange={(event) => { setId(event.target.value); setDocument(null); }}>
        <option value="">Choose a recent order</option>
        {orders.map(({ order_no, name }) => <option key={order_no} value={order_no}>{order_no} · {name}</option>)}
      </select>
      <select aria-label="Document type" value={kind} disabled={busy} onChange={(event) => { setKind(event.target.value); setDocument(null); }}>
        <option value="invoice">Order invoice</option><option value="packing">Packing slip</option>
      </select>
      <button type="submit" className="btn btn-primary" disabled={!order || busy}>{busy ? 'Loading…' : 'Preview'}</button>
      {document && <button type="button" className="btn" onClick={() => window.print()}>Print</button>}
    </form>
    {error && <p className="console-alert" role="alert">{error}</p>}
    {!orders.length && <p className="console-empty">Documents will be available when orders arrive.</p>}
    {document && <article className="console-order-document">
      <h2>{settings.shop_name || 'Computer Plus'} · {document.kind === 'invoice' ? 'Order invoice' : 'Packing slip'}</h2>
      <p><strong>{document.order_no}</strong> · {fdatetime(document.created_at)}</p>
      <p>{document.name} · {document.phone}<br />{document.address}</p>
      <p>Order status: {document.status}</p>
      <table className="console-table"><thead><tr><th>Item</th><th>Quantity</th>{document.kind === 'invoice' && <th>Amount</th>}</tr></thead>
        <tbody>{document.items.map((item, index) => <tr key={index}><td>{item.name}</td><td>{item.qty} {item.unit}</td>{document.kind === 'invoice' && <td>{money(item.total, 'BDT')}</td>}</tr>)}</tbody></table>
      {document.kind === 'invoice' && <><p>Delivery: {money(document.delivery, 'BDT')}</p><p><strong>Total: {money(document.total, 'BDT')}</strong></p><p>Payment: {document.payment} · {document.payment_status}</p></>}
    </article>}
  </section>;
}

export function ImageSizeGuide() {
  return <details className="image-guide" open>
    <summary>Picture size guide — which size goes where</summary>
    <p>Each picture can be up to 3 MB. A bigger picture with the same shape is fine; a different shape gets cut or shows empty space.</p>
    <div className="console-table-wrap"><table className="console-table">
      <thead><tr><th>Picture</th><th>Size</th><th>Shape</th><th>Format</th><th>Where it shows</th></tr></thead>
      <tbody>{Object.entries(imageSpecs).map(([key, spec]) => <tr key={key}>
        <td><strong>{spec.title}</strong></td>
        <td className="image-guide-size"><span className="image-hint-frame" style={{ aspectRatio: `${spec.width} / ${spec.height}` }} aria-hidden="true" />{spec.width} × {spec.height} px</td>
        <td>{spec.shape}</td><td>{spec.formats}{spec.weight ? `, ${spec.weight}` : ''}</td><td>{spec.note}</td>
      </tr>)}</tbody>
    </table></div>
  </details>;
}

export function MediaLibrary({ products, settings, brands = [], upload, busy }) {
  const [newAsset, setNewAsset] = useState('');
  const [copied, setCopied] = useState('');
  const entries = new Map();
  function include(url, usage) {
    if (!url) return;
    entries.set(url, [...(entries.get(url) || []), usage]);
  }
  include(settings.header_logo, 'Header logo');
  include(settings.footer?.logo || settings.footer_logo, 'Footer logo');
  include(settings.favicon, 'Browser icon');
  include(settings.banner_image, 'Homepage banner');
  include(settings.registration_email?.logo, 'Email logo');
  (settings.banner_slides || []).forEach(({ image }, i) => include(image, `Homepage slide ${i + 1}`));
  brands.forEach(({ name, logo }) => include(logo, `${name} logo`));
  products.forEach(({ name, image, gallery }) => { include(image, name); (gallery || []).forEach((link) => include(link, `${name} (extra picture)`)); });
  include(newAsset, 'Just uploaded');
  return <section className="console-panel">
    <div className="console-panel-heading"><div><h2>Store images</h2><p>See the images currently used in your catalog and branding. Uploaded images appear here permanently once assigned to a product or setting.</p></div>
      <label>Upload image <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={busy} onChange={(event) => {
        const file = event.target.files?.[0];
        if (file) upload(file, setNewAsset);
        event.target.value = '';
      }} /></label>
    </div>
    {entries.size ? <div className="console-media-grid">{[...entries].map(([url, uses]) => <article key={url}>
      <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={uses.join(', ')} loading="lazy" /></a>
      <p>{uses.join(', ')}</p>
      <button type="button" className="btn" onClick={async () => {
        try { await navigator.clipboard.writeText(url); setCopied(url); }
        catch { setCopied('error'); }
      }}>{copied === url ? 'Copied' : 'Copy URL'}</button>
    </article>)}</div> : <p className="console-empty">No custom images in use yet.</p>}
    {copied === 'error' && <p role="alert">The browser could not copy the link. Open the image to copy its address.</p>}
    <ImageSizeGuide />
  </section>;
}

export function OrderPreview({ order, close, statuses, updateStatus, busy, call, onShipmentSaved }) {
  const [details, setDetails] = useState(null);
  const [messages, setMessages] = useState(null);
  const [payments, setPayments] = useState(null);
  const [error, setError] = useState('');
  const dialog = useRef(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    if (!order) return;
    let active = true;
    api('shop.order.track', { order_no: order.order_no, phone: order.phone })
      .then((data) => { if (active) setDetails(data); })
      .catch((failure) => { if (active) setError(failure.message); });
    // Load again after a status change: new messages may have gone out.
    const timer = setTimeout(() => call('messages', { order_no: order.order_no })
      .then((rows) => { if (active) setMessages(rows); }).catch(() => { if (active) setMessages([]); }), 1500);
    if (order.payment === 'online') call('payments', { order_no: order.order_no }).then((rows) => { if (active) setPayments(rows); }).catch(() => {});
    return () => { active = false; clearTimeout(timer); };
  }, [order, call]);
  const [state, tone] = paymentState(order?.payment_status);
  return <dialog ref={dialog} className="console-order-drawer console-sheet console-sheet-narrow" aria-labelledby="order-preview-title" onClose={close}>
    <div className="console-sheet-form">
      <header className="console-sheet-head">
        <div><h2 id="order-preview-title">{order?.order_no || 'Order details'}</h2>
          {order && <p>{fdatetime(order.created_at)} · <span className={`console-status console-status-${order.status}`}>{statuses[order.status]}</span></p>}</div>
        <button type="button" className="btn" onClick={close}>Close</button>
      </header>
      {order && <div className="console-sheet-body console-order-body">
        <div className="order-summary">
          <section className="editor-card"><h3>Customer</h3>
            <p className="order-lines"><b>{order.name}</b><a href={`tel:${order.phone}`}>{order.phone}</a><span>{order.address}</span></p></section>
          <section className="editor-card"><h3>Payment</h3>
            <p className="order-lines"><b>{money(order.total, 'BDT')}</b><span>{paymentMethod(order.payment)}</span><span><span className={`console-badge console-badge-${tone}`}>{state}</span></span></p></section>
        </div>
        <section className="editor-card"><h3>Order status</h3>
          <label className="field"><span>Change status (the customer gets an SMS)</span>
            <select value={order.status} disabled={busy} onChange={(event) => updateStatus(order, event.target.value)}>
              {Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select></label>
          {details && <ol className="order-timeline">{details.log.map(({ status, at }, index) => <li key={index}><b>{statuses[status] || status}</b><small>{fdatetime(at)}</small></li>)}</ol>}
        </section>
        {error && <p className="console-alert" role="alert">{error}</p>}
        {!details && !error && <p role="status" className="muted">Loading order details…</p>}
        {details && <section className="editor-card"><h3>Items</h3>
          <table className="console-table order-items"><tbody>{details.items.map((item, index) => <tr key={index}><td>{item.name}</td><td className="console-nowrap">× {item.qty}</td><td className="console-nowrap">{item.total != null ? money(item.total, 'BDT') : ''}</td></tr>)}</tbody></table>
        </section>}
        <section className="editor-card"><ShipmentEditor order={order} call={call} onSaved={onShipmentSaved} /></section>
        {payments && <section className="editor-card"><h3>Online payment attempts</h3>
          {payments.length ? <ul className="console-messages">{payments.map((p) => <li key={p.tran_id} className={p.status === 'paid' ? 'ok' : p.status === 'started' ? '' : 'bad'}>
            {p.tran_id} · {money(p.amount, 'BDT')} · {p.status}{p.card_type ? ` · ${p.card_type}` : ''}{p.bank_tran_id ? ` · bank ref ${p.bank_tran_id}` : ''}
            {p.risk ? ' · ⚠ risky, check before sending' : ''}{p.detail ? ` · ${p.detail}` : ''} · {fdatetime(p.updated_at)}
          </li>)}</ul> : <p className="muted">The customer has not opened the payment page yet.</p>}
        </section>}
        {messages && <section className="editor-card"><h3>Messages to the customer</h3>
          {messages.length ? <ul className="console-messages">{messages.map((m, index) => <li key={index} className={m.ok ? 'ok' : 'bad'}>
            {m.channel === 'sms' ? 'SMS' : 'Email'} · {statuses[m.step] || m.step} · {m.recipient} · {m.ok ? 'sent' : `failed: ${m.error}`} · {fdatetime(m.created_at)}
          </li>)}</ul> : <p className="muted">No email or SMS sent for this order. Turn them on in Settings → Email &amp; SMS.</p>}
        </section>}
      </div>}
    </div>
  </dialog>;
}

export function PackingBatch({ orders, settings, clear }) {
  const [documents, setDocuments] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const signature = JSON.stringify(orders.map((order) => order.order_no));
  const ready = documents.length && JSON.stringify(documents.map((order) => order.order_no)) === signature;

  async function prepare() {
    setBusy(true);
    setError('');
    try {
      const next = [];
      for (const order of orders) {
        const details = await api('shop.order.track', { order_no: order.order_no, phone: order.phone });
        next.push({ ...order, ...details });
      }
      setDocuments(next);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }
  return <div className="console-packing-batch">
    <div className="console-toolbar">
      <strong>{orders.length} selected</strong>
      <button type="button" className="btn" disabled={busy} onClick={prepare}>Prepare packing slips</button>
      {ready && <button type="button" className="btn btn-primary" onClick={() => window.print()}>Print packing slips</button>}
      <button type="button" className="btn" onClick={clear}>Clear selection</button>
      {busy && <span role="status">Loading packing slips…</span>}
    </div>
    {error && <p className="console-alert" role="alert">{error}</p>}
    {ready ? <div className="console-packing-pages">{documents.map((order) => <article key={order.order_no}>
      <h2>{settings.shop_name || 'Computer Plus'} packing slip</h2>
      <p><strong>{order.order_no}</strong> · {fdatetime(order.created_at)}</p>
      <p>{order.name} · {order.phone}<br />{order.address}</p>
      <table className="console-table"><thead><tr><th>Item</th><th>Quantity</th></tr></thead>
        <tbody>{order.items.map((item, index) => <tr key={index}><td>{item.name}</td><td>{item.qty} {item.unit}</td></tr>)}</tbody>
      </table>
    </article>)}</div> : null}
  </div>;
}
