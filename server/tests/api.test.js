import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { createApp } from '../src/app.js';
import { migratePg } from '../src/db/pg/migrate.js';
import { today, addMonths } from '../src/utils/dates.js';

const url = process.env.TEST_DATABASE_URL || 'postgres://aasiom:aasiom_dev@127.0.0.1:5433/aasiom_test';
const pool = new pg.Pool({ connectionString: url, max: 4 });
let server, base, ctx;
before(async () => {
  const c = await pool.connect();
  try { await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;'); await migratePg(c); } finally { c.release(); }
  ctx = createApp({ pool });
  await new Promise((r) => { server = ctx.app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { server.close(); await pool.end(); });

async function call(method, path, { token, body } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
const register = async (email) => (await call('POST', '/api/auth/register', { body: { email, name: 'Tester', password: 'supersecret1' } })).body;

test('health + static client are served', async () => {
  assert.equal((await call('GET', '/api/health')).body.ok, true);
  const html = await (await fetch(base + '/')).text();
  assert.match(html, /Aasiom Books/);
});

test('register, login, me, bad credentials, weak password', async () => {
  const { token, user } = await register('a@example.com');
  assert.ok(token); assert.equal(user.email, 'a@example.com');
  assert.equal((await call('POST', '/api/auth/register', { body: { email: 'a@example.com', name: 'x', password: 'supersecret1' } })).status, 409);
  assert.equal((await call('POST', '/api/auth/register', { body: { email: 'b@example.com', name: 'x', password: 'short' } })).status, 400);
  assert.equal((await call('POST', '/api/auth/login', { body: { email: 'a@example.com', password: 'wrongpass1' } })).status, 401);
  const ok = await call('POST', '/api/auth/login', { body: { email: 'A@Example.com', password: 'supersecret1' } });
  assert.equal(ok.status, 200);
  assert.equal((await call('GET', '/api/auth/me', { token: ok.body.token })).body.name, 'Tester');
  assert.equal((await call('GET', '/api/auth/me')).status, 401);
  assert.equal((await call('GET', '/api/auth/me', { token: 'garbage' })).status, 401);
});

test('workspace lifecycle, delta sync and bootstrap round-trip', async () => {
  const { token } = await register('sync@example.com');
  const ws = (await call('POST', '/api/workspaces', { token, body: { id: 'ws1', name: 'Shop', currency: 'USD', settings: { seq: { invoice: 1 } } } })).body;
  assert.equal(ws.id, 'ws1');
  const inv = { id: 'i1', number: 'INV-0001', contactId: 'c1', date: today(), status: 'draft', lines: [{ name: 'x', qty: 1, rate: 10 }] };
  const r = await call('POST', '/api/workspaces/ws1/sync', { token, body: {
    workspace: { settings: { seq: { invoice: 2 } } },
    upserts: { contacts: [{ id: 'c1', name: 'Acme', type: 'customer' }], invoices: [inv] },
  } });
  assert.equal(r.status, 200); assert.equal(r.body.ops, 2);
  const boot = (await call('GET', '/api/bootstrap', { token })).body;
  assert.equal(boot.workspaces[0].data.invoices[0].number, 'INV-0001');
  assert.equal(boot.workspaces[0].settings.seq.invoice, 2);
  await call('POST', '/api/workspaces/ws1/sync', { token, body: { deletes: { invoices: ['i1'] } } });
  assert.equal((await call('GET', '/api/workspaces/ws1/invoices', { token })).body.length, 0);
});

test('sync is atomic: one invalid record rolls the whole batch back', async () => {
  const { token } = await register('atomic@example.com');
  await call('POST', '/api/workspaces', { token, body: { id: 'wsA', name: 'A' } });
  const r = await call('POST', '/api/workspaces/wsA/sync', { token, body: { upserts: { contacts: [{ id: 'ok1', name: 'Good', type: 'customer' }, { id: 'bad1', name: '', type: 'customer' }] } } });
  assert.equal(r.status, 400);
  assert.equal((await call('GET', '/api/workspaces/wsA/contacts', { token })).body.length, 0);
});

test('validation rejects bad records and unknown collections', async () => {
  const { token } = await register('val@example.com');
  await call('POST', '/api/workspaces', { token, body: { id: 'wsV', name: 'V' } });
  const bad = (col, rec) => call('POST', '/api/workspaces/wsV/sync', { token, body: { upserts: { [col]: [rec] } } });
  assert.equal((await bad('payments', { id: 'p1', docId: 'd', amount: -5, date: today(), kind: 'in' })).status, 400);
  assert.equal((await bad('expenses', { id: 'e1', date: '2020-13-45', amount: 5 })).status, 400);
  assert.equal((await bad('journals', { id: 'j1', date: today(), lines: [{ acc: '1', debit: 5 }, { acc: '2', credit: 4 }] })).status, 400);
  assert.equal((await bad('nonsense', { id: 'n1' })).status, 400);
  assert.equal((await bad('contacts', { id: '../evil', name: 'x', type: 'customer' })).status, 400);
});

test('users cannot see or modify each other\'s workspaces', async () => {
  const a = await register('owner@example.com'), b = await register('intruder@example.com');
  await call('POST', '/api/workspaces', { token: a.token, body: { id: 'wsOwner', name: 'Private' } });
  assert.equal((await call('GET', '/api/workspaces/wsOwner', { token: b.token })).status, 404);
  assert.equal((await call('POST', '/api/workspaces/wsOwner/sync', { token: b.token, body: { upserts: {} } })).status, 404);
  assert.equal((await call('DELETE', '/api/workspaces/wsOwner', { token: b.token })).status, 404);
  assert.equal((await call('POST', '/api/workspaces', { token: b.token, body: { id: 'wsOwner', name: 'Steal' } })).status, 409);
  assert.equal((await call('GET', '/api/bootstrap', { token: b.token })).body.workspaces.length, 0);
});

test('REST CRUD on a collection', async () => {
  const { token } = await register('crud@example.com');
  await call('POST', '/api/workspaces', { token, body: { id: 'wsC', name: 'C' } });
  const created = await call('POST', '/api/workspaces/wsC/contacts', { token, body: { name: 'Zed', type: 'vendor' } });
  assert.equal(created.status, 201); assert.ok(created.body.id);
  const id = created.body.id;
  assert.equal((await call('PUT', `/api/workspaces/wsC/contacts/${id}`, { token, body: { name: 'Zed 2', type: 'vendor' } })).body.name, 'Zed 2');
  assert.equal((await call('GET', `/api/workspaces/wsC/contacts/${id}`, { token })).body.name, 'Zed 2');
  assert.equal((await call('DELETE', `/api/workspaces/wsC/contacts/${id}`, { token })).status, 204);
  assert.equal((await call('GET', `/api/workspaces/wsC/contacts/${id}`, { token })).status, 404);
});

test('server-side recurring engine creates due invoices and expenses', async () => {
  const { token } = await register('rec@example.com');
  await call('POST', '/api/workspaces', { token, body: { id: 'wsR', name: 'R', settings: { prefix: { invoice: 'INV-' }, seq: { invoice: 5 } } } });
  await call('POST', '/api/workspaces/wsR/sync', { token, body: { upserts: { recurring: [
    { id: 'r1', kind: 'invoice', name: 'Retainer', freq: 'monthly', next: addMonths(today(), -2), status: 'active', tpl: { contactId: 'c1', lines: [{ name: 'Retainer', qty: 1, rate: 100, tax: 0 }] } },
    { id: 'r2', kind: 'expense', name: 'Hosting', freq: 'monthly', next: addMonths(today(), -1), status: 'paused', tpl: { amount: 10, category: '6400' } },
  ] } } });
  const run = await call('POST', '/api/workspaces/wsR/run-recurring', { token });
  assert.equal(run.body.created, 3); // paused profile is skipped
  const invs = (await call('GET', '/api/workspaces/wsR/invoices', { token })).body;
  assert.deepEqual(invs.map((i) => i.number).sort(), ['INV-0005', 'INV-0006', 'INV-0007']);
  assert.equal((await call('POST', '/api/workspaces/wsR/run-recurring', { token })).body.created, 0); // idempotent
  assert.equal((await call('GET', '/api/workspaces/wsR', { token })).body.settings.seq.invoice, 8);
});

test('export then import restores data into a new workspace', async () => {
  const { token } = await register('bk@example.com');
  await call('POST', '/api/workspaces', { token, body: { id: 'wsB', name: 'Backup me' } });
  await call('POST', '/api/workspaces/wsB/sync', { token, body: { upserts: { contacts: [{ id: 'k1', name: 'Kay', type: 'customer' }] } } });
  const dump = (await call('GET', '/api/export', { token })).body;
  const imp = await call('POST', '/api/import', { token, body: dump });
  assert.equal(imp.status, 201); assert.equal(imp.body.records, 1);
  const names = (await call('GET', '/api/bootstrap', { token })).body.workspaces.map((w) => w.name);
  assert.equal(names.filter((n) => n === 'Backup me').length, 2);
  assert.equal((await call('POST', '/api/import', { token, body: { nope: 1 } })).status, 400);
});

test('cannot delete the last workspace', async () => {
  const { token } = await register('last@example.com');
  await call('POST', '/api/workspaces', { token, body: { id: 'wsL', name: 'Only' } });
  assert.equal((await call('DELETE', '/api/workspaces/wsL', { token })).status, 403);
});

test('password change requires the current password', async () => {
  const { token } = await register('pw@example.com');
  assert.equal((await call('PATCH', '/api/auth/account', { token, body: { currentPassword: 'nope', newPassword: 'anotherpass1' } })).status, 401);
  assert.equal((await call('PATCH', '/api/auth/account', { token, body: { currentPassword: 'supersecret1', newPassword: 'anotherpass1' } })).status, 200);
  assert.equal((await call('POST', '/api/auth/login', { body: { email: 'pw@example.com', password: 'anotherpass1' } })).status, 200);
});

test('new document collections, credit-note refunds and recurring bills', async () => {
  const { token } = await register('docs@example.com');
  await call('POST', '/api/workspaces', { token, body: { id: 'wsD', name: 'D', settings: { prefix: { bill: 'BILL-' }, seq: { bill: 3 } } } });
  const doc = (id, n) => ({ id, number: n, contactId: 'c1', date: today(), lines: [{ name: 'x', qty: 1, rate: 5 }] });
  const r = await call('POST', '/api/workspaces/wsD/sync', { token, body: { upserts: {
    salesorders: [doc('so1', 'SO-0001')], challans: [doc('dc1', 'DC-0001')], creditnotes: [doc('cn1', 'CN-0001')],
    purchaseorders: [doc('po1', 'PO-0001')], vendorcredits: [doc('vc1', 'VC-0001')],
    pricelists: [{ id: 'pl1', name: 'Wholesale', type: 'sales' }], adjustments: [{ id: 'a1', date: today(), itemId: 'i1', qty: -2 }],
    banks: [{ id: 'bk1', name: 'Main bank' }],
    payments: [{ id: 'p1', docId: 'cn1', amount: 2, date: today(), kind: 'refund', bank: 'bk1' }],
    recurring: [{ id: 'rb', kind: 'bill', name: 'Rent', freq: 'monthly', next: addMonths(today(), -1), status: 'active', tpl: { contactId: 'c1', lines: [{ name: 'Rent', qty: 1, rate: 100 }] } }],
  } } });
  assert.equal(r.status, 200);
  assert.equal((await call('POST', '/api/workspaces/wsD/run-recurring', { token })).body.created, 2);
  const bills = (await call('GET', '/api/workspaces/wsD/bills', { token })).body;
  assert.deepEqual(bills.map((b) => b.number).sort(), ['BILL-0003', 'BILL-0004']);
});

test('file attachments: upload, list, download, limits, isolation', async () => {
  const a = await register('files-a@example.com'), b = await register('files-b@example.com');
  await call('POST', '/api/workspaces', { token: a.token, body: { id: 'wsF', name: 'F' } });
  const data = Buffer.from('hello world').toString('base64');
  const up = await call('POST', '/api/workspaces/wsF/files', { token: a.token, body: { name: 'note.txt', mime: 'text/plain', data, ownerType: 'contact', ownerId: 'c1' } });
  assert.equal(up.status, 201); assert.equal(up.body.size, 11);
  assert.equal((await call('GET', '/api/workspaces/wsF/files?ownerId=c1', { token: a.token })).body.length, 1);
  const dl = await fetch(`${base}/api/workspaces/wsF/files/${up.body.id}`, { headers: { authorization: `Bearer ${a.token}` } });
  assert.equal(await dl.text(), 'hello world');
  assert.equal((await call('POST', '/api/workspaces/wsF/files', { token: a.token, body: { name: 'cust.pdf', data, ownerType: 'customer', ownerId: 'c9' } })).status, 201);
  assert.equal((await call('POST', '/api/workspaces/wsF/files', { token: a.token, body: { name: 'evil.exe', data } })).status, 400);
  assert.equal((await call('GET', `/api/workspaces/wsF/files/${up.body.id}`, { token: b.token })).status, 404);
  for (let i = 0; i < 9; i++) await call('POST', '/api/workspaces/wsF/files', { token: a.token, body: { name: `f${i}.txt`, data, ownerType: 'contact', ownerId: 'c1' } });
  assert.equal((await call('POST', '/api/workspaces/wsF/files', { token: a.token, body: { name: 'one-too-many.txt', data, ownerType: 'contact', ownerId: 'c1' } })).status, 400);
  assert.equal((await call('DELETE', `/api/workspaces/wsF/files/${up.body.id}`, { token: a.token })).status, 204);
});
