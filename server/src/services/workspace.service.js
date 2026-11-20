import crypto from 'node:crypto';
import { tx } from '../db/connection.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/httpError.js';
import { COLLECTIONS, SAFE_ID, validateRecord } from '../validators/collections.js';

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

export function createWorkspaceService(db, repos, recurring) {
  const owned = (userId, id) => {
    const ws = repos.workspaces.byId(id);
    if (!ws || ws.userId !== userId) throw notFound('Workspace not found');
    return ws;
  };
  const full = (ws) => ({ ...ws, userId: undefined, data: Object.fromEntries(COLLECTIONS.map((c) => [c, []])), ...{} });
  const withData = (ws) => { const f = full(ws); Object.assign(f.data, repos.records.loadAll(ws.id)); return f; };

  /** validates + writes a batch of upserts/deletes; throws (rolling back) on the first invalid record */
  function applyOps(wsId, { upserts = {}, deletes = {} }) {
    if (!isObj(upserts) || !isObj(deletes)) throw badRequest('upserts and deletes must be objects');
    let ops = 0;
    for (const [col, list] of Object.entries(upserts)) {
      if (!COLLECTIONS.includes(col)) throw badRequest(`Unknown collection "${col}"`);
      if (!Array.isArray(list)) throw badRequest(`upserts.${col} must be an array`);
      for (const rec of list) {
        const err = validateRecord(col, rec);
        if (err) throw badRequest(`${col}: ${err}`, { collection: col, id: rec && rec.id });
        repos.records.upsert(wsId, col, rec); ops++;
      }
    }
    for (const [col, ids] of Object.entries(deletes)) {
      if (!COLLECTIONS.includes(col)) throw badRequest(`Unknown collection "${col}"`);
      if (!Array.isArray(ids)) throw badRequest(`deletes.${col} must be an array`);
      for (const id of ids) { if (typeof id !== 'string' || !SAFE_ID.test(id)) throw badRequest('Invalid id in deletes'); repos.records.delete(wsId, col, id); ops++; }
    }
    if (ops > MAX_OPS) throw badRequest('Too many operations in one request');
    return ops;
  }

  return {
    assertOwned: owned,
    /** everything the client needs on start-up; also catches up due recurring profiles */
    bootstrap(userId) {
      recurring.runForUser(userId);
      return repos.workspaces.listByUser(userId).map(withData);
    },
    list: (userId) => repos.workspaces.listByUser(userId).map(full).map(({ data, ...w }) => w),
    get: (userId, id) => withData(owned(userId, id)),

    create(userId, body) {
      const id = body.id === undefined ? crypto.randomBytes(6).toString('hex') : String(body.id);
      if (!SAFE_ID.test(id)) throw badRequest('Invalid workspace id');
      const existing = repos.workspaces.byId(id);
      if (existing) { if (existing.userId !== userId) throw conflict('Workspace id already in use'); return full(existing); }
      const meta = cleanMeta({ name: body.name, currency: body.currency || 'INR', kind: body.kind || 'business', color: body.color || '#7c5cff', settings: body.settings || {}, timer: null });
      return full(repos.workspaces.create({ id, userId, ...meta }));
    },
    update(userId, id, body) {
      const ws = owned(userId, id);
      return full(repos.workspaces.update({ ...cleanMeta(body, ws), id }));
    },
    remove(userId, id) {
      owned(userId, id);
      if (repos.workspaces.listByUser(userId).length <= 1) throw forbidden('You must keep at least one workspace');
      repos.workspaces.delete(id);
    },

    /** atomic delta sync used by the web client: metadata patch + record upserts/deletes */
    sync(userId, id, body) {
      const ws = owned(userId, id);
      if (!isObj(body)) throw badRequest('Invalid body');
      return tx(db, () => {
        let meta = null;
        if (body.workspace !== undefined) { if (!isObj(body.workspace)) throw badRequest('workspace must be an object'); meta = repos.workspaces.update({ ...cleanMeta(body.workspace, ws), id }); }
        const ops = applyOps(id, body);
        return { ok: true, ops, workspace: meta ? { ...meta, userId: undefined } : undefined };
      });
    },

    /* ---- plain REST CRUD on a single collection ---- */
    listRecords(userId, id, col) { owned(userId, id); if (!COLLECTIONS.includes(col)) throw notFound('Unknown collection'); return repos.records.list(id, col); },
    getRecord(userId, id, col, rid) { owned(userId, id); const r = COLLECTIONS.includes(col) ? repos.records.get(id, col, rid) : null; if (!r) throw notFound('Record not found'); return r; },
    saveRecord(userId, id, col, rec, { create }) {
      owned(userId, id);
      if (!COLLECTIONS.includes(col)) throw notFound('Unknown collection');
      if (create && isObj(rec) && rec.id === undefined) rec.id = crypto.randomBytes(6).toString('hex');
      if (isObj(rec) && rec.created === undefined) rec.created = Date.now();
      const err = validateRecord(col, rec);
      if (err) throw badRequest(err);
      const exists = repos.records.get(id, col, rec.id);
      if (create && exists) throw conflict('A record with this id already exists');
      if (!create && !exists) throw notFound('Record not found');
      repos.records.upsert(id, col, rec);
      return rec;
    },
    deleteRecord(userId, id, col, rid) {
      owned(userId, id);
      if (!COLLECTIONS.includes(col)) throw notFound('Unknown collection');
      if (!repos.records.delete(id, col, rid)) throw notFound('Record not found');
    },

    runRecurring(userId, id) { owned(userId, id); return { created: recurring.runForWorkspace(id) }; },

    /* ---- backup / restore ---- */
    exportOne: (userId, id) => { const w = withData(owned(userId, id)); return { version: 1, workspaces: [w] }; },
    exportAll: (userId) => ({ version: 1, exported: new Date().toISOString(), workspaces: repos.workspaces.listByUser(userId).map(withData) }),
    /** restores workspaces from a backup file as NEW workspaces; invalid records are skipped and counted */
    importBackup(userId, body) {
      if (!isObj(body) || !Array.isArray(body.workspaces) || !body.workspaces.length) throw badRequest('Not a valid backup file');
      if (body.workspaces.length > 25) throw badRequest('Too many workspaces in backup');
      return tx(db, () => {
        const created = []; let skipped = 0, records = 0;
        for (const w of body.workspaces) {
          if (!isObj(w)) throw badRequest('Invalid workspace in backup');
          const meta = cleanMeta({ name: w.name, currency: CURRENCIES.includes(w.currency) ? w.currency : 'INR', kind: KINDS.includes(w.kind) ? w.kind : 'business', color: /^#[0-9a-fA-F]{6}$/.test(w.color) ? w.color : '#7c5cff', settings: w.settings || {}, timer: null });
          const id = crypto.randomBytes(6).toString('hex');
          repos.workspaces.create({ id, userId, ...meta });
          for (const col of COLLECTIONS) {
            for (const rec of (isObj(w.data) && Array.isArray(w.data[col]) ? w.data[col] : [])) {
              if (validateRecord(col, rec)) { skipped++; continue; }
              repos.records.upsert(id, col, rec); records++;
            }
          }
          created.push({ id, name: meta.name });
        }
        return { workspaces: created, records, skipped };
      });
    },
  };
}
