import { Link } from 'react-router-dom';
import { footerSettings, footerSocials } from '../lib/footer';
import { storePath } from '../lib/routes';
import { RetailIcon } from './retail';
import { brandLogo, brandName } from '../lib/brand';

// Store pages open inside the shop; other addresses are ordinary links.
function FooterLink({ url, children, ...props }) {
  const path = storePath(url);
  return path ? <Link to={path} {...props}>{children}</Link> : <a href={url} {...props}>{children}</a>;
}

export default function StoreFooter({ settings, shop, pages = [], blog = false }) {
  const footer = footerSettings(settings, shop);
  // Published information pages, all brands and the blog are added after the admin's own links.
  const extra = [
    ...pages.map(({ title, slug }) => ({ label: title, url: `/content/pages/${slug}` })),
    { label: 'All brands', url: '/brands' },
    ...(blog ? [{ label: 'Blog', url: '/blog' }] : []),
  ];
  footer.links = [...footer.links, ...extra.filter((link) => !footer.links.some(({ url }) => storePath(url) === link.url))];
  const socials = footerSocials.filter(([key]) => footer[key]);
  const apps = [
    [footer.play_label, footer.play_url, 'playstore'],
    [footer.app_store_label, footer.app_store_url, 'appstore'],
  ].filter(([label, url]) => label && url);
  const footerLogo = footer.logo || (footer.company === brandName ? brandLogo : '');
  const support = footer.phone || (footer.locator_url && footer.locator_title);

  // Shopping links in one column, help and policy pages in the other.
  const helpLink = /about|contact|policy|privacy|terms|condition|warranty|refund|return|delivery|shipping|faq|help/i;
  const columns = [
    ['Shop', footer.links.filter(({ label }) => !helpLink.test(label))],
    [footer.links_heading || 'Information', footer.links.filter(({ label }) => helpLink.test(label))],
  ].filter(([, links]) => links.length);
  const about = settings?.site_description || settings?.banner_text || 'Laptops, desktops, components and accessories with official warranty, delivered across Bangladesh.';

  return <footer className="store-footer store-footer-v2">
    <div className="wrap store-footer-inner">
      <div className="sf-grid">
        <section className="sf-brand">
          {footerLogo ? <img className="retail-footer-logo" src={footerLogo} alt={footer.company || shop?.name || brandName} loading="lazy" />
            : <strong className="sf-company">{footer.company}</strong>}
          <p className="sf-about">{about}</p>
          {(footer.address || footer.email || footer.phone) && <ul className="sf-contact">
            {footer.address && <li><span className="sf-ico"><RetailIcon name="pin" size={17} /></span><address>{footer.address}</address></li>}
            {footer.phone && <li><span className="sf-ico"><RetailIcon name="phone" size={17} /></span><a href={`tel:${footer.phone.replace(/[^\d+]/g, '')}`}>{footer.phone}</a></li>}
            {footer.email && <li><span className="sf-ico"><RetailIcon name="mail" size={17} /></span><a href={`mailto:${footer.email}`}>{footer.email}</a></li>}
          </ul>}
          {socials.length > 0 && <nav className="sf-socials" aria-label="Social links">
            {socials.map(([key, label]) => <a key={key} href={footer[key]} target="_blank" rel="noopener noreferrer" aria-label={label} title={label} data-net={key}>
              <RetailIcon name={key} size={18} />
            </a>)}
          </nav>}
        </section>
        {columns.map(([title, links]) => <section key={title} className="sf-col">
          <h2>{title}</h2>
          <nav className="sf-links" aria-label={title}>{links.map(({ label, url }, index) => <FooterLink key={index} url={url}>{label}</FooterLink>)}</nav>
        </section>)}
        {support && <section className="sf-col sf-support">
          <h2>{footer.support_heading || 'Support'}</h2>
          {footer.locator_url && footer.locator_title && <FooterLink className="sf-card" url={footer.locator_url}>
            <span className="sf-card-ico"><RetailIcon name="box" size={20} /></span>
            <span>{footer.locator_label && <small>{footer.locator_label}</small>}<strong>{footer.locator_title}</strong></span>
            <span className="sf-arrow" aria-hidden="true">→</span>
          </FooterLink>}
          {footer.phone && <a className="sf-card" href={`tel:${footer.phone.replace(/[^\d+]/g, '')}`}>
            <span className="sf-card-ico"><RetailIcon name="phone" size={20} /></span>
            <span><small>{footer.support_hours || 'Call us'}</small><strong>{footer.phone}</strong></span>
            <span className="sf-arrow" aria-hidden="true">→</span>
          </a>}
          {apps.length > 0 && <div className="sf-apps">
            {footer.app_prompt && <small>{footer.app_prompt}</small>}
            {apps.map(([label, url, icon]) => <a className="sf-app" key={icon} href={url}><RetailIcon name={icon} size={20} /><span>{label}</span></a>)}
          </div>}
        </section>}
      </div>
      <div className="sf-bottom">
        <span>{footer.copyright || `© ${new Date().getFullYear()} ${footer.company}. All rights reserved.`}</span>
        {footer.payment_image && <div className="sf-paybanner"><img src={footer.payment_image} alt="Pay with cards, mobile banking and internet banking via SSLCommerz" loading="lazy" onError={(event) => { event.currentTarget.parentElement.hidden = true; }} /></div>}
        <span className="sf-pay" aria-label="Ways to pay">
          {shop?.cod && <span>Cash on delivery</span>}
          {shop?.online && !footer.payment_image && <span>Card / Mobile banking</span>}
          {shop?.bkash?.enabled && <span>bKash</span>}
        </span>
        {footer.powered_by && (footer.powered_url ? <FooterLink className="sf-powered" url={footer.powered_url}>{footer.powered_by}</FooterLink> : <span className="sf-powered">{footer.powered_by}</span>)}
      </div>
    </div>
  </footer>;
}
