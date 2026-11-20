'use strict';
/* ================= Sample data generator (deterministic) ================= */
function seedDemo(w) {
  let s = 20240229; const rnd = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const pick = a => a[Math.floor(rnd() * a.length)], between = (a, b) => Math.round(a + rnd() * (b - a));
  const d = w.data, S = w.settings, T = today(), id = uid;
  const mdate = (back, day) => { const x = new Date(); const dt = new Date(x.getFullYear(), x.getMonth() - back, Math.min(day, 28)); const r = ymd(dt); return r > T ? T : r; };
  const num = k => { const n = `${S.prefix[k]}${String(S.seq[k]).padStart(4, '0')}`; S.seq[k]++; return n; };
  const mk = (type, name, company, email, phone, terms = 15) => { const c = { id: id(), type, name, company, email, phone, terms, address: 'Bengaluru, Karnataka', created: Date.now() }; d.contacts.push(c); return c; };
  const cust = [mk('customer', 'Nova Retail Pvt Ltd', 'Nova Retail', 'accounts@novaretail.in', '+91 98100 11122'), mk('customer', 'Bluepeak Studios', 'Bluepeak', 'hello@bluepeak.studio', '+91 98450 22233', 30), mk('customer', 'Greenleaf Organics', 'Greenleaf', 'billing@greenleaf.in', '+91 99001 33344'), mk('customer', 'Arjun Mehta', '', 'arjun.m@gmail.com', '+91 98765 43210', 7), mk('customer', 'Skyline Realty', 'Skyline', 'finance@skylinerealty.in', '+91 90000 55566', 45), mk('customer', 'Orbit Labs', 'Orbit', 'ap@orbitlabs.io', '+91 91234 77788')];
  const vend = [mk('vendor', 'CloudHost Pro', '', 'billing@cloudhost.com', ''), mk('vendor', 'Metro Electricity', '', '', ''), mk('vendor', 'AdSpark Media', '', 'sales@adspark.in', ''), mk('vendor', 'Fresh Supplies Co', '', 'orders@freshsupplies.in', ''), mk('vendor', 'Skyline Coworking', '', '', '')];
  const it = (name, type, rate, cost, tax, open = 0, reorder = 0, unit = 'pcs') => { const o = { id: id(), name, type, rate, cost, tax, opening: open, reorder, unit: type === 'service' ? 'hr' : unit, sku: name.slice(0, 3).toUpperCase() + '-' + between(100, 999), created: Date.now() }; d.items.push(o); return o; };
  const items = [it('Website Design', 'service', 45000, 0, 18), it('Consulting (hourly)', 'service', 2500, 0, 18), it('Monthly Maintenance', 'service', 8000, 0, 18), it('Premium Widget', 'goods', 1500, 900, 18, 120, 25), it('Starter Kit', 'goods', 800, 450, 12, 70, 20), it('Annual License', 'service', 24000, 0, 18)];
  const bHdfc = { id: id(), name: 'HDFC Current Account', type: 'bank', opening: 250000, openDate: mdate(13, 1), number: '4821', created: Date.now() };
  const bSave = { id: id(), name: 'ICICI Savings', type: 'bank', opening: 120000, openDate: mdate(13, 1), number: '7710', created: Date.now() };
  d.banks[0].opening = 12000; d.banks[0].openDate = mdate(13, 1); d.banks.push(bHdfc, bSave);
  const projs = [{ id: id(), name: 'Nova Retail — Website Redesign', customerId: cust[0].id, status: 'active', billing: 'hourly', rate: 2500, budget: 260000, start: mdate(4, 1), end: addDays(T, 40), desc: 'Full redesign + e-commerce integration', created: Date.now() }, { id: id(), name: 'Bluepeak Brand Campaign', customerId: cust[1].id, status: 'active', billing: 'fixed', rate: 0, budget: 120000, start: mdate(3, 5), end: addDays(T, 20), desc: 'Social + launch video', created: Date.now() }, { id: id(), name: 'Internal — Aasiom Tools', customerId: '', status: 'active', billing: 'none', rate: 0, budget: 40000, start: mdate(6, 1), desc: 'Internal tooling', created: Date.now() }];
  d.projects.push(...projs);
  const stock = { [items[3].id]: 0 };
  /* invoices over 12 months */
  for (let back = 11; back >= 0; back--) {
    const n = between(2, 4) + (back < 4 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const c = pick(cust), date = mdate(back, between(2, 27)), lines = []; const nl = between(1, 3);
      for (let j = 0; j < nl; j++) { const x = pick(items), qty = x.type === 'goods' ? between(3, 14) : x.name.includes('hourly') ? between(4, 20) : 1, rate = x.type === 'service' && x.rate > 20000 ? Math.round(x.rate * (0.7 + rnd() * .5) / 100) * 100 : x.rate; lines.push({ itemId: x.id, name: x.name, qty, rate, disc: rnd() < .12 ? 5 : 0, tax: x.tax }); }
      const inv = { id: id(), number: num('invoice'), contactId: c.id, date, due: addDays(date, c.terms), lines, discount: 0, discType: '%', adj: 0, notes: S.notes, terms: S.terms, status: 'sent', rate: 1, currency: w.currency, created: Date.now() + k, projectId: '' };
      if (c.id === cust[0].id && back < 4 && rnd() < .7) inv.projectId = projs[0].id; if (c.id === cust[1].id && back < 3) inv.projectId = projs[1].id;
      d.invoices.push(inv); const total = docTotals(inv).total;
      const roll = rnd(), recent = back === 0;
      if (!recent && roll < .82 || (back === 1 && roll < .5)) { const pd = addDays(date, between(3, c.terms + 12)); d.payments.push({ id: id(), kind: 'in', docId: inv.id, date: pd > T ? T : pd, amount: total, bank: rnd() < .8 ? bHdfc.id : bSave.id, mode: pick(['Bank Transfer', 'UPI', 'Cheque']), ref: 'TXN' + between(10000, 99999), created: Date.now() }); }
      else if (!recent && roll < .9) d.payments.push({ id: id(), kind: 'in', docId: inv.id, date: addDays(date, 10) > T ? T : addDays(date, 10), amount: Math.round(total * .5), bank: bHdfc.id, mode: 'Bank Transfer', ref: 'PART', created: Date.now() });
    }
  }
  const lastInv = d.invoices[d.invoices.length - 1]; lastInv.status = 'draft';
  /* bills */
  for (let back = 10; back >= 0; back -= 2) {
    const date = mdate(back, 8), b = { id: id(), number: num('bill'), contactId: vend[3].id, date, due: addDays(date, 15), lines: [{ itemId: items[3].id, name: 'Premium Widget', qty: 40, rate: 900, disc: 0, tax: 18, acc: '6990' }, { itemId: items[4].id, name: 'Starter Kit', qty: 25, rate: 450, disc: 0, tax: 12, acc: '6990' }], discount: 0, discType: '%', adj: 0, status: 'sent', rate: 1, currency: w.currency, notes: '', created: Date.now() };
    d.bills.push(b); if (back > 0) d.payments.push({ id: id(), kind: 'out', docId: b.id, date: addDays(date, 12), amount: docTotals(b).total, bank: bHdfc.id, mode: 'Bank Transfer', ref: 'VP' + between(1000, 9999), created: Date.now() });
  }
  for (let back = 5; back >= 0; back--) { const date = mdate(back, 20), b = { id: id(), number: num('bill'), contactId: vend[2].id, date, due: addDays(date, 20), lines: [{ itemId: '', name: 'Ad campaign — Meta & Google', qty: 1, rate: between(9000, 22000), disc: 0, tax: 18, acc: '6300' }], discount: 0, discType: '%', adj: 0, status: 'sent', rate: 1, currency: w.currency, notes: '', projectId: back < 3 ? projs[1].id : '', created: Date.now() }; d.bills.push(b); if (back > 1) d.payments.push({ id: id(), kind: 'out', docId: b.id, date: addDays(date, 14), amount: docTotals(b).total, bank: bHdfc.id, mode: 'UPI', created: Date.now() }); }
  /* expenses */
  for (let back = 12; back >= 0; back--) {
    const ex = (day, amount, cat, vendor, note, tax = 0, bank = bHdfc.id, extra = {}) => d.expenses.push({ id: id(), date: mdate(back, day), amount, taxRate: tax, category: cat, bank, contactId: vendor ? vendor.id : '', note, created: Date.now(), ...extra });
    ex(1, 20000, '6000', vend[4], 'Office rent'); ex(5, between(3800, 5600), '6100', vend[1], 'Electricity & internet'); ex(28, 30000, '6200', null, 'Salaries'); ex(10, between(1200, 4800), '6600', null, 'Team lunch', 5, d.banks[0].id);
    if (rnd() < .7) ex(14, between(2500, 14000), '6500', null, pick(['Client visit — Mumbai', 'Cab & fuel', 'Train tickets']), 5, bHdfc.id, { projectId: back < 4 ? projs[0].id : '' }); if (rnd() < .6) ex(18, between(900, 5000), '6700', null, 'Stationery & supplies', 18, d.banks[0].id);
    if (back % 3 === 0) ex(22, between(4000, 9000), '6800', null, 'CA & compliance fees', 18);
  }
  /* time */
  const notes = ['Wireframes', 'UI design', 'Client call', 'Frontend build', 'QA & fixes', 'Checkout integration', 'Content upload'];
  for (let i = 0; i < 18; i++) { const back = Math.floor(i / 5), p = projs[i % 5 === 4 ? 2 : 0]; d.time.push({ id: id(), projectId: p.id, date: mdate(back, between(2, 27)), hours: pick([1.5, 2, 3, 4, 5.5, 6, 7.5]), note: pick(notes), billable: p.billing !== 'none', invoiceId: back > 1 && p.billing !== 'none' ? 'x' : '', created: Date.now() }); }
  d.time.forEach(t => { if (t.invoiceId === 'x') t.invoiceId = (d.invoices[0] || {}).id; });
  /* quotes, recurring, budgets, goals, journal */
  d.quotes.push({ id: id(), number: num('quote'), contactId: cust[4].id, date: addDays(T, -6), expiry: addDays(T, 24), lines: [{ itemId: items[0].id, name: 'Website Design', qty: 1, rate: 52000, disc: 0, tax: 18 }, { itemId: items[2].id, name: 'Monthly Maintenance', qty: 6, rate: 8000, disc: 10, tax: 18 }], discount: 0, discType: '%', adj: 0, status: 'sent', rate: 1, currency: w.currency, notes: S.notes, terms: S.terms, created: Date.now() },
    { id: id(), number: num('quote'), contactId: cust[2].id, date: addDays(T, -14), expiry: addDays(T, 16), lines: [{ itemId: items[5].id, name: 'Annual License', qty: 2, rate: 24000, disc: 0, tax: 18 }], discount: 0, discType: '%', adj: 0, status: 'accepted', rate: 1, currency: w.currency, notes: S.notes, terms: S.terms, created: Date.now() });
  const nextFirst = addMonths(T.slice(0, 8) + '01', 1);
  d.recurring.push({ id: id(), kind: 'invoice', name: 'Orbit Labs — Monthly maintenance', freq: 'monthly', next: nextFirst, auto: true, status: 'active', amount: 8000, taxRate: 18, contactId: cust[5].id, count: 0, tpl: { contactId: cust[5].id, termDays: 15, lines: [{ itemId: items[2].id, name: 'Monthly Maintenance', qty: 1, rate: 8000, disc: 0, tax: 18 }] }, created: Date.now() },
    { id: id(), kind: 'expense', name: 'CloudHost Pro hosting', freq: 'monthly', next: nextFirst, status: 'active', amount: 1499, taxRate: 18, category: '6400', bank: bHdfc.id, contactId: vend[0].id, count: 0, tpl: { contactId: vend[0].id, amount: 1499, taxRate: 18, category: '6400', bank: bHdfc.id }, created: Date.now() },
    { id: id(), kind: 'expense', name: 'Design software suite', freq: 'monthly', next: nextFirst, status: 'active', amount: 4230, taxRate: 18, category: '6400', bank: bHdfc.id, contactId: '', count: 0, tpl: { amount: 4230, taxRate: 18, category: '6400', bank: bHdfc.id }, created: Date.now() },
    { id: id(), kind: 'expense', name: 'Domain & email (yearly)', freq: 'yearly', next: addMonths(T, 5), status: 'active', amount: 6800, taxRate: 18, category: '6400', bank: bHdfc.id, contactId: '', count: 0, tpl: { amount: 6800, taxRate: 18, category: '6400', bank: bHdfc.id }, created: Date.now() });
  d.budgets.push({ id: id(), category: '6300', amount: 18000, created: Date.now() }, { id: id(), category: '6500', amount: 10000, created: Date.now() }, { id: id(), category: '6400', amount: 8000, created: Date.now() }, { id: id(), category: '6600', amount: 4000, created: Date.now() }, { id: id(), category: '6700', amount: 3000, created: Date.now() });
  d.goals.push({ id: id(), name: 'Emergency fund (6 months)', target: 500000, saved: 210000, deadline: addMonths(T, 10), created: Date.now() }, { id: id(), name: 'New MacBook Pro', target: 180000, saved: 112000, deadline: addMonths(T, 3), created: Date.now() }, { id: id(), name: 'Advance tax — Q4', target: 85000, saved: 30000, deadline: addMonths(T, 2), created: Date.now() });
  d.journals.push({ id: id(), number: num('journal'), date: mdate(2, 15), memo: "Owner's drawings", lines: [{ acc: '3200', debit: 30000, credit: 0 }, { acc: 'bank:' + bHdfc.id, debit: 0, credit: 30000 }], created: Date.now() });
  d.txns.push({ id: id(), type: 'transfer', date: mdate(1, 3), bank: bHdfc.id, toBank: bSave.id, amount: 50000, desc: 'Move savings', created: Date.now() }, { id: id(), type: 'deposit', date: mdate(2, 9), bank: bSave.id, amount: 1840, account: '4900', desc: 'Interest credited', created: Date.now() });
  w.timer = null;
}
