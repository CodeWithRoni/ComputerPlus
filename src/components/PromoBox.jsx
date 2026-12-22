import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useShop } from '../lib/store';
import { money } from '../lib/format';

// Asks the server for the order total (coupon discount and tax included). A coupon the server refuses
// is dropped with a message, so a bad code never blocks the order.
export function useQuote(items, area) {
  const coupon = useShop((s) => s.coupon);
  const setCoupon = useShop((s) => s.setCoupon);
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState('');
  const key = JSON.stringify([items, area, coupon]);
  useEffect(() => {
    if (!items.length) return undefined;
    let active = true;
    api('shop.order.quote', { items, area, coupon }).then((result) => {
      if (active) setQuote({ key, ...result });
    }).catch((issue) => {
      if (!active) return;
      setQuote(null);
      if (coupon) {
        setError(issue.message === 'Coupon is unavailable' ? `“${coupon}” is not a valid promo code.` : issue.message);
        setCoupon('');
      }
    });
    return () => { active = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { coupon, setCoupon, priced: quote?.key === key ? quote : null, error, setError, reset: () => setQuote(null) };
}

const TagIcon = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  <path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9-9-9Z" /><circle cx="7.5" cy="7.5" r="1.5" /></svg>;

// "Get some extra": the promo code box used in the cart and at checkout.
export default function PromoBox({ quote, currency }) {
  const { coupon, setCoupon, priced, error, setError } = quote;
  const [text, setText] = useState('');
  const apply = () => {
    const code = text.trim().toUpperCase();
    setError('');
    if (!/^[A-Z0-9-]{3,32}$/.test(code)) { setError('Write the promo code, e.g. SAVE10'); return; }
    setCoupon(code);
    setText('');
  };
  return <div className="promo-box">
    <div className="promo-head"><span className="promo-icon"><TagIcon /></span><div><b>Get some extra</b><small>Have a promo code? Use it here.</small></div></div>
    {coupon ? <div className="promo-applied" role="status">
      <span className="promo-code">{coupon}</span>
      <span className="promo-saved">{priced ? (priced.discount > 0 ? `You save ${money(priced.discount, currency)}` : 'Applied') : 'Checking…'}</span>
      <button type="button" onClick={() => { setCoupon(''); setError(''); }} aria-label={`Remove promo code ${coupon}`}>Remove</button>
    </div> : <div className="promo-form">
      <input aria-label="Promo code" value={text} placeholder="Promo / coupon code" autoCapitalize="characters" autoComplete="off" maxLength={32}
        aria-invalid={!!error} onChange={(event) => { setText(event.target.value.toUpperCase()); setError(''); }}
        onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); apply(); } }} />
      <button type="button" onClick={apply} disabled={!text.trim()}>Apply</button>
    </div>}
    {error && <small className="err" role="alert">{error}</small>}
  </div>;
}
