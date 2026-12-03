// One-day games (Fernando's idea, 2026-12-03): each game has its own special game that is new every day and gone at midnight.
// A game opens it with ?day=<today> in the address (the home page's daily cards link there). This file holds the shared parts:
// today's seed and twist, the things to collect (coins, rings, gates, signs) drawn in the game's own 3D scene,
// the timer and score on screen, the end screen, and the saved result the home page reads for stars and the streak.
// Each game still drives its own vehicle; it just calls DayPlay.create(...) and then .step(dt, position, extra) every frame.
(() => {
  const KEY = 'erika.dayplay';
  const pad = (n) => String(n).padStart(2, '0');
  const dayStr = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const today = () => dayStr(new Date());
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const rng = (str) => { let h = hash(str); return () => { h = h + 0x6D2B79F5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  const get = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && v.day === today() ? v : { day: today(), games: {} }; } catch (e) { return { day: today(), games: {} }; } };
  const put = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* storage blocked */ } };
  const param = () => { try { return new URLSearchParams(location.search).get('day'); } catch (e) { return null; } };

  // the twist of the day for a game: same for everyone, different every day
  const TWISTS = {
    night: { name: 'Night run', sub: 'It is dark. Follow the glow.' },
    giant: { name: 'Giant targets', sub: 'Everything is twice as big, but there is less time.' },
    rush: { name: 'Rush hour', sub: 'Short clock. Every catch adds 3 seconds.' },
    gold: { name: 'Gold fever', sub: 'Gold ones are worth 5 points.' },
    sunset: { name: 'Sunset', sub: 'A calm evening. Lots of time, lots to catch.' },
  };
  const twistOf = (game, day) => { const k = Object.keys(TWISTS); return k[Math.floor(rng('twist-' + game + '-' + (day || today()))() * k.length)]; };

  let css = false;
  function addCss() {
    if (css) return; css = true;
    const s = document.createElement('style');
    s.textContent = `
.dp-hud{position:fixed;left:50%;top:max(10px,env(safe-area-inset-top));transform:translateX(-50%);z-index:60;display:flex;gap:16px;align-items:center;padding:8px 18px;border-radius:999px;
  background:rgba(8,10,16,.72);border:1px solid rgba(255,211,77,.45);color:#fff;font:700 15px Inter,system-ui,sans-serif;-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);pointer-events:none;white-space:nowrap}
.dp-hud .h{font:600 13px Inter,sans-serif;color:#cfd8e3}.dp-hud b{font:800 22px "Saira Condensed","Arial Narrow",sans-serif;color:#ffd34d;margin-left:4px}.dp-hud .t.low b{color:#ff5a5a}.dp-hud .n{font:600 11px Inter,sans-serif;letter-spacing:.18em;text-transform:uppercase;color:#ffd34d}
.dp-pop{position:fixed;left:50%;top:34%;transform:translateX(-50%);z-index:61;font:800 34px "Saira Condensed","Arial Narrow",sans-serif;color:#ffd34d;text-shadow:0 4px 20px rgba(0,0,0,.6);pointer-events:none;opacity:0;transition:opacity .25s}
.dp-pop.on{opacity:1}.dp-pop.bad{color:#ff5a5a}
.dp-end{position:fixed;inset:0;z-index:70;display:grid;place-items:center;background:rgba(4,6,10,.72);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);font:15px/1.5 Inter,system-ui,sans-serif;color:#f2f5f8;padding:16px}
.dp-end .box{width:min(440px,100%);text-align:center;display:grid;gap:10px;padding:26px 22px;border-radius:24px;background:rgba(14,18,26,.94);border:1px solid rgba(255,211,77,.4)}
.dp-end .k{font:600 11px Inter,sans-serif;letter-spacing:.22em;text-transform:uppercase;color:#ffd34d}.dp-end h2{margin:0;font:800 40px/1 "Saira Condensed","Arial Narrow",sans-serif;text-transform:uppercase}
.dp-end .st{font-size:34px;color:#ffd34d;letter-spacing:6px}.dp-end .st i{font-style:normal;color:rgba(255,255,255,.18)}.dp-end p{margin:0;color:#b4bfcb}
.dp-end .row{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:8px}.dp-end button,.dp-end a{font:800 13px Inter,sans-serif;letter-spacing:.12em;text-transform:uppercase;padding:12px 20px;border-radius:999px;border:0;cursor:pointer;text-decoration:none}
.dp-end .go{background:linear-gradient(135deg,#ffd34d,#fff0b3);color:#071019}.dp-end .gh{background:transparent;color:#fff;box-shadow:inset 0 0 0 1px rgba(255,255,255,.35)}
.dp-arrow{position:fixed;z-index:59;width:0;height:0;border-left:16px solid transparent;border-right:16px solid transparent;border-bottom:34px solid #ffd34d;filter:drop-shadow(0 0 10px rgba(255,211,77,.8));pointer-events:none;margin:-17px 0 0 -16px}
.dp-intro .box{border-color:rgba(255,211,77,.6)}`;
    document.head.appendChild(s);
  }

  function mesh(THREE, t, glow) {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: t.col || 0xffc21a, transparent: true, opacity: .95, fog: !glow, toneMapped: false });
    if (t.kind === 'coin') { const sp = new THREE.Group(); g.add(sp); g.userData.spin = sp; const m = new THREE.Mesh(new THREE.CylinderGeometry(t.r * .62, t.r * .62, t.r * .16, 24), mat); m.rotation.x = Math.PI / 2; sp.add(m);
      const s = new THREE.Mesh(new THREE.CylinderGeometry(t.r * .4, t.r * .4, t.r * .2, 24), new THREE.MeshBasicMaterial({ color: 0xfff1a0, fog: !glow, toneMapped: false })); s.rotation.x = Math.PI / 2; sp.add(s);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(t.r * .1, t.r * .25, 16, 8, 1, true), new THREE.MeshBasicMaterial({ color: t.col || 0xffc21a, transparent: true, opacity: .32, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
      beam.position.y = 8; g.add(beam); g.userData.beam = beam; }   // a light beam so you can find it from far away
    else if (t.kind === 'gate' || t.kind === 'sign') {   // two posts and a banner across the top
      const w = t.r, h = t.h || t.r * .9, post = new THREE.CylinderGeometry(t.r * .05, t.r * .05, h, 8);
      [-1, 1].forEach((s) => { const p = new THREE.Mesh(post, mat); p.position.set(s * w, h / 2, 0); g.add(p); });
      const b = new THREE.Mesh(new THREE.BoxGeometry(w * 2.1, h * .22, t.r * .05), mat); b.position.y = h; g.add(b);
      if (t.label) { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#10141c'; x.fillRect(0, 0, 256, 64); x.fillStyle = '#ffd34d'; x.font = 'bold 44px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t.label, 128, 34);
        const tex = new THREE.CanvasTexture(c), pl = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.6, h * .4), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, fog: !glow })); pl.position.set(0, h, t.r * .04); g.add(pl); g.userData.label = pl; }
    } else if (t.kind === 'balloon') {   // a balloon on a string
      const cols = [0xff3d5a, 0x3da5ff, 0x46d98a, 0xffc21a, 0xb36bff, 0xff8a1a];
      mat.color.setHex(t.col || cols[(Math.abs(Math.round(t.x * 7 + t.z * 3))) % cols.length]);
      const m = new THREE.Mesh(new THREE.SphereGeometry(t.r * .75, 18, 14), mat); m.scale.y = 1.18; g.add(m);
      const k = new THREE.Mesh(new THREE.ConeGeometry(t.r * .12, t.r * .2, 8), mat); k.position.y = -t.r * .92; k.rotation.x = Math.PI; g.add(k);
      const sline = new THREE.Mesh(new THREE.CylinderGeometry(t.r * .015, t.r * .015, t.r * 1.6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: !glow })); sline.position.y = -t.r * 1.8; g.add(sline);
    } else { const m = new THREE.Mesh(new THREE.TorusGeometry(t.r, t.r * .13, 12, 40), mat); g.add(m); }
    g.userData.mat = mat; g.position.set(t.x, t.y, t.z);
    if (t.face) g.lookAt(t.x + t.face[0], t.y + t.face[1], t.z + t.face[2]);
    return g;
  }

  const DayPlay = {
    today, rng, twistOf, TWISTS, hash,
    // is this page opened as today's one-day game? An old link from another day is not
    active() { const p = param(); return p != null && (p === '' || p === '1' || p === today()); },
    url(page) { return page + '?day=' + today(); },
    result(game) { return get().games[game] || null; },
    save(game, score, stars, title) {
      const v = get(), o = v.games[game] || { best: 0, stars: 0, plays: 0 };
      o.plays++; o.title = title; if (score > o.best) o.best = score; if (stars > o.stars) o.stars = stars; v.games[game] = o; put(v); return o;
    },
    // opts: game, title, how, THREE, scene, targets [{x,y,z,r,kind,face,gold,label,min}], time (s), stars [n1,n2,n3], onRetry(), glow (bright at night)
    create(o) {
      addCss();
      const d = { o, score: 0, t: o.time, left: o.time, n: 0, on: false, over: false, items: [], spin: 0, popT: 0 };
      const hud = document.createElement('div'); hud.className = 'dp-hud'; hud.innerHTML = '<span class="n">' + o.title + '</span><span class="t">Time<b></b></span><span>Score<b></b></span><span class="h" hidden></span>';
      const pop = document.createElement('div'); pop.className = 'dp-pop';
      const arrow = document.createElement('div'); arrow.className = 'dp-arrow'; arrow.hidden = true;
      document.body.append(hud, pop, arrow);
      o.targets.forEach((t, i) => { const m = mesh(o.THREE, t, o.glow); m.userData.i = i; o.scene.add(m); d.items.push({ t, m, got: false }); });
      const paint = () => { const s = Math.max(0, d.left); hud.querySelector('.t b').textContent = Math.floor(s / 60) + ':' + pad(Math.floor(s % 60)); hud.querySelector('.t').classList.toggle('low', s < 10); hud.querySelectorAll('b')[1].textContent = d.score; };
      paint();
      d.hint = (txt) => { const h = hud.querySelector('.h'); h.hidden = !txt; if (txt && h.textContent !== txt) h.textContent = txt; };
      // an arrow at the edge of the screen pointing to a target that is off screen (cam: the game's camera)
      d.point = (cam, it) => {
        if (!it || it.got || d.over) { arrow.hidden = true; return; }
        it.m.updateMatrixWorld(); const v = new o.THREE.Vector3().setFromMatrixPosition(it.m.matrixWorld).project(cam);
        let x = v.x, y = v.y; const behind = v.z > 1; if (behind) { x = -x; y = -y; }
        if (!behind && Math.abs(x) < .92 && Math.abs(y) < .9) { arrow.hidden = true; return; }
        const k = Math.min(.88 / Math.max(Math.abs(x), 1e-6), .74 / Math.max(Math.abs(y), 1e-6)); x *= k; y *= k;   // stay inside the screen and below the score bar
        arrow.hidden = false; arrow.style.left = ((x + 1) / 2 * innerWidth) + 'px'; arrow.style.top = ((1 - y) / 2 * innerHeight) + 'px';
        arrow.style.transform = 'rotate(' + Math.atan2(x, y) + 'rad)';
      };
      d.say = (txt, bad) => { pop.textContent = txt; pop.className = 'dp-pop on' + (bad ? ' bad' : ''); d.popT = 1.1; };
      d.start = () => { d.on = true; };
      d.hit = (it, ok, why) => {   // a game can score a target itself (trains: speed at the sign)
        if (it.got) return; it.got = true; it.m.visible = false;
        if (ok) { const p = it.t.pts || 1; d.score += p; d.n++; if (o.addTime) d.left += o.addTime; d.say((p > 1 ? '+' + p + ' ' : '+1 ') + (o.addTime ? ' +' + o.addTime + 's' : '')); if (o.onHit) o.onHit(it, true); }
        else { d.say(why || 'Missed!', true); if (o.onHit) o.onHit(it, false); }
        if (d.items.every((x) => x.got)) d.end('all');
      };
      // pos: {x,y,z}; extra: { speed } for speed gates
      d.step = (dt, pos, extra) => {
        d.spin += dt;
        if (d.popT > 0 && (d.popT -= dt) <= 0) pop.className = 'dp-pop';
        for (const it of d.items) if (!it.got) { if (it.t.kind === 'coin') { it.m.userData.spin.rotation.y = d.spin * 2.4 + it.m.userData.i; it.m.position.y = it.t.y + Math.sin(d.spin * 2 + it.m.userData.i) * it.t.r * .12; } else if (it.t.kind === 'balloon') it.m.position.y = it.t.y + Math.sin(d.spin * 1.3 + it.m.userData.i) * it.t.r * .15; else if (it.t.kind === 'ring') it.m.children[0].material.opacity = .75 + Math.sin(d.spin * 4) * .2; }
        if (!d.on || d.over) return;
        d.left -= dt; paint();
        if (pos && !o.manual) for (const it of d.items) {
          if (it.got) continue; const t = it.t, dx = pos.x - t.x, dy = pos.y - t.y, dz = pos.z - t.z, rr = t.r * (t.kind === 'gate' ? 1 : t.kind === 'coin' ? 1.1 : .95);
          const close = t.kind === 'gate' ? Math.hypot(dx, dz) < rr && Math.abs(dy) < (t.h || t.r) * 1.2 : dx * dx + dy * dy + dz * dz < rr * rr;
          if (close) { if (t.min && extra && extra.speed < t.min) { if (!it.warned) { it.warned = true; d.say('Too slow! Need ' + t.label, true); } } else d.hit(it, true); }
          else it.warned = false;
        }
        if (d.left <= 0) d.end('time');
      };
      d.end = (why) => {
        if (d.over) return; d.over = true; d.on = false; d.left = Math.max(0, d.left); paint();
        const st = o.stars || [1, 2, 3], stars = d.score >= st[2] ? 3 : d.score >= st[1] ? 2 : d.score >= st[0] ? 1 : 0, rec = DayPlay.save(o.game, d.score, stars, o.title);
        arrow.hidden = true; if (o.onEnd) o.onEnd(d.score, stars);
        setTimeout(() => {
          const e = document.createElement('div'); e.className = 'dp-end';
          e.innerHTML = '<div class="box"><span class="k">Today only · ' + o.title + '</span><h2>' + (why === 'all' ? 'You got them all!' : why === 'crash' ? 'Crashed!' : stars ? 'Well done!' : 'Time up') + '</h2>' +
            '<div class="st">' + '★'.repeat(stars) + '<i>' + '★'.repeat(3 - stars) + '</i></div>' +
            '<p>Score <b>' + d.score + '</b> · your best today <b>' + rec.best + '</b></p><p>Stars at ' + st.join(', ') + ' points. This game is gone at midnight, and a new one comes tomorrow.</p>' +
            '<div class="row"><button class="go" type="button">Try again</button><a class="gh" href="index.html#daily">Home</a></div></div>';
          document.body.appendChild(e);
          e.querySelector('button').onclick = () => { e.remove(); d.dispose(); if (o.onRetry) o.onRetry(); };
        }, 900);
      };
      d.dispose = () => { d.over = true; hud.remove(); pop.remove(); arrow.remove(); d.items.forEach((it) => o.scene.remove(it.m)); };
      return d;
    },
    // the numbers for today's twist: base time and count come from the game
    rules(game, time, count) {
      const tw = twistOf(game), R = { twist: tw, name: TWISTS[tw].name, sub: TWISTS[tw].sub, time, count, scale: 1, addTime: 0, gold: 0, night: tw === 'night' };
      if (tw === 'giant') { R.scale = 2; R.time = Math.round(time * .7); }
      if (tw === 'rush') { R.time = Math.round(time * .5); R.addTime = 3; }
      if (tw === 'gold') R.gold = .2;
      if (tw === 'sunset') { R.time = Math.round(time * 1.35); R.count = Math.round(count * 1.3); }
      return R;
    },
    // night twist: dim every light and the fog in the game's scene (the targets glow, so they stay bright). Returns an undo.
    night(THREE, scene) {
      const keep = [];
      scene.traverse((o) => { if (o.isLight) { keep.push([o, 'intensity', o.intensity]); o.intensity *= o.isAmbientLight || o.isHemisphereLight ? .3 : .15; }
        else if (o.isMesh && o.material && o.material.isMeshBasicMaterial && o.geometry && o.geometry.boundingSphere == null && o.geometry.computeBoundingSphere) { o.geometry.computeBoundingSphere(); }
        if (o.isMesh && o.material && o.material.isMeshBasicMaterial && o.geometry && o.geometry.boundingSphere && o.geometry.boundingSphere.radius > 500 && o.material.color) { keep.push([o.material, 'color', o.material.color.clone()]); o.material.color.multiplyScalar(.12); } });   // a big sky dome
      if (scene.fog) { keep.push([scene.fog, 'color', scene.fog.color.clone()]); scene.fog.color.setHex(0x05070d); }
      if (scene.background && scene.background.isColor) { keep.push([scene, 'background', scene.background.clone()]); scene.background = new THREE.Color(0x05070d); }
      return () => keep.forEach(([o, k, v]) => { o[k] = v; });
    },
    // the "how to play" card before the start
    intro(title, lines, onGo) {
      addCss();
      const e = document.createElement('div'); e.className = 'dp-end dp-intro';
      e.innerHTML = '<div class="box"><span class="k">Today only</span><h2>' + title + '</h2>' + lines.map((l) => '<p>' + l + '</p>').join('') +
        '<div class="row"><button class="go" type="button">Start</button><a class="gh" href="index.html#daily">Home</a></div></div>';
      document.body.appendChild(e);
      e.querySelector('button').onclick = () => { e.remove(); onGo(); };
    },
  };
  window.DayPlay = DayPlay;
})();
