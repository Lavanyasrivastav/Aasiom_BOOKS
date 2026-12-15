import { Router } from 'express';
import { requireAuth } from '../middleware/index.js';
import { postJournal, reverseJournal, trialBalance, LedgerError } from '../ledger/post.js';
import { badRequest, notFound, HttpError } from '../utils/httpError.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO4217 = /^[A-Z]{3}$/;
const ACCOUNT_TYPES = ['asset', 'liability', 'equity', 'income', 'expense'];

const need = (ok, msg) => { if (!ok) throw badRequest(msg); };
const body = (req) => req.body || {};

/** Double-entry ledger API backed by PostgreSQL. Every route is scoped to a company the caller owns. */
export function createLedgerRouter({ pool, repos }) {
  const r = Router();
  r.use(requireAuth(repos));

  const owned = async (req) => {
    const c = await pool.query('SELECT id, currency FROM companies WHERE id = $1 AND owner_id = $2', [req.params.companyId, req.user.id]);
    if (!c.rowCount) throw notFound('Company not found');
    return c.rows[0];
  };

  r.post('/companies', async (req, res) => {
    const { name, currency } = body(req);
    need(typeof name === 'string' && name.trim().length >= 1 && name.length <= 200, 'name is required (max 200 characters)');
    need(typeof currency === 'string' && ISO4217.test(currency), 'currency must be a 3-letter ISO code, e.g. INR');
    const c = await pool.query('INSERT INTO companies (owner_id, name, currency) VALUES ($1,$2,$3) RETURNING id, name, currency, created_at',
      [req.user.id, name.trim(), currency]);
    res.status(201).json(c.rows[0]);
  });

  r.get('/companies', async (req, res) => {
    const c = await pool.query('SELECT id, name, currency, created_at FROM companies WHERE owner_id = $1 ORDER BY created_at', [req.user.id]);
    res.json(c.rows);
  });

  r.post('/companies/:companyId/periods', async (req, res) => {
    await owned(req);
    const { start, end } = body(req);
    need(DATE.test(start) && DATE.test(end) && end >= start, 'start and end must be YYYY-MM-DD with end on or after start');
    await pool.query('INSERT INTO fiscal_periods (company_id, period_start, period_end) VALUES ($1,$2,$3)', [req.params.companyId, start, end]);
    res.status(201).json({ start, end, locked: false });
  });

  r.post('/companies/:companyId/periods/:start/lock', async (req, res) => {
    await owned(req);
    const u = await pool.query('UPDATE fiscal_periods SET locked = true WHERE company_id = $1 AND period_start = $2 RETURNING period_start', [req.params.companyId, req.params.start]);
    if (!u.rowCount) throw notFound('Period not found');
    res.json({ start: req.params.start, locked: true });
  });

  r.post('/companies/:companyId/accounts', async (req, res) => {
    await owned(req);
    const { code, name, type } = body(req);
    need(typeof code === 'string' && /^[A-Za-z0-9.-]{1,20}$/.test(code), 'code is required (letters, digits, . or -; max 20)');
    need(typeof name === 'string' && name.trim().length >= 1, 'name is required');
    need(ACCOUNT_TYPES.includes(type), `type must be one of ${ACCOUNT_TYPES.join(', ')}`);
    try {
      const a = await pool.query('INSERT INTO accounts (company_id, code, name, type) VALUES ($1,$2,$3,$4) RETURNING id, code, name, type',
        [req.params.companyId, code, name.trim(), type]);
      res.status(201).json(a.rows[0]);
    } catch (e) {
      if (e.code === '23505') throw new HttpError(409, 'An account with this code already exists');
      throw e;
    }
  });

  r.get('/companies/:companyId/accounts', async (req, res) => {
    await owned(req);
    const a = await pool.query('SELECT id, code, name, type FROM accounts WHERE company_id = $1 ORDER BY code', [req.params.companyId]);
    res.json(a.rows);
  });

  r.post('/companies/:companyId/journals', async (req, res) => {
    await owned(req);
    const b = body(req);
    need(typeof b.idempotencyKey === 'string' && b.idempotencyKey.length >= 8 && b.idempotencyKey.length <= 128, 'idempotencyKey is required (8 to 128 characters)');
    need(DATE.test(b.entryDate), 'entryDate must be YYYY-MM-DD');
    need(typeof b.sourceType === 'string' && b.sourceType.length > 0, 'sourceType is required');
    need(typeof b.sourceId === 'string' && b.sourceId.length > 0, 'sourceId is required');
    need(Array.isArray(b.lines), 'lines must be an array');
    const result = await postJournal(pool, {
      companyId: req.params.companyId, actor: req.user.id, idempotencyKey: b.idempotencyKey,
      entryDate: b.entryDate, sourceType: b.sourceType, sourceId: b.sourceId, description: b.description || '',
      lines: b.lines.map((l) => ({ accountId: l.accountId, side: l.side, amountMinor: l.amountMinor })),
    });
    res.status(result.replayed ? 200 : 201).json(result);
  });

  r.post('/companies/:companyId/journals/:journalId/reverse', async (req, res) => {
    await owned(req);
    const b = body(req);
    need(typeof b.idempotencyKey === 'string' && b.idempotencyKey.length >= 8, 'idempotencyKey is required (min 8 characters)');
    need(DATE.test(b.entryDate), 'entryDate must be YYYY-MM-DD');
    const result = await reverseJournal(pool, { companyId: req.params.companyId, actor: req.user.id, journalId: req.params.journalId,
      idempotencyKey: b.idempotencyKey, entryDate: b.entryDate });
    res.status(result.replayed ? 200 : 201).json(result);
  });

  r.get('/companies/:companyId/trial-balance', async (req, res) => {
    await owned(req);
    const asOf = req.query.asOf;
    need(typeof asOf === 'string' && DATE.test(asOf), 'asOf query parameter must be YYYY-MM-DD');
    const rows = await trialBalance(pool, req.params.companyId, asOf);
    const debit = rows.reduce((s, x) => s + x.debit, 0), credit = rows.reduce((s, x) => s + x.credit, 0);
    res.json({ asOf, accounts: rows, totals: { debit, credit, balanced: debit === credit } });
  });

  // Maps ledger rule violations to HTTP responses with a stable machine-readable code.
  r.use((err, _req, res, next) => {
    if (err instanceof LedgerError) return res.status(err.status).json({ error: err.message, code: err.code });
    next(err);
  });
  return r;
}
