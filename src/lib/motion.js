// A soft ring where every click lands, on anything clickable, in the shop and the admin panel.
// Drawn in its own layer at the pointer, so it never changes the size or position of the page.
const CLICKABLE = 'button, a[href], [role="button"], summary, label, select, input[type="checkbox"], input[type="radio"], .pcard, .dash-kpi, tr[onclick]';

export function installClickFeedback() {
  if (typeof window === 'undefined' || window.__clickFeedback) return;
  window.__clickFeedback = true;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  document.addEventListener('pointerdown', (event) => {
    if (reduce?.matches || event.button !== 0) return;
    const target = event.target instanceof Element && event.target.closest(CLICKABLE);
    if (!target || target.matches(':disabled, [aria-disabled="true"]')) return;
    const ring = document.createElement('span');
    ring.className = 'click-ring';
    ring.style.left = `${event.clientX}px`;
    ring.style.top = `${event.clientY}px`;
    document.body.appendChild(ring);
    const animation = ring.animate([
      { transform: 'translate(-50%, -50%) scale(.25)', opacity: .9 },
      { transform: 'translate(-50%, -50%) scale(1)', opacity: 0 },
    ], { duration: 600, easing: 'cubic-bezier(.2, .7, .2, 1)' });
    animation.onfinish = () => ring.remove();
    setTimeout(() => ring.remove(), 900);
  }, { capture: true, passive: true });
}
