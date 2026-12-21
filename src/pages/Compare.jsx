import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useShop } from '../lib/store';
import { COMPARE_LIMIT, productSpecs, useCompare } from '../lib/compare';
import { money } from '../lib/format';
import { isOffer } from '../lib/pcBuilder';
import { Empty, Photo, Stars, StockBadge } from '../components/ui';

function AddProduct({ products, chosen, brandName }) {
  const [q, setQ] = useState('');
  const toggle = useCompare((s) => s.toggle);
  const toast = useShop((s) => s.toast);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  // Suggest products from the same category as the first one, then anything that matches the search.
  const first = chosen[0];
  const matches = words.length ? products.filter((p) => !chosen.some((c) => c.id === p.id)
    && words.every((w) => [p.name, p.sku, brandName[p.brand_id]].join(' ').toLowerCase().includes(w)))
    .sort((a, b) => Number(b.category_id === first?.category_id) - Number(a.category_id === first?.category_id)).slice(0, 6) : [];
  return <div className="compare-add">
    <label className="field"><span>Add a product</span>
      <input type="search" value={q} onChange={(event) => setQ(event.target.value)} placeholder="Search by name or model" />
    </label>
    {words.length > 0 && <ul className="compare-suggestions">
      {matches.length ? matches.map((p) => <li key={p.id}><button type="button" onClick={() => {
        const problem = toggle(p.id);
        if (problem) toast(problem, 'err'); else setQ('');
      }}><Photo product={p} width={80} alt="" /><span>{p.name}</span></button></li>) : <li className="muted">No matching products.</li>}
    </ul>}
  </div>;
}

export default function Compare() {
  const { shop, products, groups, brands, attributes = [] } = useShop((s) => s.catalog);
  const add = useShop((s) => s.add);
  const { ids, remove, clear } = useCompare();
  const [differences, setDifferences] = useState(false);
  const chosen = ids.map((id) => products.find((p) => p.id === id)).filter(Boolean);
  const brandName = useMemo(() => Object.fromEntries(brands.map((b) => [b.id, b.name])), [brands]);
  const categoryName = (p) => {
    const group = groups.find((g) => g.id === p.group_id);
    return group?.categories.find((c) => c.id === p.category_id)?.name || group?.name || '';
  };

  if (!chosen.length) return <>
    <nav className="crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link> <span aria-hidden="true">/</span> Compare</nav>
    <Empty title="No products to compare yet">
      <p className="muted">Choose “Compare” on up to {COMPARE_LIMIT} products to see their prices and specifications side by side.</p>
      <Link className="btn btn-primary" to="/products">Browse products</Link>
    </Empty>
  </>;

  const specs = chosen.map((p) => Object.fromEntries(productSpecs(p, attributes).map(([name, values]) => [name, values.join(', ')])));
  const specNames = attributes.map((a) => a.name).filter((name) => specs.some((row) => row[name]));
  const rows = [
    ['Price', (p) => <span className="price">{money(p.price, shop.currency)}{isOffer(p) && <s className="retail-previous-price"> {money(p.compare_at_price, shop.currency)}</s>}</span>, (p) => p.price],
    ['Rating', (p) => p.reviews ? <span className="pcard-rating"><Stars rating={p.rating} /> <small>{Number(p.rating).toFixed(1)} ({p.reviews})</small></span> : <span className="muted">No reviews</span>, (p) => p.rating],
    ['Brand', (p) => brandName[p.brand_id] || '–', (p) => p.brand_id],
    ['Model', (p) => p.sku || '–', (p) => p.sku],
    ['Category', (p) => categoryName(p) || '–', categoryName],
    ['Availability', (p) => <StockBadge p={p} />, (p) => p.in_stock],
    ...specNames.map((name) => [name, (p, i) => specs[i][name] || '–', (p, i) => specs[i][name] || '']),
  ];
  const shown = differences ? rows.filter(([, , key]) => new Set(chosen.map((p, i) => String(key(p, i)))).size > 1) : rows;

  return <div className="compare-page">
    <nav className="crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link> <span aria-hidden="true">/</span> Compare</nav>
    <header className="page-title">
      <h1>Compare products</h1>
      <div className="compare-controls">
        {chosen.length > 1 && <label className="check"><input type="checkbox" checked={differences} onChange={(event) => setDifferences(event.target.checked)} /> Show only differences</label>}
        <button type="button" className="btn" onClick={clear}>Clear all</button>
      </div>
    </header>
    {chosen.length < COMPARE_LIMIT && <AddProduct products={products} chosen={chosen} brandName={brandName} />}
    <div className="compare-scroll" tabIndex={0} role="region" aria-label="Product comparison table">
      <table className="compare-table" style={{ '--compare-columns': chosen.length }}>
        <thead><tr><td />{chosen.map((p) => <th key={p.id} scope="col">
          <button type="button" className="compare-remove" onClick={() => remove(p.id)} aria-label={`Remove ${p.name} from compare`}>×</button>
          <Link to={`/p/${p.id}`}><Photo product={p} width={300} alt="" /><span>{p.name}</span></Link>
        </th>)}</tr></thead>
        <tbody>
          {shown.map(([label, cell]) => <tr key={label}><th scope="row">{label}</th>{chosen.map((p, i) => <td key={p.id}>{cell(p, i)}</td>)}</tr>)}
          {differences && shown.length === 0 && <tr><td colSpan={chosen.length + 1} className="muted">These products have the same details.</td></tr>}
          <tr><td />{chosen.map((p) => <td key={p.id}><button type="button" className="btn btn-primary" disabled={!p.in_stock} onClick={() => add(p, 1)}>Add to cart<span className="sr-only">: {p.name}</span></button></td>)}</tr>
        </tbody>
      </table>
    </div>
    {specNames.length === 0 && <p className="muted compare-note">Specifications appear here when products are tagged with filters such as RAM or screen size in the admin panel.</p>}
  </div>;
}
