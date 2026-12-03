// Talks to the Delta access server on Cloudflare (cloudflare/src/worker.js). Takes the place of the Firebase library.
// window.DELTA_CLOUD (cloud-config.js) says where the server is and which Google sign-in button the admin page uses.
//   DeltaCloud.player   calls made as this browser's player (codes, reports, messages, Karts rooms)
//   DeltaCloud.admin    calls made as Fernando after the Google sign-in on the admin page
(function () {
  const cfg = window.DELTA_CLOUD || {};
  const API = String(cfg.api || '').replace(/\/+$/, '');
  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* storage unavailable */ } },
  };

  // this browser's player key: made once, kept in the browser. The server only ever stores a fingerprint of it.
  function playerKey() {
    let k = ls.get('delta.player');
    if (!k || !/^[A-Za-z0-9_-]{32,128}$/.test(k)) {
      const b = crypto.getRandomValues(new Uint8Array(32));
      k = btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      ls.set('delta.player', k);
    }
    return k;
  }

  // an error with a code like Firebase's, so the pages can tell "no internet" from "not allowed"
  function err(code, msg) { const e = new Error(msg || code); e.code = code; return e; }
  async function call(method, path, body, head) {
    if (!API) throw err('not-configured', 'cloud-config.js has no server address');
    let r;
    try {
      r = await fetch(API + '/api/' + path, { method, headers: Object.assign({ 'content-type': 'application/json' }, head), body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
    } catch (e) { throw err('unavailable', 'Could not reach the access server'); }
    const data = await r.json().catch(() => ({}));
    if (r.ok) return data;
    throw err(r.status === 401 ? 'unauthenticated' : r.status === 403 ? 'permission-denied' : r.status === 429 ? 'resource-exhausted' : r.status >= 500 ? 'unavailable' : 'invalid-argument', data.error);
  }
  const asPlayer = (m, p, b) => call(m, p, b, { 'x-player': playerKey() });

  const player = {
    uid: () => asPlayer('GET', 'me').then((r) => r.uid),
    check: (hash, game, quiet) => asPlayer('POST', 'check', { hash, game, quiet: !!quiet }),
    saved: (hash, game) => asPlayer('POST', 'saved', { hash, game }),
    control: (hash, game) => asPlayer('GET', 'code/' + hash + '?game=' + encodeURIComponent(game)),
    played: (hash) => asPlayer('POST', 'code/' + hash + '/played', {}),
    flew: (hash, name) => asPlayer('POST', 'code/' + hash + '/flew', { name }),
    status: (hash, game, st) => asPlayer('POST', 'code/' + hash + '/status', { game, st }),
    message: (m) => asPlayer('POST', 'message', m),
  };

  // Karts online rooms, in the shape kart.html expects (window.__kartSig). Answers are checked every second or so.
  let myUid = null;
  const kartSig = {
    async uid() { if (!myUid) myUid = await player.uid(); return myUid; },
    async makeRoom(code) { return (await asPlayer('PUT', 'kart/' + code, {})).ok; },
    async hostOf(code) { return (await asPlayer('GET', 'kart/' + code)).host; },
    onJoins(code, fn) {
      let on = true; const seen = new Set();
      (async function loop() {
        while (on) {
          try { (await asPlayer('GET', 'kart/' + code + '/joins')).joins.forEach((j) => { const k = j.uid + ':' + j.offer.length + ':' + !!j.answer; if (!seen.has(k)) { seen.add(k); fn(j.uid, j); } }); } catch (e) { /* try again */ }
          await new Promise((r) => setTimeout(r, 1200));
        }
      })();
      return () => { on = false; };
    },
    async sendOffer(code, uid, sdp) { await asPlayer('PUT', 'kart/' + code + '/joins/me', { offer: sdp }); },
    onAnswer(code, uid, fn) {
      let on = true;
      (async function loop() {
        while (on) {
          try { const a = (await asPlayer('GET', 'kart/' + code + '/joins/me')).answer; if (a) { on = false; fn(a); return; } } catch (e) { /* try again */ }
          await new Promise((r) => setTimeout(r, 1000));
        }
      })();
      return () => { on = false; };
    },
    async sendAnswer(code, uid, sdp) { await asPlayer('POST', 'kart/' + code + '/joins/' + uid + '/answer', { answer: sdp }); },
    async done(code, uid) { await asPlayer('DELETE', 'kart/' + code + '/joins/' + uid).catch(() => {}); },
    async closeRoom(code) { await asPlayer('DELETE', 'kart/' + code).catch(() => {}); },
  };

  // Fernando's admin sign-in: Google gives the admin page a sign-in token, the server checks it and hands back its own
  // pass for 30 days, kept in this browser
  const TOK = 'delta.admin.token';
  const asAdmin = (m, p, b) => { const t = ls.get(TOK); if (!t) return Promise.reject(err('unauthenticated', 'not signed in')); return call(m, p, b, { authorization: 'Bearer ' + t }); };
  const admin = {
    signedIn: () => !!ls.get(TOK),
    async login(credential) { const r = await call('POST', 'admin/login', { credential }); if (r.ok) ls.set(TOK, r.token); return r; },
    signOut() { ls.set(TOK, null); },
    // is this browser signed in as the admin? A refusal signs it out; no internet keeps the pass
    async me() {
      if (!ls.get(TOK)) return null;
      try { return await asAdmin('GET', 'admin/me'); }
      catch (e) { if (e.code === 'unauthenticated' || e.code === 'permission-denied') { ls.set(TOK, null); return null; } throw e; }
    },
    codes: () => asAdmin('GET', 'admin/codes').then((r) => r.codes),
    make: (codes) => asAdmin('POST', 'admin/codes', { codes }).then((r) => r.codes),
    update: (ops) => asAdmin('POST', 'admin/codes/update', { ops }),
    remove: (ids) => asAdmin('POST', 'admin/codes/delete', { ids }),
    list: (what) => asAdmin('GET', 'admin/' + what).then((r) => r[what]),
    seen: (what, ids) => asAdmin('POST', 'admin/' + what + '/seen', { ids }),
    drop: (what, ids) => asAdmin('POST', 'admin/' + what + '/delete', { ids }),
    unseen: () => asAdmin('GET', 'admin/unseen'),
    importAll: (data) => asAdmin('POST', 'admin/import', data),
  };

  window.DeltaCloud = { ready: !!API, googleClientId: cfg.googleClientId || '', player, admin, kartSig };
  if (API && !window.__kartSig) window.__kartSig = kartSig;
})();
