import crypto from 'node:crypto';
import { tx } from '../db/connection.js';
import { addDays, addMonths, today } from '../utils/dates.js';

const newId = () => crypto.randomBytes(6).toString('hex');
const nextDate = (d, freq) => (freq === 'weekly' ? addDays(d, 7) : addMonths(d, freq === 'monthly' ? 1 : freq === 'quarterly' ? 3 : 12));

/**
 * Materialises every due recurring profile (invoices / expenses) of one workspace.
 * Runs on sign-in and on a timer, so books stay current even if the app isn't open.
 * Returns the number of documents created.
 */
export function createRecurringService(db, repos) {
  function runForWorkspace(wsId) {
    const ws = repos.workspaces.byId(wsId);
    if (!ws) return 0;
    const profiles = repos.records.list(wsId, 'recurring');
    const due = profiles.filter((r) => r.status !== 'paused' && r.next && r.next <= today());
    if (!due.length) return 0;

    return tx(db, () => {
      const settings = ws.settings;
      settings.prefix ||= { invoice: 'INV-' }; settings.seq ||= { invoice: 1 };
      let created = 0;
      const t = today();
      for (const r of due) {
        let guard = 0;
        while (r.next && r.next <= t && (!r.end || r.next <= r.end) && guard++ < 36) {
          const tpl = r.tpl || {};
          if (r.kind === 'invoice') {
            const n = settings.seq.invoice || 1;
            settings.seq.invoice = n + 1;
            repos.records.upsert(wsId, 'invoices', {
              id: newId(), created: Date.now(), number: `${settings.prefix.invoice || 'INV-'}${String(n).padStart(4, '0')}`,
              contactId: tpl.contactId || '', date: r.next, due: addDays(r.next, tpl.termDays ?? 15),
              lines: JSON.parse(JSON.stringify(tpl.lines || [])), discount: 0, discType: '%', adj: 0,
              notes: tpl.notes || settings.notes || '', terms: settings.terms || '', status: r.auto ? 'sent' : 'draft',
              rate: 1, currency: ws.currency, projectId: tpl.projectId || '', fromRecurring: r.id,
            });
          } else if (r.kind === 'bill') {
            settings.seq.bill ||= 1; settings.prefix.bill ||= 'BILL-';
            const n = settings.seq.bill; settings.seq.bill = n + 1;
            repos.records.upsert(wsId, 'bills', {
              id: newId(), created: Date.now(), number: `${settings.prefix.bill}${String(n).padStart(4, '0')}`,
              contactId: tpl.contactId || '', date: r.next, due: addDays(r.next, tpl.termDays ?? 15),
              lines: JSON.parse(JSON.stringify(tpl.lines || [])), discount: 0, discType: '%', adj: 0, notes: '',
              status: r.auto ? 'sent' : 'draft', rate: 1, currency: ws.currency, projectId: tpl.projectId || '', fromRecurring: r.id,
            });
          } else {
            repos.records.upsert(wsId, 'expenses', {
              id: newId(), created: Date.now(), date: r.next, amount: Number(tpl.amount) || 0, taxRate: tpl.taxRate || 0,
              category: tpl.category || '6990', bank: tpl.bank || '', contactId: tpl.contactId || '', note: r.name, fromRecurring: r.id,
            });
          }
          r.next = nextDate(r.next, r.freq); r.count = (r.count || 0) + 1; created++;
        }
        repos.records.upsert(wsId, 'recurring', r);
      }
      if (created) repos.workspaces.update({ ...ws, settings });
      return created;
    });
  }

  return {
    runForWorkspace,
    runForUser: (userId) => repos.workspaces.listByUser(userId).reduce((n, w) => n + runForWorkspace(w.id), 0),
    runForAll: () => repos.workspaces.all().reduce((n, w) => n + runForWorkspace(w.id), 0),
  };
}
