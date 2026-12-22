import { useRef, useState } from 'react';
import { filterRank, productSpecs } from '../lib/compare';

const MAX = 12;
const clean = (text) => String(text || '').replace(/^#+\s*/, '').replace(/^[-*•✓✔]\s*/, '').replace(/\s+/g, ' ').trim().slice(0, 120);

// Key features: short points shown at the top of the product page and on product cards.
// Typed one by one, pasted as several lines, or picked from the description and specifications.
export default function KeyFeatures({ product, attributes, onChange }) {
  const features = Array.isArray(product.features) ? product.features : [];
  const [text, setText] = useState('');
  const input = useRef(null);
  const room = MAX - features.length;
  const has = (line) => features.some((old) => old.toLowerCase() === line.toLowerCase());
  const add = (lines) => {
    const fresh = [];
    for (const line of lines.map(clean)) if (line && !has(line) && !fresh.some((x) => x.toLowerCase() === line.toLowerCase())) fresh.push(line);
    if (fresh.length) onChange('features', [...features, ...fresh].slice(0, MAX));
  };
  const set = (index, value) => onChange('features', features.map((old, i) => (i === index ? value.slice(0, 120) : old)));
  const remove = (index) => onChange('features', features.filter((_, i) => i !== index));
  const move = (index, by) => {
    const list = [...features];
    [list[index], list[index + by]] = [list[index + by], list[index]];
    onChange('features', list);
  };
  const fromDescription = String(product.description || '').split('\n').map(clean)
    .filter((line) => line && line.length <= 120 && !/^key features$/i.test(line) && !has(line));
  const fromSpecs = productSpecs(product, attributes).sort(([x], [y]) => filterRank(x) - filterRank(y))
    .map(([name, values]) => `${name}: ${values.join(', ')}`).filter((line) => !has(line));

  return <section className="editor-card kf" aria-labelledby="kf-title">
    <header className="kf-head">
      <div><h3 id="kf-title">Key features</h3>
        <p>Short selling points shown at the top of the product page and on product cards. Write "Name: value" to make the name bold.</p></div>
      <span className="pimg-count">{features.length} / {MAX}</span>
    </header>

    {features.length > 0 ? <ol className="kf-list">
      {features.map((line, index) => <li key={index}>
        <span className="kf-check" aria-hidden="true">✓</span>
        <input value={line} maxLength={120} aria-label={`Key feature ${index + 1}`}
          onChange={(event) => set(index, event.target.value)}
          onBlur={(event) => { if (!clean(event.target.value)) remove(index); }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') { event.preventDefault(); input.current?.focus(); }
            if (event.key === 'Backspace' && !line) { event.preventDefault(); remove(index); input.current?.focus(); }
          }} />
        <span className="kf-tools">
          <button type="button" aria-label={`Move key feature ${index + 1} up`} disabled={index === 0} onClick={() => move(index, -1)}>↑</button>
          <button type="button" aria-label={`Move key feature ${index + 1} down`} disabled={index === features.length - 1} onClick={() => move(index, 1)}>↓</button>
          <button type="button" className="kf-remove" aria-label={`Remove key feature ${index + 1}`} onClick={() => remove(index)}>×</button>
        </span>
      </li>)}
    </ol> : <p className="kf-empty">No key features yet. Without them the product page shows the first specifications instead.</p>}

    {room > 0 && <div className="kf-add">
      <input ref={input} value={text} placeholder="Add a key feature, e.g. Connectivity: Wireless (up to 10 m)" aria-label="New key feature"
        onChange={(event) => setText(event.target.value)}
        onPaste={(event) => {
          const pasted = event.clipboardData.getData('text');
          if (pasted.includes('\n')) { event.preventDefault(); add(pasted.split('\n')); setText(''); }
        }}
        onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); add([text]); setText(''); } }} />
      <button type="button" className="btn btn-primary" disabled={!clean(text)} onClick={() => { add([text]); setText(''); input.current?.focus(); }}>+ Add</button>
    </div>}

    {room > 0 && (fromDescription.length > 0 || fromSpecs.length > 0) && <div className="kf-suggest">
      {fromDescription.length > 0 && <div className="seo-ideas">
        <span>From description</span>
        {fromDescription.length > 1 && <button type="button" className="kf-all" onClick={() => add(fromDescription)}>+ Add all ({Math.min(fromDescription.length, room)})</button>}
        {fromDescription.slice(0, 10).map((line) => <button type="button" key={line} onClick={() => add([line])}>+ {line}</button>)}
      </div>}
      {fromSpecs.length > 0 && <div className="seo-ideas">
        <span>From specifications</span>
        {fromSpecs.slice(0, 10).map((line) => <button type="button" key={line} onClick={() => add([line])}>+ {line}</button>)}
      </div>}
    </div>}
  </section>;
}
