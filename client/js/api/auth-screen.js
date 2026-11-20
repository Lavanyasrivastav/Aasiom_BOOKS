'use strict';
/* ================= Sign-in / sign-up screen ================= */
async function authScreen(onDone) {
  let cfg = { allowRegistration: true };
  try { cfg = await API.get('/config'); } catch (e) { /* offline — keep defaults */ }
  const el = document.createElement('div'); el.className = 'full';
  let mode = 'login';
  const draw = () => {
    el.innerHTML = `<div class="welcome" style="width:min(430px,100%)"><div class="logo">A</div><h1>Aasiom Books</h1>
    <p class="muted" style="margin-top:6px">${mode === 'login' ? 'Sign in to your books' : 'Create your account'}</p>
    <form class="card" id="auth-form" autocomplete="on"><div class="form-g" style="grid-template-columns:1fr">
      ${mode === 'register' ? `<label class="fld"><span>Your name</span><input name="name" autocomplete="name" required></label>` : ''}
      <label class="fld"><span>Email</span><input name="email" type="email" autocomplete="email" required></label>
      <label class="fld"><span>Password${mode === 'register' ? ' (min 8 characters)' : ''}</span><input name="password" type="password" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" minlength="${mode === 'register' ? 8 : 1}" required></label></div>
      <div class="bad sm mt" id="auth-err" style="min-height:18px"></div>
      <button class="btn primary mt" style="width:100%" type="submit">${mode === 'login' ? 'Sign in' : 'Create account'}</button></form>
    ${cfg.allowRegistration ? `<p class="muted sm mt">${mode === 'login' ? "New here? <a href='#' data-m='register'>Create an account</a>" : "Already registered? <a href='#' data-m='login'>Sign in</a>"}</p>` : '<p class="muted sm mt">Registration is closed on this server.</p>'}</div>`;
    const f = $('#auth-form', el); f.elements.email.focus();
    f.onsubmit = async (e) => {
      e.preventDefault(); const btn = $('button[type=submit]', f), err = $('#auth-err', el); btn.disabled = true; err.textContent = '';
      try {
        const body = Object.fromEntries(new FormData(f));
        const r = await API.post(mode === 'login' ? '/auth/login' : '/auth/register', body);
        API.token = r.token; el.remove(); onDone();
      } catch (ex) { err.textContent = ex.message; btn.disabled = false; $('.welcome', el).classList.remove('shake'); void el.offsetWidth; $('.welcome', el).classList.add('shake'); }
    };
    $$('[data-m]', el).forEach((a) => a.onclick = (e) => { e.preventDefault(); mode = a.dataset.m; draw(); });
  };
  document.body.appendChild(el); draw();
}
