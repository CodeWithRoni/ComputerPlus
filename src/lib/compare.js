import { create } from 'zustand';
import { API_URL } from '../config';

const KEY = `computer_plus_compare:${API_URL}`;
export const COMPARE_LIMIT = 4;

function saved() {
  try {
    const ids = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(ids) ? ids.filter((id) => typeof id === 'string').slice(0, COMPARE_LIMIT) : [];
  } catch { return []; }
}
function store(ids) { try { localStorage.setItem(KEY, JSON.stringify(ids)); } catch { /* private mode */ } }

/** Products picked for side-by-side comparison (up to four), kept in this browser. */
export const useCompare = create((set, get) => ({
  ids: saved(),
  /** Returns '' when done, or a message when the list is already full. */
  toggle(id) {
    const { ids } = get();
    if (ids.includes(id)) {
      const next = ids.filter((item) => item !== id);
      store(next); set({ ids: next });
      return '';
    }
    if (ids.length >= COMPARE_LIMIT) return `You can compare up to ${COMPARE_LIMIT} products. Remove one first.`;
    const next = [...ids, id];
    store(next); set({ ids: next });
    return '';
  },
  remove(id) { const next = get().ids.filter((item) => item !== id); store(next); set({ ids: next }); },
  clear() { store([]); set({ ids: [] }); },
}));

/** Attribute name → option names for one product, in the catalog's attribute order. */
// Specifications shoppers look at most come first (filters, key features); any other follows in name order.
const SPEC_ORDER = ['Processor', 'RAM', 'Memory Type', 'Storage Capacity', 'Storage Type', 'Graphics', 'Graphics Memory', 'Display Size',
  'Resolution', 'Refresh Rate', 'Panel Type', 'CPU Socket', 'Form Factor', 'Power', 'Efficiency', 'UPS Capacity', 'Wi-Fi Standard',
  'Connectivity', 'Printer Type', 'Print Color', 'Operating System', 'Color', 'Warranty'];
export const filterRank = (name) => { const index = SPEC_ORDER.indexOf(name); return index === -1 ? SPEC_ORDER.length : index; };

export function productSpecs(product, attributes = []) {
  const chosen = new Set(product.attribute_value_ids || []);
  return attributes.map((attribute) => [attribute.name, attribute.values.filter((value) => chosen.has(value.id)).map((value) => value.name)])
    .filter(([, values]) => values.length);
}
