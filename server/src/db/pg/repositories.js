import crypto from 'node:crypto';
import { withTx } from './pool.js';

/** All SQL for accounts, workspaces, records and files. Works with a pool or a single transaction client. */
function build(pool, q) {
  const wsRow = (r) => r && ({ id: r.id, userId: r.user_id, name: r.name, currency: r.currency, kind: r.kind, color: r.color,
    settings: r.settings || {}, timer: r.timer || null, created: r.created_at });
  const fileRow = (r) => r && ({ id: r.id, name: r.name, mime: r.mime, size: r.size, ownerType: r.owner_type, ownerId: r.owner_id, created: r.created_at });

  return {
    users: {
      byEmail: async (e) => (await q.query('SELECT * FROM users WHERE email = $1', [e])).rows[0] || null,
      byId: async (id) => (await q.query('SELECT * FROM users WHERE id = $1', [id])).rows[0] || null,
      count: async () => (await q.query('SELECT COUNT(*) AS n FROM users')).rows[0].n,
      create: async ({ email, name, passwordHash }) => {
        const id = crypto.randomUUID();
        return (await q.query('INSERT INTO users (id, email, name, password_hash, created_at) VALUES ($1,$2,$3,$4,$5) RETURNING *',
          [id, email, name, passwordHash, Date.now()])).rows[0];
      },
      update: async (id, name, passwordHash) => q.query('UPDATE users SET name = $1, password_hash = $2 WHERE id = $3', [name, passwordHash, id]),
    },
    workspaces: {
      listByUser: async (uid) => (await q.query('SELECT * FROM workspaces WHERE user_id = $1 ORDER BY created_at', [uid])).rows.map(wsRow),
      all: async () => (await q.query('SELECT * FROM workspaces')).rows.map(wsRow),
      byId: async (id) => wsRow((await q.query('SELECT * FROM workspaces WHERE id = $1', [id])).rows[0]),
      create: async (w) => wsRow((await q.query(
        'INSERT INTO workspaces (id, user_id, name, currency, kind, color, settings, timer, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *',
        [w.id, w.userId, w.name, w.currency, w.kind, w.color, JSON.stringify(w.settings || {}), w.timer ? JSON.stringify(w.timer) : null, w.created || Date.now()])).rows[0]),
      update: async (w) => wsRow((await q.query(
        'UPDATE workspaces SET name=$1, currency=$2, kind=$3, color=$4, settings=$5, timer=$6 WHERE id=$7 RETURNING *',
        [w.name, w.currency, w.kind, w.color, JSON.stringify(w.settings || {}), w.timer ? JSON.stringify(w.timer) : null, w.id])).rows[0]),
      delete: async (id) => q.query('DELETE FROM workspaces WHERE id = $1', [id]),
    },
    records: {
      /** every collection of a workspace as { collection: [record, ...] } */
      loadAll: async (wsId) => {
        const out = {};
        for (const r of (await q.query('SELECT collection, data FROM records WHERE workspace_id = $1 ORDER BY updated_at, id', [wsId])).rows)
          (out[r.collection] ||= []).push(r.data);
        return out;
      },
      list: async (wsId, col) => (await q.query('SELECT data FROM records WHERE workspace_id = $1 AND collection = $2 ORDER BY updated_at, id', [wsId, col])).rows.map((r) => r.data),
      get: async (wsId, col, id) => (await q.query('SELECT data FROM records WHERE workspace_id = $1 AND collection = $2 AND id = $3', [wsId, col, id])).rows[0]?.data ?? null,
      upsert: async (wsId, col, rec) => q.query(
        `INSERT INTO records (workspace_id, collection, id, data, updated_at) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (workspace_id, collection, id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
        [wsId, col, rec.id, JSON.stringify(rec), Date.now()]),
      delete: async (wsId, col, id) => (await q.query('DELETE FROM records WHERE workspace_id = $1 AND collection = $2 AND id = $3', [wsId, col, id])).rowCount,
    },
    files: {
      list: async (wsId, ownerId) => (await q.query(
        `SELECT id, name, mime, size, owner_type, owner_id, created_at FROM files WHERE workspace_id = $1 ${ownerId ? 'AND owner_id = $2' : ''} ORDER BY created_at`,
        ownerId ? [wsId, ownerId] : [wsId])).rows.map(fileRow),
      countForOwner: async (wsId, type, id) => (await q.query('SELECT COUNT(*) AS n FROM files WHERE workspace_id = $1 AND owner_type = $2 AND owner_id = $3', [wsId, type, id])).rows[0].n,
      usage: async (wsId) => (await q.query('SELECT COALESCE(SUM(size),0) AS bytes FROM files WHERE workspace_id = $1', [wsId])).rows[0].bytes,
      create: async (f) => fileRow((await q.query(
        'INSERT INTO files (id, workspace_id, name, mime, size, owner_type, owner_id, data, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id, name, mime, size, owner_type, owner_id, created_at',
        [f.id, f.workspaceId, f.name, f.mime, f.size, f.ownerType, f.ownerId, f.data, Date.now()])).rows[0]),
      get: async (wsId, id) => {
        const r = (await q.query('SELECT * FROM files WHERE workspace_id = $1 AND id = $2', [wsId, id])).rows[0];
        return r ? { ...fileRow(r), data: r.data } : null;
      },
      delete: async (wsId, id) => (await q.query('DELETE FROM files WHERE workspace_id = $1 AND id = $2', [wsId, id])).rowCount,
    },
    /** Runs fn with repositories bound to one transaction. */
    transaction: (fn) => withTx(pool, (client) => fn(build(pool, client))),
  };
}

export function createRepositories(pool) {
  return build(pool, pool);
}
