import { useState } from 'react';
import { api } from '../lib/api';

/** How an order is being paid, in words for customers. */
export function paymentLabel(order) {
  if (order.payment === 'online') return {
    paid: 'Paid online', failed: 'Online payment not completed', cancelled: 'Online payment cancelled',
  }[order.payment_status] || 'Online payment pending';
  if (order.payment === 'bkash') return `bKash · ${order.payment_status === 'verified' ? 'Received' : order.payment_status === 'invalid' ? 'Not received, please call the shop' : 'Being checked'}`;
  return 'Cash on delivery';
}

export const needsPayment = (order) => order?.payment === 'online' && order.payment_status !== 'paid' && order.status !== 'cancelled';

/** Opens SSLCommerz's payment page for an unpaid online order. */
export async function startOnlinePayment(order_no, phone) {
  const { url } = await api('shop.payment.start', { order_no, phone });
  window.location.assign(url);
}

export default function PayNow({ orderNo, phone, label = 'Pay now' }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <div className="paynow">
    <button type="button" className="btn btn-primary btn-lg" disabled={busy} onClick={async () => {
      setBusy(true); setError('');
      try { await startOnlinePayment(orderNo, phone); } catch (e) { setError(e.message); setBusy(false); }
    }}>{busy ? 'Opening the payment page…' : label}</button>
    <small className="muted">Card, bKash, Nagad, Rocket or internet banking, through SSLCommerz.</small>
    {error && <small className="err" role="alert">{error}</small>}
  </div>;
}
