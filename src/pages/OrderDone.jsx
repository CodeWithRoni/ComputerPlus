import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useShop } from '../lib/store';
import { money, qty as fqty } from '../lib/format';
import PayNow from '../components/PayNow';

export default function OrderDone() {
  const { no } = useParams();
  const [params] = useSearchParams();
  const shop = useShop((s) => s.catalog.shop);
  let o = null; try { o = JSON.parse(sessionStorage.getItem(`electronics_order_${no}`)); } catch { o = null; }
  // Set by the server when SSLCommerz sends the customer back: paid, failed or cancelled.
  const payment = params.get('payment');
  const online = payment || o?.payment === 'online';
  const unpaid = online && payment !== 'paid';
  const trackLink = `/track?no=${encodeURIComponent(no)}${o?.phone ? `&phone=${o.phone}` : ''}`;
  return (
    <div className="card okbox" style={{ maxWidth: 620, margin: '0 auto' }}>
      <div className={`tick${unpaid ? ' tick-wait' : ''}`} aria-hidden="true">{unpaid ? '!' : '✓'}</div>
      <h1>{payment === 'paid' ? 'Payment received. Thank you!' : unpaid ? 'Your order is saved, but not paid yet' : 'Thank you! Your order is placed.'}</h1>
      <div className="muted">Order number</div>
      <div className="order-no">{no}</div>
      {o && <div style={{ width: '100%', textAlign: 'left', display: 'grid', gap: 6 }}>
        {o.lines?.map((l, i) => <div className="sum-row" key={i}><span>{fqty(l.qty, l.unit)} × {l.name}</span><span>{money(l.total, shop.currency)}</span></div>)}
        <div className="sum-row"><span>Delivery</span><span>{money(o.delivery, shop.currency)}</span></div>
        <div className="sum-row total"><span>Total</span><span>{money(o.total, shop.currency)}</span></div>
      </div>}
      {unpaid ? <>
        <p className="muted" style={{ margin: 0 }}>
          {payment === 'cancelled' ? 'You cancelled the payment.' : 'The payment did not go through. No money was taken for this attempt.'} You can try again now.
          {shop.phone ? <> Need help? Call <a href={`tel:${shop.phone}`}>{shop.phone}</a>.</> : null}
        </p>
        {o?.phone ? <PayNow orderNo={no} phone={o.phone} label="Try the payment again" />
          : <Link className="btn btn-primary" to={trackLink}>Find the order to pay</Link>}
      </> : <p className="muted" style={{ margin: 0 }}>
        {payment === 'paid' ? 'We will call you soon to confirm the delivery.'
          : o?.payment === 'bkash' ? 'We will check your bKash payment and call you to confirm the delivery.'
          : 'We will call you soon to confirm. Pay in cash when the product arrives.'}
        {shop.phone ? <> Questions? Call <a href={`tel:${shop.phone}`}>{shop.phone}</a>.</> : null}
      </p>}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
        <Link className={unpaid ? 'btn' : 'btn btn-primary'} to={trackLink}>Track this order</Link>
        <Link className="btn" to="/products">Continue shopping</Link>
      </div>
    </div>
  );
}
