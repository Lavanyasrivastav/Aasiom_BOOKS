import crypto from 'node:crypto';

const parse = (s, fallback) => { try { return s == null ? fallback : JSON.parse(s); } catch { return fallback; } };

/** Thin data-access layer. All SQL lives here; services never touch the db directly. */
export function createRepositories(db) {
  const q = {
    userByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
    userById: db.prepare('SELECT * FROM users WHERE id = ?'),
    userInsert: db.prepare('INSERT INTO users (id,email,name,password_hash,created_at) VALUES (?,?,?,?,?)'),
    userUpdate: db.prepare('UPDATE users SET name = ?, password_hash = ? WHERE id = ?'),
    userCount: db.prepare('SELECT COUNT(*) AS n FROM users'),

    wsList: db.prepare('SELECT * FROM workspaces WHERE user_id = ? ORDER BY created_at'),
    wsById: db.prepare('SELECT * FROM workspaces WHERE id = ?'),
    wsAll: db.prepare('SELECT * FROM workspaces'),
    wsInsert: db.prepare('INSERT INTO workspaces (id,user_id,name,currency,kind,color,settings,timer,created_at) VALUES (?,?,?,?,?,?,?,?,?)'),
    wsUpdate: db.prepare('UPDATE workspaces SET name=?, currency=?, kind=?, color=?, settings=?, timer=? WHERE id=?'),
    wsDelete: db.prepare('DELETE FROM workspaces WHERE id = ?'),

    recAll: db.prepare('SELECT collection, data FROM records WHERE workspace_id = ? ORDER BY updated_at, id'),
    recList: db.prepare('SELECT data FROM records WHERE workspace_id = ? AND collection = ? ORDER BY updated_at, id'),
    recGet: db.prepare('SELECT data FROM records WHERE workspace_id = ? AND collection = ? AND id = ?'),
    recUpsert: db.prepare(`INSERT INTO records (workspace_id,collection,id,data,updated_at) VALUES (?,?,?,?,?)
                           ON CONFLICT(workspace_id,collection,id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at`),
    recDelete: db.prepare('DELETE FROM records WHERE workspace_id = ? AND collection = ? AND id = ?'),

    fileInsert: db.prepare('INSERT INTO files (id,workspace_id,name,mime,size,owner_type,owner_id,data,created_at) VALUES (?,?,?,?,?,?,?,?,?)'),
    fileList: db.prepare('SELECT id,name,mime,size,owner_type,owner_id,created_at FROM files WHERE workspace_id = ? ORDER BY created_at DESC'),
    fileListOwner: db.prepare('SELECT id,name,mime,size,owner_type,owner_id,created_at FROM files WHERE workspace_id = ? AND owner_id = ? ORDER BY created_at'),
    fileCountOwner: db.prepare('SELECT COUNT(*) AS n FROM files WHERE workspace_id = ? AND owner_type = ? AND owner_id = ?'),
    fileGet: db.prepare('SELECT * FROM files WHERE workspace_id = ? AND id = ?'),
    fileDelete: db.prepare('DELETE FROM files WHERE workspace_id = ? AND id = ?'),
    fileUsage: db.prepare('SELECT COALESCE(SUM(size),0) AS bytes FROM files WHERE workspace_id = ?'),
  };
  const fileRow = (r) => r && ({ id: r.id, name: r.name, mime: r.mime, size: r.size, ownerType: r.owner_type, ownerId: r.owner_id, created: r.created_at });

  const wsRow = (r) => r && ({
    id: r.id, userId: r.user_id, name: r.name, currency: r.currency, kind: r.kind, color: r.color,
    settings: parse(r.settings, {}), timer: parse(r.timer, null), created: r.created_at,
  });
  const timerJson = (t) => (t ? JSON.stringify(t) : null);

  return {
    users: {
      byEmail: (e) => q.userByEmail.get(e),
      byId: (id) => q.userById.get(id),
      count: () => q.userCount.get().n,
      create({ email, name, passwordHash }) {
        const id = crypto.randomUUID();
        q.userInsert.run(id, email, name, passwordHash, Date.now());
        return q.userById.get(id);
      },
      update: (id, name, passwordHash) => q.userUpdate.run(name, passwordHash, id),
    },
    workspaces: {
      listByUser: (uid) => q.wsList.all(uid).map(wsRow),
      all: () => q.wsAll.all().map(wsRow),
      byId: (id) => wsRow(q.wsById.get(id)),
      create(w) {
        q.wsInsert.run(w.id, w.userId, w.name, w.currency, w.kind, w.color, JSON.stringify(w.settings || {}), timerJson(w.timer), w.created || Date.now());
        return wsRow(q.wsById.get(w.id));
      },
      update(w) {
        q.wsUpdate.run(w.name, w.currency, w.kind, w.color, JSON.stringify(w.settings || {}), timerJson(w.timer), w.id);
        return wsRow(q.wsById.get(w.id));
      },
      delete: (id) => q.wsDelete.run(id),
    },
    files: {
      list: (wsId, ownerId) => (ownerId ? q.fileListOwner.all(wsId, ownerId) : q.fileList.all(wsId)).map(fileRow),
      countForOwner: (wsId, type, id) => q.fileCountOwner.get(wsId, type, id).n,
      usage: (wsId) => q.fileUsage.get(wsId).bytes,
      create(f) { q.fileInsert.run(f.id, f.workspaceId, f.name, f.mime, f.size, f.ownerType, f.ownerId, f.data, Date.now()); return fileRow(q.fileGet.get(f.workspaceId, f.id)); },
      get: (wsId, id) => { const r = q.fileGet.get(wsId, id); return r && { ...fileRow(r), data: r.data }; },
      delete: (wsId, id) => Number(q.fileDelete.run(wsId, id).changes),
    },
    records: {
      /** every collection of a workspace as { collection: [record, ...] } */
      loadAll(wsId) {
        const out = {};
        for (const r of q.recAll.all(wsId)) (out[r.collection] ||= []).push(parse(r.data, null));
        return out;
      },
      list: (wsId, col) => q.recList.all(wsId, col).map((r) => parse(r.data, null)),
      get: (wsId, col, id) => { const r = q.recGet.get(wsId, col, id); return r ? parse(r.data, null) : null; },
      upsert: (wsId, col, rec) => q.recUpsert.run(wsId, col, rec.id, JSON.stringify(rec), Date.now()),
      delete: (wsId, col, id) => Number(q.recDelete.run(wsId, col, id).changes),
    },
  };
}
