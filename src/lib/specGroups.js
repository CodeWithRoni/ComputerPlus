// Specification table sections, StarTech style. Rows are put in a section by their name unless the
// admin picked one.
export const SPEC_GROUPS = ['Main Features', 'Physical Attribute', 'Warranty Information'];

export function specGroupOf(name) {
  if (/warrant/i.test(name)) return 'Warranty Information';
  if (/colou?r|dimension|weight|material|system requirement|operating system|form factor|body|finish/i.test(name)) return 'Physical Attribute';
  return 'Main Features';
}

// Rows from shared attributes plus the product's own rows (its own row wins when names match),
// grouped into sections in a fixed order, then any custom sections.
export function specSections(attributeRows, ownRows = [], warranty = '') {
  const rows = new Map();
  for (const [name, value] of attributeRows) rows.set(name.toLowerCase(), { group: specGroupOf(name), name, value });
  for (const row of ownRows) rows.set(row.name.toLowerCase(), { group: row.group || specGroupOf(row.name), name: row.name, value: row.value });
  if (warranty && ![...rows.values()].some((row) => row.group === 'Warranty Information'))
    rows.set('warranty', { group: 'Warranty Information', name: 'Warranty', value: warranty });
  const order = [...SPEC_GROUPS];
  for (const row of rows.values()) if (!order.includes(row.group)) order.push(row.group);
  return order.map((group) => ({ group, rows: [...rows.values()].filter((row) => row.group === group) })).filter((section) => section.rows.length);
}
