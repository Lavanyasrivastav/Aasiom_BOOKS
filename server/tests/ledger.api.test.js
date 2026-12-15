// HTTP tests for the PostgreSQL ledger API. Run with: npm run test:pg
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { createApp } from '../src/app.js';
import { migratePg } from '../src/db/pg/migrate.js';

const url = process.env.TEST_DATABASE_URL || 'postgres://aasiom:aasiom_dev@127.0.0.1:5433/aasiom_test';
const pool = new pg.Pool({ connectionString: url, max: 4 });
let server, base, ctx, alice, bob, co, cash, sales, ar;

async function call(method, path, { token, body } = {}) {
  const res = await fetch(base + path, { method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
const register = async (email) => (await call('POST', '/api/auth/register', { body: { email, name: 'T', password: 'supersecret1' } })).body.token;

before(async () => {
  const c = await pool.connect();
  try { await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;'); await migratePg(c); } finally { c.release(); }
  ctx = createApp({ pool });
  await new Promise((r) => { server = ctx.app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
  alice = await register('alice@example.com');
  bob = await register('bob@example.com');
});
after(async () => { server.close(); await pool.end(); });

test('health reports the database as up', async () => {
  const r = await call('GET', '/api/health');
  assert.equal(r.status, 200);
  assert.equal(r.body.database, 'up');
});

test('ledger endpoints require a signed-in user', async () => {
  assert.equal((await call('GET', '/api/ledger/companies')).status, 401);
});

test('owner can create a company, periods and accounts; invalid input gets 400', async () => {
  const c = await call('POST', '/api/ledger/companies', { token: alice, body: { name: 'Acme', currency: 'INR' } });
  assert.equal(c.status, 201); co = c.body.id;
  assert.equal((await call('POST', '/api/ledger/companies', { token: alice, body: { name: 'x', currency: 'rupees' } })).status, 400);
  assert.equal((await call('POST', `/api/ledger/companies/${co}/periods`, { token: alice, body: { start: '2026-04-01', end: '2027-03-31' } })).status, 201);
  cash = (await call('POST', `/api/ledger/companies/${co}/accounts`, { token: alice, body: { code: '1000', name: 'Bank', type: 'asset' } })).body.id;
  ar = (await call('POST', `/api/ledger/companies/${co}/accounts`, { token: alice, body: { code: '1200', name: 'AR', type: 'asset' } })).body.id;
  sales = (await call('POST', `/api/ledger/companies/${co}/accounts`, { token: alice, body: { code: '4000', name: 'Sales', type: 'income' } })).body.id;
  assert.equal((await call('POST', `/api/ledger/companies/${co}/accounts`, { token: alice, body: { code: '1000', name: 'Dup', type: 'asset' } })).status, 409);
});

test('another user cannot see or post to the company (404, no leak)', async () => {
  assert.equal((await call('GET', `/api/ledger/companies/${co}/accounts`, { token: bob })).status, 404);
  const r = await call('POST', `/api/ledger/companies/${co}/journals`, { token: bob, body: { idempotencyKey: 'bob-attempt-1', entryDate: '2026-12-10', sourceType: 'invoice', sourceId: 'x', lines: [] } });
  assert.equal(r.status, 404);
});

test('balanced journal posts; replay returns the same journal; trial balance balances', async () => {
  const body = { idempotencyKey: 'inv-0001-post', entryDate: '2026-12-10', sourceType: 'invoice', sourceId: 'INV-0001',
    lines: [{ accountId: ar, side: 'D', amountMinor: 118000 }, { accountId: sales, side: 'C', amountMinor: 118000 }] };
  const first = await call('POST', `/api/ledger/companies/${co}/journals`, { token: alice, body });
  assert.equal(first.status, 201);
  const again = await call('POST', `/api/ledger/companies/${co}/journals`, { token: alice, body });
  assert.equal(again.status, 200);
  assert.equal(again.body.journalId, first.body.journalId);
  const tb = await call('GET', `/api/ledger/companies/${co}/trial-balance?asOf=2026-12-31`, { token: alice });
  assert.equal(tb.body.totals.balanced, true);
  assert.equal(tb.body.totals.debit, 118000);
});

test('unbalanced journal returns 422 with code UNBALANCED', async () => {
  const r = await call('POST', `/api/ledger/companies/${co}/journals`, { token: alice, body: { idempotencyKey: 'bad-journal-1', entryDate: '2026-12-10', sourceType: 'invoice', sourceId: 'INV-BAD',
    lines: [{ accountId: ar, side: 'D', amountMinor: 100 }, { accountId: sales, side: 'C', amountMinor: 99 }] } });
  assert.equal(r.status, 422);
  assert.equal(r.body.code, 'UNBALANCED');
});

test('posting into a locked period returns 409 PERIOD_LOCKED, and locking works', async () => {
  await call('POST', `/api/ledger/companies/${co}/periods`, { token: alice, body: { start: '2025-04-01', end: '2026-03-31' } });
  assert.equal((await call('POST', `/api/ledger/companies/${co}/periods/2025-04-01/lock`, { token: alice })).status, 200);
  const r = await call('POST', `/api/ledger/companies/${co}/journals`, { token: alice, body: { idempotencyKey: 'locked-post-1', entryDate: '2025-09-01', sourceType: 'invoice', sourceId: 'L',
    lines: [{ accountId: ar, side: 'D', amountMinor: 5 }, { accountId: sales, side: 'C', amountMinor: 5 }] } });
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'PERIOD_LOCKED');
});

test('reversal via the API nets the account back to its prior balance', async () => {
  const before = (await call('GET', `/api/ledger/companies/${co}/trial-balance?asOf=2026-12-31`, { token: alice })).body.accounts.find((a) => a.code === '1200');
  const orig = await call('POST', `/api/ledger/companies/${co}/journals`, { token: alice, body: { idempotencyKey: 'rev-src-001', entryDate: '2026-12-11', sourceType: 'invoice', sourceId: 'INV-R',
    lines: [{ accountId: ar, side: 'D', amountMinor: 7000 }, { accountId: sales, side: 'C', amountMinor: 7000 }] } });
  const rev = await call('POST', `/api/ledger/companies/${co}/journals/${orig.body.journalId}/reverse`, { token: alice, body: { idempotencyKey: 'rev-src-001-r', entryDate: '2026-12-12' } });
  assert.equal(rev.status, 201);
  const after = (await call('GET', `/api/ledger/companies/${co}/trial-balance?asOf=2026-12-31`, { token: alice })).body.accounts.find((a) => a.code === '1200');
  assert.equal(after.debit - after.credit, before.debit - before.credit);   // the reversal nets the 7000 back out
});
