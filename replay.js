// Delta replays: shared by Karts, Boats, Trains, Rockets and the plane (Racing and Moto have their own).
// A game records a list of numbers every 1/30 s (positions, speeds...). Watching it back, the game gets those numbers smoothly
// blended between two recorded moments and poses its world with them; this file does the timeline, the buttons and the keys.
//
//   const rp = ErikaReplay.create({ capture: () => [..numbers..], apply: (f) => {..}, angles: [indexes that are angles],
//                                  cams: ['Chase', 'TV', ...], accent: '#ff6b3d', onExit: () => {..}, hz: 30, maxSec: 600 });
//   rp.record(dt) while playing · rp.reset() at the start · rp.can() · rp.play(fromSecondsBeforeEnd) · rp.on · rp.step(dt) each frame
//   f64: true keeps full precision (big numbers, like a rocket's distance from the centre of the Earth).
//   rp.cam is the index of the chosen camera; rp.camT counts seconds on it (for cinematic cuts).
// Keys while watching: Space pause · ←/→ back/forward 5 s · ↑/↓ speed · C camera · Esc exit. Buttons do the same on phones.
(function () {
  const SPEEDS = [.25, .5, 1, 2, 4];
  const wrap = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
  let ui = null, cur = null;
  const css = `
  #erpl{position:fixed;inset:0;z-index:40;pointer-events:none;font:600 14px Inter,system-ui,sans-serif;color:#fff;--rp:#ff6b3d}
  #erpl[hidden]{display:none}
  #erpl .rp-tag{position:absolute;left:max(14px,env(safe-area-inset-left));top:max(14px,env(safe-area-inset-top));display:flex;align-items:center;gap:10px;
    background:rgba(8,10,14,.72);border-radius:8px;padding:8px 14px;letter-spacing:.12em;font-weight:800;backdrop-filter:blur(6px)}
  #erpl .rp-dot{width:10px;height:10px;border-radius:50%;background:#ff3b30;animation:erplb 1s steps(2) infinite}
  @keyframes erplb{50%{background:#7a1d18}}
  #erpl .rp-tag small{font-weight:600;letter-spacing:.04em;color:#c9d3dd}
  #erpl .rp-bar{position:absolute;left:50%;transform:translateX(-50%);bottom:max(14px,env(safe-area-inset-bottom));width:min(720px,calc(100% - 28px));
    background:rgba(8,10,14,.72);border-radius:12px;padding:10px 12px;pointer-events:auto;backdrop-filter:blur(6px);box-sizing:border-box}
  #erpl .rp-tl{position:relative;height:22px;cursor:pointer;touch-action:none}
  #erpl .rp-tl i{position:absolute;left:0;right:0;top:9px;height:4px;border-radius:2px;background:rgba(255,255,255,.2)}
  #erpl .rp-tl b{position:absolute;left:0;top:9px;height:4px;border-radius:2px;background:var(--rp)}
  #erpl .rp-tl u{position:absolute;top:4px;width:14px;height:14px;margin-left:-7px;border-radius:50%;background:#fff;box-shadow:0 0 0 3px var(--rp)}
  #erpl .rp-row{display:flex;gap:6px;align-items:center;justify-content:center;flex-wrap:wrap;margin-top:6px}
  #erpl button{border:0;border-radius:8px;background:rgba(255,255,255,.1);color:#fff;font:700 14px Inter,system-ui,sans-serif;min-width:44px;height:40px;padding:0 12px;cursor:pointer}
  #erpl button:hover{background:rgba(255,255,255,.18)} #erpl button.rp-go{background:var(--rp);color:#111}
  #erpl .rp-tm{font-variant-numeric:tabular-nums;color:#c9d3dd;min-width:92px;text-align:center}
  #erpl .rp-keys{margin-top:4px;text-align:center;font-size:11px;color:rgba(255,255,255,.55)}
  @media (pointer:coarse){#erpl .rp-keys{display:none}}`;
  const fmt = (s) => { s = Math.max(0, s); const m = Math.floor(s / 60), r = Math.floor(s % 60); return m + ':' + String(r).padStart(2, '0'); };

  function buildUI() {
    if (ui) return ui;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    const el = document.createElement('div'); el.id = 'erpl'; el.hidden = true;
    el.innerHTML = '<div class="rp-tag"><span class="rp-dot"></span>REPLAY <small id="erplS"></small></div>'
      + '<div class="rp-bar"><div class="rp-tl" id="erplT"><i></i><b id="erplF"></b><u id="erplK"></u></div><div class="rp-row">'
      + '<button type="button" id="erplB" title="Back 5 seconds (←)">⏪ 5s</button><button type="button" class="rp-go" id="erplP" title="Play / pause (Space)">❚❚</button>'
      + '<button type="button" id="erplN" title="Forward 5 seconds (→)">5s ⏩</button><span class="rp-tm" id="erplM"></span>'
      + '<button type="button" id="erplV" title="Speed (↑ ↓)">×1</button><button type="button" id="erplC" title="Camera (C)">🎥 Chase</button>'
      + '<button type="button" id="erplX" title="Leave the replay (Esc)">✕ Exit</button></div>'
      + '<div class="rp-keys">Space pause · ← → 5 s · ↑ ↓ speed · C camera · Esc exit</div></div>';
    document.body.appendChild(el);
    const $ = (id) => document.getElementById(id), act = (f) => (e) => { e.preventDefault(); if (cur && cur.on) f(cur); };
    $('erplB').addEventListener('click', act((r) => r.seek(r.t - 5)));
    $('erplN').addEventListener('click', act((r) => r.seek(r.t + 5)));
    $('erplP').addEventListener('click', act((r) => r.toggle()));
    $('erplV').addEventListener('click', act((r) => r.faster(1, true)));
    $('erplC').addEventListener('click', act((r) => r.nextCam()));
    $('erplX').addEventListener('click', act((r) => r.stop()));
    const tl = $('erplT'), scrub = (e) => { if (!cur || !cur.on) return; const b = tl.getBoundingClientRect(); cur.seek(cur.start + (e.clientX - b.left) / b.width * (cur.end - cur.start)); };
    tl.addEventListener('pointerdown', (e) => { e.preventDefault(); tl.setPointerCapture(e.pointerId); scrub(e); tl.onpointermove = scrub; });
    tl.addEventListener('pointerup', () => { tl.onpointermove = null; }); tl.addEventListener('pointercancel', () => { tl.onpointermove = null; });
    // keys go to the replay (and not to the game) while it is on
    window.addEventListener('keydown', (e) => {
      if (!cur || !cur.on || (window.ErikaPhoto && window.ErikaPhoto.on)) return; const r = cur, c = e.code; let used = true;   // photo mode has the keys while it is open
      if (c === 'Space' || c === 'Enter' || c === 'KeyK') r.toggle();
      else if (c === 'ArrowLeft' || c === 'KeyA') r.seek(r.t - 5); else if (c === 'ArrowRight' || c === 'KeyD') r.seek(r.t + 5);
      else if (c === 'ArrowUp' || c === 'KeyW') r.faster(1); else if (c === 'ArrowDown' || c === 'KeyS') r.faster(-1);
      else if (c === 'KeyC' || c === 'KeyV') r.nextCam(); else if (c === 'Escape' || c === 'Backspace' || c === 'KeyP' || c === 'KeyR') r.stop();
      else used = false;
      if (used) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
    window.addEventListener('keyup', (e) => { if (cur && cur.on && !(window.ErikaPhoto && window.ErikaPhoto.on)) e.stopImmediatePropagation(); }, true);
    ui = { el, $ }; return ui;
  }

  function create(o) {
    const hz = o.hz || 30, max = Math.round(hz * (o.maxSec || 600)), angles = new Set(o.angles || []), cams = o.cams || ['Chase'];
    const r = {
      frames: [], times: [], clock: 0, acc: 0, on: false, t: 0, speed: 1, playing: true, cam: 0, camT: 0, cams,
      get start() { return this.times.length ? this.times[0] : 0; },
      get end() { return this.times.length ? this.times[this.times.length - 1] : 0; },
      reset() { this.frames = []; this.times = []; this.clock = 0; this.acc = 0; if (this.on) this.stop(true); },
      // call every frame while the game runs; records at most hz times a second
      record(dt) {
        this.clock += dt; this.acc += dt; if (this.acc < 1 / hz && this.frames.length) return; this.acc %= 1 / hz;
        const v = o.capture(); if (!v) return;
        this.frames.push(o.f64 ? Float64Array.from(v) : Float32Array.from(v)); this.times.push(this.clock);
        if (this.frames.length > max) { this.frames.splice(0, hz * 30); this.times.splice(0, hz * 30); }
      },
      can() { return this.frames.length > hz * 3; },
      // back = seconds before the end to start from (null: from the very start)
      play(back) {
        if (!this.can()) return false; buildUI(); cur = this;
        this.on = true; this.t = back == null ? this.start : Math.max(this.start, this.end - back); this.speed = 1; this.playing = true; this.camT = 0;
        if (o.accent) ui.el.style.setProperty('--rp', o.accent);
        ui.el.hidden = false; if (o.onStart) o.onStart(); this.apply(); this.paint(); return true;
      },
      stop(quiet) { if (!this.on) return; this.on = false; if (ui) ui.el.hidden = true; if (!quiet && o.onExit) o.onExit(); },
      toggle() { if (this.t >= this.end - .05) this.t = this.start; this.playing = !this.playing; this.paint(); },
      seek(t) { this.t = Math.min(this.end, Math.max(this.start, t)); this.apply(); this.paint(); },
      faster(d, loop) { let i = SPEEDS.indexOf(this.speed) + d; if (loop && i >= SPEEDS.length) i = 0; this.speed = SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, i))]; this.paint(); },
      nextCam() { this.cam = (this.cam + 1) % cams.length; this.camT = 0; if (o.onCam) o.onCam(this.cam); this.paint(); },
      // the blended numbers at time t
      sample(t) {
        const T = this.times, F = this.frames; let lo = 0, hi = T.length - 1;
        while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= t) lo = m; else hi = m; }
        const A = F[lo], B = F[hi], u = T[hi] > T[lo] ? Math.min(1, Math.max(0, (t - T[lo]) / (T[hi] - T[lo]))) : 0, n = Math.min(A.length, B.length), out = new Array(A.length);
        for (let j = 0; j < A.length; j++) out[j] = j >= n ? A[j] : angles.has(j) ? A[j] + wrap(B[j] - A[j]) * u : A[j] + (B[j] - A[j]) * u;
        return out;
      },
      apply() { if (this.frames.length) o.apply(this.sample(this.t), this); },
      // call every frame while on (instead of the game's own update)
      step(dt) {
        if (!this.on) return;
        if (this.playing) { this.t += dt * this.speed; if (this.t >= this.end) { this.t = this.end; this.playing = false; } }
        this.camT += dt * this.speed; this.apply(); this.paint();
      },
      paint() {
        if (!ui || cur !== this) return; const $ = ui.$, f = (this.t - this.start) / Math.max(.001, this.end - this.start);
        $('erplF').style.width = (f * 100).toFixed(2) + '%'; $('erplK').style.left = (f * 100).toFixed(2) + '%';
        $('erplP').textContent = this.playing ? '❚❚' : '▶'; $('erplV').textContent = '×' + this.speed;
        const cn = (o.camName ? o.camName(this) : null) || cams[this.cam]; $('erplC').textContent = '🎥 ' + cams[this.cam];
        $('erplS').textContent = '×' + this.speed + ' · ' + cn; $('erplM').textContent = fmt(this.t - this.start) + ' / ' + fmt(this.end - this.start);
      },
    };
    return r;
  }
  window.ErikaReplay = { create, wrap };
})();
