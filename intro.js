// Game intros: a short movie (about 3 seconds) that plays when a game opens.
// Any key, click or tap skips it, and that key press is not passed on to the game.
// Each game page loads this file at the top of <head>; the game is worked out from the page name.
// Everything is drawn here on a 2D canvas, so it needs no internet and no three.js.
(function () {
  var GAMES = {
    air:    { name: 'AIR',     line: 'Take to the skies',   color: '#ffb52e', sky: ['#0b1a33', '#3a2a4a', '#ff9a4a'] },
    race:   { name: 'RACING',  line: 'Lights out and away', color: '#4aa3ff', sky: ['#04060c', '#0a1426', '#14284a'] },
    moto:   { name: 'MOTO',    line: 'Lean in. Hold on.',   color: '#ff3b4a', sky: ['#07040a', '#1a0a12', '#3a1020'] },
    boat:   { name: 'BOATS',   line: 'Full throttle on the water', color: '#2fd4c4', sky: ['#04121a', '#0b2e3a', '#2a6a78'] },
    kart:   { name: 'KARTS',   line: 'Small karts. Big speed.', color: '#ff6b3d', sky: ['#0a0604', '#24120a', '#4a2010'] },
    train:  { name: 'TRAINS',  line: 'All aboard',          color: '#a78bfa', sky: ['#06040e', '#140c2a', '#2a1c4a'] },
    rocket: { name: 'ROCKETS', line: '3, 2, 1... liftoff!', color: '#c6f24e', sky: ['#000003', '#030616', '#0a1430'] },
  };
  var PAGES = { 'air.html': 'air', 'gp.html': 'race', 'moto.html': 'moto', 'boat.html': 'boat', 'kart.html': 'kart', 'train.html': 'train', 'rocket.html': 'rocket' };
  var me = document.currentScript;
  var key = (me && me.getAttribute('data-game')) || PAGES[location.pathname.split('/').pop()] || '';
  var G = GAMES[key];
  if (!G) return;
  if (/[?&]nointro\b/.test(location.search)) return;

  var LONG = 3.4;                                  // seconds
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- the cover ----------
  var box = document.createElement('div');
  box.id = 'erikaIntro';
  box.setAttribute('role', 'presentation');
  box.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:#000;cursor:pointer;opacity:1;transition:opacity .35s ease;touch-action:none;-webkit-user-select:none;user-select:none';
  var cv = document.createElement('canvas');
  cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  box.appendChild(cv);
  var hint = document.createElement('div');
  hint.textContent = ('ontouchstart' in window) ? 'Tap to skip' : 'Press any key to skip';
  hint.style.cssText = 'position:absolute;right:max(16px,env(safe-area-inset-right));bottom:max(14px,env(safe-area-inset-bottom));font:600 12px/1 Inter,system-ui,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:rgba(255,255,255,.55);pointer-events:none';
  box.appendChild(hint);
  (document.body || document.documentElement).appendChild(box);
  var ctx = cv.getContext('2d');

  var W = 0, H = 0, S = 1;
  function size() {
    var d = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight; S = Math.min(W, H * 1.6) / 1000;
    cv.width = Math.round(W * d); cv.height = Math.round(H * d);
    ctx.setTransform(d, 0, 0, d, 0, 0);
  }
  size();
  window.addEventListener('resize', size);

  // ---------- helpers ----------
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function ease(x) { x = clamp(x); return 1 - Math.pow(1 - x, 3); }
  function inout(x) { x = clamp(x); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
  function rand(i) { var s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
  function glow(x, y, r, color, a) {
    var g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, hexA(color, a)); g.addColorStop(1, hexA(color, 0));
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function hexA(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  function sky() {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, G.sky[0]); g.addColorStop(.62, G.sky[1]); g.addColorStop(1, G.sky[2]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  function streaks(t, n, y0, y1, speed, color) {
    ctx.lineCap = 'round';
    for (var i = 0; i < n; i++) {
      var y = y0 + rand(i) * (y1 - y0), len = (60 + rand(i + 9) * 220) * S;
      var x = W + 300 * S - ((t * speed * (0.6 + rand(i + 3)) * W + rand(i + 5) * W * 2) % (W * 2 + 600 * S));
      ctx.strokeStyle = hexA(color, .12 + rand(i + 7) * .35);
      ctx.lineWidth = (1 + rand(i + 1) * 2.5) * S;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len, y); ctx.stroke();
    }
  }
  function stars(n, a) {
    for (var i = 0; i < n; i++) {
      ctx.fillStyle = 'rgba(255,255,255,' + (a * (.3 + rand(i + 40) * .7)) + ')';
      var r = (rand(i + 80) * 1.6 + .4) * S;
      ctx.fillRect(rand(i) * W, rand(i + 20) * H * .8, r, r);
    }
  }

  // ---------- one little scene per game (x, y in screen pixels; S = scale) ----------
  var SCENES = {
    air: function (t) {
      sky();
      glow(W * .72, H * .78, 420 * S, '#ffb070', .55);                  // low sun
      for (var i = 0; i < 7; i++) {                                     // drifting clouds
        var cx = ((rand(i) * W * 1.4) - t * (40 + rand(i + 2) * 70) * S) % (W * 1.4), cy = H * (.45 + rand(i + 4) * .45);
        if (cx < -W * .2) cx += W * 1.4;
        ctx.fillStyle = 'rgba(255,220,200,' + (.06 + rand(i + 6) * .08) + ')';
        ctx.beginPath(); ctx.ellipse(cx, cy, 160 * S, 26 * S, 0, 0, 7); ctx.fill();
      }
      var p = ease(t / 2.2), x = -200 * S + p * (W * .55 + 260 * S), y = H * .62 - p * H * .22;
      ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 3 * S;   // contrail
      ctx.beginPath(); ctx.moveTo(x - 30 * S, y + 4 * S); ctx.lineTo(-40, H * .62 + 4 * S); ctx.stroke();
      ctx.save(); ctx.translate(x, y); ctx.rotate(-.2); ctx.scale(S * 1.3, S * 1.3);
      ctx.fillStyle = '#10131a';
      ctx.beginPath(); ctx.moveTo(-60, 0); ctx.quadraticCurveTo(-50, -9, 0, -8); ctx.lineTo(55, -4); ctx.quadraticCurveTo(70, 0, 55, 4); ctx.lineTo(-55, 5); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(5, -2); ctx.lineTo(-25, 40); ctx.lineTo(-10, 40); ctx.lineTo(28, 0); ctx.closePath(); ctx.fill();   // wing
      ctx.beginPath(); ctx.moveTo(-48, -4); ctx.lineTo(-66, -30); ctx.lineTo(-56, -30); ctx.lineTo(-36, -4); ctx.closePath(); ctx.fill(); // tail
      ctx.fillStyle = G.color; ctx.fillRect(40, -6, 8, 3);              // cockpit glint
      ctx.restore();
    },
    race: function (t) {
      sky();
      var road = H * .7;
      ctx.fillStyle = '#0b0d12'; ctx.fillRect(0, road, W, H - road);
      for (var k = 0; k < 14; k++) {                                    // kerb
        ctx.fillStyle = k % 2 ? '#e8e8e8' : '#d8262e';
        var kx = ((k * 90 * S - t * 1400 * S) % (14 * 90 * S) + 14 * 90 * S) % (14 * 90 * S) - 90 * S;
        ctx.fillRect(kx, road, 90 * S, 10 * S);
      }
      // start lights: five reds, then out
      for (var i = 0; i < 5 && t < 1.2; i++) {
        var on = t > .15 + i * .18 && t < 1.2;
        ctx.fillStyle = '#16181d'; ctx.beginPath(); ctx.arc(W / 2 + (i - 2) * 56 * S, H * .55, 20 * S, 0, 7); ctx.fill();
        if (on) { ctx.fillStyle = '#ff2a2a'; ctx.beginPath(); ctx.arc(W / 2 + (i - 2) * 56 * S, H * .55, 15 * S, 0, 7); ctx.fill(); glow(W / 2 + (i - 2) * 56 * S, H * .55, 50 * S, '#ff2a2a', .5); }
      }
      if (t > 1.2) {
        streaks(t, 40, H * .3, road, 1.6, G.color);
        var p = ease((t - 1.2) / .7), x = W + 200 * S - p * (W * .5 + 420 * S);
        car(x, road - 6 * S, 1.6);
      }
    },
    moto: function (t) {
      sky();
      var road = H * .72;
      ctx.fillStyle = '#0c0a0d'; ctx.fillRect(0, road, W, H - road);
      streaks(t, 46, H * .25, road, 1.8, G.color);
      var p = ease(t / 1.6), x = -220 * S + p * (W * .5 + 160 * S);
      ctx.save(); ctx.translate(x, road); ctx.rotate(-.12 * p); ctx.scale(S * 1.5, S * 1.5);
      ctx.fillStyle = '#0a0a0c'; ctx.strokeStyle = '#0a0a0c'; ctx.lineWidth = 9;
      ctx.beginPath(); ctx.arc(-48, -20, 20, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.arc(48, -20, 20, 0, 7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-50, -24); ctx.lineTo(-20, -52); ctx.lineTo(30, -58); ctx.lineTo(58, -40); ctx.lineTo(48, -22); ctx.lineTo(-10, -22); ctx.closePath(); ctx.fill();
      ctx.fillStyle = G.color; ctx.beginPath(); ctx.moveTo(-10, -50); ctx.lineTo(30, -58); ctx.lineTo(52, -44); ctx.lineTo(10, -40); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#0a0a0c'; ctx.beginPath(); ctx.ellipse(0, -72, 24, 12, -.3, 0, 7); ctx.fill();    // rider tucked in
      ctx.beginPath(); ctx.arc(22, -78, 10, 0, 7); ctx.fill();
      ctx.restore();
      glow(x + 80 * S * 1.5, road - 50 * S, 90 * S, '#fff2c0', .35);
    },
    boat: function (t) {
      sky();
      var sea = H * .62;
      var g = ctx.createLinearGradient(0, sea, 0, H); g.addColorStop(0, '#0d3a48'); g.addColorStop(1, '#041015');
      ctx.fillStyle = g; ctx.fillRect(0, sea, W, H - sea);
      ctx.strokeStyle = 'rgba(160,240,240,.18)'; ctx.lineWidth = 2 * S;
      for (var r = 0; r < 9; r++) {                                     // rolling waves
        var y = sea + 14 * S + r * r * 6 * S; ctx.beginPath();
        for (var x = 0; x <= W; x += 12) ctx.lineTo(x, y + Math.sin(x / (60 * S) + t * 4 + r) * (3 + r) * S);
        ctx.stroke();
      }
      var p = ease(t / 1.8), bx = -260 * S + p * (W * .5 + 220 * S), by = sea + 46 * S + Math.sin(t * 6) * 4 * S;
      for (var i = 0; i < 40; i++) {                                    // spray behind the boat
        var a = rand(i), d = (t * 3 + a) % 1;
        ctx.fillStyle = 'rgba(220,255,255,' + (.5 * (1 - d)) + ')';
        ctx.beginPath(); ctx.arc(bx - 80 * S - d * 240 * S, by - d * (30 + rand(i + 3) * 40) * S + d * d * 60 * S, (2 + 4 * d) * S, 0, 7); ctx.fill();
      }
      ctx.save(); ctx.translate(bx, by); ctx.rotate(-.08); ctx.scale(S * 1.5, S * 1.5);
      ctx.fillStyle = '#eef6f8'; ctx.beginPath(); ctx.moveTo(-80, -6); ctx.lineTo(70, -6); ctx.quadraticCurveTo(95, -6, 100, -14); ctx.lineTo(90, 6); ctx.lineTo(-76, 8); ctx.closePath(); ctx.fill();
      ctx.fillStyle = G.color; ctx.fillRect(-70, 0, 150, 4);
      ctx.fillStyle = '#0a1a20'; ctx.beginPath(); ctx.moveTo(-20, -6); ctx.lineTo(10, -22); ctx.lineTo(40, -22); ctx.lineTo(46, -6); ctx.closePath(); ctx.fill();
      ctx.restore();
    },
    kart: function (t) {
      sky();
      var road = H * .72;
      ctx.fillStyle = '#121012'; ctx.fillRect(0, road, W, H - road);
      var sz = 26 * S, off = (t * 600 * S) % (sz * 2);                  // checkered strip
      for (var cx = -sz * 2; cx < W + sz * 2; cx += sz) for (var cy = 0; cy < 2; cy++) {
        ctx.fillStyle = ((Math.round((cx + off) / sz) + cy) % 2) ? '#f2f2f2' : '#111';
        ctx.fillRect(cx - off % sz, road + cy * sz, sz, sz);
      }
      streaks(t, 36, H * .3, road, 1.5, G.color);
      for (var k = 0; k < 2; k++) {                                     // two karts side by side
        var p = ease((t - k * .18) / 1.6), x = -200 * S + p * (W * (.52 - k * .12) + 160 * S);
        ctx.save(); ctx.translate(x, road - (k ? 26 : 0) * S); ctx.scale(S * (1.4 - k * .25), S * (1.4 - k * .25));
        ctx.fillStyle = '#0a0a0a';
        ctx.beginPath(); ctx.arc(-34, -12, 13, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(34, -12, 11, 0, 7); ctx.fill();
        ctx.fillStyle = k ? '#e8e8e8' : G.color; ctx.beginPath(); ctx.moveTo(-50, -20); ctx.lineTo(48, -20); ctx.lineTo(56, -30); ctx.lineTo(20, -30); ctx.lineTo(0, -38); ctx.lineTo(-40, -34); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#0a0a0a'; ctx.beginPath(); ctx.arc(-10, -54, 13, 0, 7); ctx.fill(); ctx.fillRect(-22, -48, 20, 16);
        ctx.restore();
      }
    },
    train: function (t) {
      sky(); stars(60, .5);
      var hz = H * .55, cx = W / 2;
      ctx.fillStyle = '#07060c'; ctx.fillRect(0, hz, W, H - hz);
      ctx.strokeStyle = 'rgba(200,190,255,.5)'; ctx.lineWidth = 3 * S;      // two rails into the distance
      ctx.beginPath(); ctx.moveTo(cx - 8 * S, hz); ctx.lineTo(cx - W * .5, H); ctx.moveTo(cx + 8 * S, hz); ctx.lineTo(cx + W * .5, H); ctx.stroke();
      ctx.strokeStyle = 'rgba(120,100,180,.35)';
      for (var i = 0; i < 16; i++) {                                     // sleepers rushing toward you
        var d = ((i / 16) + t * .9) % 1, z = d * d, y = hz + z * (H - hz), half = 8 * S + z * W * .5;
        ctx.lineWidth = (1 + z * 8) * S; ctx.beginPath(); ctx.moveTo(cx - half * 1.1, y); ctx.lineTo(cx + half * 1.1, y); ctx.stroke();
      }
      var p = inout(t / 2.4), s = .15 + p * 1.15, ty = hz - 10 * S + p * H * .38;   // train coming at you
      glow(cx, ty - 40 * S * s, (120 + 500 * p) * S, '#fff6d0', .25 + p * .5);
      ctx.save(); ctx.translate(cx, ty); ctx.scale(S * s, S * s);
      ctx.fillStyle = '#14101f'; ctx.beginPath(); ctx.moveTo(-70, 0); ctx.lineTo(-70, -110); ctx.quadraticCurveTo(0, -150, 70, -110); ctx.lineTo(70, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = hexA(G.color, .9); ctx.fillRect(-56, -100, 112, 36);
      ctx.fillStyle = '#fff6d0'; ctx.beginPath(); ctx.arc(-40, -30, 10, 0, 7); ctx.arc(40, -30, 10, 0, 7); ctx.fill();
      ctx.restore();
    },
    rocket: function (t) {
      sky(); stars(140, 1);
      var ground = H * .86;
      var p = Math.max(0, t - .5), rise = p * p * H * .08, x = W > H ? W * .8 : W * .5, y = ground - rise;
      for (var i = 0; i < 60; i++) {                                    // smoke clouds on the pad
        var a = rand(i), d = ((t * .7 + a) % 1);
        ctx.fillStyle = 'rgba(210,210,220,' + (.18 * (1 - d) * clamp(t * 2)) + ')';
        ctx.beginPath(); ctx.arc(x + (a - .5) * 2 * d * 380 * S, ground - d * 50 * S, (20 + d * 60) * S, 0, 7); ctx.fill();
      }
      ctx.fillStyle = '#05060a'; ctx.fillRect(0, ground, W, H - ground);
      ctx.fillRect(x + 50 * S, ground - 230 * S, 14 * S, 230 * S);        // tower
      var f = 1 + Math.sin(t * 40) * .15;                               // flame
      var fg = ctx.createLinearGradient(0, y, 0, y + 150 * S * f);
      fg.addColorStop(0, '#ffffff'); fg.addColorStop(.25, '#ffd36a'); fg.addColorStop(1, 'rgba(255,90,30,0)');
      ctx.fillStyle = fg; ctx.beginPath(); ctx.moveTo(x - 14 * S, y); ctx.quadraticCurveTo(x, y + 190 * S * f, x + 14 * S, y); ctx.fill();
      glow(x, y + 30 * S, 160 * S, '#ffb050', .55);
      ctx.save(); ctx.translate(x, y); ctx.scale(S, S);
      ctx.fillStyle = '#e9edf2'; ctx.beginPath(); ctx.moveTo(-16, 0); ctx.lineTo(-16, -180); ctx.quadraticCurveTo(0, -230, 16, -180); ctx.lineTo(16, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#0c0e12'; ctx.fillRect(-16, -60, 32, 10);
      ctx.fillStyle = G.color; ctx.beginPath(); ctx.moveTo(-16, -10); ctx.lineTo(-30, 4); ctx.lineTo(-16, 0); ctx.moveTo(16, -10); ctx.lineTo(30, 4); ctx.lineTo(16, 0); ctx.fill();
      ctx.restore();
    },
  };
  function car(x, y, sc) {                                             // a single-seater racing car, facing left
    ctx.save(); ctx.translate(x, y); ctx.scale(S * sc, S * sc);
    ctx.fillStyle = '#0a0c10';
    ctx.beginPath(); ctx.arc(-58, -15, 15, 0, 7); ctx.arc(62, -15, 16, 0, 7); ctx.fill();
    ctx.fillStyle = G.color;
    ctx.beginPath(); ctx.moveTo(-100, -14); ctx.lineTo(-40, -26); ctx.lineTo(10, -30); ctx.lineTo(20, -42); ctx.lineTo(50, -42); ctx.lineTo(80, -30); ctx.lineTo(90, -16); ctx.closePath(); ctx.fill();
    ctx.fillRect(78, -54, 26, 8); ctx.fillRect(-104, -18, 22, 6);      // wings
    ctx.fillStyle = '#0a0c10'; ctx.beginPath(); ctx.arc(28, -42, 8, 0, 7); ctx.fill();
    ctx.restore();
  }

  // ---------- the big title ----------
  function title(t) {
    var a = ease((t - .9) / .35);
    if (a <= 0) return;
    var cx = W / 2, cy = H * .3, big = Math.min(150 * S * 1.4, W / (G.name.length * .62 + 1));
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // "ERIKA" above
    ctx.globalAlpha = a;
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 ' + Math.round(26 * S * 1.2 + 6) + 'px Saira, "Saira Condensed", Inter, sans-serif';
    spaced('ERIKA', cx, cy - big * .62, 12 * S + 4);
    // the game name slams in
    var slam = 1 + (1 - ease((t - .95) / .3)) * .6;
    ctx.translate(cx, cy); ctx.scale(slam, slam);
    ctx.shadowColor = G.color; ctx.shadowBlur = 40 * S;
    ctx.fillStyle = G.color;
    ctx.font = '800 italic ' + Math.round(big) + 'px "Saira Condensed", Saira, Impact, sans-serif';
    ctx.fillText(G.name, 0, 0);
    ctx.shadowBlur = 0;
    ctx.restore();
    // a flash when it lands
    var fl = clamp(1 - Math.abs(t - 1.22) / .12);
    if (fl > 0) { ctx.fillStyle = 'rgba(255,255,255,' + fl * .35 + ')'; ctx.fillRect(0, 0, W, H); }
    // line sweeps out, then the tagline
    var ln = ease((t - 1.2) / .5), lw = Math.min(W * .7, big * G.name.length * .55);
    ctx.fillStyle = G.color; ctx.fillRect(cx - lw / 2 * ln, cy + big * .5, lw * ln, 4 * S + 1);
    var tl = ease((t - 1.45) / .4);
    if (tl > 0) {
      ctx.globalAlpha = tl; ctx.fillStyle = '#e8edf3'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.font = '600 ' + Math.round(20 * S + 8) + 'px Inter, system-ui, sans-serif';
      ctx.fillText(G.line, cx, cy + big * .5 + 20 * S + 8 + (1 - tl) * 10);
      ctx.globalAlpha = 1;
    }
  }
  function spaced(txt, x, y, gap) {
    var total = 0, i, ws = [];
    for (i = 0; i < txt.length; i++) { ws.push(ctx.measureText(txt[i]).width); total += ws[i] + (i ? gap : 0); }
    var at = x - total / 2;
    ctx.textAlign = 'left';
    for (i = 0; i < txt.length; i++) { ctx.fillText(txt[i], at, y); at += ws[i] + gap; }
    ctx.textAlign = 'center';
  }

  // ---------- play it ----------
  var start = null, done = false, raf = 0;
  function frame(now) {
    if (done) return;
    if (start === null) start = now;
    var t = (now - start) / 1000;
    if (still) t = Math.max(t, 1.6);                                   // calm version: no zooming, just the title
    ctx.clearRect(0, 0, W, H);
    SCENES[key](Math.min(t, LONG));
    var v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .3, W / 2, H / 2, Math.max(W, H) * .75);   // dark edges
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.55)');
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    title(t);
    var fin = clamp(t / .35); if (fin < 1) { ctx.fillStyle = 'rgba(0,0,0,' + (1 - fin) + ')'; ctx.fillRect(0, 0, W, H); }
    if ((now - start) / 1000 >= (still ? 2.2 : LONG)) { finish(); return; }
    raf = requestAnimationFrame(frame);
  }
  window.__erikaIntroT = function (t) { done = true; cancelAnimationFrame(raf); ctx.clearRect(0, 0, W, H); SCENES[key](t); title(t); };   // for screenshots

  function finish() {
    if (done && !box.parentNode) return;
    done = true; cancelAnimationFrame(raf);
    box.style.opacity = '0';   // the cover still catches the click that follows a skip tap, so it can't hit a menu button
    ['keydown', 'keyup', 'pointerdown', 'mousedown', 'touchstart', 'click'].forEach(function (e) { window.removeEventListener(e, skip, true); });
    window.removeEventListener('resize', size);
    setTimeout(function () { if (box.parentNode) box.parentNode.removeChild(box); }, 400);
    window.dispatchEvent(new Event('erika-intro-done'));
  }
  // while the intro is on, keys and taps belong to it, not to the game behind
  function skip(e) {
    if (box.style.opacity === '0') return;
    e.stopPropagation(); if (e.cancelable && e.type !== 'keyup') e.preventDefault();
    if (e.type === 'keydown' || e.type === 'pointerdown' || e.type === 'touchstart' || e.type === 'mousedown') finish();
  }
  ['keydown', 'keyup', 'pointerdown', 'mousedown', 'touchstart', 'click'].forEach(function (e) { window.addEventListener(e, skip, { capture: true, passive: false }); });

  if (document.fonts && document.fonts.load) {                         // wait a moment for the title font, never long
    Promise.race([document.fonts.load('800 italic 100px "Saira Condensed"'), new Promise(function (r) { setTimeout(r, 400); })])
      .then(function () { raf = requestAnimationFrame(frame); }, function () { raf = requestAnimationFrame(frame); });
  } else raf = requestAnimationFrame(frame);
})();
