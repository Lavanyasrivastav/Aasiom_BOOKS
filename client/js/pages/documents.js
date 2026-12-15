'use strict';
/* ================= Transaction documents: quotes, sales orders, invoices, delivery challans, credit notes,
   purchase orders, bills, vendor credits — one config-driven engine (list · editor · viewer · conversions) ================= */
const BENEFIT = {
  quote: ['Send professional estimates in seconds', 'Convert an accepted quote to an invoice or sales order', 'Track accepted vs declined quotes'],
  salesorder: ['Confirm what a customer has ordered', 'Convert to invoice or delivery challan in one click', 'Keep a clear fulfilment trail'],
  invoice: ['Get paid faster with clear due dates', 'Record partial payments and apply credits', 'Print or email a polished PDF'],
  challan: ['Hand over goods with a proper delivery note', 'Invoice delivered goods when ready', 'Track what was sent to whom'],
  creditnote: ['Handle returns and price corrections cleanly', 'Apply credit to open invoices or refund it', 'Stock is restored automatically for returned goods'],
  purchaseorder: ['Order from vendors with a formal PO', 'Convert a received order into a bill', 'Track what is still pending'],
  bill: ['Never miss a vendor due date', 'Record payments in full or in parts', 'Attach the vendor invoice copy'],
  vendorcredit: ['Record returns and discounts from vendors', 'Apply the credit to open bills or get a refund', 'Keeps payables accurate'],
};
const DOC = {
  quote: { col: 'quotes', label: 'Quote', plural: 'Quotes', party: 'customer', partyLabel: 'Customer', route: 'quotes', openStatus: 'sent', openLabel: 'Save & Send', d2: 'Expiry date', statuses: ['draft', 'sent', 'accepted', 'declined', 'invoiced'], convert: [['invoice', 'Convert to Invoice', 'invoiced'], ['salesorder', 'Convert to Sales Order', 'accepted']], icon: 'file', title: 'Quote', sub: 'Estimates you send to customers', empty: ['Impress customers with a quote', 'Create quotes, send them and convert to invoices when accepted.'] },
  salesorder: { col: 'salesorders', label: 'Sales Order', plural: 'Sales Orders', party: 'customer', partyLabel: 'Customer', route: 'salesorders', openStatus: 'open', openLabel: 'Save & Confirm', d2: 'Expected shipment', statuses: ['draft', 'open', 'invoiced', 'closed'], convert: [['invoice', 'Convert to Invoice', 'invoiced'], ['challan', 'Create Delivery Challan', 'open']], icon: 'list', title: 'Sales Order', sub: 'Confirmed customer orders', empty: ['Confirm orders before you invoice', 'Capture what customers ordered and fulfil it with challans and invoices.'] },
  invoice: { col: 'invoices', label: 'Invoice', plural: 'Invoices', party: 'customer', partyLabel: 'Customer', route: 'invoices', post: 'ar', hasDue: true, openStatus: 'sent', openLabel: 'Save & Send', icon: 'receipt', title: 'INVOICE', sub: 'Bill your customers and get paid', empty: ['Time to get paid!', 'Create and send professional invoices, record payments and track what is due.'] },
  challan: { col: 'challans', label: 'Delivery Challan', plural: 'Delivery Challans', party: 'customer', partyLabel: 'Customer', route: 'challans', openStatus: 'open', openLabel: 'Save & Open', statuses: ['draft', 'open', 'delivered', 'invoiced'], convert: [['invoice', 'Convert to Invoice', 'invoiced']], icon: 'box', title: 'DELIVERY CHALLAN', sub: 'Delivery notes for goods you send', empty: ['Send goods with a delivery challan', 'Create challans for deliveries and convert them to invoices later.'] },
  creditnote: { col: 'creditnotes', label: 'Credit Note', plural: 'Credit Notes', party: 'customer', partyLabel: 'Customer', route: 'creditnotes', post: 'car', openStatus: 'open', openLabel: 'Save & Open', icon: 'repeat', title: 'CREDIT NOTE', sub: 'Returns and adjustments for customers', empty: ['Issue a credit note', 'Handle returns and corrections — apply the credit to invoices or refund it.'] },
  purchaseorder: { col: 'purchaseorders', label: 'Purchase Order', plural: 'Purchase Orders', party: 'vendor', partyLabel: 'Vendor', route: 'purchaseorders', openStatus: 'issued', openLabel: 'Save & Issue', d2: 'Expected delivery', statuses: ['draft', 'issued', 'billed', 'closed'], convert: [['bill', 'Convert to Bill', 'billed']], icon: 'store', title: 'PURCHASE ORDER', sub: 'Orders you place with vendors', empty: ['Create your first purchase order', 'Order from vendors and turn received goods into bills.'] },
  bill: { col: 'bills', label: 'Bill', plural: 'Bills', party: 'vendor', partyLabel: 'Vendor', route: 'bills', post: 'ap', hasDue: true, openStatus: 'sent', openLabel: 'Save & Open', icon: 'file', title: 'BILL', sub: 'What you owe your vendors', empty: ['Add the bills you owe', 'Record vendor bills, schedule payments and never miss a due date.'] },
  vendorcredit: { col: 'vendorcredits', label: 'Vendor Credit', plural: 'Vendor Credits', party: 'vendor', partyLabel: 'Vendor', route: 'vendorcredits', post: 'cap', openStatus: 'open', openLabel: 'Save & Open', icon: 'repeat', title: 'VENDOR CREDIT', sub: 'Credits you receive from vendors', empty: ['Record a vendor credit', 'Track returns and discounts from vendors and apply them to bills.'] },
};
const kindOfCol = c => Object.keys(DOC).find(k => DOC[k].col === c);
const isCreditKind = k => DOC[k].post === 'car' || DOC[k].post === 'cap';
const isLocked = d => !!(DB.S.lockDate && d && d <= DB.S.lockDate);
const lockWarn = () => toast(`Books are locked up to ${fmtDate(DB.S.lockDate)} — change it under Accountant → Transaction Locking`, 'err');
const capWord = s => s.charAt(0).toUpperCase() + s.slice(1);

/** due date from a contact's payment terms (supports end-of-month terms) */
function dueFor(c, date) {
  const key = c && c.termsKey;
  if (key === 'eom') { const d = D(date); return ymd(new Date(d.getFullYear(), d.getMonth() + 1, 0)); }
  if (key === 'eonm') { const d = D(date); return ymd(new Date(d.getFullYear(), d.getMonth() + 2, 0)); }
  return addDays(date, c ? (c.terms ?? 15) : 15);
}
/** item price after the contact's price list (markup / markdown / per-item rates) */
function priceFor(item, contact, base) {
  const pl = contact && contact.priceListId && DB.find('pricelists', contact.priceListId); if (!pl) return base;
  if (pl.mode === 'peritem') { const v = pl.rates && pl.rates[item.id]; return v === undefined || v === '' ? base : +v; }
  const p = (+pl.pct || 0) / 100, v = pl.mode === 'markdown' ? base * (1 - p) : base * (1 + p);
  return pl.round ? Math.round(v) : r2(v);
}

/* ---------- list ---------- */
const docList = kind => () => {
  const K = DOC[kind], all = DB.d[K.col], st = d => docStatus(d, kind), credit = isCreditKind(kind), posting = !!K.post;
  const tabs = !posting ? [['all', 'All'], ...K.statuses.map(s => [s, capWord(s), d => d.status === s])]
    : credit ? [['all', 'All'], ['open', 'Open', d => st(d) === 'open'], ['closed', 'Closed', d => st(d) === 'closed'], ['draft', 'Draft', d => st(d) === 'draft']]
      : [['all', 'All'], ['draft', 'Draft', d => st(d) === 'draft'], ['sent', 'Open', d => ['sent', 'partial'].includes(st(d))], ['overdue', 'Overdue', d => st(d) === 'overdue'], ['paid', 'Paid', d => st(d) === 'paid']];
  const ag = K.hasDue ? aging(kind === 'bill' ? 'bill' : 'invoice') : null, recv = kind === 'bill' ? 'out' : 'in';
  const mPaid = sum(DB.d.payments.filter(p => p.kind === recv && monthKey(p.date) === monthKey(today())), p => p.amount);
  const top = ag ? `<div class="grid g3 stagger" style="margin-bottom:18px">${kpi('Outstanding', ag.total, { icon: 'clock', color: 'var(--c4)', sub: `${ag.rows.length} open` })}${kpi('Overdue', sum(ag.rows.filter(r => r.od > 0), r => r.bal), { icon: 'alert', color: 'var(--c5)', sub: `${ag.rows.filter(r => r.od > 0).length} document(s)` })}${kpi(kind === 'bill' ? 'Paid this month' : 'Received this month', mPaid, { icon: 'check', color: 'var(--c3)' })}</div>`
    : credit ? `<div class="grid g3 stagger" style="margin-bottom:18px">${kpi('Credits available', sum(all.filter(c => st(c) === 'open'), c => creditBalance(c)), { icon: 'repeat', color: 'var(--c2)' })}${kpi('Open', all.filter(c => st(c) === 'open').length, { icon: 'list', fmt: 'int' })}${kpi('Total issued', sum(all.filter(c => !['draft', 'void'].includes(c.status)), c => docTotals(c).total), { icon: 'receipt', color: 'var(--c1)' })}</div>` : '';
  return {
    title: K.plural, sub: K.sub, icon: K.icon, add: 'new-doc', addData: `data-k="${kind}"`, addLabel: 'New',
    emptyState: { icon: K.icon, title: K.empty[0], sub: K.empty[1], create: `Create ${K.label}`, benefits: BENEFIT[kind] },
    rows: () => [...all].sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created), onrow: 'open-doc-' + K.col,
    search: d => [d.number, d.ref, contactName(d.contactId), d.notes].join(' '), empty: `No ${K.plural.toLowerCase()} yet`, top, tabs,
    cols: [{ h: 'Date', sort: 'Date', v: d => d.date, f: d => fmtDate(d.date) }, { h: 'Number', sort: 'Number', v: d => d.number, f: d => `<b>${esc(d.number)}</b>${d.isOpening ? ' ' + badge('info', 'opening') : ''}` }, { h: 'Reference', v: d => d.ref || '', f: d => `<span class="muted">${esc(d.ref || '')}</span>` },
    { h: K.partyLabel, sort: K.partyLabel, v: d => contactName(d.contactId), f: d => `<div class="row">${avatar(contactName(d.contactId), 28)}${esc(contactName(d.contactId))}</div>` },
    { h: 'Status', v: d => st(d), f: d => badge(st(d)) },
    ...(K.hasDue ? [{ h: 'Due', v: d => d.due || '', f: d => `<span class="${st(d) === 'overdue' ? 'bad' : ''}">${fmtDate(d.due)}</span>` }] : K.d2 ? [{ h: K.d2, v: d => d.expiry || '', f: d => fmtDate(d.expiry) }] : []),
    { h: 'Amount', r: 1, sort: 'Amount', v: d => docTotals(d).total, f: d => `<b>${money(docTotals(d).total, d.currency)}</b>` },
    ...(K.hasDue ? [{ h: 'Balance', r: 1, v: d => balanceOf(d), f: d => { const b = balanceOf(d); return `<span class="${b > 0 && st(d) !== 'draft' ? 'warn' : 'muted'}">${money(st(d) === 'draft' ? docTotals(d).total : b, d.currency)}</span>`; } }] : credit ? [{ h: 'Balance', r: 1, v: d => creditBalance(d), f: d => money(creditBalance(d), d.currency) }] : []),
    { h: '', f: d => rowBtns('edit-doc-' + K.col, K.col, d.id) }],
  };
};
for (const k of Object.keys(DOC)) { Lists[DOC[k].col] = docList(k); Act['open-doc-' + DOC[k].col] = el => go(`${DOC[k].route}/${el.dataset.id}`); Act['edit-doc-' + DOC[k].col] = el => go(`${DOC[k].route}/${el.dataset.id}/edit`); }
Act['new-doc'] = el => go(`${DOC[el.dataset.k].route}/new`);
const docPage = (kind, a, b) => (a === 'new' || b === 'edit') ? docEditor(kind, a, b) : a ? docView(kind, a) : listPage(DOC[kind].col);
for (const k of Object.keys(DOC)) Pages[DOC[k].route] = (a, b) => docPage(k, a, b);

/* ---------- editor ---------- */
let ED = null;
const blankLine = () => ({ itemId: '', name: '', qty: 1, rate: 0, disc: 0, tax: 0, acc: '6990' });
const costKind = k => ['bill', 'purchaseorder', 'vendorcredit'].includes(k);
function docEditor(kind, a, b) {
  const K = DOC[kind], isNew = a === 'new', ex = isNew ? null : DB.find(K.col, a);
  if (!isNew && !ex) return pageH('Not found', '');
  if (!ED || ED.id !== (isNew ? 'new' : a) || ED.kind !== kind) {
    const hq = new URLSearchParams((location.hash.split('?')[1]) || ''), cid = hq.get('c'), pid = hq.get('p'), cdoc = cid && DB.find('contacts', cid);
    ED = { kind, id: isNew ? 'new' : a, isNew, doc: ex ? JSON.parse(JSON.stringify(ex)) : { id: uid(), number: DB.peekNo(kind), ref: '', contactId: cid || '', date: today(), due: cdoc ? dueFor(cdoc, today()) : addDays(today(), 15), expiry: addDays(today(), 30), lines: [blankLine()], discount: 0, discType: '%', adj: 0, notes: costKind(kind) ? '' : DB.S.notes, terms: DB.S.terms, status: 'draft', rate: 1, currency: cdoc && cdoc.currency || DB.ws.currency, projectId: pid || '', tags: {} } };
    if (!ED.doc.lines.length) ED.doc.lines.push(blankLine());
    if (!ED.doc.tags) ED.doc.tags = {}; Attach.pending = [];
  }
  const d = ED.doc, foreign = d.currency !== DB.ws.currency, tags = DB.S.tags || [], pl = (DB.find('contacts', d.contactId) || {}).priceListId && DB.find('pricelists', DB.find('contacts', d.contactId).priceListId);
  return `${pageH(`${isNew ? 'New' : 'Edit'} ${K.label}`, esc(d.number), `<button class="btn" data-act="doc-cancel">Cancel</button><button class="btn" data-act="doc-save" data-s="draft">Save as Draft</button><button class="btn primary" data-act="doc-save" data-s="open">${ic('send')} ${K.openLabel}</button>`)}
  <div class="split page-in"><div class="card"><div class="form-g">
    <label class="fld"><span>${K.partyLabel} Name *</span><div class="row"><select data-b="contactId" style="flex:1"><option value="">Select ${K.partyLabel.toLowerCase()}…</option>${opts(contactOpts(K.party), d.contactId)}</select><button class="btn sm" data-act="quick-contact" data-t="${K.party}" title="New ${K.partyLabel}">${ic('plus', 15)}</button></div>${pl ? `<span class="sm" style="color:var(--accent)">Price list: ${esc(pl.name)}</span>` : ''}</label>
    <label class="fld"><span>${K.label} #</span><input data-b="number" value="${esc(d.number)}"></label>
    <label class="fld"><span>Reference #</span><input data-b="ref" value="${esc(d.ref || '')}"></label>
    <label class="fld"><span>${K.label} Date</span><input type="date" data-b="date" value="${d.date}"></label>
    ${K.hasDue ? `<label class="fld"><span>Due Date</span><div class="row"><input type="date" data-b="due" value="${d.due}"><select data-b="termsQuick" style="width:120px"><option value="">Terms</option>${[0, 7, 15, 30, 45, 60].map(n => `<option value="${n}">${n ? 'Net ' + n : 'Due on receipt'}</option>`).join('')}</select></div></label>` : K.d2 ? `<label class="fld"><span>${K.d2}</span><input type="date" data-b="expiry" value="${d.expiry}"></label>` : ''}
    <label class="fld"><span>Project</span><select data-b="projectId"><option value="">— none —</option>${opts(projectOpts, d.projectId)}</select></label>
    <label class="fld"><span>Currency ${foreign ? '& rate (1 unit = ? ' + DB.ws.currency + ')' : ''}</span><div class="row"><select data-b="currency">${opts(Object.keys(CURRENCIES), d.currency)}</select>${foreign ? `<input type="number" step="any" data-b="rate" value="${d.rate}" style="width:110px">` : ''}</div></label>
    ${tags.map(t => `<label class="fld"><span>${esc(t.name)} <small class="muted">(reporting tag)</small></span><select data-tag="${esc(t.name)}"><option value="">— none —</option>${opts(t.options || [], (d.tags || {})[t.name])}</select></label>`).join('')}
  </div>
  <h3 style="margin:22px 0 8px">Item Table</h3><div id="lines">${linesHTML()}</div><button class="btn sm" data-act="add-line">${ic('plus', 15)} Add New Row</button>
  <div class="form-g mt"><label class="fld s2"><span>${costKind(kind) ? 'Notes' : 'Customer Notes'}</span><textarea data-b="notes">${esc(d.notes || '')}</textarea></label>${costKind(kind) ? '' : `<label class="fld s2"><span>Terms &amp; Conditions</span><input data-b="terms" value="${esc(d.terms || '')}"></label>`}</div>
  <h3 style="margin:22px 0 8px">Attach File(s)</h3>${Attach.box(kind, d.id)}</div>
  <div class="card" style="position:sticky;top:84px"><h3>Summary</h3><div id="sum">${sumHTML()}</div><div class="form-g mt"><label class="fld"><span>Discount</span><div class="row"><input type="number" step="any" data-b="discount" value="${d.discount || 0}"><select data-b="discType" style="width:70px"><option ${d.discType === '%' ? 'selected' : ''}>%</option><option value="amt" ${d.discType !== '%' ? 'selected' : ''}>₹/$</option></select></div></label><label class="fld"><span>Adjustment (+/−)</span><input type="number" step="any" data-b="adj" value="${d.adj || 0}"></label></div></div></div>`;
}
function linesHTML() {
  const d = ED.doc, bill = ['bill', 'vendorcredit'].includes(ED.kind), allItems = DB.d.items;
  return `<table class="lines"><thead><tr><th>Item details</th><th style="width:66px">Qty</th><th style="width:98px">Rate</th><th style="width:64px">Disc %</th><th style="width:118px">Tax</th>${bill ? '<th style="width:150px">Account</th>' : ''}<th class="right" style="width:112px">Amount</th><th style="width:34px"></th></tr></thead><tbody>${d.lines.map((l, i) => `<tr>
    <td><select data-l="${i}:itemId"><option value="">Type or click to select an item</option>${opts(() => allItems.map(x => [x.id, x.name]), l.itemId)}</select><input style="margin-top:6px" data-l="${i}:name" value="${esc(l.name)}" placeholder="Description"></td><td><input type="number" step="any" data-l="${i}:qty" value="${l.qty}"></td><td><input type="number" step="any" data-l="${i}:rate" value="${l.rate}"></td><td><input type="number" step="any" data-l="${i}:disc" value="${l.disc || 0}"></td>
    <td><select data-l="${i}:tax">${opts(taxOpts, l.tax)}</select></td>${bill ? `<td><select data-l="${i}:acc">${opts(expOpts, l.acc || '6990')}</select></td>` : ''}<td class="amt" id="la${i}">${money(lineNet(l), d.currency)}</td><td><button class="btn xs ghost danger" data-act="del-line" data-i="${i}">${ic('x', 14)}</button></td></tr>`).join('')}</tbody></table>`;
}
function sumHTML() {
  const d = ED.doc, t = docTotals(d), c = d.currency;
  return `<div class="sum-box"><div class="r"><span>Sub Total</span><b class="num">${money(t.sub, c)}</b></div>${t.discount ? `<div class="r"><span>Discount</span><b class="num bad">−${money(t.discount, c)}</b></div>` : ''}<div class="r"><span>Tax</span><b class="num">${money(t.tax, c)}</b></div>${t.adj ? `<div class="r"><span>Adjustment</span><b class="num">${money(t.adj, c)}</b></div>` : ''}<div class="r t"><span>Total</span><span class="num">${money(t.total, c)}</span></div></div>`;
}
function onEditorInput(el) {
  if (!ED) return false; const d = ED.doc;
  if (el.dataset.tag) { d.tags = d.tags || {}; d.tags[el.dataset.tag] = el.value; return true; }
  if (el.dataset.b) {
    const k = el.dataset.b; let v = el.value;
    if (k === 'termsQuick') { if (v !== '') { d.due = addDays(d.date, +v); const di = $('[data-b=due]'); if (di) di.value = d.due; } return true; }
    if (['discount', 'adj', 'rate'].includes(k)) v = +v || (k === 'rate' ? 1 : 0);
    d[k] = v; if (k === 'discType') d.discType = v === '%' ? '%' : 'amt';
    if (k === 'currency') { d.rate = d.currency === DB.ws.currency ? 1 : (d.rate || 1); Bus.emit('rerender-editor'); }
    if (k === 'contactId' && v) {
      const c = DB.find('contacts', v);
      if (c) { if (ED.isNew && DOC[ED.kind].hasDue) { d.due = dueFor(c, d.date); const di = $('[data-b=due]'); if (di) di.value = d.due; } if (ED.isNew && c.currency && c.currency !== d.currency) { d.currency = c.currency; d.rate = 1; } Bus.emit('rerender-editor'); }
    }
    $('#sum') && ($('#sum').innerHTML = sumHTML()); return true;
  }
  if (el.dataset.l) {
    const [i, f] = el.dataset.l.split(':'), l = d.lines[+i];
    if (f === 'itemId') { l.itemId = el.value; const it = DB.find('items', el.value); if (it) { const base = costKind(ED.kind) ? (it.cost || 0) : it.rate, c = DB.find('contacts', d.contactId); l.name = it.name; l.rate = priceFor(it, c, base); l.tax = it.tax || 0; } $('#lines').innerHTML = linesHTML(); }
    else { l[f] = ['qty', 'rate', 'disc', 'tax'].includes(f) ? (+el.value || 0) : el.value; const la = $('#la' + i); if (la) la.textContent = money(lineNet(l), d.currency); }
    $('#sum').innerHTML = sumHTML(); return true;
  }
  return false;
}
Act['add-line'] = () => { ED.doc.lines.push(blankLine()); $('#lines').innerHTML = linesHTML(); };
Act['del-line'] = el => { if (ED.doc.lines.length > 1) ED.doc.lines.splice(+el.dataset.i, 1); else ED.doc.lines = [blankLine()]; $('#lines').innerHTML = linesHTML(); $('#sum').innerHTML = sumHTML(); };
Act['doc-cancel'] = () => { const k = ED.kind, id = ED.id; ED = null; Attach.pending = []; go(DOC[k].route + (id !== 'new' ? '/' + id : '')); };
Act['doc-save'] = async el => {
  const d = ED.doc, kind = ED.kind, K = DOC[kind];
  if (!d.contactId) return toast(`Please select a ${K.partyLabel.toLowerCase()}`, 'err');
  d.lines = d.lines.filter(l => l.name || l.itemId || +l.rate); if (!d.lines.length) { d.lines = [blankLine()]; return toast('Add at least one line item', 'err'); }
  if (!d.number.trim()) return toast(`${K.label} number is required`, 'err');
  if (DB.d[K.col].some(x => x.number === d.number && x.id !== d.id)) return toast(`${K.label} number ${d.number} already exists`, 'err');
  if (K.post && isLocked(d.date)) return lockWarn();
  const want = el.dataset.s === 'draft' ? 'draft' : K.openStatus; let saved;
  if (ED.isNew) { d.status = want; if (d.number === DB.peekNo(kind)) DB.bumpNo(kind); saved = DB.add(K.col, d); }
  else { if (want !== 'draft' && d.status === 'draft') d.status = want; const cur = DB.find(K.col, d.id); if (cur) delete cur.frozen; saved = DB.update(K.col, d.id, d); }
  const files = Attach.pending.length; ED = null; if (files) await Attach.flush(kind, saved.id);
  toast(`${K.label} ${saved.number} saved`); go(`${K.route}/${saved.id}`);
};
Act['quick-contact'] = el => quickContact(el.dataset.t);

/* ---------- viewer ---------- */
const OPEN_BTN = { quote: 'Mark as Sent', salesorder: 'Confirm Order', invoice: 'Mark as Sent', challan: 'Mark as Open', creditnote: 'Open Credit Note', purchaseorder: 'Issue to Vendor', bill: 'Mark as Open', vendorcredit: 'Open Vendor Credit' };
function docView(kind, id) {
  const K = DOC[kind], d = DB.find(K.col, id); if (!d) return pageH('Not found', '', `<button class="btn" data-act="go" data-to="${K.route}">Back</button>`);
  const t = docTotals(d), st = docStatus(d, kind), credit = isCreditKind(kind), c = d.currency, party = DB.find('contacts', d.contactId) || {}, S = DB.S, proj = DB.find('projects', d.projectId);
  const paid = K.hasDue ? paidOf(id) : 0, bal = K.hasDue ? r2(t.total - paid) : credit ? creditBalance(d) : 0, pays = DB.d.payments.filter(p => p.docId === id).sort((a, b) => a.date.localeCompare(b.date));
  const appliedHere = K.hasDue ? CREDIT_COLS.flatMap(col => DB.d[col]).flatMap(cn => (cn.applied || []).filter(a => a.docId === id).map(a => ({ ...a, cn, col: cn.id }))) : [];
  const live = d.status !== 'draft' && d.status !== 'void';
  const acts = `<button class="btn" data-act="go" data-to="${K.route}">← Back</button>
    ${d.status === 'draft' ? `<button class="btn" data-act="doc-status" data-s="${K.openStatus}">${ic('send')} ${OPEN_BTN[kind]}</button>` : ''}
    ${K.hasDue && live && bal > .005 ? `<button class="btn primary" data-act="pay-doc" data-id="${id}">${ic('coin')} Record Payment</button>` : ''}
    ${credit && live && bal > .005 ? `<button class="btn primary" data-act="credit-apply" data-id="${id}" data-k="${kind}">${ic('check')} Apply to ${kind === 'creditnote' ? 'Invoice' : 'Bill'}</button><button class="btn" data-act="credit-refund" data-id="${id}" data-k="${kind}">${ic('coin')} Refund</button>` : ''}
    ${(K.convert || []).filter(() => d.status !== 'void').map(([to, label]) => `<button class="btn ${K.convert[0][0] === to && d.status !== 'draft' ? 'primary' : ''}" data-act="convert-doc" data-k="${kind}" data-to="${to}" data-id="${id}">${label}</button>`).join('')}
    ${kind === 'quote' && d.status === 'sent' ? `<button class="btn" data-act="doc-status" data-s="accepted">Mark Accepted</button><button class="btn" data-act="doc-status" data-s="declined">Declined</button>` : ''}
    ${kind === 'challan' && d.status === 'open' ? `<button class="btn" data-act="doc-status" data-s="delivered">Mark Delivered</button>` : ''}
    <button class="btn" data-act="doc-email">${ic('mail')} Email</button><button class="btn" data-act="print">${ic('printer')} Print / PDF</button><button class="btn" data-act="edit-doc-${K.col}" data-id="${id}">${ic('edit')} Edit</button><button class="btn" data-act="doc-clone" data-id="${id}">${ic('copy')} Clone</button>
    ${K.post && live ? `<button class="btn danger" data-act="doc-status" data-s="void">Void</button>` : ''}<button class="btn danger" data-act="del-doc" data-c="${K.col}" data-id="${id}">${ic('trash')}</button>`;
  const from = d.from && DB.find(DOC[d.from.kind] && DOC[d.from.kind].col, d.from.id);
  return `${pageH(`${K.label} ${esc(d.number)} ${badge(st)}`, `${esc(party.name || '')} · ${fmtDate(d.date)}${proj ? ` · Project: ${esc(proj.name)}` : ''}${from ? ` · from <a href="#/${DOC[d.from.kind].route}/${from.id}">${DOC[d.from.kind].label} ${esc(from.number)}</a>` : ''}`, `<div class="row wrap">${acts}</div>`)}
  <div class="split page-in"><div class="paper" id="paper">${['paid', 'overdue', 'void', 'closed'].includes(st) ? `<div class="stamp ${st === 'closed' ? 'paid' : st}">${st}</div>` : ''}
    <div class="row" style="align-items:flex-start"><div><h1>${K.title.toUpperCase()}</h1><div class="muted">#${esc(d.number)}${d.ref ? ' · Ref ' + esc(d.ref) : ''}</div></div><div class="sp"></div><div class="right"><b style="font-size:18px">${esc(S.company)}</b><div class="muted" style="white-space:pre-line">${esc(S.address)}${S.email ? '\n' + esc(S.email) : ''}${S.phone ? '\n' + esc(S.phone) : ''}${S.taxId ? '\nGSTIN / Tax ID: ' + esc(S.taxId) : ''}</div></div></div>
    <div class="meta"><div><div class="muted">${K.party === 'vendor' ? 'Vendor' : 'Bill to'}</div><b style="font-size:16px">${esc(party.name || '')}</b><div class="muted" style="white-space:pre-line">${esc(party.address || '')}${party.email ? '\n' + esc(party.email) : ''}${party.taxId ? '\nGSTIN / Tax ID: ' + esc(party.taxId) : ''}</div>${party.shipping && party.shipping.address1 && K.party === 'customer' ? `<div class="muted" style="margin-top:8px"><b>Ship to</b><br>${esc([party.shipping.address1, party.shipping.city, party.shipping.state, party.shipping.zip].filter(Boolean).join(', '))}</div>` : ''}</div><div class="right"><div><span class="muted">Date:</span> <b>${fmtDate(d.date)}</b></div>${K.hasDue ? `<div><span class="muted">Due:</span> <b>${fmtDate(d.due)}</b></div>` : K.d2 ? `<div><span class="muted">${K.d2}:</span> <b>${fmtDate(d.expiry)}</b></div>` : ''}${(K.hasDue || credit) && live ? `<div style="margin-top:8px"><span class="muted">${credit ? 'Credits remaining' : 'Balance due'}</span><div style="font-size:22px;font-weight:800">${money(bal, c)}</div></div>` : ''}</div></div>
    <table><thead><tr><th>#</th><th>Item</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Tax</th><th class="r">Amount</th></tr></thead><tbody>${d.lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.name)}</td><td class="r">${l.qty}</td><td class="r">${money(l.rate, c)}</td><td class="r">${l.tax || 0}%</td><td class="r">${money(lineNet(l), c)}</td></tr>`).join('')}</tbody></table>
    <div class="tot"><div><span>Sub Total</span><span>${money(t.sub, c)}</span></div>${t.discount ? `<div><span>Discount</span><span>−${money(t.discount, c)}</span></div>` : ''}<div><span>Tax</span><span>${money(t.tax, c)}</span></div>${t.adj ? `<div><span>Adjustment</span><span>${money(t.adj, c)}</span></div>` : ''}<div class="g"><span>Total</span><span>${money(t.total, c)}</span></div>${paid ? `<div><span>Paid / credited</span><span>−${money(paid, c)}</span></div><div class="g" style="border:0;font-size:15px"><span>Balance</span><span>${money(bal, c)}</span></div>` : ''}</div>
    ${d.notes ? `<p class="muted" style="margin-top:26px;white-space:pre-line"><b>Notes</b><br>${esc(d.notes)}</p>` : ''}${d.terms && !costKind(kind) ? `<p class="muted" style="margin-top:10px"><b>Terms:</b> ${esc(d.terms)}</p>` : ''}</div>
  <div>${K.hasDue || credit ? `<div class="card"><h3>${ic('coin')} ${credit ? 'Credit summary' : 'Payment summary'}</h3><div class="sum-box"><div class="r"><span>Total</span><b>${money(t.total, c)}</b></div><div class="r"><span>${credit ? 'Applied / refunded' : kind === 'bill' ? 'Paid' : 'Received'}</span><b class="good">${money(credit ? t.total - bal : paid, c)}</b></div><div class="r t"><span>${credit ? 'Remaining' : 'Balance'}</span><span>${money(bal, c)}</span></div></div><div class="progress mt"><i style="width:${t.total ? Math.min(100, (t.total - bal) / t.total * 100) : 0}%"></i></div></div>
  <div class="card mt"><h3>${ic('clock')} ${credit ? 'Applications &amp; refunds' : 'Payments &amp; credits'}</h3>${pays.length || appliedHere.length || (d.applied || []).length ? `<div class="timeline">${pays.map(p => `<div><b>${money(p.amount, c)}</b> <span class="muted sm">${p.kind === 'refund' || p.kind === 'vrefund' ? 'refund' : 'via ' + esc(p.mode || 'Bank')} → ${esc((DB.find('banks', p.bank) || {}).name || '')}</span><div class="sm muted">${fmtDate(p.date)} ${p.ref ? '· ' + esc(p.ref) : ''} <a href="javascript:void 0" data-act="del" data-c="payments" data-id="${p.id}">remove</a></div></div>`).join('')}${appliedHere.map(a => `<div><b>${money(a.amount, c)}</b> <span class="muted sm">credit from <a href="#/${DOC[kindOfCol(CREDIT_COLS.find(col => DB.d[col].some(x => x.id === a.cn.id)))].route}/${a.cn.id}">${esc(a.cn.number)}</a></span><div class="sm muted">${fmtDate(a.date)} <a href="javascript:void 0" data-act="credit-unapply" data-cn="${a.cn.id}" data-doc="${id}">remove</a></div></div>`).join('')}${(d.applied || []).map(a => { const tgt = DB.find('invoices', a.docId) || DB.find('bills', a.docId) || {}; return `<div><b>${money(a.amount, c)}</b> <span class="muted sm">applied to ${esc(tgt.number || '')}</span><div class="sm muted">${fmtDate(a.date)} <a href="javascript:void 0" data-act="credit-unapply" data-cn="${id}" data-doc="${a.docId}">remove</a></div></div>`; }).join('')}</div>` : '<p class="muted">Nothing recorded yet.</p>'}</div>` : ''}
  <div class="card ${K.hasDue || credit ? 'mt' : ''}"><h3>${ic('file')} Attachments</h3>${Attach.box(kind, id, { live: true })}</div></div></div>`;
}
Act.print = () => window.print();
const curDoc = () => { const [a, id] = location.hash.slice(2).split(/[\/?]/), k = kindOfCol(a); return { k, id, d: DB.find(DOC[k].col, id) }; };
Act['doc-email'] = () => { const { k, d } = curDoc(), c = DB.find('contacts', d.contactId) || {}, t = docTotals(d); location.href = `mailto:${c.email || ''}?subject=${encodeURIComponent(`${DOC[k].label} ${d.number} from ${DB.S.company}`)}&body=${encodeURIComponent(`Hi ${c.name || ''},\n\nPlease find ${DOC[k].label.toLowerCase()} ${d.number} for ${money(t.total, d.currency)}${d.due ? ', due ' + fmtDate(d.due) : ''}.\n\nThank you,\n${DB.S.company}`)}`; toast('Opening your email app — attach the PDF from Print / PDF'); };
Act['doc-status'] = el => { const { k, id, d } = curDoc(); if (DOC[k].post && isLocked(d.date)) return lockWarn(); if (el.dataset.s === 'void' && paidOf(d.id) > 0) return toast('This has payments or credits applied. Remove them before voiding.', 'err'); DB.update(DOC[k].col, id, { status: el.dataset.s }); toast('Status updated'); };
Act['del-doc'] = async el => {
  const { c, id } = el.dataset, K = DOC[kindOfCol(c)], d = DB.find(c, id); if (K.post && isLocked(d.date)) return lockWarn();
  if (await confirmDlg('Delete this document and its payments?')) {
    DB.d.payments = DB.d.payments.filter(p => p.docId !== id);
    for (const col of CREDIT_COLS) for (const cn of DB.d[col]) if (cn.applied) cn.applied = cn.applied.filter(a => a.docId !== id);
    DB.remove(c, id); go(K.route);
  }
};
Act['doc-clone'] = el => { const { k, d: src } = curDoc(), n = JSON.parse(JSON.stringify(src)); delete n.id; delete n.applied; delete n.from; delete n.frozen; n.number = DB.peekNo(k); DB.bumpNo(k); n.date = today(); n.due = addDays(today(), 15); n.status = 'draft'; n.created = Date.now(); const o = DB.add(DOC[k].col, n); toast('Cloned as draft'); go(`${DOC[k].route}/${o.id}/edit`); };
Act['convert-doc'] = el => {
  const { k, to, id } = el.dataset, src = DB.find(DOC[k].col, id), T = DOC[to], after = DOC[k].convert.find(x => x[0] === to)[2];
  const n = JSON.parse(JSON.stringify(src)); for (const f of ['id', 'applied', 'isOpening', 'frozen']) delete n[f];
  Object.assign(n, { number: DB.peekNo(to), date: today(), status: 'draft', created: Date.now(), from: { kind: k, id } });
  if (T.hasDue) n.due = dueFor(DB.find('contacts', n.contactId), today()); if (T.d2) n.expiry = addDays(today(), 14);
  DB.bumpNo(to); const o = DB.add(T.col, n); DB.update(DOC[k].col, id, { status: after });
  toast(`${T.label} created from ${DOC[k].label.toLowerCase()}`); go(`${T.route}/${o.id}/edit`);
};

/* ---- credit notes: apply to invoices/bills, refunds ---- */
Act['credit-apply'] = el => {
  const kind = el.dataset.k, cn = DB.find(DOC[kind].col, el.dataset.id), target = kind === 'creditnote' ? 'invoices' : 'bills';
  const docs = DB.d[target].filter(x => x.contactId === cn.contactId && x.status !== 'draft' && x.status !== 'void' && balanceOf(x) > .005);
  if (!docs.length) return toast(`No open ${target} for this ${DOC[kind].party}`, 'err');
  const rem = creditBalance(cn);
  formDrawer({ title: `Apply ${cn.number}`, saveLabel: 'Apply credit', fields: [{ k: 'docId', label: kind === 'creditnote' ? 'Invoice' : 'Bill', type: 'select', opts: docs.map(x => [x.id, `${x.number} — balance ${money(balanceOf(x), x.currency)}`]), span: 2 }, { k: 'amount', label: `Amount (available ${money(rem, cn.currency)})`, type: 'money', req: 1, def: Math.min(rem, balanceOf(docs[0])) }, { k: 'date', label: 'Date', type: 'date', def: today() }],
    onSave: v => { const t = DB.find(target, v.docId); if (v.amount <= 0 || v.amount > rem + .005 || v.amount > balanceOf(t) + .005) return toast('Amount exceeds the credit or invoice balance', 'err') && false; (cn.applied ||= []).push({ docId: v.docId, amount: v.amount, date: v.date }); DB.changed(); toast('Credit applied'); } });
};
Act['credit-unapply'] = el => { const col = CREDIT_COLS.find(c => DB.d[c].some(x => x.id === el.dataset.cn)), cn = DB.find(col, el.dataset.cn); const i = (cn.applied || []).findIndex(a => a.docId === el.dataset.doc); if (i >= 0) cn.applied.splice(i, 1); DB.changed(); toast('Credit application removed'); };
Act['credit-refund'] = el => {
  const kind = el.dataset.k, cn = DB.find(DOC[kind].col, el.dataset.id), rem = creditBalance(cn);
  formDrawer({ title: `Refund ${cn.number}`, saveLabel: 'Record refund', fields: [{ k: 'amount', label: `Amount (available ${money(rem, cn.currency)})`, type: 'money', req: 1, def: rem }, { k: 'date', label: 'Date', type: 'date', def: today() }, { k: 'bank', label: kind === 'creditnote' ? 'Paid from' : 'Deposited to', type: 'select', opts: bankOpts }, { k: 'mode', label: 'Mode', type: 'select', opts: ['Bank Transfer', 'UPI', 'Cash', 'Cheque', 'Card'] }, { k: 'ref', label: 'Reference #', span: 2 }],
    onSave: v => { if (v.amount <= 0 || v.amount > rem + .005) return toast('Refund exceeds the remaining credit', 'err') && false; DB.add('payments', { ...v, docId: cn.id, kind: kind === 'creditnote' ? 'refund' : 'vrefund' }); toast('Refund recorded'); } });
};
Act['pay-doc'] = el => payDrawer(el.dataset.id);
