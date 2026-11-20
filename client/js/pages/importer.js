'use strict';
/* ================= Import wizard — CSV / Google Contacts CSV / vCard → customers, vendors, items, expenses ================= */
function parseCSV(text) {
  text = text.replace(/^﻿/, ''); const delim = (text.split('\n')[0].match(/\t/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? '\t' : (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === delim) { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); f = ''; if (row.some(x => x.trim() !== '')) rows.push(row); row = []; }
    else f += c;
  }
  row.push(f); if (row.some(x => x.trim() !== '')) rows.push(row);
  return rows;
}
function parseVCard(text) {
  const out = []; let cur = null;
  for (const raw of text.replace(/\r/g, '').replace(/\n[ \t]/g, '').split('\n')) {
    const line = raw.trim(); if (!line) continue;
    if (/^BEGIN:VCARD/i.test(line)) cur = {}; else if (/^END:VCARD/i.test(line)) { if (cur) out.push(cur); cur = null; }
    else if (cur) {
      const [k, ...rest] = line.split(':'), val = rest.join(':'), key = k.split(';')[0].toUpperCase();
      if (key === 'FN') cur['Display Name'] = val; else if (key === 'N') { const p = val.split(';'); cur['Last Name'] = p[0] || ''; cur['First Name'] = p[1] || ''; cur['Salutation'] = p[3] || ''; }
      else if (key === 'ORG') cur['Company'] = val.split(';')[0]; else if (key === 'EMAIL' && !cur['Email']) cur['Email'] = val; else if (key === 'TEL') { if (/CELL|MOBILE/i.test(k)) cur['Mobile'] = cur['Mobile'] || val; else cur['Work Phone'] = cur['Work Phone'] || val; }
      else if (key === 'ADR') { const p = val.split(';'); cur['Billing Street'] = p[2] || ''; cur['Billing City'] = p[3] || ''; cur['Billing State'] = p[4] || ''; cur['Billing Zip'] = p[5] || ''; cur['Billing Country'] = p[6] || ''; }
      else if (key === 'NOTE') cur['Remarks'] = val; else if (key === 'URL') cur['Website'] = val;
    }
  }
  const heads = [...new Set(out.flatMap(o => Object.keys(o)))]; return [heads, ...out.map(o => heads.map(h => o[h] || ''))];
}
const normH = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const num = v => { const n = parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, '')); return Number.isFinite(n) ? n : 0; };
const toDate = v => { v = String(v || '').trim(); if (!v) return ''; let m; if ((m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`; if ((m = v.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/))) return +m[1] > 12 ? `${m[3]}-${pad(+m[2])}-${pad(+m[1])}` : `${m[3]}-${pad(+m[2])}-${pad(+m[1])}`; const d = new Date(v); return isNaN(d) ? '' : ymd(d); };

const IMPORT_TARGETS = {
  customers: { label: 'Customers', col: 'contacts', type: 'customer', sample: 'Display Name,First Name,Last Name,Company Name,Email,Work Phone,Mobile,GSTIN,PAN,Currency,Payment Terms,Opening Balance,Billing Address,Billing City,Billing State,Billing Zip,Billing Country,Remarks\nAcme Traders,Ravi,Kumar,Acme Traders Pvt Ltd,ravi@acme.in,080-1234567,9876543210,29ABCDE1234F1Z5,ABCDE1234F,INR,30,0,12 MG Road,Bengaluru,Karnataka,560001,India,Preferred customer' },
  vendors: { label: 'Vendors', col: 'contacts', type: 'vendor', sample: 'Display Name,First Name,Last Name,Company Name,Email,Work Phone,Mobile,GSTIN,PAN,Currency,Payment Terms,Opening Balance,Billing Address,Billing City,Billing State,Billing Zip,Billing Country,Remarks\nCloudHost Pro,Sam,Lee,CloudHost Pro,billing@cloudhost.com,,,,,INR,15,0,,Mumbai,Maharashtra,400001,India,' },
  items: { label: 'Items', col: 'items', sample: 'Item Name,Type,SKU,Unit,Selling Price,Cost Price,Tax %,Opening Stock,Reorder Level,Description\nPremium Widget,goods,PW-100,pcs,1500,900,18,120,25,Best seller\nWebsite Design,service,,hr,45000,0,18,,,One-off project' },
  expenses: { label: 'Expenses', col: 'expenses', sample: 'Date,Amount,Category,Tax %,Vendor,Paid From,Notes\n2026-04-05,1200,Office Supplies,18,Office Depot,Cash in Hand,Printer paper' },
};
const CONTACT_FIELDS = [
  { k: 'name', l: 'Display Name', req: 1, al: ['displayname', 'name', 'contactname', 'fullname', 'customername', 'vendorname'] },
  { k: 'salutation', l: 'Salutation', al: ['salutation', 'nameprefix', 'title'] }, { k: 'firstName', l: 'First Name', al: ['firstname', 'givenname', 'first'] }, { k: 'lastName', l: 'Last Name', al: ['lastname', 'familyname', 'surname', 'last'] },
  { k: 'company', l: 'Company Name', al: ['companyname', 'company', 'organizationname', 'organization', 'org', 'organization1name'] }, { k: 'email', l: 'Email', al: ['email', 'emailaddress', 'emailid', 'email1value', 'ementail', 'primaryemail'] },
  { k: 'workPhone', l: 'Work Phone', al: ['workphone', 'phone', 'telephone', 'phone1value', 'businessphone', 'landline'] }, { k: 'mobile', l: 'Mobile', al: ['mobile', 'mobilephone', 'cellphone', 'cell', 'phone2value', 'mobilenumber'] },
  { k: 'gstin', l: 'GSTIN / Tax ID', al: ['gstin', 'gstnumber', 'gstid', 'taxid', 'vat', 'vatnumber', 'gstinuin'] }, { k: 'pan', l: 'PAN', al: ['pan', 'pannumber'] }, { k: 'currency', l: 'Currency', al: ['currency', 'currencycode'] },
  { k: 'terms', l: 'Payment Terms (days)', al: ['paymentterms', 'terms', 'paymenttermslabel', 'paymenttermsdays'] }, { k: 'openingBalance', l: 'Opening Balance', al: ['openingbalance', 'openingbal', 'balance'] }, { k: 'website', l: 'Website', al: ['website', 'url', 'web'] },
  { k: 'b.address1', l: 'Billing Address', al: ['billingaddress', 'billingstreet', 'address1street', 'address', 'street', 'billingaddress1', 'addressstreet'] }, { k: 'b.city', l: 'Billing City', al: ['billingcity', 'address1city', 'city'] }, { k: 'b.state', l: 'Billing State', al: ['billingstate', 'address1region', 'state', 'region'] }, { k: 'b.zip', l: 'Billing Zip', al: ['billingzip', 'billingcode', 'address1postalcode', 'zip', 'pincode', 'postalcode'] }, { k: 'b.country', l: 'Billing Country', al: ['billingcountry', 'address1country', 'country'] },
  { k: 's.address1', l: 'Shipping Address', al: ['shippingaddress', 'shippingstreet'] }, { k: 's.city', l: 'Shipping City', al: ['shippingcity'] }, { k: 's.state', l: 'Shipping State', al: ['shippingstate'] }, { k: 's.zip', l: 'Shipping Zip', al: ['shippingzip', 'shippingcode'] }, { k: 's.country', l: 'Shipping Country', al: ['shippingcountry'] },
  { k: 'remarks', l: 'Remarks', al: ['remarks', 'notes', 'note', 'comments'] },
];
const ITEM_FIELDS = [{ k: 'name', l: 'Item Name', req: 1, al: ['itemname', 'name', 'product', 'productname'] }, { k: 'type', l: 'Type (goods/service)', al: ['type', 'producttype', 'itemtype'] }, { k: 'sku', l: 'SKU', al: ['sku', 'code', 'itemcode'] }, { k: 'unit', l: 'Unit', al: ['unit', 'usageunit', 'uom'] }, { k: 'rate', l: 'Selling Price', al: ['sellingprice', 'rate', 'price', 'saleprice'] }, { k: 'cost', l: 'Cost Price', al: ['costprice', 'purchaserate', 'purchaseprice', 'cost'] }, { k: 'tax', l: 'Tax %', al: ['tax', 'taxpercentage', 'gst', 'taxrate'] }, { k: 'opening', l: 'Opening Stock', al: ['openingstock', 'stock', 'quantity', 'qty'] }, { k: 'reorder', l: 'Reorder Level', al: ['reorderlevel', 'reorder'] }, { k: 'desc', l: 'Description', al: ['description', 'desc'] }];
const EXPENSE_FIELDS = [{ k: 'date', l: 'Date', req: 1, al: ['date', 'expensedate'] }, { k: 'amount', l: 'Amount', req: 1, al: ['amount', 'total', 'expenseamount'] }, { k: 'category', l: 'Category', al: ['category', 'expenseaccount', 'account'] }, { k: 'taxRate', l: 'Tax %', al: ['tax', 'taxpercentage', 'gst'] }, { k: 'vendor', l: 'Vendor', al: ['vendor', 'vendorname', 'paidto'] }, { k: 'bank', l: 'Paid From', al: ['paidfrom', 'paidthrough', 'account', 'bank'] }, { k: 'note', l: 'Notes', al: ['notes', 'description', 'note', 'reference'] }];
const fieldsOf = t => t === 'items' ? ITEM_FIELDS : t === 'expenses' ? EXPENSE_FIELDS : CONTACT_FIELDS;

/* map a parsed row -> record (or {error}) */
function buildRecord(target, get) {
  const T = IMPORT_TARGETS[target];
  if (T.type) {
    const c = { type: T.type, customerType: 'business', language: 'English', active: true, persons: [], custom: {}, tags: {}, billing: blankAddr(), shipping: blankAddr(), currency: DB.ws.currency, termsKey: '15' };
    for (const f of CONTACT_FIELDS) { const v = get(f.k); if (v === '') continue; if (f.k.startsWith('b.')) c.billing[f.k.slice(2)] = v; else if (f.k.startsWith('s.')) c.shipping[f.k.slice(2)] = v; else c[f.k] = v; }
    c.name = (c.name || c.company || [c.firstName, c.lastName].filter(Boolean).join(' ')).trim(); if (!c.name) return { error: 'Display Name is missing' };
    if (c.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) return { error: `Invalid email “${c.email}”` };
    if (c.gstin) { c.gstin = c.gstin.toUpperCase(); const m = GSTIN_RE.exec(c.gstin); if (isINR() && !m) return { error: `Invalid GSTIN “${c.gstin}”` }; if (m) { c.pan = c.pan || m[2]; c.placeOfSupply = GST_STATES[m[1]] || ''; } }
    if (c.currency && !CURRENCIES[c.currency.toUpperCase()]) return { error: `Unsupported currency “${c.currency}”` }; c.currency = (c.currency || DB.ws.currency).toUpperCase();
    c.terms = c.terms !== undefined ? Math.round(num(c.terms)) : 15; c.termsKey = String(c.terms); if (!['0', '15', '30', '45', '60'].includes(c.termsKey)) { c.termsKey = 'custom'; c.termsCustom = c.terms; }
    c.openingBalance = num(c.openingBalance); c.workCode = c.mobileCode = isINR() ? '+91' : '+1'; c.phone = c.mobile || c.workPhone || ''; c.address = addrText(c.billing); c.taxId = c.gstin || '';
    c.customerType = c.company && !(c.firstName && !c.company) ? 'business' : 'individual'; return { rec: c };
  }
  if (target === 'items') {
    const r = { name: get('name').trim(), type: /goods|product|stock/i.test(get('type')) ? 'goods' : 'service', sku: get('sku'), unit: get('unit') || 'pcs', rate: num(get('rate')), cost: num(get('cost')), tax: num(get('tax')), opening: num(get('opening')), reorder: num(get('reorder')), desc: get('desc') };
    return r.name ? { rec: r } : { error: 'Item Name is missing' };
  }
  const date = toDate(get('date')), amount = num(get('amount'));
  if (!date) return { error: `Invalid date “${get('date')}”` }; if (!amount) return { error: 'Amount is missing or zero' };
  const cat = get('category').toLowerCase(), acc = expenseAccounts().find(a => a.name.toLowerCase() === cat || a.code === cat) || { code: '6990' };
  const bank = DB.d.banks.find(b => b.name.toLowerCase() === get('bank').toLowerCase()) || DB.d.banks[0], ven = DB.d.contacts.find(v => v.type === 'vendor' && v.name.toLowerCase() === get('vendor').toLowerCase());
  return { rec: { date, amount, category: acc.code, taxRate: num(get('taxRate')), bank: bank.id, contactId: ven ? ven.id : '', note: get('note') } };
}
const dupKey = (target, r) => target === 'items' ? (r.name || '').toLowerCase() : target === 'expenses' ? [r.date, r.amount, r.note].join('|') : (r.email || r.name || '').toLowerCase();
const existingFor = (target, key) => { const T = IMPORT_TARGETS[target]; return DB.d[T.col].find(x => (T.type ? x.type === T.type : true) && (target === 'items' ? (x.name || '').toLowerCase() === key : target === 'expenses' ? [x.date, x.amount, x.note].join('|') === key : ((x.email || '').toLowerCase() === key || (x.name || '').toLowerCase() === key))); };

let IMP = null;
const Importer = {
  open(target, src) { IMP = { target, step: 1, headers: [], rows: [], map: {}, dup: 'skip', source: src || 'csv', fileName: '' }; Importer.render(true); },
  render(first) {
    const T = IMPORT_TARGETS[IMP.target], html = Importer.body(T);
    if (first) modal(`<div id="imp-box">${html}</div>`, true); else $('#imp-box').innerHTML = html;
  },
  body(T) {
    const steps = ['Configure', 'Map Fields', 'Preview'], head = `<div class="row" style="margin-bottom:6px"><h2 class="sp">Import ${T.label}</h2><button class="icon-btn" data-act="close">${ic('x')}</button></div><div class="steps">${steps.map((s, i) => `<div class="step ${IMP.step === i + 1 ? 'on' : IMP.step > i + 1 ? 'done' : ''}"><i>${IMP.step > i + 1 ? '✓' : i + 1}</i>${s}</div>`).join('<span class="stepline"></span>')}</div>`;
    if (IMP.step === 1) return head + `
      <div class="tabs" style="margin:16px 0">${[['csv', 'CSV / TSV file'], ...(T.type ? [['google', 'Google Contacts'], ['vcf', 'vCard (.vcf)']] : [])].map(([k, l]) => `<div class="tab ${IMP.source === k ? 'on' : ''}" data-act="imp-src" data-k="${k}">${l}</div>`).join('')}</div>
      ${IMP.source === 'google' ? `<div class="zbanner" style="margin-bottom:12px"><span><b>Import from Google Contacts</b> — open <b>contacts.google.com</b> → <b>Export</b> → choose <b>Google CSV</b>, then drop that file below. Aasiom recognises Google's column names automatically.</span></div>` : IMP.source === 'vcf' ? `<div class="zbanner" style="margin-bottom:12px"><span>Export contacts as <b>vCard (.vcf)</b> from Google, Apple Contacts or Outlook, and drop the file below.</span></div>` : `<div class="zbanner" style="margin-bottom:12px"><span>Use a <b>.csv</b> file (save Excel sheets via <i>Save As → CSV</i>). The first row must contain column names. <a href="#" data-act="imp-sample">Download sample file</a></span></div>`}
      <label class="dropzone" id="imp-drop">${ic('upload', 30)}<b>${IMP.fileName ? esc(IMP.fileName) : 'Drag &amp; drop your file here'}</b><span class="muted">${IMP.fileName ? `${IMP.rows.length} rows found — click to choose another` : 'or click to browse (max 10 MB)'}</span><input type="file" hidden id="imp-file" accept="${IMP.source === 'vcf' ? '.vcf' : '.csv,.tsv,.txt'}"></label>
      <div class="mt"><b>Duplicate handling</b><div class="row wrap mt" style="gap:18px">${[['skip', 'Skip duplicates'], ['overwrite', 'Overwrite existing'], ['add', 'Add anyway']].map(([k, l]) => `<label class="radio"><input type="radio" name="dup" data-act="imp-dup" data-k="${k}" ${IMP.dup === k ? 'checked' : ''}> ${l}</label>`).join('')}</div><p class="muted sm">Duplicates are matched by ${IMP.target === 'items' ? 'item name' : IMP.target === 'expenses' ? 'date + amount + notes' : 'email or display name'}.</p></div>
      <div class="row end"><button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="imp-next" ${IMP.rows.length ? '' : 'disabled'}>Next →</button></div>`;
    const F = fieldsOf(IMP.target);
    if (IMP.step === 2) return head + `<p class="muted" style="margin:14px 0 10px">We matched ${Object.values(IMP.map).filter(v => v >= 0).length} of ${F.length} fields automatically. Adjust anything that looks wrong.</p>
      <div class="tbl-wrap" style="max-height:48vh;overflow:auto"><table class="tbl"><thead><tr><th>Aasiom field</th><th>Column in your file</th><th>Sample</th></tr></thead><tbody>${F.map(f => `<tr><td><b>${f.l}</b>${f.req ? ' <span class="bad">*</span>' : ''}</td><td><select class="inp" data-act-change="imp-map" data-k="${f.k}"><option value="-1">— Don't import —</option>${IMP.headers.map((h, i) => `<option value="${i}" ${IMP.map[f.k] === i ? 'selected' : ''}>${esc(h)}</option>`).join('')}</select></td><td class="muted sm">${IMP.map[f.k] >= 0 ? esc((IMP.rows[0] || [])[IMP.map[f.k]] || '') : ''}</td></tr>`).join('')}</tbody></table></div>
      <div class="row end"><button class="btn" data-act="imp-back">← Back</button><button class="btn primary" data-act="imp-next">Next →</button></div>`;
    const res = Importer.evaluate(), bad = res.filter(r => r.error), dups = res.filter(r => r.dup && !r.error);
    return head + `<div class="grid g3" style="margin:16px 0;gap:10px"><div class="sum-box"><div class="sm muted">Ready to import</div><b style="font-size:22px" class="good">${res.length - bad.length - (IMP.dup === 'skip' ? dups.length : 0)}</b></div><div class="sum-box"><div class="sm muted">Duplicates ${IMP.dup === 'skip' ? '(skipped)' : IMP.dup === 'overwrite' ? '(overwrite)' : '(added)'}</div><b style="font-size:22px" class="warn">${dups.length}</b></div><div class="sum-box"><div class="sm muted">Rows with errors</div><b style="font-size:22px" class="bad">${bad.length}</b></div></div>
      <div class="tbl-wrap" style="max-height:38vh;overflow:auto"><table class="tbl"><thead><tr><th>#</th><th>${IMP.target === 'expenses' ? 'Date' : 'Name'}</th><th>${IMP.target === 'items' ? 'Price' : IMP.target === 'expenses' ? 'Amount' : 'Email'}</th><th>Result</th></tr></thead><tbody>${res.slice(0, 60).map(r => `<tr><td class="muted">${r.n}</td><td>${esc(r.error ? '' : (r.rec.name || r.rec.date || ''))}</td><td class="muted">${esc(r.error ? '' : (r.rec.email || r.rec.rate || r.rec.amount || ''))}</td><td>${r.error ? `<span class="bad">${esc(r.error)}</span>` : r.dup ? badge('partial', 'duplicate') : badge('paid', 'new')}</td></tr>`).join('')}</tbody></table></div>${res.length > 60 ? `<p class="muted sm">Showing first 60 of ${res.length} rows.</p>` : ''}
      <div class="row end"><button class="btn" data-act="imp-back">← Back</button><button class="btn primary" data-act="imp-run">Import ${res.length - bad.length - (IMP.dup === 'skip' ? dups.length : 0)} record(s)</button></div>`;
  },
  automap() {
    const F = fieldsOf(IMP.target), used = new Set(); IMP.map = {};
    const hs = IMP.headers.map(normH);
    for (const f of F) { let idx = -1; for (const a of f.al) { const i = hs.findIndex((h, j) => h === a && !used.has(j)); if (i >= 0) { idx = i; break; } } if (idx >= 0) used.add(idx); IMP.map[f.k] = idx; }
  },
  evaluate() {
    const seen = new Set(), out = [];
    IMP.rows.forEach((row, i) => {
      const get = k => { const ix = IMP.map[k]; return ix >= 0 ? String(row[ix] ?? '').trim() : ''; }, r = buildRecord(IMP.target, get);
      if (r.error) return out.push({ n: i + 2, error: r.error });
      const key = dupKey(IMP.target, r.rec), ex = existingFor(IMP.target, key), inFile = seen.has(key); seen.add(key);
      out.push({ n: i + 2, rec: r.rec, dup: !!ex || inFile, ex, inFile });
    });
    return out;
  },
  async load(file) {
    if (file.size > 10 * 1024 * 1024) return toast('File is larger than 10 MB', 'err');
    const text = await file.text(); let rows = IMP.source === 'vcf' || /\.vcf$/i.test(file.name) ? parseVCard(text) : parseCSV(text);
    if (rows.length < 2) return toast('No data rows found in this file', 'err');
    IMP.fileName = file.name; IMP.headers = rows[0].map(h => h.trim()); IMP.rows = rows.slice(1); Importer.automap(); Importer.render();
  },
  run() {
    const res = Importer.evaluate(); let added = 0, updated = 0, skipped = 0, errors = res.filter(r => r.error);
    const T = IMPORT_TARGETS[IMP.target];
    for (const r of res) {
      if (r.error) continue;
      if (r.dup && IMP.dup === 'skip') { skipped++; continue; }
      if (r.dup && IMP.dup === 'overwrite' && r.ex) { const keep = { id: r.ex.id, created: r.ex.created }; Object.assign(r.ex, r.rec, keep); if (T.type) upsertOpening(r.ex); updated++; continue; }
      const o = { ...r.rec, id: uid(), created: Date.now() }; DB.d[T.col].push(o); if (T.type) upsertOpening(o); added++;
    }
    DB.changed(); Overlay.close();
    modal(`<h2>Import complete</h2><div class="grid g3" style="margin:16px 0;gap:10px"><div class="sum-box"><div class="sm muted">Added</div><b style="font-size:24px" class="good">${added}</b></div><div class="sum-box"><div class="sm muted">Updated / skipped</div><b style="font-size:24px">${updated} / ${skipped}</b></div><div class="sum-box"><div class="sm muted">Errors</div><b style="font-size:24px" class="${errors.length ? 'bad' : ''}">${errors.length}</b></div></div>${errors.length ? `<button class="btn sm" data-act="imp-errors">${ic('download', 15)} Download error report</button>` : ''}<div class="row end"><button class="btn primary" data-act="close">Done</button></div>`);
    IMP.errors = errors; if (added || updated) confetti();
  },
};
Act['import-open'] = el => Importer.open(el.dataset.t, el.dataset.src);
Act['imp-src'] = el => { IMP.source = el.dataset.k; IMP.fileName = ''; IMP.rows = []; Importer.render(); };
Act['imp-dup'] = el => { IMP.dup = el.dataset.k; };
Act['imp-next'] = () => { IMP.step++; Importer.render(); };
Act['imp-back'] = () => { IMP.step--; Importer.render(); };
Act['imp-run'] = () => Importer.run();
Act['imp-sample'] = () => { download(`${IMP.target}-sample.csv`, IMPORT_TARGETS[IMP.target].sample, 'text/csv'); };
Act['imp-errors'] = () => download('import-errors.csv', toCSV([['Row', 'Error'], ...IMP.errors.map(e => [e.n, e.error])]), 'text/csv');
document.addEventListener('change', e => {
  const el = e.target;
  if (el.id === 'imp-file' && el.files[0]) Importer.load(el.files[0]);
  if (el.dataset && el.dataset.actChange === 'imp-map') IMP.map[el.dataset.k] = +el.value;
});
document.addEventListener('dragover', e => { const z = e.target.closest && e.target.closest('#imp-drop'); if (z) { e.preventDefault(); z.classList.add('drag'); } });
document.addEventListener('dragleave', e => { const z = e.target.closest && e.target.closest('#imp-drop'); if (z) z.classList.remove('drag'); });
document.addEventListener('drop', e => { const z = e.target.closest && e.target.closest('#imp-drop'); if (z && e.dataTransfer.files[0]) { e.preventDefault(); Importer.load(e.dataTransfer.files[0]); } });
