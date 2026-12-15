import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { badRequest, forbidden, unauthorized, conflict } from '../utils/httpError.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}
function verifyPassword(password, stored) {
  const [alg, saltHex, hashHex] = String(stored).split('$');
  if (alg !== 'scrypt') return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

export const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, created: u.created_at });
export const signToken = (user) => jwt.sign({ sub: user.id }, config.jwtSecret, { expiresIn: config.tokenTtl });
export function verifyToken(token) {
  try { return jwt.verify(token, config.jwtSecret).sub; } catch { throw unauthorized('Session expired — please sign in again'); }
}

export function createAuthService(repos) {
  return {
    async register({ email, name, password }) {
      if (!config.allowRegistration && (await repos.users.count()) > 0) throw forbidden('Registration is disabled on this server');
      email = String(email || '').trim().toLowerCase(); name = String(name || '').trim();
      if (!EMAIL.test(email)) throw badRequest('Enter a valid email address');
      if (name.length < 1 || name.length > 80) throw badRequest('Name is required');
      if (typeof password !== 'string' || password.length < 8 || password.length > 200) throw badRequest('Password must be at least 8 characters');
      if (await repos.users.byEmail(email)) throw conflict('An account with this email already exists');
      const user = await repos.users.create({ email, name, passwordHash: hashPassword(password) });
      return { user: publicUser(user), token: signToken(user) };
    },
    async login({ email, password }) {
      const user = await repos.users.byEmail(String(email || '').trim().toLowerCase());
      // always run a hash to keep timing similar for unknown users
      const ok = user ? verifyPassword(String(password || ''), user.password_hash) : (hashPassword('x'), false);
      if (!ok) throw unauthorized('Incorrect email or password');
      return { user: publicUser(user), token: signToken(user) };
    },
    async updateAccount(userId, { name, currentPassword, newPassword }) {
      const user = await repos.users.byId(userId);
      let hash = user.password_hash, nm = user.name;
      if (name !== undefined) { nm = String(name).trim(); if (!nm || nm.length > 80) throw badRequest('Invalid name'); }
      if (newPassword !== undefined) {
        if (!verifyPassword(String(currentPassword || ''), user.password_hash)) throw unauthorized('Current password is incorrect');
        if (typeof newPassword !== 'string' || newPassword.length < 8) throw badRequest('New password must be at least 8 characters');
        hash = hashPassword(newPassword);
      }
      await repos.users.update(userId, nm, hash);
      return publicUser(await repos.users.byId(userId));
    },
  };
}
