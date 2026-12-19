import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useShop } from '../lib/store';
import { money } from '../lib/format';
import { isOffer } from '../lib/pcBuilder';
import { ProductCard, Empty } from '../components/ui';

const SORTS = [['new', 'Newest'], ['low', 'Price: low to high'], ['high', 'Price: high to low'], ['name', 'Name']];

export default function Products() {
  const { shop, products, groups, brands } = useShop((s) => s.catalog);
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState(false);
  const q = params.get('q') || '', g = params.get('g') || '', c = params.get('c') || '', b = params.get('b') || '';
  const offers = params.get('offer') === '1', inStock = params.get('stock') === '1', sort = params.get('sort') || 'new';
  const minPrice = params.get('min') || '', maxPrice = params.get('max') || '';
  const set = (patch) => { const n = new URLSearchParams(params); Object.entries(patch).forEach(([k, v]) => (v ? n.set(k, v) : n.delete(k))); setParams(n, { replace: true }); setOpen(false); };

  const brandName = useMemo(() => Object.fromEntries(brands.map((x) => [x.id, x.name])), [brands]);
  const catName = useMemo(() => Object.fromEntries(groups.flatMap((x) => [[x.id, x.name], ...x.categories.map((y) => [y.id, y.name])])), [groups]);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = useMemo(() => products.filter((p) => {
    if (g && p.group_id !== g) return false;
    if (c && p.category_id !== c) return false;
    if (b && p.brand_id !== b) return false;
    if (inStock && !p.in_stock) return false;
    if (offers && !isOffer(p)) return false;
    if (minPrice !== '' && Number(p.price) < Number(minPrice)) return false;
    if (maxPrice !== '' && Number(p.price) > Number(maxPrice)) return false;
    if (!words.length) return true;
    const hay = [p.name, p.sku, brandName[p.brand_id], catName[p.group_id], catName[p.category_id], p.description].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  }).sort((x, y) => sort === 'low' ? x.price - y.price : sort === 'high' ? y.price - x.price : sort === 'name' ? x.name.localeCompare(y.name) : (x.created_at < y.created_at ? 1 : -1)),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [products, g, c, b, inStock, offers, sort, q, minPrice, maxPrice, brandName, catName]);
  const count = (pred) => products.filter(pred).length;
  const group = groups.find((x) => x.id === g);
  const groupProducts = products.filter((p) => p.group_id === g);
  const prices = groupProducts.map((p) => Number(p.price));
  const groupBrands = new Set(products.filter((p) => (!g || p.group_id === g) && (!c || p.category_id === c)).map((p) => p.brand_id));
  const visibleBrands = brands.filter((brand) => groupBrands.has(brand.id));
  const title = q ? `Results for “${q}”` : catName[c] || catName[g] || brandName[b] || c || g || b || (offers ? 'Offers' : inStock ? 'In-stock products' : 'All products');

  return (
    <>
      <nav className="crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link> <span aria-hidden="true">/</span> <Link to="/products">Catalog</Link></nav>
      <header className={group ? 'catalog-group-intro' : 'page-title'}>
        <h1>{title}</h1>
        {group ? <>
          <p>{prices.length ? <>Browse {group.name} at {shop.name}. Prices range from {money(Math.min(...prices), shop.currency)} to {money(Math.max(...prices), shop.currency)}.</> : <>Browse {group.name} at {shop.name}.</>}</p>
          {group.categories.length > 0 && <nav className="chips" aria-label={`${group.name} categories`}>
            <button type="button" className={`chip ${!c ? 'on' : ''}`} onClick={() => set({ c: '', b: '' })}>All {group.name}</button>
            {group.categories.map((y) => <button key={y.id} type="button" className={`chip ${c === y.id ? 'on' : ''}`} onClick={() => set({ c: y.id, b: '' })}>{y.name}</button>)}
          </nav>}
        </> : <span className="muted">{list.length} product{list.length === 1 ? '' : 's'}</span>}
      </header>
      <div className="shop-layout">
        <aside id="catalog-filters" className={`filters ${open ? 'open' : ''}`} aria-label="Filters">
          <div className="card">
            <h3>Groups</h3>
            <div className="filter-list">
              <button type="button" className={!g ? 'on' : ''} onClick={() => set({ g: '', c: '', b: '' })}>All <small>{products.length}</small></button>
              {groups.map((x) => (
                <div key={x.id}>
                  <button type="button" className={g === x.id && !c ? 'on' : ''} onClick={() => set({ g: x.id, c: '', b: '' })}>{x.name} <small>{count((p) => p.group_id === x.id)}</small></button>
                  {g === x.id && x.categories.map((y) => <button key={y.id} type="button" className={`sub ${c === y.id ? 'on' : ''}`} onClick={() => set({ g: x.id, c: y.id, b: '' })}>{y.name} <small>{count((p) => p.category_id === y.id)}</small></button>)}
                </div>
              ))}
            </div>
          </div>
          <div className="card"><h3>Price range (BDT)</h3><form className="price-range" onSubmit={e=>{e.preventDefault();const form=new FormData(e.currentTarget);set({min:form.get("min")||"",max:form.get("max")||""});}}><label>Minimum<input name="min" aria-label="Minimum price" type="number" min="0" defaultValue={minPrice} key={"min-"+minPrice} placeholder="0"/></label><label>Maximum<input name="max" aria-label="Maximum price" type="number" min="0" defaultValue={maxPrice} key={"max-"+maxPrice} placeholder="Any"/></label><button className="btn btn-primary" type="submit">Apply price</button></form>{(minPrice||maxPrice)&&<button className="clear-price" type="button" onClick={()=>set({min:"",max:""})}>Clear price range</button>}</div>
          {visibleBrands.length > 0 && <div className="card">
            <h3>Brands</h3>
            <div className="filter-list">
              <button type="button" className={!b ? 'on' : ''} onClick={() => set({ b: '' })}>All brands</button>
              {visibleBrands.map((x) => <button key={x.id} type="button" className={b === x.id ? 'on' : ''} onClick={() => set({ b: x.id })}>{x.name} <small>{count((p) => p.brand_id === x.id)}</small></button>)}
            </div>
          </div>}
        </aside>
        <section>
          <div className="toolbar">
            <strong>{list.length} {list.length === 1 ? 'product' : 'products'}</strong>
            <button type="button" className="btn filters-toggle" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="catalog-filters">{open ? 'Hide filters' : 'Filters'}{(g || b) ? ' •' : ''}</button>
            <label className="check"><input type="checkbox" checked={inStock} onChange={(e) => set({ stock: e.target.checked ? '1' : '' })} /> In stock only</label>
            <select value={sort} onChange={(e) => set({ sort: e.target.value === 'new' ? '' : e.target.value })} aria-label="Sort">{SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </div>
          {list.length ? <div className="grid retail-product-grid">{list.map((p) => <ProductCard key={p.id} p={p} brand={brandName[p.brand_id]} currency={shop.currency} />)}</div>
            : <Empty title={offers ? "No offers found" : "No products found"}><button type="button" className="btn" onClick={() => setParams(g ? { g } : {}, { replace: true })}>Clear search and filters</button></Empty>}
        </section>
      </div>
    </>
  );
}
