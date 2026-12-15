// Server-side rules from the master plan (P01–P07, P18). Run with: npm run test:pg
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { createApp } from '../src/app.js';
import { migratePg } from '../src/db/pg/migrate.js';

const url = process.env.TEST_DATABASE_URL || 'postgres://aasiom:aasiom_dev@127.0.0.1:5433/aasiom_test';
const pool = new pg.Pool({ connectionString: url, max: 4 });
let server, base, token, ws;

async function call(method, path, { body } = {}) {
  const res = await fetch(base + path, { method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
const sync = (body) => call('POST', `/api/workspaces/${ws}/sync`, { body });
const line = (qty, rate) => ({ itemId: 'i1', qty, rate, tax: 0, disc: 0 });
const inv = (over) => ({ id: 'inv-' + Math.random().toString(36).slice(2, 8), number: 'INV-1', contactId: 'c1', date: '2026-04-10', status: 'sent', lines: [line(1, 100)], ...over });

before(async () => {
  const c = await pool.connect();
  try { await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;'); await migratePg(c); } finally { c.release(); }

  const built = createApp({ pool });
  await new Promise((r) => { server = built.app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
  token = (await call('POST', '/api/auth/register', { body: { email: 'plan@example.com', name: 'T', password: 'supersecret1' } })).body.token;
  ws = 'ws-plan';
  await call('POST', '/api/workspaces', { body: { id: ws, name: 'Plan', currency: 'INR' } });
  await sync({ upserts: { banks: [{ id: 'b1', name: 'Bank' }], items: [{ id: 'i1', name: 'Widget', type: 'goods', cost: 60 }], contacts: [{ id: 'c1', name: 'Customer', type: 'customer' }] } });
});
after(async () => { server.close(); await pool.end(); });


test('P01: a sync write dated inside a locked period is rejected', async () => {
  assert.equal((await sync({ workspace: { settings: { lockDate: '2026-06-30' } } })).status, 200);
  const r = await sync({ upserts: { invoices: [inv({ id: 'locked1', date: '2026-03-01' })] } });
  assert.equal(r.status, 409);
});

test('P01b: after the lock is removed the same write succeeds', async () => {
  await sync({ workspace: { settings: { lockDate: '' } } });
  assert.equal((await sync({ upserts: { invoices: [inv({ id: 'unlocked1', date: '2026-03-01' })] } })).status, 200);
});

test('P02: a second issued invoice with the same number is rejected', async () => {
  const a = await sync({ upserts: { invoices: [inv({ id: 'dupA', number: 'INV-900' })] } });
  assert.equal(a.status, 200);
  const b = await sync({ upserts: { invoices: [inv({ id: 'dupB', number: 'INV-900' })] } });
  assert.equal(b.status, 409);
});

test('P03: an issued document with no line value is rejected', async () => {
  const r = await sync({ upserts: { invoices: [inv({ id: 'empty1', number: 'INV-901', lines: [] })] } });
  assert.equal(r.status, 400);
});

test('P04: a journal line with both sides or no side is rejected', async () => {
  const bad = { id: 'j1', date: '2026-04-10', lines: [{ acc: '1100', debit: 10, credit: 10 }, { acc: '4100', debit: 0, credit: 0 }] };
  assert.equal((await sync({ upserts: { journals: [bad] } })).status, 400);
  const good = { id: 'j2', date: '2026-04-10', lines: [{ acc: '1100', debit: 10, credit: 0 }, { acc: '4100', debit: 0, credit: 10 }] };
  assert.equal((await sync({ upserts: { journals: [good] } })).status, 200);
});

test('P05: a payment needs an existing document and a valid bank', async () => {
  const noDoc = { id: 'p1', docId: 'nope', amount: 10, date: '2026-04-11', kind: 'in', bank: 'b1' };
  assert.equal((await sync({ upserts: { payments: [noDoc] } })).status, 400);
  await sync({ upserts: { invoices: [inv({ id: 'pay-target', number: 'INV-910' })] } });
  const noBank = { id: 'p2', docId: 'pay-target', amount: 10, date: '2026-04-11', kind: 'in', bank: 'missing' };
  assert.equal((await sync({ upserts: { payments: [noBank] } })).status, 400);
});

test('P06: deleting an issued invoice is rejected', async () => {
  await sync({ upserts: { invoices: [inv({ id: 'del1', number: 'INV-920' })] } });
  assert.equal((await sync({ deletes: { invoices: ['del1'] } })).status, 409);
});

test('P18: voiding an invoice with a settlement is rejected', async () => {
  await sync({ upserts: { invoices: [inv({ id: 'settled1', number: 'INV-930' })] } });
  await sync({ upserts: { payments: [{ id: 'sp1', docId: 'settled1', amount: 100, date: '2026-04-12', kind: 'in', bank: 'b1' }] } });
  const r = await sync({ upserts: { invoices: [inv({ id: 'settled1', number: 'INV-930', status: 'void' })] } });
  assert.equal(r.status, 409);
});

test('P07: a recurring invoice whose dates all fall in a closed period posts nothing', async () => {
  const w2 = 'ws-recur';
  await call('POST', '/api/workspaces', { body: { id: w2, name: 'Recur', currency: 'INR', settings: { lockDate: '2026-06-30', prefix: { invoice: 'INV-' }, seq: { invoice: 1 } } } });
  const prof = { id: 'rec1', kind: 'invoice', name: 'Retainer', freq: 'monthly', next: '2026-03-01', end: '2026-06-30', tpl: { contactId: 'c1', lines: [line(1, 100)] } };
  const r = await call('POST', `/api/workspaces/${w2}/sync`, { body: { upserts: { recurring: [prof] } } });
  assert.equal(r.status, 200);
  const run = await call('POST', `/api/workspaces/${w2}/run-recurring`);
  assert.equal(run.status, 200);
  assert.equal(run.body.created, 0);
});

test('P14: a backup restores attached files with matching bytes and owner links', async () => {
  await call('POST', '/api/workspaces', { body: { id: 'ws-att', name: 'Attachments' } });
  const bytes = 'invoice scan bytes';
  const up = await call('POST', '/api/workspaces/ws-att/files', { body: { name: 'scan.pdf', mime: 'application/pdf', data: Buffer.from(bytes).toString('base64'), ownerType: 'invoice', ownerId: 'inv-att' } });
  assert.equal(up.status, 201);
  const exp = await call('GET', '/api/export');
  const backup = exp.body.workspaces.filter((w) => w.id === 'ws-att');
  const imp = await call('POST', '/api/import', { body: { version: 1, workspaces: backup } });
  assert.equal(imp.status, 201);
  assert.equal(imp.body.files, 1);
  assert.equal(imp.body.filesSkipped, 0);
  const newId = imp.body.workspaces[0].id;
  const list = await call('GET', `/api/workspaces/${newId}/files?ownerId=inv-att`);
  assert.equal(list.body.length, 1);
  assert.equal(list.body[0].owner_id ?? list.body[0].ownerId, 'inv-att');
  const dl = await fetch(`${base}/api/workspaces/${newId}/files/${list.body[0].id}`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(await dl.text(), bytes);
});

test('P10: an expense without a valid bank account is rejected', async () => {
  const noBank = { id: 'e-nobank', date: '2026-04-10', amount: 100, category: '6990', bank: '' };
  assert.equal((await sync({ upserts: { expenses: [noBank] } })).status, 400);
  const withBank = { id: 'e-bank', date: '2026-04-10', amount: 100, category: '6990', bank: 'b1' };
  assert.equal((await sync({ upserts: { expenses: [withBank] } })).status, 200);
});
