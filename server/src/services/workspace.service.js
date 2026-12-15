import crypto from 'node:crypto';
import { badRequest, conflict, forbidden, notFound } from '../utils/httpError.js';
import { COLLECTIONS, SAFE_ID, validateRecord } from '../validators/collections.js';
import { MAX_FILE_BYTES } from './file.service.js';

const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'AUD', 'CAD', 'SGD', 'JPY'];
const KINDS = ['business', 'freelance', 'personal', 'project'];
const MAX_OPS = 20000;
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

function cleanMeta(body, base = {}) {
  const out = { ...base };
  if (body.name !== undefined) { const n = String(body.name).trim(); if (!n || n.length > 80) throw badRequest('Workspace name is required (max 80 chars)'); out.name = n; }
  if (body.currency !== undefined) { if (!CURRENCIES.includes(body.currency)) throw badRequest('Unsupported currency'); out.currency = body.currency; }
  if (body.kind !== undefined) { if (!KINDS.includes(body.kind)) throw badRequest('Invalid workspace type'); out.kind = body.kind; }
  if (body.color !== undefined) { if (!/^#[0-9a-fA-F]{6}$/.test(body.color)) throw badRequest('Invalid colour'); out.color = body.color; }
  if (body.settings !== undefined) {
    if (!isObj(body.settings) || JSON.stringify(body.settings).length > 64 * 1024) throw badRequest('Invalid settings');
    out.settings = body.settings;
  }
  if (body.timer !== undefined) {
    if (body.timer !== null && (!isObj(body.timer) || typeof body.timer.projectId !== 'string' || !Number.isFinite(body.timer.start))) throw badRequest('Invalid timer');
    out.timer = body.timer;
  }
  return out;
}

const POSTING = ['invoices', 'bills', 'creditnotes', 'vendorcredits', 'payments', 'expenses', 'adjustments', 'journals'];
const DOCS = ['invoices', 'bills', 'creditnotes', 'vendorcredits'];
const LIVE = (status) => status !== 'draft' && status !== 'void';

/**
 * Server-side business rules applied to every write (sync and REST).
 * rec = incoming record (null for a delete); existing = stored record before the write.
 */
async function guard(repos, wsId, ctx, col, rec, existing) {
  if (POSTING.includes(col)) {
    for (const r of [rec, existing]) if (ctx.lockDate && r && r.date && r.date <= ctx.lockDate) throw conflict(`Books are locked through ${ctx.lockDate}; ${col} dated ${r.date} cannot change`);
  }
  if (DOCS.includes(col)) {
    if (!rec) {
      if (existing && LIVE(existing.status)) throw conflict('Issued documents cannot be deleted. Void them, or post a correction.');
      return;
    }
    if (LIVE(rec.status)) {
      if (!(rec.lines || []).some((l) => (+l.qty || 0) * (+l.rate || 0) !== 0)) throw badRequest(`${col}: an issued document needs at least one line with a quantity and rate`);
      const same = await repos.records.list(wsId, col);
      if (same.some((x) => x.id !== rec.id && x.number === rec.number && LIVE(x.status))) throw conflict(`${col}: number ${rec.number} is already issued`);
    }
    if (rec.status === 'void' && existing && LIVE(existing.status)) {
      const pays = (await repos.records.list(wsId, 'payments')).filter((p) => p.docId === rec.id);
      if (pays.length) throw conflict('This document has payments or credits applied. Remove them, or post a correction, before voiding.');
    }
  }
  if (col === 'payments' && rec) {
    let found = false;
    for (const c of DOCS) if (await repos.records.get(wsId, c, rec.docId)) { found = true; break; }
    if (!found) throw badRequest('payments: referenced document does not exist');
    if (!rec.bank || !ctx.bankIds.has(rec.bank)) throw badRequest('payments: a valid bank account is required');
  }
  if (col === 'expenses' && rec) {
    if (!rec.bank || !ctx.bankIds.has(rec.bank)) throw badRequest('expenses: a valid bank account is required');
  }
}

async function bankContext(repos, wsId, upserts, lockDate) {
  const ids = new Set((await repos.records.list(wsId, 'banks')).map((b) => b.id));
  for (const b of (Array.isArray(upserts.banks) ? upserts.banks : [])) if (b && b.id) ids.add(b.id);
  return { lockDate: lockDate || '', bankIds: ids };
}

/** validates + writes a batch of upserts/deletes; throws on the first invalid record (the caller's transaction rolls back) */
async function applyOps(repos, wsId, { upserts = {}, deletes = {} }, lockDate) {
  if (!isObj(upserts) || !isObj(deletes)) throw badRequest('upserts and deletes must be objects');
  const ctx = await bankContext(repos, wsId, upserts, lockDate);
  let ops = 0;
  for (const [col, list] of Object.entries(upserts)) {
    if (!COLLECTIONS.includes(col)) throw badRequest(`Unknown collection "${col}"`);
    if (!Array.isArray(list)) throw badRequest(`upserts.${col} must be an array`);
    for (const rec of list) {
      const err = validateRecord(col, rec);
      if (err) throw badRequest(`${col}: ${err}`, { collection: col, id: rec && rec.id });
      await guard(repos, wsId, ctx, col, rec, await repos.records.get(wsId, col, rec.id));
      await repos.records.upsert(wsId, col, rec); ops++;
    }
  }
  for (const [col, ids] of Object.entries(deletes)) {
    if (!COLLECTIONS.includes(col)) throw badRequest(`Unknown collection "${col}"`);
    if (!Array.isArray(ids)) throw badRequest(`deletes.${col} must be an array`);
    for (const id of ids) {
      if (typeof id !== 'string' || !SAFE_ID.test(id)) throw badRequest('Invalid id in deletes');
      const existing = await repos.records.get(wsId, col, id);
      if (existing) await guard(repos, wsId, ctx, col, null, existing);
      await repos.records.delete(wsId, col, id); ops++;
    }
  }
  if (ops > MAX_OPS) throw badRequest('Too many operations in one request');
  return ops;
}

export function createWorkspaceService(repos, recurring) {
  const owned = async (userId, id) => {
    const ws = await repos.workspaces.byId(id);
    if (!ws || ws.userId !== userId) throw notFound('Workspace not found');
    return ws;
  };
  const full = (ws) => ({ ...ws, userId: undefined, data: Object.fromEntries(COLLECTIONS.map((c) => [c, []])) });
  const withData = async (ws) => { const f = full(ws); Object.assign(f.data, await repos.records.loadAll(ws.id)); return f; };
  /** attachments travel with the backup: metadata plus base64 content, keyed by the same owner ids as the records */
  const withFiles = async (wsId, w) => {
    const files = [];
    for (const meta of await repos.files.list(wsId, '')) {
      const f = await repos.files.get(wsId, meta.id);
      if (f) files.push({ name: f.name, mime: f.mime, ownerType: f.ownerType, ownerId: f.ownerId, data: Buffer.from(f.data).toString('base64') });
    }
    return { ...w, files };
  };

  return {
    assertOwned: owned,
    /** everything the client needs on start-up; also catches up due recurring profiles */
    async bootstrap(userId) {
      await recurring.runForUser(userId);
      return Promise.all((await repos.workspaces.listByUser(userId)).map(withData));
    },
    async list(userId) { return (await repos.workspaces.listByUser(userId)).map(full).map(({ data, ...w }) => w); },
    async get(userId, id) { return withData(await owned(userId, id)); },

    async create(userId, body) {
      const id = body.id === undefined ? crypto.randomBytes(6).toString('hex') : String(body.id);
      if (!SAFE_ID.test(id)) throw badRequest('Invalid workspace id');
      const existing = await repos.workspaces.byId(id);
      if (existing) { if (existing.userId !== userId) throw conflict('Workspace id already in use'); return full(existing); }
      const meta = cleanMeta({ name: body.name, currency: body.currency || 'INR', kind: body.kind || 'business', color: body.color || '#7c5cff', settings: body.settings || {}, timer: null });
      return full(await repos.workspaces.create({ id, userId, ...meta }));
    },
    async update(userId, id, body) {
      const ws = await owned(userId, id);
      return full(await repos.workspaces.update({ ...cleanMeta(body, ws), id }));
    },
    async remove(userId, id) {
      await owned(userId, id);
      if ((await repos.workspaces.listByUser(userId)).length <= 1) throw forbidden('You must keep at least one workspace');
      await repos.workspaces.delete(id);
    },

    /** atomic delta sync used by the web client: metadata patch + record upserts/deletes */
    async sync(userId, id, body) {
      const ws = await owned(userId, id);
      if (!isObj(body)) throw badRequest('Invalid body');
      return repos.transaction(async (tr) => {
        let meta = null;
        if (body.workspace !== undefined) { if (!isObj(body.workspace)) throw badRequest('workspace must be an object'); meta = await tr.workspaces.update({ ...cleanMeta(body.workspace, ws), id }); }
        const ops = await applyOps(tr, id, body, ((meta ? meta.settings : ws.settings) || {}).lockDate);
        return { ok: true, ops, workspace: meta ? { ...meta, userId: undefined } : undefined };
      });
    },

    /* ---- plain REST CRUD on a single collection ---- */
    async listRecords(userId, id, col) { await owned(userId, id); if (!COLLECTIONS.includes(col)) throw notFound('Unknown collection'); return repos.records.list(id, col); },
    async getRecord(userId, id, col, rid) { await owned(userId, id); const r = COLLECTIONS.includes(col) ? await repos.records.get(id, col, rid) : null; if (!r) throw notFound('Record not found'); return r; },
    async saveRecord(userId, id, col, rec, { create }) {
      const ws = await owned(userId, id);
      if (!COLLECTIONS.includes(col)) throw notFound('Unknown collection');
      if (create && isObj(rec) && rec.id === undefined) rec.id = crypto.randomBytes(6).toString('hex');
      if (isObj(rec) && rec.created === undefined) rec.created = Date.now();
      const err = validateRecord(col, rec);
      if (err) throw badRequest(err);
      const exists = await repos.records.get(id, col, rec.id);
      await guard(repos, id, await bankContext(repos, id, {}, ws.settings && ws.settings.lockDate), col, rec, exists);
      if (create && exists) throw conflict('A record with this id already exists');
      if (!create && !exists) throw notFound('Record not found');
      await repos.records.upsert(id, col, rec);
      return rec;
    },
    async deleteRecord(userId, id, col, rid) {
      const ws = await owned(userId, id);
      if (!COLLECTIONS.includes(col)) throw notFound('Unknown collection');
      const existing = await repos.records.get(id, col, rid);
      if (existing) await guard(repos, id, await bankContext(repos, id, {}, ws.settings && ws.settings.lockDate), col, null, existing);
      if (!(await repos.records.delete(id, col, rid))) throw notFound('Record not found');
    },

    async runRecurring(userId, id) { await owned(userId, id); return { created: await recurring.runForWorkspace(id) }; },

    /* ---- backup / restore ---- */
    async exportOne(userId, id) { const w = await withData(await owned(userId, id)); return { version: 1, workspaces: [await withFiles(id, w)] }; },
    async exportAll(userId) { return { version: 1, exported: new Date().toISOString(), workspaces: await Promise.all((await repos.workspaces.listByUser(userId)).map(async (w) => withFiles(w.id, await withData(w)))) }; },
    /** restores workspaces from a backup file as NEW workspaces; invalid records are skipped and counted */
    async importBackup(userId, body) {
      if (!isObj(body) || !Array.isArray(body.workspaces) || !body.workspaces.length) throw badRequest('Not a valid backup file');
      if (body.workspaces.length > 25) throw badRequest('Too many workspaces in backup');
      return repos.transaction(async (tr) => {
        const created = []; let skipped = 0, records = 0, files = 0, filesSkipped = 0;
        for (const w of body.workspaces) {
          if (!isObj(w)) throw badRequest('Invalid workspace in backup');
          const meta = cleanMeta({ name: w.name, currency: CURRENCIES.includes(w.currency) ? w.currency : 'INR', kind: KINDS.includes(w.kind) ? w.kind : 'business', color: /^#[0-9a-fA-F]{6}$/.test(w.color) ? w.color : '#7c5cff', settings: w.settings || {}, timer: null });
          const id = crypto.randomBytes(6).toString('hex');
          await tr.workspaces.create({ id, userId, ...meta });
          for (const col of COLLECTIONS) {
            for (const rec of (isObj(w.data) && Array.isArray(w.data[col]) ? w.data[col] : [])) {
              if (validateRecord(col, rec)) { skipped++; continue; }
              await tr.records.upsert(id, col, rec); records++;
            }
          }
          for (const f of (Array.isArray(w.files) ? w.files : [])) {
            const buf = isObj(f) && typeof f.data === 'string' ? Buffer.from(f.data, 'base64') : null;
            if (!buf || !buf.length || buf.length > MAX_FILE_BYTES || typeof f.name !== 'string' || !f.name.trim() || typeof f.ownerType !== 'string') { filesSkipped++; continue; }
            await tr.files.create({ id: crypto.randomBytes(8).toString('hex'), workspaceId: id, name: f.name.slice(0, 200), mime: String(f.mime || 'application/octet-stream').slice(0, 100), size: buf.length, ownerType: f.ownerType.slice(0, 40), ownerId: String(f.ownerId || '').slice(0, 64), data: buf });
            files++;
          }
          created.push({ id, name: meta.name });
        }
        return { workspaces: created, records, skipped, files, filesSkipped };
      });
    },
  };
}
