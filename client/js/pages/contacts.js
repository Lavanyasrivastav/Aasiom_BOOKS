'use strict';
/* ================= Customers & vendors — Zoho-style form, list and profile ================= */
const SALUTATIONS = ['Mr.', 'Mrs.', 'Ms.', 'Miss', 'Dr.', 'Prof.'];
const LANGS = ['English', 'Hindi', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Marathi', 'Bengali', 'Gujarati', 'Punjabi', 'Urdu', 'Spanish', 'French', 'German', 'Portuguese', 'Arabic', 'Chinese', 'Japanese'];
const PHONE_CODES = [['+91', 'IN'], ['+1', 'US/CA'], ['+44', 'UK'], ['+971', 'AE'], ['+61', 'AU'], ['+65', 'SG'], ['+49', 'DE'], ['+33', 'FR'], ['+81', 'JP'], ['+86', 'CN'], ['+92', 'PK'], ['+880', 'BD'], ['+94', 'LK'], ['+977', 'NP'], ['+966', 'SA'], ['+974', 'QA'], ['+968', 'OM'], ['+965', 'KW'], ['+60', 'MY'], ['+62', 'ID'], ['+27', 'ZA'], ['+55', 'BR'], ['+52', 'MX'], ['+34', 'ES'], ['+39', 'IT'], ['+31', 'NL'], ['+353', 'IE'], ['+64', 'NZ']];
const COUNTRIES = ['India', 'United States', 'United Kingdom', 'United Arab Emirates', 'Australia', 'Canada', 'Singapore', 'Germany', 'France', 'Japan', 'China', 'Pakistan', 'Bangladesh', 'Sri Lanka', 'Nepal', 'Saudi Arabia', 'Qatar', 'Oman', 'Kuwait', 'Malaysia', 'Indonesia', 'South Africa', 'Brazil', 'Mexico', 'Spain', 'Italy', 'Netherlands', 'Ireland', 'New Zealand'];
const GST_STATES = { '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur', '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal', '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat', '26': 'Dadra & Nagar Haveli and Daman & Diu', '27': 'Maharashtra', '29': 'Karnataka', '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu', '34': 'Puducherry', '35': 'Andaman & Nicobar Islands', '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh' };
const GST_TREATMENTS = ['Registered Business - Regular', 'Registered Business - Composition', 'Unregistered Business', 'Consumer', 'Overseas', 'Special Economic Zone', 'Deemed Export', 'Tax Deductor', 'SEZ Developer'];
const TERMS = [['0', 'Due on Receipt'], ['15', 'Net 15'], ['30', 'Net 30'], ['45', 'Net 45'], ['60', 'Net 60'], ['eom', 'Due end of the month'], ['eonm', 'Due end of next month'], ['custom', 'Custom']];
const GSTIN_RE = /^(\d{2})([A-Z]{5}\d{4}[A-Z])[1-9A-Z]Z[0-9A-Z]$/;
const isINR = () => DB.ws.currency === 'INR';
const blankAddr = () => ({ attention: '', country: isINR() ? 'India' : '', address1: '', address2: '', city: '', state: '', zip: '', phone: '', fax: '' });
const addrText = a => a ? [a.attention, a.address1, a.address2, [a.city, a.state, a.zip].filter(Boolean).join(', '), a.country].filter(Boolean).join('\n') : '';
const fullName = c => [c.salutation, c.firstName, c.lastName].filter(Boolean).join(' ');

/* ---------- balances ---------- */
function contactBalance(c) {
  const kind = c.type === 'customer' ? 'invoices' : 'bills', credits = c.type === 'customer' ? 'creditnotes' : 'vendorcredits';
  const docs = DB.d[kind].filter(x => x.contactId === c.id && x.status !== 'draft' && x.status !== 'void');
  const cr = DB.d[credits].filter(x => x.contactId === c.id && x.status !== 'draft' && x.status !== 'void');
  return { billed: sum(docs, d => docTotals(d).total * (d.rate || 1)), due: sum(docs, d => balanceOf(d) * (d.rate || 1)), n: docs.length, credits: sum(cr, x => creditBalance(x) * (x.rate || 1)) };
}
const hasTransactions = c => ['invoices', 'bills', 'quotes', 'salesorders', 'challans', 'creditnotes', 'purchaseorders', 'vendorcredits'].some(col => DB.d[col].some(x => x.contactId === c.id && !x.isOpening)) || DB.d.expenses.some(e => e.contactId === c.id);

/* ---------- list ---------- */
const contactList = t => () => {
  const word = t === 'customer' ? 'Customer' : 'Vendor', route = t === 'customer' ? 'customers' : 'vendors';
  return {
    title: `All ${word}s`, sub: t === 'customer' ? 'People and companies you invoice' : 'Suppliers you buy from', icon: 'users', add: 'new-contact', addData: `data-t="${t}"`, addLabel: 'New',
    actions: `<button class="btn" data-act="import-open" data-t="${route}">${ic('download', 16)} Import</button>`,
    emptyState: { icon: 'users', title: t === 'customer' ? 'Every sale starts with a customer' : 'Every purchase starts with a vendor', sub: t === 'customer' ? 'Create and manage your customers and their contact persons, all in one place.' : 'Create and manage your vendors and their contact persons, all in one place.', create: `Create New ${word}`, importer: route, benefits: ['Stay connected with multiple contact persons', 'Keep billing and shipping addresses handy', 'Create multi-currency transactions for contacts', t === 'customer' ? 'Apply price lists and payment terms automatically' : 'Track what you owe with payment terms'] },
    rows: () => DB.d.contacts.filter(c => c.type === t), onrow: 'open-contact', search: c => [c.name, c.company, c.email, c.phone, c.workPhone, c.mobile, c.taxId, c.firstName, c.lastName].join(' '), empty: `No ${t}s yet`,
    tabs: [['all', 'All'], ['active', 'Active', c => c.active !== false], ['inactive', 'Inactive', c => c.active === false], ['bal', t === 'customer' ? 'With receivables' : 'With payables', c => contactBalance(c).due > 0.005], ['od', 'Overdue', c => DB[`d`][t === 'customer' ? 'invoices' : 'bills'].some(x => x.contactId === c.id && docStatus(x) === 'overdue')]],
    cols: [{ h: 'Name', sort: 'Name', v: c => c.name, f: c => `<div class="row">${avatar(c.name)}<div><div class="b">${esc(c.name)}${c.active === false ? ' ' + badge('draft', 'inactive') : ''}</div><div class="sm muted">${esc(fullName(c))}</div></div></div>` }, { h: 'Company Name', v: c => c.company || '', f: c => esc(c.company || '—') }, { h: 'Email', v: c => c.email || '', f: c => esc(c.email || '—') }, { h: 'Work Phone', v: c => c.workPhone || c.phone || '', f: c => esc(c.workPhone ? `${c.workCode || ''} ${c.workPhone}` : (c.phone || '—')) },
    ...(isINR() ? [{ h: 'GST Treatment', v: c => c.gstTreatment || '', f: c => `<span class="sm muted">${esc(c.gstTreatment || '—')}</span>` }] : []),
    { h: t === 'customer' ? 'Receivables (BCY)' : 'Payables (BCY)', r: 1, sort: 'Due', v: c => contactBalance(c).due, f: c => { const b = contactBalance(c).due; return `<b class="${b > 0 ? (t === 'customer' ? 'good' : 'warn') : 'muted'}">${money(b)}</b>`; } },
    { h: 'Unused Credits (BCY)', r: 1, v: c => contactBalance(c).credits, f: c => money(contactBalance(c).credits) }, { h: '', f: c => `<div class="row" style="justify-content:flex-end"><button class="btn xs ghost" data-act="edit-contact" data-id="${c.id}" title="Edit">${ic('edit', 14)}</button><button class="btn xs ghost danger" data-act="del-contact" data-id="${c.id}" title="Delete">${ic('trash', 14)}</button></div>` }],
  };
};
Lists.customers = contactList('customer'); Lists.vendors = contactList('vendor');
const contactPage = type => (a, b) => (a === 'new' || b === 'edit') ? contactEditor(type, a, b) : a ? Pages.contact(a) : listPage(type === 'customer' ? 'customers' : 'vendors');
Pages.customers = contactPage('customer'); Pages.vendors = contactPage('vendor');
Act['new-contact'] = el => go(`${el.dataset.t === 'vendor' ? 'vendors' : 'customers'}/new`);
Act['edit-contact'] = el => { const c = DB.find('contacts', el.dataset.id); go(`${c.type === 'vendor' ? 'vendors' : 'customers'}/${c.id}/edit`); };
Act['open-contact'] = el => go('contact/' + el.dataset.id);
Act['del-contact'] = async el => {
  const c = DB.find('contacts', el.dataset.id);
  if (hasTransactions(c)) return toast('This contact has transactions — mark it inactive instead', 'err');
  if (await confirmDlg(`Delete ${c.name}?`)) { DB.d.invoices = DB.d.invoices.filter(i => !(i.contactId === c.id && i.isOpening)); DB.d.bills = DB.d.bills.filter(i => !(i.contactId === c.id && i.isOpening)); DB.remove('contacts', c.id); toast('Contact deleted'); if (/^#\/contact\//.test(location.hash)) go(c.type === 'vendor' ? 'vendors' : 'customers'); }
};
Act['toggle-contact'] = el => { const c = DB.find('contacts', el.dataset.id); DB.update('contacts', c.id, { active: c.active === false }); toast(c.active === false ? 'Marked inactive' : 'Marked active'); };

/* ---------- editor ---------- */
let CE = null;
const getPath = (o, p) => p.split('.').reduce((x, k) => (x == null ? x : x[k]), o);
const setPath = (o, p, v) => { const ks = p.split('.'); let x = o; ks.slice(0, -1).forEach(k => x = x[k] ??= {}); x[ks.at(-1)] = v; };
const zrow = (label, ctl, { req, tip, cls = '' } = {}) => `<div class="zrow ${cls}"><label class="zl ${req ? 'req' : ''}">${label}${tip ? ` <span class="tip" title="${esc(tip)}">ⓘ</span>` : ''}</label><div class="zc">${ctl}</div></div>`;
const cin = (path, extra = '', type = 'text') => `<input class="zi" data-c="${path}" type="${type}" value="${esc(getPath(CE.c, path) ?? '')}" ${extra}>`;
const csel = (path, options, extra = '') => `<select class="zi" data-c="${path}" ${extra}>${opts(options, getPath(CE.c, path))}</select>`;
const phoneCtl = (codePath, numPath, ph) => `<div class="phone"><select data-c="${codePath}">${opts(PHONE_CODES.map(([c, n]) => [c, `${c} ${n}`]), getPath(CE.c, codePath) || '+91')}</select><input data-c="${numPath}" placeholder="${ph}" value="${esc(getPath(CE.c, numPath) ?? '')}"></div>`;
function dnOptions() { const c = CE.c, o = new Set(); const fn = fullName(c); if (fn) o.add(fn); if (c.company) o.add(c.company); if (c.firstName && c.lastName) { o.add(`${c.firstName} ${c.lastName}`); o.add(`${c.lastName}, ${c.firstName}`); } return [...o].map(x => `<option value="${esc(x)}">`).join(''); }

function contactEditor(type, a, b) {
  const isNew = a === 'new', ex = isNew ? null : DB.find('contacts', a); if (!isNew && !ex) return pageH('Not found', '');
  if (!CE || CE.id !== (isNew ? 'new' : a) || CE.type !== type) {
    const base = { customerType: 'business', salutation: '', firstName: '', lastName: '', company: '', name: '', email: '', workCode: '+91', workPhone: '', mobileCode: '+91', mobile: '', language: 'English', pan: '', gstTreatment: '', gstin: '', placeOfSupply: '', taxPreference: 'taxable', exemptReason: '', currency: DB.ws.currency, openingBalance: '', termsKey: '15', termsCustom: 15, priceListId: '', website: '', remarks: '', active: true, billing: blankAddr(), shipping: blankAddr(), persons: [], custom: {}, tags: {} };
    const c = ex ? { ...base, ...JSON.parse(JSON.stringify(ex)) } : base;
    if (ex) { c.billing = { ...blankAddr(), ...(c.billing || {}) }; c.shipping = { ...blankAddr(), ...(c.shipping || {}) }; if (!c.firstName && !c.lastName && c.name && c.customerType !== 'business') c.firstName = c.name; if (!c.termsKey) c.termsKey = String(c.terms ?? 15); if (!c.workPhone && c.phone) c.workPhone = c.phone; if (!c.gstin && c.taxId) c.gstin = c.taxId; const ob = DB.d[type === 'customer' ? 'invoices' : 'bills'].find(x => x.isOpening && x.contactId === ex.id); c.openingBalance = ob ? docTotals(ob).total : ''; }
    else if (!isINR()) c.workCode = c.mobileCode = '+1';
    CE = { type, id: isNew ? 'new' : a, isNew, c, tab: 'other' }; Attach.pending = [];
  }
  const word = type === 'customer' ? 'Customer' : 'Vendor', c = CE.c;
  return `<div class="zform page-in"><div class="page-h"><div><h1>${CE.isNew ? 'New' : 'Edit'} ${word}</h1></div></div>
  ${isINR() ? `<div class="zbanner">${ic('receipt', 20)}<span>Enter the ${word}'s <b>GSTIN</b> below and Aasiom validates it and fills <b>PAN</b> and <b>Place of Supply</b> automatically.</span></div>` : ''}
  ${zrow(`${word} Type`, `<label class="radio"><input type="radio" name="ctype" data-c="customerType" value="business" ${c.customerType === 'business' ? 'checked' : ''}> Business</label><label class="radio"><input type="radio" name="ctype" data-c="customerType" value="individual" ${c.customerType === 'individual' ? 'checked' : ''}> Individual</label>`, { tip: 'Business: a company. Individual: a person.' })}
  ${zrow('Primary Contact', `<div class="trio"><select data-c="salutation"><option value="">Salutation</option>${opts(SALUTATIONS, c.salutation)}</select><input data-c="firstName" placeholder="First Name" value="${esc(c.firstName)}"><input data-c="lastName" placeholder="Last Name" value="${esc(c.lastName)}"></div>`, { tip: 'The main person you deal with.' })}
  ${zrow('Company Name', cin('company'))}
  ${zrow('Display Name', `<input class="zi" data-c="name" list="dn-list" placeholder="Select or type to add" value="${esc(c.name)}"><datalist id="dn-list">${dnOptions()}</datalist>`, { req: 1, tip: 'This name appears on all transactions.' })}
  ${zrow('Email Address', `<div class="iconin">${ic('mail', 16)}<input data-c="email" type="email" value="${esc(c.email)}"></div>`)}
  ${zrow('Phone', `<div class="row" style="gap:14px;flex-wrap:wrap">${phoneCtl('workCode', 'workPhone', 'Work Phone')}${phoneCtl('mobileCode', 'mobile', 'Mobile')}</div>`)}
  ${zrow(`${word} Language`, csel('language', LANGS), { tip: 'Used for the language of emails you send.' })}
  <div class="ztabs" id="ce-tabs">${[['other', 'Other Details'], ['address', 'Address'], ['persons', 'Contact Persons'], ['custom', 'Custom Fields'], ['tags', 'Reporting Tags'], ['remarks', 'Remarks']].map(([k, l]) => `<div class="ztab ${CE.tab === k ? 'on' : ''}" data-act="ce-tab" data-t="${k}">${l}${k === 'persons' && c.persons.length ? ` <span class="n">${c.persons.length}</span>` : ''}</div>`).join('')}</div>
  <div id="ce-body">${ceBody()}</div>
  <div class="zfoot"><button class="btn primary" data-act="ce-save">Save</button><button class="btn" data-act="ce-cancel">Cancel</button><span class="sp"></span>${CE.isNew ? '' : `<span class="muted sm">Editing ${esc(c.name)}</span>`}</div></div>`;
}
function ceBody() {
  const c = CE.c, type = CE.type, isC = type === 'customer';
  if (CE.tab === 'other') return `
    ${isINR() ? zrow('GST Treatment', `<select class="zi" data-c="gstTreatment"><option value="">Select a GST treatment</option>${opts(GST_TREATMENTS, c.gstTreatment)}</select>`, { tip: 'Determines how GST applies to this contact.' }) + zrow('GSTIN / UIN', `<input class="zi" data-c="gstin" placeholder="e.g. 29ABCDE1234F1Z5" value="${esc(c.gstin)}" style="text-transform:uppercase"><div class="sm" id="gstin-msg"></div>`) + zrow('Place of Supply', `<select class="zi" data-c="placeOfSupply"><option value="">Select state</option>${opts(Object.entries(GST_STATES).map(([k, v]) => [v, `[${k}] - ${v}`]), c.placeOfSupply)}</select>`) + zrow('Tax Preference', `<label class="radio"><input type="radio" name="taxpref" data-c="taxPreference" value="taxable" ${c.taxPreference === 'taxable' ? 'checked' : ''}> Taxable</label><label class="radio"><input type="radio" name="taxpref" data-c="taxPreference" value="exempt" ${c.taxPreference === 'exempt' ? 'checked' : ''}> Tax Exempt</label>`) + (c.taxPreference === 'exempt' ? zrow('Exemption Reason', cin('exemptReason', 'placeholder="e.g. Export under LUT"'), { req: 1 }) : '')
      : zrow('Tax / VAT ID', cin('gstin'))}
    ${zrow('PAN', `<input class="zi" data-c="pan" value="${esc(c.pan)}" style="text-transform:uppercase" maxlength="10">`, { tip: '10-character Permanent Account Number.' })}
    ${zrow('Currency', csel('currency', Object.entries(CURRENCIES).map(([k, v]) => [k, `${k} - ${v[0]}`])))}
    ${zrow(isC ? 'Accounts Receivable' : 'Accounts Payable', `<select class="zi" data-c="account"><option value="${isC ? '1100' : '2000'}">${isC ? 'Accounts Receivable' : 'Accounts Payable'}</option></select>`, { tip: 'Ledger account these balances post to.' })}
    ${zrow('Opening Balance', `<div class="phone"><span class="pre">${esc(c.currency)}</span><input data-c="openingBalance" type="number" step="any" value="${esc(c.openingBalance)}"></div><div class="sm muted" style="margin-top:4px">Amount ${isC ? 'owed to you' : 'you owe'} when you start using Aasiom Books. Creates a balance entry you can settle with payments.</div>`)}
    ${isC ? zrow('Price List', `<select class="zi" data-c="priceListId"><option value="">Select Price List</option>${opts(() => DB.d.pricelists.filter(p => p.type === 'sales').map(p => [p.id, p.name]), c.priceListId)}</select>`, { tip: 'Item rates change automatically for this customer.' }) : ''}
    ${zrow('Payment Terms', `<div class="row" style="gap:10px"><select class="zi" data-c="termsKey">${opts(TERMS, c.termsKey)}</select>${c.termsKey === 'custom' ? `<input class="zi" style="width:110px" type="number" data-c="termsCustom" value="${esc(c.termsCustom)}"> <span class="muted">days</span>` : ''}</div>`)}
    ${zrow('Website', cin('website', 'placeholder="https://"'))}
    ${zrow('Documents', Attach.box(type, c.id || CE.id))}
    ${CE.isNew ? '' : zrow('Status', `<label class="radio"><input type="checkbox" data-c="active" ${c.active !== false ? 'checked' : ''}> Active</label>`)}`;
  if (CE.tab === 'address') return `<div class="grid g2" style="gap:36px">${['billing', 'shipping'].map(k => `<div><h3 style="display:flex;align-items:center">${k === 'billing' ? 'Billing Address' : 'Shipping Address'}<span class="sp"></span>${k === 'shipping' ? `<a href="#" class="sm" data-act="copy-billing">↓ Copy billing address</a>` : ''}</h3>
    ${zrow('Attention', cin(k + '.attention'), { cls: 'stack' })}${zrow('Country / Region', `<select class="zi" data-c="${k}.country"><option value="">Select</option>${opts(COUNTRIES, c[k].country)}</select>`, { cls: 'stack' })}${zrow('Address', `<input class="zi" data-c="${k}.address1" placeholder="Street 1" value="${esc(c[k].address1)}"><input class="zi" style="margin-top:8px" data-c="${k}.address2" placeholder="Street 2" value="${esc(c[k].address2)}">`, { cls: 'stack' })}
    ${zrow('City', cin(k + '.city'), { cls: 'stack' })}${zrow('State', c[k].country === 'India' ? `<select class="zi" data-c="${k}.state"><option value="">Select or type to add</option>${opts(Object.values(GST_STATES), c[k].state)}</select>` : cin(k + '.state'), { cls: 'stack' })}${zrow('Pin Code', cin(k + '.zip'), { cls: 'stack' })}${zrow('Phone', cin(k + '.phone'), { cls: 'stack' })}${zrow('Fax Number', cin(k + '.fax'), { cls: 'stack' })}</div>`).join('')}</div>`;
  if (CE.tab === 'persons') return `<div class="tbl-wrap"><table class="lines" style="min-width:820px"><thead><tr><th style="width:110px">Salutation</th><th>First Name</th><th>Last Name</th><th>Email Address</th><th>Work Phone</th><th>Mobile</th><th style="width:34px"></th></tr></thead><tbody>${c.persons.map((p, i) => `<tr><td><select data-c="persons.${i}.salutation"><option value=""></option>${opts(SALUTATIONS, p.salutation)}</select></td><td><input data-c="persons.${i}.firstName" value="${esc(p.firstName)}"></td><td><input data-c="persons.${i}.lastName" value="${esc(p.lastName)}"></td><td><input data-c="persons.${i}.email" value="${esc(p.email)}"></td><td><input data-c="persons.${i}.workPhone" value="${esc(p.workPhone)}"></td><td><input data-c="persons.${i}.mobile" value="${esc(p.mobile)}"></td><td><button class="btn xs ghost danger" data-act="person-del" data-i="${i}">${ic('x', 14)}</button></td></tr>`).join('')}</tbody></table></div><button class="btn sm mt" data-act="person-add">${ic('plus', 15)} Add Contact Person</button>${c.persons.length ? '' : '<p class="muted mt">Add more people you deal with at this company — their details are kept here.</p>'}`;
  if (CE.tab === 'custom') { const f = DB.S.customFields || []; return f.length ? f.map(x => zrow(esc(x.label), `<input class="zi" type="${x.type || 'text'}" data-c="custom.${esc(x.label)}" value="${esc((c.custom || {})[x.label] ?? '')}">`)).join('') : `<div class="empty"><div class="big">${ic('list', 34)}</div><h3>No custom fields yet</h3><p>Define fields once under <a href="#/settings">Settings → Custom Fields</a> and they appear here.</p></div>`; }
  if (CE.tab === 'tags') { const t = DB.S.tags || []; return t.length ? t.map(x => zrow(esc(x.name), `<select class="zi" data-c="tags.${esc(x.name)}"><option value="">— none —</option>${opts(x.options || [], (c.tags || {})[x.name])}</select>`)).join('') : `<div class="empty"><div class="big">${ic('target', 34)}</div><h3>No reporting tags yet</h3><p>Create tags under <a href="#/settings">Settings → Reporting Tags</a> to slice your reports.</p></div>`; }
  return zrow('Remarks', `<textarea class="zi" data-c="remarks" rows="5" placeholder="Internal notes — not visible to the ${isC ? 'customer' : 'vendor'}">${esc(c.remarks)}</textarea>`);
}
Act['ce-tab'] = el => { CE.tab = el.dataset.t; $$('.ztab').forEach(t => t.classList.toggle('on', t.dataset.t === CE.tab)); $('#ce-body').innerHTML = ceBody(); Attach.hydrate(); };
Act['person-add'] = () => { CE.c.persons.push({ salutation: '', firstName: '', lastName: '', email: '', workPhone: '', mobile: '' }); $('#ce-body').innerHTML = ceBody(); const tb = $('.ztab[data-t=persons]'); if (tb) tb.innerHTML = `Contact Persons <span class="n">${CE.c.persons.length}</span>`; };
Act['person-del'] = el => { CE.c.persons.splice(+el.dataset.i, 1); $('#ce-body').innerHTML = ceBody(); };
Act['copy-billing'] = () => { CE.c.shipping = { ...CE.c.billing }; $('#ce-body').innerHTML = ceBody(); toast('Billing address copied'); };
Act['ce-cancel'] = () => { const t = CE.type; CE = null; Attach.pending = []; go(t === 'vendor' ? 'vendors' : 'customers'); };
function onContactInput(el) {
  if (!CE || !el.dataset.c) return false; const p = el.dataset.c; let v = el.type === 'checkbox' ? el.checked : el.value;
  if (el.type === 'radio' && !el.checked) return true;
  if (p === 'gstin' || p === 'pan') v = v.toUpperCase();
  setPath(CE.c, p, v);
  if (['firstName', 'lastName', 'company', 'salutation'].includes(p)) { const dl = $('#dn-list'); if (dl) dl.innerHTML = dnOptions(); if (CE.autoName !== false) { const g = CE.c.company || fullName(CE.c); CE.c.name = g; const ni = $('[data-c=name]'); if (ni) ni.value = g; } }
  if (p === 'name') CE.autoName = false;
  if (p === 'gstin') gstinHint();
  if (['customerType', 'taxPreference', 'termsKey', 'currency'].includes(p) || /\.country$/.test(p)) { $('#ce-body').innerHTML = ceBody(); gstinHint(); Attach.hydrate(); }
  return true;
}
function gstinHint() {
  const c = CE.c, msg = $('#gstin-msg'); if (!msg || !c.gstin) { if (msg) msg.textContent = ''; return; }
  const m = GSTIN_RE.exec(c.gstin);
  if (!m || !GST_STATES[m[1]]) { msg.innerHTML = `<span class="bad">Invalid GSTIN format</span>`; return; }
  c.pan = m[2]; c.placeOfSupply = GST_STATES[m[1]]; if (!c.gstTreatment) c.gstTreatment = GST_TREATMENTS[0];
  msg.innerHTML = `<span class="good">✓ Valid — PAN ${m[2]} · ${GST_STATES[m[1]]}</span>`;
  const pan = $('[data-c=pan]'), pos = $('[data-c=placeOfSupply]'), gt = $('[data-c=gstTreatment]'); if (pan) pan.value = c.pan; if (pos) pos.value = c.placeOfSupply; if (gt) gt.value = c.gstTreatment;
}
function termsDays(c) { if (c.termsKey === 'custom') return +c.termsCustom || 0; if (c.termsKey === 'eom') return daysBetween(today(), dueFor({ termsKey: 'eom' }, today())); if (c.termsKey === 'eonm') return daysBetween(today(), dueFor({ termsKey: 'eonm' }, today())); return +c.termsKey || 0; }
function upsertOpening(contact) {
  const col = contact.type === 'customer' ? 'invoices' : 'bills', amt = +contact.openingBalance || 0, ex = DB.d[col].find(x => x.isOpening && x.contactId === contact.id);
  if (ex) { if (amt > 0) { ex.lines = [{ name: 'Opening balance', qty: 1, rate: amt, disc: 0, tax: 0 }]; ex.currency = contact.currency; DB.changed(true); } else DB.remove(col, ex.id); return; }
  if (amt > 0) DB.add(col, { number: `OB-${contact.name.replace(/\W/g, '').slice(0, 6).toUpperCase() || 'X'}-${DB.d[col].filter(x => x.isOpening).length + 1}`, isOpening: true, contactId: contact.id, date: today(), due: today(), lines: [{ name: 'Opening balance', qty: 1, rate: amt, disc: 0, tax: 0 }], discount: 0, discType: '%', adj: 0, status: 'sent', rate: 1, currency: contact.currency, notes: 'Opening balance', tags: {} });
}
Act['ce-save'] = async () => {
  const c = CE.c, type = CE.type; c.name = (c.name || '').trim() || c.company || fullName(c);
  if (!c.name) { toast('Display Name is required', 'err'); return; }
  if (c.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) return toast('Enter a valid email address', 'err');
  if (isINR() && c.gstin && !GSTIN_RE.test(c.gstin)) return toast('GSTIN format is invalid', 'err');
  if (c.pan && !/^[A-Z]{5}\d{4}[A-Z]$/.test(c.pan)) return toast('PAN format is invalid (e.g. ABCDE1234F)', 'err');
  if (DB.d.contacts.some(x => x.type === type && x.name.toLowerCase() === c.name.toLowerCase() && x.id !== (CE.isNew ? null : CE.id))) return toast(`A ${type} named “${c.name}” already exists`, 'err');
  const rec = { ...c, type, terms: termsDays(c), phone: c.mobile || c.workPhone || '', address: addrText(c.billing), taxId: c.gstin || '', active: c.active !== false, openingBalance: +c.openingBalance || 0 };
  let saved; if (CE.isNew) { rec.id = uid(); saved = DB.add('contacts', rec); } else saved = DB.update('contacts', CE.id, rec);
  upsertOpening(saved); const files = Attach.pending.length; if (files) await Attach.flush(type, saved.id);
  CE = null; toast(`${type === 'customer' ? 'Customer' : 'Vendor'} saved`); go('contact/' + saved.id);
};
/* quick-add from inside a document */
function quickContact(type) {
  formDrawer({ title: `New ${type}`, fields: [{ k: 'name', label: 'Display name', req: 1, span: 2 }, { k: 'email', label: 'Email', type: 'email' }, { k: 'phone', label: 'Phone' }, { k: 'gstin', label: 'GSTIN / Tax ID', span: 2 }], onSave: v => {
    if (DB.d.contacts.some(x => x.type === type && x.name.toLowerCase() === v.name.trim().toLowerCase())) return toast('That name already exists', 'err') && false;
    const o = DB.add('contacts', { ...v, name: v.name.trim(), type, customerType: 'business', terms: 15, termsKey: '15', taxId: v.gstin, workPhone: v.phone, currency: DB.ws.currency, active: true, billing: blankAddr(), shipping: blankAddr(), persons: [], custom: {}, tags: {} });
    if (ED) { ED.doc.contactId = o.id; Bus.emit('rerender-editor'); } toast('Contact added');
  } });
}

/* ---------- profile ---------- */
Pages.contact = id => {
  const c = DB.find('contacts', id); if (!c) return pageH('Not found', '');
  const isC = c.type === 'customer', route = isC ? 'customers' : 'vendors', b = contactBalance(c), main = isC ? ['quotes', 'salesorders', 'invoices', 'challans', 'creditnotes'] : ['purchaseorders', 'bills', 'vendorcredits'];
  const txs = main.flatMap(col => DB.d[col].filter(x => x.contactId === id).map(x => ({ ...x, _k: kindOfCol(col) }))).sort((a, b) => b.date.localeCompare(a.date));
  const pays = DB.d.payments.filter(p => { const d = txs.find(x => x.id === p.docId); return !!d; });
  const stmt = [...txs.filter(x => DOC[x._k].post && x.status !== 'draft' && x.status !== 'void').map(x => ({ d: x.date, t: `${DOC[x._k].label} ${x.number}`, dr: (['invoice', 'bill'].includes(x._k) ? docTotals(x).total : 0) * (x.rate || 1), cr: (['creditnote', 'vendorcredit'].includes(x._k) ? docTotals(x).total : 0) * (x.rate || 1) })), ...pays.filter(p => ['in', 'out'].includes(p.kind)).map(p => ({ d: p.date, t: 'Payment ' + (p.ref || ''), dr: 0, cr: p.amount })), ...pays.filter(p => ['refund', 'vrefund'].includes(p.kind)).map(p => ({ d: p.date, t: 'Refund', dr: p.amount, cr: 0 }))].sort((a, b) => a.d.localeCompare(b.d)); let run = 0; stmt.forEach(s => { run += s.dr - s.cr; s.bal = run; });
  const A = (a, t) => a && (a.address1 || a.city) ? `<div style="white-space:pre-line" class="muted">${esc(addrText(a))}</div>` : '<span class="muted">—</span>';
  return `${pageH(esc(c.name) + (c.active === false ? ' ' + badge('draft', 'inactive') : ''), `${isC ? 'Customer' : 'Vendor'}${c.company ? ' · ' + esc(c.company) : ''}${c.customerType === 'individual' ? ' · Individual' : ''}`, `<button class="btn" data-act="go" data-to="${route}">← Back</button><button class="btn" data-act="edit-contact" data-id="${id}">${ic('edit')} Edit</button><button class="btn primary" data-act="go" data-to="${isC ? 'invoices' : 'bills'}/new?c=${id}">${ic('plus')} New ${isC ? 'Invoice' : 'Bill'}</button><button class="btn" data-act="toggle-contact" data-id="${id}">${c.active === false ? 'Mark Active' : 'Mark Inactive'}</button><button class="btn danger" data-act="del-contact" data-id="${id}">${ic('trash')}</button>`)}
  <div class="grid g4 stagger">${kpi(isC ? 'Receivables' : 'Payables', b.due, { icon: 'clock', color: 'var(--c4)' })}${kpi('Total ' + (isC ? 'billed' : 'purchased'), b.billed, { icon: 'receipt' })}${kpi('Unused credits', b.credits, { icon: 'repeat', color: 'var(--c2)' })}${kpi('Transactions', txs.length, { icon: 'list', fmt: 'int', color: 'var(--c3)' })}</div>
  <div class="grid g12 mt"><div><div class="card page-in"><h3>Contact details</h3><div class="list"><div><span class="muted">Primary contact</span><div class="sp"></div>${esc(fullName(c) || '—')}</div><div><span class="muted">Email</span><div class="sp"></div>${esc(c.email || '—')}</div><div><span class="muted">Work phone</span><div class="sp"></div>${esc(c.workPhone ? `${c.workCode || ''} ${c.workPhone}` : c.phone || '—')}</div><div><span class="muted">Mobile</span><div class="sp"></div>${esc(c.mobile ? `${c.mobileCode || ''} ${c.mobile}` : '—')}</div><div><span class="muted">${isINR() ? 'GSTIN' : 'Tax ID'}</span><div class="sp"></div>${esc(c.gstin || c.taxId || '—')}</div>${isINR() ? `<div><span class="muted">GST treatment</span><div class="sp"></div><span class="sm">${esc(c.gstTreatment || '—')}</span></div><div><span class="muted">Place of supply</span><div class="sp"></div>${esc(c.placeOfSupply || '—')}</div>` : ''}<div><span class="muted">PAN</span><div class="sp"></div>${esc(c.pan || '—')}</div><div><span class="muted">Currency</span><div class="sp"></div>${esc(c.currency || DB.ws.currency)}</div><div><span class="muted">Payment terms</span><div class="sp"></div>${esc((TERMS.find(t => t[0] === c.termsKey) || [0, `${c.terms ?? 15} days`])[1])}</div>${c.priceListId && DB.find('pricelists', c.priceListId) ? `<div><span class="muted">Price list</span><div class="sp"></div>${esc(DB.find('pricelists', c.priceListId).name)}</div>` : ''}<div><span class="muted">Language</span><div class="sp"></div>${esc(c.language || 'English')}</div></div></div>
  <div class="card mt page-in"><h3>Addresses</h3><b class="sm">Billing</b>${A(c.billing)}<div style="height:12px"></div><b class="sm">Shipping</b>${A(c.shipping)}</div>
  ${(c.persons || []).length ? `<div class="card mt page-in"><h3>Contact persons</h3><div class="list">${c.persons.map(p => `<div>${avatar([p.firstName, p.lastName].join(' '), 30)}<div><div class="t">${esc([p.salutation, p.firstName, p.lastName].filter(Boolean).join(' '))}</div><div class="s">${esc([p.email, p.workPhone || p.mobile].filter(Boolean).join(' · '))}</div></div></div>`).join('')}</div></div>` : ''}
  ${(DB.S.customFields || []).some(f => (c.custom || {})[f.label]) || (DB.S.tags || []).some(t => (c.tags || {})[t.name]) ? `<div class="card mt page-in"><h3>Custom fields &amp; tags</h3><div class="list">${(DB.S.customFields || []).filter(f => (c.custom || {})[f.label]).map(f => `<div><span class="muted">${esc(f.label)}</span><div class="sp"></div>${esc(c.custom[f.label])}</div>`).join('')}${(DB.S.tags || []).filter(t => (c.tags || {})[t.name]).map(t => `<div><span class="muted">${esc(t.name)}</span><div class="sp"></div>${badge('info', c.tags[t.name])}</div>`).join('')}</div></div>` : ''}
  ${c.remarks ? `<div class="card mt page-in"><h3>Remarks</h3><p class="muted" style="white-space:pre-line">${esc(c.remarks)}</p></div>` : ''}
  <div class="card mt page-in"><h3>${ic('file')} Documents</h3>${Attach.box(c.type, id, { live: true })}</div></div>
  <div><div class="card page-in"><h3>Transactions</h3>${table([{ h: 'Date', f: x => fmtDate(x.date) }, { h: 'Type', f: x => `<span class="muted">${DOC[x._k].label}</span>` }, { h: 'No.', f: x => `<a href="#/${DOC[x._k].route}/${x.id}"><b>${esc(x.number)}</b></a>` }, { h: 'Status', f: x => badge(docStatus(x, x._k)) }, { h: 'Amount', r: 1, f: x => money(docTotals(x).total, x.currency) }], txs, { empty: 'No transactions yet', icon: 'receipt' })}</div>
  <div class="card mt page-in"><h3>Statement <span class="sp"></span><span class="sm muted">${isC ? 'Receivable' : 'Payable'} ledger</span></h3>${table([{ h: 'Date', f: s => fmtDate(s.d) }, { h: 'Details', f: s => esc(s.t) }, { h: 'Debit', r: 1, f: s => s.dr ? money(s.dr) : '' }, { h: 'Credit', r: 1, f: s => s.cr ? money(s.cr) : '' }, { h: 'Balance', r: 1, f: s => `<b>${money(s.bal)}</b>` }], stmt, { empty: 'No ledger activity', icon: 'book' })}</div></div></div>`;
};
