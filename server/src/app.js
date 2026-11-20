import path from 'node:path';
import express from 'express';
import { config } from './config.js';
import { openDb } from './db/connection.js';
import { createRepositories } from './db/repositories.js';
import { createAuthService } from './services/auth.service.js';
import { createFileService } from './services/file.service.js';
import { createRecurringService } from './services/recurring.service.js';
import { createWorkspaceService } from './services/workspace.service.js';
import { createApiRouter } from './routes/index.js';
import { errorHandler, notFoundApi, securityHeaders } from './middleware/index.js';

/** Composition root: wires db → repositories → services → routes. Pass dbFile ':memory:' in tests. */
export function createApp({ dbFile = config.dbFile } = {}) {
  const db = openDb(dbFile);
  const repos = createRepositories(db);
  const auth = createAuthService(repos);
  const recurring = createRecurringService(db, repos);
  const workspaces = createWorkspaceService(db, repos, recurring);
  const files = createFileService(repos, workspaces.assertOwned);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(securityHeaders);
  app.use(express.json({ limit: '15mb' }));

  app.use('/api', createApiRouter({ repos, auth, workspaces, files }), notFoundApi);
  app.use(express.static(config.clientDir, { extensions: ['html'], maxAge: '5m' }));
  app.get('/{*splat}', (_req, res) => res.sendFile(path.join(config.clientDir, 'index.html')));
  app.use(errorHandler);

  return { app, db, repos, services: { auth, workspaces, recurring } };
}
