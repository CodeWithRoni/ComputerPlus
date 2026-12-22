import { useEffect, useState } from 'react';
import { specSections } from '../lib/specGroups';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { useShop } from '../lib/store';
import { money, warrantyText } from '../lib/format';
import { isOffer } from '../lib/pcBuilder';
import { Photo, Stepper, Empty, Stars, CompareButton, keyFeatures } from '../components/ui';
import ProductFeedback from '../components/ProductFeedback';
import { productSpecs, filterRank } from '../lib/compare';
import { saving } from '../lib/pcBuilder';

export default function Product({ session }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { catalog, add } = useShop();
  const { shop, products, groups, brands, attributes = [] } = catalog;
  const p = products.find((x) => x.id === id);
  const [pic, setPic] = useState(0);
  const [n, setN] = useState(1);
  const title = p ? (p.seo?.title || `${p.name} Price in Bangladesh | ${shop.name}`) : '';
  useEffect(() => { if (title) document.title = title; }, [title]);
  if (!p) return <Empty title="This product is not available"><Link className="btn" to="/products">See all products</Link></Empty>;
  const brandRow = brands.find((b) => b.id === p.brand_id);
  const brand = brandRow?.name;
  const group = groups.find((g) => g.id === p.group_id), cat = group?.categories.find((c) => c.id === p.category_id);
  const images = (p.images || []).length ? p.images : [null];
  const details = [['Brand', brand], ['Model', p.sku], ['Category', cat?.name || group?.name], ['CPU socket', p.pc_specs?.socket], ['Memory type', p.pc_specs?.memory],
    ['Availability', p.in_stock ? 'In stock' : 'Out of stock']].filter(([, value]) => value);
  const sections = specSections(productSpecs(p, attributes).sort(([x], [y]) => filterRank(x) - filterRank(y)).map(([name, values]) => [name, values.join(', ')]),
    Array.isArray(p.specs) ? p.specs : [], p.warranty_days > 0 ? warrantyText(p.warranty_days) : '');
  const off = saving(p);
  const related = products.filter((x) => x.id !== p.id && x.in_stock && (x.category_id ? x.category_id === p.category_id : x.group_id === p.group_id)).slice(0, 6);
  const step = p.decimal ? 0.5 : 1;

  const features = keyFeatures(p, attributes, p.features?.length ? 12 : 6);
  const jump = (target) => (event) => { event.preventDefault(); document.getElementById(target)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

  return (
    <>
      <div className="crumbs"><Link to="/">Home</Link> › <Link to="/products">Products</Link>{group && <> › <Link to={`/products?g=${group.id}`}>{group.name}</Link></>}{cat && <> › <Link to={`/products?g=${group.id}&c=${cat.id}`}>{cat.name}</Link></>}</div>
      <div className="pdp">
        <div className="gallery">
          <Photo product={p} id={images[pic] || undefined} width={1000} alt={pic === 0 && p.seo?.image_alt ? p.seo.image_alt : `${p.name}${images.length > 1 ? ` — picture ${pic + 1}` : ''}`} />
          {images.length > 1 && <div className="thumbs">{images.map((img, i) => <button type="button" key={img} className={i === pic ? 'on' : ''} onClick={() => setPic(i)} aria-label={`Picture ${i + 1}`}><Photo product={p} id={img} width={160} alt="" /></button>)}</div>}
        </div>
        <div className="pdp-info">
          <h1>{p.name}</h1>
          <div className="pdp-chips">
            <span>Status: <b className={p.in_stock ? 'ok' : 'bad'}>{p.in_stock ? 'In stock' : 'Out of stock'}</b></span>
            {p.sku && <span>Product code: <b>{p.sku}</b></span>}
            {brand && <span className="pdp-brand">Brand: <Link to={`/products?b=${encodeURIComponent(p.brand_id)}`}>
              {brandRow.logo && <img src={brandRow.logo} alt="" loading="lazy" />}<b>{brand}</b></Link></span>}
          </div>
          {p.reviews > 0 && <a className="pdp-rating" href="#reviews" onClick={jump('reviews')}>
            <Stars rating={p.rating} size={16} /> {Number(p.rating).toFixed(1)} · {p.reviews} review{p.reviews === 1 ? '' : 's'}</a>}
          <div className="pdp-pricebox">
            <div className="pdp-pricebox-main">
              <span className="pdp-label">{off ? 'Special price' : 'Price'}</span>
              <strong className="pdp-price">{money(p.price, shop.currency)}{p.decimal ? <small> / {p.unit}</small> : null}</strong>
            </div>
            {isOffer(p) && <div className="pdp-pricebox-old">
              <span className="pdp-label">Regular price</span>
              <s>{money(p.compare_at_price, shop.currency)}</s>
            </div>}
            {off && <div className="pdp-pricebox-off"><b>-{off.percent}%</b><span>You save {money(off.amount, shop.currency)}</span></div>}
          </div>
          {features.length > 0 && <div className="pdp-features">
            <h2>Key features</h2>
            <ul>{features.map(([name, value], i) => <li key={i}>{name ? <><b>{name}:</b> {value}</> : value}</li>)}</ul>
            <a href="#specification" onClick={jump('specification')}>View full specification →</a>
          </div>}
          {p.warranty_days > 0 && <div className="facts"><span>{warrantyText(p.warranty_days)}</span></div>}
          {p.in_stock ? (
            <div className="buy">
              <Stepper value={n} onChange={setN} min={step} step={step} max={p.decimal ? 1000 : 50} label={`Quantity${p.decimal ? ` (${p.unit})` : ''}`} />
              <button type="button" className="btn btn-primary btn-lg" onClick={() => { add(p, n); navigate('/cart'); }}>Buy now</button>
              <button type="button" className="btn btn-lg" onClick={() => add(p, n)}>Add to cart</button>
            </div>
           ) : <p className="muted">Out of stock right now.{shop.phone ? <> Call <a href={`tel:${shop.phone}`}>{shop.phone}</a> to ask when it is back.</> : null}</p>}
          <div className="pdp-tools"><CompareButton p={p} /><Link to="/compare" className="link">Go to compare</Link></div>
          <div className="assure">
            {shop.cod && <div><b>Cash on delivery</b>Pay when you receive it</div>}
            {shop.bkash.enabled && <div><b>bKash</b>Pay before delivery</div>}
            <div><b>Delivery</b>{money(shop.delivery.inside, shop.currency)} {shop.delivery.inside_label}, {money(shop.delivery.outside, shop.currency)} elsewhere</div>
          </div>
        </div>
      </div>
      <nav className="pdp-tabs" aria-label="Product sections">
        <a href="#specification" onClick={jump('specification')}>Specification</a>
        <a href="#description" onClick={jump('description')}>Description</a>
        <a href="#reviews" onClick={jump('reviews')}>Reviews ({p.reviews || 0})</a>
      </nav>
      <div className="pdp-sections">
        <div className="pdp-main">
          <section id="specification" className="card pdp-section" aria-labelledby="spec-title">
            <h2 id="spec-title">Specification</h2>
            <table className="spec-table"><tbody>
              <tr className="spec-group"><th colSpan={2}>Basic information</th></tr>
              {details.map(([label, value]) => <tr key={label}><td>{label}</td><td>{value}</td></tr>)}
            </tbody>
            {sections.map(({ group: title, rows }) => <tbody key={title}>
              <tr className="spec-group"><th colSpan={2}>{title}</th></tr>
              {rows.map(({ name, value }) => <tr key={name}><td>{name}</td><td className="spec-value">{value}</td></tr>)}
            </tbody>)}
            </table>
          </section>
          <section id="description" className="card pdp-section" aria-labelledby="desc-title">
            <h2 id="desc-title">Description</h2>
            <h3 className="pdp-desc-name">{p.name}</h3>
            <div className="desc">{p.description || 'More product information will be available soon.'}</div>
          </section>
          <div id="reviews" />
          <ProductFeedback key={p.id} product={p} session={session} />
        </div>
        {related.length > 0 && <aside className="pdp-related" aria-label="Related products">
          <h2>Related products</h2>
          {related.map((x) => <Link key={x.id} to={`/p/${x.id}`} className="pdp-related-item">
            <Photo product={x} width={160} alt="" />
            <span><b>{x.name}</b><em>{money(x.price, shop.currency)}</em></span>
          </Link>)}
        </aside>}
      </div>
    </>
  );
}
