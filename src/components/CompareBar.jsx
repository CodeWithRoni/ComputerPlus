import { Link, useLocation } from 'react-router-dom';
import { COMPARE_LIMIT, useCompare } from '../lib/compare';
import { Photo } from './ui';

/** A small bar at the bottom of the screen while products are picked for comparison. */
export default function CompareBar({ products = [] }) {
  const { pathname } = useLocation();
  const { ids, clear } = useCompare();
  const chosen = ids.map((id) => products.find((p) => p.id === id)).filter(Boolean);
  if (!chosen.length || pathname === '/compare' || pathname === '/checkout') return null;
  return <aside className="compare-bar" aria-label="Products to compare">
    <div className="compare-bar-items">
      {chosen.map((p) => <Photo key={p.id} product={p} width={80} alt={p.name} />)}
      <span><b>{chosen.length} of {COMPARE_LIMIT}</b> selected</span>
    </div>
    <button type="button" className="btn" onClick={clear}>Clear</button>
    <Link className="btn btn-primary" to="/compare">Compare now</Link>
  </aside>;
}
