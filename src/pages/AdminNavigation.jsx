import { useEffect, useRef, useState } from 'react';

// The menu, in the order a shop works: sell (orders, products, customers), grow (marketing, content),
// measure (reports), then set up (settings, team, system). Page ids stay the same; only labels and order change.
const sections = [
  ['dashboard', 'Dashboard', [['overview', 'Overview'], ['monitoring', 'Live Activity']], 'Store'],
  ['orders', 'Orders', [['orders', 'All Orders'], ['returns', 'Returns & Exchanges'], ['documents', 'Invoices & Packing Slips']], 'Store'],
  ['catalog', 'Products', [['products', 'All Products'], ['taxonomy', 'Categories & Brands'], ['feedback', 'Reviews & Questions']], 'Store'],
  ['crm', 'Customers', [['customers', 'All Customers'], ['segments', 'Segments'], ['tickets', 'Support Tickets']], 'Store'],
  ['marketing', 'Marketing', [['coupons', 'Coupons'], ['flashDeal', 'Flash Deal'], ['banners', 'Homepage Banners'], ['campaigns', 'Campaigns']], 'Grow'],
  ['content', 'Content', [['pages', 'Pages'], ['articles', 'Blog Articles'], ['media', 'Media Library'], ['footer', 'Footer']], 'Grow'],
  ['financials', 'Reports', [['reports', 'Sales Reports'], ['ledger', 'Payments'], ['taxShipping', 'Tax & Delivery'], ['payouts', 'Payouts']], 'Grow'],
  ['settings', 'Settings', [['settings', 'Store Settings'], ['gateways', 'Payment Methods'], ['shipping', 'Delivery Charges'], ['couriers', 'Couriers'],
    ['taxRules', 'Tax'], ['messaging', 'Email & SMS'], ['registrationEmail', 'Signup Email'], ['notifications', 'Team Notes']], 'Setup'],
  ['access', 'Team & Security', [['adminUsers', 'Administrators'], ['roles', 'Roles & Permissions'], ['activity', 'Activity Log']], 'Setup'],
  ['maintenance', 'System', [['health', 'System Health'], ['backup', 'Backup & Restore'], ['cache', 'Storefront Cache']], 'Setup'],
];

export const adminPageTitles = Object.fromEntries(sections.flatMap(([, , pages]) => pages));
/** The menu group a page belongs to, for the page's breadcrumb. */
export const adminPageGroup = Object.fromEntries(sections.flatMap(([, title, pages]) => pages.map(([id]) => [id, title])));

export default function AdminNavigation({ current, select, Icon }) {
  const toggle = useRef(null);
  const closeButton = useRef(null);
  const activeGroup = sections.find(([, , pages]) => pages.some(([id]) => id === current))?.[0];
  const [expanded, setExpanded] = useState(activeGroup);
  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect(() => { setExpanded(activeGroup); }, [activeGroup]);

  useEffect(() => { if (mobileOpen) closeButton.current?.focus(); }, [mobileOpen]);

  return <>
    <button ref={toggle} type="button" className="console-menu-toggle" aria-expanded={mobileOpen} aria-controls="admin-menu"
      onClick={() => setMobileOpen((open) => !open)}><Icon name="menu" /> Menu</button>
    {mobileOpen && <button type="button" className="console-menu-backdrop" aria-label="Close admin menu" tabIndex={-1} onClick={() => { setMobileOpen(false); toggle.current?.focus(); }} />}
    <nav onKeyDown={(event) => {
      if (event.key === 'Escape' && mobileOpen) {
        setMobileOpen(false);
        toggle.current?.focus();
      }
    }} id="admin-menu" aria-label="Admin sections" className={`console-nav console-group-nav ${mobileOpen ? 'is-open' : ''}`}>
      <button type="button" ref={closeButton} className="console-drawer-close" onClick={() => {
        setMobileOpen(false);
        toggle.current?.focus();
      }}>Close menu</button>
      {sections.map(([id, title, pages, area], index) => <section className="console-nav-group" key={id}>
        {area !== sections[index - 1]?.[3] && <p className="console-nav-area">{area}</p>}
        <button className="console-nav-heading" type="button" aria-expanded={expanded === id} aria-controls={`admin-nav-${id}`}
          data-current={activeGroup === id} onClick={() => setExpanded((open) => open === id ? '' : id)}>
          <span className="console-nav-icon" data-group={id}><Icon name={`nav-${id}`} size={20} /></span><span className="console-nav-label">{title}</span><span className="console-chevron"><Icon name="chevron" size={14} /></span>
        </button>
        {/* Kept on the page so it can slide open; "inert" hides it from keyboard and screen readers while closed. */}
        <div className="console-submenu-wrap" data-open={expanded === id} {...(expanded !== id ? { inert: '' } : {})}>
        <ul className="console-submenu" id={`admin-nav-${id}`}>
          {pages.map(([page, label]) => <li key={page}><button className="console-submenu-button" type="button" aria-current={page === current ? 'page' : undefined} onClick={() => {
            select(page);
            if (mobileOpen) toggle.current?.focus();
            setMobileOpen(false);
          }}>{label}</button></li>)}
        </ul>
        </div>
      </section>)}
    </nav>
  </>;
}
