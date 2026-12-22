import AdminTaxonomy from './AdminTaxonomy';
import AdminRegistrationEmail from './AdminRegistrationEmail';
import { ProductAttributes } from './AdminAttributes';
import { useCallback, useEffect, useRef, useState } from 'react';
import { API_URL } from '../config';
import { useShop } from '../lib/store';
import { money, fdatetime } from '../lib/format';
import { paymentMethod, paymentState } from '../lib/adminLabels';
import { ImageField, StoreSettings } from './AdminStore';
import { imageSpecs } from '../lib/imageSpecs';
import AdminFooter from './AdminFooter';
import AdminNavigation, { adminPageGroup, adminPageTitles } from './AdminNavigation';
import AdminWorkspace from './AdminWorkspace';
import AdminMessaging from './AdminMessaging';
import AdminSslcommerz from './AdminSslcommerz';
import AdminCouriers from './AdminCouriers';
import AdminUtilities from './AdminUtilities';
import AdminOverview from './AdminOverview';
import { CommerceReports, InventoryEditor } from './AdminCommerce';
import { Customers, orderDate } from './AdminInsights';
import { LiveMonitoring, MediaLibrary, OrderDocuments, OrderPreview, PackingBatch } from './AdminOperations';
import { AdminFeedback, AdminFlashDeal } from './AdminFeedback';
import { pcSlots } from '../lib/pcBuilder';
import { brandIcon, brandLogo, brandName } from '../lib/brand';

const emptyProduct = { id: '', name: '', sku: '', description: '', price: 0, stock: 0, group_id: '', category_id: '', brand_id: '', image: '', gallery: [], seo: {}, unit: 'pcs', active: true };
const statuses = { new: 'New', confirmed: 'Confirmed', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled' };
const paths = {
  'nav-dashboard': 'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM3 8h18M8 17v-3m4 3v-5m4 5v-7',
  'nav-catalog': 'm12 3 9 4.5v9L12 21l-9-4.5v-9L12 3Zm0 18v-9m-9-4.5 9 4.5 9-4.5M7.5 5.3l9 4.5',
  'nav-orders': 'M3 5h11v12H3zM14 9h4l3 4v4h-2m-5 0h1M7 17h4m3-4h7M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm10 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  'nav-crm': 'M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m2-6a4 4 0 0 1 4 4v2M12.5 7.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0ZM16 4a3.5 3.5 0 0 1 0 7',
  'nav-marketing': 'M4 9h4l12-5v14l-12-5H4a2 2 0 0 1 0-4Zm4 0v4m-3 0 2 6h4l-2-5m11-5 2 1v2l-2 1',
  'nav-content': 'M5 3h11l4 4v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm10 0v5h5M8 12h8m-8 4h8m-8 2h4',
  'nav-financials': 'M3 4v16h18M7 15l5-5 4 2 5-6m-5 0h5v5',
  'nav-settings': 'M7 3v4m0 5v9m5-18v9m0 5v4m5-18v2m0 5v11M4 7h6v5H4zM9 12h6v5H9zm5-7h6v5h-6z',
  'nav-access': 'M12 22s7-3.5 7-10V5l-7-3-7 3v7c0 6.5 7 10 7 10Zm0-13a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm0 4v3',
  'nav-maintenance': 'M14.7 6.3a5 5 0 0 0-6.1 6.1l-4.9 4.9a2.1 2.1 0 1 0 3 3l4.9-4.9a5 5 0 0 0 6.1-6.1L15 12l-3-3 2.7-2.7ZM18 3v3m-1.5-1.5h3M21 15v4m-2-2h4',
  storefront: 'M4 10v10h16V10M3 10l2-6h14l2 6M3 10a3 3 0 0 0 5 2 3 3 0 0 0 4 0 3 3 0 0 0 4 0 3 3 0 0 0 5-2M9 20v-5h6v5',
  signout: 'M11 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5m-1-8h11m-4-4 4 4-4 4',
  chevron: 'm6 9 6 6 6-6',
  dashboard: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  box: 'm12 3 9 4.5v9L12 21l-9-4.5v-9L12 3Zm0 18v-9m-9-4.5 9 4.5 9-4.5M7.5 5.3l9 4.5',
  stock: 'M4 6h16M4 12h16M4 18h16M8 3v6m8 0v6m-8 0v6',
  orders: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6m-6 4h6',
  clock: 'M12 8v5l3 2m6-3a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  refresh: 'M20 7v5h-5M4 17v-5h5m-4-1a7 7 0 0 1 12-5l3 4M4 14l3 4a7 7 0 0 0 12-5',
  settings: 'M4 6h16M4 12h16M4 18h16M8 3v6m8 0v6m-8 0v6',
  user: 'M4 21v-2a8 8 0 0 1 16 0v2M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  reports: 'M4 3v17h16M8 17v-5m5 5V8m5 9V5',
  menu: 'M4 6h16M4 12h16M4 18h16',
  branches: 'M6 4h5v5H6zM14 15h5v5h-5zM6 15h5v5H6zM8.5 9v6m0-3h8v3',
  tag: 'M3 12V4h8l9 9-8 8-9-9zM7 8h.01',
  import: 'M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4',
  export: 'M12 15V3M8 7l4-4 4 4M4 16v4h16v-4',
  file: 'M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6',
  edit: 'M4 20h4L20 8l-4-4L4 16zM13 7l4 4',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7',
  external: 'M13 4h7v7m0-7-9 9m7 1v6H4V6h6',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5-2 5 5',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2Zm4 4a2 2 0 0 0 4 0',
  sidebar: 'M4 4h16v16H4zM9 4v16',
  plus: 'M12 5v14M5 12h14',
};

function Icon({ name, size = 20 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}

async function request(token, action, payload = {}) {
  if (!API_URL) throw Error('API endpoint not configured');
  const form = payload instanceof FormData;
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { ...(form ? {} : { 'Content-Type': 'application/json' }), ...(token && { Authorization: 'Bearer ' + token }) },
    body: form ? payload : JSON.stringify({ action, payload }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    const error = new Error(data.error || 'Request failed');
    error.status = res.status;
    throw error;
  }
  return data.data;
}

const sessionKey = `computerplus_admin_session:${API_URL}`;
// { access_token, refresh_token, expires_at (seconds) }. Older builds stored the bare access token.
function savedSession() {
  try {
    const value = sessionStorage.getItem(sessionKey) || '';
    if (!value) return null;
    if (!value.startsWith('{')) return { access_token: value };
    const session = JSON.parse(value);
    return session?.access_token ? session : null;
  } catch { return null; }
}
function saveSession(session) {
  try {
    if (session) sessionStorage.setItem(sessionKey, JSON.stringify(session));
    else sessionStorage.removeItem(sessionKey);
  } catch { /* Admin access still works in memory if storage is unavailable. */ }
}
const renewalMargin = 120; // seconds before expiry
const needsRenewal = (session) => Boolean(session?.refresh_token && session.expires_at
  && session.expires_at - renewalMargin <= Date.now() / 1000);
async function renewSession(session) {
  const next = await request('', 'admin.refresh_session', { refresh_token: session.refresh_token });
  saveSession(next);
  return next;
}

function dashboardData(token) {
  return Promise.all([
    request(token, 'admin.products'), request(token, 'admin.orders'), request(token, 'admin.store'), request(token, 'admin.dashboard'),
  ]);
}

function Brand() {
  return <div className="console-brand">
    <img className="console-brand-logo" src={brandLogo} alt={brandName} width="142" height="38" />
    <small>STORE ADMIN</small>
  </div>;
}

function Status({ value, label }) {
  return <span className={`console-status console-status-${value}`}>{label || statuses[value] || value}</span>;
}

const slugify = (text) => String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
const plainText = (text) => String(text || '').replace(/^#+\s*/gm, '').replace(/^[-*•]\s+/gm, '').replace(/\s+/g, ' ').trim();

function Counter({ value, ideal: [low, high], max }) {
  const n = value.length;
  const state = !n ? 'empty' : n > max ? 'bad' : n >= low && n <= high ? 'ok' : 'warn';
  return <small className={`console-counter console-counter-${state}`}>{n}/{high} characters{state === 'ok' ? ' · good length' : state === 'warn' ? (n < low ? ' · a little short' : ' · a little long') : ''}</small>;
}

// Search engine listing: what Google shows for this product, with simple checks that help it rank.
function ProductSeo({ product, onChange, shopName, attributeCount }) {
  const seo = product.seo || {};
  const set = (patch) => onChange('seo', { ...seo, ...patch });
  const autoTitle = `${product.name || 'Product name'} Price in Bangladesh | ${shopName}`;
  const autoDescription = plainText(product.description).slice(0, 155) || `Buy ${product.name || 'this product'} at the best price in Bangladesh from ${shopName}.`;
  const title = seo.title || autoTitle;
  const description = seo.description || autoDescription;
  const url = `${window.location.host}/p/${product.id || 'product-url'}`;
  const keyword = (seo.keyword || '').trim().toLowerCase();
  const has = (text) => keyword && String(text || '').toLowerCase().includes(keyword);
  const checks = [
    [title.length >= 30 && title.length <= 65, 'Title is 30–65 characters'],
    [description.length >= 110 && description.length <= 165, 'Meta description is 110–165 characters'],
    [Boolean(keyword), 'A focus keyword is set'],
    [has(title), 'The focus keyword is in the title'],
    [has(description), 'The focus keyword is in the meta description'],
    [has(product.id?.replace(/-/g, ' ')) || has(product.id), 'The focus keyword is in the URL'],
    [plainText(product.description).length >= 300, 'The product description has at least 300 characters'],
    [Boolean(product.image) && Boolean(seo.image_alt), 'The main image has alt text'],
    [attributeCount >= 3, 'At least 3 specifications are filled in'],
  ];
  const passed = checks.filter(([ok]) => ok).length;
  const score = Math.round((passed / checks.length) * 100);
  return <section className="editor-card editor-seo" aria-labelledby="seo-title">
    <div className="editor-card-head"><h3 id="seo-title">Search engine listing (SEO)</h3>
      <span className={`console-score console-score-${score >= 80 ? 'ok' : score >= 50 ? 'warn' : 'bad'}`}>SEO score {score}</span></div>
    <div className="seo-preview" aria-label="Google search preview">
      <small>{url}</small>
      <b>{title.length > 65 ? title.slice(0, 63) + '…' : title}</b>
      <p>{description.length > 165 ? description.slice(0, 163) + '…' : description}</p>
    </div>
    <label className="field"><span>SEO title</span>
      <input value={seo.title || ''} maxLength={70} placeholder={autoTitle} onChange={(e) => set({ title: e.target.value })} />
      <Counter value={seo.title || ''} ideal={[30, 60]} max={70} /></label>
    <label className="field"><span>Meta description</span>
      <textarea rows={3} value={seo.description || ''} maxLength={170} placeholder={autoDescription} onChange={(e) => set({ description: e.target.value })} />
      <Counter value={seo.description || ''} ideal={[110, 160]} max={170} /></label>
    <div className="editor-two">
      <label className="field"><span>Focus keyword</span>
        <input value={seo.keyword || ''} maxLength={60} placeholder="e.g. gaming laptop" onChange={(e) => set({ keyword: e.target.value })} />
        <small className="muted">The search words you want this product to be found by.</small></label>
      <label className="field"><span>Main image alt text</span>
        <input value={seo.image_alt || ''} maxLength={125} placeholder={product.name ? `${product.name} front view` : 'Describe the picture'} onChange={(e) => set({ image_alt: e.target.value })} />
        <small className="muted">Describes the picture for Google Images and screen readers.</small></label>
    </div>
    <details className="seo-checks">
      <summary>{passed} of {checks.length} checks passed</summary>
      <ul>{checks.map(([ok, label]) => <li key={label} className={ok ? 'ok' : ''}>{ok ? '✓' : '○'} {label}</li>)}</ul>
    </details>
    <small className="muted">Leave a box empty to use the automatic text shown in grey.</small>
  </section>;
}

function ProductEditor({ product, groups, brands, attributes = [], upload, existing, busy, error, onChange, onClose, onSave }) {
  const dialog = useRef(null);
  const [idTouched, setIdTouched] = useState(existing);
  const categories = groups.find(({ id }) => id === product.group_id)?.categories || [];
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  const price = Number(product.price) || 0;
  const regular = Number(product.compare_at_price) || 0;
  const off = regular > price && price > 0 ? Math.round((1 - price / regular) * 100) : 0;
  const field = (key, label, props = {}) => <label className="field"><span>{label}</span>
    <input value={product[key] ?? ''} onChange={(event) => onChange(key, event.target.value)} {...props} /></label>;

  return <dialog ref={dialog} className="console-dialog console-product-dialog console-sheet" aria-labelledby="editor-title" onCancel={(event) => {
    event.preventDefault();
    if (!busy) onClose();
  }}>
    <form className="console-sheet-form" onSubmit={(event) => { event.preventDefault(); onSave(); }}>
      <header className="console-sheet-head">
        <div><h2 id="editor-title">{existing ? 'Edit product' : 'Add product'}</h2><p>{product.name || 'New product'}</p></div>
        <div className="console-sheet-actions">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save product'}</button>
        </div>
      </header>
      <div className="console-sheet-body">
        {error && <p className="console-alert" role="alert">{error}</p>}
        <div className="editor-layout">
          <div className="editor-main">
            <section className="editor-card">
              <h3>Product details</h3>
              <label className="field"><span>Product name</span>
                <input required value={product.name ?? ''} placeholder="e.g. Lenovo LOQ 15 Gaming Laptop" onChange={(event) => {
                  onChange('name', event.target.value);
                  if (!existing && !idTouched) onChange('id', slugify(event.target.value));
                }} /></label>
              <label className="field"><span>Product URL</span>
                <div className="console-prefixed"><span>/p/</span><input required readOnly={existing} value={product.id ?? ''} pattern="[a-z0-9]+(-[a-z0-9]+)*" title="Small letters, numbers and dashes"
                  onChange={(event) => { setIdTouched(true); onChange('id', slugify(event.target.value)); }} /></div>
                <small className="muted">{existing ? 'The address of this product page. It cannot change after the product is created.' : 'Made from the name. Small letters, numbers and dashes.'}</small></label>
              <label className="field"><span>Description</span>
                <textarea rows={9} value={product.description || ''} placeholder={'Write what makes this product good.\n\n## Key features\n- 16GB RAM\n- 512GB SSD'} onChange={(event) => onChange('description', event.target.value)} />
                <small className="muted">A blank line starts a new paragraph, "## " a heading and "- " a bullet point. {plainText(product.description).length} characters.</small></label>
            </section>

            <section className="editor-card">
              <h3>Images</h3>
              <ImageField label="Main image" spec={imageSpecs.product} value={product.image} onChange={(value) => onChange('image', value)} upload={upload} busy={busy} />
              <div className="console-gallery">
                {(product.gallery || []).map((link, index) => <div key={index} className="console-gallery-row">
                  <ImageField label={`Picture ${index + 2}`} spec={imageSpecs.gallery} compact value={link} onChange={(value) => onChange('gallery', product.gallery.map((old, i) => i === index ? value : old))} upload={upload} busy={busy} />
                  <button type="button" className="btn btn-sm" onClick={() => onChange('gallery', product.gallery.filter((_, i) => i !== index))} aria-label={`Remove picture ${index + 2}`}>Remove</button>
                </div>)}
                {(product.gallery || []).length < 8 && <button type="button" className="btn btn-sm" onClick={() => onChange('gallery', [...(product.gallery || []), ''])}>+ Add another picture</button>}
              </div>
            </section>

            <ProductAttributes attributes={attributes} selected={product.attribute_value_ids || []} busy={busy} change={(ids) => onChange('attribute_value_ids', ids)} />

            <ProductSeo product={product} onChange={onChange} shopName={brandName} attributeCount={(product.attribute_value_ids || []).length} />
          </div>

          <aside className="editor-side">
            <section className="editor-card">
              <h3>Status</h3>
              <label className="console-toggle"><input type="checkbox" checked={!!product.active} onChange={(event) => onChange('active', event.target.checked)} />
                <span><b>{product.active ? 'Visible in the store' : 'Hidden'}</b><small>{product.active ? 'Customers can see and buy it.' : 'Only you can see it here.'}</small></span></label>
            </section>
            <section className="editor-card">
              <h3>Pricing</h3>
              {field('price', 'Price (BDT)', { type: 'number', min: 0, step: '0.01', required: true })}
              <label className="field"><span>Regular price (before discount)</span>
                <input type="number" min="0.01" step="0.01" value={product.compare_at_price ?? ''} placeholder="Optional" onChange={(event) => onChange('compare_at_price', event.target.value)} />
                <small className="muted">{off ? `Shows as ${off}% off and in Offers.` : 'Set it above the price to show a discount.'}</small></label>
            </section>
            <section className="editor-card">
              <h3>Inventory</h3>
              {field('sku', 'Model / SKU', { placeholder: 'e.g. 83GS00EXIN' })}
              {field('stock', 'Stock quantity', { type: 'number', min: 0, required: true })}
            </section>
            <section className="editor-card">
              <h3>Organisation</h3>
              <label className="field"><span>Category</span><select value={product.group_id || ''} onChange={(event) => onChange('group_id', event.target.value)}>
                <option value="">No category</option>{groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
              </select></label>
              <label className="field"><span>Subcategory</span><select disabled={!product.group_id} value={product.category_id || ''} onChange={(event) => onChange('category_id', event.target.value)}>
                <option value="">No subcategory</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
              </select></label>
              <label className="field"><span>Brand</span><select value={product.brand_id || ''} onChange={(event) => onChange('brand_id', event.target.value)}>
                <option value="">No brand</option>{brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
              </select></label>
            </section>
            <details className="editor-card editor-collapsible">
              <summary><h3>PC Builder</h3><small>Optional</small></summary>
              <label className="field"><span>Component type</span>
                <select value={product.pc_specs?.slot || ''} onChange={(event) => onChange('pc_specs', { ...product.pc_specs, slot: event.target.value })}>
                  <option value="">Auto from category</option><option value="none">Exclude from builder</option>
                  {pcSlots.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                </select></label>
              <label className="field"><span>CPU socket</span>
                <input maxLength={20} placeholder="AM5, LGA1700…" value={product.pc_specs?.socket || ''} onChange={(event) => onChange('pc_specs', { ...product.pc_specs, socket: event.target.value })} /></label>
              <label className="field"><span>Memory type</span>
                <select value={product.pc_specs?.memory || ''} onChange={(event) => onChange('pc_specs', { ...product.pc_specs, memory: event.target.value })}>
                  <option value="">Unspecified</option>{['DDR3', 'DDR4', 'DDR5'].map((type) => <option key={type}>{type}</option>)}
                </select></label>
              <label className="field"><span>Power draw (W)</span>
                <input type="number" min="0" max="3000" step="1" placeholder="Unspecified" value={product.pc_specs?.watts ?? ''} onChange={(event) => onChange('pc_specs', { ...product.pc_specs, watts: event.target.value === '' ? null : Number(event.target.value) })} /></label>
            </details>
          </aside>
        </div>
      </div>
    </form>
  </dialog>;
}

export default function Admin() {
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [session, setSession] = useState(savedSession);
  const token = session?.access_token || '';
  const [restoring, setRestoring] = useState(Boolean(token));
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    document.title = ready ? `${brandName} | Admin Dashboard` : `${brandName} | Admin Login`;
  }, [ready]);
  const [collapsed, setCollapsed] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [shipmentFilter, setShipmentFilter] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [preview, setPreview] = useState('');
  const [selectedProducts, setSelectedProducts] = useState([]);
  const [inventoryEdit, setInventoryEdit] = useState([]);
  // courier.* actions (booking parcels) live beside the commerce ones in the order drawer.
  const commerce = useCallback((action, payload) => request(token, (action.startsWith('courier.') ? 'admin.' : 'admin.commerce.') + action, payload), [token]);
  const adminCall = useCallback((action, payload) => request(token, action, payload), [token]);
  const [selectedOrders, setSelectedOrders] = useState([]);
  const [tab, setTab] = useState('overview');
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [store, setStore] = useState({ groups: [], brands: [], settings: {} });
  const [catalogFilter, setCatalogFilter] = useState('');
  const [stockFilter, setStockFilter] = useState('all');
  const [editor, setEditor] = useState(null);
  const [query, setQuery] = useState('');
  const [orderFilter, setOrderFilter] = useState('all');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [analytics, setAnalytics] = useState(null);
  const [lastSync, setLastSync] = useState(null);
  const refreshShop = useShop((state) => state.load);
  const shop = useShop((state) => state.catalog?.shop);

  const applyDashboard = useCallback(([nextProducts, nextOrders, nextStore, nextAnalytics]) => {
    setAnalytics(nextAnalytics);
    setProducts(nextProducts);
    setOrders(nextOrders);
    setStore(nextStore);
    setLastSync(new Date());
    setReady(true);
  }, []);
  const refresh = async (sessionToken = token) => applyDashboard(await dashboardData(sessionToken));

  useEffect(() => {
    if (!token || ready) return;
    let active = true;
    (async () => {
      const current = needsRenewal(session) ? await renewSession(session) : session;
      const data = await dashboardData(current.access_token);
      return [current, data];
    })().then(([current, data]) => {
      if (!active) return;
      if (current !== session) setSession(current);
      setRestoring(false);
      applyDashboard(data);
    }).catch((failure) => {
      if (!active) return;
      setRestoring(false);
      if (failure.status === 401) {
        saveSession(null);
        setSession(null);
        setError('Your session has expired. Sign in again.');
      } else {
        setError('Could not restore your session. Try again.');
      }
    });
    return () => { active = false; };
  }, [session, token, ready, restoreAttempt, applyDashboard]);

  // Admin access tokens last about an hour; renew shortly before expiry so admins stay signed in.
  const [renewAttempt, setRenewAttempt] = useState(0);
  useEffect(() => {
    if (!ready || !session?.refresh_token || !session.expires_at) return;
    let active = true;
    const delay = Math.max(0, (session.expires_at - renewalMargin) * 1000 - Date.now());
    const timer = setTimeout(() => {
      renewSession(session).then((next) => { if (active) setSession(next); }).catch((failure) => {
        if (!active) return;
        if (failure.status === 401) {
          lock();
          setError('Your session has expired. Sign in again.');
        } else setTimeout(() => active && setRenewAttempt((attempt) => attempt + 1), 30000);
      });
    }, Math.min(delay, 2147483647));
    return () => { active = false; clearTimeout(timer); };
  }, [ready, session, renewAttempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (action) => {
    setBusy(true);
    setError('');
    setNotice('');
    try { await action(); }
    catch (failure) {
      if (token && failure.status === 401) {
        lock();
        setError('Your session has expired. Sign in again.');
      } else setError(failure.message);
    }
    finally { setBusy(false); }
  };
  const signIn = () => {
    const credentials = { login, password };
    setPassword('');
    return run(async () => {
      const next = await request('', 'admin.sign_in', credentials);
      await refresh(next.access_token);
      saveSession(next);
      setSession(next);
    });
  };
  const save = () => run(async () => {
    const edit = editor.product;
    const product = { ...edit, id: edit.id.trim(), name: edit.name.trim(), price: Number(edit.price), stock: Number(edit.stock) };
    if (!product.id || !product.name) throw Error('Product ID and name required');
    if (!editor.existing && products.some((item) => item.id === product.id)) throw Error('This product ID already exists. Open the existing product to edit it.');
    await request(token, 'admin.product.upsert', { product, create_only: !editor.existing, expected_stock: editor.originalStock });
    await refresh();
    await refreshShop();
    setEditor(null);
    setNotice('Product saved');
  });
  const changeStore = (action, payload, success, done) => run(async () => {
    await request(token, action, payload);
    await refresh();
    await refreshShop();
    done?.();
    setNotice(success);
  });
  const upload = (file, complete) => run(async () => {
    if (file.size > 3 * 1024 * 1024) throw Error('Choose an image up to 3 MB');
    const form = new FormData();
    form.set('file', file);
    const result = await request(token, '', form);
    complete(result.url);
    setNotice('Image uploaded. Save to publish it.');
  });
  const deleteProduct = (product) => {
    if (window.confirm(`Delete ${product.name} from the catalog? Past orders keep their product details.`)) {
      changeStore('admin.product.delete', { id: product.id }, 'Product deleted');
    }
  };
  const updateStatus = (order, value) => {
    if (!window.confirm(`Change order ${order.order_no} to ${statuses[value]}?`)) return;
    run(async () => {
      await request(token, 'admin.order.status', { order_no: order.order_no, status: value });
      await refresh();
      setNotice('Order updated');
    });
  };
  const switchSection = (section) => {
    if (section !== tab) window.scrollTo(0, 0);
    setTab(section);
    setCatalogFilter('');
    setBrandFilter('');
    setStockFilter('all');
    setOrderFilter('all');
    setPaymentFilter('');
    setShipmentFilter('');
    setFrom('');
    setTo('');
    setInventoryEdit([]);
    setSelectedProducts([]);
    setSelectedOrders([]);
    setQuery('');
    setError('');
    setNotice('');
  };
  const lock = async () => {
    try {
      await request(token, 'admin.sign_out', { refresh_token: session?.refresh_token });
    } catch (failure) {
      setError(failure.message);
      return;
    }
    saveSession(null);
    setSession(null);
    setRestoring(false);
    setPassword('');
    setReady(false);
    setProducts([]);
    setOrders([]);
    setEditor(null);
    setOrderFilter('all');
    setStockFilter('all');
    setStore({ groups: [], brands: [], settings: {} });
    switchSection('overview');
  };
  const openEditor = (product) => {
    setError('');
    setNotice('');
    setEditor({ existing: Boolean(product), originalStock: product?.stock, product: product ? { ...product, active: !!product.active } : { ...emptyProduct } });
  };

  if (!ready) return <div className="console-gate">
    <header className="console-gate-header"><Brand /><a href="./">View storefront <Icon name="external" size={15} /></a></header>
    <main className="console-gate-main">
      <div className="console-gate-intro">
        <span className="console-kicker">STORE MANAGEMENT</span>
        <h2>Manage your catalog and orders<span>.</span></h2>
        <p>Update your catalog, check inventory and follow customer orders from one workspace.</p>
      </div>
      <section className="console-login" aria-labelledby="login-heading">
        <img className="console-login-icon" src={brandIcon} alt="" width="56" height="56" />
        <h1 id="login-heading">Store administration</h1>
        {restoring ? <p role="status">Restoring your session…</p> : <>
        <p>Sign in with your {brandName} admin username or email and password.</p>
        <form onSubmit={(event) => { event.preventDefault(); signIn(); }}>
          <label className="field"><span>Username or email</span><input name="username" value={login} onChange={(event) => setLogin(event.target.value)} required autoComplete="username" autoCapitalize="none" spellCheck={false} /></label>
          <label className="field"><span>Password</span><input name="password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required autoComplete="current-password" /></label>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
        {error && <p className="console-alert" role="alert">{error}</p>}
        {token && <button className="btn" type="button" disabled={busy} onClick={() => {
          setError('');
          setRestoring(true);
          setRestoreAttempt((attempt) => attempt + 1);
        }}>Retry session</button>}
        </>}
      </section>
    </main>
  </div>;

  const search = query.trim().toLowerCase();
  const matches = (fields) => fields.some((value) => String(value || '').toLowerCase().includes(search));
  const threshold = store.settings.low_stock_threshold ?? 5;
  const groupNames = Object.fromEntries(store.groups.map((group) => [group.id, group.name]));
  const brandNames = Object.fromEntries(store.brands.map((brand) => [brand.id, brand.name]));
  const categoryNames = Object.fromEntries(store.groups.flatMap((group) =>
    (group.categories || []).map((category) => [JSON.stringify([group.id, category.id]), category.name])));
  const filteredProducts = products.filter((product) =>
    (!catalogFilter || catalogFilter === JSON.stringify([product.group_id]) || catalogFilter === JSON.stringify([product.group_id, product.category_id])) &&
    (!brandFilter || product.brand_id === brandFilter) &&
    (stockFilter === 'all' || (stockFilter === 'out' ? Number(product.stock) === 0 : Number(product.stock) <= threshold))
    && matches([product.name, product.id, product.sku, brandNames[product.brand_id], groupNames[product.group_id], categoryNames[JSON.stringify([product.group_id, product.category_id])]]));
  const filteredOrders = orders.filter((order) => {
    const day = orderDate(order.created_at);
    return (orderFilter === 'all' || order.status === orderFilter)
      && (!shipmentFilter || (order.shipment_status || 'Unassigned') === shipmentFilter)
      && (!paymentFilter || order.payment === paymentFilter)
      && (!from || day >= from) && (!to || day <= to)
      && matches([order.order_no, order.name, order.phone, order.tracking, order.courier]);
  });
  const globalTerm = globalQuery.trim().toLowerCase();
  const globalMatches = (values) => values.some((value) => String(value || '').toLowerCase().includes(globalTerm));
  const searchResults = globalTerm ? [
    ...orders.filter((order) => globalMatches([order.order_no, order.phone, order.name, order.tracking])).slice(0, 5)
      .map((order) => ({ key: 'order-' + order.order_no, title: order.order_no, detail: order.name,
        open: () => { switchSection('orders'); setPreview(order.order_no); } })),
    ...products.filter((product) => globalMatches([product.name, product.sku, product.id])).slice(0, 5)
      .map((product) => ({ key: 'product-' + product.id, title: product.name, detail: product.sku,
        open: () => { switchSection('products'); openEditor(product); } })),
  ] : [];
  const lowStock = products.filter((product) => Number(product.stock) <= threshold);
  const workspacePage = ['returns', 'tickets', 'coupons', 'campaigns', 'pages', 'articles', 'taxShipping', 'payouts',
    'taxRules', 'notifications', 'adminUsers', 'roles', 'activity', 'backup'].includes(tab);
  const description = {
    monitoring: 'The latest orders and stock alerts, as they happen.',
    orders: 'Find orders, update their status and send parcels to the courier.',
    returns: 'Keep track of returns and exchanges for past orders.',
    documents: 'Print invoices and packing slips for your orders.',
    products: 'Add products, update prices and stock, and choose what shows in the store.',
    taxonomy: 'Organise categories, subcategories, brands and product filters.',
    feedback: 'Publish customer reviews and answer product questions.',
    customers: 'Everyone who has ordered from you, with their order totals.',
    segments: 'Find first-time and repeat customers.',
    tickets: 'Log customer issues and follow them until they are solved.',
    coupons: 'Discount codes customers can use at checkout.',
    flashDeal: 'Run a limited-time deal with a countdown on the homepage.',
    banners: 'The picture slides and banner at the top of the homepage.',
    campaigns: 'Write email and SMS campaigns to send through your provider.',
    pages: 'Store pages such as About Us, Warranty and Refund Policy.',
    articles: 'Blog posts shown on the Blog page and the homepage.',
    media: 'All images used in your store, ready to reuse.',
    footer: 'Links, contact details, app buttons and social links at the bottom of every page.',
    reports: 'Sales and order counts for any period.',
    ledger: 'How each order was paid and whether the payment is confirmed.',
    taxShipping: 'Tax and delivery charges collected, by delivery zone.',
    payouts: 'Record money received from couriers and payment services.',
    settings: 'Your store name, logo and stock alert level.',
    gateways: 'Choose how customers can pay: cash on delivery, bKash or online.',
    shipping: 'Delivery charges inside and outside your city.',
    couriers: 'Connect Steadfast and Pathao to book parcels straight from an order.',
    taxRules: 'The tax rate added at checkout, if you charge one.',
    messaging: 'The email server and SMS gateway for account and order messages.',
    registrationEmail: 'Design the email new customers get to confirm their account.',
    notifications: 'Notes and reminders for your team.',
    adminUsers: 'People who can sign in to this admin panel.',
    roles: 'What each person on your team is allowed to do.',
    activity: 'Who changed what, and when.',
    health: 'Check that the store is running and up to date.',
    backup: 'Download a copy of your admin records, or restore one.',
    cache: 'Clear the saved catalog in this browser.',
  };

  return <div className="console-shell" data-collapsed={collapsed}>
    <aside className="console-sidebar">
      <Brand />
      <AdminNavigation current={tab} select={switchSection} Icon={Icon} />
      <div className="console-sidebar-actions">
        <a href="./"><Icon name="storefront" size={19} /> <span>View storefront</span></a>
        <button type="button" onClick={lock} disabled={busy}><Icon name="signout" size={19} /> <span>Sign out</span></button>
      </div>
    </aside>

    <main className="console-main">
      <div className="console-topbar">
        <button type="button" className="console-icon-button console-collapse" aria-controls="admin-menu" aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expand menu' : 'Collapse menu'} title={collapsed ? 'Expand menu' : 'Collapse menu'}
          onClick={() => setCollapsed(!collapsed)}><Icon name="sidebar" size={18} /></button>
        <div className="console-global-search" onKeyDown={(event) => { if (event.key === 'Escape') setGlobalQuery(''); }}>
          <Icon name="search" size={17} />
          <input type="search" aria-label="Search orders and products" placeholder="Search orders, phone numbers or products…"
            value={globalQuery} onChange={(event) => setGlobalQuery(event.target.value)} />
          {globalTerm && <div className="console-search-results">{searchResults.length ? searchResults.map((result) =>
            <button type="button" key={result.key} onClick={() => { result.open(); setGlobalQuery(''); }}>
              <strong>{result.title}</strong><small>{result.detail}</small>
            </button>) : <p>No matching orders or products.</p>}</div>}
        </div>
        <div className="console-topbar-actions">
          <a className="console-icon-button" href="/" target="_blank" rel="noreferrer" title="View storefront" aria-label="View storefront"><Icon name="storefront" size={18} /></a>
          <button type="button" className="console-icon-button" onClick={() => switchSection('notifications')} title="Team notes" aria-label="Notifications"><Icon name="bell" size={18} /></button>
          <span className="console-user" title={session?.user?.email}><span className="console-avatar" aria-hidden="true">{(session?.user?.email || 'A')[0].toUpperCase()}</span><span className="console-user-name">{session?.user?.email}</span></span>
        </div>
      </div>
      <header className="console-page-heading" data-overview={tab === 'overview'}>
        <div>
          <nav className="console-breadcrumb" aria-label="Breadcrumb"><span>{adminPageGroup[tab]}</span>{adminPageGroup[tab] !== adminPageTitles[tab] && <><span aria-hidden="true">/</span><span>{adminPageTitles[tab]}</span></>}</nav>
          <h1>{tab === 'overview' ? 'Overview' : adminPageTitles[tab]}</h1>
          <p>{tab === 'overview' ? 'Your sales, orders and stock at a glance.' : description[tab]}</p>
        </div>
        <div className="console-heading-actions">
          {tab === 'products' && <button className="btn btn-primary" disabled={busy} onClick={() => openEditor()}><Icon name="plus" size={16} /> Add product</button>}
          <button type="button" className="btn" disabled={busy} onClick={() => run(() => refresh())}><Icon name="refresh" size={16} /> {busy ? 'Working…' : 'Refresh'}</button>
        </div>
      </header>
      {error && !editor && <p className="console-alert" role="alert">{error}</p>}
      {notice && <p className="console-notice" role="status">{notice}</p>}

      <div key={tab} className="console-view">
      {workspacePage ? <AdminWorkspace key={tab} tab={tab} token={token} request={request} />
        : ['ledger', 'gateways', 'shipping', 'cache'].includes(tab) ? <>{tab === 'gateways' && <AdminSslcommerz call={adminCall} />}<AdminUtilities key={tab} tab={tab} orders={orders} busy={busy} save={(action, draft) => changeStore(action, draft, 'Checkout settings saved')} /></>
        : tab === 'overview' ? <AdminOverview Icon={Icon} analytics={analytics} lowStock={lowStock} orders={orders}
          openOrder={(no) => { switchSection('orders'); setPreview(no); }}
          openOrders={(filter = 'all', start = '', end = '') => {
            switchSection('orders'); setOrderFilter(filter); setFrom(start); setTo(end);
          }}
          openInventory={(low = false) => { switchSection('products'); if (low === true) setStockFilter('low'); }} openCustomers={() => switchSection('customers')} />
        : tab === 'monitoring' ? <LiveMonitoring orders={orders} lowStock={lowStock} lastSync={lastSync} busy={busy} refresh={() => run(() => refresh())} />
        : tab === 'documents' ? <OrderDocuments orders={orders} settings={store.settings} />
        : tab === 'media' ? <MediaLibrary products={products} settings={store.settings} brands={store.brands} upload={upload} busy={busy} />
        : tab === 'customers' || tab === 'segments' ? <Customers key={tab} orders={orders} segmented={tab === 'segments'} /> : tab === 'reports' ? <CommerceReports call={commerce} /> : tab === 'health' ? (
        <section className="console-panel">
          <div className="console-panel-heading"><div><h2>Store status</h2><p>Everything this admin panel last heard from the store.</p></div>
            <span className="console-badge console-badge-ok">Online</span></div>
          <div className="console-health-grid">
            <div><small>Last sync</small><b>{lastSync?.toLocaleString() || '—'}</b></div>
            <div><small>Products</small><b>{products.length} <span className="muted">({products.filter((p) => p.active).length} visible)</span></b></div>
            <div><small>Low or out of stock</small><b>{lowStock.length}</b></div>
            <div><small>Recent orders</small><b>{orders.length}</b></div>
          </div>
        </section>
      ) : tab === 'taxonomy' ? (
        <AdminTaxonomy groups={store.groups} brands={store.brands} attributes={store.attributes} busy={busy} Icon={Icon} upload={upload}
          changeAttribute={(action, entry, done) => changeStore(`admin.attribute.${action}`, entry, 'Attribute options updated', done)}
          importRows={(kind, rows, done) => run(async () => {
            const { added, skipped } = await request(token, 'admin.taxonomy.import', { kind, rows });
            await refresh();
            await refreshShop();
            done();
            setNotice(`Excel import complete. ${added} added, ${skipped} already existed.`);
          })}
          save={(entry, done) => changeStore('admin.taxonomy.save', entry, 'Catalog entry saved', done)}
          remove={(entry, done) => changeStore('admin.taxonomy.delete', entry, 'Catalog entry deleted', done)} />
      ) : tab === 'feedback' ? <AdminFeedback token={token} request={request} />
      : tab === 'flashDeal' ? <AdminFlashDeal key={JSON.stringify(store.settings.flash_deal || {})} settings={store.settings} products={products} busy={busy}
          save={(draft) => changeStore('admin.flash_deal.save', draft, draft.ends_at ? 'Flash deal saved' : 'Flash deal ended')} />
      : tab === 'footer' ? (
        <AdminFooter settings={store.settings} shop={shop} busy={busy} upload={upload}
          save={(draft) => changeStore('admin.footer.save', draft, 'Footer settings saved')} />
      ) : tab === 'messaging' ? <AdminMessaging call={adminCall} />
      : tab === 'couriers' ? <AdminCouriers call={adminCall} />
      : tab === 'registrationEmail' ? (
        <AdminRegistrationEmail settings={store.settings} shop={shop} upload={upload} busy={busy}
          save={(draft) => changeStore('admin.registration_email.save', draft, 'Registration email settings saved')} />
      ) : tab === 'settings' || tab === 'banners' ? (
        <StoreSettings key={tab} section={tab} initial={store.settings} busy={busy} upload={upload}
          save={(draft) => changeStore('admin.settings.save', draft, 'Storefront settings saved')} />
      ) : (
        <section className="console-panel">
          <div className="console-panel-heading">
            <div><h2>{tab === 'products' ? 'Product catalog' : 'Order list'}</h2><p>{tab === 'products' ? `${filteredProducts.length} of ${products.length} products` : `${filteredOrders.length} of ${orders.length} recent orders`}</p></div>
          </div>
          <div className="console-toolbar">
            <input type="search" aria-label="Search admin records" placeholder={tab === 'products' ? 'Search product, model or brand' : 'Search order, name or phone'} value={query} onChange={(event) => setQuery(event.target.value)} />
            {tab === 'products' && <select aria-label="Filter category" value={catalogFilter} onChange={(event) => setCatalogFilter(event.target.value)}>
              <option value="">All categories</option>
              {store.groups.map((group) => <optgroup key={group.id} label={group.name}>
                <option value={JSON.stringify([group.id])}>All {group.name}</option>
                {(group.categories || []).map((category) => <option key={category.id} value={JSON.stringify([group.id, category.id])}>{category.name}</option>)}
              </optgroup>)}
            </select>}
            {tab === 'products' && <select aria-label="Filter stock" value={stockFilter} onChange={(event) => setStockFilter(event.target.value)}>
              <option value="all">All stock levels</option><option value="low">Low stock</option><option value="out">Out of stock</option>
            </select>}
            {tab === 'products' && <select aria-label="Filter brand" value={brandFilter} onChange={(event) => setBrandFilter(event.target.value)}>
              <option value="">All brands</option>{store.brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
            </select>}
            {tab === 'orders' && <>
              <label>From <input type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} /></label>
              <label>To <input type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} /></label>
              <select aria-label="Filter payment method" value={paymentFilter} onChange={(event) => setPaymentFilter(event.target.value)}>
                <option value="">All payment methods</option>{[...new Set(orders.map((order) => order.payment))].map((method) => <option key={method}>{method}</option>)}
              </select>
              <select aria-label="Filter courier status" value={shipmentFilter} onChange={(event) => setShipmentFilter(event.target.value)}>
                <option value="">All courier statuses</option>{['Unassigned', 'Preparing', 'Dispatched', 'Delivered', 'Returned', 'Failed'].map((status) => <option key={status}>{status}</option>)}
              </select>
            </>}
          </div>
          {tab === 'orders' && <div className="console-status-filters" role="group" aria-label="Order status">
            {Object.entries({ all: 'All orders', ...statuses }).map(([value, label]) =>
              <button type="button" className="btn" aria-pressed={orderFilter === value} key={value}
                onClick={() => setOrderFilter(value)}>{label}</button>)}
          </div>}
          {tab === 'orders' && selectedOrders.length > 0 && <PackingBatch
            orders={orders.filter((order) => selectedOrders.includes(order.order_no))}
            settings={store.settings} clear={() => setSelectedOrders([])} />}
          {tab === 'products' && selectedProducts.length > 0 && <div className="console-toolbar">
            <button type="button" className="btn" onClick={() => setInventoryEdit(products.filter((product) => selectedProducts.includes(product.id)))}>
              Edit {selectedProducts.length} selected
            </button>
            <button type="button" className="btn" onClick={() => setSelectedProducts([])}>Clear selection</button>
          </div>}
          {tab === 'products' && inventoryEdit.length > 0 && <InventoryEditor
            key={JSON.stringify(inventoryEdit.map((product) => product.id))}
            products={inventoryEdit} call={commerce} refresh={async () => { await refresh(); await refreshShop(); }}
            close={() => setInventoryEdit([])} />}
          {tab === 'products' ? (
            filteredProducts.length ? <div className="console-table-scroll" tabIndex={0} role="region" aria-label="Product inventory table">
              <table className="console-table"><thead><tr><th><span className="sr-only">Select</span></th><th>Product</th><th>SKU</th><th>Price</th><th>Stock</th><th>Visibility</th><th>Actions</th></tr></thead>
                <tbody>{filteredProducts.map((product) => <tr key={product.id}><td><input type="checkbox" aria-label={`Select ${product.name}`} checked={selectedProducts.includes(product.id)}
                disabled={selectedProducts.length >= 100 && !selectedProducts.includes(product.id)}
                onChange={(event) => setSelectedProducts(event.target.checked ? [...selectedProducts, product.id] : selectedProducts.filter((id) => id !== product.id))} /></td><td><strong>{product.name}</strong><small>{[product.id, groupNames[product.group_id], brandNames[product.brand_id]].filter(Boolean).join(' · ')}</small></td><td>{product.sku || '—'}</td><td>{money(product.price, 'BDT')}</td><td>{Number(product.stock) <= threshold ? <Status value={Number(product.stock) === 0 ? 'cancelled' : 'new'} label={Number(product.stock) === 0 ? 'Out of stock' : `${product.stock} left`} /> : product.stock}</td><td><Status value={product.active ? 'delivered' : 'hidden'} label={product.active ? 'Visible' : 'Hidden'} /></td><td><div className="console-row-actions"><button className="btn" disabled={busy} aria-label={`Edit ${product.name}`} onClick={() => openEditor(product)}><Icon name="edit" size={15} /> Edit</button><button type="button" className="btn" onClick={() => setInventoryEdit([product])}>Price &amp; stock</button><button className="btn console-danger" disabled={busy} onClick={() => deleteProduct(product)}>Delete</button></div></td></tr>)}</tbody>
              </table>
            </div> : <p className="console-empty">{products.length ? 'No products match your filters.' : 'No products yet. Add your first product to the catalog.'}</p>
          ) : (
            filteredOrders.length ? <div className="console-table-scroll" tabIndex={0} role="region" aria-label="Customer orders table">
              <table className="console-table"><thead><tr><th scope="col"><span className="sr-only">Select to print</span></th><th>Order</th><th>Customer</th><th>Payment</th><th>Courier</th><th>Total</th><th>Status</th></tr></thead>
                <tbody>{filteredOrders.map((order) => <tr key={order.order_no}><td><input type="checkbox" aria-label={`Select order ${order.order_no}`} checked={selectedOrders.includes(order.order_no)}
                onChange={(event) => setSelectedOrders(event.target.checked ? [...selectedOrders, order.order_no] : selectedOrders.filter((id) => id !== order.order_no))} /></td><td className="console-nowrap"><button type="button" className="console-text-button" onClick={() => setPreview(order.order_no)}>{order.order_no}</button><small>{fdatetime(order.created_at)}</small></td><td><strong>{order.name}</strong><small>{order.phone} · {order.address}</small></td><td className="console-nowrap">{paymentMethod(order.payment)}<small><span className={`console-badge console-badge-${paymentState(order.payment_status)[1]}`}>{paymentState(order.payment_status)[0]}</span></small>
                  {order.payment === 'cod' && order.cod_received != null && <small>COD received {money(order.cod_received, 'BDT')}</small>}
                </td><td>{order.courier || <span className="muted">Not sent yet</span>}<small>{[order.shipment_status, order.tracking].filter(Boolean).join(" · ")}</small></td><td className="console-nowrap"><strong>{money(order.total, 'BDT')}</strong></td><td><select className={`console-status-${order.status}`} aria-label={`Order status ${order.order_no}`} value={order.status} disabled={busy} onChange={(event) => updateStatus(order, event.target.value)}>{Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></td></tr>)}</tbody>
              </table>
            </div> : <p className="console-empty">{orders.length ? 'No orders match your filters.' : 'No orders received yet.'}</p>
          )}
        </section>
      )}
      </div>
      {preview && <OrderPreview key={preview} order={orders.find((order) => order.order_no === preview)}
        close={() => setPreview('')} call={commerce} onShipmentSaved={() => run(() => refresh())} statuses={statuses} updateStatus={updateStatus} busy={busy} />}
    </main>

    {editor && <ProductEditor product={editor.product} groups={store.groups} brands={store.brands} attributes={store.attributes} upload={upload} existing={editor.existing} busy={busy} error={error}
      onChange={(key, value) => setEditor((current) => ({ ...current, product: { ...current.product, ...(key === 'group_id' ? { category_id: '' } : {}), [key]: value } }))}
      onClose={() => { setEditor(null); setError(''); }} onSave={save} />}
  </div>;
}
