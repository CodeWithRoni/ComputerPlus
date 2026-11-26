import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../lib/api';

export default function StoreContent() {
  const { section, slug } = useParams();
  const [page, setPage] = useState(undefined);
  useEffect(() => {
    let active = true;
    setPage(undefined);
    api('shop.content', { section, slug }).then(
      (data) => { if (active) setPage(data); },
      () => { if (active) setPage(null); },
    );
    return () => { active = false; };
  }, [section, slug]);
  if (page === undefined) return <p role="status">Loading…</p>;
  if (!page) return <h1>Page not found</h1>;
  return <article><h1>{page.title}</h1><p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{page.body}</p></article>;
}
