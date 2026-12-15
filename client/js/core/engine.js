'use strict';
/* ================= Aasiom Books — core: utils, data store, accounting engine ================= */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const D = s => new Date(s + 'T00:00:00');
const addDays = (s, n) => { const d = D(s); d.setDate(d.getDate() + n); return ymd(d); };
const addMonths = (s, n) => { const d = D(s), day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return ymd(d); };
const monthKey = s => s.slice(0, 7);
const daysBetween = (a, b) => Math.round((D(b) - D(a)) / 864e5);
const fmtDate = s => s ? D(s).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const monthLabel = k => D(k + '-01').toLocaleDateString('en-US', { month: 'short' });
const monthLong = k => D(k + '-01').toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
const sum = (a, f = x => x) => a.reduce((s, x) => s + (+f(x) || 0), 0);
const initials = s => (s || '?').split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const hue = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 65% 52%)`; };
const lastMonths = (n, from = new Date()) => { const o = []; for (let i = n - 1; i >= 0; i--) { const d = new Date(from.getFullYear(), from.getMonth() - i, 1); o.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`); } return o; };

const CURRENCIES = { INR: ['₹', 'en-IN'], USD: ['$', 'en-US'], EUR: ['€', 'de-DE'], GBP: ['£', 'en-GB'], AED: ['AED', 'en-AE'], AUD: ['A$', 'en-AU'], CAD: ['C$', 'en-CA'], SGD: ['S$', 'en-SG'], JPY: ['¥', 'ja-JP'] };
const curOf = c => c || (DB.state && DB.ws ? DB.ws.currency : 'INR');
function money(n, cur) {
  cur = curOf(cur);
  try { return new Intl.NumberFormat((CURRENCIES[cur] || [0, 'en-US'])[1], { style: 'currency', currency: cur, maximumFractionDigits: cur === 'JPY' ? 0 : 2 }).format(n || 0); }
  catch (e) { return (n || 0).toFixed(2); }
}
function compact(n, cur) {
  cur = curOf(cur); const sym = (CURRENCIES[cur] || [cur])[0], a = Math.abs(n || 0), s = n < 0 ? '-' : '';
  if (cur === 'INR') { if (a >= 1e7) return `${s}${sym}${(a / 1e7).toFixed(2)}Cr`; if (a >= 1e5) return `${s}${sym}${(a / 1e5).toFixed(2)}L`; if (a >= 1e3) return `${s}${sym}${(a / 1e3).toFixed(1)}K`; }
  else { if (a >= 1e9) return `${s}${sym}${(a / 1e9).toFixed(2)}B`; if (a >= 1e6) return `${s}${sym}${(a / 1e6).toFixed(2)}M`; if (a >= 1e3) return `${s}${sym}${(a / 1e3).toFixed(1)}K`; }
  return `${s}${sym}${a.toFixed(0)}`;
}
const pct = (n, d = 1) => `${(n || 0).toFixed(d)}%`;

/* ---------- event bus ---------- */
const Bus = { h: {}, on(e, f) { (this.h[e] = this.h[e] || []).push(f); }, emit(e, ...a) { (this.h[e] || []).forEach(f => f(...a)); } };

/* ---------- chart of accounts ---------- */
const BASE_COA = [
  { code: '1100', name: 'Accounts Receivable', type: 'asset', group: 'Current Assets' },
  { code: '1200', name: 'Inventory Asset', type: 'asset', group: 'Current Assets' },
  { code: '2000', name: 'Accounts Payable', type: 'liability', group: 'Current Liabilities' },
  { code: '2100', name: 'Tax Payable (GST/VAT)', type: 'liability', group: 'Current Liabilities' },
  { code: '2200', name: 'Loans & Credit Cards', type: 'liability', group: 'Liabilities' },
  { code: '3000', name: "Owner's Equity", type: 'equity', group: 'Equity' },
  { code: '3100', name: 'Opening Balance Equity', type: 'equity', group: 'Equity' },
  { code: '3200', name: "Owner's Drawings", type: 'equity', group: 'Equity' },
  { code: '4000', name: 'Product Sales', type: 'income', group: 'Income' },
  { code: '4100', name: 'Service Revenue', type: 'income', group: 'Income' },
  { code: '4900', name: 'Other Income', type: 'income', group: 'Income' },
  { code: '4950', name: 'Realised exchange gain / loss', type: 'income', group: 'Income' },
  { code: '5000', name: 'Cost of Goods Sold', type: 'expense', group: 'Cost of Goods Sold' },
  { code: '6000', name: 'Rent', type: 'expense', group: 'Operating Expenses' },
  { code: '6100', name: 'Utilities & Internet', type: 'expense', group: 'Operating Expenses' },
  { code: '6200', name: 'Salaries & Wages', type: 'expense', group: 'Operating Expenses' },
  { code: '6300', name: 'Marketing & Ads', type: 'expense', group: 'Operating Expenses' },
  { code: '6400', name: 'Software & Subscriptions', type: 'expense', group: 'Operating Expenses' },
  { code: '6500', name: 'Travel', type: 'expense', group: 'Operating Expenses' },
  { code: '6600', name: 'Meals & Entertainment', type: 'expense', group: 'Operating Expenses' },
  { code: '6700', name: 'Office Supplies', type: 'expense', group: 'Operating Expenses' },
  { code: '6800', name: 'Professional Fees', type: 'expense', group: 'Operating Expenses' },
  { code: '6850', name: 'Bank Charges', type: 'expense', group: 'Operating Expenses' },
  { code: '6900', name: 'Taxes & Licenses', type: 'expense', group: 'Operating Expenses' },
  { code: '6990', name: 'Other Expenses', type: 'expense', group: 'Operating Expenses' },
];

/* ---------- documents ---------- */
const lineNet = l => (+l.qty || 0) * (+l.rate || 0) * (1 - (+l.disc || 0) / 100);
function docTotals(doc) {
  let sub = 0, tax = 0;
  for (const l of doc.lines || []) { const n = lineNet(l); sub += n; tax += n * (+l.tax || 0) / 100; }
  const discount = doc.discType === '%' ? sub * (+doc.discount || 0) / 100 : Math.min(+doc.discount || 0, sub);
  const k = sub ? discount / sub : 0, taxA = tax * (1 - k), adj = +doc.adj || 0;
  return { sub: r2(sub), discount: r2(discount), tax: r2(taxA), adj, total: r2(sub - discount + taxA + adj) };
}
const CREDIT_COLS = ['creditnotes', 'vendorcredits'];
const creditsAppliedTo = id => sum(CREDIT_COLS.flatMap(c => DB.d[c]).filter(cn => cn.status !== 'draft' && cn.status !== 'void'), cn => sum((cn.applied || []).filter(a => a.docId === id), a => a.amount));
const paidOf = id => r2(sum(DB.d.payments.filter(p => p.docId === id), p => p.amount) + creditsAppliedTo(id));
/** remaining credit on a credit note / vendor credit (refunds are payments with docId = the credit note) */
const creditBalance = cn => r2(docTotals(cn).total - sum(DB.d.payments.filter(p => p.docId === cn.id), p => p.amount) - sum(cn.applied || [], a => a.amount));
const NON_POSTING = ['quote', 'salesorder', 'challan', 'purchaseorder'];
const balanceOf = doc => r2(docTotals(doc).total - paidOf(doc.id));
/** settlements and credit allocations dated on or before asOf (all of them when asOf is empty) */
const paidAsOf = (id, asOf) => r2(sum(DB.d.payments.filter(p => p.docId === id && (!asOf || p.date <= asOf)), p => p.amount)
  + sum(CREDIT_COLS.flatMap(c => DB.d[c]).filter(cn => cn.status !== 'draft' && cn.status !== 'void'), cn => sum((cn.applied || []).filter(a => a.docId === id && (!asOf || !a.date || a.date <= asOf)), a => a.amount)));
const balanceAsOf = (doc, asOf) => r2(docTotals(doc).total - paidAsOf(doc.id, asOf));
function docStatus(doc, kind) {
  if (NON_POSTING.includes(kind)) return doc.status;
  if (kind === 'creditnote' || kind === 'vendorcredit') { if (doc.status === 'draft' || doc.status === 'void') return doc.status; return creditBalance(doc) <= .005 ? 'closed' : 'open'; }
  if (doc.status === 'draft' || doc.status === 'void') return doc.status;
  const t = docTotals(doc).total, p = paidOf(doc.id);
  if (t > 0 && p >= t - .005) return 'paid';
  if (doc.due && doc.due < today()) return 'overdue';
  return p > 0 ? 'partial' : 'sent';
}
const contactName = id => { const c = DB.find('contacts', id); return c ? c.name : '—'; };
/** quantity on hand at asOf (YYYY-MM-DD); no asOf means now. Movements dated after asOf are ignored. */
function stockAsOf(item, asOf) {
  const d = DB.d, ok = x => !asOf || x.date <= asOf; let q = +item.opening || 0;
  for (const b of d.bills) if (b.status !== 'draft' && b.status !== 'void' && ok(b)) for (const l of b.lines) if (l.itemId === item.id) q += +l.qty || 0;
  for (const i of d.invoices) if (i.status !== 'draft' && i.status !== 'void' && ok(i)) for (const l of i.lines) if (l.itemId === item.id) q -= +l.qty || 0;
  for (const c of d.creditnotes) if (c.status !== 'draft' && c.status !== 'void' && ok(c)) for (const l of c.lines) if (l.itemId === item.id) q += +l.qty || 0;
  for (const c of d.vendorcredits) if (c.status !== 'draft' && c.status !== 'void' && ok(c)) for (const l of c.lines) if (l.itemId === item.id) q -= +l.qty || 0;
  for (const a of d.adjustments) if (a.itemId === item.id && ok(a)) q += +a.qty || 0;
  return q;
}
const stockOf = item => stockAsOf(item, null);

/* ---------- double-entry ledger ----------
   Posting documents (invoices, bills, credit notes, vendor credits) are FROZEN when they are issued:
   their journal lines are stored in doc.frozen and not recomputed afterwards, so later changes to
   item costs or tax rules cannot rewrite past profit. Drafts are never posted. Editing a live
   document re-freezes it (an explicit correction). */
const POSTING = [['invoices', 'invoice'], ['bills', 'bill'], ['creditnotes', 'creditnote'], ['vendorcredits', 'vendorcredit']];
/** splits a rupee amount across lines in whole paise (largest remainder), so the lines sum exactly */
function allocPaise(values) {
  const raw = values.map(v => v * 100), fl = raw.map(Math.floor);
  const target = Math.round(raw.reduce((a, b) => a + b, 0));
  let rem = target - fl.reduce((a, b) => a + b, 0);
  const order = raw.map((v, i) => [v - fl[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let j = 0; j < rem; j++) fl[order[j][1]]++;
  return fl.map(p => p / 100);
}
function docEntries(kind, doc, items) {
  const E = [], n = doc.number, date = doc.date;
  const push = (acc, dr, cr, memo) => {
    const v = r2((dr || 0) - (cr || 0)); if (!v) return;
    E.push({ date, acc, dr: v > 0 ? v : 0, cr: v < 0 ? -v : 0, ref: n || '', memo: memo || '', tag: '' });
  };
  const t = docTotals(doc), r = doc.rate || 1, k = 1 - (t.sub ? t.discount / t.sub : 0);
  const stockCost = (l, it) => (+l.qty || 0) * it.cost * r;
  const A = allocPaise(doc.lines.map(l => lineNet(l) * k * r));
  if (kind === 'invoice') {
    if (doc.isOpening) { const v = t.total * r; push('1100', v, 0, 'Opening balance'); push('3100', 0, v, 'Opening balance'); return E; }
    const m = 'Invoice ' + n; push('1100', t.total * r, 0, m);
    for (const [i, l] of doc.lines.entries()) {
      const it = items[l.itemId], goods = it && it.type === 'goods';
      push(goods ? '4000' : '4100', 0, A[i], m);
      if (goods && it.cost) { const c = stockCost(l, it); push('5000', c, 0, 'COGS ' + n); push('1200', 0, c, 'COGS ' + n); }
    }
    push('2100', 0, t.tax * r, m + ' tax'); push('4900', 0, t.adj * r, m + ' adjustment');
  } else if (kind === 'bill') {
    if (doc.isOpening) { const v = t.total * r; push('3100', v, 0, 'Opening balance'); push('2000', 0, v, 'Opening balance'); return E; }
    const m = 'Bill ' + n;
    for (const [i, l] of doc.lines.entries()) { const it = items[l.itemId]; push(it && it.type === 'goods' ? '1200' : (l.acc || '6990'), A[i], 0, m); }
    push('2100', t.tax * r, 0, m + ' input tax'); push('6990', t.adj * r, 0, m + ' adjustment');
    push('2000', 0, t.total * r, m);
  } else if (kind === 'creditnote') {
    const m = 'Credit note ' + n;
    for (const [i, l] of doc.lines.entries()) {
      const it = items[l.itemId], goods = it && it.type === 'goods';
      push(goods ? '4000' : '4100', A[i], 0, m);
      if (goods && it.cost) { const c = stockCost(l, it); push('1200', c, 0, 'Stock returned ' + n); push('5000', 0, c, 'Stock returned ' + n); }
    }
    push('2100', t.tax * r, 0, m + ' tax'); push('4900', t.adj * r, 0, m + ' adjustment'); push('1100', 0, t.total * r, m);
  } else {
    const m = 'Vendor credit ' + n; push('2000', t.total * r, 0, m);
    for (const [i, l] of doc.lines.entries()) { const it = items[l.itemId]; push(it && it.type === 'goods' ? '1200' : (l.acc || '6990'), 0, A[i], m); }
    push('2100', 0, t.tax * r, m + ' tax'); push('6990', 0, t.adj * r, m + ' adjustment');
  }
  return E;
}
/** freezes every live posting document that has no frozen lines yet; returns how many were frozen */
function freezeIssued(d) {
  const items = Object.fromEntries(d.items.map(i => [i.id, i])); let n = 0;
  for (const [col, kind] of POSTING) for (const x of d[col]) {
    if (x.status === 'draft' || x.status === 'void' || x.frozen) continue;
    x.frozen = docEntries(kind, x, items); n++;
  }
  return n;
}
/* ---------- double-entry ledger generated from every transaction ---------- */
function buildLedger() {
  const d = DB.d, L = [];
  const push = (date, acc, dr, cr, ref, memo, tag) => {
    const n = r2((dr || 0) - (cr || 0)); if (!n) return;
    L.push({ date, acc, dr: n > 0 ? n : 0, cr: n < 0 ? -n : 0, ref: ref || '', memo: memo || '', tag: tag || '' });
  };
  const items = Object.fromEntries(d.items.map(i => [i.id, i]));
  const live = x => x.status !== 'draft' && x.status !== 'void';
  const docs = {};
  for (const b of d.banks) if (+b.opening) { const a = 'bank:' + b.id; push(b.openDate || today(), a, +b.opening, 0, 'OPEN', 'Opening balance — ' + b.name, 'Opening'); push(b.openDate || today(), '3100', 0, +b.opening, 'OPEN', 'Opening balance — ' + b.name); }
  for (const i of d.items) if (i.type === 'goods' && +i.opening && +i.cost) { const v = i.opening * i.cost, od = i.openDate || '2000-01-01'; push(od, '1200', v, 0, 'OPEN', 'Opening stock — ' + i.name); push(od, '3100', 0, v, 'OPEN', 'Opening stock — ' + i.name); }
  for (const [col, kind] of POSTING) for (const x of d[col]) {
    docs[x.id] = x; if (!live(x)) continue;
    for (const e of x.frozen || docEntries(kind, x, items)) L.push({ ...e });
  }
  for (const a of d.adjustments) {              // inventory adjustment: stock gain/loss against an account
    const it = items[a.itemId]; if (!it) continue; const v = (+a.qty || 0) * (it.cost || 0), acc = a.account || '5000', m = 'Inventory adjustment — ' + it.name;
    push(a.date, '1200', v, 0, a.number || 'ADJ', m); push(a.date, acc, 0, v, a.number || 'ADJ', m);
  }
  for (const p of d.payments) {
    const doc = docs[p.docId]; if (!doc) continue; const r = doc.rate || 1, a = 'bank:' + p.bank;
    if (p.kind === 'refund') { push(p.date, '1100', p.amount * r, 0, doc.number, 'Refund to ' + contactName(doc.contactId)); push(p.date, a, 0, p.amount * r, doc.number, 'Credit note refund', 'Refunds'); continue; }
    if (p.kind === 'vrefund') { push(p.date, a, p.amount * r, 0, doc.number, 'Refund from ' + contactName(doc.contactId), 'Refunds'); push(p.date, '2000', 0, p.amount * r, doc.number, 'Vendor credit refund'); continue; }
    // carrying amount (document rate) releases the receivable/payable; cash uses the settlement rate when given
    const settle = +p.rate > 0 ? +p.rate : r, carry = r2(p.amount * r), cash = r2(p.amount * settle);
    if (p.kind === 'in') {
      const g = r2(cash - carry);                       // realised gain when cash exceeds the carrying amount
      push(p.date, a, cash, 0, doc.number, 'Payment from ' + contactName(doc.contactId), 'Customer payments');
      push(p.date, '1100', 0, carry, doc.number, 'Payment received');
      push(p.date, '4950', g < 0 ? -g : 0, g > 0 ? g : 0, doc.number, 'Realised exchange difference');
    } else {
      const g = r2(carry - cash);                       // realised gain when we pay less than the carrying amount
      push(p.date, '2000', carry, 0, doc.number, 'Payment made');
      push(p.date, a, 0, cash, doc.number, 'Payment to ' + contactName(doc.contactId), 'Vendor payments');
      push(p.date, '4950', g < 0 ? -g : 0, g > 0 ? g : 0, doc.number, 'Realised exchange difference');
    }
  }
  for (const e of d.expenses) {
    const tx = (+e.amount || 0) * (+e.taxRate || 0) / 100, a = 'bank:' + e.bank, m = e.note || 'Expense';
    push(e.date, e.category || '6990', +e.amount, 0, 'EXP', m); push(e.date, '2100', tx, 0, 'EXP', m + ' input tax'); push(e.date, a, 0, (+e.amount || 0) + tx, 'EXP', m, 'Expenses');
  }
  for (const t of d.txns) {
    const a = 'bank:' + t.bank, m = t.desc || t.type;
    if (t.type === 'deposit') { push(t.date, a, +t.amount, 0, 'TXN', m, 'Deposits'); push(t.date, t.account || '4900', 0, +t.amount, 'TXN', m); }
    else if (t.type === 'withdrawal') { push(t.date, t.account || '6990', +t.amount, 0, 'TXN', m); push(t.date, a, 0, +t.amount, 'TXN', m, 'Withdrawals'); }
    else if (t.type === 'transfer') { push(t.date, 'bank:' + t.toBank, +t.amount, 0, 'TXN', m, 'Transfers'); push(t.date, a, 0, +t.amount, 'TXN', m, 'Transfers'); }
  }
  for (const j of d.journals) for (const l of j.lines) push(j.date, l.acc, +l.debit, +l.credit, j.number, j.memo);
  return L.filter(x => d.banks.some(b => 'bank:' + b.id === x.acc) || !x.acc.startsWith('bank:'));
}
/* helpers over the ledger */
function trial(from, to) {
  const m = {};
  for (const e of DB.ledger()) { if ((from && e.date < from) || (to && e.date > to)) continue; const a = m[e.acc] = m[e.acc] || { code: e.acc, dr: 0, cr: 0 }; a.dr += e.dr; a.cr += e.cr; }
  return Object.values(m).map(a => ({ ...a, name: accName(a.code), type: (accOf(a.code) || {}).type || 'expense' })).sort((a, b) => a.code.localeCompare(b.code));
}
function profitLoss(from, to) {
  const t = trial(from, to), inc = [], cogs = [], exp = [];
  for (const a of t) {
    if (a.type === 'income') inc.push({ code: a.code, name: a.name, amt: r2(a.cr - a.dr) });
    else if (a.type === 'expense') (a.code === '5000' ? cogs : exp).push({ code: a.code, name: a.name, amt: r2(a.dr - a.cr) });
  }
  const income = sum(inc, x => x.amt), cost = sum(cogs, x => x.amt), expense = sum(exp, x => x.amt);
  return { inc, cogs, exp, income, cost, gross: income - cost, expense, net: income - cost - expense };
}
function balanceSheet(asOf) {
  const t = trial(null, asOf), A = [], Li = [], Eq = []; let earn = 0;
  for (const a of t) {
    if (a.type === 'asset') A.push({ ...a, amt: r2(a.dr - a.cr) });
    else if (a.type === 'liability') Li.push({ ...a, amt: r2(a.cr - a.dr) });
    else if (a.type === 'equity') Eq.push({ ...a, amt: r2(a.cr - a.dr) });
    else if (a.type === 'income') earn += a.cr - a.dr; else earn -= a.dr - a.cr;
  }
  const assets = sum(A, x => x.amt), liab = sum(Li, x => x.amt), equity = sum(Eq, x => x.amt) + earn;
  return { A, Li, Eq, earn: r2(earn), assets, liab, equity };
}
function monthly(n = 12) {
  const keys = lastMonths(n), m = Object.fromEntries(keys.map(k => [k, { key: k, income: 0, expense: 0 }]));
  for (const e of DB.ledger()) { const x = m[monthKey(e.date)]; if (!x) continue; const t = (accOf(e.acc) || {}).type; if (t === 'income') x.income += e.cr - e.dr; else if (t === 'expense') x.expense += e.dr - e.cr; }
  return keys.map(k => { const x = m[k]; x.net = x.income - x.expense; return x; });
}
const cashBalance = () => sum(DB.d.banks, b => bankBalance(b.id));
function bankBalance(id, asOf) { let s = 0; for (const e of DB.ledger()) if (e.acc === 'bank:' + id && (!asOf || e.date <= asOf)) s += e.dr - e.cr; return r2(s); }
function aging(kind, asOf) {
  const list = kind === 'invoice' ? DB.d.invoices : DB.d.bills, B = { current: 0, d1: 0, d2: 0, d3: 0, d4: 0 }, rows = [];
  for (const x of list) {
    if (x.status === 'draft' || x.status === 'void') continue; if (asOf && x.date > asOf) continue;
    const bal = balanceAsOf(x, asOf) * (x.rate || 1); if (bal <= .005) continue;
    const od = daysBetween(x.due || x.date, asOf || today()); const k = od <= 0 ? 'current' : od <= 15 ? 'd1' : od <= 30 ? 'd2' : od <= 45 ? 'd3' : 'd4';
    B[k] += bal; rows.push({ doc: x, bal, od });
  }
  return { B, rows, total: sum(Object.values(B)) };
}
const receivables = () => aging('invoice').total, payables = () => aging('bill').total;
