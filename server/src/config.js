import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const dataDir = path.join(root, 'server', 'data');
const isProduction = process.env.NODE_ENV === 'production';

function loadSecret() {
  if (process.env.JWT_SECRET) {
    if (process.env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');
    return process.env.JWT_SECRET;
  }
  // In production the secret must come from the hosting panel; never generate one silently.
  if (isProduction) throw new Error('JWT_SECRET is required in production');
  const f = path.join(dataDir, '.secret');
  try { return fs.readFileSync(f, 'utf8').trim(); } catch { /* first run */ }
  fs.mkdirSync(dataDir, { recursive: true });
  const s = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(f, s, { mode: 0o600 });
  return s;
}

export const config = {
  root,
  isProduction,
  port: Number(process.env.PORT) || 3000,
  clientDir: path.join(root, 'client'),
  databaseUrl: process.env.DATABASE_URL || '',
  pgSsl: process.env.PGSSL === 'true',
  allowRegistration: process.env.ALLOW_REGISTRATION !== 'false',
  trustProxy: process.env.TRUST_PROXY === undefined ? 1 : process.env.TRUST_PROXY,
  tokenTtl: '30d',
  get jwtSecret() { return (this._s ||= loadSecret()); },
};
