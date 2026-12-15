const fs = require('fs'), vm = require('vm');
const src = fs.readFileSync(process.argv[2] + '/client/js/core/engine.js', 'utf8');
const ctx = { console, Date, Math, Object, JSON, Array, Number, String, Set, Map };
vm.createContext(ctx);
vm.runInContext(src + '\n;this.__exp = { buildLedger, freezeIssued };', ctx);
const { buildLedger, freezeIssued } = ctx.__exp;
const mk = (items, invoices) => ({
  d: { banks: [], items, invoices, bills: [], creditnotes: [], vendorcredits: [], payments: [], expenses: [], txns: [], journals: [], adjustments: [], coa: [] },
  _led: null,
  find(c, id) { return (this.d[c] || []).find(x => x.id === id) || null; },
  changed() { freezeIssued(this.d); this._led = null; },
  ledger() { if (!this._led) { freezeIssued(this.d); this._led = buildLedger(); } return this._led; },
});
const res = [];
// P08: sell INR 100 at cost 60 -> gross profit 40; edit cost to 90 -> expected 40 (engine gave 10)
{
  const DB = (ctx.DB = mk([{ id: 'i', name: 'X', type: 'goods', cost: 60 }], [{ id: 'v', number: 'INV-1', date: '2026-04-10', status: 'sent', rate: 1, discount: 0, discType: '%', adj: 0, lines: [{ itemId: 'i', qty: 1, rate: 100, tax: 0, disc: 0 }] }]));
  const gp = () => { const L = DB.ledger(); const inc = L.filter(e => e.acc === '4000' || e.acc === '4100').reduce((s, e) => s + e.cr - e.dr, 0); const cogs = L.filter(e => e.acc === '5000').reduce((s, e) => s + e.dr - e.cr, 0); return inc - cogs; };
  const before = gp(); DB.d.items[0].cost = 90; DB.changed(); const after = gp();
  res.push(['P08 gross profit stable after cost edit', [before, after], [40, 40], before === 40 && after === 40]);
}
// P09: two INR 1 lines, one-paisa discount -> expected Dr 199 Cr 199 paise
{
  const DB = (ctx.DB = mk([{ id: 'i', name: 'X', type: 'service', cost: 0 }], [{ id: 'v', number: 'INV-2', date: '2026-04-10', status: 'sent', rate: 1, discount: 0.01, discType: 'amt', adj: 0, lines: [{ itemId: 'i', qty: 1, rate: 1, tax: 0, disc: 0 }, { itemId: 'i', qty: 1, rate: 1, tax: 0, disc: 0 }] }]));
  const L = DB.ledger(); const dr = Math.round(L.reduce((s, e) => s + e.dr, 0) * 100), cr = Math.round(L.reduce((s, e) => s + e.cr, 0) * 100);
  res.push(['P09 one-paisa discount balances', [dr, cr], [199, 199], dr === cr && dr === 199]);
}
// P18 (void of a settled sale) is covered by server/tests/plan-rules.api.test.js
// P15: a draft credit allocation must not reduce the receivable or ageing
{
  const DB = (ctx.DB = mk([{ id: 'i', name: 'X', type: 'service', cost: 0 }], [{ id: 'v', number: 'INV-15', date: '2026-04-10', due: '2026-05-10', status: 'sent', rate: 1, discount: 0, discType: '%', adj: 0, lines: [{ itemId: 'i', qty: 1, rate: 100, tax: 0, disc: 0 }] }]));
  DB.d.creditnotes.push({ id: 'cn', number: 'CN-1', date: '2026-04-11', status: 'draft', rate: 1, discount: 0, discType: '%', adj: 0, contactId: 'c', lines: [{ itemId: 'i', qty: 1, rate: 40, tax: 0, disc: 0 }], applied: [{ docId: 'v', amount: 40 }] });
  const bal = vm.runInContext('balanceOf', ctx)(DB.d.invoices[0]);
  res.push(['P15 draft credit does not reduce receivable', bal, 100, bal === 100]);
}
// P11 / P16: a May receipt must not reduce April receivables or April customer balances
{
  const DB = (ctx.DB = mk([{ id: 'i', name: 'X', type: 'service', cost: 0 }], [{ id: 'v', number: 'INV-11', date: '2026-04-10', due: '2026-05-10', status: 'sent', rate: 1, discount: 0, discType: '%', adj: 0, contactId: 'c', lines: [{ itemId: 'i', qty: 1, rate: 100, tax: 0, disc: 0 }] }]));
  DB.d.payments.push({ id: 'pm', docId: 'v', amount: 100, date: '2026-05-05', kind: 'in', bank: 'b' });
  const apr = vm.runInContext('aging', ctx)('invoice', '2026-04-30').total;
  res.push(['P11 April receivables exclude a May receipt', apr, 100, apr === 100]);
  const bal = vm.runInContext('balanceAsOf', ctx)(DB.d.invoices[0], '2026-04-30');
  res.push(['P16 April customer balance excludes a May receipt', bal, 100, bal === 100]);
  const now = vm.runInContext('balanceOf', ctx)(DB.d.invoices[0]);
  res.push(['P16b current balance includes the May receipt', now, 0, now === 0]);
}
// P12: USD 100 sold at 83, received at 85 -> bank INR 8500, receivable released INR 8300, gain INR 200
{
  const DB = (ctx.DB = mk([{ id: 'i', name: 'X', type: 'service', cost: 0 }], [{ id: 'v', number: 'INV-12', date: '2026-04-10', status: 'sent', rate: 83, discount: 0, discType: '%', adj: 0, contactId: 'c', lines: [{ itemId: 'i', qty: 1, rate: 100, tax: 0, disc: 0 }] }]));
  DB.d.banks.push({ id: 'b', name: 'Bank', opening: 0 });
  DB.d.payments.push({ id: 'pm', docId: 'v', amount: 100, rate: 85, date: '2026-05-05', kind: 'in', bank: 'b' });
  const L = DB.ledger(), sumAcc = (acc, k) => Math.round(L.filter(e => e.acc === acc).reduce((t, e) => t + e[k], 0) * 100) / 100;
  const cash = sumAcc('bank:b', 'dr'), gain = sumAcc('4950', 'cr'), ar = sumAcc('1100', 'cr');
  res.push(['P12 bank proceeds use the settlement rate', cash, 8500, cash === 8500 && ar === 8300 && gain === 200]);
}
// P17: 10 units bought in March, 1 sold in May. April stock = 10, value 6000, ledger 1200 = 6000
{
  const DB = (ctx.DB = mk([{ id: 'i', name: 'Widget', type: 'goods', cost: 600 }], [{ id: 'v', number: 'INV-17', date: '2026-05-10', status: 'sent', rate: 1, discount: 0, discType: '%', adj: 0, contactId: 'c', lines: [{ itemId: 'i', qty: 1, rate: 900, tax: 0, disc: 0 }] }]));
  DB.d.bills.push({ id: 'b17', number: 'BILL-17', date: '2026-03-01', status: 'sent', rate: 1, discount: 0, discType: '%', adj: 0, contactId: 'c', lines: [{ itemId: 'i', qty: 10, rate: 600, tax: 0, disc: 0 }] });
  const q = vm.runInContext('stockAsOf', ctx)(DB.d.items[0], '2026-04-30');
  const inv = DB.ledger().filter(e => e.acc === '1200' && e.date <= '2026-04-30').reduce((t, e) => t + e.dr - e.cr, 0);
  res.push(['P17 April stock quantity and value', [q, inv], [10, 6000], q === 10 && Math.round(inv) === 6000]);
}
// P13: 451 one-unit invoices -> 902 ledger lines, debits and credits both 451 (the report must show all of them)
{
  const invs = Array.from({ length: 451 }, (_, n) => ({ id: 'n' + n, number: 'INV-' + (n + 1), date: '2026-04-10', status: 'sent', rate: 1, discount: 0, discType: '%', adj: 0, contactId: 'c', lines: [{ itemId: 'i', qty: 1, rate: 1, tax: 0, disc: 0 }] }));
  const DB = (ctx.DB = mk([{ id: 'i', name: 'X', type: 'service', cost: 0 }], invs));
  const L = DB.ledger();
  const dr = Math.round(L.reduce((t, e) => t + e.dr, 0)), cr = Math.round(L.reduce((t, e) => t + e.cr, 0));
  res.push(['P13 451 invoices give 902 lines and balanced totals', [L.length, dr, cr], [902, 451, 451], L.length === 902 && dr === 451 && cr === 451]);
}
for (const [name, actual, expected, ok] of res) console.log((ok ? 'PASS ' : 'FAIL ') + name + ' | actual ' + JSON.stringify(actual) + ' expected ' + JSON.stringify(expected));
