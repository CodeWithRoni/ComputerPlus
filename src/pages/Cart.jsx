import { Link, useNavigate } from 'react-router-dom';
import { useShop, cartLines } from '../lib/store';
import { money } from '../lib/format';
import { Photo, Stepper, Empty, CartIcon } from '../components/ui';
import { isOffer, saving } from '../lib/pcBuilder';
import PromoBox, { useQuote } from '../components/PromoBox';

// Products that go well with what is in the cart: same department but another kind of item first
// (a mouse for a keyboard), then the same kind, the same brand and current offers.
function suggestionsFor(lines, products) {
  const inCart = new Set(lines.map((l) => l.product_id));
  const items = lines.map((l) => l.product).filter(Boolean);
  if (!items.length) return [];
  return products.filter((p) => p.in_stock && !inCart.has(p.id)).map((p) => {
    let score = 0;
    for (const item of items) {
      if (p.group_id && p.group_id === item.group_id) score += p.category_id && p.category_id !== item.category_id ? 6 : 3;
      if (p.brand_id && p.brand_id === item.brand_id) score += 2;
    }
    if (isOffer(p)) score += 1.5;
    score += Math.min(Number(p.reviews || 0), 10) / 10;
    return [score, p];
  }).sort((a, b) => b[0] - a[0]).slice(0, 6).map(([, p]) => p); // when few match, offers and popular items fill the rest
}

function CartSuggestions({ lines, catalog }) {
  const add = useShop((s) => s.add);
  const { shop, products } = catalog;
  const list = suggestionsFor(lines, products);
  if (!list.length) return null;
  return <section className="cart-suggest" aria-labelledby="cart-suggest-title">
    <h2 id="cart-suggest-title">You may also like</h2>
    <p>People often buy these with the products in your cart.</p>
    <ul>{list.map((p) => {
      const off = saving(p);
      return <li key={p.id}>
        <Link to={`/p/${p.id}`} className="cart-suggest-photo" tabIndex={-1} aria-hidden="true"><Photo product={p} width={200} alt="" />{off && <span>-{off.percent}%</span>}</Link>
        <div className="cart-suggest-body">
          <Link to={`/p/${p.id}`} className="cart-suggest-name">{p.name}</Link>
          <div className="cart-suggest-price"><b>{money(p.price, shop.currency)}</b>{isOffer(p) && <s>{money(p.compare_at_price, shop.currency)}</s>}</div>
          <button type="button" className="btn cart-suggest-add" onClick={() => add(p, 1)} aria-label={`Add ${p.name} to cart`}><CartIcon /> Add to cart</button>
        </div>
      </li>;
    })}</ul>
  </section>;
}

export default function Cart() {
  const { catalog, cart, setQty, remove, clearCart } = useShop();
  const navigate = useNavigate();
  const { shop } = catalog;
  const lines = cartLines(cart, catalog);
  const ok = lines.filter((l) => l.product && l.product.in_stock);
  const subtotal = ok.reduce((s, l) => s + l.qty * l.product.price, 0);
  const blocked = lines.some((l) => !l.product || !l.product.in_stock);
  const quote = useQuote(ok.map((l) => ({ product_id: l.product_id, qty: l.qty })), 'inside');
  const discount = quote.priced?.discount || 0;
  if (!lines.length) return <Empty title="Your cart is empty"><Link className="btn btn-primary" to="/products">Start shopping</Link></Empty>;
  return (
    <>
      <div className="page-title cart-title"><h1>Cart <small>{lines.length} item{lines.length === 1 ? '' : 's'}</small></h1>
        <div className="cart-title-actions">
          <button type="button" className="btn cart-clear" onClick={() => { if (window.confirm('Remove all products from your cart?')) clearCart(); }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
            Clear cart</button>
          <Link className="link" to="/products">Continue shopping</Link>
        </div></div>
      <div className="two-col">
        <div className="cart-main">
        <div className="card">
          {lines.map((l) => {
            const p = l.product;
            return (
              <div className="cline" key={l.product_id}>
                <Photo product={p || { name: '?' }} width={200} />
                <div>
                  {p ? <Link className="cline-name" to={`/p/${p.id}`}>{p.name}</Link> : <b>No longer available</b>}
                  {p && <div className="cline-meta">{money(p.price, shop.currency)}{p.decimal ? ` / ${p.unit}` : ''}</div>}
                  {(!p || !p.in_stock) && <div className="warnline">{p ? 'Out of stock — remove it to order' : 'Remove this item to order'}</div>}
                </div>
                <div className="cline-right">
                  {p && p.in_stock ? <Stepper small value={l.qty} min={p.decimal ? 0.5 : 1} step={p.decimal ? 0.5 : 1} max={p.decimal ? 1000 : 50} onChange={(v) => setQty(l.product_id, v)} label={`Quantity of ${p.name}`} /> : <span />}
                  <span><b>{p ? money(l.qty * p.price, shop.currency) : ''}</b> <button type="button" className="link" onClick={() => remove(l.product_id)} aria-label={`Remove ${p ? p.name : 'item'}`}>Remove</button></span>
                </div>
              </div>
            );
          })}
        </div>
        <CartSuggestions lines={lines} catalog={catalog} />
        </div>
        <aside className="card summary">
          <h2>Order summary</h2>
          <div className="sum-row"><span>Items ({ok.length})</span><b>{money(subtotal, shop.currency)}</b></div>
          <div className="sum-row muted"><span>Delivery</span><span>from {money(shop.delivery.inside, shop.currency)}</span></div>
          {discount > 0 && <div className="sum-row promo-discount"><span>Promo {quote.coupon}</span><b>−{money(discount, shop.currency)}</b></div>}
          <div className="sum-row total"><span>Total</span><span>{money(subtotal - discount, shop.currency)}+</span></div>
          <PromoBox quote={quote} currency={shop.currency} />
          <button type="button" className="btn btn-primary btn-lg btn-block" disabled={blocked || !ok.length} onClick={() => navigate('/checkout')}>Checkout</button>
          {blocked && <small className="muted">Remove the items that are not available to continue.</small>}
          <small className="muted">Prices and stock are checked again when you place the order.</small>
        </aside>
      </div>
    </>
  );
}
