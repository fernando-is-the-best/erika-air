// Tests for the Delta access server, run on this computer with a pretend Cloudflare (Miniflare) and an empty database.
//   cd cloudflare && npm i --no-save miniflare@4 && node test.mjs
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
import { webcrypto as wc } from 'node:crypto';
import assert from 'node:assert/strict';

const here = (p) => new URL(p, import.meta.url);
const enc = new TextEncoder();
const b64u = (b) => Buffer.from(b).toString('base64url');
const sha = async (s) => Buffer.from(await wc.subtle.digest('SHA-256', enc.encode(s))).toString('hex');

// a pretend Google: our own key signs the sign-in tokens
const kp = await wc.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pub = { ...(await wc.subtle.exportKey('jwk', kp.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
async function googleToken(claims) {
  const h = b64u(JSON.stringify({ alg: 'RS256', kid: 'k1', typ: 'JWT' }));
  const p = b64u(JSON.stringify({ iss: 'https://accounts.google.com', aud: 'client-1', exp: Math.floor(Date.now() / 1000) + 600, email_verified: true, ...claims }));
  return h + '.' + p + '.' + b64u(await wc.subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, enc.encode(h + '.' + p)));
}

const mf = new Miniflare({
  modules: true, scriptPath: here('./src/worker.js').pathname, compatibilityDate: '2026-08-01',
  d1Databases: ['DB'],
  bindings: { ALLOWED_ORIGINS: 'https://site.test', ADMIN_EMAIL: 'boss@example.com', GOOGLE_CLIENT_ID: 'client-1',
    SESSION_SECRET: 'test-secret-test-secret-123456', TEST_GOOGLE_JWKS: JSON.stringify({ keys: [pub] }) },
});
const db = await mf.getD1Database('DB');
for (const s of readFileSync(here('./schema.sql'), 'utf8').replace(/--.*$/gm, '').split(';').map((x) => x.trim()).filter(Boolean)) await db.prepare(s).run();

const ORIGIN = 'https://site.test';
async function call(method, path, body, head = {}) {
  const r = await mf.dispatchFetch('https://api.test/api/' + path, { method, headers: { origin: ORIGIN, 'content-type': 'application/json', ...head }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
}
const player = (k) => ({ 'x-player': k.padEnd(40, 'x') });
const P1 = player('alice'), P2 = player('bob');
let ok = 0;
const test = async (name, fn) => { await fn(); ok++; console.log('ok', name); };

await test('other websites are turned away', async () => {
  const r = await mf.dispatchFetch('https://api.test/api/ping', { headers: { origin: 'https://evil.test' } });
  assert.equal(r.status, 403);
});
await test('no player key, no entry', async () => { assert.equal((await call('POST', 'check', { hash: 'a'.repeat(64), game: 'air' })).status, 401); });

// ---- admin
let T;
await test('admin: wrong Google account is refused', async () => {
  const r = await call('POST', 'admin/login', { credential: await googleToken({ email: 'kid@example.com' }) });
  assert.equal(r.body.ok, false);
});
await test('admin: token for another site is refused', async () => {
  const r = await call('POST', 'admin/login', { credential: await googleToken({ email: 'boss@example.com', aud: 'other' }) });
  assert.equal(r.status, 401);
});
await test('admin: forged signature is refused', async () => {
  const t = (await googleToken({ email: 'boss@example.com' })).split('.');
  t[1] = b64u(JSON.stringify({ iss: 'https://accounts.google.com', aud: 'client-1', exp: 9e9, email_verified: true, email: 'boss@example.com' }));
  assert.equal((await call('POST', 'admin/login', { credential: t.join('.') })).status, 401);
});
await test('admin: Fernando signs in', async () => {
  const r = await call('POST', 'admin/login', { credential: await googleToken({ email: 'Boss@example.com', name: 'Boss' }) });
  assert.equal(r.body.ok, true); T = { authorization: 'Bearer ' + r.body.token };
  assert.equal((await call('GET', 'admin/me', null, T)).body.name, 'Boss');
});
await test('admin: players cannot use the desk', async () => {
  assert.equal((await call('GET', 'admin/codes', null, P1)).status, 401);
  assert.equal((await call('GET', 'admin/codes', null, { authorization: 'Bearer ' + T.authorization.slice(7, -3) + 'abc' })).status, 401);
});

const CODE = 'ABCD-EFGH-IJKL-MNOP-QRST-UVWX-YZ12-3', ONCE = '1234567890';
let H, HO;
await test('admin: make codes', async () => {
  const r = await call('POST', 'admin/codes', { codes: [{ code: CODE, label: 'Sam', games: ['air', 'kart'] }, { code: ONCE, games: ['race'], once: true }] }, T);
  assert.equal(r.status, 200); H = r.body.codes[0].id; HO = r.body.codes[1].id;
  assert.equal(H, await sha(CODE)); assert.equal(HO, await sha(ONCE));
  assert.equal((await call('GET', 'admin/codes', null, T)).body.codes.length, 2);
});

// ---- players
await test('player: wrong code', async () => { assert.equal((await call('POST', 'check', { hash: await sha('nope'), game: 'air' }, P1)).body.why, 'invalid'); });
await test('player: right code, wrong game', async () => {
  const r = await call('POST', 'check', { hash: H, game: 'boat' }, P1); assert.equal(r.body.why, 'wrong-game'); assert.deepEqual(r.body.games, ['air', 'kart']);
});
await test('player: first player owns the code', async () => {
  assert.equal((await call('POST', 'check', { hash: H, game: 'air' }, P1)).body.ok, true);
  assert.equal((await call('POST', 'check', { hash: H, game: 'kart' }, P1)).body.ok, true);
  assert.equal((await call('POST', 'saved', { hash: H, game: 'kart' }, P1)).body.ok, true);
});
await test('player: a second player is turned away and Fernando gets an alert', async () => {
  assert.equal((await call('POST', 'check', { hash: H, game: 'air' }, P2)).body.why, 'taken');
  assert.equal((await call('POST', 'saved', { hash: H, game: 'air' }, P2)).body.ok, false);
  assert.equal((await call('POST', 'check', { hash: H, game: 'air' }, P2)).body.why, 'taken');   // only one alert per 10 min
  assert.equal((await call('GET', 'admin/unseen', null, T)).body.alerts, 1);
  const a = (await call('GET', 'admin/alerts', null, T)).body.alerts; assert.equal(a[0].code, H);
});
await test('player: one-time code works once', async () => {
  assert.deepEqual((await call('POST', 'check', { hash: HO, game: 'race' }, P2)).body, { ok: true, once: true });
  assert.equal((await call('POST', 'check', { hash: HO, game: 'race' }, P1)).body.why, 'once-used');
  assert.equal((await call('POST', 'saved', { hash: HO, game: 'race' }, P2)).body.ok, false);   // never kept
});
await test('player: plays, planes flown and reports', async () => {
  await call('POST', 'code/' + H + '/played', {}, P1); await call('POST', 'code/' + H + '/played', {}, P1);
  await call('POST', 'code/' + H + '/flew', { name: 'F-14A Tomcat' }, P1);
  assert.equal((await call('POST', 'code/' + H + '/status', { game: 'kart', st: { credits: 50, owned: ['k1'], applied: [] } }, P1)).status, 200);
  assert.equal((await call('POST', 'code/' + H + '/status', { game: 'kart', st: { credits: 'lots', owned: [], applied: [] } }, P1)).status, 400);
  assert.equal((await call('POST', 'code/' + H + '/played', {}, P2)).status, 403);   // not their code
  const c = (await call('GET', 'admin/codes', null, T)).body.codes.find((x) => x.id === H);
  assert.equal(c.plays, 2); assert.equal(c.fleet['F-14A Tomcat'], 1); assert.equal(c.status_kart.credits, 50); assert.equal(c.status, undefined);
});
await test('admin: grants and blocks reach the right game', async () => {
  await call('POST', 'admin/codes/update', { ops: [{ id: H, set: { 'grants_kart.g1': { credits: 100, at: 1 } }, union: { blocked: ['f14'] } }] }, T);
  const k = (await call('GET', 'code/' + H + '?game=kart', null, P1)).body, a = (await call('GET', 'code/' + H + '?game=air', null, P1)).body;
  assert.deepEqual(k.grants, { g1: { credits: 100, at: 1 } }); assert.deepEqual(k.blocked, []); assert.deepEqual(a.blocked, ['f14']);
  assert.equal((await call('GET', 'code/' + H + '?game=kart', null, P2)).body.ok, false);
  await call('POST', 'admin/codes/update', { ops: [{ id: H, del: ['grants_kart.g1'], remove: { blocked: ['f14'] } }] }, T);
  assert.deepEqual((await call('GET', 'code/' + H + '?game=air', null, P1)).body.blocked, []);
  assert.equal((await call('POST', 'admin/codes/update', { ops: [{ id: H, set: { '__proto__.x': 1 } }] }, T)).status, 400);
});
await test('admin: turning a code off locks the player out', async () => {
  await call('POST', 'admin/codes/update', { ops: [{ id: H, set: { revoked: true } }] }, T);
  assert.equal((await call('GET', 'code/' + H + '?game=air', null, P1)).body.ok, false);
  assert.equal((await call('POST', 'saved', { hash: H, game: 'air' }, P1)).body.why, 'off');
  await call('POST', 'admin/codes/update', { ops: [{ id: H, set: { revoked: false } }] }, T);
});

// ---- messages
await test('messages: anyone can send, only Fernando can read', async () => {
  assert.equal((await call('POST', 'message', { kind: 'code', game: 'train', name: 'Ana', contact: '', text: '' }, P1)).status, 200);
  assert.equal((await call('POST', 'message', { kind: 'msg', game: 'train', name: 'Ana', text: '' }, P1)).status, 400);
  assert.equal((await call('POST', 'message', { kind: 'msg', game: 'nope', name: 'Ana', text: 'hi' }, P1)).status, 400);
  assert.equal((await call('GET', 'admin/messages', null, P1)).status, 401);
  const m = (await call('GET', 'admin/messages', null, T)).body.messages; assert.equal(m.length, 1); assert.equal(m[0].name, 'Ana');
  await call('POST', 'admin/messages/seen', { ids: [m[0].id] }, T);
  assert.equal((await call('GET', 'admin/unseen', null, T)).body.msgs, 0);
  await call('POST', 'admin/messages/delete', { ids: [m[0].id] }, T);
  assert.equal((await call('GET', 'admin/messages', null, T)).body.messages.length, 0);
});

// ---- Karts rooms
await test('karts: make a room, join, answer, close', async () => {
  assert.equal((await call('PUT', 'kart/ABCD', {}, P1)).body.ok, true);
  assert.equal((await call('PUT', 'kart/ABCD', {}, P2)).body.ok, false);   // someone else's room
  const me1 = (await call('GET', 'me', null, P1)).body.uid, me2 = (await call('GET', 'me', null, P2)).body.uid;
  assert.equal((await call('GET', 'kart/ABCD', null, P2)).body.host, me1);
  assert.equal((await call('PUT', 'kart/ZZZZ/joins/me', { offer: 'x' }, P2)).status, 404);
  assert.equal((await call('PUT', 'kart/ABCD/joins/me', { offer: 'offer-sdp' }, P2)).status, 200);
  assert.equal((await call('GET', 'kart/ABCD/joins', null, P2)).status, 403);   // only the host lists
  const j = (await call('GET', 'kart/ABCD/joins', null, P1)).body.joins; assert.equal(j[0].uid, me2); assert.equal(j[0].offer, 'offer-sdp');
  assert.equal((await call('POST', 'kart/ABCD/joins/' + me2 + '/answer', { answer: 'nope' }, P2)).status, 403);
  await call('POST', 'kart/ABCD/joins/' + me2 + '/answer', { answer: 'answer-sdp' }, P1);
  assert.equal((await call('GET', 'kart/ABCD/joins/me', null, P2)).body.answer, 'answer-sdp');
  await call('DELETE', 'kart/ABCD/joins/me', null, P2);
  assert.equal((await call('DELETE', 'kart/ABCD', null, P2)).status, 403);
  await call('DELETE', 'kart/ABCD', null, P1);
  assert.equal((await call('GET', 'kart/ABCD', null, P2)).body.host, null);
});

// ---- copying over from Firebase
await test('import: old codes come over and their owner keeps them', async () => {
  const OLD = 'OLD0-CODE-FROM-FIRE-BASE-0000-0000-0', HOLD = await sha(OLD);
  const r = await call('POST', 'admin/import', { codes: [{ id: HOLD, code: OLD, games: ['boat'], game: 'boat', claimedBy: 'fbUid123', createdAt: 5, plays: 7 }, { id: H, code: 'should not overwrite' }],
    messages: [{ id: 'm1', kind: 'msg', game: 'air', name: 'Old', text: 'hello', at: 3, seen: false }], alerts: [] }, T);
  assert.deepEqual(r.body, { codes: 2, messages: 1, alerts: 0 });
  assert.equal((await call('GET', 'admin/codes', null, T)).body.codes.find((x) => x.id === H).code, CODE);
  // someone typing the old code is turned away; the owner's browser that had it saved takes it over
  assert.equal((await call('POST', 'check', { hash: HOLD, game: 'boat' }, P2)).body.why, 'taken');
  assert.equal((await call('POST', 'saved', { hash: HOLD, game: 'boat' }, P1)).body.ok, true);
  assert.equal((await call('POST', 'saved', { hash: HOLD, game: 'boat' }, P2)).body.ok, false);
  assert.equal((await call('GET', 'code/' + HOLD + '?game=boat', null, P1)).body.ok, true);
});

await test('guessing codes is slowed down', async () => {
  let last;
  for (let i = 0; i < 45; i++) last = (await call('POST', 'check', { hash: await sha('guess' + i), game: 'air' }, P2)).body.why;
  assert.equal(last, 'slow-down');
});

await test('admin: delete a code', async () => {
  await db.prepare('DELETE FROM hits').run();   // the guessing test above slowed this computer down
  await call('POST', 'admin/codes/delete', { ids: [HO] }, T);
  assert.equal((await call('POST', 'check', { hash: HO, game: 'race' }, P1)).body.why, 'invalid');
});

await mf.dispose();
console.log('\nall ' + ok + ' tests passed');
