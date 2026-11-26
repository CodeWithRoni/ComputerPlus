import { useState } from 'react';
import { money } from '../lib/format';
import { imageUrl } from '../lib/api';
import { orderDate } from './AdminInsights';

const periods = { year: 'This Year', month: 'This Month', week: 'This Week' };
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const sum = (rows, field) => rows.reduce((total, row) => total + Number(row[field] || 0), 0);
const amount = (value) => money(value, '৳');

function dateBuckets(period, rows) {
  const today = new Date(orderDate(new Date()) + 'T00:00:00Z');
  const year = today.getUTCFullYear();
  const month = today.getUTCMonth();
  const start = new Date(today);
  if (period === 'week') start.setUTCDate(today.getUTCDate() - (today.getUTCDay() + 6) % 7);
  const length = period === 'year' ? 12 : period === 'week' ? 7 : new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Array.from({ length }, (_, index) => {
    const date = period === 'week' ? new Date(start.getTime() + index * 86400000) : new Date(Date.UTC(year, period === 'year' ? index : month, period === 'year' ? 1 : index + 1));
    const key = date.toISOString().slice(0, period === 'year' ? 7 : 10);
    return {
      key,
      label: period === 'year' ? months[index] : period === 'week' ? date.toLocaleDateString('en', { weekday: 'short', timeZone: 'UTC' }) : String(index + 1),
      rows: rows.filter((row) => row.day.startsWith(key)),
    };
  });
}

function Section({ title, icon, Icon, action, children }) {
  return <section className="business-panel">
    <header className="business-panel-header"><h2>{icon && <Icon name={icon} size={20} />}{title}</h2>{action}</header>
    {children}
  </section>;
}

function Stat({ icon, Icon, label, value, action }) {
  const Tag = action ? 'button' : 'div';
  return <Tag className="business-stat" {...(action && { type: 'button', onClick: action })}>
    <span className="business-symbol"><Icon name={icon} size={21} /></span><span>{label}</span><strong>{value}</strong>
  </Tag>;
}

function Chart({ title, Icon, rows, period, earnings = false }) {
  const buckets = dateBuckets(period, rows).map(({ rows: bucketRows, ...bucket }) => {
    const delivered = bucketRows.filter(({ status }) => status === 'delivered');
    return { ...bucket, value: earnings ? sum(delivered, 'total') : sum(bucketRows, 'count') };
  });
  const max = Math.max(earnings ? 100 : 1, ...buckets.map(({ value }) => value));
  return <Section title={title} icon="nav-financials" Icon={Icon}>
    <p className="business-chart-key"><span /> {earnings ? 'Delivered sales' : 'Orders placed'}</p>
    <div className="business-chart" role="group" aria-label={title}>
      {buckets.map(({ key, label, value }, index) => <div className="business-chart-column" key={key}>
        <div className="business-chart-slot" title={key + ' · ' + (earnings ? amount(value) : value + ' orders')}>
          <span style={{ height: (value / max) * 100 + '%' }} />
        </div>
        <small>{period !== 'month' || index % 5 === 0 ? label : ''}</small>
      </div>)}
    </div>
  </Section>;
}

function Ranking({ title, action, children, empty = 'No data yet.' }) {
  return <article className="business-ranking"><header><h3>{title}</h3>{action && <button type="button" onClick={action}>View All</button>}</header>
    {children || <p className="business-empty">{empty}</p>}
  </article>;
}

export default function AdminOverview({ analytics, lowStock, Icon, openOrders, openInventory, openCustomers }) {
  const [period, setPeriod] = useState('month');
  const { daily = [], topCustomers = [], topProducts = [] } = analytics || {};
  const buckets = dateBuckets(period, daily);
  const selected = buckets.flatMap(({ rows }) => rows);
  const from = period === 'year' ? buckets[0].key + '-01' : buckets[0].key;
  const to = period === 'year' ? buckets.at(-1).key + '-31' : buckets.at(-1).key;
  const delivered = selected.filter(({ status }) => status === 'delivered');
  const pending = selected.filter(({ status }) => status === 'new');
  return <div className="business-overview">
    <Section title="Store performance" icon="nav-dashboard" Icon={Icon} action={
      <select aria-label="Dashboard period" value={period} onChange={(event) => setPeriod(event.target.value)}>
        {Object.entries(periods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    }>
      <div className="business-four">
        <Stat Icon={Icon} icon="nav-financials" label="Delivered sales" value={amount(sum(delivered, 'total'))} />
        <Stat Icon={Icon} icon="clock" label="Pending orders" value={sum(pending, 'count')} action={() => openOrders('new', from, to)} />
        <Stat Icon={Icon} icon="orders" label="Orders placed" value={sum(selected, 'count')} action={() => openOrders('all', from, to)} />
        <Stat Icon={Icon} icon="nav-financials" label="Outstanding COD" value={amount(sum(selected, 'cod_balance'))} />
      </div>
    </Section>
    <Section title="Needs attention" icon="clock" Icon={Icon}>
      <div className="business-pair">
        <Stat Icon={Icon} icon="orders" label="All pending orders" value={sum(daily.filter(({ status }) => status === 'new'), 'count')} action={() => openOrders('new')} />
        <Stat Icon={Icon} icon="nav-catalog" label="Current low stock" value={lowStock.length} action={() => openInventory(true)} />
      </div>
    </Section>
    <div className="business-pair">
      <Chart title="Orders placed" Icon={Icon} rows={daily} period={period} />
      <Chart title="Delivered sales" Icon={Icon} rows={daily} period={period} earnings />
    </div>
    <Section title="Lifetime rankings">
      <div className="business-pair">
        <Ranking title="Top customers" action={openCustomers}>{topCustomers.length > 0 && <ul className="business-ranking-list">{topCustomers.map(({ name, orders }, index) =>
          <li key={index}><span className="business-symbol"><Icon name="user" size={18} /></span><strong>{name}</strong><small>{orders} orders</small></li>)}</ul>}</Ranking>
        <Ranking title="Top selling products" action={openInventory} empty="No delivered product sales yet.">
          {topProducts.length > 0 && <ul className="business-product-grid">{topProducts.map(({ id, image, name, total, sold }) => <li key={id}>
            {imageUrl(image) ? <img src={imageUrl(image)} alt="" loading="lazy" /> : <span className="business-symbol"><Icon name="box" size={20} /></span>}
            <strong>{name}</strong><b>{amount(total)}</b><small>{sold} sold</small>
          </li>)}</ul>}
        </Ranking>
      </div>
    </Section>
  </div>;
}
