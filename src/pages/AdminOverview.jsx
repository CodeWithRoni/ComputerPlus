import { useMemo, useState } from 'react';
import { fdatetime } from '../lib/format';
import { imageUrl } from '../lib/api';
import { orderDate } from './AdminInsights';
import { paymentMethod } from '../lib/adminLabels';

// The store at a glance for a chosen period: key numbers with the change from the period before,
// sales and orders over time, where orders stand, how customers pay, what sells, and what needs attention.

const taka = (value) => '৳' + Math.round(Number(value) || 0).toLocaleString('en-IN');
const shortTaka = (value) => {
  const n = Number(value) || 0;
  if (n >= 10000000) return '৳' + (n / 10000000).toFixed(1).replace(/\.0$/, '') + 'Cr';
  if (n >= 100000) return '৳' + (n / 100000).toFixed(1).replace(/\.0$/, '') + 'L';
  if (n >= 1000) return '৳' + (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
  return '৳' + Math.round(n);
};
const sum = (rows, field) => rows.reduce((total, row) => total + Number(row[field] || 0), 0);
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const statusInfo = [['new', 'New', '#f79009'], ['confirmed', 'Confirmed', '#2e90fa'], ['shipped', 'Shipped', '#7a5af8'], ['delivered', 'Delivered', '#12b76a'], ['cancelled', 'Cancelled', '#f04438']];
const statusLabel = Object.fromEntries(statusInfo.map(([id, label]) => [id, label]));

const day = (text) => new Date(text + 'T00:00:00Z');
const iso = (date) => date.toISOString().slice(0, 10);
const addDays = (text, n) => iso(new Date(day(text).getTime() + n * 86400000));
const spanDays = (from, to) => Math.round((day(to) - day(from)) / 86400000) + 1;
const pretty = (text) => day(text).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Each choice gives a date range (Dhaka days), how to group the chart, and the period before to compare with. */
function rangeFor(period) {
  const today = orderDate(new Date());
  const [y, m] = today.split('-').map(Number);
  const monthStart = `${y}-${String(m).padStart(2, '0')}-01`;
  let from = today, to = today, unit = 'day', label;
  if (period === 'today') label = 'Today';
  if (period === '7d') { from = addDays(today, -6); label = 'Last 7 days'; }
  if (period === '30d') { from = addDays(today, -29); label = 'Last 30 days'; }
  if (period === 'month') { from = monthStart; label = 'This month'; }
  if (period === 'lastMonth') {
    to = addDays(monthStart, -1); from = to.slice(0, 8) + '01'; label = 'Last month';
  }
  if (period === 'year') { from = `${y}-01-01`; unit = 'month'; label = 'This year'; }
  const length = spanDays(from, to);
  const previous = period === 'year' ? { from: `${y - 1}-01-01`, to: `${y - 1}${today.slice(4)}` }
    : period === 'month' ? { from: addDays(monthStart, -1).slice(0, 8) + '01', to: addDays(addDays(monthStart, -1).slice(0, 8) + '01', length - 1) }
    : { from: addDays(from, -length), to: addDays(from, -1) };
  return { from, to, unit, label, previous };
}
const PERIODS = [['today', 'Today'], ['7d', '7 days'], ['30d', '30 days'], ['month', 'This month'], ['lastMonth', 'Last month'], ['year', 'This year']];

const within = (rows, { from, to }) => rows.filter((row) => row.day >= from && row.day <= to);

function measure(analytics, range) {
  const daily = within(analytics.daily || [], range);
  const live = daily.filter((row) => row.status !== 'cancelled');
  const sales = sum(live, 'total');
  const liveOrders = sum(live, 'count');
  return {
    sales, liveOrders, orders: sum(daily, 'count'),
    delivered: sum(daily.filter((row) => row.status === 'delivered'), 'total'),
    aov: liveOrders ? sales / liveOrders : 0,
    pending: sum(daily.filter((row) => row.status === 'new'), 'count'),
    cod: sum(daily, 'cod_balance'),
    customers: sum(within(analytics.newCustomers || [], range), 'count'),
  };
}

function Change({ now, before }) {
  if (!before && !now) return <span className="dash-change">No change</span>;
  if (!before) return <span className="dash-change dash-up">New</span>;
  const pct = Math.round(((now - before) / before) * 100);
  if (!pct) return <span className="dash-change">Same as before</span>;
  return <span className={`dash-change ${pct > 0 ? 'dash-up' : 'dash-down'}`}>{pct > 0 ? '▲' : '▼'} {Math.abs(pct)}%</span>;
}

function Kpi({ Icon, icon, tone, label, value, now, before, hint, onClick }) {
  const Tag = onClick ? 'button' : 'div';
  return <Tag className="dash-kpi" data-tone={tone} {...(onClick && { type: 'button', onClick })}>
    <span className="dash-kpi-top"><span className="dash-kpi-icon"><Icon name={icon} size={18} /></span><span>{label}</span></span>
    <strong>{value}</strong>
    <span className="dash-kpi-foot">{before !== undefined ? <><Change now={now} before={before} /><small>vs previous period</small></> : <small>{hint}</small>}</span>
  </Tag>;
}

function Card({ title, subtitle, action, className = '', children }) {
  return <section className={`dash-card ${className}`}>
    <header className="dash-card-head"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{action}</header>
    {children}
  </section>;
}

/** Sales as a line over order-count bars, one point per day (or month for the year). */
function TrendChart({ analytics, range }) {
  const [metric, setMetric] = useState('sales');
  const [hover, setHover] = useState(null);
  const buckets = useMemo(() => {
    const rows = within(analytics.daily || [], range).filter((row) => row.status !== 'cancelled');
    if (range.unit === 'month') {
      const year = range.from.slice(0, 4);
      return months.map((name, i) => {
        const key = `${year}-${String(i + 1).padStart(2, '0')}`;
        const inMonth = rows.filter((row) => row.day.startsWith(key));
        return { key, label: name, full: `${name} ${year}`, sales: sum(inMonth, 'total'), orders: sum(inMonth, 'count') };
      });
    }
    return Array.from({ length: spanDays(range.from, range.to) }, (_, i) => {
      const key = addDays(range.from, i);
      const onDay = rows.filter((row) => row.day === key);
      return { key, label: pretty(key), full: day(key).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }), sales: sum(onDay, 'total'), orders: sum(onDay, 'count') };
    });
  }, [analytics, range]);
  const W = 1000, H = 260, top = 16, bottom = 28, left = 8;
  const n = buckets.length;
  const slot = (W - left * 2) / n;
  const maxSales = Math.max(1, ...buckets.map((b) => b.sales));
  const maxOrders = Math.max(1, ...buckets.map((b) => b.orders));
  const yS = (v) => top + (H - top - bottom) * (1 - v / maxSales);
  const yO = (v) => top + (H - top - bottom) * (1 - v / maxOrders);
  const x = (i) => left + slot * i + slot / 2;
  const line = buckets.map((b, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${yS(b.sales).toFixed(1)}`).join(' ');
  const area = `${line} L${x(n - 1).toFixed(1)},${H - bottom} L${x(0).toFixed(1)},${H - bottom} Z`;
  const every = Math.max(1, Math.ceil(n / 10));
  const total = { sales: sum(buckets, 'sales'), orders: sum(buckets, 'orders') };
  const shown = hover != null ? buckets[hover] : null;
  return <Card className="dash-trend" title="Sales and orders" subtitle={`${pretty(range.from)} – ${pretty(range.to)}`}
    action={<div className="dash-toggle" role="group" aria-label="Chart shows">
      {[['sales', 'Sales'], ['orders', 'Orders']].map(([id, label]) => <button key={id} type="button" aria-pressed={metric === id} onClick={() => setMetric(id)}>{label}</button>)}
    </div>}>
    <div className="dash-trend-totals">
      <div><small>Sales</small><b>{taka(total.sales)}</b></div>
      <div><small>Orders</small><b>{total.orders}</b></div>
      {shown && <div className="dash-trend-hover"><small>{shown.full}</small><b>{taka(shown.sales)} · {shown.orders} order{shown.orders === 1 ? '' : 's'}</b></div>}
    </div>
    <div className="dash-chart" onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Sales ${taka(total.sales)}, ${total.orders} orders`}>
        <defs><linearGradient id="dash-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#dc4a1f" stopOpacity=".22" /><stop offset="1" stopColor="#dc4a1f" stopOpacity="0" /></linearGradient></defs>
        {[0.25, 0.5, 0.75, 1].map((f) => <line key={f} x1="0" x2={W} y1={top + (H - top - bottom) * (1 - f)} y2={top + (H - top - bottom) * (1 - f)} className="dash-grid" />)}
        <line x1="0" x2={W} y1={H - bottom} y2={H - bottom} className="dash-axis" />
        {buckets.map((b, i) => <rect key={b.key} className={`dash-bar${metric === 'orders' ? ' dash-bar-strong' : ''}${hover === i ? ' is-hover' : ''}`}
          x={x(i) - Math.min(slot * 0.62, 34) / 2} width={Math.min(slot * 0.62, 34)} y={yO(b.orders)} height={Math.max(0, H - bottom - yO(b.orders))} rx="3" />)}
        {metric === 'sales' && <><path d={area} fill="url(#dash-fill)" /><path d={line} className="dash-line" />
          {n <= 40 && buckets.map((b, i) => <circle key={b.key} cx={x(i)} cy={yS(b.sales)} r={hover === i ? 5 : 3} className="dash-dot" />)}</>}
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={top} y2={H - bottom} className="dash-cursor" />}
        {buckets.map((b, i) => <rect key={'h' + b.key} x={left + slot * i} width={slot} y="0" height={H} fill="transparent" onMouseEnter={() => setHover(i)} />)}
      </svg>
      <div className="dash-x">{buckets.map((b, i) => <span key={b.key} style={{ left: `${(x(i) / W) * 100}%` }}>{i % every === 0 ? b.label : ''}</span>)}</div>
    </div>
    <p className="dash-legend"><span className="dash-key dash-key-line" /> Sales (৳) <span className="dash-key dash-key-bar" /> Orders</p>
  </Card>;
}

function StatusDonut({ analytics, range, openOrders }) {
  const rows = within(analytics.daily || [], range);
  const counts = statusInfo.map(([id, label, color]) => ({ id, label, color, value: sum(rows.filter((r) => r.status === id), 'count') }));
  const total = sum(counts, 'value');
  let start = 0;
  const R = 52, C = 2 * Math.PI * R;
  return <Card title="Order status" subtitle={`${total} order${total === 1 ? '' : 's'} in this period`}>
    <div className="dash-donut">
      <svg viewBox="0 0 140 140" aria-hidden="true">
        <circle cx="70" cy="70" r={R} className="dash-donut-track" />
        {total > 0 && counts.filter((c) => c.value).map((c) => {
          const length = (c.value / total) * C;
          const el = <circle key={c.id} cx="70" cy="70" r={R} stroke={c.color} strokeDasharray={`${length} ${C - length}`} strokeDashoffset={-start} className="dash-donut-part" />;
          start += length;
          return el;
        })}
      </svg>
      <div className="dash-donut-center"><b>{total}</b><small>orders</small></div>
    </div>
    <ul className="dash-legend-list">{counts.map((c) => <li key={c.id}>
      <button type="button" onClick={() => openOrders(c.id, range.from, range.to)}><span className="dash-swatch" style={{ background: c.color }} />{c.label}<b>{c.value}</b>
        <small>{total ? Math.round((c.value / total) * 100) : 0}%</small></button>
    </li>)}</ul>
  </Card>;
}

function Bars({ items, format = taka, empty }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  const total = sum(items, 'value');
  if (!items.length || !total) return <p className="dash-empty">{empty}</p>;
  return <ul className="dash-bars">{items.map((item) => <li key={item.label}>
    <div className="dash-bars-row"><span>{item.label}</span><b>{format(item.value)}</b><small>{Math.round((item.value / total) * 100)}%</small></div>
    <span className="dash-bars-track"><span style={{ width: `${(item.value / max) * 100}%`, background: item.color || undefined }} /></span>
  </li>)}</ul>;
}

export default function AdminOverview({ analytics, lowStock, orders = [], Icon, openOrders, openInventory, openCustomers, openOrder }) {
  const [period, setPeriod] = useState('month');
  const range = useMemo(() => rangeFor(period), [period]);
  const data = analytics || {};
  const now = measure(data, range);
  const before = measure(data, range.previous);
  const mix = within(data.mix || [], range);
  const payments = ['cod', 'bkash', 'online'].map((id, i) => ({ label: paymentMethod(id), value: sum(mix.filter((m) => m.payment === id), 'total'), color: ['#f79009', '#e31c79', '#2e90fa'][i] }))
    .filter((p) => p.value);
  const zones = [['inside', 'Inside the city'], ['outside', 'Outside the city']].map(([id, label]) => ({ label, value: sum(mix.filter((m) => m.area === id), 'count') }));
  const categoryTotals = Object.values(within(data.categories || [], range).reduce((all, row) => {
    all[row.name] = { label: row.name, value: (all[row.name]?.value || 0) + Number(row.total) };
    return all;
  }, {})).sort((a, b) => b.value - a.value).slice(0, 6);
  const recent = orders.slice(0, 6);
  const { topCustomers = [], topProducts = [] } = data;

  return <div className="dash">
    <div className="dash-periods">
      <div className="dash-toggle dash-toggle-lg" role="group" aria-label="Period">
        {PERIODS.map(([id, label]) => <button key={id} type="button" aria-pressed={period === id} onClick={() => setPeriod(id)}>{label}</button>)}
      </div>
      <span className="dash-range">{range.from === range.to ? pretty(range.from) : `${pretty(range.from)} – ${pretty(range.to)}`} · compared with {pretty(range.previous.from)} – {pretty(range.previous.to)}</span>
    </div>

    <div className="dash-kpis">
      <Kpi Icon={Icon} icon="nav-financials" tone="orange" label="Total sales" value={taka(now.sales)} now={now.sales} before={before.sales} />
      <Kpi Icon={Icon} icon="orders" tone="blue" label="Orders" value={now.orders} now={now.orders} before={before.orders} onClick={() => openOrders('all', range.from, range.to)} />
      <Kpi Icon={Icon} icon="reports" tone="purple" label="Average order" value={taka(now.aov)} now={now.aov} before={before.aov} />
      <Kpi Icon={Icon} icon="user" tone="teal" label="New customers" value={now.customers} now={now.customers} before={before.customers} onClick={openCustomers} />
      <Kpi Icon={Icon} icon="box" tone="green" label="Delivered sales" value={taka(now.delivered)} now={now.delivered} before={before.delivered} />
      <Kpi Icon={Icon} icon="clock" tone="amber" label="Waiting to confirm" value={now.pending} hint={`${shortTaka(now.cod)} cash on delivery still to collect`} onClick={() => openOrders('new', range.from, range.to)} />
    </div>

    <div className="dash-row dash-row-main">
      <TrendChart analytics={data} range={range} />
      <StatusDonut analytics={data} range={range} openOrders={openOrders} />
    </div>

    <div className="dash-row dash-row-three">
      <Card title="How customers pay" subtitle="Sales by payment method"><Bars items={payments} empty="No sales in this period." /></Card>
      <Card title="Sales by category" subtitle="Top categories in this period"><Bars items={categoryTotals} empty="No sales in this period." /></Card>
      <Card title="Where orders go" subtitle="Orders by delivery area"><Bars items={zones} format={(v) => `${v} order${v === 1 ? '' : 's'}`} empty="No orders in this period." /></Card>
    </div>

    <div className="dash-row dash-row-main">
      <Card title="Latest orders" subtitle="The newest orders, whatever the period" action={<button type="button" className="btn btn-sm" onClick={() => openOrders('all')}>View all</button>}>
        {recent.length ? <div className="dash-table"><table><tbody>{recent.map((o) => <tr key={o.order_no} onClick={() => openOrder(o.order_no)}>
          <td><b>{o.order_no}</b><small>{fdatetime(o.created_at)}</small></td>
          <td>{o.name}<small>{paymentMethod(o.payment)}</small></td>
          <td><span className={`console-status console-status-${o.status}`}>{statusLabel[o.status] || o.status}</span></td>
          <td className="dash-num">{taka(o.total)}</td>
        </tr>)}</tbody></table></div> : <p className="dash-empty">No orders yet.</p>}
      </Card>
      <Card title="Low stock" subtitle={`${lowStock.length} product${lowStock.length === 1 ? '' : 's'} running out`} action={lowStock.length > 0 && <button type="button" className="btn btn-sm" onClick={() => openInventory(true)}>View all</button>}>
        {lowStock.length ? <ul className="dash-stock">{lowStock.slice(0, 6).map((p) => <li key={p.id}>
          {imageUrl(p.image) ? <img src={imageUrl(p.image)} alt="" loading="lazy" /> : <span className="dash-thumb"><Icon name="box" size={16} /></span>}
          <span>{p.name}<small>{p.sku || p.id}</small></span>
          <b className={Number(p.stock) === 0 ? 'dash-out' : 'dash-low'}>{Number(p.stock) === 0 ? 'Out' : `${p.stock} left`}</b>
        </li>)}</ul> : <p className="dash-empty dash-good">✓ Everything is in stock.</p>}
      </Card>
    </div>

    <div className="dash-row dash-row-main">
      <Card title="Best-selling products" subtitle="All time, delivered orders" action={<button type="button" className="btn btn-sm" onClick={() => openInventory()}>Products</button>}>
        {topProducts.length ? <ol className="dash-products">{topProducts.map((p, i) => <li key={p.id}>
          <span className="dash-rank">{i + 1}</span>
          {imageUrl(p.image) ? <img src={imageUrl(p.image)} alt="" loading="lazy" /> : <span className="dash-thumb"><Icon name="box" size={16} /></span>}
          <span className="dash-products-name">{p.name}<small>{p.sold} sold</small></span>
          <b>{taka(p.total)}</b>
        </li>)}</ol> : <p className="dash-empty">No delivered sales yet.</p>}
      </Card>
      <Card title="Top customers" subtitle="All time, by number of orders" action={<button type="button" className="btn btn-sm" onClick={openCustomers}>Customers</button>}>
        {topCustomers.length ? <ol className="dash-customers">{topCustomers.map((c, i) => <li key={i}>
          <span className="console-avatar" aria-hidden="true">{String(c.name || '?')[0].toUpperCase()}</span>
          <span>{c.name}</span><b>{c.orders} order{Number(c.orders) === 1 ? '' : 's'}</b>
        </li>)}</ol> : <p className="dash-empty">No customers yet.</p>}
      </Card>
    </div>
    <p className="dash-foot">Sales count every order that was not cancelled. Times are Bangladesh time.</p>
  </div>;
}
