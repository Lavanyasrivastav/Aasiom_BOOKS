'use strict';
/* ================= UI toolkit: icons, overlays, forms, charts, effects ================= */
const ICONS = {
  plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M18 6L6 18M6 6l12 12"/>', check: '<path d="M20 6L9 17l-5-5"/>', search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/>', edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
  users: '<path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8"/>',
  file: '<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
  repeat: '<path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 014-4h14M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 01-4 4H3"/>',
  wallet: '<path d="M20 12V8H6a2 2 0 010-4h12v4"/><path d="M4 6v12a2 2 0 002 2h14v-4"/><path d="M18 12a2 2 0 000 4h4v-4z"/>',
  box: '<path d="M21 16V8a2 2 0 00-1-1.7l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.7l7 4a2 2 0 002 0l7-4a2 2 0 001-1.7z"/><path d="M3.3 7L12 12l8.7-5M12 22V12"/>',
  bank: '<path d="M3 21h18M5 21V10M19 21V10M9 21V10M15 21V10M2 10l10-7 10 7z"/>', briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v16"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>', book: '<path d="M4 19.5A2.5 2.5 0 016.5 17H20V2H6.5A2.5 2.5 0 004 4.5z"/><path d="M4 19.5A2.5 2.5 0 006.5 22H20v-5"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>', target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1zM4 22v-7"/>', chart: '<path d="M18 20V10M12 20V4M6 20v-6"/>',
  settings: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  sun: '<circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4"/>', moon: '<path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/>',
  download: '<path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3"/>', upload: '<path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  printer: '<path d="M6 9V2h12v7M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2"/><path d="M6 14h12v8H6z"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>', send: '<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/>',
  play: '<path d="M5 3l14 9-14 9z"/>', stop: '<rect x="5" y="5" width="14" height="14" rx="2"/>', chevR: '<path d="M9 18l6-6-6-6"/>', chevD: '<path d="M6 9l6 6 6-6"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0110 0v4"/>', up: '<path d="M23 6l-9.5 9.5-5-5L1 18"/><path d="M17 6h6v6"/>', down: '<path d="M23 18l-9.5-9.5-5 5L1 6"/><path d="M17 18h6v-6"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>', sparkles: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/>',
  receipt: '<path d="M4 2v20l3-2 2 2 3-2 3 2 2-2 3 2V2l-3 2-2-2-3 2-3-2-2 2z"/><path d="M8 8h8M8 12h8"/>', inn: '<path d="M17 7L7 17M17 17H7V7"/>', out: '<path d="M7 17L17 7M7 7h10v10"/>',
  store: '<path d="M3 9l1-5h16l1 5M3 9v11h18V9M3 9a3 3 0 006 0 3 3 0 006 0 3 3 0 006 0"/>', folder: '<path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z"/>',
  menu: '<path d="M3 12h18M3 6h18M3 18h18"/>', alert: '<path d="M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0zM12 9v4M12 17h.01"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>', zap: '<path d="M13 2L3 14h9l-1 8 10-12h-9z"/>', mail: '<path d="M4 4h16a2 2 0 012 2v12a2 2 0 01-2 2H4a2 2 0 01-2-2V6a2 2 0 012-2z"/><path d="M22 6l-10 7L2 6"/>',
  refresh: '<path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.5 9a9 9 0 0114.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0020.5 15"/>', cmd: '<path d="M18 3a3 3 0 00-3 3v12a3 3 0 003 3 3 3 0 003-3 3 3 0 00-3-3H6a3 3 0 00-3 3 3 3 0 003 3 3 3 0 003-3V6a3 3 0 00-3-3 3 3 0 00-3 3 3 3 0 003 3h12a3 3 0 003-3 3 3 0 00-3-3z"/>',
  coin: '<circle cx="12" cy="12" r="10"/><path d="M15 9.5a3 3 0 00-3-1.5c-1.7 0-3 .8-3 2s1.3 1.6 3 2 3 .8 3 2-1.3 2-3 2a3 3 0 01-3-1.5M12 6v2M12 16v2"/>',
};
const ic = (n, s = 18) => `<svg class="ic" viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[n] || ''}</svg>`;

/* ---------- toast ---------- */
function toast(msg, type = 'ok') {
  const t = document.createElement('div'); t.className = 'toast ' + type; t.innerHTML = `${ic(type === 'err' ? 'alert' : 'check')}<span>${esc(msg)}</span>`;
  $('#toasts').appendChild(t); setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 350); }, 3200);
}
Bus.on('toast', toast);

/* ---------- drawer / modal ---------- */
const Overlay = {
  stack: [],
  open(html, cls, onClose) {
    const ov = document.createElement('div'); ov.className = 'ov'; ov.innerHTML = html;
    ov.addEventListener('mousedown', e => { if (e.target === ov) Overlay.close(); });
    $('#overlays').appendChild(ov); this.stack.push({ ov, onClose }); return ov;
  },
  close() { const t = this.stack.pop(); if (!t) return; t.ov.style.opacity = 0; t.ov.style.transition = 'opacity .2s'; setTimeout(() => t.ov.remove(), 180); t.onClose && t.onClose(); },
  closeAll() { while (this.stack.length) this.close(); },
};
function drawer(title, body, { foot = '', wide = false } = {}) {
  return Overlay.open(`<div class="drawer ${wide ? 'wide' : ''}"><div class="dr-h"><h2>${title}</h2><button class="icon-btn" data-act="close">${ic('x')}</button></div><div class="dr-b">${body}</div>${foot ? `<div class="dr-f">${foot}</div>` : ''}</div>`);
}
function modal(html, big) { return Overlay.open(`<div class="modal ${big ? 'big' : ''}">${html}</div>`); }
function confirmDlg(msg, okLabel = 'Delete') {
  return new Promise(res => {
    let done = false; const fin = v => { if (!done) { done = true; res(v); } };
    const ov = Overlay.open(`<div class="modal"><h2>Are you sure?</h2><p class="muted">${esc(msg)}</p><div class="row end"><button class="btn" data-x="0">Cancel</button><button class="btn danger" data-x="1">${esc(okLabel)}</button></div></div>`, '', () => fin(false));
    ov.addEventListener('click', e => { const b = e.target.closest('[data-x]'); if (b) { fin(b.dataset.x === '1'); Overlay.close(); } });
  });
}
function promptDlg(title, label, val = '') {
  return new Promise(res => {
    let done = false; const fin = v => { if (!done) { done = true; res(v); } };
    const ov = Overlay.open(`<div class="modal"><h2>${esc(title)}</h2><label class="fld mt"><span>${esc(label)}</span><input id="pd" value="${esc(val)}"></label><div class="row end"><button class="btn" data-x="0">Cancel</button><button class="btn primary" data-x="1">OK</button></div></div>`, '', () => fin(null));
    const inp = $('#pd', ov); setTimeout(() => inp.focus(), 50);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { fin(inp.value); Overlay.close(); } });
    ov.addEventListener('click', e => { const b = e.target.closest('[data-x]'); if (b) { fin(b.dataset.x === '1' ? inp.value : null); Overlay.close(); } });
  });
}

/* ---------- form builder ---------- */
function opts(o, v) { return (typeof o === 'function' ? o() : o).map(x => { const [k, l] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(k)}" ${String(k) === String(v) ? 'selected' : ''}>${esc(l)}</option>`; }).join(''); }
function fld(f, v) {
  const val = v ?? f.def ?? '', cls = f.span ? 's' + f.span : '';
  if (f.type === 'check') return `<label class="fld chk ${cls}"><input type="checkbox" name="${f.k}" ${val ? 'checked' : ''}><span>${f.label}</span></label>`;
  let inp;
  if (f.type === 'select') inp = `<select name="${f.k}">${f.blank ? '<option value="">— none —</option>' : ''}${opts(f.opts, val)}</select>`;
  else if (f.type === 'textarea') inp = `<textarea name="${f.k}" placeholder="${esc(f.ph || '')}">${esc(val)}</textarea>`;
  else inp = `<input name="${f.k}" type="${f.type === 'money' ? 'number' : f.type || 'text'}" ${f.type === 'money' || f.type === 'number' ? `step="${f.step || 'any'}"` : ''} value="${esc(val)}" placeholder="${esc(f.ph || '')}" ${f.req ? 'required' : ''}>`;
  return `<label class="fld ${cls}"><span>${f.label}${f.req ? ' *' : ''}</span>${inp}</label>`;
}
const formHTML = (fields, v = {}) => `<form class="form-g" onsubmit="return false">${fields.map(f => fld(f, v[f.k])).join('')}</form>`;
function readForm(root, fields) {
  const o = {}, bad = [];
  for (const f of fields) {
    const el = $(`[name="${f.k}"]`, root); if (!el) continue;
    let v = f.type === 'check' ? el.checked : el.value;
    if ((f.type === 'number' || f.type === 'money') && v !== '') v = +v;
    if (f.req && (v === '' || v == null)) bad.push(f.label);
    o[f.k] = v;
  }
  if (bad.length) { toast(`Please fill: ${bad.join(', ')}`, 'err'); return null; }
  return o;
}
/* opens a drawer form; onSave(values) returns false to keep open */
function formDrawer({ title, fields, values = {}, onSave, saveLabel = 'Save', wide, extra = '', foot = '' }) {
  const ov = drawer(title, formHTML(fields, values) + extra, { wide, foot: `${foot}<button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="save-form">${saveLabel}</button>` });
  ov._save = () => { const v = readForm(ov, fields); if (!v) return; if (onSave(v, ov) !== false) Overlay.close(); };
  setTimeout(() => { const i = $('input:not([type=checkbox]),select', ov); i && i.focus(); }, 380);
  return ov;
}

/* ---------- tables ---------- */
function table(cols, rows, { empty = 'Nothing here yet', icon = 'file', foot = '', onclick = '' } = {}) {
  if (!rows.length) return `<div class="empty"><div class="big">${ic(icon, 34)}</div><h3>${empty}</h3><p>Records you add will show up here.</p></div>`;
  return `<div class="tbl-wrap"><table class="tbl"><thead><tr>${cols.map(c => `<th class="${c.r ? 'r' : ''} ${c.sort ? 'sortable' : ''}" ${c.sort ? `data-act="sort" data-k="${c.sort}"` : ''}>${c.h}</th>`).join('')}</tr></thead><tbody>${rows.map((r, i) => `<tr class="${onclick ? 'click' : ''}" style="--i:${Math.min(i, 30)}" ${onclick ? `data-act="${onclick}" data-id="${r.id}"` : ''}>${cols.map(c => `<td class="${c.r ? 'r num' : ''}">${c.f(r)}</td>`).join('')}</tr>`).join('')}</tbody>${foot ? `<tfoot>${foot}</tfoot>` : ''}</table></div>`;
}
const badge = (s, label) => `<span class="badge ${s}">${esc(label || s)}</span>`;
const avatar = (name, s = 34) => `<div class="avatar" style="background:${hue(name)};width:${s}px;height:${s}px">${esc(initials(name))}</div>`;
const kpi = (label, value, { sub = '', icon = 'coin', color = 'var(--accent)', fmt = 'money', raw } = {}) => `<div class="card kpi hov" style="--k:${color}"><div class="lbl"><span class="ico">${ic(icon, 16)}</span>${label}</div><div class="val"><span data-count="${raw ?? value}" data-fmt="${fmt}">${fmt === 'money' ? money(value) : value}</span></div><div class="sub">${sub}</div></div>`;

/* ---------- charts (hand-rolled SVG) ---------- */
const niceMax = v => { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; };
function barChart(labels, series, { h = 250 } = {}) {
  const W = 720, H = h, L = 50, B = 26, T = 10, iw = W - L - 6, ih = H - B - T;
  const mx = niceMax(Math.max(...series.flatMap(s => s.data), 1)), gw = iw / labels.length, bw = Math.min(26, gw / (series.length + 1));
  let g = '';
  for (let i = 0; i <= 4; i++) { const y = T + ih - ih * i / 4; g += `<line class="grid-l" x1="${L}" x2="${W}" y1="${y}" y2="${y}"/><text x="${L - 8}" y="${y + 4}" text-anchor="end">${compact(mx * i / 4)}</text>`; }
  labels.forEach((lb, i) => {
    const cx = L + gw * i + gw / 2, tip = `<b>${lb}</b>${series.map(s => `<br><span style='color:${s.color}'>●</span> ${s.name}: ${money(s.data[i])}`).join('')}`;
    g += `<text x="${cx}" y="${H - 6}" text-anchor="middle">${lb}</text>`;
    series.forEach((s, j) => { const bh = Math.max(s.data[i] / mx * ih, s.data[i] > 0 ? 2 : 0), x = cx - (series.length * bw) / 2 + j * bw; g += `<rect class="bar" style="--i:${i}" x="${x}" y="${T + ih - bh}" width="${bw - 3}" height="${bh}" rx="4" fill="${s.color}"/>`; });
    g += `<rect x="${L + gw * i}" y="${T}" width="${gw}" height="${ih}" fill="transparent" data-tip="${esc(tip)}"/>`;
  });
  return `<svg class="chart" viewBox="0 0 ${W} ${H}">${g}</svg>`;
}
function smooth(pts) { let d = `M${pts[0][0]},${pts[0][1]}`; for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], cx = (x0 + x1) / 2; d += ` C${cx},${y0} ${cx},${y1} ${x1},${y1}`; } return d; }
/* series: [{name,color,data,fc?:forecast array aligned to labels (nulls for actual)}] */
function lineChart(labels, series, { h = 250, area = true } = {}) {
  const W = 720, H = h, L = 54, B = 26, T = 12, iw = W - L - 12, ih = H - B - T;
  const all = series.flatMap(s => [...s.data, ...(s.fc || [])]).filter(v => v != null), lo = Math.min(0, ...all), hi = Math.max(...all, 1), mx = niceMax(hi), mn = lo < 0 ? -niceMax(-lo) : 0, rng = mx - mn || 1;
  const X = i => L + (labels.length < 2 ? iw / 2 : iw * i / (labels.length - 1)), Y = v => T + ih - (v - mn) / rng * ih;
  let g = `<defs>${series.map((s, k) => `<linearGradient id="lg${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.color}" stop-opacity=".38"/><stop offset="1" stop-color="${s.color}" stop-opacity="0"/></linearGradient>`).join('')}</defs>`;
  for (let i = 0; i <= 4; i++) { const v = mn + rng * i / 4, y = Y(v); g += `<line class="grid-l" x1="${L}" x2="${W - 8}" y1="${y}" y2="${y}"/><text x="${L - 8}" y="${y + 4}" text-anchor="end">${compact(v)}</text>`; }
  labels.forEach((lb, i) => { if (labels.length <= 14 || i % 2 === 0) g += `<text x="${X(i)}" y="${H - 6}" text-anchor="middle">${lb}</text>`; });
  series.forEach((s, k) => {
    const pts = s.data.map((v, i) => v == null ? null : [X(i), Y(v)]).filter(Boolean);
    if (pts.length > 1) { if (area) g += `<path class="area" d="${smooth(pts)} L${pts.at(-1)[0]},${Y(0 < mn ? mn : 0)} L${pts[0][0]},${Y(0 < mn ? mn : 0)}Z" fill="url(#lg${k})"/>`; g += `<path class="ln" pathLength="1" d="${smooth(pts)}" stroke="${s.color}"/>`; }
    if (s.fc) { const fp = s.fc.map((v, i) => v == null ? null : [X(i), Y(v)]).filter(Boolean); if (fp.length > 1) g += `<path class="fc" d="${smooth(fp)}" stroke="${s.color}"/>`; }
  });
  labels.forEach((lb, i) => { const w = iw / Math.max(labels.length - 1, 1); g += `<rect x="${X(i) - w / 2}" y="${T}" width="${w}" height="${ih}" fill="transparent" data-tip="${esc(`<b>${lb}</b>` + series.map(s => { const v = s.data[i] ?? (s.fc ? s.fc[i] : null); return v == null ? '' : `<br><span style='color:${s.color}'>●</span> ${s.name}${s.data[i] == null ? ' (forecast)' : ''}: ${money(v)}`; }).join(''))}"/>`; });
  return `<svg class="chart" viewBox="0 0 ${W} ${H}">${g}</svg>`;
}
function donut(data, center = '') {
  const tot = sum(data, d => d.value) || 1; let off = 0, segs = '';
  data.forEach((d, i) => { const p = d.value / tot * 100; segs += `<circle class="seg" style="--i:${i}" cx="18" cy="18" r="15.9155" stroke="${d.color}" stroke-dasharray="${Math.max(p - .6, 0)} ${100 - Math.max(p - .6, 0)}" stroke-dashoffset="${-off}" data-tip="${esc(`<b>${d.label}</b><br>${money(d.value)} · ${pct(p, 0)}`)}"/>`; off += p; });
  return `<svg class="donut" viewBox="0 0 36 36" style="width:100%;max-width:190px;overflow:visible"><circle cx="18" cy="18" r="15.9155" fill="none" stroke="var(--card2)" stroke-width="4.2"/>${segs}<text x="18" y="19" text-anchor="middle" style="fill:var(--text);font-size:4.4px;font-weight:800">${center}</text></svg>`;
}
function gauge(score, color) {
  return `<svg viewBox="0 0 100 60" style="width:100%;max-width:240px"><path d="M10 50 A40 40 0 0 1 90 50" fill="none" stroke="var(--card2)" stroke-width="9" stroke-linecap="round"/><path d="M10 50 A40 40 0 0 1 90 50" fill="none" stroke="${color}" stroke-width="9" stroke-linecap="round" pathLength="100" stroke-dasharray="${score} 100" style="animation:seg 1.6s var(--ease) both"/><text x="50" y="46" text-anchor="middle" style="fill:var(--text);font-size:19px;font-weight:800" data-count="${score}" data-fmt="int">${score}</text><text x="50" y="57" text-anchor="middle" style="fill:var(--muted);font-size:5.5px">out of 100</text></svg>`;
}
function spark(data, color = 'var(--accent)', w = 90, h = 28) {
  if (data.length < 2) return ''; const mx = Math.max(...data), mn = Math.min(...data), rg = mx - mn || 1;
  const pts = data.map((v, i) => `${i * w / (data.length - 1)},${h - 2 - (v - mn) / rg * (h - 4)}`).join(' ');
  return `<svg width="${w}" height="${h}" class="chart"><polyline points="${pts}" class="ln" pathLength="1" stroke="${color}"/></svg>`;
}

/* ---------- effects ---------- */
function animateCounters(root = document) {
  $$('[data-count]', root).forEach(el => {
    if (el.dataset.fmt === 'text') return; const target = +el.dataset.count || 0, fmt = el.dataset.fmt, t0 = performance.now(), dur = 1000;
    const show = v => el.textContent = fmt === 'money' ? money(v) : fmt === 'pct' ? pct(v) : fmt === 'comp' ? compact(v) : Math.round(v).toLocaleString('en-IN');
    const step = t => { const p = Math.min(Math.max((t - t0) / dur, 0), 1); show(target * (1 - Math.pow(2, -10 * p))); if (p < 1) requestAnimationFrame(step); else show(target); };
    requestAnimationFrame(step);
  });
}
function stagger(root) { $$('.stagger', root).forEach(s => [...s.children].forEach((c, i) => c.style.setProperty('--i', i))); }
document.addEventListener('mousedown', e => {
  const b = e.target.closest('.btn'); if (!b) return; const r = b.getBoundingClientRect(), s = document.createElement('span'), d = Math.max(r.width, r.height);
  s.className = 'ripple'; s.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`; b.appendChild(s); setTimeout(() => s.remove(), 600);
});
document.addEventListener('mousemove', e => {
  const tip = $('#tip'), el = e.target.closest && e.target.closest('[data-tip]');
  if (!el) { tip.classList.remove('on'); return; }
  tip.innerHTML = el.dataset.tip; tip.classList.add('on');
  const w = tip.offsetWidth; tip.style.left = Math.min(e.clientX + 16, innerWidth - w - 10) + 'px'; tip.style.top = (e.clientY + 16) + 'px';
});
function confetti() {
  const c = $('#confetti'), x = c.getContext('2d'); c.width = innerWidth; c.height = innerHeight;
  const cols = ['#7c5cff', '#22d3ee', '#2dd47a', '#ffb020', '#ff5d6c', '#f472b6'];
  const P = Array.from({ length: 140 }, () => ({ x: innerWidth / 2 + (Math.random() - .5) * 200, y: innerHeight * .6, vx: (Math.random() - .5) * 18, vy: -Math.random() * 18 - 6, s: 5 + Math.random() * 7, c: cols[Math.floor(Math.random() * cols.length)], r: Math.random() * 6, vr: (Math.random() - .5) * .4 }));
  let f = 0; (function tick() { x.clearRect(0, 0, c.width, c.height); P.forEach(p => { p.vy += .45; p.x += p.vx; p.y += p.vy; p.r += p.vr; x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.globalAlpha = Math.max(0, 1 - f / 110); x.fillRect(-p.s / 2, -p.s / 3, p.s, p.s / 1.6); x.restore(); }); if (++f < 120) requestAnimationFrame(tick); else x.clearRect(0, 0, c.width, c.height); })();
}
function download(name, text, mime = 'text/plain') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: mime })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
const toCSV = rows => rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
