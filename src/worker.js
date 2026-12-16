// TLG · ซมโปะ tools — Cloudflare Worker
// - sign-in is done by Cloudflare Access (one-time PIN to the person's email); this Worker verifies Access's signed token on every request
// - tiny document store on D1 for profiles / config / submissions (master data)
// - /api/read : reads one scanned page with Claude using TLG's API key (prompt lives here, not in the browser)
import { PROMPT } from './prompt.js';

const PUBLIC = new Set(['/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/favicon.ico']);
const COLLS = new Set(['profiles', 'config', 'submissions']);
const DAY_MS = 864e5;
const enc = new TextEncoder();

const json = (o, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });

// ---- Cloudflare Access: verify the signed JWT that Access adds to every request it lets through ----
let CERTS = null, CERTS_AT = 0;
async function accessKeys(env) {
  if (CERTS && Date.now() - CERTS_AT < 36e5) return CERTS;
  const url = env.ACCESS_CERTS_URL || `https://${teamDomain(env)}/cdn-cgi/access/certs`;
  let j; try { const r = await fetch(url); j = await r.json(); } catch (e) { throw new Error(`CERTS: ดึงกุญแจจาก ${url} ไม่ได้ — ตรวจ ACCESS_TEAM_DOMAIN ใน wrangler.toml (ต้องเป็น ชื่อทีม.cloudflareaccess.com)`); }
  if (!Array.isArray(j.keys) || !j.keys.length) throw new Error(`CERTS: ${url} ไม่มีกุญแจ — ตรวจ ACCESS_TEAM_DOMAIN`);
  CERTS = await Promise.all((j.keys || []).map(async k => ({ kid: k.kid, key: await crypto.subtle.importKey('jwk', k, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']) })));
  CERTS_AT = Date.now();
  return CERTS;
}
const teamDomain = env => String(env.ACCESS_TEAM_DOMAIN || '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');   // tolerate "https://x.cloudflareaccess.com/"
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
async function readSession(req, env, why = {}) {
  if (env.DEV_USER && /^(localhost|127\.0\.0\.1)$/.test(new URL(req.url).hostname)) return { email: env.DEV_USER, name: env.DEV_USER }; // local testing only
  const jwt = req.headers.get('cf-access-jwt-assertion') || ((req.headers.get('cookie') || '').match(/(?:^|;\s*)CF_Authorization=([^;]+)/) || [])[1];
  if (!jwt) return null;
  const [h, p, sig] = jwt.split('.'); if (!h || !p || !sig) return null;
  let head, body; try { head = JSON.parse(new TextDecoder().decode(unb64u(h))); body = JSON.parse(new TextDecoder().decode(unb64u(p))); } catch { return null; }
  if (head.alg !== 'RS256') return null;
  const keys = await accessKeys(env); let k = keys.find(x => x.kid === head.kid);
  if (!k) { CERTS = null; k = (await accessKeys(env)).find(x => x.kid === head.kid); }      // keys rotate
  let ok = false; try { ok = !!k && await crypto.subtle.verify('RSASSA-PKCS1-v1_5', k.key, unb64u(sig), enc.encode(h + '.' + p)); } catch { ok = false; }
  if (!ok) return null;
  const aud = [].concat(body.aud || []);
  if (!aud.includes(String(env.ACCESS_AUD).trim())) { why.aud = aud.join(', '); return null; }   // signature already verified: safe to show the token's AUD for setup
  if (!body.exp || body.exp * 1000 < Date.now()) return null;
  if (env.ACCESS_TEAM_DOMAIN && body.iss && body.iss !== `https://${teamDomain(env)}`) return null;
  const email = String(body.email || '').toLowerCase();
  if (!email) return null;
  const allow = String(env.ALLOWED_EMAIL_DOMAIN || '').toLowerCase().replace(/^@/, '');
  if (allow && !email.endsWith('@' + allow)) { why.email = email; return null; }                         // second lock, in case the Access policy is loosened by mistake
  return { email, name: email };
}
const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const today = () => new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10); // Bangkok day

export default {
  async fetch(req, env, ctx) {
    try { return await handle(req, env); }
    catch (e) {   // never show Cloudflare's bare 1101 page: say what broke so setup can be fixed
      const msg = String(e && (e.stack || e.message) || e);
      console.error('worker error', msg);
      return new Response(`เกิดข้อผิดพลาดในระบบ (worker v3)\n\n${msg}`, { status: 500, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
    }
  }
};
async function handle(req, env) {
  {
    const url = new URL(req.url), path = url.pathname;
    if (!(env.DEV_USER && /^(localhost|127\.0\.0\.1)$/.test(url.hostname)) && (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD)) return new Response('ยังไม่ได้ตั้งค่า ACCESS_TEAM_DOMAIN / ACCESS_AUD ใน wrangler.toml (ดูคู่มือติดตั้ง)', { status: 500, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    if (path === '/api/logout') return Response.redirect(new URL('/cdn-cgi/access/logout', url).toString(), 302);
    if (PUBLIC.has(path)) return env.ASSETS.fetch(req);

    let s;
    const why = {};
    try { s = await readSession(req, env, why); }
    catch (e) { const msg = String(e && e.message || e); return path.startsWith('/api/') ? json({ error: msg }, 500) : new Response(`ระบบตั้งค่ายังไม่ครบ (worker v3)\n\n${msg}`, { status: 500, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } }); }
    const hint = why.aud ? `<p style="background:#fff;color:#0b1f4b;border-radius:10px;padding:14px;text-align:left;max-width:640px;margin:18px auto;font-size:14px;word-break:break-all"><b>สำหรับผู้ดูแลระบบ:</b> ACCESS_AUD ใน wrangler.toml ไม่ตรงกับแอปใน Cloudflare Access<br>ให้ใส่ค่านี้:<br><code style="font-size:15px">ACCESS_AUD = "${esc(why.aud)}"</code></p>`
      : why.email ? `<p style="max-width:640px;margin:18px auto;font-size:14px">อีเมล ${esc(why.email)} ไม่ตรงกับ ALLOWED_EMAIL_DOMAIN ใน wrangler.toml</p>` : '';
    if (!s) return path.startsWith('/api/') ? json({ error: 'login', ...why }, 401) : new Response(DENIED_HTML.replace('<!--HINT-->', hint), { status: 403, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });

    if (path.startsWith('/api/')) {
      try { return await api(req, env, url, s); }
      catch (e) { return json({ error: String(e && e.message || e) }, 500); }
    }
    return env.ASSETS.fetch(req);
  }
}

async function api(req, env, url, s) {
  const path = url.pathname, m = req.method;
  if (path === '/api/me') return json({ name: s.name });

  // --- document store: /api/docs?coll=profiles  |  /api/doc?path=config/settings
  if (path === '/api/docs' && m === 'GET') {
    const coll = url.searchParams.get('coll');
    if (!COLLS.has(coll)) return json({ error: 'bad collection' }, 400);
    const { results } = await env.DB.prepare('SELECT path, data, updated_at FROM docs WHERE coll=? ORDER BY path').bind(coll).all();
    return json({ docs: results.map(r => ({ id: r.path.split('/')[1], data: JSON.parse(r.data), updated_at: r.updated_at })) });
  }
  if (path === '/api/doc') {
    const p = url.searchParams.get('path') || '';
    const [coll, id] = p.split('/');
    if (!COLLS.has(coll) || !id || !/^[\w.\-~:@+]{1,190}$/.test(id) || p.split('/').length !== 2) return json({ error: 'bad path' }, 400);
    if (m === 'GET') { const r = await env.DB.prepare('SELECT data FROM docs WHERE path=?').bind(p).first(); return json({ exists: !!r, data: r ? JSON.parse(r.data) : null }); }
    if (m === 'PUT') {
      const data = await req.json();
      if (!data || typeof data !== 'object' || Array.isArray(data)) return json({ error: 'body must be an object' }, 400);
      if (coll === 'submissions') { data.by = s.name; data.at = data.at || new Date().toISOString(); }
      const text = JSON.stringify(data);
      if (text.length > 900000) return json({ error: 'document too large' }, 413);
      await env.DB.prepare('INSERT INTO docs (path, coll, data, updated_at, updated_by) VALUES (?, ?, ?, ?, ?) ON CONFLICT(path) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at, updated_by=excluded.updated_by')
        .bind(p, coll, text, new Date().toISOString(), s.name).run();
      return json({ ok: true });
    }
    if (m === 'DELETE') { await env.DB.prepare('DELETE FROM docs WHERE path=?').bind(p).run(); return json({ ok: true }); }
  }

  // --- read one scanned page with Claude (TLG's API key)
  if (path === '/api/read' && m === 'POST') {
    if (!env.ANTHROPIC_API_KEY) return json({ error: 'ยังไม่ได้ตั้งค่า ANTHROPIC_API_KEY' }, 500);
    const limit = +env.DAILY_IMAGE_LIMIT || 600;
    const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM usage WHERE day=?').bind(today()).first();
    if (n >= limit) return json({ error: `ครบโควตาอ่านรูปวันนี้แล้ว (${limit} ครั้ง) — ติดต่อผู้ดูแลเพื่อเพิ่ม`, code: 'rate_limited' }, 429);
    const body = await req.json();
    const imgs = (body.images || []).slice(0, 3).filter(i => i && typeof i.data === 'string' && /^image\/(jpeg|png|webp)$/.test(i.media_type) && i.data.length < 2.5e6);
    if (!imgs.length) return json({ error: 'no image' }, 400);
    const careful = body.tier === 'default';
    const model = careful ? (env.MODEL_CAREFUL || 'claude-sonnet-5-5') : (env.MODEL_QUICK || 'claude-haiku-5-5');
    const text = PROMPT + (imgs.length > 1 ? '' : '\n(Only the whole page is attached this time — no zoomed crops.)');
    const r = await fetch((env.ANTHROPIC_BASE || 'https://api.anthropic.com') + '/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: 4000, messages: [{ role: 'user', content: [...imgs.map(i => ({ type: 'image', source: { type: 'base64', media_type: i.media_type, data: i.data } })), { type: 'text', text }] }] })
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) return json({ error: out?.error?.message || ('Claude API ' + r.status), code: r.status === 429 ? 'rate_limited' : 'upstream_error' }, r.status === 429 ? 429 : 502);
    const reply = (out.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
    const u = out.usage || {};
    await env.DB.prepare('INSERT INTO usage (at, day, by_name, model, in_tok, out_tok) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(new Date().toISOString(), today(), s.name, model, (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0), u.output_tokens || 0).run();
    let data = null;
    try { data = JSON.parse(reply); } catch { const a = reply.indexOf('{'), b = reply.lastIndexOf('}'); if (a >= 0 && b > a) try { data = JSON.parse(reply.slice(a, b + 1)); } catch {} }
    if (!data) return json({ error: 'อ่านผลจาก Claude ไม่ได้', code: 'invalid_json', raw: reply.slice(0, 500) }, 502);
    return json({ data, usage: { in: u.input_tokens || 0, out: u.output_tokens || 0, model, tier: careful ? 'default' : 'quick' } });
  }

  // --- usage summary for the cost panel / admin
  if (path === '/api/usage' && m === 'GET') {
    const days = Math.min(400, +url.searchParams.get('days') || 31);
    const from = new Date(Date.now() + 7 * 36e5 - days * DAY_MS).toISOString().slice(0, 10);
    const { results } = await env.DB.prepare('SELECT day, model, by_name, COUNT(*) AS calls, SUM(in_tok) AS in_tok, SUM(out_tok) AS out_tok FROM usage WHERE day>=? GROUP BY day, model, by_name ORDER BY day DESC').bind(from).all();
    return json({ rows: results, limit: +env.DAILY_IMAGE_LIMIT || 600, today: today() });
  }
  return json({ error: 'not found' }, 404);
}

const DENIED_HTML = `<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TLG · ซมโปะ</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1f4b;color:#fff;font:16px/1.6 system-ui,sans-serif;text-align:center;padding:24px}a{color:#ffb4c6}</style></head>
<body><div><h1 style="font-size:24px">เข้าใช้งานไม่ได้</h1><p>หน้านี้ต้องเข้าผ่านการยืนยันอีเมลของ Cloudflare Access<br>ถ้าเพิ่งยืนยันแล้วยังเห็นหน้านี้ แปลว่าอีเมลนี้ยังไม่ได้รับสิทธิ์ — ติดต่อผู้ดูแลระบบ</p><p><a href="/cdn-cgi/access/logout">ออกจากระบบแล้วลองด้วยอีเมลอื่น</a></p></div><!--HINT--></body></html>`;
