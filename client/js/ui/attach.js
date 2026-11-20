'use strict';
/* ================= File attachments (stored on the server, 10 files x 10 MB per record) ================= */
const Attach = {
  MAX_BYTES: 10 * 1024 * 1024, MAX_FILES: 10,
  pending: [],                                   // File objects chosen in a form that isn't saved yet
  size: n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB',
  url: () => `/workspaces/${DB.ws.id}/files`,
  list: id => API.get(`${Attach.url()}?ownerId=${encodeURIComponent(id)}`),
  remove: fid => API.del(`${Attach.url()}/${fid}`),
  b64: f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(new Error('Could not read ' + f.name)); r.readAsDataURL(f); }),
  async upload(ownerType, ownerId, files) {
    let ok = 0;
    for (const f of files) {
      if (f.size > Attach.MAX_BYTES) { toast(`${f.name} is larger than 10 MB`, 'err'); continue; }
      try { await API.post(Attach.url(), { name: f.name, mime: f.type, data: await Attach.b64(f), ownerType, ownerId }); ok++; }
      catch (e) { toast(`${f.name}: ${e.message}`, 'err'); }
    }
    return ok;
  },
  async download(fid, name) {
    const res = await fetch(`${API.base}${Attach.url()}/${fid}`, { headers: { Authorization: 'Bearer ' + API.token } });
    if (!res.ok) return toast('Download failed', 'err');
    const a = document.createElement('a'); a.href = URL.createObjectURL(await res.blob()); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  },
  /** markup placeholder — Attach.hydrate() fills it after the page renders */
  box(ownerType, ownerId, { live } = {}) {
    return `<div class="attach" id="attach-box" data-type="${ownerType}" data-id="${ownerId}" ${live ? 'data-live="1"' : ''}>
      <label class="btn upload">${ic('upload', 16)} Upload File<input type="file" multiple hidden data-attach></label>
      <div class="sm muted" style="margin-top:6px">You can upload a maximum of 10 files, 10MB each — or drop them here</div><div id="att-list" class="att-list"></div></div>`;
  },
  async hydrate() {
    const box = $('#attach-box'); if (!box) return;
    const list = $('#att-list', box), id = box.dataset.id; let saved = [];
    try { saved = id ? await Attach.list(id) : []; } catch (e) { /* offline */ }
    list.innerHTML = saved.map(f => `<div class="att"><span class="ico info" style="width:30px;height:30px;border-radius:8px;display:grid;place-items:center">${ic('file', 15)}</span><a href="#" data-act="att-dl" data-id="${f.id}" data-name="${esc(f.name)}">${esc(f.name)}</a><span class="muted sm">${Attach.size(f.size)}</span><span class="sp"></span><button class="btn xs ghost danger" data-act="att-rm" data-id="${f.id}">${ic('x', 13)}</button></div>`).join('')
      + Attach.pending.map((f, i) => `<div class="att pend"><span class="ico warn" style="width:30px;height:30px;border-radius:8px;display:grid;place-items:center">${ic('upload', 15)}</span><span>${esc(f.name)}</span><span class="muted sm">${Attach.size(f.size)} · uploads on save</span><span class="sp"></span><button class="btn xs ghost danger" data-act="att-unpend" data-i="${i}">${ic('x', 13)}</button></div>`).join('');
  },
  /** called by forms after the record was saved */
  async flush(ownerType, ownerId) { const f = Attach.pending; Attach.pending = []; if (f.length) await Attach.upload(ownerType, ownerId, f); },
};
Act['att-dl'] = el => Attach.download(el.dataset.id, el.dataset.name);
Act['att-rm'] = async el => { if (await confirmDlg('Remove this file?', 'Remove')) { await Attach.remove(el.dataset.id); Attach.hydrate(); toast('File removed'); } };
Act['att-unpend'] = el => { Attach.pending.splice(+el.dataset.i, 1); Attach.hydrate(); };
async function attachPicked(files) {
  const box = $('#attach-box'); if (!box) return; const total = $$('.att', box).length;
  if (total + files.length > Attach.MAX_FILES) return toast('You can attach at most 10 files', 'err');
  if (box.dataset.live) { const n = await Attach.upload(box.dataset.type, box.dataset.id, files); if (n) toast(`${n} file(s) uploaded`); }
  else Attach.pending.push(...files);
  Attach.hydrate();
}
document.addEventListener('change', e => { const el = e.target; if (el.matches && el.matches('input[data-attach]')) { attachPicked([...el.files]); el.value = ''; } });
document.addEventListener('dragover', e => { if (e.target.closest && e.target.closest('.attach')) { e.preventDefault(); e.target.closest('.attach').classList.add('drag'); } });
document.addEventListener('dragleave', e => { const a = e.target.closest && e.target.closest('.attach'); if (a) a.classList.remove('drag'); });
document.addEventListener('drop', e => { const a = e.target.closest && e.target.closest('.attach'); if (!a) return; e.preventDefault(); a.classList.remove('drag'); attachPicked([...e.dataTransfer.files]); });
