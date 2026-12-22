import { useState } from 'react';
import { autoDescription, autoImageAlt, autoTitle, keywordIdeas, plainText } from '../../supabase/functions/geargrid-api/seo-auto.js';

const MAX_KEYWORDS = 10;

function Counter({ value, auto, ideal: [low, high], max }) {
  const n = value.length;
  const state = !n ? 'empty' : n > max ? 'bad' : n >= low && n <= high ? 'ok' : 'warn';
  return <small className={`console-counter console-counter-${state}`}>
    {n}/{high} characters{auto ? ' (automatic)' : ''}{state === 'ok' ? ' · good length' : state === 'warn' ? (n < low ? ' · a little short' : ' · a little long') : ''}
  </small>;
}

// A box that shows the automatic text in grey. Tab on an empty box writes it in; typing makes it custom,
// and "Use automatic" clears it so it follows the product again.
function SmartField({ id, label, help, value, suggestion, onChange, multiline, rows = 3, max, ideal, auto = true }) {
  const custom = value !== '';
  const Box = multiline ? 'textarea' : 'input';
  const state = !custom ? (auto ? 'auto' : 'empty') : value === suggestion ? 'filled' : 'custom';
  const labels = { auto: 'Automatic', empty: 'Not set', filled: 'Auto-filled', custom: 'Custom' };
  return <div className="smart-field" data-state={state}>
    <div className="smart-field-head">
      <label htmlFor={id}>{label}</label>
      <span className="smart-pill" data-state={state}>{labels[state]}</span>
      {custom && suggestion && value !== suggestion && <button type="button" className="smart-reset" onClick={() => onChange(auto ? '' : suggestion)}
        title={auto ? 'Clear the box so the automatic text is used' : 'Use the suggested text'}>↺ {auto ? 'Use automatic' : 'Use suggestion'}</button>}
    </div>
    <div className="smart-box">
      <Box id={id} value={value} rows={multiline ? rows : undefined} maxLength={max} placeholder={suggestion}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Tab' && !event.shiftKey && !value && suggestion) { event.preventDefault(); onChange(suggestion); }
        }} />
      {!custom && suggestion && <span className="smart-tab" aria-hidden="true"><kbd>Tab</kbd> to fill</span>}
    </div>
    <div className="smart-foot">
      {ideal && <Counter value={value || (auto ? suggestion : '')} auto={!custom && auto} ideal={ideal} max={max} />}
      {help && <small className="muted">{help}</small>}
    </div>
  </div>;
}

// Search engine listing: what Google shows for this product, filled in automatically from the product.
export default function ProductSeo({ product, onChange, shopName, brand, category, attributeCount }) {
  const seo = product.seo || {};
  const set = (patch) => onChange('seo', { ...seo, ...patch });
  const facts = { name: product.name, description: product.description, sku: product.sku, brand, category };
  const auto = { title: autoTitle(facts, shopName), description: autoDescription(facts, shopName), image_alt: autoImageAlt(facts) };
  const title = seo.title || auto.title;
  const description = seo.description || auto.description;
  const keyword = (seo.keyword || '').trim().toLowerCase();
  const related = Array.isArray(seo.keywords) ? seo.keywords : [];
  const ideas = keywordIdeas(facts);
  const focusIdeas = ideas.filter((idea) => idea !== keyword);
  const relatedIdeas = ideas.filter((idea) => idea !== keyword && !related.includes(idea));
  const [tag, setTag] = useState('');
  const addKeyword = (text) => {
    const value = text.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 60);
    if (value && value !== keyword && !related.includes(value) && related.length < MAX_KEYWORDS) set({ keywords: [...related, value] });
    setTag('');
  };
  const url = `${window.location.host}/p/${product.id || 'product-url'}`;
  const has = (text) => keyword && String(text || '').toLowerCase().includes(keyword);
  const checks = [
    [title.length >= 30 && title.length <= 65, 'Title is 30–65 characters'],
    [description.length >= 110 && description.length <= 165, 'Meta description is 110–165 characters'],
    [Boolean(keyword), 'A focus keyword is set'],
    [has(title), 'The focus keyword is in the title'],
    [has(description), 'The focus keyword is in the meta description'],
    [has(product.id?.replace(/-/g, ' ')) || has(product.id), 'The focus keyword is in the URL'],
    [related.length >= 3, 'At least 3 related keywords'],
    [plainText(product.description).length >= 300, 'The product description has at least 300 characters'],
    [Boolean(product.image) && Boolean(seo.image_alt || auto.image_alt), 'The main image has alt text'],
    [attributeCount >= 3, 'At least 3 specifications are filled in'],
  ];
  const passed = checks.filter(([ok]) => ok).length;
  const score = Math.round((passed / checks.length) * 100);
  const fillAll = () => set({
    title: seo.title || auto.title, description: seo.description || auto.description, image_alt: seo.image_alt || auto.image_alt,
    keyword: seo.keyword || ideas[0] || '',
    keywords: related.length ? related : ideas.filter((idea) => idea !== (seo.keyword || ideas[0])).slice(0, 5),
  });

  return <section className="editor-card editor-seo" aria-labelledby="seo-title">
    <div className="seo-head">
      <div>
        <h3 id="seo-title">Search engine listing (SEO)</h3>
        <p>Filled in automatically from the product. Press <kbd>Tab</kbd> in an empty box to write the suggestion in, or type your own.</p>
      </div>
      <div className="seo-score" data-level={score >= 80 ? 'ok' : score >= 50 ? 'warn' : 'bad'} style={{ '--score': score }}>
        <span><b>{score}</b><small>SEO</small></span>
      </div>
    </div>
    <button type="button" className="seo-fill" onClick={fillAll}>✦ Fill all empty boxes from the product</button>

    <div className="seo-preview" aria-label="Google search preview">
      <div className="seo-preview-site"><span className="seo-preview-icon">C</span><div><strong>{shopName}</strong><small>{url}</small></div></div>
      <b>{title.length > 65 ? title.slice(0, 63) + '…' : title}</b>
      <p>{description.length > 165 ? description.slice(0, 163) + '…' : description}</p>
    </div>

    <SmartField id="seo-title-box" label="SEO title" value={seo.title || ''} suggestion={auto.title} onChange={(value) => set({ title: value })} max={70} ideal={[30, 65]} />
    <SmartField id="seo-description-box" label="Meta description" value={seo.description || ''} suggestion={auto.description} onChange={(value) => set({ description: value })}
      multiline max={170} ideal={[110, 165]} />

    <div className="seo-keywords">
      <SmartField id="seo-keyword-box" label="Focus keyword" auto={false} value={seo.keyword || ''} suggestion={ideas[0] || ''} max={60}
        onChange={(value) => set({ keyword: value })} help="The main search words this product should be found by." />
      {focusIdeas.length > 0 && <div className="seo-ideas" aria-label="Suggested focus keywords">
        <span>Suggestions</span>
        {focusIdeas.map((idea) => <button type="button" key={idea} onClick={() => set({ keyword: idea, keywords: related.filter((k) => k !== idea) })}>{idea}</button>)}
      </div>}

      <div className="smart-field">
        <div className="smart-field-head"><label htmlFor="seo-tags">Related keywords</label><span className="smart-pill" data-state={related.length ? 'custom' : 'empty'}>{related.length} / {MAX_KEYWORDS}</span></div>
        <div className="seo-tags" onClick={(event) => event.currentTarget.querySelector('input')?.focus()}>
          {related.map((word) => <span key={word} className="seo-tag">{word}
            <button type="button" aria-label={`Remove ${word}`} onClick={() => set({ keywords: related.filter((k) => k !== word) })}>×</button></span>)}
          {related.length < MAX_KEYWORDS && <input id="seo-tags" value={tag} maxLength={60}
            placeholder={related.length ? 'Add more…' : relatedIdeas[0] ? `${relatedIdeas[0]} — Tab to add` : 'Type a keyword and press Enter'}
            onChange={(event) => { const text = event.target.value; if (text.endsWith(',')) addKeyword(text.slice(0, -1)); else setTag(text); }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') { event.preventDefault(); addKeyword(tag); }
              else if (event.key === 'Tab' && !event.shiftKey && !tag && relatedIdeas[0] && related.length < MAX_KEYWORDS) { event.preventDefault(); addKeyword(relatedIdeas[0]); }
              else if (event.key === 'Backspace' && !tag && related.length) set({ keywords: related.slice(0, -1) });
            }} />}
        </div>
        <div className="smart-foot"><small className="muted">Other words people search for. Press Enter or a comma after each one.</small></div>
      </div>
      {relatedIdeas.length > 0 && related.length < MAX_KEYWORDS && <div className="seo-ideas" aria-label="Suggested related keywords">
        <span>Add</span>
        {relatedIdeas.map((idea) => <button type="button" key={idea} onClick={() => addKeyword(idea)}>+ {idea}</button>)}
      </div>}
    </div>

    <SmartField id="seo-alt-box" label="Main image alt text" value={seo.image_alt || ''} suggestion={auto.image_alt} max={125} onChange={(value) => set({ image_alt: value })}
      help="Describes the picture for Google Images and screen readers." />

    <details className="seo-checks">
      <summary><span className="seo-checks-bar"><i style={{ width: `${score}%` }} /></span>{passed} of {checks.length} checks passed</summary>
      <ul>{checks.map(([ok, label]) => <li key={label} className={ok ? 'ok' : ''}>{ok ? '✓' : '○'} {label}</li>)}</ul>
    </details>
  </section>;
}
