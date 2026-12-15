const fs = require('fs'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(process.argv[2] + '/client/js/core/engine.js', 'utf8');
const ctx = { console, Date, Math, Object, JSON, Array, Number, String, Set, Map };
vm.createContext(ctx);
vm.runInContext(src + '\n;this.__exp = { buildLedger, freezeIssued, docTotals };', ctx);
const { buildLedger, freezeIssued } = ctx.__exp;
ctx.DB = null;
const DB = (ctx.DB = {
  d: { banks: [], items: [{ id: 'i1', name: 'Widget', type: 'goods', cost: 100, opening: 0 }], invoices: [], bills: [], creditnotes: [], vendorcredits: [], payments: [], expenses: [], txns: [], journals: [], adjustments: [], coa: [] },
  _led: null,
  changed() { freezeIssued(this.d); this._led = null; },
  ledger() { if (!this._led) { freezeIssued(this.d); this._led = buildLedger(); } return this._led; },
});
const cogs = () => DB.ledger().filter(e => e.acc === '5000').reduce((s, e) => s + e.dr - e.cr, 0);
const inv = { id: 'inv1', number: 'INV-1', date: '2026-01-10', status: 'sent', rate: 1, contactId: 'c', discount: 0, discType: '%', adj: 0, lines: [{ itemId: 'i1', qty: 2, rate: 300, tax: 0, disc: 0 }] };
DB.d.invoices.push(inv);
// 1) issued invoice: COGS 2 x 100 = 200
assert.strictEqual(cogs(), 200, 'initial COGS');
// 2) item cost changes after issue: past COGS must not move
DB.d.items[0].cost = 150; DB.changed();
assert.strictEqual(cogs(), 200, 'COGS frozen after cost change');
// 3) a draft is not posted
DB.d.invoices.push({ ...inv, id: 'inv2', number: 'INV-2', status: 'draft' }); DB.changed();
assert.strictEqual(cogs(), 200, 'draft not posted');
// 4) explicit edit of a live invoice re-freezes it (correction): qty 2 -> 3 at new cost 150
const live = DB.d.invoices[0]; delete live.frozen; live.lines[0].qty = 3; DB.changed();
assert.strictEqual(cogs(), 450, 'edited invoice re-frozen at current cost');
// 5) voided invoice drops out of the books entirely
live.status = 'void'; DB.changed();
assert.strictEqual(cogs(), 0, 'void removes posting');
// 6) legacy live doc without frozen is frozen on first ledger build
DB.d.invoices[0].status = 'sent'; delete DB.d.invoices[0].frozen; DB._led = null; DB.ledger();
assert.ok(Array.isArray(DB.d.invoices[0].frozen), 'legacy doc frozen');
const ar = DB.ledger().filter(e => e.acc === '1100').reduce((s, e) => s + e.dr - e.cr, 0);
assert.strictEqual(ar, 900, 'receivable = 3 x 300');
// trial balance balances
const dr = DB.ledger().reduce((s, e) => s + e.dr, 0), cr = DB.ledger().reduce((s, e) => s + e.cr, 0);
assert.strictEqual(Math.round(dr * 100), Math.round(cr * 100), 'debits equal credits');
console.log('ALL LEDGER CHECKS PASSED');
