import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { imageUrl } from '../lib/api';
import { money } from '../lib/format';
import { isOffer } from '../lib/pcBuilder';
import { SearchIcon } from './ui';

const LIMIT = 6;

// Best matches first: name starting with the words, then name containing them, then model, brand,
// category and description.
function rank(products, q, brandName, catName) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const results = [];
  for (const p of products) {
    const name = String(p.name || '').toLowerCase();
    const brand = String(brandName[p.brand_id] || '').toLowerCase();
    const hay = [name, p.sku, brand, catName[p.group_id], catName[p.category_id], p.description].join(' ').toLowerCase();
    if (!words.every((word) => hay.includes(word))) continue;
    let score = 0;
    const phrase = words.join(' ');
    if (name.startsWith(phrase)) score += 60;
    else if (name.includes(phrase)) score += 40;
    score += words.filter((word) => name.includes(word)).length * 10;
    if (String(p.sku || '').toLowerCase().includes(phrase)) score += 25;
    if (brand && words.some((word) => brand.startsWith(word))) score += 8;
    if (p.in_stock) score += 5;
    results.push([score, p]);
  }
  return results.sort((a, b) => b[0] - a[0]).map(([, p]) => p);
}

function Highlight({ text, q }) {
  const words = q.trim().split(/\s+/).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!words.length) return text;
  const parts = String(text).split(new RegExp(`(${words.join('|')})`, 'ig'));
  return parts.map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part));
}

// The header search box: results appear under it while typing.
export default function LiveSearch({ q, setQ, search, onDone, inputRef, products = [], brands = [], groups = [], currency = 'BDT' }) {
  const navigate = useNavigate();
  const box = useRef(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const brandName = useMemo(() => Object.fromEntries(brands.map((b) => [b.id, b.name])), [brands]);
  const catName = useMemo(() => Object.fromEntries(groups.flatMap((g) => [[g.id, g.name], ...g.categories.map((c) => [c.id, c.name])])), [groups]);
  const term = q.trim();
  const matches = useMemo(() => (term ? rank(products, term, brandName, catName) : []), [products, term, brandName, catName]);
  const shown = matches.slice(0, LIMIT);
  const lower = term.toLowerCase();
  const brandHits = term ? brands.filter((b) => b.name.toLowerCase().includes(lower)).slice(0, 3) : [];
  const catHits = term ? groups.flatMap((g) => [{ id: g.id, name: g.name, to: `/products?g=${g.id}` },
    ...g.categories.map((c) => ({ id: `${g.id}/${c.id}`, name: c.name, parent: g.name, to: `/products?g=${g.id}&c=${c.id}` }))])
    .filter((c) => c.name.toLowerCase().includes(lower)).slice(0, 3) : [];
  const visible = open && term.length > 0;

  useEffect(() => { setActive(-1); }, [term]);
  useEffect(() => {
    if (!visible) return undefined;
    const away = (event) => { if (!box.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [visible]);

  const finish = () => { setOpen(false); onDone?.(); };
  const go = (to) => { finish(); navigate(to); };

  return <form ref={box} id="store-search" className="retail-search live-search" role="search" data-open={visible}
    onSubmit={(event) => {
      if (active >= 0 && shown[active]) { event.preventDefault(); go(`/p/${shown[active].id}`); return; }
      search(event); finish();
    }}>
    <input ref={inputRef} type="search" value={q} autoComplete="off" placeholder="Search products, brands or models" aria-label="Search products"
      role="combobox" aria-expanded={visible} aria-controls="live-search-results" aria-autocomplete="list"
      aria-activedescendant={active >= 0 ? `live-result-${active}` : undefined}
      onChange={(event) => { setQ(event.target.value); setOpen(true); }}
      onFocus={() => setOpen(true)}
      onKeyDown={(event) => {
        if (!visible || !shown.length) return;
        if (event.key === 'ArrowDown') { event.preventDefault(); setActive((i) => (i + 1) % shown.length); }
        if (event.key === 'ArrowUp') { event.preventDefault(); setActive((i) => (i <= 0 ? shown.length - 1 : i - 1)); }
        if (event.key === 'Escape') { event.stopPropagation(); setOpen(false); }
      }} />
    <button type="submit" aria-label="Submit product search"><SearchIcon /></button>

    {visible && <div className="live-results" id="live-search-results" role="listbox" aria-label="Search results">
      {(brandHits.length > 0 || catHits.length > 0) && <div className="live-chips">
        {catHits.map((c) => <Link key={c.id} to={c.to} onClick={finish}><span>Category</span>{c.name}{c.parent && <small> in {c.parent}</small>}</Link>)}
        {brandHits.map((b) => <Link key={b.id} to={`/products?b=${encodeURIComponent(b.id)}`} onClick={finish}><span>Brand</span>{b.name}</Link>)}
      </div>}
      {shown.length ? <ul>
        {shown.map((p, i) => {
          const pic = imageUrl(p.images?.[0]);
          return <li key={p.id} id={`live-result-${i}`} role="option" aria-selected={i === active}>
            <Link to={`/p/${p.id}`} onClick={finish} onPointerEnter={() => setActive(i)} data-active={i === active}>
              <span className="live-photo">{pic ? <img src={pic} alt="" loading="lazy" /> : <b>{p.name.slice(0, 2)}</b>}</span>
              <span className="live-text">
                <span className="live-name"><Highlight text={p.name} q={term} /></span>
                <span className="live-meta">{brandName[p.brand_id] && <>{brandName[p.brand_id]} · </>}{p.in_stock ? <em className="ok">In stock</em> : <em className="bad">Out of stock</em>}</span>
              </span>
              <span className="live-price">
                <b>{money(p.price, currency)}</b>
                {isOffer(p) && <s>{money(p.compare_at_price, currency)}</s>}
              </span>
            </Link>
          </li>;
        })}
      </ul> : <p className="live-empty">No products match “{term}”. Try another word or a model number.</p>}
      {matches.length > 0 && <button type="button" className="live-all" onClick={() => go(`/products?q=${encodeURIComponent(term)}`)}>
        See all {matches.length} result{matches.length === 1 ? '' : 's'} for “{term}” <span aria-hidden="true">→</span>
      </button>}
    </div>}
  </form>;
}
