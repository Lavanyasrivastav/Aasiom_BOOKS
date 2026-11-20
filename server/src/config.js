import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const dataDir = path.join(root, 'server', 'data');

function loadSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const f = path.join(dataDir, '.secret');
  try { return fs.readFileSync(f, 'utf8').trim(); } catch { /* first run */ }
  fs.mkdirSync(dataDir, { recursive: true });
  const s = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(f, s, { mode: 0o600 });
  return s;
}

export const config = {
  root,
  port: Number(process.env.PORT) || 3000,
  clientDir: path.join(root, 'client'),
  dbFile: process.env.DB_FILE || path.join(dataDir, 'aasiom.db'),
  allowRegistration: process.env.ALLOW_REGISTRATION !== 'false',
  tokenTtl: '30d',
  get jwtSecret() { return (this._s ||= loadSecret()); },
};
