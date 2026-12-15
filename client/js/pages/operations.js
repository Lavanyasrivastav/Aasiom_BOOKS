'use strict';
/* ================= Pages A: dashboard, contacts, items, documents, expenses, payments, recurring ================= */
const Pages = {}, Act = {}, LS = {}, Lists = {};
const go = h => { location.hash = '#/' + h; };
const customers = () => DB.d.contacts.filter(c => c.type === 'customer');
const vendors = () => DB.d.contacts.filter(c => c.type === 'vendor');
const contactOpts = t => () => DB.d.contacts.filter(c => c.type === t).map(c => [c.id, c.name]);
const bankOpts = () => DB.d.banks.map(b => [b.id, b.name]);
const projectOpts = () => DB.d.projects.map(p => [p.id, p.name]);
const taxOpts = () => DB.S.taxes.map(t => [t.rate, t.name]);
const expOpts = () => expenseAccounts().map(a => [a.code, a.name]);
const pageH = (title, sub, right = '') => `<div class="page-h page-in"><div><h1>${title}</h1><p>${sub || ''}</p></div><div class="sp"></div>${right}</div>`;

/* ---------- generic list page engine ---------- */
function emptyStateHTML(c) {
  const e = c.emptyState, imp = e.importer;
  return `${pageH(c.title, '', '')}<div class="zempty page-in"><div class="zillu">${ic(e.icon || 'file', 54)}<i>+</i></div><h2>${e.title}</h2><p>${e.sub}</p>
    <div class="row" style="justify-content:center;gap:12px"><button class="btn primary" data-act="${c.add}" ${c.addData || ''}>${ic('plus', 16)} ${e.create}</button>${imp ? `<button class="btn" data-act="import-open" data-t="${imp}">${ic('download', 16)} Import File</button>` : ''}</div>
    ${imp && (imp === 'customers' || imp === 'vendors') ? `<div class="muted sm" style="margin:18px 0 6px">or</div><div class="row" style="justify-content:center"><span class="muted">Import from</span><button class="btn xs" data-act="import-open" data-t="${imp}" data-src="google"><span><b style="color:#4285f4">G</b>oogle Contacts</span></button><button class="btn xs" data-act="import-open" data-t="${imp}" data-src="vcf">vCard</button><button class="btn xs" data-act="import-open" data-t="${imp}">CSV</button></div>` : ''}
    <div class="zbenefits"><h4>${ic('sparkles', 16)} Key Benefits</h4><ul>${(e.benefits || []).map(b => `<li>${ic('check', 16)}${b}</li>`).join('')}</ul></div></div>`;
}
function listShell(id) {
  const c = Lists[id](), st = LS[id] = LS[id] || { q: '', tab: 'all', sort: null }, all = c.rows();
  if (c.emptyState && !all.length) return emptyStateHTML(c);
  const tabs = c.tabs ? `<div class="tabs">${c.tabs.map(t => `<div class="tab ${st.tab === t[0] ? 'on' : ''}" data-act="tab" data-l="${id}" data-k="${t[0]}">${t[1]}<span class="n">${t[0] === 'all' ? all.length : all.filter(t[2]).length}</span></div>`).join('')}</div>` : '';
  return `${pageH(c.title, c.sub, `${c.actions || ''}${c.addLabel ? `<button class="btn primary" data-act="${c.add}" ${c.addData || ''}>${ic('plus')} ${c.addLabel}</button>` : ''}`)}${c.top || ''}<div class="card page-in"><div class="toolbar">${tabs}<div class="sp"></div><div class="searchbox">${ic('search', 16)}<input class="inp" data-search="${id}" placeholder="Search…" value="${esc(st.q)}"></div><button class="btn sm" data-act="export-list" data-l="${id}">${ic('download', 15)} CSV</button></div><div id="tbl">${listBody(id)}</div></div>`;
}
function listRows(id) {
  const c = Lists[id](), st = LS[id]; let rows = c.rows();
  if (st.tab !== 'all' && c.tabs) { const t = c.tabs.find(t => t[0] === st.tab); if (t) rows = rows.filter(t[2]); }
  if (st.q) { const q = st.q.toLowerCase(); rows = rows.filter(r => c.search(r).toLowerCase().includes(q)); }
  if (st.sort) { const col = c.cols.find(x => x.sort === st.sort.k); if (col) rows = [...rows].sort((a, b) => { const x = col.v(a), y = col.v(b); return (x > y ? 1 : x < y ? -1 : 0) * st.sort.dir; }); }
  return rows;
}
function listBody(id) {
  const c = Lists[id](), rows = listRows(id);
  const foot = c.foot ? c.foot(rows) : '';
  return table(c.cols, rows, { empty: c.empty, icon: c.icon, onclick: c.onrow, foot });
}
const redrawList = id => { const t = $('#tbl'); if (t) { t.innerHTML = listBody(id); } };
const rowBtns = (edit, col, id) => `<div class="row" style="justify-content:flex-end"><button class="btn xs ghost" data-act="${edit}" data-id="${id}" title="Edit">${ic('edit', 14)}</button><button class="btn xs ghost danger" data-act="del" data-c="${col}" data-id="${id}" title="Delete">${ic('trash', 14)}</button></div>`;
Act.tab = el => { LS[el.dataset.l].tab = el.dataset.k; Bus.emit('rerender'); };
Act.sort = el => { const id = LS.cur, st = LS[id], k = el.dataset.k; st.sort = st.sort && st.sort.k === k ? { k, dir: -st.sort.dir } : { k, dir: 1 }; redrawList(id); };
Act['export-list'] = el => { const id = el.dataset.l, c = Lists[id](), rows = listRows(id); download(`${id}-${today()}.csv`, toCSV([c.cols.filter(x => x.v).map(x => x.h), ...rows.map(r => c.cols.filter(x => x.v).map(x => x.v(r)))]), 'text/csv'); toast('CSV exported'); };
Act.del = async el => { const { c, id } = el.dataset; const rec0 = DB.find(c, id); if (rec0 && rec0.date && ['payments', 'expenses', 'adjustments', 'txns', 'journals'].includes(c) && isLocked(rec0.date)) return lockWarn(); if (c === 'banks' && DB.d.banks.length <= 1) return toast('Keep at least one bank / cash account', 'err'); if (await confirmDlg('This will permanently delete the record.')) { DB.remove(c, id); toast('Deleted'); } };
function listPage(id) { LS.cur = id; return listShell(id); }

/* ---------- DASHBOARD ---------- */
Pages.dashboard = () => {
  const m = monthly(12), cur = m[11], prev = m[10], bs = balanceSheet(), ar = aging('invoice'), ap = aging('bill'), S = DB.S;
  const hr = new Date().getHours(), greet = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  const delta = (a, b) => { if (!b) return ''; const p = (a - b) / Math.abs(b) * 100; return `<span class="delta ${p >= 0 ? 'up' : 'dn'}">${ic(p >= 0 ? 'up' : 'down', 12)}${Math.abs(p).toFixed(0)}%</span>`; };
  const from3 = addMonths(today(), -3), pl = profitLoss(from3, today()), exps = [...pl.exp].sort((a, b) => b.amt - a.amt).filter(x => x.amt > 0);
  const top = exps.slice(0, 5), other = sum(exps.slice(5), x => x.amt), colors = ['--c1', '--c2', '--c3', '--c4', '--c5', '--c6'];
  const dn = top.map((x, i) => ({ label: x.name, value: x.amt, color: `var(${colors[i]})` })); if (other > 0) dn.push({ label: 'Others', value: other, color: 'var(--faint)' });
  const overdue = ar.rows.filter(r => r.od > 0), nextDue = [...ar.rows.map(r => ({ ...r, k: 'in' })), ...ap.rows.map(r => ({ ...r, k: 'out' }))].sort((a, b) => (a.doc.due || '') > (b.doc.due || '') ? 1 : -1).slice(0, 6);
  const byCust = {}; for (const i of DB.d.invoices) if (i.status !== 'draft' && i.status !== 'void' && i.date >= today().slice(0, 4) + '-01-01') byCust[i.contactId] = (byCust[i.contactId] || 0) + docTotals(i).total * (i.rate || 1);
  const tc = Object.entries(byCust).sort((a, b) => b[1] - a[1]).slice(0, 5), tmax = tc[0] ? tc[0][1] : 1;
  const acts = [...DB.d.invoices.filter(i => i.status !== 'draft').map(i => ({ d: i.date, c: i.created, t: `Invoice ${i.number} • ${contactName(i.contactId)}`, a: docTotals(i).total, k: 'in', i: 'receipt', cur: i.currency, to: 'invoices/' + i.id })),
  ...DB.d.payments.map(p => { const doc = DB.find(p.kind === 'in' ? 'invoices' : 'bills', p.docId); return { d: p.date, c: p.created, t: `${p.kind === 'in' ? 'Payment received' : 'Paid bill'} • ${doc ? contactName(doc.contactId) : ''}`, a: p.amount, k: p.kind === 'in' ? 'in' : 'out', i: p.kind === 'in' ? 'inn' : 'out', cur: doc && doc.currency, to: doc ? (p.kind === 'in' ? 'invoices/' : 'bills/') + doc.id : 'payments' }; }),
  ...DB.d.expenses.map(e => ({ d: e.date, c: e.created, t: `${accName(e.category)}${e.note ? ' • ' + e.note : ''}`, a: e.amount * (1 + (e.taxRate || 0) / 100), k: 'out', i: 'wallet', to: 'expenses' }))].sort((a, b) => (b.d + (b.c || 0)).localeCompare(a.d + (a.c || 0))).slice(0, 7);
  const goals = DB.d.goals.slice(0, 3), projs = DB.d.projects.filter(p => p.status === 'active').slice(0, 3);
  const fresh = !DB.d.invoices.length && !DB.d.expenses.length;
  return `<div class="hero page-in"><h1>${greet} 👋</h1><p>Here's how <b>${esc(S.company)}</b> is doing today — ${fmtDate(today())}.</p><div class="quick"><button class="btn" data-act="go" data-to="invoices/new">${ic('receipt')} New invoice</button><button class="btn" data-act="go" data-to="expenses" data-then="new-expense">${ic('wallet')} Add expense</button><button class="btn" data-act="go" data-to="bills/new">${ic('file')} Enter bill</button><button class="btn" data-act="go" data-to="projects">${ic('briefcase')} Projects</button><button class="btn" data-act="palette">${ic('cmd')} Quick search</button></div></div>
  ${fresh ? `<div class="card page-in" style="margin-bottom:18px"><h3>${ic('sparkles')} Get started</h3><p class="muted">Add a customer, create your first invoice, or record an expense. Everything updates here instantly. You can also load sample data from Settings → Data.</p></div>` : ''}
  <div class="grid g4 stagger">
    ${kpi('Cash & Bank', cashBalance(), { icon: 'bank', color: 'var(--c2)', sub: `${DB.d.banks.length} account${DB.d.banks.length > 1 ? 's' : ''}` })}
    ${kpi('Receivables', ar.total, { icon: 'inn', color: 'var(--c3)', sub: overdue.length ? `<span class="bad">${money(sum(overdue, r => r.bal))} overdue</span>` : 'All on time' })}
    ${kpi('Payables', ap.total, { icon: 'out', color: 'var(--c4)', sub: `${ap.rows.length} open bill${ap.rows.length === 1 ? '' : 's'}` })}
    ${kpi('Net profit (month)', cur.net, { icon: 'up', color: cur.net >= 0 ? 'var(--c1)' : 'var(--c5)', sub: `${delta(cur.net, prev.net)} vs last month` })}
  </div>
  <div class="grid g21 mt stagger"><div class="card"><h3>${ic('chart')} Income vs Expense <span class="sp"></span><span class="badge info">Last 12 months</span></h3>${barChart(m.map(x => monthLabel(x.key)), [{ name: 'Income', color: 'var(--c3)', data: m.map(x => Math.max(0, x.income)) }, { name: 'Expense', color: 'var(--c5)', data: m.map(x => Math.max(0, x.expense)) }])}<div class="row" style="justify-content:center;gap:22px;margin-top:6px"><span class="sm"><span class="good">●</span> Income</span><span class="sm"><span class="bad">●</span> Expense</span></div></div>
  <div class="card"><h3>${ic('target')} Where money goes <span class="sp"></span><span class="sm muted">90 days</span></h3>${dn.length ? `<div class="row wrap" style="justify-content:center;gap:18px"><div style="width:170px">${donut(dn, compact(pl.expense + pl.cost))}</div><div class="legend" style="flex:1;min-width:150px">${dn.map(d => `<div><i style="background:${d.color}"></i>${esc(d.label)}<b>${compact(d.value)}</b></div>`).join('')}</div></div>` : `<div class="empty">No expenses yet</div>`}</div></div>
  <div class="grid g3 mt stagger">
    <div class="card"><h3>${ic('clock')} Receivable aging</h3>${[['current', 'Current'], ['d1', '1–15 days'], ['d2', '16–30 days'], ['d3', '31–45 days'], ['d4', '45+ days']].map(([k, l]) => `<div style="margin-bottom:12px"><div class="row sm"><span>${l}</span><span class="sp"></span><b class="num">${money(ar.B[k])}</b></div><div class="progress ${k !== 'current' && ar.B[k] ? 'bad' : ''}"><i style="width:${ar.total ? Math.max(ar.B[k] / ar.total * 100, ar.B[k] ? 3 : 0) : 0}%"></i></div></div>`).join('')}</div>
    <div class="card"><h3>${ic('calendar')} Upcoming &amp; overdue</h3>${nextDue.length ? `<div class="list">${nextDue.map(r => `<div style="cursor:pointer" data-act="go" data-to="${r.k === 'in' ? 'invoices' : 'bills'}/${r.doc.id}"><div class="ico ${r.od > 0 ? 'bad' : 'info'}" style="width:34px;height:34px;border-radius:10px;display:grid;place-items:center">${ic(r.k === 'in' ? 'inn' : 'out', 16)}</div><div><div class="t">${esc(contactName(r.doc.contactId))}</div><div class="s">${r.doc.number} · ${r.od > 0 ? `<span class="bad">${r.od}d overdue</span>` : 'due ' + fmtDate(r.doc.due)}</div></div><div class="sp"></div><b class="num ${r.k === 'in' ? 'good' : ''}">${money(r.bal)}</b></div>`).join('')}</div>` : '<div class="empty">Nothing due 🎉</div>'}</div>
    <div class="card"><h3>${ic('users')} Top customers <span class="sp"></span><span class="sm muted">this year</span></h3>${tc.length ? tc.map(([id, v]) => `<div style="margin-bottom:13px"><div class="row sm">${avatar(contactName(id), 26)}<span>${esc(contactName(id))}</span><span class="sp"></span><b class="num">${compact(v)}</b></div><div class="progress" style="margin-top:6px"><i style="width:${v / tmax * 100}%"></i></div></div>`).join('') : '<div class="empty">No sales yet</div>'}</div>
  </div>
  <div class="grid g3 mt stagger">
    <div class="card"><h3>${ic('zap')} Recent activity</h3>${acts.length ? `<div class="list">${acts.map(a => `<div style="cursor:pointer" data-act="go" data-to="${a.to}"><div class="ico ${a.k === 'in' ? 'good' : 'bad'}" style="width:34px;height:34px;border-radius:10px;display:grid;place-items:center">${ic(a.i, 16)}</div><div><div class="t" style="max-width:210px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(a.t)}</div><div class="s">${fmtDate(a.d)}</div></div><div class="sp"></div><b class="num ${a.k === 'in' ? 'good' : 'bad'}">${a.k === 'in' ? '+' : '−'}${money(a.a, a.cur)}</b></div>`).join('')}</div>` : '<div class="empty">No activity yet</div>'}</div>
    <div class="card"><h3>${ic('flag')} Goals <span class="sp"></span><button class="btn xs" data-act="go" data-to="goals">View all</button></h3>${goals.length ? goals.map(g => { const p = Math.min(100, g.saved / g.target * 100); return `<div style="margin-bottom:14px"><div class="row sm"><b>${esc(g.name)}</b><span class="sp"></span><span class="muted">${pct(p, 0)}</span></div><div class="progress" style="margin:6px 0"><i style="width:${p}%"></i></div><div class="sm muted">${money(g.saved)} of ${money(g.target)}</div></div>`; }).join('') : '<div class="empty">Set a savings goal</div>'}</div>
    <div class="card"><h3>${ic('briefcase')} Active projects <span class="sp"></span><button class="btn xs" data-act="go" data-to="projects">View all</button></h3>${projs.length ? projs.map(p => { const st = projStats(p); return `<div style="margin-bottom:14px;cursor:pointer" data-act="go" data-to="projects/${p.id}"><div class="row sm"><b>${esc(p.name)}</b><span class="sp"></span><b class="${st.profit >= 0 ? 'good' : 'bad'} num">${compact(st.profit)}</b></div><div class="sm muted">${esc(contactName(p.customerId))} · ${st.hours.toFixed(1)}h logged</div><div class="progress ${st.budgetPct > 90 ? 'bad' : ''}" style="margin-top:6px"><i style="width:${Math.min(100, st.budgetPct)}%"></i></div></div>`; }).join('') : '<div class="empty">No active projects</div>'}</div>
  </div>
  ${S.taxReserve ? `<div class="card mt page-in row wrap"><span class="ico good" style="width:42px;height:42px;border-radius:12px;display:grid;place-items:center">${ic('shield', 20)}</span><div><b>Tax reserve suggestion</b><div class="muted sm">Set aside ${S.taxReserve}% of YTD profit for income tax, plus GST/VAT you owe.</div></div><div class="sp"></div><div class="right"><div class="b num" style="font-size:20px">${money(Math.max(0, profitLoss(today().slice(0, 4) + '-01-01', today()).net) * S.taxReserve / 100)}</div><div class="sm muted">GST/VAT payable: ${money(bs.Li.filter(x => x.code === '2100').reduce((s, x) => s + x.amt, 0))}</div></div></div>` : ''}`;
};
Act.go = el => { go(el.dataset.to); if (el.dataset.then) setTimeout(() => Act[el.dataset.then] && Act[el.dataset.then](el), 350); };

/* ---------- ITEMS ---------- */
const itemFields = [{ k: 'name', label: 'Item name', req: 1, span: 2 }, { k: 'type', label: 'Type', type: 'select', opts: [['service', 'Service'], ['goods', 'Goods (tracks inventory)']] }, { k: 'sku', label: 'SKU / Code' }, { k: 'rate', label: 'Selling price', type: 'money', def: 0 }, { k: 'cost', label: 'Purchase cost', type: 'money', def: 0 }, { k: 'tax', label: 'Default tax', type: 'select', opts: taxOpts, def: 0 }, { k: 'unit', label: 'Unit', def: 'pcs' }, { k: 'opening', label: 'Opening stock (goods)', type: 'number', def: 0 }, { k: 'reorder', label: 'Reorder level', type: 'number', def: 0 }, { k: 'desc', label: 'Description', type: 'textarea', span: 2 }];
Lists.items = () => ({
  title: 'Items & Inventory', sub: 'Products and services you sell or buy', icon: 'box', add: 'new-item', addLabel: 'New item', rows: () => DB.d.items, onrow: 'edit-item', search: i => [i.name, i.sku, i.desc].join(' '), empty: 'No items yet',
  tabs: [['all', 'All'], ['goods', 'Goods', i => i.type === 'goods'], ['service', 'Services', i => i.type === 'service'], ['low', 'Low stock', i => i.type === 'goods' && stockOf(i) <= (i.reorder || 0)]],
  top: `<div class="grid g3 stagger" style="margin-bottom:18px">${kpi('Inventory value', sum(DB.d.items.filter(i => i.type === 'goods'), i => Math.max(0, stockOf(i)) * (i.cost || 0)), { icon: 'box', color: 'var(--c2)' })}${kpi('Items', DB.d.items.length, { icon: 'list', fmt: 'int', sub: `${DB.d.items.filter(i => i.type === 'goods').length} goods · ${DB.d.items.filter(i => i.type === 'service').length} services` })}${kpi('Low stock', DB.d.items.filter(i => i.type === 'goods' && stockOf(i) <= (i.reorder || 0)).length, { icon: 'alert', fmt: 'int', color: 'var(--c5)', sub: 'at or below reorder level' })}</div>`,
  cols: [{ h: 'Item', sort: 'Item', v: i => i.name, f: i => `<div class="b">${esc(i.name)}</div><div class="sm muted">${esc(i.sku || '')}</div>` }, { h: 'Type', v: i => i.type, f: i => badge(i.type === 'goods' ? 'info' : 'draft', i.type) }, { h: 'Price', r: 1, sort: 'Price', v: i => i.rate, f: i => money(i.rate) }, { h: 'Cost', r: 1, v: i => i.cost, f: i => money(i.cost) },
  { h: 'Stock', r: 1, v: i => i.type === 'goods' ? stockOf(i) : '', f: i => { if (i.type !== 'goods') return '<span class="muted">—</span>'; const s = stockOf(i); return `<b class="${s <= (i.reorder || 0) ? 'bad' : ''}">${s} ${esc(i.unit || '')}</b>`; } }, { h: '', f: i => rowBtns('edit-item', 'items', i.id) }],
});
Pages.items = () => listPage('items');
Act['new-item'] = () => formDrawer({ title: 'New item', fields: itemFields, onSave: v => { DB.add('items', v); toast('Item added'); } });
Act['edit-item'] = el => { const i = DB.find('items', el.dataset.id); formDrawer({ title: 'Edit item', fields: itemFields, values: i, onSave: v => { DB.update('items', i.id, v); toast('Saved'); } }); };

/* ---------- EXPENSES ---------- */
const expFields = () => [{ k: 'date', label: 'Date', type: 'date', def: today(), req: 1 }, { k: 'amount', label: 'Amount (before tax)', type: 'money', req: 1 }, { k: 'category', label: 'Category', type: 'select', opts: expOpts, def: '6990' }, { k: 'taxRate', label: 'Tax', type: 'select', opts: taxOpts, def: 0 }, { k: 'bank', label: 'Paid from', type: 'select', opts: bankOpts }, { k: 'contactId', label: 'Vendor', type: 'select', opts: contactOpts('vendor'), blank: 1 }, { k: 'projectId', label: 'Project', type: 'select', opts: projectOpts, blank: 1 }, { k: 'billable', label: 'Billable to customer', type: 'check' }, { k: 'note', label: 'Notes', type: 'textarea', span: 2 }];
const expTotal = e => (+e.amount || 0) * (1 + (+e.taxRate || 0) / 100);
Lists.expenses = () => ({
  title: 'Expenses', sub: 'Everything you spend — categorised and tracked', icon: 'wallet', add: 'new-expense', addLabel: 'Add expense', rows: () => [...DB.d.expenses].sort((a, b) => b.date.localeCompare(a.date)), onrow: 'edit-expense', search: e => [e.note, accName(e.category), contactName(e.contactId)].join(' '), empty: 'No expenses recorded',
  tabs: [['all', 'All'], ['month', 'This month', e => monthKey(e.date) === monthKey(today())], ['bill', 'Billable', e => e.billable], ['rec', 'Recurring', e => e.fromRecurring]],
  cols: [{ h: 'Date', sort: 'Date', v: e => e.date, f: e => fmtDate(e.date) }, { h: 'Category', sort: 'Category', v: e => accName(e.category), f: e => `<b>${esc(accName(e.category))}</b>${e.billable ? ' ' + badge('info', 'billable') : ''}` }, { h: 'Vendor', v: e => contactName(e.contactId), f: e => esc(contactName(e.contactId)) }, { h: 'Project', v: e => (DB.find('projects', e.projectId) || {}).name || '', f: e => esc((DB.find('projects', e.projectId) || {}).name || '—') }, { h: 'Paid from', v: e => (DB.find('banks', e.bank) || {}).name, f: e => esc((DB.find('banks', e.bank) || {}).name || '—') }, { h: 'Note', v: e => e.note || '', f: e => `<span class="muted">${esc(e.note || '')}</span>` }, { h: 'Amount', r: 1, sort: 'Amount', v: expTotal, f: e => `<b>${money(expTotal(e))}</b>` }, { h: '', f: e => rowBtns('edit-expense', 'expenses', e.id) }],
  foot: rows => `<tr><td colspan="6">Total</td><td class="r num">${money(sum(rows, expTotal))}</td><td></td></tr>`,
});
Pages.expenses = () => listPage('expenses');
Act['new-expense'] = () => formDrawer({ title: 'Add expense', fields: expFields(), values: { bank: DB.d.banks[0] && DB.d.banks[0].id }, onSave: v => { if (isLocked(v.date)) return lockWarn() && false; DB.add('expenses', v); toast('Expense saved'); } });
Act['edit-expense'] = el => { const e = DB.find('expenses', el.dataset.id); formDrawer({ title: 'Edit expense', fields: expFields(), values: e, onSave: v => { DB.update('expenses', e.id, v); toast('Saved'); } }); };

/* ---------- PAYMENTS ---------- */
function payDrawer(docId, kindHint) {
  const kindOf = docId ? (DB.find('invoices', docId) ? 'in' : 'out') : (kindHint || 'in');
  const openDocs = k => (k === 'in' ? DB.d.invoices : DB.d.bills).filter(x => x.status !== 'draft' && x.status !== 'void' && balanceOf(x) > .005);
  const docOpts = k => openDocs(k).map(x => [x.id, `${x.number} — ${contactName(x.contactId)} (${money(balanceOf(x), x.currency)})`]);
  const sel = docId || (openDocs(kindOf)[0] || {}).id, doc = sel && (DB.find('invoices', sel) || DB.find('bills', sel));
  if (!sel) return toast(`No open ${kindOf === 'in' ? 'invoices' : 'bills'} to pay`, 'err');
  const fields = [{ k: 'kind', label: 'Type', type: 'select', opts: [['in', 'Payment received (invoice)'], ['out', 'Payment made (bill)']], def: kindOf }, { k: 'docId', label: 'Document', type: 'select', opts: () => docOpts(kindOf), def: sel, span: 2 }, { k: 'amount', label: 'Amount', type: 'money', req: 1, def: doc ? balanceOf(doc) : 0 }, { k: 'date', label: 'Payment date', type: 'date', def: today() }, { k: 'rate', label: 'Exchange rate on receipt (blank = document rate)', def: '' }, { k: 'bank', label: kindOf === 'in' ? 'Deposit to' : 'Paid from', type: 'select', opts: bankOpts }, { k: 'mode', label: 'Mode', type: 'select', opts: ['Bank Transfer', 'UPI', 'Cash', 'Cheque', 'Card', 'Other'] }, { k: 'ref', label: 'Reference #', span: 2 }];
  const ov = formDrawer({ title: kindOf === 'in' ? 'Record payment received' : 'Record bill payment', fields, saveLabel: 'Save payment', onSave: v => {
    const d = DB.find('invoices', v.docId) || DB.find('bills', v.docId); if (!d) return toast('Pick a document', 'err') && false; const before = balanceOf(d);
    if (v.amount <= 0) return toast('Amount must be positive', 'err') && false;
    DB.add('payments', { ...v, kind: DB.find('invoices', v.docId) ? 'in' : 'out' });
    toast('Payment recorded'); if (v.amount >= before - .005) { confetti(); }
  } });
  const k = $('[name=kind]', ov), dd = $('[name=docId]', ov);
  k.onchange = () => { dd.innerHTML = opts(docOpts(k.value)); dd.onchange(); };
  dd.onchange = () => { const x = DB.find('invoices', dd.value) || DB.find('bills', dd.value); if (x) $('[name=amount]', ov).value = balanceOf(x); };
}
Act['rec-pay'] = el => payDrawer(null, el.dataset.k);
