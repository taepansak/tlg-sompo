/* shim.js — lets the two pages (written for Claude artifacts) run on TLG's own server.
   It provides window.claude.use(name) for: db (shared data on D1), sample (reading scans via /api/read),
   downloads, user. Everything goes through the Worker; the API key never reaches the browser. */
(function () {
  'use strict';
  const api = async (url, opts = {}) => {
    const r = await fetch(url, Object.assign({ credentials: 'same-origin', headers: { 'content-type': 'application/json' } }, opts));
    if (r.status === 401) { location.reload(); throw { code: 'session_expired', message: 'login' }; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw { code: j.code || (r.status === 429 ? 'rate_limited' : 'upstream_error'), message: j.error || ('HTTP ' + r.status) };
    return j;
  };

  // ---------- db: a small Firestore-like surface, refreshed by polling ----------
  const listeners = new Set();           // {kind:'coll'|'doc', key, next, err}
  const snapColl = docs => ({ docs: docs.map(d => ({ id: d.id, exists: true, data: () => d.data, metadata: { fromCache: false, hasPendingWrites: false } })), size: docs.length, empty: !docs.length, metadata: { fromCache: false, hasPendingWrites: false }, docChanges: () => [] });
  async function refresh(l) {
    try {
      if (l.kind === 'coll') { const j = await api('/api/docs?coll=' + encodeURIComponent(l.key)); l.next(snapColl(j.docs)); }
      else { const j = await api('/api/doc?path=' + encodeURIComponent(l.key)); l.next({ id: l.key.split('/')[1], exists: j.exists, data: () => j.data || undefined, metadata: { fromCache: false, hasPendingWrites: false } }); }
    } catch (e) { if (l.err && e.code !== 'session_expired') l.err({ code: 'unavailable', message: e.message }); }
  }
  const refreshFor = coll => { for (const l of listeners) if (l.key === coll || l.key.startsWith(coll + '/')) refresh(l); };
  setInterval(() => { if (!document.hidden) listeners.forEach(refresh); }, 30000);
  window.addEventListener('focus', () => listeners.forEach(refresh));
  const docRef = path => ({
    id: path.split('/')[1], path,
    async get() { const j = await api('/api/doc?path=' + encodeURIComponent(path)); return { id: path.split('/')[1], exists: j.exists, data: () => j.data || undefined }; },
    async set(data) { await api('/api/doc?path=' + encodeURIComponent(path), { method: 'PUT', body: JSON.stringify(data) }); refreshFor(path.split('/')[0]); },
    async update(data) { const cur = (await this.get()).data() || {}; await this.set(Object.assign(cur, data)); },
    async delete() { await api('/api/doc?path=' + encodeURIComponent(path), { method: 'DELETE' }); refreshFor(path.split('/')[0]); },
    onSnapshot(next, err) { const l = { kind: 'doc', key: path, next, err }; listeners.add(l); refresh(l); return () => listeners.delete(l); }
  });
  const db = {
    doc: docRef,
    collection: coll => ({
      path: coll,
      doc: id => docRef(coll + '/' + (id || ('d' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)))),
      async get() { const j = await api('/api/docs?coll=' + encodeURIComponent(coll)); return snapColl(j.docs); },
      onSnapshot(next, err) { const l = { kind: 'coll', key: coll, next, err }; listeners.add(l); refresh(l); return () => listeners.delete(l); }
    })
  };

  // ---------- sample: read a scan with Claude through /api/read ----------
  const toB64 = blob => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = rej; fr.readAsDataURL(blob); });
  async function shrink(blob) { // Claude resizes anything above ~1568 px anyway; send no more than that
    try {
      const bmp = await createImageBitmap(blob), k = Math.min(1, 1568 / Math.max(bmp.width, bmp.height));
      if (k >= 1 && blob.size < 1.5e6 && /jpeg|png|webp/.test(blob.type)) return blob;
      const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      return await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));
    } catch (e) { return blob; }
  }
  const sample = async () => { throw { code: 'invalid_request', message: 'text prompts are not available here' }; };
  sample.limits = async () => ({ maxPromptBytes: 262144, images: { maxCount: 3, maxInputBytes: 20e6, mediaTypes: ['image/jpeg', 'image/png', 'image/webp'] } });
  sample.json = async (_prompt, opts = {}) => {
    const imgs = [];
    for (const b of [].concat(opts.images || [])) { const s = await shrink(b); imgs.push({ media_type: s.type || 'image/jpeg', data: await toB64(s) }); }
    if (opts.signal && opts.signal.aborted) throw { code: 'cancelled' };
    const j = await api('/api/read', { method: 'POST', body: JSON.stringify({ images: imgs, tier: opts.modelTier === 'default' ? 'default' : 'quick' }), signal: opts.signal })
      .catch(e => { throw e && e.name === 'AbortError' ? { code: 'cancelled' } : e; });
    if (typeof opts.onUsage === 'function') opts.onUsage(j.usage);
    return j.data;
  };

  // ---------- downloads / user ----------
  const downloads = { async save({ filename, data }) { const b = data instanceof Blob ? data : new Blob([data]); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = filename; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); return { status: 'saved' }; } };
  const me = api('/api/me').then(j => j.name).catch(() => '');
  const user = {
    id: () => me, isOwner: async () => false, canEdit: async () => true, can: async () => true,
    me: async () => ({ id: await me, name: await me, email: null, isOwner: false, canEdit: true }),
    name: () => me,
    profiles: async ids => Object.fromEntries([].concat(ids || []).map(id => [id, { id, name: String(id || ''), avatarUrl: '', color: '#0b1f4b', email: null, isMe: false, guest: false, roles: null }]))
  };

  const caps = { db, sample, downloads, user };
  window.claude = { use: async name => caps[name] || null };

  // ---------- standalone extras: usage summary, logout, install as app ----------
  window.TLG = {
    usage: days => api('/api/usage?days=' + (days || 31)),
    logout: () => { location.href = '/api/logout'; },
    me
  };
  let deferred = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; const b = document.getElementById('installBtn'); if (b) { b.hidden = false; b.textContent = 'ติดตั้งเป็นแอปบนเครื่องนี้'; b.onclick = async () => { deferred.prompt(); await deferred.userChoice.catch(() => {}); deferred = null; b.hidden = true; }; } });
  document.addEventListener('DOMContentLoaded', async () => {
    const bar = document.createElement('div');
    bar.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:50;display:flex;gap:8px;align-items:center;background:#0b1f4b;color:#fff;border-radius:99px;padding:6px 8px 6px 14px;font:13px "IBM Plex Sans Thai",system-ui;box-shadow:0 4px 18px rgba(0,0,0,.25)';
    const nm = document.createElement('span'); nm.textContent = (await me) || '';
    const nav = document.createElement('a'); nav.style.cssText = 'color:#fff;text-decoration:underline'; const onClear = location.pathname.startsWith('/clear');
    nav.href = onClear ? '/' : '/clear/'; nav.textContent = onClear ? 'ไปแปลงไฟล์ซมโปะ' : 'ไปเคลียร์เบี้ย';
    const out = document.createElement('button'); out.type = 'button'; out.textContent = 'ออกจากระบบ'; out.style.cssText = 'min-height:30px;padding:2px 10px;border-radius:99px;border:1px solid #6f86c4;background:transparent;color:#fff;font:inherit;cursor:pointer'; out.onclick = window.TLG.logout;
    bar.append(nm, nav, out); document.body.appendChild(bar);
  });
})();
