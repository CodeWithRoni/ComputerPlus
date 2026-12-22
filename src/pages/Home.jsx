import { Link } from 'react-router-dom';
import { useShop } from '../lib/store';
import { saving } from '../lib/pcBuilder';
import { fdatetime } from '../lib/format';
import { ProductCard, Empty } from '../components/ui';
import { RetailIcon, shopDepartments } from '../components/retail';
import FlashDeal, { activeFlashDeal } from '../components/FlashDeal';
import heroArt from '../assets/retail-hero.svg';
import { storePath } from '../lib/routes';
import HeroSlider from '../components/HeroSlider';

function ProductRow({ id, title, text, link, products, brandName, currency }) {
  return <section className="retail-section" aria-labelledby={id}>
    <div className="retail-section-heading">
      <h2 id={id}>{title}</h2>
      {text && <p>{text}</p>}
      {link && <Link to={link[0]} className="retail-section-link">{link[1]} <span aria-hidden="true">→</span></Link>}
    </div>
    <div className="grid retail-product-grid">
      {products.map((p) => <ProductCard key={p.id} p={p} brand={brandName[p.brand_id]} currency={currency} />)}
    </div>
  </section>;
}

export default function Home() {
  const { shop, products, groups, brands, settings, articles = [] } = useShop((s) => s.catalog);
  const brandName = Object.fromEntries(brands.map((brand) => [brand.id, brand.name]));
  const newest = [...products].sort((a, b) =>
    Number(b.in_stock) - Number(a.in_stock) ||
    String(b.created_at || '').localeCompare(String(a.created_at || ''))
  );
  const deal = activeFlashDeal(settings, products);
  const dealIds = new Set(deal?.items.map((p) => p.id));
  const offers = products.filter((p) => p.in_stock && saving(p) && !dealIds.has(p.id))
    .sort((a, b) => saving(b).percent - saving(a).percent).slice(0, 10);
  const topRated = products.filter((p) => p.in_stock && p.reviews > 0)
    .sort((a, b) => b.rating - a.rating || b.reviews - a.reviews).slice(0, 5);
  const counts = new Map();
  for (const p of products) if (p.brand_id) counts.set(p.brand_id, (counts.get(p.brand_id) || 0) + 1);
  const shopBrands = brands.filter((b) => counts.has(b.id)).sort((a, b) => counts.get(b.id) - counts.get(a.id)).slice(0, 12);
  const payments = [shop.cod && 'Cash on delivery', shop.bkash?.enabled && 'bKash'].filter(Boolean);
  const departments = shopDepartments(groups, !settings);
  const banner = settings || {};
  const buttonText = banner.banner_button || 'Shop all products';
  const bannerLink = banner.banner_link || '/products';
  const bannerPath = storePath(bannerLink);
  const slides = (banner.banner_slides || []).filter((slide) => slide.image);
  const buttonContent = <>{buttonText} <span aria-hidden="true">→</span></>;

  return (
    <div className="retail-home">
      <div className="retail-masthead">
        {slides.length > 0 ? <><h1 className="sr-only">{shop.name}</h1><HeroSlider slides={slides} /></> : <section className="retail-hero" aria-labelledby="home-title">
          <div className="retail-hero-copy">
            <span className="retail-kicker">LAPTOPS · PC PARTS · ACCESSORIES</span>
            <h1 id="home-title">{banner.banner_title || <>Build, upgrade<br className="desktop-break" /> and play<span>.</span></>}</h1>
            <p>{banner.banner_text || 'Laptops, desktop PCs, components, monitors and networking gear — with help choosing the right parts.'}</p>
            <div className="retail-hero-actions">
              {bannerPath ? <Link className="btn btn-primary" to={bannerPath}>{buttonContent}</Link>
                : <a className="btn btn-primary" href={bannerLink}>{buttonContent}</a>}
              <Link className="btn retail-hero-secondary" to="/pc-builder">Build a PC</Link>
            </div>
          </div>
          <img className={`retail-hero-art ${banner.banner_image ? "retail-custom-art" : ""}`} src={banner.banner_image || heroArt} alt="" fetchPriority="high" />
        </section>}

        <aside className="retail-shortcuts" aria-label="Shopping shortcuts">
          <Link className="retail-shortcut retail-shortcut-stock" to="/offers">
            <RetailIcon name="tag" />
            <div><strong>Latest offers</strong><span>{offers.length + (deal?.items.length || 0) ? 'Discounts on laptops and parts' : 'See current discounts'}</span></div>
            <span aria-hidden="true">↗︎</span>
          </Link>
          <Link className="retail-shortcut retail-shortcut-track" to="/pc-builder">
            <RetailIcon name="desktop" />
            <div><strong>PC Builder</strong><span>Pick parts with compatibility checks</span></div>
            <span aria-hidden="true">↗︎</span>
          </Link>
        </aside>
      </div>

      <section className="retail-services" aria-label="Shopping information">
        <div><RetailIcon name="truck" /><span><strong>Delivery options</strong><small>See rates at checkout</small></span></div>
        <div><RetailIcon name="wallet" /><span><strong>Payment options</strong><small>{payments.join(' · ') || 'See options at checkout'}</small></span></div>
        <Link to="/compare"><RetailIcon name="compare" /><span><strong>Compare products</strong><small>Specs side by side</small></span></Link>
        <Link to="/track"><RetailIcon name="box" /><span><strong>Track your order</strong><small>Check your order status</small></span></Link>
      </section>

      {deal && <FlashDeal deal={deal} brandName={brandName} currency={shop.currency} compact />}

      {departments.length > 0 && <section className="retail-section" aria-labelledby="department-title">
        <div className="retail-section-heading">
          <h2 id="department-title">Shop by category</h2>
          <p>Browse computers, components, peripherals and more.</p>
        </div>
        <nav className="retail-departments" aria-label="Shop by category">
          {departments.map(({ name, to, icon }) => (
            <Link key={to} to={to}>
              <span className="retail-department-icon"><RetailIcon name={icon} size={32} /></span>
              <span>{name}</span>
            </Link>
          ))}
        </nav>
      </section>}

      {offers.length > 0 && <ProductRow id="offers-title" title="Hot deals" text="The biggest savings in our catalog right now."
        link={['/offers', 'All offers']} products={offers} brandName={brandName} currency={shop.currency} />}

      {newest.length ? <ProductRow id="featured-title" title="New arrivals" text="The latest products in our catalog."
        link={['/products', 'View all products']} products={newest.slice(0, 10)} brandName={brandName} currency={shop.currency} />
        : <section className="retail-section" aria-labelledby="featured-title">
          <div className="retail-section-heading"><h2 id="featured-title">New arrivals</h2></div>
          <Empty title="Products are coming soon"><p className="muted">Check back for new arrivals.</p></Empty>
        </section>}

      {topRated.length > 0 && <ProductRow id="rated-title" title="Top rated by customers" text="Products our customers recommend."
        products={topRated} brandName={brandName} currency={shop.currency} />}

      {shopBrands.length > 0 && <section className="retail-section" aria-labelledby="brands-title">
        <div className="retail-section-heading">
          <h2 id="brands-title">Popular brands</h2>
          <Link to="/brands" className="retail-section-link">All brands <span aria-hidden="true">→</span></Link>
        </div>
        <ul className="home-brands">{shopBrands.map((b) => <li key={b.id}><Link to={`/products?b=${encodeURIComponent(b.id)}`} title={b.name}>
          {b.logo ? <img src={b.logo} alt={b.name} loading="lazy" /> : b.name}</Link></li>)}</ul>
      </section>}

      {articles.length > 0 && <section className="retail-section" aria-labelledby="articles-title">
        <div className="retail-section-heading">
          <h2 id="articles-title">Tech tips & guides</h2>
          <Link to="/blog" className="retail-section-link">All articles <span aria-hidden="true">→</span></Link>
        </div>
        <ul className="blog-list blog-list-home">{articles.map((a) => <li key={a.slug}>
          <Link to={`/content/articles/${a.slug}`}><RetailIcon name="article" /><time dateTime={a.updated_at}>{fdatetime(a.updated_at).replace(/,.*$/, '')}</time>
            <h3>{a.title}</h3><p>{a.excerpt}</p></Link>
        </li>)}</ul>
      </section>}
    </div>
  );
}
