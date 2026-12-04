// Game intros: a short movie (about 3.5 seconds) that plays every time a game opens.
// Each one shows the coolest vehicle from that game in its own kind of place:
// Air an F-16 over the runway, Racing an F1 car at the start lights, Moto a GP bike pulling a wheelie,
// Boats the Unlimited Hydroplane and its rooster tail, Karts a KZ2 shifter, Trains a Shinkansen N700,
// Rockets a Falcon 9 liftoff. Colours come from the games' own paint for those vehicles.
// It has its own music too (see "the intro music" below).
// Any key, click or tap skips it, and that key press is not passed on to the game.
// The site name above the title is read from the page <title> ("<Site> Air" -> "<Site>"),
// so renaming the site never needs a change here.
// Everything is drawn here on a 2D canvas, so it needs no internet and no three.js.
(function () {
  var GAMES = {
    air:    { name: 'AIR',     line: 'Take to the skies',          color: '#ffb52e', tv: ['F-16C Fighting Falcon', 'Sunset patrol'] },
    race:   { name: 'RACING',  line: 'Lights out and away we go',  color: '#4aa3ff', tv: ['F1 2026', 'Grand Prix · Race start'] },
    moto:   { name: 'MOTO',    line: 'Lean in. Hold on.',          color: '#ff3b4a', tv: ['GP Bike 1000', 'MotoGP · Main straight'] },
    boat:   { name: 'BOATS',   line: 'Full throttle on the water', color: '#2fd4c4', tv: ['Unlimited Hydroplane', 'World Series'] },
    kart:   { name: 'KARTS',   line: 'Small karts. Big speed.',    color: '#ff6b3d', tv: ['KZ2 Shifter', 'Sunny Park · Round 1'] },
    train:  { name: 'TRAINS',  line: 'All aboard',                 color: '#a78bfa', tv: ['Shinkansen N700', 'Night service'] },
    rocket: { name: 'ROCKETS', line: '3, 2, 1... liftoff!',        color: '#c6f24e', tv: ['Falcon 9', 'Launch Complex · T-0'] },
  };
  var PAGES = { 'air.html': 'air', 'gp.html': 'race', 'moto.html': 'moto', 'boat.html': 'boat', 'kart.html': 'kart', 'train.html': 'train', 'rocket.html': 'rocket' };
  var me = document.currentScript;
  var key = (me && me.getAttribute('data-game')) || PAGES[location.pathname.split('/').pop()] || '';
  var G = GAMES[key];
  if (!G) return;
  if (/[?&]nointro\b/.test(location.search)) return;

  var LONG = 3.6;                                  // seconds
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // While the intro plays, the game behind it waits: its screen-refresh drawing (requestAnimationFrame) is held
  // back and let go when the intro ends. Otherwise the game draws its 3D world behind the cover at the same
  // time, and both fight over the computer, which made the intro jerky.
  var realRAF = window.requestAnimationFrame.bind(window), realCAF = window.cancelAnimationFrame.bind(window);
  var holding = true, held = [];
  window.requestAnimationFrame = function (cb) { if (!holding) return realRAF(cb); held.push(cb); return -held.length; };
  window.cancelAnimationFrame = function (id) { if (id < 0) { if (held[-id - 1]) held[-id - 1] = null; } else realCAF(id); };
  // The game waits for the intro: games start with (window.__gateReady || Promise.resolve()).then(init).
  // Building a game's world is heavy work, and doing it in the middle of the intro made it freeze, so
  // whatever the access check says, the game only starts once the intro is over.
  var introOver, introOverP = new Promise(function (r) { introOver = r; }), gateP;
  try {
    Object.defineProperty(window, '__gateReady', {
      configurable: true,
      get: function () { return (gateP || Promise.resolve()).then(function (v) { return introOverP.then(function () { return v; }); }); },
      set: function (v) { gateP = v; },
    });
  } catch (e) { introOver = function () {}; }
  function release() {
    if (!holding) return;
    holding = false;
    var list = held; held = [];
    realRAF(function (now) { list.forEach(function (cb) { if (cb) { try { cb(now); } catch (e) { setTimeout(function () { throw e; }); } } }); });
  }

  // ---------- the cover ----------
  var box = document.createElement('div');
  box.id = 'gameIntro';
  box.setAttribute('role', 'presentation');
  box.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:#000;cursor:pointer;opacity:1;transition:opacity .35s ease;touch-action:none;-webkit-user-select:none;user-select:none';
  var cv = document.createElement('canvas');
  cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  box.appendChild(cv);
  var hint = document.createElement('div');
  hint.textContent = ('ontouchstart' in window) ? 'Tap to skip' : 'Press any key to skip';
  hint.style.cssText = 'position:absolute;right:max(16px,env(safe-area-inset-right));bottom:max(14px,env(safe-area-inset-bottom));font:600 12px/1 Inter,system-ui,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:rgba(255,255,255,.55);pointer-events:none;z-index:1';
  box.appendChild(hint);
  document.documentElement.appendChild(box);              // beside <body>, not in it, so the page below can be hidden
  // the page under the cover is hidden while the intro plays, so the browser doesn't spend time drawing it
  var hide = document.createElement('style');
  hide.textContent = 'body{display:none!important}';
  document.documentElement.appendChild(hide);

  // ---------- the intro music ----------
  // One dark, dramatic Delta tune for every game (big movie-trailer horns and war drums), made right here with the Web Audio API (no music file to download,
  // so it works offline too). Each game adds its own sounds on top: the jet in Air, the start beeps and
  // engine in Racing, the bike in Moto, the turbine in Boats, the kart, the train horn, the rocket countdown.
  // It follows the sound settings from the home page (sound.js): sound off or music at 0 means no music.
  // Browsers only let a page play sound after a tap or key press on the site. When the browser says no,
  // a small "Tap for sound" button appears; tapping it plays the intro again from the start, with music.
  function musicLevel() {
    var s = {};
    try { s = JSON.parse(localStorage.getItem('erika.sound') || '{}') || {}; } catch (e) { s = {}; }
    if (s.on === false) return 0;
    var m = Number(s.music); return isFinite(m) ? Math.max(0, Math.min(100, m)) / 100 : 1;
  }
  var HIT = key === 'rocket' ? 1.47 : 1.22;          // the moment the big title lands
  // the sound path every intro goes through: clean the very low rumble, glue it with a compressor, then a limiter so it never crackles
  function masterChain(ac, lvl) {
    var hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 28;
    var comp = ac.createDynamicsCompressor();
    comp.threshold.value = -20; comp.knee.value = 12; comp.ratio.value = 3; comp.attack.value = .01; comp.release.value = .3;
    var lim = ac.createDynamicsCompressor();
    lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = .002; lim.release.value = .08;
    var g = ac.createGain(); g.gain.value = .5 * lvl;
    g.connect(hp); hp.connect(comp); comp.connect(lim); lim.connect(ac.destination);
    return g;
  }
  function score(ac, out, T, game) {                    // schedule the whole piece; T = time the intro starts
    var SR = ac.sampleRate;
    var nz = ac.createBuffer(1, SR * 2, SR), d = nz.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // a big concert-hall echo, made from fading noise (left and right are different, so it sounds wide)
    var ir = ac.createBuffer(2, SR * 2.6, SR);
    for (var ch = 0; ch < 2; ch++) {
      var c = ir.getChannelData(ch), lp = 0;
      for (var j = 0; j < c.length; j++) {
        var tt = j / SR; lp += ((Math.random() * 2 - 1) - lp) * (.5 - .35 * Math.min(1, tt / 2));   // the echo gets darker as it fades
        c[j] = tt < .012 ? 0 : lp * Math.exp(-tt * 2.4);
      }
    }
    var bus = ac.createGain(), send = ac.createGain(), hall = ac.createConvolver();
    hall.buffer = ir; send.gain.value = .55;
    bus.connect(out); bus.connect(send); send.connect(hall); hall.connect(out);
    var dry = ac.createGain(); dry.connect(out);       // close sounds with no hall (the game's own engine noises)

    function env(g, t, a, peak, hold, rel) {
      g.gain.setValueAtTime(0.0001, t);
      if (a > .05) g.gain.linearRampToValueAtTime(peak, t + a); else g.gain.exponentialRampToValueAtTime(peak, t + a);   // long swells grow evenly
      g.gain.setValueAtTime(peak, t + a + hold); g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + rel);
    }
    function place(node, t, pan, dest) {               // send a sound left/right, into the hall or not
      if (pan && ac.createStereoPanner) { var p = ac.createStereoPanner(); p.pan.value = pan; node.connect(p); p.connect(dest || bus); }
      else node.connect(dest || bus);
    }
    function tone(type, f, t, len, vol, opts) {
      opts = opts || {};
      var o = ac.createOscillator(), g = ac.createGain(), last = g;
      o.type = type; o.frequency.setValueAtTime(f, t);
      if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, t + (opts.glide || len));
      if (opts.detune) o.detune.value = opts.detune;
      if (opts.vib) {                                   // vibrato, like a real player's hand, starting gently
        var lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 5 + Math.random() * .6;
        lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(opts.vib, t + .35); lfo.connect(lg); lg.connect(o.detune);
        lfo.start(t); lfo.stop(t + len + (opts.rel || .12) + .1);
      }
      o.connect(g);
      if (opts.cut) { var fl = ac.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = opts.cut; fl.Q.value = opts.q || .7; g.connect(fl); last = fl; }
      env(g, t, opts.a || .01, vol, Math.max(0, len - (opts.a || .01)), opts.rel || .12);
      place(last, t, opts.pan, opts.dry ? dry : null);
      o.start(t); o.stop(t + len + (opts.rel || .12) + .05);
      return o;
    }
    function noise(t, len, vol, type, f, opts) {
      opts = opts || {};
      var s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
      s.buffer = nz; s.loop = true; s.loopStart = Math.random(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = opts.q || .8;
      if (opts.to) fl.frequency.exponentialRampToValueAtTime(opts.to, t + len);
      s.connect(fl); fl.connect(g);
      if (opts.pan !== undefined && ac.createStereoPanner) {
        var p = ac.createStereoPanner(); p.pan.setValueAtTime(opts.pan, t);
        if (opts.panTo !== undefined) p.pan.linearRampToValueAtTime(opts.panTo, t + len);
        g.connect(p); p.connect(opts.dry ? dry : bus);
      } else g.connect(opts.dry ? dry : bus);
      env(g, t, opts.a || .005, vol, opts.hold || 0, len);
      s.start(t, Math.random()); s.stop(t + (opts.a || 0) + len + (opts.hold || 0) + .1);
    }
    var nf = function (n) { return 440 * Math.pow(2, (n - 69) / 12); };   // MIDI note -> Hz

    // ---- the instruments ----
    function kick(t, v) {                              // punchy low drum: a sine that drops, a click on top
      tone('sine', 120, t, .02, v || .9, { to: 42, glide: .14, rel: .32 });
      noise(t, .012, (v || .9) * .3, 'highpass', 3000);
    }
    function tom(t, v, f, pan) {                       // a huge war drum (taiko): deep body, skin and a room around it
      f = f || 90; v = v || .8;
      tone('sine', f, t, .03, v, { to: f * .5, glide: .4, rel: .7, pan: pan });
      tone('triangle', f * 1.5, t, .02, v * .3, { to: f * .7, glide: .2, rel: .3, pan: pan });
      noise(t, .35, v * .2, 'bandpass', 250, { q: 1.5 });
      noise(t, .03, v * .15, 'highpass', 2500);
    }
    function braam(t, notes, len, vol) {              // the big dark movie-trailer brass: many detuned voices, wide, a filter that opens then closes
      var fl = ac.createBiquadFilter(), g = ac.createGain();
      fl.type = 'lowpass'; fl.Q.value = 1.2;
      fl.frequency.setValueAtTime(120, t); fl.frequency.exponentialRampToValueAtTime(1100, t + .22); fl.frequency.exponentialRampToValueAtTime(260, t + len);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .08); g.gain.setTargetAtTime(0.0001, t + len * .5, len * .22);
      fl.connect(g); g.connect(bus);
      notes.forEach(function (n, k) { [-12, -4, 4, 12].forEach(function (dt, m) {
        var o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = nf(n); o.detune.value = dt + (k % 2 ? 2 : -2);
        var og = ac.createGain(); og.gain.value = 1 / (1 + k * .4);                    // the low notes loudest, like real brass sections
        o.connect(og);
        if (ac.createStereoPanner) { var p = ac.createStereoPanner(); p.pan.value = [-.7, -.25, .25, .7][m]; og.connect(p); p.connect(fl); } else og.connect(fl);
        o.start(t); o.stop(t + len + .5);
      }); });
    }
    function strings(t, notes, len, vol) {            // a string section: three players per note, spread left to right, with vibrato
      notes.forEach(function (n) { [[-8, -.6], [0, 0], [8, .6]].forEach(function (p) {
        tone('sawtooth', nf(n), t, len, vol, { cut: 1100, detune: p[0], pan: p[1], a: .45, rel: .7, vib: 9 });
      }); });
    }
    function swell(t, len, vol) {                      // a cymbal played backwards: grows and stops dead on the hit
      noise(t, .02, vol, 'highpass', 5000, { a: len, hold: 0 });
      noise(t, .02, vol * .6, 'bandpass', 1200, { a: len, hold: 0, q: .6 });
    }

    var H = T + HIT, end = T + LONG, tail = end - H - 1.4;

    // ---- build-up: low dark drone, a heartbeat, a backwards cymbal and a rising whoosh ----
    [[33, -.4], [45, .4]].forEach(function (n) { tone('sawtooth', nf(n[0]), T, HIT - .02, .1, { cut: 220, a: HIT * .85, rel: .04, pan: n[1], vib: 4 }); });
    for (var k = 0; k * .42 < HIT - .3; k++) { kick(T + k * .42, .7); kick(T + k * .42 + .15, .35); }
    swell(H - .9, .9, .22);
    noise(T + .1, HIT - .12, .08, 'bandpass', 250, { to: 3500, a: HIT - .25, q: 2.5 });

    // ---- the hit: brass, war drums, a deep boom and a crash, right as the title slams in ----
    braam(H, [33, 45, 52, 57, 60], 1.6, .2);
    kick(H, 1.1); tom(H, 1, 80); tom(H + .01, .7, 110, -.4); tom(H + .02, .7, 105, .4);
    tone('sine', 52, H, .05, .7, { to: 30, glide: 1.4, rel: 1.6 });
    noise(H, 2.2, .14, 'highpass', 3800, { pan: -.3 }); noise(H + .005, 2.2, .14, 'highpass', 4200, { pan: .3 });

    // ---- the Delta tune, slow and serious: A minor, F, then E (it stops on a question, the race is about to begin) ----
    var LEAD = { air: ['triangle', 12, 1600], race: ['sawtooth', 0, 1400], moto: ['sawtooth', 0, 1500], boat: ['triangle', 12, 1600], kart: ['sawtooth', 12, 1300], train: ['sawtooth', -12, 1800], rocket: ['sawtooth', 0, 1400] }[game];
    strings(H + .05, [57, 60, 64], .75, .022);
    strings(H + .8, [53, 57, 60, 65], .6, .022);
    strings(H + 1.4, [52, 56, 59, 64], tail - .15, .024);
    tone('sawtooth', nf(33), H + .05, .75, .09, { cut: 260 }); tone('sawtooth', nf(29), H + .8, .6, .1, { cut: 260 });
    tone('sawtooth', nf(28), H + 1.4, tail - .15, .12, { cut: 260, rel: .5 });
    [[64, .3, .45], [65, .8, .3], [64, 1.1, .3], [71, 1.4, tail - .2]].forEach(function (n) {   // E, F, E ... then a high B held: a tense call
      tone(LEAD[0], nf(n[0] + LEAD[1]), H + n[1], n[2], .07, { cut: LEAD[2], a: .06, rel: .4, vib: 12 });
      tone(LEAD[0], nf(n[0] + LEAD[1]), H + n[1], n[2], .03, { cut: LEAD[2], a: .06, rel: .4, detune: 7, pan: .3 });
    });
    tom(H + .8, .75, 95, -.2); tom(H + 1.15, .5, 125, .3); tom(H + 1.27, .55, 120, -.3); tom(H + 1.4, 1, 78);   // war drums
    braam(H + 1.4, [28, 40, 47, 52], tail, .14);
    swell(H + .95, .45, .12);
    noise(H + 1.4, 1.4, .1, 'highpass', 4500, { pan: .2 });

    // each game's own sounds
    if (game === 'air') {                              // the F-16 roars past, left to right
      noise(T + .1, 2.2, .35, 'lowpass', 400, { to: 1400, a: .9, pan: -.9, panTo: .9 });
      tone('sawtooth', 70, T + .1, 2, .08, { to: 140, cut: 300, a: .8 });
    } else if (game === 'race') {                      // five start beeps, a higher one at lights out, then the engine screams away
      for (var b = 0; b < 5; b++) tone('sine', 880, T + .12 + b * .2, .09, .16);
      tone('sine', 1760, T + 1.15, .2, .18);
      var eng = tone('sawtooth', 95, T, 1.15, .1, { cut: 900, dry: 1 });
      eng.frequency.setValueAtTime(95, T); for (var v = 0; v < 5; v++) { eng.frequency.linearRampToValueAtTime(160, T + v * .23 + .1); eng.frequency.linearRampToValueAtTime(95, T + v * .23 + .22); }
      tone('sawtooth', 120, T + 1.15, .5, .12, { to: 420, cut: 1800, dry: 1 }); tone('sawtooth', 260, T + 1.67, .6, .1, { to: 520, cut: 1800, rel: .4, dry: 1 });
    } else if (game === 'moto') {                      // the bike screams through the gears
      tone('sawtooth', 150, T + .05, .45, .07, { to: 480, cut: 1600, dry: 1 }); tone('sawtooth', 300, T + .5, .45, .07, { to: 620, cut: 1800, dry: 1 }); tone('sawtooth', 380, T + .95, .7, .07, { to: 760, cut: 2000, rel: .4, dry: 1 });
    } else if (game === 'boat') {                      // turbine whine and a rush of water
      tone('sine', 700, T, 2.4, .06, { to: 1500, a: .6, rel: .6 }); noise(T, 2.6, .18, 'lowpass', 900, { a: .5 });
    } else if (game === 'kart') {                      // two buzzing karts going past
      tone('sawtooth', 190, T + .05, 1.5, .05, { to: 420, cut: 1300, pan: -.3, dry: 1 }); tone('sawtooth', 210, T + .25, 1.4, .04, { to: 380, cut: 1200, pan: .3, dry: 1 });
    } else if (game === 'train') {                     // the horn, then the wheels on the rail joints
      [[311, 0], [370, 0]].forEach(function (f) { tone('sawtooth', f[0], T + .2, .5, .06, { cut: 1500 }); tone('sawtooth', f[0], T + .8, .35, .06, { cut: 1500 }); });
      for (var q = 0; q < 6; q++) { var ct2 = T + .3 + q * (.25 + q * .03); noise(ct2, .05, .2, 'bandpass', 900); noise(ct2 + .08, .05, .2, 'bandpass', 900); }
    } else if (game === 'rocket') {                    // countdown beeps, then the engines light
      for (var cd = 0; cd < 3; cd++) tone('sine', 660, T + cd * (1 / 3), .12, .16);
      noise(T + .85, 2.6, .5, 'lowpass', 120, { to: 400, a: .4, hold: .5 }); tone('sine', 45, T + .85, 2.4, .35, { a: .3, rel: .5 });
    }
  }
  // The music is recorded once, ahead of time, into a ready-made sound clip (an OfflineAudioContext renders
  // all the instruments while the page loads), and that clip is what plays. Playing one clip is light work,
  // so the sound never crackles even on slow phones. The clip is also kept on the device (Cache Storage),
  // so the next visit doesn't even need to record it.
  var MUSIC_V = 'intro-music-1';                         // change this when the tune changes
  var clipP = null;
  function recordMusic() {
    if (clipP) return clipP;
    var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OAC || !musicLevel()) return (clipP = Promise.resolve(null));
    var SR = 44100, len = Math.ceil(SR * (LONG + .5)), url = 'https://intro.local/' + MUSIC_V + '/' + key + '.pcm';
    function fresh() {
      var oc = new OAC(2, len, SR);
      score(oc, masterChain(oc, 1), .02, key);
      return new Promise(function (ok, no) { oc.oncomplete = function (e) { ok(e.renderedBuffer); }; var r = oc.startRendering(); if (r && r.then) r.then(ok, no); })
        .then(function (buf) {
          var both = new Float32Array(buf.length * 2); both.set(buf.getChannelData(0)); both.set(buf.getChannelData(1), buf.length);
          if (window.caches) caches.open(MUSIC_V).then(function (c) { return c.put(url, new Response(both.buffer)); }).catch(function () { /* fine */ });
          return { L: buf.getChannelData(0), R: buf.getChannelData(1), sr: SR };
        });
    }
    clipP = (window.caches ? caches.open(MUSIC_V).then(function (c) { return c.match(url); }).then(function (r) { return r ? r.arrayBuffer() : null; }) : Promise.resolve(null))
      .catch(function () { return null; })
      .then(function (ab) {
        if (ab && ab.byteLength === len * 8) { var f = new Float32Array(ab); return { L: f.subarray(0, len), R: f.subarray(len), sr: SR }; }
        return fresh();
      })
      .catch(function () { return null; });
    if (window.caches) caches.keys().then(function (ks) { ks.forEach(function (k) { if (/^intro-music-/.test(k) && k !== MUSIC_V) caches.delete(k); }); }).catch(function () {});
    return clipP;
  }
  var ac = null, master = null, chip = null, src = null;
  function clock() { return (performance.timeOrigin || 0) + performance.now(); }   // the same clock the worker uses
  function startMusic(epoch) {                          // epoch: the moment the movie starts (clock() time)
    var lvl = musicLevel();
    if (!lvl || !(window.AudioContext || window.webkitAudioContext)) return;
    try {
      if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); master = ac.createGain(); master.gain.value = lvl; master.connect(ac.destination); }
    } catch (e) { return; }
    function play() {
      recordMusic().then(function (clip) {
        if (!clip || done || ac.state !== 'running') return;
        var buf = ac.createBuffer(2, clip.L.length, clip.sr);
        buf.getChannelData(0).set(clip.L); buf.getChannelData(1).set(clip.R);
        if (src) { try { src.stop(); } catch (e) { /* ignore */ } }
        src = ac.createBufferSource(); src.buffer = buf; src.connect(master);
        var late = (clock() - epoch) / 1000;                // the clip joins in step with the picture, even if it's ready late
        if (late < 0) src.start(ac.currentTime - late); else if (late < LONG - .4) src.start(ac.currentTime, late); else return;
        if (chip) { chip.remove(); chip = null; }
      });
    }
    if (ac.state === 'running') { play(); return; }
    try { ac.resume(); } catch (e) { /* ignore */ }
    setTimeout(function () {
      if (done) return;
      if (ac.state !== 'running') { showChip(); return; }
      play();
    }, 40);
  }
  function showChip() {                                 // the browser blocked sound: offer a button
    if (chip) return;
    chip = document.createElement('button');
    chip.__soundChip = true; chip.type = 'button'; chip.textContent = '🔊 Tap for sound';
    chip.style.cssText = 'position:absolute;left:max(16px,env(safe-area-inset-left));bottom:max(12px,env(safe-area-inset-bottom));z-index:2;font:700 13px/1 Inter,system-ui,sans-serif;color:#fff;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.35);border-radius:999px;padding:10px 14px;cursor:pointer';
    box.appendChild(chip);
  }
  function stopMusic() {
    if (!ac) return;
    try { master.gain.setTargetAtTime(0, ac.currentTime, .25); /* let the hall echo fade out softly */ } catch (e) { /* ignore */ }
    var a = ac; setTimeout(function () { try { a.close(); } catch (e) { /* ignore */ } }, 1600);
  }

  // ---------- play it ----------
  var done = false, raf = 0, epoch = null, worker = null, P = null, endTimer = 0;
  var W = 0, H = 0, S = 1, DPR = 1;
  function measure() { DPR = Math.min(window.devicePixelRatio || 1, 2); W = window.innerWidth; H = window.innerHeight; S = Math.min(W, H * 1.6) / 1000; }
  measure();

  // the words, drawn once here where the fonts are, glow and all
  function brand() { var w = (document.title || '').trim().split(/\s+/); return w.length > 1 ? w.slice(0, -1).join(' ').toUpperCase() : ''; }
  function words(text, font, px, color, glow, blur, gap) {
    var c = document.createElement('canvas'), x = c.getContext('2d'), pad = Math.ceil(blur * 2 + 4);
    x.font = font;
    var ws = [], tw = 0, i;
    if (gap) { for (i = 0; i < text.length; i++) { ws.push(x.measureText(text[i]).width); tw += ws[i] + (i ? gap : 0); } }
    else tw = x.measureText(text).width;
    var w = Math.ceil(tw * 1.08 + pad * 2), h = Math.ceil(px * 1.4 + pad * 2);
    c.width = Math.ceil(w * DPR); c.height = Math.ceil(h * DPR);
    x.scale(DPR, DPR); x.font = font; x.textBaseline = 'middle'; x.fillStyle = color; x.shadowColor = glow; x.shadowBlur = blur;
    if (gap) { var at = (w - tw) / 2; x.textAlign = 'left'; for (i = 0; i < text.length; i++) { x.fillText(text[i], at, h / 2); at += ws[i] + gap; } }
    else { x.textAlign = 'center'; x.fillText(text, w / 2, h / 2); }
    return { img: c, w: w, h: h };
  }
  function titles() {
    var big = Math.min(110 * S * 1.4, W / (G.name.length * .62 + 1)), top = brand(), lineFont = Math.round(20 * S + 8), bpx = Math.round(26 * S * 1.2 + 6);
    var t = { big: big, lineFont: lineFont,
      brand: top ? words(top, '700 ' + bpx + 'px Saira, "Saira Condensed", Inter, sans-serif', bpx, '#ffffff', 'rgba(0,0,0,.6)', 12 * S, 12 * S + 4) : null,
      name: words(G.name, '800 italic ' + Math.round(big) + 'px "Saira Condensed", Saira, Impact, sans-serif', big, G.color, G.color, 40 * S),
      line: words(G.line, '600 ' + lineFont + 'px Inter, system-ui, sans-serif', lineFont, '#eef2f7', 'rgba(0,0,0,.7)', 10 * S) };
    var tvf = Math.round(13 * S + 9), tvi = G.tv || ['', ''];
    t.live = words('LIVE', '800 ' + tvf + 'px Inter, system-ui, sans-serif', tvf, '#ffffff', 'rgba(0,0,0,0)', 0);
    t.bug = words((top ? top + ' ' : '') + G.name, '800 italic ' + tvf + 'px "Saira Condensed", Saira, Inter, sans-serif', tvf, '#ffffff', 'rgba(0,0,0,0)', 0);
    var l1 = Math.round(18 * S + 12), l2 = Math.round(11 * S + 8);
    t.l1 = words(tvi[0].toUpperCase(), '800 italic ' + l1 + 'px "Saira Condensed", Saira, Inter, sans-serif', l1, '#ffffff', 'rgba(0,0,0,0)', 0);
    t.l2 = words(tvi[1].toUpperCase(), '700 ' + l2 + 'px Inter, system-ui, sans-serif', l2, '#0b0d12', 'rgba(0,0,0,0)', 0);
    if (key === 'rocket') t.digits = ['3', '2', '1'].map(function (n) { var px = Math.round(160 * S * 1.4); return words(n, '800 italic ' + px + 'px "Saira Condensed", sans-serif', px, G.color, 'rgba(0,0,0,0)', 0); });
    return t;
  }
  function sendTitles() {                               // the word pictures go to the worker as bitmaps
    var t = titles();
    if (!worker) { P.titles(t); return; }
    var all = [t.brand, t.name, t.line, t.live, t.bug, t.l1, t.l2].concat(t.digits || []).filter(Boolean);
    Promise.all(all.map(function (o) { return createImageBitmap(o.img).then(function (b) { o.img = b; }); }))
      .then(function () { if (worker) worker.postMessage({ type: 'titles', titles: t }, all.map(function (o) { return o.img; })); }, function () { /* no title then */ });
  }

  // run the drawing in a worker when the browser can (smooth even while the game loads), else right here
  var canWork = !window.__introNoWorker && cv.transferControlToOffscreen && window.Worker && window.OffscreenCanvas && window.createImageBitmap && window.Blob && window.URL;
  if (canWork) {
    try {
      worker = new Worker(URL.createObjectURL(new Blob(['(' + painter.toString() + ')(self);'], { type: 'text/javascript' })));
      var off = cv.transferControlToOffscreen();
      worker.postMessage({ type: 'init', canvas: off, key: key, G: G, LONG: LONG, still: still, W: W, H: H, dpr: DPR }, [off]);
      worker.onerror = function () { finish(); };       // something went wrong: just open the game
    } catch (e) { worker = null; }
  }
  if (!worker) { P = painter(window); P.init({ canvas: cv, key: key, G: G, LONG: LONG, still: still, W: W, H: H, dpr: DPR }); }
  window.__introMode = worker ? 'worker' : 'page';
  window.__introTimes = function () {                  // for checking smoothness: when each frame was drawn
    return new Promise(function (ok) { if (!worker) return ok([]); worker.addEventListener('message', function (e) { if (e.data.type === 'times') ok(e.data.times); }); worker.postMessage({ type: 'times' }); });
  };

  function onResize() {
    measure();
    if (worker) worker.postMessage({ type: 'size', W: W, H: H, dpr: DPR }); else P.size({ W: W, H: H, dpr: DPR });
    if (m3d) try { m3d.size(W, H); } catch (e) { /* ignore */ }
    sendTitles();
  }
  window.addEventListener('resize', onResize);

  // ---------- the real 3D movie ----------
  // A game can give a movie made with its own 3D world: window.GameIntro3D = { track, vehicle, round, setup(canvas) }
  // where setup returns { frame(t), size(w, h), dispose() }. Then that plays under the TV-style graphics.
  // If a game has none (or it fails), the drawn movie plays instead.
  var m3d = null, raf3d = 0, cv3 = null;
  function setup3d() {
    var g = window.GameIntro3D;
    if (!g || !window.THREE || still) return;
    try {
      cv3 = document.createElement('canvas');
      cv3.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
      box.insertBefore(cv3, cv);
      m3d = g.setup(cv3); m3d.size(W, H); m3d.frame(0);   // the first picture also gets the graphics card ready
      if (g.vehicle) G.tv = [g.vehicle, [g.track, g.round].filter(Boolean).join(' · ')];
      if (worker) worker.postMessage({ type: 'overlay', on: true }); else P.overlay(true);
    } catch (e) {
      if (window.console) console.warn('intro 3D movie failed, playing the drawn one', e);
      m3d = null; if (cv3 && cv3.parentNode) cv3.parentNode.removeChild(cv3);
    }
  }
  function frame3d() {
    if (done || !m3d) return;
    try { m3d.frame(Math.max(0, Math.min(LONG, (clock() - epoch) / 1000))); } catch (e) { /* keep the last picture */ }
    raf3d = realRAF(frame3d);
  }
  function begin() {                                    // start (or start again) the movie and its music together
    epoch = clock() + 80; window.__introBegun = performance.now();
    if (worker) worker.postMessage({ type: 'start', epoch: epoch });
    else { realCAF(raf); raf = realRAF(frame); }
    if (m3d) { realCAF(raf3d); raf3d = realRAF(frame3d); }
    startMusic(epoch);
    clearTimeout(endTimer);
    endTimer = setTimeout(finish, (still ? 2.2 : LONG) * 1000 + 80);
  }
  function frame() {                                    // only used when there is no worker
    if (done) return;
    P.frame(Math.max(0, (clock() - epoch) / 1000));
    raf = realRAF(frame);
  }
  window.__gameIntroAt = function (t) { if (!P) return; done = true; realCAF(raf); realCAF(raf3d); clearTimeout(endTimer); if (m3d) m3d.frame(t); P.frame(t); };   // for screenshots (page mode only)

  // The hand-over to the game: the intro's last picture stays on screen while the game wakes up behind it
  // (its first frames are the slow ones), and only once the game is drawing smoothly does the cover fade away.
  var leaving = false;
  function finish() {
    if (leaving) return;
    leaving = done = true; realCAF(raf); realCAF(raf3d); clearTimeout(endTimer); stopMusic();
    if (worker) worker.postMessage({ type: 'stop' });  // the worker stops drawing; its last picture stays
    ['keydown', 'keyup', 'pointerdown', 'mousedown', 'touchstart', 'click'].forEach(function (e) { window.removeEventListener(e, skip, true); });
    window.removeEventListener('resize', onResize);
    release(); if (hide.parentNode) hide.parentNode.removeChild(hide);
    var t0 = performance.now(), last = 0, quick = 0;
    function wait(now) {                                // fade once the game draws 3 quick frames in a row (or after 1.2 s)
      if (last) quick = (now - last < 50) ? quick + 1 : 0;
      last = now;
      if (quick >= 3 || now - t0 > 1200) { fade(); return; }
      realRAF(wait);
    }
    realRAF(wait);
  }
  function fade() {
    box.style.opacity = '0';   // the cover still catches the click that follows a skip tap, so it can't hit a menu button
    var w = worker;
    setTimeout(function () {
      if (box.parentNode) box.parentNode.removeChild(box); if (w) w.terminate();
      if (m3d) { try { m3d.dispose(); } catch (e) { /* ignore */ } m3d = null; }
      introOver();                                      // now the game may build its world (see "the game waits" above)
    }, 400);
    window.dispatchEvent(new Event('game-intro-done'));
  }
  // while the intro is on, keys and taps belong to it, not to the game behind
  function skip(e) {
    if (leaving) return;
    e.stopPropagation(); if (e.cancelable && e.type !== 'keyup') e.preventDefault();
    if (e.target && e.target.__soundChip) {                                   // "Tap for sound": start again from the top, with music
      if (e.type === 'pointerdown' || e.type === 'touchstart') { chip.remove(); chip = null; begin(); }
      return;
    }
    if (e.type === 'keydown' || e.type === 'pointerdown' || e.type === 'touchstart' || e.type === 'mousedown') finish();
  }
  ['keydown', 'keyup', 'pointerdown', 'mousedown', 'touchstart', 'click'].forEach(function (e) { window.addEventListener(e, skip, { capture: true, passive: false }); });

  // Wait until the page has finished the heavy work of building the game (that is what made the intro stutter
  // and freeze), then play the whole movie. Until then the cover just stays black. We call the page calm when
  // a few screen refreshes in a row come quickly; after 6 seconds we start anyway.
  function whenCalm(go) {
    var started = false, last = 0, quick = 0, t0 = performance.now();
    function start() { if (started || done) return; started = true; go(); }
    function tick(now) {
      if (started || done) return;
      if (last) quick = (now - last < 100) ? quick + 1 : 0;
      last = now;
      if (quick >= 4 && document.readyState !== 'loading') { start(); return; }
      if (now - t0 > 6000) { start(); return; }
      realRAF(tick);
    }
    realRAF(tick);
    setTimeout(start, 6500);                            // in case screen refreshes are paused (a hidden tab)
  }
  recordMusic();                                        // start recording the music right away, while the page loads
  var fontsReady = (document.fonts && document.fonts.load)
    ? Promise.race([Promise.all([document.fonts.load('800 italic 100px "Saira Condensed"'), document.fonts.load('700 20px Saira'), document.fonts.load('600 20px Inter')]), new Promise(function (r) { setTimeout(r, 1500); })])
    : Promise.resolve();
  whenCalm(function () {                                // the words are drawn once, with the real fonts, so they never change look halfway
    fontsReady.then(go, go);
    function go() {
      if (done) return;
      setup3d();
      sendTitles();
      Promise.race([recordMusic(), new Promise(function (r) { setTimeout(r, 500); })]).then(begin, begin);   // a short wait so the music can start with the picture
    }
  });

  // Everything that draws the intro. It is self-contained so it can run in a Web Worker (with an OffscreenCanvas):
  // then the movie keeps playing smoothly even while the page is busy building the game, which used to make
  // the intro stutter and freeze. On browsers without that, it runs on the page as before.
  function painter(scope) {
    var cv, ctx, W = 0, H = 0, S = 1, DPR = 1, key, G, LONG, still, TI = null, cache = {}, overlay = false;
    // ---------- helpers ----------
    function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
    function ease(x) { x = clamp(x); return 1 - Math.pow(1 - x, 3); }
    function easeIn(x) { x = clamp(x); return x * x * x; }
    function rand(i) { var s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
    function hexA(hex, a) {
      var n = parseInt(hex.slice(1), 16);
      return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')';
    }
    function glow(x, y, r, color, a) {
      var g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, hexA(color, a)); g.addColorStop(1, hexA(color, 0));
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    function vgrad(y0, y1, stops) {
      var g = ctx.createLinearGradient(0, y0, 0, y1);
      for (var i = 0; i < stops.length; i++) g.addColorStop(i / (stops.length - 1), stops[i]);
      return g;
    }
    function sky(stops, y1) { ctx.fillStyle = vgrad(0, y1 || H, stops); ctx.fillRect(0, 0, W, y1 || H); }
    // a path from a flat list of numbers: x,y pairs; 'q' then four numbers for a curve; 'z' closes
    function shape(pts, fill) {
      ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
      for (var i = 2; i < pts.length;) {
        if (pts[i] === 'q') { ctx.quadraticCurveTo(pts[i + 1], pts[i + 2], pts[i + 3], pts[i + 4]); i += 5; }
        else if (pts[i] === 'z') { ctx.closePath(); i++; }
        else { ctx.lineTo(pts[i], pts[i + 1]); i += 2; }
      }
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    }
    function circle(x, y, r, fill) { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = fill; ctx.fill(); }
    function wheel(x, y, r, rim, spin) {               // tyre, rim, and spokes that turn
      circle(x, y, r, '#0b0c0f');
      circle(x, y, r * .62, rim);
      circle(x, y, r * .5, '#1a1d22');
      ctx.strokeStyle = rim; ctx.lineWidth = r * .1;
      for (var k = 0; k < 5; k++) { var a = spin + k * 1.2566; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * r * .5, y + Math.sin(a) * r * .5); ctx.stroke(); }
      circle(x, y, r * .14, '#c9ced6');
    }
    function streaks(t, n, y0, y1, speed, color, dir) {
      ctx.lineCap = 'round';
      for (var i = 0; i < n; i++) {
        var y = y0 + rand(i) * (y1 - y0), len = (80 + rand(i + 9) * 260) * S;
        var x = W + 300 * S - ((t * speed * (0.6 + rand(i + 3)) * W + rand(i + 5) * W * 2) % (W * 2 + 600 * S));
        if (dir < 0) x = W - x;
        ctx.strokeStyle = hexA(color, .1 + rand(i + 7) * .3);
        ctx.lineWidth = (1 + rand(i + 1) * 2) * S;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len, y); ctx.stroke();
      }
    }
    function stars(n, a, y1) {
      for (var i = 0; i < n; i++) {
        ctx.fillStyle = 'rgba(255,255,255,' + (a * (.3 + rand(i + 40) * .7)) + ')';
        var r = (rand(i + 80) * 1.6 + .4) * S;
        ctx.fillRect(rand(i) * W, rand(i + 20) * (y1 || H * .8), r, r);
      }
    }
    function hills(y, amp, color, seed, shift) {         // far hills or mountains along the horizon
      ctx.beginPath(); ctx.moveTo(0, H);
      for (var x = 0; x <= W + 20; x += 20) {
        var u = (x + (shift || 0)) / (W * .25);
        ctx.lineTo(x, y - amp * (.5 + .3 * Math.sin(u * 1.7 + seed) + .2 * Math.sin(u * 4.3 + seed * 2)));
      }
      ctx.lineTo(W, H); ctx.closePath(); ctx.fillStyle = color; ctx.fill();
    }
    function crowd(x0, x1, y, h, seed) {                 // a grandstand with a roof and lots of little people (drawn once, then reused)
      var w = W * 1.5 + 420 * S, hh = h + 12 * S;
      var pic = layer('crowd' + seed + '|' + Math.round(h), w, hh, function () {
        ctx.fillStyle = '#10141c'; ctx.fillRect(6 * S, 12 * S, w - 12 * S, h);
        ctx.fillStyle = '#1b2230'; ctx.fillRect(0, 2 * S, w, 8 * S);
        for (var i = 0; i < (w - 12 * S) / (4 * S); i++) for (var r = 0; r < 4; r++) {
          var c = rand(i * 7 + r + seed);
          ctx.fillStyle = c < .25 ? '#d8d8d8' : c < .5 ? '#c0392b' : c < .7 ? '#2e6bd1' : c < .85 ? '#e6b800' : '#3c4452';
          ctx.fillRect(6 * S + i * 4 * S, 18 * S + r * (h - 10 * S) / 4, 2.5 * S, 2.5 * S);
        }
      });
      ctx.drawImage(pic, x0 - 6 * S, y - h - 12 * S, w, hh);
    }
    // draw something that never changes just once, then reuse that picture every frame (much faster on phones)
    function layer(name, w, h, paint) {
      var id = name + '|' + Math.round(W) + 'x' + Math.round(H), c = cache[id];
      if (!c) {
        var pw = Math.max(1, Math.ceil(w * DPR)), ph = Math.max(1, Math.ceil(h * DPR));
        if (typeof OffscreenCanvas !== 'undefined') c = new OffscreenCanvas(pw, ph);
        else { c = document.createElement('canvas'); c.width = pw; c.height = ph; }
        var keep = ctx; ctx = c.getContext('2d'); ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
        try { paint(); } finally { ctx = keep; }
        cache[id] = c;
      }
      return c;
    }
    function kerbs(y, h, off, a, b) {
      var w = 70 * S, n = Math.ceil(W / w) + 2, o = ((off % (2 * w)) + 2 * w) % (2 * w);
      for (var k = -2; k < n; k++) { ctx.fillStyle = (k & 1) ? a : b; ctx.fillRect(k * w + o - w, y, w, h); }
    }
    function lean(x, y, rot, sc, draw) { ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(S * sc, S * sc); draw(); ctx.restore(); }

    // ---------- the vehicles (drawn side-on, origin on the ground under the middle; units are about px at S = 1) ----------
    function f16(t) {                                     // F-16C Fighting Falcon, facing right
      var body = vgrad(-30, 14, ['#a9b3bf', '#8a95a3', '#5f6a78']);
      // afterburner: flickering cone with shock diamonds
      var f = 1 + Math.sin(t * 50) * .08;
      var ab = ctx.createLinearGradient(-110, 0, -230 * f, 0);
      ab.addColorStop(0, 'rgba(255,255,255,.95)'); ab.addColorStop(.2, 'rgba(255,190,90,.9)'); ab.addColorStop(1, 'rgba(255,80,20,0)');
      shape([-108, -8, -240 * f, -1, -108, 6, 'z'], ab);
      for (var d = 0; d < 4; d++) circle(-125 - d * 22, -1, 4 - d * .7, 'rgba(255,255,220,.8)');
      shape([-62, 4, -116, 6, -112, 10, -66, 9, 'z'], '#58626f');                                   // far tailplane
      shape([100, -2, 78, -8, 48, -12, 20, -13, -60, -13, -100, -10, -108, -6, -108, 6, -84, 9, 0, 10, 20, 15, 38, 15, 40, 9, 70, 5, 'z'], body);  // fuselage
      shape([20, 15, 38, 15, 40, 9, 22, 9, 'z'], '#2a3038');                                       // chin intake
      shape([44, -12, 'q', 26, -32, -2, -14, 'z'], vgrad(-30, -12, ['#f7d27a', '#7a5a22']));        // gold canopy
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(34, -20); ctx.quadraticCurveTo(22, -28, 8, -22); ctx.stroke();
      shape([-58, -13, -88, -62, -103, -62, -98, -13, 'z'], body);                                 // tail fin
      shape([-90, -48, -103, -62, -100, -50, 'z'], '#3a424d');
      shape([18, 1, -46, 3, -62, 8, -18, 8, 'z'], '#6c7785');                                      // near wing (edge on)
      shape([-66, 2, -120, 6, -116, 11, -70, 8, 'z'], '#7b8694');                                   // near tailplane
      ctx.fillStyle = '#4a5360'; ctx.fillRect(-112, -7, 6, 13);                                    // nozzle
      ctx.fillStyle = '#2a2f36'; ctx.fillRect(-22, 10, 26, 6);                                     // centreline fuel tank pylon
      shape([-24, 16, 'q', -10, 24, 14, 16, 'z'], '#7d8896');
      circle(-80, -30, 3, '#1b1f25'); ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(-90, -9, 160, 2);   // markings and a shine
      ctx.fillStyle = '#ff3b30'; ctx.fillRect(-100, -9, 3, 3);                                     // tail light
    }
    function f1car(t, spin, paint) {                      // a 2026 F1 car, facing left
      var p = paint, dark = '#0e1117';
      shape([-150, -6, -112, -6, -112, -16, -150, -16, 'z'], dark);                                 // front wing
      shape([-154, -24, -148, -24, -146, -4, -154, -4, 'z'], p[1]);                                 // endplate
      shape([-138, -18, 'q', -110, -30, -60, -36, -20, -40, -20, -26, -100, -20, 'z'], vgrad(-40, -18, [p[0], p[2]]));   // nose
      shape([-30, -8, 90, -8, 96, -14, -30, -14, 'z'], dark);                                      // floor
      shape([-20, -26, -20, -46, 8, -52, 40, -56, 'q', 80, -48, 116, -30, 116, -18, 40, -14, 'z'], vgrad(-60, -14, [p[0], p[2]]));   // body and sidepod
      shape([2, -36, 'q', 30, -40, 60, -36, 60, -24, 4, -24, 'z'], p[2]);                          // sidepod shade
      shape([6, -52, 22, -74, 40, -74, 46, -56, 'z'], dark);                                       // airbox
      ctx.fillStyle = p[1]; ctx.fillRect(18, -50, 50, 4);                                          // stripe
      circle(-6, -54, 10, '#ffd21a'); ctx.fillStyle = '#111'; ctx.fillRect(-15, -57, 9, 4);         // helmet with visor
      ctx.strokeStyle = dark; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-28, -44); ctx.quadraticCurveTo(-14, -70, 12, -62); ctx.stroke();   // halo
      shape([118, -36, 150, -36, 150, -12, 118, -12, 'z'], dark);                                  // rear wing pillar
      shape([110, -72, 156, -72, 156, -58, 110, -62, 'z'], p[0]); shape([116, -80, 156, -80, 156, -74, 116, -74, 'z'], dark);
      shape([150, -84, 158, -84, 158, -14, 150, -14, 'z'], p[1]);                                   // endplate
      wheel(-108, -24, 24, '#3a3f48', spin); wheel(104, -24, 25, '#3a3f48', spin);
      ctx.fillStyle = p[1]; ctx.fillRect(-111, -44, 6, 2); ctx.fillRect(101, -45, 6, 2);           // tyre marks
      ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.font = '800 italic 16px "Saira Condensed", sans-serif'; ctx.fillText('1', 66, -26);
    }
    function gpBike(t, spin, paint) {                     // a MotoGP bike and rider, facing right
      var p = paint, dark = '#0c0d10';
      wheel(-72, -30, 30, '#2c3038', spin);
      ctx.strokeStyle = '#8a9099'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-72, -30); ctx.lineTo(-10, -44); ctx.stroke();   // swingarm
      ctx.strokeStyle = '#c0c6cf'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(74, -30); ctx.lineTo(50, -92); ctx.stroke();      // forks
      wheel(74, -30, 29, '#2c3038', spin); circle(74, -30, 17, 'rgba(180,186,196,.5)');            // front disc
      shape([-90, -78, -40, -82, -14, -70, -30, -56, -86, -66, 'z'], p[0]);                         // tail unit
      shape([-30, -46, 20, -42, 66, -66, 92, -96, 70, -110, 30, -94, -10, -80, -36, -70, 'z'], vgrad(-110, -40, [p[0], p[2]]));   // fairing
      shape([-20, -50, 30, -46, 50, -56, 0, -62, 'z'], p[1]);                                      // belly panel
      shape([62, -104, 86, -118, 90, -100, 'z'], 'rgba(170,210,255,.6)');                         // screen
      ctx.fillStyle = '#fff'; circle(36, -80, 11, '#fff'); ctx.fillStyle = dark; ctx.font = '800 15px "Saira Condensed", sans-serif'; ctx.fillText('93', 28, -74);
      shape([-36, -100, 'q', 0, -128, 46, -114, 40, -98, -6, -90, -40, -80, 'z'], vgrad(-128, -80, [p[0], p[2]]));   // rider's back
      shape([-30, -82, -4, -56, 10, -48, 2, -40, -24, -54, -44, -78, 'z'], p[2]);                   // leg tucked in
      shape([-6, -46, 12, -42, 14, -34, -8, -38, 'z'], dark);                                      // boot
      shape([20, -100, 58, -94, 62, -86, 24, -92, 'z'], p[2]);                                     // arm
      circle(48, -118, 15, p[1]); shape([52, -122, 64, -118, 62, -110, 50, -112, 'z'], '#222');    // helmet + visor
      shape([28, -126, 40, -132, 34, -120, 'z'], p[0]);                                            // helmet spoiler
    }
    function hydro(t, paint) {                            // Unlimited Hydroplane, facing right
      var p = paint;
      shape([-150, -10, 130, -10, 160, -18, 150, -26, -120, -30, -150, -24, 'z'], vgrad(-30, -8, [p[0], '#c9ccd3']));   // hull
      shape([-140, -18, 140, -18, 154, -22, -140, -24, 'z'], p[1]);                                 // stripe
      shape([50, -30, 'q', 76, -56, 110, -30, 'z'], vgrad(-56, -30, ['#9fd3ff', '#20334a']));       // cockpit canopy
      shape([-60, -30, -20, -46, 20, -46, 30, -30, 'z'], '#d8dbe2');                               // turbine hump
      shape([-50, -38, -24, -38, -24, -44, -46, -44, 'z'], '#22262e');                             // intake
      shape([-136, -28, -120, -90, -104, -90, -110, -28, 'z'], p[1]);                              // tail fin
      shape([-170, -96, -86, -96, -86, -86, -170, -88, 'z'], p[0]); ctx.fillStyle = p[1]; ctx.fillRect(-170, -96, 84, 3);   // tail wing
      shape([90, -10, 160, -12, 154, -4, 96, -4, 'z'], '#9aa1ab');                                  // sponson
      ctx.fillStyle = '#fff'; ctx.font = '800 italic 20px "Saira Condensed", sans-serif'; ctx.fillText('U-1', -30, -14);
    }
    function kz2(t, spin, paint, helmet) {                // KZ2 shifter kart and driver, facing right
      var p = paint;
      wheel(-60, -18, 19, '#c4c9d1', spin); wheel(62, -15, 15, '#c4c9d1', spin);
      ctx.fillStyle = '#7c838d'; ctx.fillRect(-64, -10, 130, 4);                                   // chassis tube
      shape([66, -8, 104, -8, 108, -24, 84, -30, 66, -24, 'z'], p[1]);                             // nose cone
      shape([-40, -8, 40, -8, 44, -22, -36, -24, 'z'], p[1]);                                      // side pod
      shape([-36, -22, 40, -22, 40, -18, -36, -18, 'z'], p[0]);
      ctx.fillStyle = '#fff'; ctx.fillRect(84, -26, 16, 14); ctx.fillStyle = '#111'; ctx.font = '800 12px "Saira Condensed", sans-serif'; ctx.fillText('7', 88, -15);
      shape([-58, -26, -36, -26, -36, -46, -58, -42, 'z'], '#3a3f47');                            // engine and exhaust
      ctx.strokeStyle = '#8a8f98'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-56, -40); ctx.quadraticCurveTo(-80, -40, -84, -26); ctx.stroke();
      shape([-30, -14, -6, -14, -2, -48, -26, -54, 'z'], p[0]);                                    // seat back and body
      shape([-22, -50, 12, -60, 22, -54, -6, -38, 'z'], p[0]);                                     // torso leaning back
      shape([-2, -30, 40, -26, 44, -18, 0, -20, 'z'], '#2b3038');                                  // legs
      ctx.strokeStyle = p[0]; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(6, -54); ctx.lineTo(30, -38); ctx.stroke();   // arm
      ctx.strokeStyle = '#111'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(32, -44); ctx.lineTo(36, -30); ctx.stroke();   // steering wheel
      circle(2, -70, 13, helmet); shape([6, -76, 16, -72, 14, -64, 4, -66, 'z'], '#1b1f26');      // helmet + visor
    }
    function n700(len) {                                  // Shinkansen N700 nose car and its train, facing left; len = train length behind
      var white = vgrad(-120, 0, ['#ffffff', '#eef0f3', '#c9cdd4']), blue = '#1d4fd6';
      shape([0, -14, 'q', 30, -16, 80, -40, 'q', 150, -100, 260, -104, len, -104, len, -14, 'z'], white);   // long duck-bill nose and body
      shape([0, -14, 'q', 30, -16, 80, -40, 90, -36, 'q', 40, -14, 10, -10, 'z'], '#9aa0a8');     // nose skirt
      ctx.fillStyle = blue; ctx.fillRect(140, -34, len - 140, 6); ctx.fillRect(140, -26, len - 140, 2);   // blue stripes
      shape([60, -36, 140, -34, 140, -28, 70, -30, 'z'], blue);
      shape([150, -96, 'q', 120, -96, 104, -80, 156, -82, 'z'], '#1a2433');                        // cab window
      ctx.fillStyle = '#1e2a3a';
      for (var x = 300; x < len - 40; x += 34) ctx.fillRect(x, -78, 22, 18);                     // passenger windows
      ctx.fillStyle = 'rgba(0,0,0,.25)'; for (var j = 360; j < len; j += 500) ctx.fillRect(j, -104, 4, 90);   // car joints
      ctx.fillStyle = '#5a606a'; for (var k = 230; k < len; k += 250) ctx.fillRect(k, -14, 60, 10);           // bogies
      circle(18, -20, 4, '#fff6cc');                                                               // headlight
      ctx.strokeStyle = '#3a404a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(520, -104); ctx.lineTo(500, -140); ctx.lineTo(540, -150); ctx.stroke();   // pantograph
    }
    function falcon9(t, h) {                              // Falcon 9 standing up; origin = bottom of the engines; h = height in px
      var w = h * .075, white = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
      white.addColorStop(0, '#c7ccd3'); white.addColorStop(.35, '#ffffff'); white.addColorStop(1, '#a9afb8');
      ctx.fillStyle = white; ctx.fillRect(-w / 2, -h * .86, w, h * .86);                          // two stages
      ctx.fillStyle = '#16181c'; ctx.fillRect(-w / 2, -h * .66, w, h * .06);                       // black interstage
      ctx.fillStyle = 'rgba(0,0,0,.12)'; ctx.fillRect(-w / 2, -h * .3, w, h * .3);                 // soot on the booster
      var fw = w * 1.3;                                                                            // payload fairing
      shape([-fw / 2, -h * .86, fw / 2, -h * .86, fw / 2, -h * .93, 'q', fw / 2, -h, 0, -h, 'q', -fw / 2, -h, -fw / 2, -h * .93, 'z'], white);
      ctx.fillStyle = '#16181c';                                                                   // grid fins
      ctx.fillRect(-w / 2 - w * .35, -h * .655, w * .35, w * .4); ctx.fillRect(w / 2, -h * .655, w * .35, w * .4);
      ctx.fillRect(-w / 2 - w * .08, -h * .2, w * .08, h * .2); ctx.fillRect(w / 2, -h * .2, w * .08, h * .2);   // folded legs
      ctx.fillStyle = '#2a2d33'; ctx.fillRect(-w * .55, -h * .02, w * 1.1, h * .02);               // engine section
      ctx.fillStyle = '#222'; ctx.font = '700 ' + Math.round(w * .5) + 'px Inter, sans-serif';
      ctx.save(); ctx.translate(w * .15, -h * .55); ctx.rotate(-Math.PI / 2); ctx.fillText('FALCON 9', 0, 0); ctx.restore();
    }

    // ---------- the scenes ----------
    var SCENES = {
      air: function (t) {
        sky(['#0e1730', '#3b2c52', '#c86048', '#ffb070'], H * .72);
        glow(W * .78, H * .68, 380 * S, '#ffb070', .6); circle(W * .78, H * .68, 34 * S, '#ffe2b0');
        hills(H * .72, 70 * S, '#2a2140', 1.3, t * 10 * S); hills(H * .74, 40 * S, '#1a1528', 3.1, t * 30 * S);
        var gy = H * .72;                                                                         // the airfield
        ctx.fillStyle = '#16121e'; ctx.fillRect(0, gy, W, H - gy);
        ctx.fillStyle = '#2b2733'; shape([W * .46, gy, W * .54, gy, W * 1.1, H, -W * .1, H, 'z'], '#2b2733');   // runway
        for (var i = 0; i < 14; i++) {                                                              // centre line + edge lights rushing at you
          var d = ((i / 14) + t * .6) % 1, z = d * d, y = gy + z * (H - gy), hw = W * .04 + z * W * .6;
          ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fillRect(W / 2 - (1 + z * 6) * S, y, (2 + z * 12) * S, (2 + z * 30) * S);
          circle(W / 2 - hw, y, (1 + z * 4) * S, '#ffd27a'); circle(W / 2 + hw, y, (1 + z * 4) * S, '#ffd27a');
        }
        // the F-16 roars in low from the left and pulls up, banking
        var p = ease(t / 2.6), x = -260 * S + p * (W * .62 + 300 * S), y = H * .64 - p * H * .3;
        ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 2 * S;                          // wing-tip vapour
        ctx.beginPath(); ctx.moveTo(x - 60 * S, y + 10 * S); ctx.quadraticCurveTo(x - W * .3, y + H * .12, -40, H * .7); ctx.stroke();
        lean(x, y, -.32 * p - .05, 1.5, function () { f16(t); });
      },
      race: function (t) {
        var go = 1.15, run = Math.max(0, t - go), pan = easeIn(clamp(run / 1.2)) * 1.2 * W + run * W * .5;   // the camera pans as the car leaves
        sky(['#05070d', '#0b1428', '#1d2f55'], H * .62);
        for (var l = 0; l < 4; l++) glow(((l * W * .33 + 120 * S - pan * .2) % (W + 300 * S)), H * .1, 140 * S, '#cfe2ff', .25);   // floodlights
        crowd(-pan * .5 % (W * .5), W + 400 * S, H * .58, H * .18, 3);
        var road = H * .74;
        ctx.fillStyle = '#d8dde5'; ctx.fillRect(0, H * .58, W, H * .035);                          // pit wall
        ctx.fillStyle = '#c62828'; for (var a = 0; a < 20; a++) ctx.fillRect(((a * 160 * S - pan) % (W + 160 * S) + W + 160 * S) % (W + 160 * S) - 80 * S, H * .585, 60 * S, H * .02);
        ctx.fillStyle = vgrad(H * .615, H, ['#22252b', '#121418']); ctx.fillRect(0, H * .615, W, H);  // tarmac
        ctx.fillStyle = 'rgba(255,255,255,.85)'; for (var g = 0; g < 6; g++) ctx.fillRect(((g * 260 * S - pan) % (W + 260 * S) + W + 260 * S) % (W + 260 * S), road + 6 * S, 60 * S, 4 * S);   // grid slots
        kerbs(road + 40 * S, 12 * S, -pan, '#e8e8e8', '#d8262e');
        // start gantry: five pairs of lights come on one by one, then all go out
        var gx = W / 2 - pan * .9;
        if (gx > -300 * S) {
          ctx.fillStyle = '#0d0f13'; ctx.fillRect(gx - 170 * S, H * .1, 340 * S, 60 * S);
          ctx.fillRect(gx - 175 * S, H * .1, 10 * S, H * .52); ctx.fillRect(gx + 165 * S, H * .1, 10 * S, H * .52);
          for (var i = 0; i < 5; i++) for (var r = 0; r < 2; r++) {
            var lx = gx + (i - 2) * 62 * S, ly = H * .1 + (17 + r * 26) * S, on = t > .12 + i * .2 && t < go;
            circle(lx, ly, 11 * S, '#1e2128');
            if (on) { circle(lx, ly, 9 * S, '#ff2020'); glow(lx, ly, 40 * S, '#ff2020', .45); }
          }
        }
        var shake = t < go ? Math.sin(t * 90) * 1.2 * S : 0;                                        // revving on the grid
        var cx = W * .55 - ease(run / .9) * W * .22;   // the camera keeps up with the car once it's away
        if (run > 0) streaks(t, 30, H * .55, road, 1.4, '#cfe2ff', 1);
        lean(cx, road + shake, 0, 1.25, function () { f1car(t, t * (2 + run * 40), ['#2f7cff', '#ffd21a', '#123a8a']); });
        if (run > 0) glow(cx + 160 * S * 1.25, road - 30 * S, 60 * S, '#ffb070', .3 * clamp(1 - run));   // heat haze from the exhaust
      },
      moto: function (t) {
        var pan = t * W * .9;
        sky(['#07050b', '#1b0c16', '#46142a'], H * .6);
        for (var l = 0; l < 4; l++) glow(((l * W * .33 - pan * .15) % W + W) % W, H * .12, 150 * S, '#ffd6e0', .2);
        hills(H * .6, 60 * S, '#1a0f16', 2, pan * .1);
        crowd(-((pan * .4) % (W * .5)), W + 400 * S, H * .62, H * .14, 9);
        ctx.fillStyle = '#2f8a3a'; ctx.fillRect(0, H * .62, W, H * .04);                           // grass
        ctx.fillStyle = vgrad(H * .66, H, ['#26282e', '#121317']); ctx.fillRect(0, H * .66, W, H);
        var road = H * .84; kerbs(road + 8 * S, 12 * S, -pan * 1.5, '#e8e8e8', '#d8262e');
        streaks(t, 34, H * .45, road, 1.5, '#ffd6e0', 1);
        // in from the left, then the front wheel lifts into a wheelie
        var p = ease(t / 1.4), x = -260 * S + p * (W * .5 + 200 * S), wh = .24 * clamp((t - 1.1) / .5) * (1 - clamp((t - 2.8) / .6));
        lean(x, road, 0, 1.4, function () { ctx.translate(-72, 0); ctx.rotate(-wh); ctx.translate(72, 0); gpBike(t, t * 30, ['#e8202e', '#ffffff', '#8a0f18']); });
        glow(x + 100 * S * 1.4, road - 100 * S, 80 * S, '#fff2c0', .3);
      },
      boat: function (t) {
        sky(['#0a1f33', '#2c5878', '#e3a46c'], H * .55);
        glow(W * .25, H * .52, 320 * S, '#ffc27a', .5);
        hills(H * .55, 40 * S, '#1c3040', 4, t * 20 * S);                                         // far coast
        var sea = H * .55;
        ctx.fillStyle = vgrad(sea, H, ['#1d5468', '#0c2e3c', '#04141b']); ctx.fillRect(0, sea, W, H - sea);
        ctx.strokeStyle = 'rgba(190,240,250,.18)'; ctx.lineWidth = 2 * S;
        for (var r = 0; r < 10; r++) {                                                             // swell
          var y = sea + 10 * S + r * r * 5 * S; ctx.beginPath();
          for (var x = 0; x <= W; x += 14) ctx.lineTo(x, y + Math.sin(x / (50 * S + r * 8 * S) + t * 5 + r) * (2 + r) * S);
          ctx.stroke();
        }
        for (var b = 0; b < 3; b++) {                                                              // orange turn buoys flying past
          var bx = ((W * (1.2 + b * .55) - t * W * .8) % (W * 1.6) + W * 1.6) % (W * 1.6) - W * .2, by = sea + (40 + b * 50) * S;
          shape([bx - 10 * S, by, bx + 10 * S, by, bx, by - 30 * S, 'z'], '#ff7a1a');
        }
        var p = ease(t / 1.8), hx = -300 * S + p * (W * .5 + 300 * S), hy = H * .74 + Math.sin(t * 7) * 3 * S;
        for (var i = 0; i < 140; i++) {                                                            // the huge rooster tail of spray
          var a = rand(i), d = (t * 1.8 + a) % 1;
          var sx = hx - 150 * S * 1.3 - d * (360 + rand(i + 2) * 120) * S, sy = hy - 10 * S - Math.sin(d * Math.PI) * (140 + rand(i + 4) * 90) * S * (.6 + .4 * clamp(t * 2));
          ctx.fillStyle = 'rgba(235,250,255,' + (.42 * (1 - d)) + ')';
          ctx.beginPath(); ctx.arc(sx, sy, (3 + 14 * d) * S, 0, 7); ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.fillRect(hx - 400 * S, hy - 2 * S, 600 * S, 3 * S);   // wake line
        lean(hx, hy, -.03 + Math.sin(t * 5) * .01, 1.3, function () { hydro(t, ['#f4f4f2', '#7b3fe4']); });
      },
      kart: function (t) {
        var pan = t * W * 1.1;
        sky(['#0b1420', '#22405e', '#7fb3d9'], H * .55);
        hills(H * .55, 50 * S, '#2c5a3a', 5, pan * .08); hills(H * .58, 30 * S, '#204a2c', 7, pan * .2);
        ctx.fillStyle = '#2f7d3a'; ctx.fillRect(0, H * .58, W, H * .08);                           // grass
        var tyreY = H * .64;                                                                        // tyre wall
        for (var k = 0; k < W / (22 * S) + 4; k++) {
          var tx = ((k * 22 * S - pan * .9) % (W + 44 * S) + W + 44 * S) % (W + 44 * S) - 22 * S;
          for (var s = 0; s < 2; s++) circle(tx, tyreY - s * 16 * S, 10 * S, (k + s) % 3 === 0 ? '#e8e8e8' : '#15171a');
        }
        ctx.fillStyle = vgrad(H * .66, H, ['#3a3d44', '#1d1f24']); ctx.fillRect(0, H * .66, W, H);
        var road = H * .84; kerbs(H * .66, 10 * S, -pan * 1.3, '#e8e8e8', '#d8262e');
        streaks(t, 26, H * .7, road, 1.4, '#ffffff', 1);
        for (var c = 1; c >= 0; c--) {                                                              // a rival chasing, then you in the KZ2
          var p = ease((t - c * .2) / 1.6), x = -240 * S + p * (W * (.55 - c * .2) + 200 * S);
          lean(x, road - c * 34 * S, Math.sin(t * 30 + c) * .006, 1.45 - c * .2, (function (c) { return function () {
            kz2(t, t * 35, c ? ['#e8eaee', '#2f7cff'] : ['#10161c', '#ff6b3d'], c ? '#2f7cff' : '#ffd21a');
          }; })(c));
        }
      },
      train: function (t) {
        sky(['#05040d', '#140f2c', '#2b1f52'], H * .6); stars(70, .6, H * .4);
        ctx.drawImage(layer('city', W, H * .6, function () {                                         // city behind (drawn once)
          for (var b = 0; b < 16; b++) {
            var bw = (40 + rand(b) * 70) * S, bh = (60 + rand(b + 3) * 180) * S, bx = b * W / 14 - 30 * S;
            ctx.fillStyle = '#0d0b1c'; ctx.fillRect(bx, H * .6 - bh, bw, bh);
            for (var wy = 0; wy < bh - 14 * S; wy += 14 * S) for (var wx = 6 * S; wx < bw - 8 * S; wx += 12 * S) if (rand(b * 99 + wy + wx) > .6) { ctx.fillStyle = 'rgba(255,214,150,.5)'; ctx.fillRect(bx + wx, H * .6 - bh + wy + 6 * S, 5 * S, 6 * S); }
          }
        }), 0, 0, W, H * .6);
        ctx.fillStyle = '#1c1a2a'; ctx.fillRect(0, H * .6, W, H * .2);                              // track bed
        ctx.strokeStyle = '#4a4660'; ctx.lineWidth = 2 * S; ctx.beginPath(); ctx.moveTo(0, H * .18); ctx.lineTo(W, H * .18); ctx.stroke();   // overhead wire
        // the N700 slides in from the right and slows to stop by the platform
        var p = ease(t / 2.4), sc = Math.min(W / 900, H / 380) * 1.15 / S;
        var nx = W * 1.05 - p * W * .82, ny = H * .79;
        var poles = t * (1 - p) * 0 + (1 - Math.pow(1 - clamp(t / 2.4), 4)) * W * 3;                  // mast poles fly past while it's fast
        for (var m = 0; m < 6; m++) { var mx = ((m * W * .3 - poles * .4) % (W * 1.2) + W * 1.2) % (W * 1.2) - W * .1; ctx.fillStyle = '#2a2740'; ctx.fillRect(mx, H * .16, 6 * S, H * .45); }
        lean(nx, ny, 0, sc, function () { n700(3000); });
        // the platform in front: yellow line and a few people waiting
        ctx.fillStyle = vgrad(H * .82, H, ['#3a3748', '#1a1826']); ctx.fillRect(0, H * .82, W, H);
        ctx.fillStyle = '#ffd21a'; ctx.fillRect(0, H * .835, W, 4 * S);
        for (var q = 0; q < 5; q++) {
          var px = W * (.12 + q * .2), ph = 70 * S;
          ctx.fillStyle = '#0b0a12'; ctx.fillRect(px - 9 * S, H - ph - 6 * S, 18 * S, ph); circle(px, H - ph - 14 * S, 10 * S, '#0b0a12');
        }
        glow(nx + 18 * S * sc, ny - 20 * S * sc, 120 * S, '#fff6cc', .5);
      },
      rocket: function (t) {
        var lift = 1.0, up = Math.max(0, t - lift), rise = up * up * H * .065;
        sky(['#000004', '#040a1e', '#0e1d3c', '#24375c'], H * .9); stars(160, 1, H * .7);
        var ground = H * .9, x = W > H ? W * .74 : W * .5, h = Math.min(H * .62, 560 * S);
        // pad, flame trench and the tower
        ctx.fillStyle = '#06070b'; ctx.fillRect(0, ground, W, H - ground);
        ctx.fillStyle = '#14161c'; ctx.fillRect(x - h * .2, ground - 10 * S, h * .4, 10 * S);
        var tx = x + h * .11;
        ctx.fillStyle = '#1c1f26'; ctx.fillRect(tx, ground - h * 1.05, h * .06, h * 1.05);
        ctx.strokeStyle = '#2b2f38'; ctx.lineWidth = 1.5 * S;
        for (var yy = 0; yy < h; yy += h * .05) { ctx.beginPath(); ctx.moveTo(tx, ground - yy); ctx.lineTo(tx + h * .06, ground - yy - h * .05); ctx.stroke(); }
        circle(tx + h * .03, ground - h * 1.06, 3 * S, t % .8 < .4 ? '#ff3030' : '#661010');        // blinking light on top
        // big countdown before liftoff
        if (t < lift) {
          var n = 3 - Math.floor(t / (lift / 3)), f = (t % (lift / 3)) / (lift / 3);
          var dg = TI && TI.digits && TI.digits[3 - n];
          if (dg) { ctx.save(); ctx.globalAlpha = 1 - f; ctx.translate(W > H ? W * .32 : W * .5, H * .45); var k = (1 + f * .4) / 1.4; ctx.scale(k, k); pic(dg, 0, 0); ctx.restore(); }
        }
        var ry = ground - 6 * S - rise;
        if (t > lift - .25) {                                                                       // nine-engine plume
          var fl = 1 + Math.sin(t * 60) * .08, len = h * (.25 + clamp(up * 2) * .5) * fl;
          var fg = ctx.createLinearGradient(0, ry, 0, ry + len);
          fg.addColorStop(0, '#ffffff'); fg.addColorStop(.2, '#ffe08a'); fg.addColorStop(.6, 'rgba(255,140,40,.7)'); fg.addColorStop(1, 'rgba(255,80,20,0)');
          var fw = h * .05;
          shape([x - fw, ry, 'q', x - fw * 1.8, ry + len * .5, x, ry + len, 'q', x + fw * 1.8, ry + len * .5, x + fw, ry, 'z'], fg);
          glow(x, ry + h * .05, h * .4, '#ffb050', .6);
        }
        for (var i = 0; i < 90; i++) {                                                              // steam and smoke billowing out of the trench
          var a = rand(i), d = ((t - lift + .3) * .6 + a) % 1;
          if (t < lift - .3) break;
          var side = a < .5 ? -1 : 1;
          ctx.fillStyle = 'rgba(225,225,232,' + (.22 * (1 - d)) + ')';
          ctx.beginPath(); ctx.arc(x + side * (20 + d * 420 * (.5 + rand(i + 1))) * S, ground - (10 + d * 70 * rand(i + 2)) * S, (20 + d * 70) * S, 0, 7); ctx.fill();
        }
        lean(x, ry, 0, 1 / S, function () { falcon9(t, h); });
      },
    };

    // ---------- the big title ----------
    // The words are drawn once, with their glow, by the page (it has the fonts); here they are only moved and faded.
    function pic(o, x, y) { ctx.drawImage(o.img, x - o.w / 2, y - o.h / 2, o.w, o.h); }
    function title(t) {
      if (!TI) return;
      var a = ease((t - .9) / .35);
      if (key === 'rocket') a = ease((t - 1.15) / .35);
      if (a <= 0) return;
      var t0 = key === 'rocket' ? .25 : 0; t -= t0;
      var big = TI.big, cx = W / 2, cy = Math.max(H * .27, H * .07 + big * .62 + 30 * S);
      if (key === 'rocket' && W > H) cx = W * .36;
      ctx.save();
      ctx.globalAlpha = a;
      if (TI.brand) pic(TI.brand, cx, cy - big * .62);
      var slam = 1 + (1 - ease((t - .95) / .3)) * .6;                                             // the game name slams in
      ctx.translate(cx, cy); ctx.scale(slam, slam);
      pic(TI.name, 0, 0);
      ctx.restore();
      var fl = clamp(1 - Math.abs(t - 1.22) / .12);                                              // a flash when it lands
      if (fl > 0) { ctx.fillStyle = 'rgba(255,255,255,' + fl * .3 + ')'; ctx.fillRect(0, 0, W, H); }
      var ln = ease((t - 1.2) / .5), lw = Math.min(W * .7, big * G.name.length * .55);           // line sweeps out, then the tagline
      ctx.fillStyle = G.color; ctx.fillRect(cx - lw / 2 * ln, cy + big * .5, lw * ln, 4 * S + 1);
      var tl = ease((t - 1.45) / .4);
      if (tl > 0) {
        ctx.save(); ctx.globalAlpha = tl;
        pic(TI.line, cx, cy + big * .5 + 20 * S + 8 + TI.lineFont * .6 + (1 - tl) * 10);
        ctx.restore();
      }
    }
    function bars(t) {                                    // movie-style black bars that slide away at the end
      var b = H * .07 * (1 - ease((t - LONG + .5) / .4));
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, b); ctx.fillRect(0, H - b, W, b);
    }
    // TV-style graphics, like a sports broadcast: a LIVE bug in the corner and a name strip along the bottom
    function tv(t) {
      if (!TI || !TI.bug) return;
      var top = H * .07 * (1 - ease((t - LONG + .5) / .4)) + 12 * S + 6, left = 14 * S + 10;
      var a = ease((t - .25) / .35);
      if (a > 0) {
        ctx.save(); ctx.globalAlpha = a; ctx.translate((1 - a) * -40 * S, 0);
        var bh = Math.max(TI.live.h, TI.bug.h) * .62, lw = TI.live.w * .8 + bh * .6, bw = TI.bug.w * .9 + 18 * S;
        ctx.fillStyle = '#e10600'; ctx.fillRect(left, top, lw, bh);
        if (t % 1 < .6) circle(left + bh * .3, top + bh / 2, bh * .12, '#fff');
        ctx.drawImage(TI.live.img, left + bh * .45 + (lw - bh * .45 - TI.live.w) / 2, top + bh / 2 - TI.live.h / 2, TI.live.w, TI.live.h);
        ctx.fillStyle = 'rgba(8,10,14,.82)'; ctx.fillRect(left + lw, top, bw, bh);
        ctx.fillStyle = G.color; ctx.fillRect(left + lw, top + bh - 3 * S, bw, 3 * S);
        ctx.drawImage(TI.bug.img, left + lw + (bw - TI.bug.w) / 2, top + bh / 2 - TI.bug.h / 2, TI.bug.w, TI.bug.h);
        ctx.restore();
      }
      var b = ease((t - 1.75) / .45);                   // the name strip slides in from the left
      if (b > 0 && TI.l1) {
        var sc = Math.min(1, (W - 32) / (Math.max(TI.l1.w, TI.l2.w) + 40 * S)), bottom = H - H * .07 * (1 - ease((t - LONG + .5) / .4)) - 20 * S - 10;
        var w = (Math.max(TI.l1.w, TI.l2.w) * .97 + 40 * S) * sc, h1 = TI.l1.h * .62 * sc, h2 = TI.l2.h * .62 * sc, x = left - (1 - b) * (w + 40), y = bottom - h1 - h2;
        ctx.save(); ctx.globalAlpha = b;
        ctx.fillStyle = 'rgba(8,10,14,.86)'; shape([x, y, x + w, y, x + w - 10 * S, y + h1, x, y + h1, 'z'], 'rgba(8,10,14,.86)');
        ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.fillRect(x, y + h1, w - 10 * S, h2);
        ctx.fillStyle = G.color; ctx.fillRect(x, y, 6 * S, h1 + h2);
        ctx.drawImage(TI.l1.img, x + 14 * S + 2, y + h1 / 2 - TI.l1.h * sc / 2, TI.l1.w * sc, TI.l1.h * sc);
        ctx.drawImage(TI.l2.img, x + 14 * S + 2, y + h1 + h2 / 2 - TI.l2.h * sc / 2, TI.l2.w * sc, TI.l2.h * sc);
        ctx.restore();
      }
    }
    function draw(t) {
      ctx.clearRect(0, 0, W, H);
      if (!overlay) SCENES[key](t);                     // with a 3D movie underneath, this canvas only carries the graphics
      else if (key === 'rocket' && t < 1) {             // ...and the rocket's big 3, 2, 1
        var n = 3 - Math.floor(t * 3), f = (t * 3) % 1, dg = TI && TI.digits && TI.digits[3 - n];
        if (dg) { ctx.save(); ctx.globalAlpha = 1 - f; ctx.translate(W > H ? W * .32 : W * .5, H * .45); var k = (1 + f * .4) / 1.4; ctx.scale(k, k); pic(dg, 0, 0); ctx.restore(); }
      }
      var v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .3, W / 2, H / 2, Math.max(W, H) * .75);   // dark edges
      v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,' + (overlay ? .35 : .5) + ')');
      ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
      tv(t);
      title(t);
      bars(t);
    }

    function frame(t) {
      if (still) t = Math.max(t, 1.8);                                   // calm version: no zooming, just the title
      draw(Math.min(t, LONG));
      var fin = clamp(t / .35); if (fin < 1) { ctx.fillStyle = 'rgba(0,0,0,' + (1 - fin) + ')'; ctx.fillRect(0, 0, W, H); }
    }
    var api = {
      init: function (o) { cv = o.canvas; ctx = cv.getContext('2d'); key = o.key; G = o.G; LONG = o.LONG; still = o.still; api.size(o); },
      size: function (o) {
        W = o.W; H = o.H; DPR = o.dpr; S = Math.min(W, H * 1.6) / 1000; cache = {};
        cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR); ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
        ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
      },
      titles: function (o) { TI = o; },
      overlay: function (on) { overlay = !!on; },
      frame: frame,
    };
    // In a worker: draw on our own, every screen refresh, even while the page is busy loading the game
    if (typeof document === 'undefined' && scope.postMessage) {
      var epoch = null, stopped = false, times = [];   // times: when each frame was drawn (for checking smoothness)
      var next = scope.requestAnimationFrame ? function (f) { scope.requestAnimationFrame(f); } : function (f) { setTimeout(f, 16); };
      var loop = function () {
        if (stopped) return;
        if (epoch !== null) { frame((performance.timeOrigin + performance.now() - epoch) / 1000); times.push(performance.now()); }
        next(loop);
      };
      scope.onmessage = function (e) {
        var m = e.data;
        if (m.type === 'init') { api.init(m); loop(); }
        else if (m.type === 'size') api.size(m);
        else if (m.type === 'titles') api.titles(m.titles);
        else if (m.type === 'overlay') api.overlay(m.on);
        else if (m.type === 'start') epoch = m.epoch;
        else if (m.type === 'stop') stopped = true;
      else if (m.type === 'times') scope.postMessage({ type: 'times', times: times });
      };
    }
    return api;
  }
})();
