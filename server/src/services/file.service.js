import crypto from 'node:crypto';
import { badRequest, notFound } from '../utils/httpError.js';

export const MAX_FILE_BYTES = 10 * 1024 * 1024;   // 10 MB each (same limit Zoho advertises)
export const MAX_FILES_PER_OWNER = 10;
const MAX_WORKSPACE_BYTES = 500 * 1024 * 1024;
const OWNER_TYPES = ['library', 'contact', 'customer', 'vendor', 'invoice', 'bill', 'expense', 'quote', 'salesorder', 'purchaseorder', 'creditnote', 'vendorcredit', 'challan', 'item', 'project'];
const BLOCKED_EXT = /\.(exe|bat|cmd|com|scr|msi|js|vbs|ps1|sh|dll)$/i;

export function createFileService(repos, assertOwned) {
  return {
    async list(userId, wsId, ownerId) { await assertOwned(userId, wsId); return repos.files.list(wsId, ownerId || ''); },
    async upload(userId, wsId, body) {
      await assertOwned(userId, wsId);
      const name = String(body?.name || '').replace(/[\\/\0]/g, '_').slice(0, 200).trim();
      if (!name) throw badRequest('File name is required');
      if (BLOCKED_EXT.test(name)) throw badRequest('This file type is not allowed');
      const ownerType = body.ownerType || 'library', ownerId = String(body.ownerId || '');
      if (!OWNER_TYPES.includes(ownerType)) throw badRequest('Invalid owner type');
      if (typeof body.data !== 'string' || !body.data) throw badRequest('File data is required');
      const buf = Buffer.from(body.data, 'base64');
      if (!buf.length) throw badRequest('File is empty');
      if (buf.length > MAX_FILE_BYTES) throw badRequest('File exceeds the 10 MB limit');
      if (ownerType !== 'library' && (await repos.files.countForOwner(wsId, ownerType, ownerId)) >= MAX_FILES_PER_OWNER) throw badRequest('You can attach at most 10 files');
      if ((await repos.files.usage(wsId)) + buf.length > MAX_WORKSPACE_BYTES) throw badRequest('Workspace storage is full');
      return repos.files.create({ id: crypto.randomBytes(8).toString('hex'), workspaceId: wsId, name, mime: String(body.mime || 'application/octet-stream').slice(0, 100), size: buf.length, ownerType, ownerId, data: buf });
    },
    async get(userId, wsId, fileId) { await assertOwned(userId, wsId); const f = await repos.files.get(wsId, fileId); if (!f) throw notFound('File not found'); return f; },
    async remove(userId, wsId, fileId) { await assertOwned(userId, wsId); if (!(await repos.files.delete(wsId, fileId))) throw notFound('File not found'); },
    async usage(userId, wsId) { await assertOwned(userId, wsId); return { bytes: await repos.files.usage(wsId), limit: MAX_WORKSPACE_BYTES }; },
  };
}
