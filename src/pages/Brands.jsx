import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useShop } from '../lib/store';
import { Empty } from '../components/ui';

export default function Brands() {
  const { products, brands } = useShop((s) => s.catalog);
  const [q, setQ] = useState('');
  const counts = useMemo(() => {
    const result = new Map();
    for (const p of products) if (p.brand_id) result.set(p.brand_id, (result.get(p.brand_id) || 0) + 1);
    return result;
  }, [products]);
  // Brands with products come first; the rest are still listed so shoppers can see what the shop carries.
  const sorted = [...brands].sort((a, b) => a.name.localeCompare(b.name));
  const visible = sorted.filter((b) => b.name.toLowerCase().includes(q.trim().toLowerCase()));
  const letters = [...new Set(visible.map((b) => (/[a-z]/i.test(b.name[0]) ? b.name[0].toUpperCase() : '#')))];

  return <div className="brands-page">
    <nav className="crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link> <span aria-hidden="true">/</span> Brands</nav>
    <header className="page-title">
      <h1>All brands</h1>
      <input className="brands-search" type="search" value={q} onChange={(event) => setQ(event.target.value)} placeholder="Find a brand" aria-label="Find a brand" />
    </header>
    {letters.length > 1 && <nav className="brand-letters" aria-label="Jump to letter">{letters.map((letter) => <a key={letter} href={`#brands-${letter}`}
      onClick={(event) => { event.preventDefault(); document.getElementById(`brands-${letter}`)?.scrollIntoView({ behavior: 'smooth' }); }}>{letter}</a>)}</nav>}
    {visible.length ? letters.map((letter) => <section key={letter} className="brand-group" aria-labelledby={`brands-${letter}`}>
      <h2 id={`brands-${letter}`}>{letter}</h2>
      <ul className="brand-grid">
        {visible.filter((b) => (/[a-z]/i.test(b.name[0]) ? b.name[0].toUpperCase() : '#') === letter).map((b) => {
          const count = counts.get(b.id) || 0;
          return <li key={b.id}><Link to={`/products?b=${encodeURIComponent(b.id)}`} data-empty={count === 0}>
            {b.logo && <img className="brand-tile-logo" src={b.logo} alt="" loading="lazy" />}
            <strong>{b.name}</strong><small>{count ? `${count} product${count === 1 ? '' : 's'}` : 'Coming soon'}</small>
          </Link></li>;
        })}
      </ul>
    </section>) : <Empty title="No brands found" />}
  </div>;
}
