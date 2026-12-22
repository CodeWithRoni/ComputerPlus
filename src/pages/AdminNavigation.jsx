import { useEffect, useRef, useState } from 'react';

const sections = [
  ['dashboard', 'Dashboard', [['overview', 'Overview'], ['monitoring', 'Live Activity']]],
  ['catalog', 'Catalog', [['products', 'Products & Inventory'], ['taxonomy', 'Categories'], ['feedback', 'Reviews & Questions']]],
  ['orders', 'Orders', [['orders', 'All Orders'], ['documents', 'Invoices & Packing Slips'], ['returns', 'Returns & Exchanges']]],
  ['crm', 'Customers', [['customers', 'Directory'], ['segments', 'Segments'], ['tickets', 'Support Tickets']]],
  ['marketing', 'Marketing', [['coupons', 'Coupons'], ['flashDeal', 'Flash Deal'], ['banners', 'Storefront Banners'], ['campaigns', 'Email & SMS Campaigns']]],
  ['content', 'Content', [['pages', 'Pages'], ['articles', 'Articles'], ['media', 'Media Library'], ['footer', 'Footer Settings']]],
  ['financials', 'Finance', [['reports', 'Sales Reports'], ['taxShipping', 'Tax & Shipping Report'], ['ledger', 'Payment Ledger'], ['payouts', 'Payouts']]],
  ['settings', 'Settings', [['settings', 'General Settings'], ['messaging', 'Email & SMS Gateway'], ['registrationEmail', 'Signup Email'], ['gateways', 'Payment Gateways'], ['couriers', 'Courier Services'], ['shipping', 'Delivery Zones'], ['taxRules', 'Tax Rules'], ['notifications', 'Notifications']]],
  ['access', 'Access & Security', [['adminUsers', 'Administrators'], ['roles', 'Roles & Permissions'], ['activity', 'Activity Logs']]],
  ['maintenance', 'Maintenance', [['health', 'System Health'], ['backup', 'Backup & Restore'], ['cache', 'Storefront Cache']]],
];

export const adminPageTitles = Object.fromEntries(sections.flatMap(([, , pages]) => pages));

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
      {sections.map(([id, title, pages]) => <section className="console-nav-group" key={id}>
        <button className="console-nav-heading" type="button" aria-expanded={expanded === id} aria-controls={`admin-nav-${id}`}
          data-current={activeGroup === id} onClick={() => setExpanded((open) => open === id ? '' : id)}>
          <span className="console-nav-icon" data-group={id}><Icon name={`nav-${id}`} size={20} /></span><span className="console-nav-label">{title}</span><span className="console-chevron"><Icon name="chevron" size={14} /></span>
        </button>
        <ul className="console-submenu" id={`admin-nav-${id}`} hidden={expanded !== id}>
          {pages.map(([page, label]) => <li key={page}><button className="console-submenu-button" type="button" aria-current={page === current ? 'page' : undefined} onClick={() => {
            select(page);
            if (mobileOpen) toggle.current?.focus();
            setMobileOpen(false);
          }}>{label}</button></li>)}
        </ul>
      </section>)}
    </nav>
  </>;
}
