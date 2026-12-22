import { useState } from 'react';
import { isOffer, saving } from '../lib/pcBuilder';
import { useCompare, productSpecs, filterRank } from '../lib/compare';
import { Link, useNavigate } from 'react-router-dom';
import { imageUrl } from '../lib/api';
import { useShop } from '../lib/store';
import { money } from '../lib/format';
import {useFavorites} from '../lib/favorites';

export const SearchIcon = () => <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>;
const BoltIcon = () => <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.2 2 4.5 13.4h6.3L9.9 22l8.6-11.4h-6.3z" /></svg>;
export const CartIcon = () => <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="9" cy="20" r="1.4" /><circle cx="18" cy="20" r="1.4" /><path d="M2.5 3.5h3l2.4 11.2a1.6 1.6 0 0 0 1.6 1.3h8.2a1.6 1.6 0 0 0 1.6-1.2L21 8H6.6" /></svg>;
export const ThemeIcon = ({ dark }) => dark
  ? <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2" /><path d="M12 2v2.2M12 19.8V22M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2 12h2.2M19.8 12H22M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6" /></svg>
  : <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11Z" /></svg>;

const initials = (name) => String(name || '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

export function Photo({ product, id, width = 500, alt }) {
  const [broken, setBroken] = useState(false);
  const pic = id || product?.images?.[0];
  return (
    <div className="photo">
      {pic && !broken
        ? <img src={imageUrl(pic, width)} alt={alt ?? product?.name ?? ''} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
        : <div className="ph" aria-hidden="true">{initials(product?.name)}</div>}
    </div>
  );
}

export function StockBadge({ p }) {
  if (!p.in_stock) return <span className="badge badge-bad">Out of stock</span>;
  if (p.low_stock) return <span className="badge badge-warn">Few left</span>;
  return <span className="badge badge-ok">In stock</span>;
}

/** Five stars filled to the rating, rounded to the nearest half. */
export function Stars({ rating, size = 14 }) {
  const value = Math.round(Number(rating || 0) * 2) / 2;
  return <span className="stars" style={{ '--star-size': `${size}px`, '--star-fill': `${(value / 5) * 100}%` }} role="img" aria-label={`${value} out of 5 stars`} />;
}

export function RatingLine({ p }) {
  if (!p.reviews) return null;
  return <span className="pcard-rating"><Stars rating={p.rating} /> <small>{Number(p.rating).toFixed(1)} ({p.reviews})</small></span>;
}

export function CompareButton({ p, className = '' }) {
  const on = useCompare((s) => s.ids.includes(p.id));
  const toggle = useCompare((s) => s.toggle);
  const toast = useShop((s) => s.toast);
  return <button type="button" className={`compare-toggle ${className}`} aria-pressed={on} title={on ? 'Remove from compare' : 'Add to compare'} onClick={() => {
    const problem = toggle(p.id);
    if (problem) toast(problem, 'err');
  }}><span aria-hidden="true">{on ? '✓' : '+'}</span> {on ? 'Added to compare' : 'Compare'}<span className="sr-only">: {p.name}</span></button>;
}

/** Up to `limit` "Name: value" lines from the product's specifications, for cards and the product page. */
export function keyFeatures(p, attributes = [], limit = 4) {
  if (Array.isArray(p.features) && p.features.length) return p.features.slice(0, limit).map((line) => {
    const at = line.indexOf(':');
    return at > 0 && at < 40 ? [line.slice(0, at).trim(), line.slice(at + 1).trim()] : ['', line];
  });
  return productSpecs(p, attributes).sort(([x], [y]) => filterRank(x) - filterRank(y)).slice(0, limit).map(([name, values]) => [name, values.join(', ')]);
}

export function ProductCard({ p, brand, currency }) {
  const add = useShop((s) => s.add);
  const navigate = useNavigate();
  const inCart = useShop((s) => s.cart.find((line) => line.product_id === p.id)?.qty || 0);
  const attributes = useShop((s) => s.catalog.attributes);
  const liked=useFavorites(s=>s.ids.includes(p.id));
  const toggle=useFavorites(s=>s.toggle);
  const off = saving(p);
  const features = keyFeatures(p, attributes);
  return (
    <article className={`pcard${p.in_stock ? '' : ' pcard-out'}`}>
      {off && <span className="pcard-save" title={`Save ${money(off.amount, currency)}`}><b>-{off.percent}%</b><span className="sr-only">, save {money(off.amount, currency)}</span></span>}
      <button type="button" className={`favorite-btn ${liked?'liked':''}`} onClick={()=>toggle(p.id)} aria-label={liked?'Remove from wishlist':'Add to wishlist'} aria-pressed={liked}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.3-9.4C1.4 7.6 3.8 4 7.4 4c2 0 3.5 1.1 4.6 2.7C13.1 5.1 14.6 4 16.6 4c3.6 0 6 3.6 4.7 7.1-1.8 4.8-9.3 9.4-9.3 9.4z" fill={liked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
      </button>
      <Link to={`/p/${p.id}`} aria-label={p.name}>
        <div className="pcard-media">
          <Photo product={p} width={400} />
          {!p.in_stock && <span className="pcard-flag">Out of stock</span>}
        </div>
        <div className="pcard-body">
          {brand && <span className="pcard-brand">{brand}</span>}
          <span className="pcard-name">{p.name}</span>
          {features.length > 0 && <ul className="pcard-features">{features.map(([name, value], i) => <li key={i}>{name && <span>{name}</span>} {value}</li>)}</ul>}
          <RatingLine p={p} />
        </div>
      </Link>
      <div className="pcard-foot">
        <div className="pcard-pricing">
          <span className="price">{money(p.price, currency)}{p.decimal ? <small className="muted"> / {p.unit}</small> : null}</span>
          {isOffer(p) && <s className="retail-previous-price">{money(p.compare_at_price, currency)}</s>}
          {off && <small className="pcard-saving">Save {money(off.amount, currency)}</small>}
        </div>
        <div className="pcard-actions">
          {p.in_stock
            ? <button type="button" className="btn btn-primary pcard-buy" onClick={() => { add(p, 1); navigate('/checkout'); }} aria-label={`Buy ${p.name} now`}><BoltIcon /> <span>Buy now</span></button>
            : <span className="pcard-soldout"><StockBadge p={p} /></span>}
          {p.in_stock && <button type="button" className="pcard-cart" data-in={inCart > 0} onClick={() => add(p, 1)} aria-label={`Add ${p.name} to cart${inCart ? `, ${inCart} in cart` : ''}`} title={inCart ? `${inCart} in cart — add one more` : 'Add to cart'}>
            <CartIcon />{inCart > 0 && <span key={inCart} className="pcard-cart-count" aria-hidden="true">{inCart > 99 ? '99+' : inCart}</span>}</button>}
          <CompareButton p={p} className="pcard-compare" />
        </div>
      </div>
    </article>
  );
}

export function Stepper({ value, onChange, min = 1, max = 50, step = 1, small, label = 'Quantity' }) {
  const set = (v) => onChange(Math.min(max, Math.max(min, Math.round(v * 100) / 100)));
  return (
    <span className={`stepper ${small ? 'sm' : ''}`}>
      <button type="button" onClick={() => set(value - step)} disabled={value <= min} aria-label={`Less ${label}`}>−</button>
      <input type="number" inputMode="decimal" value={value} min={min} max={max} step={step} aria-label={label}
        onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v > 0) set(v); }} onWheel={(e) => e.currentTarget.blur()} />
      <button type="button" onClick={() => set(value + step)} disabled={value >= max} aria-label={`More ${label}`}>+</button>
    </span>
  );
}

export const Empty = ({ title, children }) => <div className="empty"><b>{title}</b>{children}</div>;
export const Spinner = ({ label = 'Loading' }) => <div className="empty"><span className="spin" aria-hidden="true" /><span>{label}…</span></div>;
