import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ProductCard } from './ui';

/** The admin's flash deal while it is running, or null. */
export function activeFlashDeal(settings, products) {
  const deal = settings?.flash_deal;
  if (!deal?.ends_at || new Date(deal.ends_at).getTime() <= Date.now()) return null;
  const items = (deal.product_ids || []).map((id) => products.find((p) => p.id === id)).filter(Boolean);
  return items.length ? { ...deal, items } : null;
}

function useRemaining(endsAt) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return Math.max(0, new Date(endsAt).getTime() - now);
}

export function Countdown({ endsAt }) {
  const left = useRemaining(endsAt);
  const parts = [
    ['Days', Math.floor(left / 86400000)], ['Hours', Math.floor(left / 3600000) % 24],
    ['Min', Math.floor(left / 60000) % 60], ['Sec', Math.floor(left / 1000) % 60],
  ];
  const ends = new Date(endsAt);
  return <div className="countdown">
    <span className="sr-only">Ends {ends.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</span>
    {parts.map(([label, value]) => <span key={label} aria-hidden="true"><b>{String(value).padStart(2, '0')}</b><small>{label}</small></span>)}
  </div>;
}

export default function FlashDeal({ deal, brandName, currency, compact = false }) {
  const items = compact ? deal.items.slice(0, 5) : deal.items;
  return <section className="flash-deal" aria-labelledby="flash-deal-title">
    <div className="flash-deal-head">
      <div><span className="flash-kicker">Flash deal</span><h2 id="flash-deal-title">{deal.title || 'Limited-time offers'}</h2></div>
      <div className="flash-deal-timer"><small>Ends in</small><Countdown endsAt={deal.ends_at} /></div>
      {compact && deal.items.length > items.length && <Link className="flash-deal-link" to="/offers">See all deals <span aria-hidden="true">→</span></Link>}
    </div>
    <div className="grid retail-product-grid">{items.map((p) => <ProductCard key={p.id} p={p} brand={brandName[p.brand_id]} currency={currency} />)}</div>
  </section>;
}
