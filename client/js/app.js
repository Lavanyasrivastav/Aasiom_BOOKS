'use strict';
/* ================= App shell: router, sidebar, topbar, palette, lock, welcome ================= */
/* Zoho-style navigation: collapsible groups; third item value = hover "+" quick-create [action, dataset] */
const NAV = [
  { id: 'dashboard', icon: 'grid', label: 'Home' },
  { g: 'items', icon: 'box', label: 'Items', items: [['items', 'Items', ['new-item', {}]], ['pricelists', 'Price Lists', ['new-pl', {}]], ['adjustments', 'Inventory Adjustments', ['new-adj', {}]]] },
  { g: 'sales', icon: 'receipt', label: 'Sales', items: [['customers', 'Customers', ['new-contact', { t: 'customer' }]], ['quotes', 'Quotes', ['new-doc', { k: 'quote' }]], ['salesorders', 'Sales Orders', ['new-doc', { k: 'salesorder' }]], ['invoices', 'Invoices', ['new-doc', { k: 'invoice' }]], ['recurring-invoices', 'Recurring Invoices', ['new-rec', { k: 'invoice' }]], ['challans', 'Delivery Challans', ['new-doc', { k: 'challan' }]], ['payments', 'Payments Received', ['rec-pay', { k: 'in' }]], ['creditnotes', 'Credit Notes', ['new-doc', { k: 'creditnote' }]]] },
  { g: 'purchases', icon: 'store', label: 'Purchases', items: [['vendors', 'Vendors', ['new-contact', { t: 'vendor' }]], ['expenses', 'Expenses', ['new-expense', {}]], ['recurring-expenses', 'Recurring Expenses', ['new-rec', { k: 'expense' }]], ['purchaseorders', 'Purchase Orders', ['new-doc', { k: 'purchaseorder' }]], ['bills', 'Bills', ['new-doc', { k: 'bill' }]], ['recurring-bills', 'Recurring Bills', ['new-rec', { k: 'bill' }]], ['paymentsmade', 'Payments Made', ['rec-pay', { k: 'out' }]], ['vendorcredits', 'Vendor Credits', ['new-doc', { k: 'vendorcredit' }]]] },
  { g: 'time', icon: 'clock', label: 'Time Tracking', items: [['projects', 'Projects', ['new-project', {}]], ['timesheet', 'Timesheet', ['log-time', {}]]] },
  { id: 'banking', icon: 'bank', label: 'Banking' },
  { g: 'accountant', icon: 'book', label: 'Accountant', items: [['journals', 'Manual Journals', ['new-journal', {}]], ['accounts', 'Chart of Accounts', ['new-acc', {}]], ['locking', 'Transaction Locking']] },
  { id: 'reports', icon: 'chart', label: 'Reports' },
  { id: 'documents', icon: 'folder', label: 'Documents' },
  { sep: 'Aasiom +' },
  { id: 'insights', icon: 'sparkles', label: 'Smart Insights', tag: 'new' },
  { g: 'planning', icon: 'target', label: 'Planning', items: [['budgets', 'Budgets', ['new-budget', {}]], ['goals', 'Goals', ['new-goal', {}]]] },
  { id: 'workspaces', icon: 'folder', label: 'Workspaces' },
  { id: 'settings', icon: 'settings', label: 'Settings' },
];
const NAV_FLAT = NAV.flatMap(n => n.items ? n.items.map(i => ({ id: i[0], label: i[1], icon: n.icon, group: n.g })) : n.id ? [{ id: n.id, label: n.label, icon: n.icon }] : []);
const navOpen = new Set(JSON.parse(lsGet('aasiom_nav') || '["sales"]'));
const ALIAS = { contact: 'customers', timesheet: 'timesheet' };
let curRoute = { sec: '', args: [] };

function parseHash() { const h = location.hash.replace(/^#\/?/, ''), [p] = h.split('?'), parts = p.split('/').filter(Boolean); return { sec: parts[0] || 'dashboard', args: parts.slice(1) }; }
function applyPrefs() { const r = document.documentElement, p = DB.state ? DB.prefs : JSON.parse(lsGet(PREF_KEY) || '{}'); r.dataset.theme = p.theme || 'dark'; r.dataset.accent = p.accent || 'violet'; }

function renderSide() {
  const ws = DB.ws, over = DB.d.invoices.filter(i => docStatus(i) === 'overdue').length, sec = curRoute.sec === 'contact' ? ((DB.find('contacts', curRoute.args[0]) || {}).type === 'vendor' ? 'vendors' : 'customers') : curRoute.sec;
  $('#side').innerHTML = `<div class="brand"><div class="logo">A</div><div>Aasiom Books<small>Accounting</small></div></div>
  <div class="ws-switch" data-act="ws-menu"><div class="ws-dot" style="background:${ws.color}">${esc(initials(ws.name))}</div><div style="min-width:0"><b>${esc(ws.name)}</b><span>${ws.kind} · ${ws.currency}</span></div><span style="margin-left:auto;color:var(--muted)">${ic('chevD', 16)}</span></div>
  <nav>${NAV.map(n => {
    if (n.sep) return `<div class="nav-g">${n.sep}</div>`;
    if (!n.items) return `<div class="nav-i top ${sec === n.id ? 'on' : ''}" data-act="nav" data-to="${n.id}">${ic(n.icon, 18)}<span>${n.label}</span>${n.tag ? `<span class="tag">${n.tag}</span>` : ''}</div>`;
    const inGroup = n.items.some(i => i[0] === sec), open = navOpen.has(n.g) || inGroup;
    return `<div class="nav-grp ${open ? 'open' : ''}"><div class="nav-i top ${inGroup && !open ? 'on' : ''} ${inGroup ? 'cur' : ''}" data-act="nav-toggle" data-g="${n.g}">${ic(n.icon, 18)}<span>${n.label}</span><span class="chev">${ic('chevR', 14)}</span></div><div class="nav-sub">${n.items.map(([id, label, add]) => `<div class="nav-i sub ${sec === id ? 'on' : ''}" data-act="nav" data-to="${id}"><span>${label}</span>${id === 'invoices' && over ? `<span class="tag warn">${over}</span>` : ''}${add ? `<button class="nav-add" data-act="${add[0]}" ${Object.entries(add[1]).map(([k, v]) => `data-${k}="${v}"`).join(' ')} title="New">${ic('plus', 14)}</button>` : ''}</div>`).join('')}</div></div>`;
  }).join('')}</nav>
  <div class="side-foot"><div class="row">${avatar(DB.state.user.name, 28)}<div style="min-width:0;flex:1"><b style="display:block;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(DB.state.user.name)}</b><span style="font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block">${esc(DB.state.user.email)}</span></div><button class="icon-btn" style="width:32px;height:32px" data-act="logout" title="Sign out">${ic('out', 15)}</button></div></div>`;
}
function renderTop() {
  const t = DB.ws.timer, p = t && DB.find('projects', t.projectId);
  $('#top').innerHTML = `<button class="icon-btn menu-btn" data-act="menu">${ic('menu')}</button><div class="search-btn" data-act="palette">${ic('search', 17)}<span class="lbl">Search or jump to…</span><span class="kbd">Ctrl K</span></div><div class="top-sp"></div><div class="sync-chip ${Sync.status}" id="sync-chip" title="Changes are saved to the server automatically"><i></i><span>${SYNC_LABEL[Sync.status]}</span></div>
  ${t ? `<div class="timer-chip" data-act="timer-stop" title="Stop timer — ${esc(p ? p.name : '')}"><i></i><span id="timer-txt">00:00:00</span>${ic('stop', 14)}</div>` : ''}
  <button class="icon-btn" data-act="quick" title="Quick create">${ic('plus')}</button><button class="icon-btn" data-act="toggle-theme" title="Toggle theme">${ic(DB.prefs.theme === 'dark' ? 'sun' : 'moon')}</button>`;
  tickTimer();
}
const SYNC_LABEL = { saved: 'Saved', saving: 'Saving…', offline: 'Offline — retrying', error: 'Sync error — retrying' };
Bus.on('sync', (s) => { const c = $('#sync-chip'); if (c) { c.className = 'sync-chip ' + s; $('span', c).textContent = SYNC_LABEL[s]; } });
Bus.on('auth-expired', () => { API.token = null; toast('Session expired — signing you out', 'err'); setTimeout(() => location.reload(), 900); });
Act['nav-toggle'] = el => { const g = el.dataset.g; navOpen.has(g) ? navOpen.delete(g) : navOpen.add(g); lsSet('aasiom_nav', JSON.stringify([...navOpen])); const grp = el.closest('.nav-grp'); grp.classList.toggle('open', navOpen.has(g)); };
Act.logout = async () => { await DB.flush(); API.token = null; try { sessionStorage.removeItem('unlocked'); } catch (e) { /* ignore */ } location.reload(); };
function tickTimer() { const t = DB.ws.timer, el = $('#timer-txt'); if (!t || !el) return; const s = Math.floor((Date.now() - t.start) / 1000); el.textContent = `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`; }
setInterval(tickTimer, 1000);

let lastSig = '';
function renderView(keep) {
  const r = curRoute = parseHash(), name = ALIAS[r.sec] && !Pages[r.sec] ? ALIAS[r.sec] : r.sec, view = $('#view'), sig = r.sec + '/' + r.args.join('/');
  if (!(Object.values(DOC).some(d => d.route === r.sec) && (r.args[0] === 'new' || r.args[1] === 'edit'))) ED = null;
  if (!(['customers', 'vendors'].includes(r.sec) && (r.args[0] === 'new' || r.args[1] === 'edit'))) CE = null;
  let html; const sy = window.scrollY;
  try { html = (Pages[name] || (() => pageH('Page not found', 'That page does not exist.')))(...r.args); }
  catch (e) { console.error(e); html = `<div class="card"><h3>${ic('alert')} Something went wrong</h3><pre class="muted sm" style="white-space:pre-wrap">${esc(e.stack || e)}</pre></div>`; window.__errors = (window.__errors || []).concat(String(e.stack || e)); }
  const same = keep && sig === lastSig; lastSig = sig;
  view.classList.toggle('noanim', !!same); view.innerHTML = html;
  stagger(view); if (!same) { animateCounters(view); window.scrollTo(0, 0); Attach.pending = same ? Attach.pending : (CE || ED ? Attach.pending : []); } else window.scrollTo(0, sy);
  AfterRender.forEach(f => { try { f(); } catch (e) { console.error(e); } });
  renderSide(); document.body.classList.remove('nav-open');
}
window.addEventListener('hashchange', () => { Overlay.closeAll(); renderView(); });
Bus.on('change', () => { renderTop(); renderView(true); });
Bus.on('rerender', () => renderView(true));
Bus.on('rerender-editor', () => renderView(true));
Bus.on('shell', () => { renderSide(); renderTop(); });

/* ---------- global events ---------- */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return; const a = el.dataset.act;
  if (a === 'close') return Overlay.close();
  if (a === 'save-form') return el.closest('.ov')._save();
  if (a === 'nav') { go(el.dataset.to); return; }
  const f = Act[a]; if (f) { e.preventDefault(); f(el, e); }
});
document.addEventListener('input', e => {
  const el = e.target;
  if (el.dataset.search) { LS[el.dataset.search].q = el.value; redrawList(el.dataset.search); return; }
  if (el.dataset.b || el.dataset.l || el.dataset.tag) onEditorInput(el); else if (el.dataset.j) onJournalInput(el); else if (el.dataset.c) onContactInput(el);
});
document.addEventListener('change', e => { const el = e.target; if (el.dataset.rp) { RP[el.dataset.rp] = el.value; RP.preset = ''; renderView(true); } });
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); }
  else if (e.key === 'Escape' && Overlay.stack.length) Overlay.close();
});
Act.menu = () => document.body.classList.toggle('nav-open');
Act['toggle-theme'] = () => { DB.prefs.theme = DB.prefs.theme === 'dark' ? 'light' : 'dark'; DB.save(); applyPrefs(); renderTop(); };
Act.quick = () => modal(`<h2>Quick create</h2><div class="grid g2 mt" style="gap:10px">${[['receipt', 'Invoice', 'go', 'invoices/new'], ['file', 'Bill', 'go', 'bills/new'], ['file', 'Quote', 'go', 'quotes/new'], ['wallet', 'Expense', 'q', 'new-expense'], ['users', 'Customer', 'go', 'customers/new'], ['store', 'Vendor', 'go', 'vendors/new'], ['list', 'Sales order', 'go', 'salesorders/new'], ['repeat', 'Credit note', 'go', 'creditnotes/new'], ['coin', 'Payment', 'q', 'rec-pay'], ['clock', 'Log time', 'q', 'log-time'], ['bank', 'Bank entry', 'q', 'new-txn']].map(([i, l, t, v]) => `<div class="card hov" style="cursor:pointer;padding:14px" data-act="quick-do" data-t="${t}" data-v="${v}"><div class="row">${ic(i, 20)}<b>${l}</b></div></div>`).join('')}</div>`);
Act['quick-do'] = el => { Overlay.close(); if (el.dataset.t === 'go') go(el.dataset.v); else Act[el.dataset.v]({ dataset: {} }); };
Act.palette = () => openPalette();

/* ---------- command palette ---------- */
function openPalette() {
  const items = [];
  NAV_FLAT.forEach(n => items.push({ g: 'Go to', i: n.icon, l: n.label, k: n.id, run: () => go(n.id) }));
  [['New invoice', 'receipt', () => go('invoices/new')], ['New bill', 'file', () => go('bills/new')], ['New quote', 'file', () => go('quotes/new')], ['New sales order', 'list', () => go('salesorders/new')], ['New credit note', 'repeat', () => go('creditnotes/new')], ['New purchase order', 'store', () => go('purchaseorders/new')], ['Import customers', 'download', () => Importer.open('customers')], ['Import items', 'download', () => Importer.open('items')], ['Add expense', 'wallet', () => Act['new-expense']()], ['New customer', 'users', () => go('customers/new')], ['New vendor', 'store', () => go('vendors/new')], ['New project', 'briefcase', () => Act['new-project']()], ['Log time', 'clock', () => Act['log-time']({ dataset: {} })], ['Record payment', 'coin', () => Act['rec-pay']({ dataset: {} })], ['New workspace', 'folder', () => Act['new-ws']()], ['Toggle dark / light', 'sun', () => Act['toggle-theme']()], ['Download backup', 'download', () => Act.backup()]].forEach(([l, i, run]) => items.push({ g: 'Actions', i, l, run }));
  DB.d.contacts.forEach(c => items.push({ g: 'Contacts', i: 'users', l: c.name, k: c.type, run: () => go('contact/' + c.id) }));
  DB.d.invoices.forEach(x => items.push({ g: 'Invoices', i: 'receipt', l: `${x.number} · ${contactName(x.contactId)}`, k: money(docTotals(x).total, x.currency), run: () => go('invoices/' + x.id) }));
  DB.d.bills.forEach(x => items.push({ g: 'Bills', i: 'file', l: `${x.number} · ${contactName(x.contactId)}`, k: money(docTotals(x).total, x.currency), run: () => go('bills/' + x.id) }));
  DB.d.projects.forEach(x => items.push({ g: 'Projects', i: 'briefcase', l: x.name, run: () => go('projects/' + x.id) }));
  DB.d.items.forEach(x => items.push({ g: 'Items', i: 'box', l: x.name, run: () => go('items') }));
  DB.state.workspaces.forEach(w => items.push({ g: 'Workspaces', i: 'folder', l: 'Switch to ' + w.name, run: () => Act['switch-ws']({ dataset: { id: w.id } }) }));
  const ov = Overlay.open(`<div class="pal"><input id="pal-q" placeholder="Search pages, records, actions…" autocomplete="off"><div class="res" id="pal-r"></div></div>`); let sel = 0, shown = [];
  const draw = () => { const q = $('#pal-q').value.toLowerCase().trim(); shown = (q ? items.filter(x => x.l.toLowerCase().includes(q)).sort((a, b) => (b.l.toLowerCase().startsWith(q) ? 1 : 0) - (a.l.toLowerCase().startsWith(q) ? 1 : 0)) : items.filter(x => x.g === 'Go to' || x.g === 'Actions')).slice(0, 30); sel = Math.min(sel, Math.max(0, shown.length - 1)); let g = '', h = ''; shown.forEach((x, i) => { if (x.g !== g) { g = x.g; h += `<div class="grp">${g}</div>`; } h += `<div class="it ${i === sel ? 'on' : ''}" data-i="${i}">${ic(x.i, 17)}<span>${esc(x.l)}</span><span class="k">${esc(x.k || '')}</span></div>`; }); $('#pal-r').innerHTML = h || '<div class="empty">No matches</div>'; const on = $('.it.on', ov); on && on.scrollIntoView({ block: 'nearest' }); };
  const run = i => { const x = shown[i]; if (x) { Overlay.close(); setTimeout(x.run, 60); } };
  const inp = $('#pal-q'); inp.focus(); draw();
  inp.addEventListener('input', () => { sel = 0; draw(); });
  inp.addEventListener('keydown', e => { if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, shown.length - 1); draw(); e.preventDefault(); } else if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); draw(); e.preventDefault(); } else if (e.key === 'Enter') run(sel); });
  $('#pal-r').addEventListener('click', e => { const it = e.target.closest('.it'); if (it) run(+it.dataset.i); });
}

/* ---------- lock + welcome ---------- */
function lockScreen(done) {
  const el = document.createElement('div'); el.className = 'full'; let pin = '';
  el.innerHTML = `<div class="welcome" style="width:300px"><div class="logo">${ic('lock', 30)}</div><h2>Aasiom Books</h2><p class="muted">Enter your PIN</p><div class="pin-dots">${'<i></i>'.repeat(4)}</div><div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, '⌫'].map(k => k === '' ? '<span></span>' : `<button data-k="${k}">${k}</button>`).join('')}</div></div>`;
  document.body.appendChild(el);
  const upd = () => $$('.pin-dots i', el).forEach((d, i) => d.classList.toggle('f', i < pin.length));
  const press = k => { if (k === '⌫') pin = pin.slice(0, -1); else if (pin.length < 4) pin += k; upd(); if (pin.length === 4) { if (pin === DB.prefs.pin) { sessionStorage.setItem('unlocked', '1'); el.remove(); done(); } else { const d = $('.pin-dots', el); d.classList.add('shake'); setTimeout(() => { d.classList.remove('shake'); pin = ''; upd(); }, 420); } } };
  el.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) press(b.dataset.k); });
  document.addEventListener('keydown', function h(e) { if (!el.isConnected) return document.removeEventListener('keydown', h); if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('⌫'); });
}
function welcome(done) {
  const el = document.createElement('div'); el.className = 'full';
  el.innerHTML = `<div class="welcome"><div class="logo">A</div><h1>Aasiom Books</h1><p class="muted" style="font-size:16px;margin-top:6px">Your personal accounting suite — invoices, expenses, banking, projects &amp; reports.</p>
  <div class="card"><div class="form-g"><label class="fld s2"><span>Name your first workspace</span><input id="w-name" value="My Business" autofocus></label><label class="fld"><span>Currency</span><select id="w-cur">${opts(Object.keys(CURRENCIES), 'INR')}</select></label><label class="fld"><span>Type</span><select id="w-kind">${opts([['business', 'Business'], ['freelance', 'Freelance'], ['personal', 'Personal finance']], 'business')}</select></label></div>
  <div class="row mt"><button class="btn primary sp" id="w-demo">${ic('sparkles')} Start with sample data</button><button class="btn sp" id="w-empty">Start empty</button></div></div><p class="muted sm mt">You can create more workspaces later — one per business or project.</p></div>`;
  document.body.appendChild(el);
  const go2 = async demo => { const w = DB.addWorkspace({ name: $('#w-name', el).value.trim() || 'My Business', currency: $('#w-cur', el).value, kind: $('#w-kind', el).value, color: WS_COLORS[0] }); if (demo) seedDemo(w); await DB.flush(); el.remove(); done(); };
  $('#w-demo', el).onclick = () => go2(true); $('#w-empty', el).onclick = () => go2(false);
}

function start() {
  DB.flush(); renderTop(); curRoute = parseHash(); renderSide(); renderView();
  if (!location.hash) location.hash = '#/dashboard';
  // multi-device freshness: when you return to the tab, pull the latest server state (if nothing is unsaved)
  let last = Date.now();
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden || DB.dirty || Overlay.stack.length || ED || Date.now() - last < 30000) return; last = Date.now();
    try { await DB.reloadWorkspace(DB.ws.id); renderView(true); renderSide(); } catch (e) { /* offline: ignore */ }
  });
}
async function load() {
  try { DB.init(await API.get('/bootstrap')); }
  catch (e) {
    if (e.status === 401) { API.token = null; return authScreen(load); }
    document.body.insertAdjacentHTML('beforeend', `<div class="full"><div class="welcome"><div class="logo">!</div><h2>Cannot reach the server</h2><p class="muted">${esc(e.message)}</p><button class="btn primary mt" onclick="location.reload()">Retry</button></div></div>`); return;
  }
  applyPrefs();
  const run = () => DB.state.workspaces.length ? start() : welcome(start);
  if (DB.prefs.pin && !sessionStorage.getItem('unlocked')) lockScreen(run); else run();
}
function boot() { applyPrefs(); API.token ? load() : authScreen(load); }
document.addEventListener('DOMContentLoaded', boot);
window.addEventListener('error', e => { window.__errors = (window.__errors || []).concat(e.message + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno); });
