// Delta access server: a Cloudflare Worker with a D1 database. It does everything Firebase used to do for the site:
//  - checks access codes and lets the first player who types a code own it (one-time codes work for one visit)
//  - keeps each code's admin data (grants, blocked items) and the player's reports (credits, items, flights)
//  - messages to Fernando and code-sharing alerts
//  - the admin desk, opened only by Fernando's Google account
//  - Delta Karts online rooms (only to find each other; the race itself goes computer to computer)
//
// Players have no account. Each browser makes a long random key once and sends it with every request (X-Player);
// the server only keeps a fingerprint of it (uid = SHA-256 of the key). That is what owns a code, like Firebase's
// anonymous sign-in did.

const GAMES = ['air', 'race', 'boat', 'kart', 'moto', 'train', 'rocket'];
const STATUS_FIELDS = new Set(['status', ...GAMES.map((g) => 'status_' + g)]);
const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const ROOM_LIFE = 6 * HOUR;

// ---------------------------------------------------------------- small helpers
const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const rid = () => b64u(crypto.getRandomValues(new Uint8Array(15)));
const isStr = (v, max, min = 0) => typeof v === 'string' && v.length >= min && v.length <= max;
const isHash = (v) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
const isGame = (g) => GAMES.includes(g);
const gamesOf = (c) => { const l = (Array.isArray(c.games) ? c.games : []).filter(isGame); return l.length ? l : [isGame(c.game) ? c.game : 'air']; };
const field = (c, base, game) => (gamesOf(c)[0] === game ? base : base + '_' + game);
const owns = (c, uid) => !!c && c.claimedBy === uid && !c.revoked;
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

class Fail extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const fail = (status, msg) => { throw new Fail(status, msg); };

// ---------------------------------------------------------------- database
const getDoc = async (env, table, id) => {
  const r = await env.DB.prepare(`SELECT data FROM ${table} WHERE id = ?`).bind(id).first();
  return r ? JSON.parse(r.data) : null;
};
const putCode = (env, id, c) => env.DB.prepare('UPDATE codes SET data = ? WHERE id = ?').bind(JSON.stringify(c), id);

// counts hits on a key inside a time window; true once the limit is passed
async function tooMany(env, key, limit, windowMs) {
  const now = Date.now();
  const r = await env.DB.prepare(
    'INSERT INTO hits (key, n, until) VALUES (?1, 1, ?2) ON CONFLICT(key) DO UPDATE SET ' +
    'n = CASE WHEN until < ?3 THEN 1 ELSE n + 1 END, until = CASE WHEN until < ?3 THEN ?2 ELSE until END RETURNING n'
  ).bind(key, now + windowMs, now).first();
  return r.n > limit;
}

// ---------------------------------------------------------------- who is asking
async function playerId(req) {
  const k = req.headers.get('x-player') || '';
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(k)) fail(401, 'no player key');
  return (await sha256('player:' + k)).slice(0, 40);
}

async function hmacKey(env) {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 24) fail(500, 'SESSION_SECRET is not set');
  return crypto.subtle.importKey('raw', enc.encode(env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
async function makeSession(env, who) {
  const body = b64u(enc.encode(JSON.stringify({ ...who, exp: Date.now() + 30 * DAY })));
  return body + '.' + b64u(await crypto.subtle.sign('HMAC', await hmacKey(env), enc.encode(body)));
}
async function admin(req, env) {
  const t = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const [body, sig] = t.split('.');
  if (!body || !sig) fail(401, 'not signed in');
  let ok = false;
  try { ok = await crypto.subtle.verify('HMAC', await hmacKey(env), unb64u(sig), enc.encode(body)); } catch (e) { ok = false; }
  if (!ok) fail(401, 'not signed in');
  const who = JSON.parse(new TextDecoder().decode(unb64u(body)));
  if (!(who.exp > Date.now())) fail(401, 'sign-in ran out');
  if (String(who.email).toLowerCase() !== String(env.ADMIN_EMAIL).toLowerCase()) fail(403, 'not the admin');
  return who;
}

// Google sign-in: the admin page gets an ID token from Google; check Google's signature, that it was made for this
// site's Google client, and that it is Fernando's account
let jwksCache = null;
async function googleKeys(env) {
  if (env.TEST_GOOGLE_JWKS) return JSON.parse(env.TEST_GOOGLE_JWKS).keys;   // only for the local tests
  if (jwksCache && jwksCache.until > Date.now()) return jwksCache.keys;
  const r = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  if (!r.ok) fail(502, 'could not reach Google');
  jwksCache = { keys: (await r.json()).keys, until: Date.now() + HOUR };
  return jwksCache.keys;
}
async function checkGoogle(env, token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) fail(400, 'bad Google token');
  const head = JSON.parse(new TextDecoder().decode(unb64u(parts[0])));
  const pay = JSON.parse(new TextDecoder().decode(unb64u(parts[1])));
  const jwk = (await googleKeys(env)).find((k) => k.kid === head.kid);
  if (head.alg !== 'RS256' || !jwk) fail(401, 'unknown Google key');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const good = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, unb64u(parts[2]), enc.encode(parts[0] + '.' + parts[1]));
  if (!good) fail(401, 'bad Google signature');
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(pay.iss)) fail(401, 'not from Google');
  if (pay.aud !== env.GOOGLE_CLIENT_ID) fail(401, 'made for another site');
  if (!(pay.exp * 1000 > Date.now())) fail(401, 'Google sign-in ran out');
  if (!pay.email_verified) fail(403, 'email not verified');
  return { email: pay.email, name: pay.name || '', picture: pay.picture || '' };
}

// ---------------------------------------------------------------- codes (players)
async function alertShared(env, hash, uid) {
  // at most one alert per code and player every 10 minutes
  if (await tooMany(env, 'alert:' + hash.slice(0, 24) + ':' + uid, 1, 10 * MIN)) return;
  const now = Date.now();
  await env.DB.prepare('INSERT INTO alerts (id, data, at, seen) VALUES (?, ?, ?, 0)')
    .bind(rid(), JSON.stringify({ code: hash, by: uid, at: now, seen: false }), now).run();
}

// typing a code in the gate. Answers: ok, or why not (the page turns that into words)
async function checkCode(env, uid, ip, b) {
  if (!isHash(b.hash) || !isGame(b.game)) fail(400, 'bad request');
  if (await tooMany(env, 'check:' + ip, 40, 10 * MIN)) return { ok: false, why: 'slow-down' };
  const c = await getDoc(env, 'codes', b.hash);
  if (!c) return { ok: false, why: 'invalid' };
  if (!gamesOf(c).includes(b.game)) return { ok: false, why: 'wrong-game', games: gamesOf(c) };
  if (c.revoked) return { ok: false, why: 'off' };
  if (c.once && c.claimedBy) { if (c.claimedBy !== uid) await alertShared(env, b.hash, uid); return { ok: false, why: 'once-used' }; }
  if (c.claimedBy === uid) return { ok: true, once: !!c.once };
  if (c.claimedBy) { await alertShared(env, b.hash, uid); return { ok: false, why: 'taken' }; }
  if (b.quiet) return { ok: false, why: '' };
  // claim it, only if nobody got there first
  const now = Date.now();
  const r = await env.DB.prepare(
    "UPDATE codes SET data = json_set(data, '$.claimedBy', ?1, '$.claimedAt', ?2) WHERE id = ?3 " +
    "AND json_extract(data, '$.claimedBy') IS NULL AND NOT coalesce(json_extract(data, '$.revoked'), 0)"
  ).bind(uid, now, b.hash).run();
  if (r.meta.changes === 1) return { ok: true, once: !!c.once };
  await alertShared(env, b.hash, uid);
  return { ok: false, why: 'taken' };
}

// a code this browser saved earlier: still good? Codes copied over from Firebase are owned by 'legacy:<old id>';
// the first browser that already had the code saved takes it over (only the owner's browser had it saved).
async function checkSaved(env, uid, b) {
  if (!isHash(b.hash) || !isGame(b.game)) fail(400, 'bad request');
  const c = await getDoc(env, 'codes', b.hash);
  if (!c) return { ok: false, why: 'gone' };
  if (c.revoked) return { ok: false, why: 'off' };
  if (c.once || !gamesOf(c).includes(b.game)) return { ok: false, why: 'taken' };
  if (c.claimedBy === uid) return { ok: true };
  if (typeof c.claimedBy === 'string' && c.claimedBy.startsWith('legacy:')) {
    const r = await env.DB.prepare(
      "UPDATE codes SET data = json_set(data, '$.claimedBy', ?1, '$.movedAt', ?2) WHERE id = ?3 AND json_extract(data, '$.claimedBy') = ?4"
    ).bind(uid, Date.now(), b.hash, c.claimedBy).run();
    if (r.meta.changes === 1) return { ok: true };
  }
  return { ok: false, why: 'taken' };
}

// what the game needs to know about its code: is it still mine, and what did the admin give or block
async function control(env, uid, hash, game) {
  if (!isHash(hash) || !isGame(game)) fail(400, 'bad request');
  const c = await getDoc(env, 'codes', hash);
  if (!c || c.revoked || c.claimedBy !== uid || !gamesOf(c).includes(game)) return { ok: false };
  const b = c[field(c, 'blocked', game)];
  return { ok: true, once: !!c.once, games: gamesOf(c), grants: c[field(c, 'grants', game)] || {}, blocked: Array.isArray(b) ? b : [] };
}

async function mine(env, uid, hash) {
  if (!isHash(hash)) fail(400, 'bad request');
  const c = await getDoc(env, 'codes', hash);
  if (!owns(c, uid)) fail(403, 'not your code');
  return c;
}
async function played(env, uid, hash) {
  const c = await mine(env, uid, hash);
  c.lastSeen = Date.now(); c.plays = (c.plays || 0) + 1;
  await putCode(env, hash, c).run();
  return { ok: true };
}
async function flew(env, uid, hash, b) {
  if (!isStr(b.name, 60, 1)) fail(400, 'bad name');
  const c = await mine(env, uid, hash);
  const key = b.name.replace(/[.~*/\[\]`]/g, ' ');
  c.fleet = c.fleet && typeof c.fleet === 'object' ? c.fleet : {};
  if (!(key in c.fleet) && Object.keys(c.fleet).length >= 300) return { ok: false };
  if (BAD_KEYS.has(key)) fail(400, 'bad name');
  c.fleet[key] = (+c.fleet[key] || 0) + 1;
  await putCode(env, hash, c).run();
  return { ok: true };
}
async function report(env, uid, hash, b) {
  const c = await mine(env, uid, hash);
  if (!isGame(b.game) || !gamesOf(c).includes(b.game)) fail(400, 'bad game');
  const st = b.st || {};
  const strings = (l, n) => Array.isArray(l) && l.length <= n && l.every((x) => isStr(x, 120));
  if (!Number.isInteger(st.credits) || !strings(st.owned, 250) || !strings(st.applied, 300)) fail(400, 'bad report');
  const k = field(c, 'status', b.game);
  if (!STATUS_FIELDS.has(k)) fail(400, 'bad game');
  c[k] = { credits: st.credits, owned: st.owned, applied: st.applied, at: Date.now() };
  await putCode(env, hash, c).run();
  return { ok: true };
}

// ---------------------------------------------------------------- messages to Fernando
async function message(env, uid, ip, b) {
  if (!['code', 'msg'].includes(b.kind) || !isGame(b.game)) fail(400, 'bad message');
  if (!isStr(b.name, 60, 1) || !isStr(b.contact ?? '', 120) || !isStr(b.text ?? '', 1000)) fail(400, 'bad message');
  if (b.kind === 'msg' && !b.text) fail(400, 'empty message');
  if (await tooMany(env, 'msg:' + ip, 5, 10 * MIN)) fail(429, 'too many messages');
  const now = Date.now();
  const m = { kind: b.kind, game: b.game, name: b.name, contact: b.contact || '', text: b.text || '', by: uid, at: now, seen: false };
  await env.DB.prepare('INSERT INTO messages (id, data, at, seen) VALUES (?, ?, ?, 0)').bind(rid(), JSON.stringify(m), now).run();
  return { ok: true };
}

// ---------------------------------------------------------------- Karts online rooms
const isRoom = (c) => typeof c === 'string' && /^[A-Z0-9]{4,8}$/.test(c);
async function roomHost(env, code) {
  const r = await env.DB.prepare('SELECT host, at FROM kart_rooms WHERE code = ?').bind(code).first();
  return r && r.at > Date.now() - ROOM_LIFE ? r.host : null;
}
async function kart(env, uid, method, rest, b) {
  const code = rest[0];
  if (!isRoom(code)) fail(400, 'bad room');
  const now = Date.now();
  if (rest.length === 1) {
    if (method === 'GET') return { host: await roomHost(env, code) };
    if (method === 'PUT') {   // make (or keep open) a room
      const host = await roomHost(env, code);
      if (host && host !== uid) return { ok: false };
      await env.DB.batch([
        env.DB.prepare('INSERT INTO kart_rooms (code, host, at) VALUES (?1, ?2, ?3) ON CONFLICT(code) DO UPDATE SET host = ?2, at = ?3').bind(code, uid, now),
        ...(host ? [] : [env.DB.prepare('DELETE FROM kart_joins WHERE room = ?').bind(code)]),
      ]);
      return { ok: true };
    }
    if (method === 'DELETE') {
      if ((await roomHost(env, code)) !== uid) fail(403, 'not your room');
      await env.DB.batch([env.DB.prepare('DELETE FROM kart_rooms WHERE code = ?').bind(code), env.DB.prepare('DELETE FROM kart_joins WHERE room = ?').bind(code)]);
      return { ok: true };
    }
  }
  if (rest[1] !== 'joins') fail(404, 'not found');
  const host = await roomHost(env, code);
  if (rest.length === 2 && method === 'GET') {   // the host reads the friends waiting to join
    if (host !== uid) fail(403, 'not your room');
    const r = await env.DB.prepare('SELECT uid, offer, answer FROM kart_joins WHERE room = ? ORDER BY at LIMIT 20').bind(code).all();
    return { joins: r.results };
  }
  const who = rest[2] === 'me' ? uid : rest[2];
  if (!/^[0-9a-f]{40}$/.test(who || '')) fail(400, 'bad player');
  if (rest.length === 3) {
    if (method === 'PUT') {   // a friend leaves their connection offer
      if (who !== uid) fail(403, 'not you');
      if (!host) fail(404, 'no such room');
      if (!isStr(b.offer, 20000, 1)) fail(400, 'bad offer');
      await env.DB.prepare('INSERT INTO kart_joins (room, uid, offer, answer, at) VALUES (?1, ?2, ?3, NULL, ?4) ON CONFLICT(room, uid) DO UPDATE SET offer = ?3, answer = NULL, at = ?4')
        .bind(code, uid, b.offer, now).run();
      return { ok: true };
    }
    if (method === 'GET') {   // the friend waits for the host's answer
      if (who !== uid && host !== uid) fail(403, 'not you');
      const r = await env.DB.prepare('SELECT answer FROM kart_joins WHERE room = ? AND uid = ?').bind(code, who).first();
      return { answer: r ? r.answer : null };
    }
    if (method === 'DELETE') {
      if (who !== uid && host !== uid) fail(403, 'not you');
      await env.DB.prepare('DELETE FROM kart_joins WHERE room = ? AND uid = ?').bind(code, who).run();
      return { ok: true };
    }
  }
  if (rest.length === 4 && rest[3] === 'answer' && method === 'POST') {   // the host answers a friend
    if (host !== uid) fail(403, 'not your room');
    if (!isStr(b.answer, 20000, 1)) fail(400, 'bad answer');
    const r = await env.DB.prepare('UPDATE kart_joins SET answer = ? WHERE room = ? AND uid = ?').bind(b.answer, code, who).run();
    return { ok: r.meta.changes === 1 };
  }
  fail(404, 'not found');
}

// ---------------------------------------------------------------- admin desk
function setPath(obj, path, fn) {
  const keys = String(path).split('.');
  if (!keys.length || keys.length > 3 || keys.some((k) => !k || k.length > 120 || BAD_KEYS.has(k))) fail(400, 'bad field ' + path);
  let o = obj;
  for (const k of keys.slice(0, -1)) { if (!o[k] || typeof o[k] !== 'object' || Array.isArray(o[k])) o[k] = {}; o = o[k]; }
  const last = keys[keys.length - 1];
  const v = fn(o[last]);
  if (v === undefined) delete o[last]; else o[last] = v;
}
// one change to a code, like Firestore's update(): set fields, delete fields, add to or take from lists
function applyOp(c, op) {
  Object.entries(op.set || {}).forEach(([p, v]) => setPath(c, p, () => v));
  (op.del || []).forEach((p) => setPath(c, p, () => undefined));
  Object.entries(op.inc || {}).forEach(([p, n]) => setPath(c, p, (v) => (+v || 0) + (+n || 0)));
  Object.entries(op.union || {}).forEach(([p, l]) => setPath(c, p, (v) => { const a = Array.isArray(v) ? v.slice() : []; (l || []).forEach((x) => { if (!a.includes(x)) a.push(x); }); return a; }));
  Object.entries(op.remove || {}).forEach(([p, l]) => setPath(c, p, (v) => (Array.isArray(v) ? v.filter((x) => !(l || []).includes(x)) : [])));
  return c;
}
const normal = (code) => (/^[\d\s-]+$/.test(code) ? code.replace(/\D/g, '') : code);

async function adminApi(env, method, rest, b, req) {
  const who = await admin(req, env);
  const [what, act] = rest;
  if (what === 'me' && method === 'GET') return who;
  if (what === 'unseen' && method === 'GET') {
    const [a, m] = await env.DB.batch([env.DB.prepare('SELECT count(*) AS n FROM alerts WHERE seen = 0'), env.DB.prepare('SELECT count(*) AS n FROM messages WHERE seen = 0')]);
    return { alerts: a.results[0].n, msgs: m.results[0].n };
  }
  if (what === 'codes') {
    if (method === 'GET' && !act) {
      const r = await env.DB.prepare('SELECT id, data FROM codes ORDER BY created DESC').all();
      return { codes: r.results.map((x) => ({ id: x.id, ...JSON.parse(x.data) })) };
    }
    if (method === 'POST' && !act) {   // make new codes
      const list = b.codes;
      if (!Array.isArray(list) || !list.length || list.length > 500) fail(400, 'bad codes');
      const now = Date.now(), stmts = [], made = [];
      for (const x of list) {
        if (!isStr(x.code, 80, 6) || !isStr(x.label ?? '', 60)) fail(400, 'bad code');
        const games = (Array.isArray(x.games) ? x.games : []).filter(isGame);
        if (!games.length) fail(400, 'no games');
        const id = await sha256(normal(x.code));
        const c = { code: x.code, label: x.label || '', game: games[0], games, once: !!x.once, createdAt: now, claimedBy: null, claimedAt: null, revoked: false, plays: 0, lastSeen: null };
        stmts.push(env.DB.prepare('INSERT INTO codes (id, data, created) VALUES (?, ?, ?)').bind(id, JSON.stringify(c), now));
        made.push({ id, ...c });
      }
      await env.DB.batch(stmts);
      return { codes: made };
    }
    if (method === 'POST' && act === 'update') {   // { ops: [{ id, set, del, inc, union, remove }] }
      const ops = b.ops;
      if (!Array.isArray(ops) || !ops.length || ops.length > 1000) fail(400, 'bad ops');
      const stmts = [];
      for (const op of ops) {
        const c = isHash(op.id) && await getDoc(env, 'codes', op.id);
        if (!c) fail(404, 'no such code');
        stmts.push(putCode(env, op.id, applyOp(c, op)));
      }
      await env.DB.batch(stmts);
      return { ok: true };
    }
    if (method === 'POST' && act === 'delete') return { ok: await removeIds(env, 'codes', b.ids) };
  }
  if (what === 'messages' || what === 'alerts') {
    if (method === 'GET' && !act) {
      const r = await env.DB.prepare(`SELECT id, data FROM ${what} ORDER BY at DESC LIMIT ?`).bind(what === 'messages' ? 100 : 50).all();
      return { [what]: r.results.map((x) => ({ id: x.id, ...JSON.parse(x.data) })) };
    }
    if (method === 'POST' && act === 'seen') {
      const ids = okIds(b.ids);
      await env.DB.batch(ids.map((id) => env.DB.prepare(`UPDATE ${what} SET seen = 1, data = json_set(data, '$.seen', json('true')) WHERE id = ?`).bind(id)));
      return { ok: true };
    }
    if (method === 'POST' && act === 'delete') return { ok: await removeIds(env, what, b.ids) };
  }
  if (what === 'import' && method === 'POST') return importAll(env, b);
  fail(404, 'not found');
}
const okIds = (ids) => { if (!Array.isArray(ids) || !ids.length || ids.length > 1000 || !ids.every((x) => isStr(x, 100, 1))) fail(400, 'bad ids'); return ids; };
async function removeIds(env, table, ids) {
  await env.DB.batch(okIds(ids).map((id) => env.DB.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(id)));
  return true;
}

// copy everything over from Firebase (the admin page downloads it from Firestore and sends it here).
// Codes already here are left alone, so running it twice is safe.
async function importAll(env, b) {
  const stmts = [], n = { codes: 0, messages: 0, alerts: 0 };
  for (const x of b.codes || []) {
    if (!isHash(x.id)) continue;
    const { id, ...c } = x;
    if (typeof c.claimedBy === 'string' && c.claimedBy && !c.claimedBy.startsWith('legacy:')) c.claimedBy = 'legacy:' + c.claimedBy;
    stmts.push(env.DB.prepare('INSERT OR IGNORE INTO codes (id, data, created) VALUES (?, ?, ?)').bind(id, JSON.stringify(c), +c.createdAt || 0));
    n.codes++;
  }
  for (const t of ['messages', 'alerts']) for (const x of b[t] || []) {
    if (!isStr(x.id, 100, 1)) continue;
    const { id, ...m } = x;
    stmts.push(env.DB.prepare(`INSERT OR IGNORE INTO ${t} (id, data, at, seen) VALUES (?, ?, ?, ?)`).bind(id, JSON.stringify(m), +m.at || 0, m.seen ? 1 : 0));
    n[t]++;
  }
  for (let i = 0; i < stmts.length; i += 200) await env.DB.batch(stmts.slice(i, i + 200));
  return n;
}

// ---------------------------------------------------------------- the door
function cors(req, env) {
  const origin = req.headers.get('origin');
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (origin && !allowed.includes(origin)) return null;
  return origin ? { 'access-control-allow-origin': origin, vary: 'origin', 'access-control-allow-headers': 'content-type, x-player, authorization',
    'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS', 'access-control-max-age': '86400' } : {};
}
const json = (data, status, head) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...head } });

async function route(req, env) {
  const url = new URL(req.url), method = req.method;
  const parts = url.pathname.replace(/^\/+|\/+$/g, '').split('/');
  if (parts[0] !== 'api') fail(404, 'not found');
  const [, area, ...rest] = parts;
  let b = {};
  if (method === 'POST' || method === 'PUT') {
    const max = area === 'admin' && rest[0] === 'import' ? 8e6 : 100000;
    const text = await req.text();
    if (text.length > max) fail(413, 'too big');
    try { b = text ? JSON.parse(text) : {}; } catch (e) { fail(400, 'bad JSON'); }
    if (!b || typeof b !== 'object' || Array.isArray(b)) fail(400, 'bad JSON');
  }
  const ip = req.headers.get('cf-connecting-ip') || 'local';
  if (area === 'ping') return { ok: true };
  if (area === 'admin') {
    if (rest[0] === 'login' && method === 'POST') {
      if (await tooMany(env, 'login:' + ip, 20, 10 * MIN)) fail(429, 'too many tries');
      const who = await checkGoogle(env, b.credential);
      if (who.email.toLowerCase() !== String(env.ADMIN_EMAIL).toLowerCase()) return { ok: false, email: who.email };
      return { ok: true, token: await makeSession(env, who), me: who };
    }
    return adminApi(env, method, rest, b, req);
  }
  const uid = await playerId(req);
  if (area === 'me' && method === 'GET') return { uid };
  if (area === 'check' && method === 'POST') return checkCode(env, uid, ip, b);
  if (area === 'saved' && method === 'POST') return checkSaved(env, uid, b);
  if (area === 'message' && method === 'POST') return message(env, uid, ip, b);
  if (area === 'kart') return kart(env, uid, method, rest, b);
  if (area === 'code' && rest.length === 1 && method === 'GET') return control(env, uid, rest[0], url.searchParams.get('game'));
  if (area === 'code' && rest.length === 2 && method === 'POST') {
    if (rest[1] === 'played') return played(env, uid, rest[0]);
    if (rest[1] === 'flew') return flew(env, uid, rest[0], b);
    if (rest[1] === 'status') return report(env, uid, rest[0], b);
  }
  fail(404, 'not found');
}

export default {
  async fetch(req, env) {
    const head = cors(req, env);
    if (!head) return json({ error: 'this website may not use the access server' }, 403, {});
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: head });
    try { return json(await route(req, env), 200, head); }
    catch (e) {
      if (e instanceof Fail) return json({ error: e.message }, e.status, head);
      console.error(e);
      return json({ error: 'server error' }, 500, head);
    }
  },
  // once an hour: forget old Karts rooms and old guess counters
  async scheduled(event, env) {
    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare('DELETE FROM kart_rooms WHERE at < ?').bind(now - ROOM_LIFE),
      env.DB.prepare('DELETE FROM kart_joins WHERE at < ?').bind(now - ROOM_LIFE),
      env.DB.prepare('DELETE FROM hits WHERE until < ?').bind(now),
    ]);
  },
};
