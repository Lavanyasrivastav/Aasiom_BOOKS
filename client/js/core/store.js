'use strict';
/* ================= Data store: in-memory working set + delta-sync to the server =================
   The UI reads/writes DB.d (current workspace data) synchronously. Every mutation calls DB.changed(),
   which schedules a debounced diff against the last-synced snapshot and pushes only what changed. */
const COLS = ['contacts', 'items', 'quotes', 'invoices', 'bills', 'expenses', 'payments', 'banks', 'txns', 'journals', 'projects', 'time', 'budgets', 'recurring', 'goals', 'coa', 'salesorders', 'challans', 'creditnotes', 'purchaseorders', 'vendorcredits', 'pricelists', 'adjustments'];
const WS_COLORS = ['#7c5cff', '#22d3ee', '#2dd47a', '#ffb020', '#ff5d6c', '#f472b6', '#4aa3ff'];
const PREF_KEY = 'aasiom_prefs', CUR_KEY = 'aasiom_current';
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } };
const wsMeta = (w) => JSON.stringify({ name: w.name, currency: w.currency, kind: w.kind, color: w.color, settings: w.settings, timer: w.timer || null });

const Sync = {
  snap: {},          // wsId -> { meta: string, recs: { col: { id: json } } }
  known: new Set(),  // workspace ids that exist on the server
  timer: null, chain: Promise.resolve(), pending: false, failures: 0,
  status: 'saved',
  set(s) { this.status = s; Bus.emit('sync', s); },
  snapshot(w) {
    const recs = {}; for (const c of COLS) { recs[c] = {}; for (const r of w.data[c]) recs[c][r.id] = JSON.stringify(r); }
    return { meta: wsMeta(w), recs };
  },
  adopt(w) { this.known.add(w.id); this.snap[w.id] = this.snapshot(w); },
  schedule(ms = 450) { this.pending = true; this.set('saving'); clearTimeout(this.timer); this.timer = setTimeout(() => this.run(), ms); },
  /** serialised so a workspace is always created before its records are pushed */
  run() { clearTimeout(this.timer); this.chain = this.chain.then(() => this._push()).catch(() => { }); return this.chain; },
  async _push(keepalive) {
    const st = DB.state; if (!st) return;
    try {
      for (const w of st.workspaces) {                       // 1. create new workspaces
        if (this.known.has(w.id)) continue;
        await API.request('POST', '/workspaces', { id: w.id, name: w.name, currency: w.currency, kind: w.kind, color: w.color, settings: w.settings }, { keepalive });
        this.known.add(w.id); this.snap[w.id] = { meta: wsMeta({ ...w, timer: null }), recs: Object.fromEntries(COLS.map((c) => [c, {}])) };
      }
      for (const id of [...this.known]) {                     // 2. delete removed workspaces
        if (st.workspaces.some((w) => w.id === id)) continue;
        await API.request('DELETE', '/workspaces/' + id, undefined, { keepalive }); this.known.delete(id); delete this.snap[id];
      }
      for (const w of st.workspaces) {                        // 3. push record deltas
        const old = this.snap[w.id], now = this.snapshot(w), body = { upserts: {}, deletes: {} }; let n = 0;
        for (const c of COLS) {
          for (const [id, json] of Object.entries(now.recs[c])) if (old.recs[c][id] !== json) { (body.upserts[c] ||= []).push(JSON.parse(json)); n++; }
          for (const id of Object.keys(old.recs[c])) if (!(id in now.recs[c])) { (body.deletes[c] ||= []).push(id); n++; }
        }
        if (old.meta !== now.meta) { body.workspace = JSON.parse(now.meta); n++; }
        if (!n) continue;
        await API.request('POST', `/workspaces/${w.id}/sync`, body, { keepalive });
        this.snap[w.id] = now;
      }
      this.pending = false; this.failures = 0; this.set('saved');
    } catch (e) {
      this.failures++; this.set(e.offline ? 'offline' : 'error');
      if (e.status === 400) { Bus.emit('toast', 'Server rejected a change: ' + e.message, 'err'); this.pending = false; return; }
      if (e.status === 401) return;
      clearTimeout(this.timer); this.timer = setTimeout(() => this.run(), Math.min(30000, 2000 * this.failures));   // retry with backoff
    }
  },
};
window.addEventListener('beforeunload', (e) => { if (Sync.pending) { Sync._push(true); e.preventDefault(); e.returnValue = ''; } });

const DB = {
  state: null, _led: null, _acc: null,
  /** called once after sign-in with the /bootstrap payload */
  init({ user, workspaces }) {
    const prefs = Object.assign({ theme: 'dark', accent: 'violet', pin: '' }, JSON.parse(lsGet(PREF_KEY) || '{}'));
    for (const w of workspaces) { normaliseSettings(w); w.timer = w.timer || null; for (const c of COLS) w.data[c] = w.data[c] || []; Sync.adopt(w); }
    const cur = lsGet(CUR_KEY);
    this.state = { user, workspaces, current: (workspaces.find((w) => w.id === cur) || workspaces[0] || {}).id || null, prefs };
    this._led = this._acc = null;
  },
  /** replace one workspace's data from the server (used after server-side jobs / multi-device refresh) */
  replaceWorkspace(fresh) {
    const i = this.state.workspaces.findIndex((w) => w.id === fresh.id); if (i < 0) return;
    fresh.timer = fresh.timer || null; for (const c of COLS) fresh.data[c] = fresh.data[c] || [];
    this.state.workspaces[i] = fresh; Sync.adopt(fresh); this._led = this._acc = null;
  },
  async reloadWorkspace(id) { await Sync.run(); this.replaceWorkspace(await API.get('/workspaces/' + id)); },
  get dirty() { return Sync.pending; },
  save() { lsSet(PREF_KEY, JSON.stringify(this.state.prefs)); lsSet(CUR_KEY, this.state.current || ''); Sync.schedule(); },
  flush() { lsSet(PREF_KEY, JSON.stringify(this.state.prefs)); lsSet(CUR_KEY, this.state.current || ''); return Sync.run(); },
  get ws() { return this.state.workspaces.find((w) => w.id === this.state.current) || this.state.workspaces[0]; },
  get d() { return this.ws.data; },
  get S() { return this.ws.settings; },
  get prefs() { return this.state.prefs; },
  find(c, id) { return this.d[c].find((x) => x.id === id); },
  add(c, o) { o.id = o.id || uid(); o.created = o.created || Date.now(); this.d[c].push(o); this.changed(); return o; },
  update(c, id, p) { const o = this.find(c, id); if (o) Object.assign(o, p); this.changed(); return o; },
  remove(c, id) { const a = this.d[c], i = a.findIndex((x) => x.id === id); if (i >= 0) a.splice(i, 1); this.changed(); },
  changed(silent) { freezeIssued(this.d); this._led = null; this._acc = null; this.save(); if (!silent) Bus.emit('change'); },
  peekNo(k) { const S = this.S; return `${S.prefix[k] || ''}${String(S.seq[k] || 1).padStart(4, '0')}`; },
  bumpNo(k) { this.S.seq[k] = (this.S.seq[k] || 1) + 1; },
  addWorkspace(o) { const w = makeWorkspace(o); this.state.workspaces.push(w); this.state.current = w.id; this._led = this._acc = null; this.save(); return w; },
  switchTo(id) { this.state.current = id; this._led = this._acc = null; lsSet(CUR_KEY, id); },
  ledger() { if (!this._led) { if (freezeIssued(this.d)) this.save(); this._led = buildLedger(); } return this._led; },
  accounts() { return this._acc || (this._acc = BASE_COA.concat(this.d.coa.map((a) => ({ ...a, custom: true })), this.d.banks.map((b) => ({ code: 'bank:' + b.id, name: b.name, type: 'asset', group: 'Cash & Bank' })))); },
};
/** older workspaces predate some settings — fill defaults so every page can rely on them */
function normaliseSettings(w) {
  const d = makeWorkspace({ name: w.name, currency: w.currency }).settings, s = w.settings || (w.settings = {});
  s.prefix = { ...d.prefix, ...(s.prefix || {}) }; s.seq = { ...d.seq, ...(s.seq || {}) };
  for (const k of ['customFields', 'tags']) if (!Array.isArray(s[k])) s[k] = [];
  if (!Array.isArray(s.taxes)) s.taxes = d.taxes; if (s.lockDate === undefined) s.lockDate = '';
}
const accOf = (code) => DB.accounts().find((a) => a.code === code);
const accName = (code) => (accOf(code) || { name: code }).name;
const expenseAccounts = () => DB.accounts().filter((a) => a.type === 'expense' && a.code !== '5000');

function makeWorkspace({ name, currency = 'INR', color, kind = 'business' }) {
  const w = {
    id: uid(), name, currency, kind, color: color || WS_COLORS[Math.floor(Math.random() * WS_COLORS.length)], created: Date.now(), timer: null,
    settings: {
      company: name, email: '', phone: '', address: '', taxId: '', terms: 'Net 15', customFields: [], tags: [], lockDate: '', notes: 'Thank you for your business!', taxReserve: 20, fyStart: 4,
      prefix: { invoice: 'INV-', quote: 'QT-', bill: 'BILL-', journal: 'JV-', payment: 'PAY-', salesorder: 'SO-', challan: 'DC-', creditnote: 'CN-', purchaseorder: 'PO-', vendorcredit: 'VC-', adjustment: 'ADJ-' }, seq: { invoice: 1, quote: 1, bill: 1, journal: 1, payment: 1, salesorder: 1, challan: 1, creditnote: 1, purchaseorder: 1, vendorcredit: 1, adjustment: 1 },
      taxes: [{ name: 'No Tax', rate: 0 }, { name: 'GST 5%', rate: 5 }, { name: 'GST 12%', rate: 12 }, { name: 'GST 18%', rate: 18 }, { name: 'GST 28%', rate: 28 }],
    },
    data: Object.fromEntries(COLS.map((c) => [c, []])),
  };
  w.data.banks.push({ id: uid(), name: 'Cash in Hand', type: 'cash', opening: 0, openDate: today(), created: Date.now() });
  return w;
}
