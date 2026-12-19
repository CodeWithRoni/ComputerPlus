import pg from 'pg';

// Money columns (numeric) and counts (bigint) come back as JavaScript numbers, as the API has always sent them.
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (value) => Number(value));
pg.types.setTypeParser(pg.types.builtins.INT8, (value) => Number(value));

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.DATABASE_POOL_SIZE || 10),
  idleTimeoutMillis: 30000,
});
pool.on('error', (error) => console.error('PostgreSQL pool error:', error.code || error.message));

/** Rows of a statement. `db` is the pool or a transaction client. */
export async function query(db, sql, params = []) {
  return (await db.query(sql, params)).rows;
}

/** Number of rows a write statement changed. */
export async function changed(db, sql, params = []) {
  return (await db.query(sql, params)).rowCount;
}

export async function transaction(work) {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const result = await work(client);
    await client.query('commit');
    client.release();
    return result;
  } catch (error) {
    try {
      await client.query('rollback');
      client.release();
    } catch {
      client.release(true);
    }
    throw error;
  }
}

export const uniqueViolation = (error) => error?.code === '23505';
export const foreignKeyViolation = (error) => error?.code === '23503';
