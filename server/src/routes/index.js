import { Router } from 'express';
import { requireAuth, rateLimit } from '../middleware/index.js';
import { COLLECTIONS } from '../validators/collections.js';
import { config } from '../config.js';

export function createApiRouter({ repos, auth, workspaces, files }) {
  const api = Router();
  const authed = requireAuth(repos);
  const loginLimiter = rateLimit({ windowMs: 60_000, max: 10, keyFn: (r) => String(r.body?.email || '').toLowerCase() });

  api.get('/health', (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));
  api.get('/config', (_req, res) => res.json({ allowRegistration: config.allowRegistration || repos.users.count() === 0, collections: COLLECTIONS }));

  /* ---------- auth ---------- */
  api.post('/auth/register', loginLimiter, (req, res) => res.status(201).json(auth.register(req.body || {})));
  api.post('/auth/login', loginLimiter, (req, res) => res.json(auth.login(req.body || {})));
  api.get('/auth/me', authed, (req, res) => res.json({ id: req.user.id, email: req.user.email, name: req.user.name }));
  api.patch('/auth/account', authed, (req, res) => res.json(auth.updateAccount(req.user.id, req.body || {})));

  /* ---------- app bootstrap, backup ---------- */
  api.get('/bootstrap', authed, (req, res) => res.json({
    user: { id: req.user.id, email: req.user.email, name: req.user.name },
    workspaces: workspaces.bootstrap(req.user.id),
  }));
  api.get('/export', authed, (req, res) => {
    res.setHeader('Content-Disposition', 'attachment; filename="aasiom-books-backup.json"');
    res.json(workspaces.exportAll(req.user.id));
  });
  api.post('/import', authed, (req, res) => res.status(201).json(workspaces.importBackup(req.user.id, req.body)));

  /* ---------- workspaces ---------- */
  api.get('/workspaces', authed, (req, res) => res.json(workspaces.list(req.user.id)));
  api.post('/workspaces', authed, (req, res) => res.status(201).json(workspaces.create(req.user.id, req.body || {})));
  api.get('/workspaces/:id', authed, (req, res) => res.json(workspaces.get(req.user.id, req.params.id)));
  api.patch('/workspaces/:id', authed, (req, res) => res.json(workspaces.update(req.user.id, req.params.id, req.body || {})));
  api.delete('/workspaces/:id', authed, (req, res) => { workspaces.remove(req.user.id, req.params.id); res.status(204).end(); });
  api.post('/workspaces/:id/sync', authed, (req, res) => res.json(workspaces.sync(req.user.id, req.params.id, req.body)));
  api.post('/workspaces/:id/run-recurring', authed, (req, res) => res.json(workspaces.runRecurring(req.user.id, req.params.id)));
  api.get('/workspaces/:id/export', authed, (req, res) => res.json(workspaces.exportOne(req.user.id, req.params.id)));

  /* ---------- file attachments & document library ---------- */
  api.get('/workspaces/:id/files', authed, (req, res) => res.json(files.list(req.user.id, req.params.id, req.query.ownerId)));
  api.post('/workspaces/:id/files', authed, (req, res) => res.status(201).json(files.upload(req.user.id, req.params.id, req.body)));
  api.get('/workspaces/:id/files/usage', authed, (req, res) => res.json(files.usage(req.user.id, req.params.id)));
  api.get('/workspaces/:id/files/:fid', authed, (req, res) => {
    const f = files.get(req.user.id, req.params.id, req.params.fid);
    res.setHeader('Content-Type', f.mime); res.setHeader('Content-Length', f.data.length);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(f.data);
  });
  api.delete('/workspaces/:id/files/:fid', authed, (req, res) => { files.remove(req.user.id, req.params.id, req.params.fid); res.status(204).end(); });

  /* ---------- records (generic REST CRUD per collection) ---------- */
  api.get('/workspaces/:id/:col', authed, (req, res) => res.json(workspaces.listRecords(req.user.id, req.params.id, req.params.col)));
  api.post('/workspaces/:id/:col', authed, (req, res) => res.status(201).json(workspaces.saveRecord(req.user.id, req.params.id, req.params.col, req.body, { create: true })));
  api.get('/workspaces/:id/:col/:rid', authed, (req, res) => res.json(workspaces.getRecord(req.user.id, req.params.id, req.params.col, req.params.rid)));
  api.put('/workspaces/:id/:col/:rid', authed, (req, res) => res.json(workspaces.saveRecord(req.user.id, req.params.id, req.params.col, { ...req.body, id: req.params.rid }, { create: false })));
  api.delete('/workspaces/:id/:col/:rid', authed, (req, res) => { workspaces.deleteRecord(req.user.id, req.params.id, req.params.col, req.params.rid); res.status(204).end(); });

  return api;
}
