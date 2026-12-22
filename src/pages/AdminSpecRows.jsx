import { SPEC_GROUPS, specGroupOf } from '../lib/specGroups';

const MAX = 40;
// Common rows on StarTech-style specification tables; one click adds the row.
const QUICK = ['Interface', 'Lighting', 'System Requirements', 'Warranty', 'Keys', 'Cable Length', 'Switch Lifecycle', 'Dimensions', 'Weight', 'Material', 'Power', 'Ports'];

// Extra specification rows for this product only (values that are not shared filter options,
// e.g. "Dimensions: Height 155 mm …"). Shown in the product page's specification table by section.
export default function SpecRows({ specs = [], onChange }) {
  const rows = Array.isArray(specs) ? specs : [];
  const set = (index, patch) => onChange('specs', rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const add = (name = '') => onChange('specs', [...rows, { group: name ? specGroupOf(name) : 'Main Features', name, value: '' }]);
  const used = new Set(rows.map((row) => row.name.toLowerCase()));
  const groups = [...new Set([...SPEC_GROUPS, ...rows.map((row) => row.group).filter(Boolean)])];

  return <section className="editor-card spec-rows" aria-labelledby="spec-rows-title">
    <header className="kf-head">
      <div><h3 id="spec-rows-title">Specification table — more rows</h3>
        <p>Rows for this product only, like Interface, Lighting or Dimensions. They appear in the specification table under their section, next to the filters above.</p></div>
      <span className="pimg-count">{rows.length} / {MAX}</span>
    </header>

    {rows.length > 0 && <div className="spec-rows-list">
      <div className="spec-rows-head" aria-hidden="true"><span>Section</span><span>Name</span><span>Value</span><span /></div>
      {rows.map((row, index) => <div className="spec-row" key={index}>
        <select aria-label={`Row ${index + 1} section`} value={row.group || 'Main Features'} onChange={(event) => set(index, { group: event.target.value })}>
          {groups.map((group) => <option key={group}>{group}</option>)}
        </select>
        <input aria-label={`Row ${index + 1} name`} value={row.name} maxLength={60} placeholder="e.g. Interface" list="spec-row-names"
          onChange={(event) => set(index, { name: event.target.value, ...(row.value ? {} : { group: specGroupOf(event.target.value) }) })} />
        <textarea aria-label={`Row ${index + 1} value`} value={row.value} rows={Math.min(4, Math.max(1, row.value.split('\n').length))} maxLength={600}
          placeholder="e.g. USB (Shift+Enter for a new line)" autoFocus={!row.value && index === rows.length - 1 && Boolean(row.name)}
          onChange={(event) => set(index, { value: event.target.value })}
          onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); if (rows.length < MAX) add(); } }} />
        <button type="button" className="spec-row-remove" aria-label={`Remove row ${index + 1}`} onClick={() => onChange('specs', rows.filter((_, i) => i !== index))}>×</button>
      </div>)}
    </div>}
    <datalist id="spec-row-names">{QUICK.map((name) => <option key={name} value={name} />)}</datalist>

    {rows.length < MAX && <div className="spec-rows-add">
      <button type="button" className="btn" onClick={() => add()}>+ Add row</button>
      <div className="seo-ideas">
        <span>Quick add</span>
        {QUICK.filter((name) => !used.has(name.toLowerCase())).map((name) => <button type="button" key={name} onClick={() => add(name)}>+ {name}</button>)}
      </div>
    </div>}
  </section>;
}
