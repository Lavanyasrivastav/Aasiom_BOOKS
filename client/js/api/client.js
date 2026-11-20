'use strict';
/* ================= API client: thin fetch wrapper with bearer-token auth ================= */
const API = {
  base: '/api',
  get token() { try { return localStorage.getItem('aasiom_token'); } catch (e) { return null; } },
  set token(v) { try { v ? localStorage.setItem('aasiom_token', v) : localStorage.removeItem('aasiom_token'); } catch (e) { /* storage blocked */ } },
  async request(method, path, body, opts = {}) {
    let res;
    try {
      res = await fetch(this.base + path, {
        method, keepalive: !!opts.keepalive,
        headers: { 'Content-Type': 'application/json', ...(this.token ? { Authorization: 'Bearer ' + this.token } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (e) { const err = new Error('Cannot reach the server'); err.offline = true; throw err; }
    if (res.status === 204) return null;
    let data = null; try { data = await res.json(); } catch (e) { /* empty body */ }
    if (!res.ok) {
      const err = new Error((data && data.error) || `Request failed (${res.status})`); err.status = res.status; err.details = data && data.details;
      if (res.status === 401 && path !== '/auth/login' && path !== '/auth/register') Bus.emit('auth-expired');
      throw err;
    }
    return data;
  },
  get: (p) => API.request('GET', p),
  post: (p, b) => API.request('POST', p, b ?? {}),
  patch: (p, b) => API.request('PATCH', p, b),
  del: (p) => API.request('DELETE', p),
};
