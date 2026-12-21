import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useShop } from '../lib/store';
import { fdatetime } from '../lib/format';
import { Empty, Spinner } from '../components/ui';
import RichText from '../components/RichText';

/** A published page (warranty, refund policy…) or blog article from the admin panel. */
export function ContentPage() {
  const { section, slug } = useParams();
  const [state, setState] = useState({ loading: true });
  const shopName = useShop((s) => s.catalog?.shop?.name);
  useEffect(() => {
    let active = true;
    setState({ loading: true });
    api('shop.content', { section, slug })
      .then((page) => { if (active) setState({ page }); })
      .catch((error) => { if (active) setState({ error: error.message }); });
    return () => { active = false; };
  }, [section, slug]);
  useEffect(() => {
    if (!state.page) return;
    const previous = document.title;
    document.title = `${state.page.title} — ${shopName}`;
    return () => { document.title = previous; };
  }, [state.page, shopName]);

  const article = section === 'articles';
  if (state.loading) return <Spinner label="Loading" />;
  if (state.error) return <Empty title="This page is not available"><Link className="btn" to={article ? '/blog' : '/'}>{article ? 'See all articles' : 'Go to the shop'}</Link></Empty>;
  return <article className="content-page">
    <nav className="crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link> <span aria-hidden="true">/</span> {article ? <Link to="/blog">Blog</Link> : 'Information'}</nav>
    <header><h1>{state.page.title}</h1>{state.page.updated_at && <p className="muted">{article ? 'Published' : 'Last updated'} {fdatetime(state.page.updated_at).replace(/,.*$/, '')}</p>}</header>
    <RichText text={state.page.body} />
  </article>;
}

export function Blog() {
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    api('shop.content.list', { section: 'articles' }).then((articles) => setState({ articles })).catch((error) => setState({ error: error.message }));
  }, []);
  return <div className="blog-page">
    <nav className="crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link> <span aria-hidden="true">/</span> Blog</nav>
    <header className="page-title"><h1>Tech tips & guides</h1></header>
    {state.loading ? <Spinner label="Loading articles" /> : state.error ? <Empty title="Articles could not be loaded"><p className="muted">{state.error}</p></Empty>
      : state.articles.length ? <ul className="blog-list">{state.articles.map((a) => <li key={a.slug}>
        <Link to={`/content/articles/${a.slug}`}><time dateTime={a.updated_at}>{fdatetime(a.updated_at).replace(/,.*$/, '')}</time>
          <h2>{a.title}</h2><p>{a.excerpt}{a.excerpt.length >= 220 ? '…' : ''}</p><span className="link">Read more <span aria-hidden="true">→</span></span></Link>
      </li>)}</ul> : <Empty title="No articles yet"><p className="muted">Buying guides and tips will appear here.</p></Empty>}
  </div>;
}
