import { Link } from 'react-router-dom';
import { useShop } from '../lib/store';
import { saving } from '../lib/pcBuilder';
import { Empty, ProductCard } from '../components/ui';
import FlashDeal, { activeFlashDeal } from '../components/FlashDeal';

export default function Offers() {
  const { shop, products, brands, settings } = useShop((s) => s.catalog);
  const brandName = Object.fromEntries(brands.map((b) => [b.id, b.name]));
  const deal = activeFlashDeal(settings, products);
  const offers = products.filter((p) => saving(p))
    .sort((a, b) => Number(b.in_stock) - Number(a.in_stock) || saving(b).percent - saving(a).percent);

  return <div className="offers-page">
    <nav className="crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link> <span aria-hidden="true">/</span> Offers</nav>
    <header className="offers-hero">
      <span className="flash-kicker">Save more</span>
      <h1>Latest offers</h1>
      <p>Discounted laptops, components and accessories. Prices shown already include the discount.</p>
    </header>
    {deal && <FlashDeal deal={deal} brandName={brandName} currency={shop.currency} />}
    <section className="retail-section" aria-labelledby="all-offers-title">
      <div className="retail-section-heading"><h2 id="all-offers-title">All offers</h2><p>{offers.length} product{offers.length === 1 ? '' : 's'} on sale, biggest savings first.</p></div>
      {offers.length ? <div className="grid retail-product-grid">{offers.map((p) => <ProductCard key={p.id} p={p} brand={brandName[p.brand_id]} currency={shop.currency} />)}</div>
        : <Empty title="No offers right now"><p className="muted">Check back soon for new deals.</p><Link className="btn" to="/products">Browse all products</Link></Empty>}
    </section>
  </div>;
}
