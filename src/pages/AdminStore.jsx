import { useState } from 'react';
import { storeTagline } from '../lib/brand';
import { checkImage, imageSpecs, uploadLimit } from '../lib/imageSpecs';

export function ImageHint({ spec, size, compact }) {
  if (!spec) return <small className="image-hint-plain">{uploadLimit}</small>;
  const fit = checkImage(spec, size?.[0], size?.[1]);
  if (compact) return fit && <p className="image-hint-check" data-ok={fit.ok}>{fit.ok ? '✓' : '!'} {fit.text}</p>;
  return <div className="image-hint" role="note">
    <div className="image-hint-size">
      <span className="image-hint-frame" style={{ aspectRatio: `${spec.width} / ${spec.height}` }} aria-hidden="true" />
      <div><strong>{spec.width} × {spec.height} px</strong><small>{spec.shape}</small></div>
    </div>
    <ul>
      <li><b>Format:</b> {spec.formats}</li>
      <li><b>File size:</b> {uploadLimit}{spec.weight ? `, ${spec.weight}` : ''}</li>
      <li>{spec.note}</li>
    </ul>
    {fit && <p className="image-hint-check" data-ok={fit.ok}>{fit.ok ? '✓' : '!'} {fit.text}</p>}
  </div>;
}

export function ImageField({ label, value, onChange, upload, busy, spec, compact }) {
  const [size, setSize] = useState(null);
  const shown = value?.startsWith('https://') || value?.startsWith('/') ? value : '';
  return <div className="console-media">
    <label className="field"><span>{label}{spec && <em className="image-hint-tag">{spec.width} × {spec.height} px</em>}</span>
      <input type="url" placeholder="https://…" value={value || ''} onChange={(event) => { setSize(null); onChange(event.target.value); }} />
    </label>
    <div className="console-media-tools">
      {shown && <img src={shown} alt="" loading="lazy" onLoad={(event) => setSize([event.currentTarget.naturalWidth, event.currentTarget.naturalHeight])}
        onError={() => setSize(null)} />}
      <label className="btn console-upload">
        Upload image
        <input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/x-icon,image/vnd.microsoft.icon,.ico"
          aria-label={`Upload ${label}`} disabled={busy} onChange={(event) => {
            const file = event.target.files[0];
            event.target.value = '';
            if (file) upload(file, (link) => { setSize(null); onChange(link); });
          }} />
      </label>
    </div>
    <ImageHint spec={spec} size={shown ? size : null} compact={compact} />
  </div>;
}

export function StoreSettings({ initial, save, upload, busy, section }) {
  const [draft, setDraft] = useState(initial);
  const change = (key, value) => setDraft((current) => ({ ...current, [key]: value }));
  const media = (key, label) => <ImageField key={key} label={label} spec={imageSpecs[key]} value={draft[key]} onChange={(value) => change(key, value)} upload={upload} busy={busy} />;
  const field = (key, label, props = {}) => <label key={key} className="field"><span>{label}</span>
    <input {...props} value={draft[key] ?? (key === 'low_stock_threshold' ? 5 : '')}
      onChange={(event) => change(key, event.target.value)} />
  </label>;

  const bannerFields = ['banner_slides', 'banner_image', 'banner_title', 'banner_text', 'banner_button', 'banner_link'];
  const slides = draft.banner_slides || [];
  const setSlide = (index, patch) => change('banner_slides', slides.map((slide, i) => i === index ? { ...slide, ...patch } : slide));
  const moveSlide = (index, by) => { const next = [...slides]; [next[index], next[index + by]] = [next[index + by], next[index]]; change('banner_slides', next); };
  const generalFields = ['shop_name', 'low_stock_threshold', 'header_logo', 'favicon', 'site_title', 'site_description'];
  const isBanner = section === 'banners';
  return <form className="console-settings" onSubmit={(event) => { event.preventDefault();
    const keys = isBanner ? bannerFields : generalFields;
    save(Object.fromEntries(keys.filter((key) => key in draft).map((key) => [key, draft[key]]))); }}>
    {!isBanner && <section className="console-panel">
      <div className="console-panel-heading"><div><h2>Brand & inventory</h2><p>Use an HTTPS image link or upload directly from your device.</p></div></div>
      <div className="console-settings-grid">
        {field('shop_name', 'Store name', { maxLength: 80, placeholder: 'Computer Plus' })}
        {field('low_stock_threshold', 'Low stock alert threshold', { type: 'number', min: 0, max: 100000, required: true })}
        {media('header_logo', 'Header logo')}
        {media('favicon', 'Browser tab icon (favicon)')}
      </div>
    </section>}
    {!isBanner && <section className="console-panel">
      <div className="console-panel-heading"><div><h2>Site title &amp; search listing</h2><p>What the browser tab and Google show for your homepage. Leave empty to use the built-in text shown in grey.</p></div></div>
      <div className="console-settings-grid">
        <label className="field console-wide"><span>Site title</span>
          <input value={draft.site_title || ''} maxLength={120} placeholder={`${draft.shop_name || 'Computer Plus'} - ${storeTagline}`} onChange={(event) => change('site_title', event.target.value)} />
          <small className="muted">{(draft.site_title || '').length}/120 characters · Google shows about the first 60.</small></label>
        <label className="field console-wide"><span>Homepage description</span>
          <textarea rows={3} value={draft.site_description || ''} maxLength={200} placeholder="Computer, IT and networking products in Bangladesh — order online, cash on delivery or bKash." onChange={(event) => change('site_description', event.target.value)} />
          <small className="muted">{(draft.site_description || '').length}/200 characters · shown under the title on Google, about 155 fit.</small></label>
      </div>
    </section>}
    {isBanner && <section className="console-panel">
      <div className="console-panel-heading"><div><h2>Homepage slides</h2><p>Picture banners that rotate at the top of the homepage (best size 1280 × 440). With no slides, the banner below is shown.</p></div>
        <button type="button" className="btn" disabled={slides.length >= 6} onClick={() => change('banner_slides', [...slides, { image: '', link: '', alt: '' }])}>Add slide</button></div>
      {slides.length === 0 && <p className="muted">No slides yet.</p>}
      {slides.map((slide, index) => <div key={index} className="console-slide">
        <b>Slide {index + 1}</b>
        <div className="console-settings-grid">
          <ImageField label={`Slide ${index + 1} image`} spec={imageSpecs.slide} value={slide.image} onChange={(image) => setSlide(index, { image })} upload={upload} busy={busy} />
          <label className="field"><span>Opens</span><input value={slide.link || ''} placeholder="/products?g=laptop or https://…" onChange={(event) => setSlide(index, { link: event.target.value })} /></label>
          <label className="field"><span>Description (for screen readers and search)</span><input value={slide.alt || ''} maxLength={120} onChange={(event) => setSlide(index, { alt: event.target.value })} /></label>
        </div>
        <div className="console-slide-tools">
          <button type="button" className="btn" disabled={index === 0} onClick={() => moveSlide(index, -1)}>Move up</button>
          <button type="button" className="btn" disabled={index === slides.length - 1} onClick={() => moveSlide(index, 1)}>Move down</button>
          <button type="button" className="btn" onClick={() => change('banner_slides', slides.filter((_, i) => i !== index))}>Remove</button>
        </div>
      </div>)}
    </section>}
    {isBanner && <section className="console-panel">
      <div className="console-panel-heading"><div><h2>Homepage banner</h2><p>Empty fields use the default banner. To list a product under Offers, set its regular price above its selling price in Products & inventory.</p></div></div>
      <div className="console-settings-grid">
        {media('banner_image', 'Banner image')}
        {field('banner_title', 'Headline', { maxLength: 100 })}
        {field('banner_text', 'Description', { maxLength: 250 })}
        {field('banner_button', 'Button label', { maxLength: 40 })}
        {field('banner_link', 'Button destination', { placeholder: '/products or https://…' })}
      </div>
    </section>}
    <div className="console-settings-actions">
      <small>Changes appear on the storefront after you save.</small>
      <button className="btn btn-primary" disabled={busy}>{busy ? 'Working…' : 'Save storefront settings'}</button>
    </div>
  </form>;
}
