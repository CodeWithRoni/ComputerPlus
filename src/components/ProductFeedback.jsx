import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { customerAuth } from '../lib/customerAuth';
import { fdatetime } from '../lib/format';
import { Stars } from './ui';

async function signedIn(action, payload) {
  const { data } = await customerAuth.getSession();
  return api(action, payload, data.session?.access_token);
}

function RatingInput({ value, onChange }) {
  return <fieldset className="rating-input">
    <legend>Your rating</legend>
    {[1, 2, 3, 4, 5].map((n) => <label key={n} data-on={n <= value}>
      <input type="radio" name="rating" value={n} checked={value === n} onChange={() => onChange(n)} required />
      <span aria-hidden="true">★</span><span className="sr-only">{n} star{n === 1 ? '' : 's'}</span>
    </label>)}
  </fieldset>;
}

function Breakdown({ reviews }) {
  const total = reviews.length;
  const average = total ? reviews.reduce((sum, review) => sum + review.rating, 0) / total : 0;
  return <div className="review-summary">
    <div className="review-average"><strong>{total ? average.toFixed(1) : '–'}</strong><Stars rating={average} size={18} />
      <small>{total} review{total === 1 ? '' : 's'}</small></div>
    <ul className="review-bars" aria-label="Ratings breakdown">
      {[5, 4, 3, 2, 1].map((n) => {
        const count = reviews.filter((review) => review.rating === n).length;
        return <li key={n}><span>{n} ★</span><span className="review-bar"><span style={{ width: `${total ? (count / total) * 100 : 0}%` }} /></span><small>{count}</small></li>;
      })}
    </ul>
  </div>;
}

export default function ProductFeedback({ product, session }) {
  const [tab, setTab] = useState('reviews');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [rating, setRating] = useState(0);
  const [writing, setWriting] = useState(false);

  const load = useCallback(async () => {
    try {
      const result = await signedIn('shop.feedback', { product_id: product.id });
      setData(result);
      setError('');
    } catch (failure) { setError(failure.message); }
  }, [product.id]);
  useEffect(() => { if (session !== undefined) load(); }, [load, session]);

  async function submit(event, action) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    setBusy(true); setError(''); setNotice('');
    try {
      await signedIn(action, action === 'customer.review.save'
        ? { product_id: product.id, rating: Number(fields.rating), body: fields.body }
        : { product_id: product.id, question: fields.question });
      form.reset();
      setWriting(false);
      setNotice(action === 'customer.review.save'
        ? 'Thank you! Your review will appear after our team checks it.'
        : 'Thank you! Your question will appear here with our answer.');
      await load();
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  const reviews = data?.reviews || [];
  const questions = data?.questions || [];
  const mine = data?.mine;
  const login = <p className="feedback-login"><Link to="/account/login">Log in</Link> or <Link to="/account/register">create an account</Link> to {tab === 'reviews' ? 'write a review' : 'ask a question'}.</p>;

  return <section className="product-detail-section product-feedback" aria-label="Reviews and questions">
    <div className="feedback-tabs" role="tablist" aria-label="Customer feedback">
      {[['reviews', `Reviews (${reviews.length})`], ['questions', `Questions (${questions.length})`]].map(([id, label]) =>
        <button key={id} type="button" role="tab" id={`feedback-tab-${id}`} aria-controls={`feedback-panel-${id}`} aria-selected={tab === id}
          onClick={() => { setTab(id); setNotice(''); setError(''); }}>{label}</button>)}
    </div>
    <div className="card" role="tabpanel" id={`feedback-panel-${tab}`} aria-labelledby={`feedback-tab-${tab}`}>
      {error && <p className="form-error" role="alert">{error}</p>}
      {notice && <p className="form-notice" role="status">{notice}</p>}
      {!data && !error ? <p className="muted">Loading…</p> : tab === 'reviews' ? <>
        <div className="feedback-head">
          <Breakdown reviews={reviews} />
          <div className="feedback-cta">
            <h3>Share your experience</h3>
            {mine && !writing && <p className="muted">{mine.status === 'pending' ? 'Your review is waiting for approval.' : mine.status === 'published' ? 'Thanks for reviewing this product.' : 'Your review is not shown on this page.'}</p>}
            {!session ? login : !writing && <button type="button" className="btn btn-primary" onClick={() => { setWriting(true); setRating(mine?.rating || 0); }}>{mine ? 'Edit your review' : 'Write a review'}</button>}
          </div>
        </div>
        {session && writing && <form className="feedback-form" onSubmit={(event) => submit(event, 'customer.review.save')}>
          <RatingInput value={rating} onChange={setRating} />
          <label className="field"><span>Your review</span><textarea name="body" rows={4} maxLength={2000} required defaultValue={mine?.body || ''} placeholder="What did you like or dislike? How do you use it?" /></label>
          <div className="feedback-actions"><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Submit review'}</button>
            <button type="button" className="btn" onClick={() => setWriting(false)}>Cancel</button></div>
        </form>}
        {reviews.length ? <ul className="feedback-list">{reviews.map((review) => <li key={review.id}>
          <div className="feedback-meta"><Stars rating={review.rating} /><strong>{review.name || 'Customer'}</strong>
            {review.verified && <span className="badge badge-ok">Verified purchase</span>}<time dateTime={review.created_at}>{fdatetime(review.created_at)}</time></div>
          <p>{review.body}</p>
        </li>)}</ul> : <p className="muted">No reviews yet. Be the first to review this product.</p>}
      </> : <>
        <div className="feedback-cta feedback-cta-row">
          <div><h3>Have a question?</h3><p className="muted">Ask about compatibility, warranty or what is in the box. Our team answers here.</p></div>
        </div>
        {!session ? login : <form className="feedback-form" onSubmit={(event) => submit(event, 'customer.question.ask')}>
          <label className="field"><span>Your question</span><textarea name="question" rows={2} maxLength={500} required placeholder="For example: Does it support DDR5 memory?" /></label>
          <div className="feedback-actions"><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Ask question'}</button></div>
        </form>}
        {questions.length ? <ul className="feedback-list">{questions.map((item) => <li key={item.id}>
          <p className="feedback-question"><b aria-hidden="true">Q</b><span>{item.question}<small>{item.name} · {fdatetime(item.created_at)}</small></span></p>
          <p className="feedback-answer"><b aria-hidden="true">A</b><span>{item.answer}</span></p>
        </li>)}</ul> : <p className="muted">No questions yet.</p>}
      </>}
    </div>
  </section>;
}
