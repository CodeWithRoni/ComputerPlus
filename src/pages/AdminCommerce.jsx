import { useEffect, useState } from 'react';
import { fdatetime, money } from '../lib/format';
import { orderDate } from './AdminInsights';

const shipmentStatuses = ['Preparing', 'Dispatched', 'Delivered', 'Returned', 'Failed'];
const bdt = (value) => money(value, 'BDT');

export function ShipmentEditor({ order, call, onSaved }) {
  const [shipment, setShipment] = useState(undefined);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const id = order.order_no;
  useEffect(() => {
    let active = true;
    call('shipment', { order_no: id }).then((data) => { if (active) setShipment(data); })
      .catch((error) => { if (active) setMessage(error.message); });
    return () => { active = false; };
  }, [call, id]);

  async function save(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const cod_received = fields.cod_received ? Number(fields.cod_received) : null;
    setBusy(true);
    setMessage('');
    try {
      setShipment(await call('saveShipment', { ...fields, cod_received, order_no: id }));
      setMessage('Courier details saved.');
      onSaved();
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }

  return <section className="console-courier">
    <h3>Courier &amp; COD</h3>
    {shipment !== undefined && <CourierBooking order={order} shipment={shipment} call={call} onBooked={(row) => { setShipment(row); onSaved(); }} />}
    {shipment !== undefined && <form className="console-settings-grid" onSubmit={save}>
      <label className="field"><span>Courier</span><input name="courier" maxLength={100} required defaultValue={shipment?.courier} /></label>
      <label className="field"><span>Tracking ID</span><input name="tracking" maxLength={120} defaultValue={shipment?.tracking} /></label>
      <label className="field"><span>Courier status</span><select name="status" defaultValue={shipment?.status}>
        {shipmentStatuses.map((status) => <option key={status}>{status}</option>)}
      </select></label>
      {order.payment === 'cod' && <label className="field"><span>COD received (BDT)</span>
        <input name="cod_received" type="number" min="0" max={order.total} step="0.01" defaultValue={shipment?.cod_received ?? ''} />
        <small>Balance {bdt(Number(order.total) - Number(shipment?.cod_received || 0))}</small>
      </label>}
      <button className="btn btn-primary" disabled={busy}>Save courier details</button>
    </form>}
    {message && <p role="status">{message}</p>}
  </section>;
}

// Book the parcel with a connected courier (Settings → Courier Services), or check its status.
function CourierBooking({ order, shipment, call, onBooked }) {
  const [couriers, setCouriers] = useState(null);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ kind: '', text: '' });
  useEffect(() => {
    let active = true;
    call('courier.available').then((list) => {
      if (!active) return;
      setCouriers(list);
      // Cash on delivery: the courier collects the order total; paid orders: nothing to collect.
      const due = order.payment === 'cod' || (order.payment === 'bkash' && order.payment_status !== 'verified') ? Number(order.total) : 0;
      setDraft({ courier: list[0]?.id || '', cod_amount: due, weight: list.find((c) => c.id === 'pathao')?.weight || 0.5, note: '', mark_shipped: true });
    }).catch(() => { if (active) setCouriers([]); });
    return () => { active = false; };
  }, [call, order.payment, order.payment_status, order.total]);
  if (!couriers) return null;
  const run = async (work, success) => {
    setBusy(true); setMessage({ kind: '', text: '' });
    try { onBooked(await work()); setMessage({ kind: 'ok', text: success }); } catch (error) { setMessage({ kind: 'bad', text: error.message }); } finally { setBusy(false); }
  };
  const note = message.text && <p className={message.kind === 'ok' ? 'console-success' : 'console-alert'} role={message.kind === 'ok' ? 'status' : 'alert'}>{message.text}</p>;

  if (shipment?.consignment_id) return <div className="console-booked">
    <p><b>{shipment.courier}</b> · consignment {shipment.consignment_id}{shipment.tracking !== shipment.consignment_id ? ` · tracking ${shipment.tracking}` : ''}</p>
    <p className="muted">Courier status: {shipment.courier_status || 'unknown'} → {shipment.status}{shipment.cod_amount != null ? ` · COD ${bdt(shipment.cod_amount)}` : ''}{shipment.updated_at ? ` · ${fdatetime(shipment.updated_at)}` : ''}</p>
    <button type="button" className="btn" disabled={busy} onClick={() => run(() => call('courier.refresh', { order_no: order.order_no }), 'Status updated from the courier.')}>{busy ? 'Checking…' : 'Check status now'}</button>
    {note}
  </div>;
  if (!couriers.length) return <p className="muted">Connect Steadfast or Pathao in Settings → Courier Services to book parcels from here.</p>;
  if (order.status === 'cancelled') return null;
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  return <form className="console-booking" onSubmit={(event) => { event.preventDefault(); run(() => call('courier.book', { ...draft, order_no: order.order_no }), 'Parcel booked.'); }}>
    <div className="console-settings-grid">
      <label className="field"><span>Book with</span><select value={draft.courier} onChange={(e) => set({ courier: e.target.value })}>
        {couriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label className="field"><span>Amount to collect (BDT)</span><input type="number" min="0" max={order.total} step="1" value={draft.cod_amount} onChange={(e) => set({ cod_amount: Number(e.target.value) })} /></label>
      {draft.courier === 'pathao' && <label className="field"><span>Weight (kg)</span><input type="number" min="0.5" max="10" step="0.5" value={draft.weight} onChange={(e) => set({ weight: Number(e.target.value) })} /></label>}
      <label className="field"><span>Note for the courier</span><input maxLength={200} value={draft.note} placeholder="e.g. fragile, call before delivery" onChange={(e) => set({ note: e.target.value })} /></label>
    </div>
    <label className="console-check"><input type="checkbox" checked={draft.mark_shipped} onChange={(e) => set({ mark_shipped: e.target.checked })} /> Mark the order as shipped (the customer gets an SMS)</label>
    <button className="btn btn-primary" disabled={busy}>{busy ? 'Booking…' : `Book parcel with ${couriers.find((c) => c.id === draft.courier)?.name}`}</button>
    {note}
  </form>;
}

export function InventoryEditor({ products, call, refresh, close }) {
  const [costs, setCosts] = useState(null);
  const [history, setHistory] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const id = products.length === 1 ? products[0].id : '';
  useEffect(() => {
    if (!id) return;
    let active = true;
    call('inventoryHistory', { id }).then((data) => { if (active) setHistory(data); })
      .catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [call, id]);

  useEffect(() => {
    let active = true;
    call('purchaseCosts', { ids: products.map((product) => product.id) })
      .then((data) => { if (active) setCosts(data); })
      .catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [call, products]);

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const data = new FormData(event.currentTarget);
    try {
      await call('saveInventory', { rows: products.map((product, index) => ({
        id: product.id, expected_price: Number(product.price), expected_stock: Number(product.stock),
        price: Number(data.get('price-' + index)), stock: Number(data.get('stock-' + index)),
        ...(costs && {
          unit_cost: data.get('cost-' + index) === '' ? null : Number(data.get('cost-' + index)),
          expected_cost: Object.hasOwn(costs, product.id) ? Number(costs[product.id]) : null,
        }),
      })) });
      await refresh();
      close();
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <form className="console-settings" onSubmit={save}>
    <h3>Quick edit for {products.length} {products.length === 1 ? 'product' : 'products'}</h3>
    <div className="console-table-scroll"><table className="console-table">
      <thead><tr><th>Product</th><th>Price (BDT)</th><th>Stock</th>{costs && <th>Purchase cost (BDT)</th>}</tr></thead>
      <tbody>{products.map((product, index) => <tr key={product.id}>
        <td>{product.name}</td><td><input aria-label={product.name + ' price'} type="number" name={'price-' + index} required min="0" step="0.01" defaultValue={product.price} /></td>
        <td><input aria-label={product.name + ' stock'} type="number" name={'stock-' + index} required min="0" max="2147483647" defaultValue={product.stock} /></td>
        {costs && <td><input aria-label={product.name + ' purchase cost'} type="number" name={'cost-' + index}
          min="0" step="0.01" defaultValue={Object.hasOwn(costs, product.id) ? costs[product.id] : ''} /></td>}
      </tr>)}</tbody>
    </table></div>
    {history && <details><summary>Price and stock history ({history.length})</summary>
      <ul>{history.map((row) => <li key={row.id}>{fdatetime(row.created_at)} · {row.actor} · {bdt(row.old_price)} → {bdt(row.new_price)} · Stock {row.old_stock} → {row.new_stock}</li>)}</ul>
    </details>}
    {error && <p className="console-alert" role="alert">{error}</p>}
    <div className="console-row-actions">
      <button className="btn btn-primary" disabled={busy}>Save changes</button>
      <button type="button" className="btn" disabled={busy} onClick={close}>Close</button>
    </div>
  </form>;
}

function exportCsv(filename, headers, rows) {
  const escape = (value) => {
    let cell = String(value ?? '');
    if (typeof value === 'string' && /^[\s\uFEFF]*[=+@-]/.test(cell)) cell = "'" + cell;
    return '"' + cell.replaceAll('"', '""') + '"';
  };
  const csv = [headers, ...rows].map((row) => row.map(escape).join(',')).join('\r\n');
  const href = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const link = Object.assign(document.createElement('a'), { href, download: filename });
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export function CommerceReports({ call }) {
  const today = orderDate(new Date());
  const [from, setFrom] = useState(today.slice(0, 7) + '-01');
  const [to, setTo] = useState(today);
  const [report, setReport] = useState(null);
  const [mode, setMode] = useState('days');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function load(event) {
    event.preventDefault();
    setBusy(true);
    setReport(null);
    setError('');
    try { setReport(await call('sales', { from, to })); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  const categories = new Map();
  for (const item of report?.items || []) {
    const name = item.category || 'Uncategorized';
    const previous = categories.get(name) || { quantity: 0, amount: 0 };
    categories.set(name, { quantity: previous.quantity + Number(item.quantity), amount: previous.amount + Number(item.amount) });
  }
  async function exportExcel(headers, rows) {
    try {
      const { default: writeExcelFile } = await import('write-excel-file/browser');
      const title = headers.map((value) => ({ value, fontWeight: 'bold' }));
      const cells = rows.map((row) => row.map((value) => ({ value, type: typeof value === 'number' ? Number : String })));
      await writeExcelFile([title, ...cells], {
        sheet: 'Sales', stickyRowsCount: 1, columns: headers.map(() => ({ width: 28 })),
      }).toFile('sales-' + mode + '-' + from + '-' + to + '.xlsx');
    } catch (failure) { setError(failure.message); }
  }

  const total = report?.daily.reduce((sum, row) => sum + Number(row.amount), 0);
  const headers = {
    days: ['Date', 'Orders', 'Delivered', 'Delivered sales (BDT)'],
    items: ['Product', 'Current category', 'Units', 'Merchandise sales (BDT)'],
    categories: ['Current category', 'Units', 'Merchandise sales (BDT)'],
  }[mode];
  const rows = {
    days: report?.daily.map((row) => [row.day, row.orders, row.delivered, row.amount]),
    items: report?.items.map((row) => [row.name, row.category || 'Uncategorized', row.quantity, row.amount]),
    categories: [...categories].map(([name, row]) => [name, row.quantity, row.amount]),
  }[mode] || [];

  return <section className="console-panel">
    <h2>Sales reports</h2>
    <p>Dates use Bangladesh time and refer to when the order was placed. Merchandise sales show order-line totals before order-level adjustments.</p>
    <form className="console-toolbar" onSubmit={load}>
      <label className="field"><span>From</span><input type="date" value={from} max={to} required disabled={busy} onChange={(event) => { setReport(null); setFrom(event.target.value); }} /></label>
      <label className="field"><span>To</span><input type="date" value={to} min={from} required disabled={busy} onChange={(event) => { setReport(null); setTo(event.target.value); }} /></label>
      <button className="btn btn-primary" disabled={busy}>{busy ? 'Loading…' : 'Run report'}</button>
    </form>
    {error && <p className="console-alert" role="alert">{error}</p>}
    {report && <>
      <p><strong>Delivered sales {bdt(total)}</strong></p>
      {report.profit?.orders > 0 && <p>
        <strong>Gross profit {report.profit.covered > 0 ? bdt(report.profit.amount) : 'unavailable'}</strong>
        {' · Costs recorded for '}{report.profit.covered} of {report.profit.orders} delivered orders
      </p>}
      <div className="console-toolbar">
        <select value={mode} aria-label="Group sales by" onChange={(event) => setMode(event.target.value)}>
          <option value="days">Order date</option><option value="items">Product</option><option value="categories">Category</option>
        </select>
        <button type="button" className="btn" onClick={() => exportCsv('sales-' + mode + '-' + from + '-' + to + '.csv', headers, rows)}>Export CSV</button>
        <button type="button" className="btn" onClick={() => exportExcel(headers, rows)}>Export Excel</button>
      </div>
      {rows.length ? <div className="console-table-scroll"><table className="console-table">
        <thead><tr>{headers.map((header) => <th key={header}>{header}</th>)}</tr></thead>
        <tbody>{rows.map((row, index) => <tr key={index}>{row.map((value, column) =>
          <td key={column}>{column === row.length - 1 ? bdt(value) : value}</td>)}</tr>)}</tbody>
      </table></div> : <p>No sales data for this selection.</p>}
    </>}
  </section>;
}
