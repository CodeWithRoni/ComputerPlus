// Empties the test database before a run. Refuses any database whose name does not end in "_test",
// so the real store can never be wiped by mistake.
import pg from 'pg';

const url = process.env.TEST_DATABASE_URL || '';
const name = (() => { try { return decodeURIComponent(new URL(url).pathname.slice(1)); } catch { return ''; } })();
if (!/_test$/.test(name)) {
  console.error('Set TEST_DATABASE_URL to a database whose name ends in _test (for example computerplus_test).');
  process.exit(2);
}
const client = new pg.Client({ connectionString: url });
await client.connect();
await client.query('drop schema if exists public cascade; create schema public;');
await client.end();
console.log(`Emptied ${name}.`);
