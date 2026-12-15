import { Router } from 'express';
import { requireAuth, rateLimit } from '../middleware/index.js';
import { COLLECTIONS } from '../validators/collections.js';
import { config } from '../config.js';

/** Legacy document API used by the web client (accounts, workspaces, records, attachments). */
export function createApiRouter({ repos, auth, workspaces, files }) {
  const api = Router();
  const authed = requireAuth(repos);
  const loginLimiter = rateLimit({ windowMs: 60_000, max: 10, keyFn: (r) => String(r.body?.email || '').toLowerCase() });

  api.get('/config', async (_req, res) => res.json({ allowRegistration: config.allowRegistration || (await repos.users.count()) === 0, collections: COLLECTIONS }));

  /* ---------- auth ---------- */
  api.post('/auth/register', loginLimiter, async (req, res) => res.status(201).json(await auth.register(req.body || {})));
  api.post('/auth/login', loginLimiter, async (req, res) => res.json(await auth.login(req.body || {})));
  api.get('/auth/me', authed, (req, res) => res.json({ id: req.user.id, email: req.user.email, name: req.user.name }));
  api.patch('/auth/account', authed, async (req, res) => res.json(await auth.updateAccount(req.user.id, req.body || {})));

  /* ---------- app bootstrap, backup ---------- */
  api.get('/bootstrap', authed, async (req, res) => res.json({
    user: { id: req.user.id, email: req.user.email, name: req.user.name },
    workspaces: await workspaces.bootstrap(req.user.id),
  }));
  api.get('/export', authed, async (req, res) => {
    res.setHeader('Content-Disposition', 'attachment; filename="aasiom-books-backup.json"');
    res.json(await workspaces.exportAll(req.user.id));
  });
  api.post('/import', authed, async (req, res) => res.status(201).json(await workspaces.importBackup(req.user.id, req.body)));

  /* ---------- workspaces ---------- */
  api.get('/workspaces', authed, async (req, res) => res.json(await workspaces.list(req.user.id)));
  api.post('/workspaces', authed, async (req, res) => res.status(201).json(await workspaces.create(req.user.id, req.body || {})));
  api.get('/workspaces/:id', authed, async (req, res) => res.json(await workspaces.get(req.user.id, req.params.id)));
  api.patch('/workspaces/:id', authed, async (req, res) => res.json(await workspaces.update(req.user.id, req.params.id, req.body || {})));
  api.delete('/workspaces/:id', authed, async (req, res) => { await workspaces.remove(req.user.id, req.params.id); res.status(204).end(); });
  api.post('/workspaces/:id/sync', authed, async (req, res) => res.json(await workspaces.sync(req.user.id, req.params.id, req.body)));
  api.post('/workspaces/:id/run-recurring', authed, async (req, res) => res.json(await workspaces.runRecurring(req.user.id, req.params.id)));
  api.get('/workspaces/:id/export', authed, async (req, res) => res.json(await workspaces.exportOne(req.user.id, req.params.id)));

  /* ---------- file attachments & document library ---------- */
  api.get('/workspaces/:id/files', authed, async (req, res) => res.json(await files.list(req.user.id, req.params.id, req.query.ownerId)));
  api.post('/workspaces/:id/files', authed, async (req, res) => res.status(201).json(await files.upload(req.user.id, req.params.id, req.body)));
  api.get('/workspaces/:id/files/usage', authed, async (req, res) => res.json(await files.usage(req.user.id, req.params.id)));
  api.get('/workspaces/:id/files/:fid', authed, async (req, res) => {
    const f = await files.get(req.user.id, req.params.id, req.params.fid);
    res.setHeader('Content-Type', f.mime); res.setHeader('Content-Length', f.data.length);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(f.data);
  });
  api.delete('/workspaces/:id/files/:fid', authed, async (req, res) => { await files.remove(req.user.id, req.params.id, req.params.fid); res.status(204).end(); });

  /* ---------- records (generic REST CRUD per collection) ---------- */
  api.get('/workspaces/:id/:col', authed, async (req, res) => res.json(await workspaces.listRecords(req.user.id, req.params.id, req.params.col)));
  api.post('/workspaces/:id/:col', authed, async (req, res) => res.status(201).json(await workspaces.saveRecord(req.user.id, req.params.id, req.params.col, req.body, { create: true })));
  api.get('/workspaces/:id/:col/:rid', authed, async (req, res) => res.json(await workspaces.getRecord(req.user.id, req.params.id, req.params.col, req.params.rid)));
  api.put('/workspaces/:id/:col/:rid', authed, async (req, res) => res.json(await workspaces.saveRecord(req.user.id, req.params.id, req.params.col, { ...req.body, id: req.params.rid }, { create: false })));
  api.delete('/workspaces/:id/:col/:rid', authed, async (req, res) => { await workspaces.deleteRecord(req.user.id, req.params.id, req.params.col, req.params.rid); res.status(204).end(); });

  return api;
}
