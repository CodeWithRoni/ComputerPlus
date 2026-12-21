// Product reviews and customer questions.
// Reviews are published by an administrator; questions appear once they are answered and published.
import { randomUUID } from 'node:crypto';
import { pool, query } from './db.js';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const statuses = ['pending', 'published', 'hidden'];

// "Rahim Uddin" is shown as "Rahim U."
const shortName = "trim(coalesce(a.profile->>'first_name', '') || ' ' || left(coalesce(a.profile->>'last_name', ''), 1) || case when coalesce(a.profile->>'last_name', '') <> '' then '.' else '' end)";
const delivered = `exists (select 1 from orders o join order_items i on i.order_no = o.order_no
  where o.customer_id = r.account_id and o.status = 'delivered' and i.product_id = r.product_id)`;

function text(value, max, label) {
  const result = String(value ?? '').trim().replace(/\r\n/g, '\n');
  if (!result) throw new Error(`Write your ${label}`);
  if (result.length > max) throw new Error(`Keep your ${label} under ${max} characters`);
  return result;
}

async function productFor(id) {
  const [product] = await query(pool, 'select id from products where id = $1 and active', [String(id || '')]);
  if (!product) throw new Error('This product is not available');
  return product.id;
}

/** Published reviews and answered questions for one product, and the signed-in customer's own review. */
export async function productFeedback({ product_id }, customerId) {
  const id = String(product_id || '');
  const [reviews, questions, mine] = await Promise.all([
    query(pool, `select r.id, r.rating, r.body, r.created_at, ${shortName} as name, ${delivered} as verified
      from product_reviews r join accounts a on a.id = r.account_id
      where r.product_id = $1 and r.status = 'published' order by r.created_at desc, r.id limit 100`, [id]),
    query(pool, `select q.id, q.question, q.answer, q.created_at, q.answered_at,
      coalesce(nullif(trim(a.profile->>'first_name'), ''), 'Customer') as name
      from product_questions q left join accounts a on a.id = q.account_id
      where q.product_id = $1 and q.status = 'published' and q.answer <> '' order by q.created_at desc, q.id limit 100`, [id]),
    customerId ? query(pool, 'select rating, body, status from product_reviews where product_id = $1 and account_id = $2', [id, customerId]) : [],
  ]);
  return { reviews, questions, mine: mine[0] || null };
}

export async function saveReview(payload, customerId) {
  const productId = await productFor(payload.product_id);
  const rating = Number(payload.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new Error('Choose a rating from 1 to 5 stars');
  const body = text(payload.body, 2000, 'review');
  // Editing a review sends it back for approval.
  await query(pool, `insert into product_reviews (id, product_id, account_id, rating, body) values ($1, $2, $3, $4, $5)
    on conflict (product_id, account_id) do update set rating = excluded.rating, body = excluded.body,
      status = 'pending', created_at = now()`, [randomUUID(), productId, customerId, rating, body]);
  return { status: 'pending' };
}

export async function askQuestion(payload, customerId) {
  const productId = await productFor(payload.product_id);
  const question = text(payload.question, 500, 'question');
  const [{ count }] = await query(pool, "select count(*) as count from product_questions where account_id = $1 and status = 'pending'", [customerId]);
  if (count >= 10) throw new Error('You have 10 questions waiting for an answer. Please wait for a reply before asking more.');
  await query(pool, 'insert into product_questions (id, product_id, account_id, question) values ($1, $2, $3, $4)',
    [randomUUID(), productId, customerId, question]);
  return { status: 'pending' };
}

/** Average rating and review count for every product that has published reviews. */
export async function ratingSummary(db = pool) {
  const rows = await query(db, `select product_id, round(avg(rating)::numeric, 1) as rating, count(*) as reviews
    from product_reviews where status = 'published' group by product_id`);
  return new Map(rows.map(({ product_id, rating, reviews }) => [product_id, { rating, reviews }]));
}

export async function feedbackAdmin(action, p) {
  const kind = p.kind === 'questions' ? 'questions' : 'reviews';
  const table = kind === 'questions' ? 'product_questions' : 'product_reviews';
  switch (action) {
    case 'list': {
      const status = statuses.includes(p.status) ? p.status : 'pending';
      const columns = kind === 'questions' ? 'q.question, q.answer, q.answered_at' : 'q.rating, q.body';
      return query(pool, `select q.id, q.product_id, q.status, q.created_at, ${columns}, p.name as product,
        trim(coalesce(a.profile->>'first_name', '') || ' ' || coalesce(a.profile->>'last_name', '')) as customer, a.email
        from ${table} q left join products p on p.id = q.product_id left join accounts a on a.id = q.account_id
        where q.status = $1 order by q.created_at desc, q.id limit 200`, [status]);
    }
    case 'counts':
      return query(pool, `select 'reviews' as kind, status, count(*) as count from product_reviews group by status
        union all select 'questions', status, count(*) from product_questions group by status`);
    case 'moderate': {
      if (!uuid.test(String(p.id || '')) || !statuses.includes(p.status)) throw new Error('Choose a valid entry and status');
      if (kind === 'questions') {
        const answer = p.answer === undefined ? undefined : String(p.answer).trim();
        if (answer !== undefined && answer.length > 2000) throw new Error('Keep the answer under 2000 characters');
        const [row] = await query(pool, `update product_questions set status = $2, answer = coalesce($3, answer),
          answered_at = case when $3::text <> '' and $3::text is distinct from answer then now() else answered_at end
          where id = $1 and ($2 <> 'published' or coalesce($3, answer) <> '') returning id`, [p.id, p.status, answer ?? null]);
        if (row) return { id: p.id };
        const [exists] = await query(pool, 'select id from product_questions where id = $1', [p.id]);
        throw new Error(exists ? 'Write an answer before publishing the question' : 'This question no longer exists');
      }
      const [row] = await query(pool, 'update product_reviews set status = $2 where id = $1 returning id', [p.id, p.status]);
      if (!row) throw new Error('This review no longer exists');
      return { id: p.id };
    }
    case 'delete': {
      if (!uuid.test(String(p.id || ''))) throw new Error('Choose a valid entry');
      await query(pool, `delete from ${table} where id = $1`, [p.id]);
      return { id: p.id };
    }
    default: throw new Error('Unknown feedback action');
  }
}
