// Store addresses are plain paths (/p/<id>, /products?g=…). Earlier versions used #/… addresses, which may
// still be in saved links, footer settings, emails and bookmarks; they are moved to the plain path.

/** "/products?g=x" or "#/products?g=x" → "/products?g=x"; anything else (https://…, mailto:) → "". */
export function storePath(url) {
  const text = String(url || '');
  if (text.startsWith('#/')) return text.slice(1);
  if (text.startsWith('/') && !text.startsWith('//')) return text;
  return '';
}

function moveNow() {
  const { hash } = window.location;
  if (!hash.startsWith('#/')) return false;
  window.history.replaceState(window.history.state, '', hash.slice(1));
  return true;
}

/** Runs once before the shop starts, and again whenever an old #/ link is clicked. */
export function movePathFromHash() {
  moveNow();
  window.addEventListener('hashchange', () => {
    // Tell the router the address changed.
    if (moveNow()) window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
  });
}
