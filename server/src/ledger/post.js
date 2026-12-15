import crypto from 'node:crypto';

/** Error with a stable code the API can map to an HTTP status. */
export class LedgerError extends Error {
  constructor(code, message, status = 422) { super(message); this.code = code; this.status = status; }
}

const SIDES = new Set(['D', 'C']);

function validate(input) {
  const { companyId, actor, idempotencyKey, entryDate, sourceType, sourceId, lines } = input;
  if (!companyId || !actor || !idempotencyKey || !entryDate || !sourceType || !sourceId)
    throw new LedgerError('INVALID_INPUT', 'companyId, actor, idempotencyKey, entryDate, sourceType and sourceId are required');
  if (!Array.isArray(lines) || lines.length < 2)
    throw new LedgerError('INVALID_INPUT', 'a journal needs at least two lines');
  lines.forEach((l, i) => {
    if (!SIDES.has(l.side)) throw new LedgerError('INVALID_INPUT', `line ${i + 1}: side must be D or C`);
    if (!Number.isSafeInteger(l.amountMinor) || l.amountMinor <= 0)
      throw new LedgerError('INVALID_INPUT', `line ${i + 1}: amountMinor must be a positive integer (minor units)`);
    if (!l.accountId) throw new LedgerError('INVALID_INPUT', `line ${i + 1}: accountId is required`);
  });
  const debits = lines.filter((l) => l.side === 'D').reduce((s, l) => s + l.amountMinor, 0);
  const credits = lines.filter((l) => l.side === 'C').reduce((s, l) => s + l.amountMinor, 0);
  if (debits !== credits) throw new LedgerError('UNBALANCED', `debits ${debits} do not equal credits ${credits}`);
  return { debits };
}

/** Translate database-level rule violations into ledger errors. */
function translate(e) {
  switch (e.code) {
    case 'P0003': return new LedgerError('PERIOD_LOCKED', e.message, 409);
    case 'P0002': return new LedgerError('NO_OPEN_PERIOD', e.message, 422);
    case '23514': return new LedgerError('UNBALANCED', e.message, 422);
    case '42501': return new LedgerError('IMMUTABLE', e.message, 409);
    case '23503': return new LedgerError('UNKNOWN_REFERENCE', e.message, 422);
    default: return e;
  }
}

/**
 * Posts one balanced journal atomically. Idempotent on (companyId, idempotencyKey):
 * a replay with the same payload returns the original journal; a different payload is a conflict.
 */
export async function postJournal(pool, input) {
  validate(input);
  const { companyId, actor, idempotencyKey, entryDate, sourceType, sourceId, description = '', lines, reversesJournalId = null } = input;
  const canonical = JSON.stringify({ entryDate, sourceType, sourceId, description, reversesJournalId,
    lines: lines.map((l) => [l.accountId, l.side, l.amountMinor]) });
  const requestHash = crypto.createHash('sha256').update(canonical).digest('hex');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`${companyId}:${idempotencyKey}`]);
    const prior = await client.query(
      'SELECT id, request_hash FROM journals WHERE company_id = $1 AND idempotency_key = $2', [companyId, idempotencyKey]);
    if (prior.rowCount) {
      await client.query('ROLLBACK');
      if (prior.rows[0].request_hash !== requestHash)
        throw new LedgerError('IDEMPOTENCY_CONFLICT', 'this idempotency key was used with a different payload', 409);
      return { journalId: prior.rows[0].id, replayed: true };
    }
    const accountIds = [...new Set(lines.map((l) => l.accountId))];
    const found = await client.query(
      'SELECT id FROM accounts WHERE company_id = $1 AND id = ANY($2::uuid[])', [companyId, accountIds]);
    if (found.rowCount !== accountIds.length) throw new LedgerError('UNKNOWN_ACCOUNT', 'one or more accounts do not belong to this company');

    const j = await client.query(
      `INSERT INTO journals (company_id, entry_date, description, source_type, source_id, reverses_journal_id,
                             idempotency_key, request_hash, posted_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [companyId, entryDate, description, sourceType, sourceId, reversesJournalId, idempotencyKey, requestHash, actor]);
    const journalId = j.rows[0].id;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      await client.query(
        'INSERT INTO journal_lines (journal_id, line_no, account_id, side, amount_minor) VALUES ($1,$2,$3,$4,$5)',
        [journalId, i + 1, l.accountId, l.side, l.amountMinor]);
    }
    await client.query(
      'INSERT INTO audit_events (company_id, actor, action, ref, detail) VALUES ($1,$2,$3,$4,$5)',
      [companyId, actor, 'journal.posted', journalId, JSON.stringify({ sourceType, sourceId })]);
    await client.query('COMMIT');
    return { journalId, replayed: false };
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    if (e instanceof LedgerError) throw e;
    throw translate(e);
  } finally {
    client.release();
  }
}

/** Corrects a posted journal by posting its exact mirror image, linked to the original. */
export async function reverseJournal(pool, { companyId, actor, journalId, idempotencyKey, entryDate }) {
  const j = await pool.query('SELECT description, source_type, source_id FROM journals WHERE id = $1 AND company_id = $2', [journalId, companyId]);
  if (!j.rowCount) throw new LedgerError('NOT_FOUND', 'journal not found', 404);
  const ls = await pool.query('SELECT account_id, side, amount_minor FROM journal_lines WHERE journal_id = $1 ORDER BY line_no', [journalId]);
  return postJournal(pool, {
    companyId, actor, idempotencyKey, entryDate,
    sourceType: j.rows[0].source_type, sourceId: `${j.rows[0].source_id}:reversal`,
    description: `Reversal: ${j.rows[0].description}`, reversesJournalId: journalId,
    lines: ls.rows.map((l) => ({ accountId: l.account_id, side: l.side === 'D' ? 'C' : 'D', amountMinor: Number(l.amount_minor) })),
  });
}

/** Debit and credit totals per account up to a date (inclusive). Balances come only from posted lines. */
export async function trialBalance(pool, companyId, asOf) {
  const r = await pool.query(`
    SELECT a.code, a.name,
           COALESCE(SUM(l.amount_minor) FILTER (WHERE l.side='D'),0)::bigint AS debit,
           COALESCE(SUM(l.amount_minor) FILTER (WHERE l.side='C'),0)::bigint AS credit
      FROM accounts a
      LEFT JOIN journal_lines l ON l.account_id = a.id
      LEFT JOIN journals j ON j.id = l.journal_id AND j.entry_date <= $2
     WHERE a.company_id = $1
     GROUP BY a.id, a.code, a.name ORDER BY a.code`, [companyId, asOf]);
  return r.rows.map((x) => ({ code: x.code, name: x.name, debit: Number(x.debit), credit: Number(x.credit) }));
}
