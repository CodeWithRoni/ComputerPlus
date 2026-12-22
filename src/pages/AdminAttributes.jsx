import { useState } from 'react';
import { filterRank } from '../lib/compare';

export default function AdminAttributes({ attributes, busy, Icon, changeAttribute }) {
  const [draft, setDraft] = useState(null);

  function edit(attribute, value) {
    setDraft({
      attribute_id: value ? attribute.id : '',
      id: (value || attribute)?.id || '',
      name: (value || attribute)?.name || '',
    });
  }

  function remove(item, attribute_id) {
    if (!window.confirm(`Delete ${item.name}?`)) return;
    changeAttribute(attribute_id ? 'value.delete' : 'delete', { id: item.id, attribute_id }, () => {
      if (draft?.id === item.id || draft?.attribute_id === item.id) setDraft(null);
    });
  }

  const editor = draft && <form className="taxonomy-editor attribute-inline-editor" onSubmit={(event) => {
    event.preventDefault();
    changeAttribute(draft.attribute_id ? 'value.save' : 'save', draft, () => setDraft(null));
  }}>
    <label className="field"><span>{draft.attribute_id ? (draft.id ? 'Edit option' : 'New option') : (draft.id ? 'Edit attribute name' : 'New attribute')}</span>
      <input required maxLength={80} disabled={busy} autoFocus value={draft.name} placeholder={draft.attribute_id ? 'e.g. Black' : 'e.g. Color'}
        onChange={(event) => setDraft({ ...draft, name: event.target.value })}
        onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); setDraft(null); } }} />
    </label>
    <div className="console-row-actions">
      <button type="submit" className="btn btn-primary" disabled={busy || !draft.name.trim()}>{draft.attribute_id ? (draft.id ? 'Save option' : 'Add option') : 'Save attribute'}</button>
      <button type="button" className="btn" disabled={busy} onClick={() => setDraft(null)}>Cancel</button>
    </div>
  </form>;

  return <section className="console-panel taxonomy-card" aria-labelledby="taxonomy-attributes">
    <header className="taxonomy-card-heading">
      <div className="taxonomy-card-icon"><Icon name="settings" size={19} /></div>
      <div className="taxonomy-card-title"><h2 id="taxonomy-attributes">Attributes &amp; Variants</h2><span>{attributes.length}</span></div>
    </header>
    <p className="taxonomy-card-description">Create reusable options for product editing and catalog filters.</p>
    <div className="taxonomy-card-body">
      <button type="button" className="btn btn-primary attribute-add" disabled={busy} onClick={() => edit()}>+ Add attribute</button>
      {draft && !draft.attribute_id && !draft.id && editor}
      {!attributes.length && <p className="taxonomy-empty">Add an attribute such as Color, then add options such as Black or Silver.</p>}
      <ul className="taxonomy-list">
        {attributes.map((attribute) => <li className="attribute-entry" key={attribute.id}>
          <details>
            <summary><strong>{attribute.name}</strong> <small>{attribute.values.length} {attribute.values.length === 1 ? 'option' : 'options'}</small></summary>
            <div className="attribute-option-controls">
              <button type="button" className="btn" disabled={busy} onClick={() => edit(attribute, {})}>+ Add option</button>
              <div className="taxonomy-item-actions">
                <button type="button" title={`Edit ${attribute.name}`} aria-label={`Edit ${attribute.name}`} disabled={busy} onClick={() => edit(attribute)}><Icon name="edit" size={16} /></button>
                <button type="button" title={`Delete ${attribute.name}`} aria-label={`Delete ${attribute.name}`} disabled={busy} onClick={() => remove(attribute, '')}><Icon name="trash" size={16} /></button>
              </div>
            </div>
            {draft && ((!draft.attribute_id && draft.id === attribute.id) || (draft.attribute_id === attribute.id && !draft.id)) && editor}
            <ul className="taxonomy-list attribute-option-list">
              {attribute.values.map((value) => draft?.attribute_id === attribute.id && draft.id === value.id
                ? <li key={value.id} className="attribute-editing">{editor}</li>
                : <li key={value.id}>
                <span>{value.name}</span>
                <div className="taxonomy-item-actions">
                  <button type="button" title={`Edit ${attribute.name}: ${value.name}`} aria-label={`Edit ${attribute.name}: ${value.name}`} disabled={busy} onClick={() => edit(attribute, value)}><Icon name="edit" size={16} /></button>
                  <button type="button" title={`Delete ${attribute.name}: ${value.name}`} aria-label={`Delete ${attribute.name}: ${value.name}`} disabled={busy} onClick={() => remove(value, attribute.id)}><Icon name="trash" size={16} /></button>
                </div>
              </li>)}
            </ul>
          </details>
        </li>)}
      </ul>
    </div>
  </section>;
}

// The product's specifications as a compact table: one row per attribute, the chosen values as chips,
// and a dropdown to add more. Search and "only filled" keep long lists manageable.
export function ProductAttributes({ attributes, selected, busy, change }) {
  const [query, setQuery] = useState('');
  const [onlyFilled, setOnlyFilled] = useState(false);
  const available = attributes.filter((attribute) => attribute.values.length)
    .slice().sort((a, b) => filterRank(a.name) - filterRank(b.name) || a.name.localeCompare(b.name));
  const chosen = new Set(selected);
  const filledCount = available.filter((attribute) => attribute.values.some((v) => chosen.has(v.id))).length;
  const term = query.trim().toLowerCase();
  const rows = available.filter((attribute) => {
    const filled = attribute.values.some((v) => chosen.has(v.id));
    if (onlyFilled && !filled) return false;
    return !term || attribute.name.toLowerCase().includes(term) || attribute.values.some((v) => v.name.toLowerCase().includes(term));
  });
  const add = (id) => id && change([...selected, id]);
  const remove = (id) => change(selected.filter((value) => value !== id));

  return <section className="editor-card product-specs" aria-labelledby="specs-title">
    <div className="editor-card-head">
      <div><h3 id="specs-title">Specifications &amp; filters</h3>
        <p className="muted">Shown in the specification table, the key features and the shop filters.</p></div>
      <span className="console-score console-score-ok">{filledCount} of {available.length} filled</span>
    </div>
    {available.length ? <>
      <div className="specs-tools">
        <div className="specs-search"><input type="search" value={query} placeholder="Find a specification, e.g. RAM or Ryzen" aria-label="Find a specification" onChange={(e) => setQuery(e.target.value)} /></div>
        <div className="dash-toggle" role="group" aria-label="Show">
          <button type="button" aria-pressed={!onlyFilled} onClick={() => setOnlyFilled(false)}>All</button>
          <button type="button" aria-pressed={onlyFilled} onClick={() => setOnlyFilled(true)}>Filled ({filledCount})</button>
        </div>
      </div>
      <div className="specs-table" role="table" aria-label="Specifications">
        {rows.map((attribute) => {
          const picked = attribute.values.filter((v) => chosen.has(v.id));
          const rest = attribute.values.filter((v) => !chosen.has(v.id));
          return <div className="specs-row" role="row" key={attribute.id} data-filled={picked.length > 0}>
            <div className="specs-name" role="rowheader">{attribute.name}</div>
            <div className="specs-values" role="cell">
              {picked.map((v) => <span className="specs-chip" key={v.id}>{v.name}
                <button type="button" disabled={busy} aria-label={`Remove ${attribute.name}: ${v.name}`} onClick={() => remove(v.id)}>×</button></span>)}
              {rest.length > 0 && <select className="specs-add" value="" disabled={busy} aria-label={`Add ${attribute.name}`} onChange={(e) => add(e.target.value)}>
                <option value="">{picked.length ? '+ Add another' : `Choose ${attribute.name.toLowerCase()}…`}</option>
                {rest.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>}
            </div>
          </div>;
        })}
        {!rows.length && <p className="dash-empty">{onlyFilled ? 'Nothing filled in yet.' : 'No specification matches your search.'}</p>}
      </div>
    </> : <p className="muted">Create attributes and options in Products → Categories &amp; Brands to select them here.</p>}
  </section>;
}
