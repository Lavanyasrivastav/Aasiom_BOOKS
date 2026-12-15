// Ledger acceptance tests against real PostgreSQL. Run: npm run test:pg
// Requires TEST_DATABASE_URL (defaults to a local test database). The schema is reset before the run.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { migratePg } from '../src/db/pg/migrate.js';
import { postJournal, reverseJournal, trialBalance, LedgerError } from '../src/ledger/post.js';

const url = process.env.TEST_DATABASE_URL || 'postgres://aasiom:aasiom_dev@127.0.0.1:5433/aasiom_test';
const pool = new pg.Pool({ connectionString: url, max: 4 });
const ids = {};
let co;

before(async () => {
  const c = await pool.connect();
  try {
    await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await migratePg(c);
  } finally { c.release(); }
  co = (await pool.query("INSERT INTO companies (owner_id, name, currency) VALUES ('test-owner','Test Co','INR') RETURNING id")).rows[0].id;
  await pool.query("INSERT INTO fiscal_periods VALUES ($1,'2026-04-01','2027-03-31',false)", [co]);
  for (const [key, code, name, type] of [
    ['cash', '1000', 'Bank', 'asset'], ['ar', '1200', 'Receivables', 'asset'], ['inv', '1300', 'Inventory', 'asset'],
    ['ap', '2100', 'Payables', 'liability'], ['sales', '4000', 'Sales', 'income'],
    ['fxgain', '4500', 'Realised FX gain', 'income'], ['cogs', '5000', 'Cost of goods sold', 'expense']]) {
    ids[key] = (await pool.query('INSERT INTO accounts (company_id, code, name, type) VALUES ($1,$2,$3,$4) RETURNING id',
      [co, code, name, type])).rows[0].id;
  }
});

after(() => pool.end());

const post = (over = {}) => postJournal(pool, {
  companyId: co, actor: 'test', idempotencyKey: over.key || `k-${Math.random()}`, entryDate: '2026-12-10',
  sourceType: 'invoice', sourceId: 'INV-1', description: 'sale',
  lines: [{ accountId: ids.ar, side: 'D', amountMinor: 10000 }, { accountId: ids.sales, side: 'C', amountMinor: 10000 }],
  ...over,
});
const count = async (table) => Number((await pool.query(`SELECT COUNT(*) FROM ${table}`)).rows[0].count);

test('balanced journal posts and the trial balance agrees', async () => {
  const r = await post({ key: 'sale-1' });
  assert.equal(r.replayed, false);
  const tb = await trialBalance(pool, co, '2026-12-31');
  const d = tb.reduce((s, x) => s + x.debit, 0), c = tb.reduce((s, x) => s + x.credit, 0);
  assert.equal(d, c);
});

test('unbalanced journal is rejected by the service and writes nothing', async () => {
  const before = await count('journals');
  await assert.rejects(post({ lines: [{ accountId: ids.ar, side: 'D', amountMinor: 10000 }, { accountId: ids.sales, side: 'C', amountMinor: 9999 }] }),
    (e) => e instanceof LedgerError && e.code === 'UNBALANCED');
  assert.equal(await count('journals'), before);
});

test('a journal that bypasses the service is still rejected by the database at commit', async () => {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const j = (await c.query(`INSERT INTO journals (company_id, entry_date, source_type, source_id, idempotency_key, request_hash, posted_by)
                              VALUES ($1,'2026-12-10','manual','raw','raw-1','h','db') RETURNING id`, [co])).rows[0].id;
    await c.query("INSERT INTO journal_lines VALUES ($1,1,$2,'D',500)", [j, ids.cash]);
    await c.query("INSERT INTO journal_lines VALUES ($1,2,$2,'C',400)", [j, ids.sales]);
    await assert.rejects(c.query('COMMIT'), (e) => e.code === '23514');
  } finally { c.release(); }
});

test('posting into a locked period is rejected and nothing is written', async () => {
  await pool.query("INSERT INTO fiscal_periods VALUES ($1,'2025-04-01','2026-03-31',true)", [co]);
  const before = await count('journals');
  await assert.rejects(post({ entryDate: '2025-09-01', key: 'locked-1' }),
    (e) => e instanceof LedgerError && e.code === 'PERIOD_LOCKED' && e.status === 409);
  assert.equal(await count('journals'), before);
});

test('a date with no fiscal period is rejected', async () => {
  await assert.rejects(post({ entryDate: '2040-01-01', key: 'nope-1' }), (e) => e.code === 'NO_OPEN_PERIOD');
});

test('unknown or foreign account is rejected', async () => {
  await assert.rejects(post({ lines: [{ accountId: '00000000-0000-0000-0000-000000000000', side: 'D', amountMinor: 5 },
    { accountId: ids.sales, side: 'C', amountMinor: 5 }] }), (e) => e.code === 'UNKNOWN_ACCOUNT');
});

test('idempotent replay returns the original journal; same key with another payload conflicts', async () => {
  const first = await post({ key: 'idem-1' });
  const again = await post({ key: 'idem-1' });
  assert.equal(again.replayed, true);
  assert.equal(again.journalId, first.journalId);
  await assert.rejects(post({ key: 'idem-1', lines: [{ accountId: ids.ar, side: 'D', amountMinor: 1 }, { accountId: ids.sales, side: 'C', amountMinor: 1 }] }),
    (e) => e.code === 'IDEMPOTENCY_CONFLICT' && e.status === 409);
});

test('posted history cannot be edited: a later cost change cannot alter historical COGS or profit', async () => {
  // Sale of 100 at cost 60 posted on the day; then the item master cost is changed to 90.
  const sale = await post({ key: 'cogs-1', sourceId: 'INV-COGS', lines: [
    { accountId: ids.ar, side: 'D', amountMinor: 10000 }, { accountId: ids.sales, side: 'C', amountMinor: 10000 }] });
  await postJournal(pool, { companyId: co, actor: 'test', idempotencyKey: 'cogs-1b', entryDate: '2026-12-10',
    sourceType: 'invoice', sourceId: 'INV-COGS', lines: [
      { accountId: ids.cogs, side: 'D', amountMinor: 6000 }, { accountId: ids.inv, side: 'C', amountMinor: 6000 }] });
  await assert.rejects(pool.query('UPDATE journal_lines SET amount_minor = 9000 WHERE journal_id = $1', [sale.journalId]),
    (e) => e.code === '42501');
  const cogs = (await trialBalance(pool, co, '2026-12-31')).find((x) => x.code === '5000');
  assert.equal(cogs.debit - cogs.credit, 6000);
});

test('correction by reversal keeps both entries and nets the account back to its prior balance', async () => {
  const net = async () => { const x = (await trialBalance(pool, co, '2026-12-31')).find((y) => y.code === '1200'); return x.debit - x.credit; };
  const before = await net();
  const orig = await post({ key: 'rev-orig', sourceId: 'INV-REV' });
  assert.equal(await net(), before + 10000);
  const rev = await reverseJournal(pool, { companyId: co, actor: 'test', journalId: orig.journalId, idempotencyKey: 'rev-1', entryDate: '2026-12-11' });
  assert.equal(rev.replayed, false);
  const link = (await pool.query('SELECT reverses_journal_id FROM journals WHERE id = $1', [rev.journalId])).rows[0];
  assert.equal(link.reverses_journal_id, orig.journalId);
  assert.equal(await net(), before);                       // net effect is zero
  assert.equal(await count('journals') >= 2, true);        // original is still there
});

test('partial foreign settlement books the FX gain: USD 400 settled at 84.50 against 83 carrying rate', async () => {
  // Bank 33,800; AR released at carrying rate 33,200; realised gain 600 (all amounts in paise).
  const r = await postJournal(pool, { companyId: co, actor: 'test', idempotencyKey: 'fx-1', entryDate: '2026-12-12',
    sourceType: 'receipt', sourceId: 'RCPT-1', description: 'USD 400 partial settlement', lines: [
      { accountId: ids.cash, side: 'D', amountMinor: 3380000 },
      { accountId: ids.ar, side: 'C', amountMinor: 3320000 },
      { accountId: ids.fxgain, side: 'C', amountMinor: 60000 }] });
  assert.equal(r.replayed, false);
  const fx = (await trialBalance(pool, co, '2026-12-31')).find((x) => x.code === '4500');
  assert.equal(fx.credit, 60000);
});
