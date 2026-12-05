/* Delta photo mode: pause the game, move the camera around, take a picture.
   Works in every 3D game: add <script src="photo.js"></script> right after three.js loads,
   before the game's own code. It does not need anything from the game itself:
   - it notes which scene + camera the game draws each frame (by watching renderer.render)
   - to pause, it holds back the game's requestAnimationFrame calls and stops the game clock
     (performance.now) and game sounds (AudioContext) until photo mode closes
   - while paused it draws the same scene from its own camera, which you can spin and fly */
(function () {
  'use strict';
  const THREE = window.THREE;
  if (!THREE || !THREE.WebGLRenderer || window.ErikaPhoto) return;

  const P = window.ErikaPhoto = { on: false };
  let offset = 0, frozenAt = 0;                       // game clock: how long it has been paused in total

  /* ---------- game clock ---------- */
  const realNow = performance.now.bind(performance);
  performance.now = function () { return (P.on ? frozenAt : realNow()) - offset; };

  /* ---------- hold back the game loop ---------- */
  const realRAF = window.requestAnimationFrame.bind(window);
  const realCAF = window.cancelAnimationFrame.bind(window);
  const held = new Map();
  window.requestAnimationFrame = function (cb) {
    const id = realRAF(function (t) {
      if (P.on) { held.set(id, cb); return; }
      cb(t - offset);
    });
    return id;
  };
  window.cancelAnimationFrame = function (id) { held.delete(id); realCAF(id); };
  function releaseHeld() {
    const list = [...held.values()]; held.clear();
    for (const cb of list) window.requestAnimationFrame(cb);
  }

  /* ---------- game sounds ---------- */
  const contexts = [];
  for (const name of ['AudioContext', 'webkitAudioContext']) {
    const AC = window[name];
    if (!AC) continue;
    const Wrapped = function () { const c = new AC(...arguments); contexts.push(c); return c; };
    Wrapped.prototype = AC.prototype;
    try { window[name] = Wrapped; } catch (e) {}
  }
  const silenced = [];
  function soundsOff() { for (const c of contexts) if (c.state === 'running') { silenced.push(c); try { c.suspend(); } catch (e) {} } }
  function soundsOn() { while (silenced.length) { const c = silenced.pop(); try { c.resume(); } catch (e) {} } }

  /* ---------- watch what the game draws ---------- */
  // Each frame, every draw is noted. The "main" draw is the biggest one seen through a normal (perspective) camera:
  // that is the game world. Draws before it (like a mirror) and picture effects after it (like glow) are kept;
  // perspective draws after it (like a cockpit drawn over the world) are left out of photos.
  let shot = null, cur = null, lastShotAt = 0, drawing = false;
  const sizeBuf = new THREE.Vector2();
  // three.js sets renderer.render inside its constructor, so catch that moment with a setter on the prototype
  // and keep both: the game's real render (for photo mode to use) and a wrapped one (that notes what the game draws)
  const REAL = Symbol('realRender'), WRAP = Symbol('wrapRender');
  function note(r, scene, camera) {
    if (drawing || P.on || !camera || !scene) return;
    if (!cur || cur.renderer !== r) {
      const f = cur = { renderer: r, calls: [], main: -1, best: 0 };
      setTimeout(() => { if (cur === f) cur = null; if (f.main < 0) return;
        const m = f.calls[f.main]; f.scene = m.scene; f.camera = m.camera;
        // with two renderers on the page (a small preview, say), keep the bigger picture
        if (!shot || shot.renderer === r || f.best >= shot.best || realNow() - lastShotAt > 300) { shot = f; lastShotAt = realNow(); } }, 0);
    }
    const target = r.getRenderTarget();
    cur.calls.push({ scene, camera, target, autoClear: r.autoClear });
    if (camera.isPerspectiveCamera) {
      const size = target ? target.width * target.height : (r.getDrawingBufferSize(sizeBuf), sizeBuf.x * sizeBuf.y);
      if (size > cur.best) { cur.best = size; cur.main = cur.calls.length - 1; }
    }
  }
  const realRender = (r) => r[REAL];
  P.status = () => ({ seen: !!shot, msAgo: Math.round(realNow() - lastShotAt), calls: shot && shot.calls.length, main: shot && shot.main });
  try {
    Object.defineProperty(THREE.WebGLRenderer.prototype, 'render', {
      configurable: true,
      get() { return this[WRAP]; },
      set(fn) {
        this[REAL] = fn;
        this[WRAP] = function (scene, camera) { note(this, scene, camera); return fn.apply(this, arguments); };
      }
    });
  } catch (e) { return; }

  /* ---------- the photo camera ---------- */
  const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 5000);
  const target = new THREE.Vector3();
  const orb = { yaw: 0, pitch: 0, dist: 10 };
  const keys = new Set();
  const tmp = new THREE.Vector3(), fwd = new THREE.Vector3(), right = new THREE.Vector3();

  function pickTarget(scene, gameCam) {
    gameCam.getWorldPosition(cam.position);
    gameCam.getWorldQuaternion(cam.quaternion);
    cam.getWorldDirection(fwd);
    let dist = 10;
    try {   // spin around the nearest thing in the middle-low part of the screen (your vehicle, most of the time)
      const small = [];
      scene.traverse(o => {
        if (!o.isMesh || !o.visible || !o.geometry) return;
        const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
        if (g.boundingSphere && g.boundingSphere.radius * Math.max(o.scale.x, o.scale.y, o.scale.z) < 60) small.push(o);
      });
      const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
      ray.far = 120; ray.near = gameCam.near || 0.1;
      if (ray.layers) ray.layers.mask = gameCam.layers.mask;
      let best = Infinity;
      for (const y of [0, -0.15, -0.3, -0.45]) for (const x of [-0.12, 0, 0.12]) {
        ndc.set(x, y); ray.setFromCamera(ndc, gameCam);
        const hit = ray.intersectObjects(small, false)[0];
        if (hit && hit.distance > 1.2 && hit.distance < best) best = hit.distance;
      }
      if (best < Infinity) dist = best;
    } catch (e) {}
    target.copy(cam.position).addScaledVector(fwd, dist);
    orb.dist = dist;
    orb.yaw = Math.atan2(-fwd.x, -fwd.z);
    orb.pitch = Math.asin(Math.max(-1, Math.min(1, -fwd.y)));
  }
  // keep the camera above the ground: look straight down at the spot under it, now and then
  const down = new THREE.Raycaster(), DOWN = new THREE.Vector3(0, -1, 0), ground = { x: NaN, z: NaN, y: -Infinity, at: 0 };
  function groundUnder(x, z, fromY, scene) {
    const now = realNow();
    if (Math.hypot(x - ground.x, z - ground.z) < 0.3 || now - ground.at < 120) return ground.y;
    ground.x = x; ground.z = z; ground.at = now; ground.y = -Infinity;
    try {
      down.set(tmp.set(x, fromY + 1.5, z), DOWN); down.far = 3000;
      for (const h of down.intersectObjects(scene.children, true)) {
        const m = h.object.material;
        if (h.object.isMesh && h.object.visible && !(m && m.transparent && m.opacity < 0.5)) { ground.y = h.point.y; break; }
      }
    } catch (e) {}
    return ground.y;
  }
  function placeCam() {
    orb.pitch = Math.max(-1.45, Math.min(1.5, orb.pitch));
    orb.dist = Math.max(1.2, Math.min(400, orb.dist));
    const cp = Math.cos(orb.pitch);
    cam.position.set(target.x + Math.sin(orb.yaw) * cp * orb.dist, target.y + Math.sin(orb.pitch) * orb.dist, target.z + Math.cos(orb.yaw) * cp * orb.dist);
    const floor = groundUnder(cam.position.x, cam.position.z, Math.max(cam.position.y, target.y), shot.scene) + 0.4;
    if (cam.position.y < floor) cam.position.y = floor;
    cam.lookAt(target);
  }
  function fly(dt) {
    let f = 0, s = 0, u = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp') || pad.f) f += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown') || pad.b) f -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight') || pad.r) s += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft') || pad.l) s -= 1;
    if (keys.has('KeyE') || keys.has('Space') || pad.u) u += 1;
    if (keys.has('KeyQ') || keys.has('ShiftLeft') || pad.d) u -= 1;
    if (!f && !s && !u) return;
    const speed = Math.max(4, orb.dist * 1.2) * dt;
    fwd.set(-Math.sin(orb.yaw), 0, -Math.cos(orb.yaw));
    right.set(-fwd.z, 0, fwd.x);
    target.addScaledVector(fwd, f * speed).addScaledVector(right, s * speed);
    target.y += u * speed;
  }

  /* ---------- screen bits ---------- */
  const FILTERS = [
    { name: 'Normal', css: 'none' },
    { name: 'Black & white', css: 'grayscale(1) contrast(1.15)' },
    { name: 'Old photo', css: 'sepia(.85) contrast(1.05) brightness(.95)' },
    { name: 'Bright', css: 'saturate(1.6) contrast(1.1)' },
    { name: 'Sunset', css: 'sepia(.35) saturate(1.5) hue-rotate(-15deg) brightness(1.05)' },
    { name: 'Night', css: 'brightness(.7) saturate(.6) hue-rotate(185deg) contrast(1.2)' }
  ];
  let filterIx = 0;

  const css = `
  #ephoto-btn{position:fixed;right:12px;top:42%;z-index:2147483000;width:46px;height:46px;border-radius:50%;border:1px solid rgba(255,255,255,.45);
    background:rgba(10,14,22,.55);color:#fff;font:22px/44px system-ui;text-align:center;cursor:pointer;display:none;padding:0;
    backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);box-shadow:0 2px 10px rgba(0,0,0,.35)}
  #ephoto-btn:hover{background:rgba(232,120,60,.85)}
  #ephoto-btn.show{display:block}
  html.ephoto-on body *{visibility:hidden !important}
  html.ephoto-on canvas.ephoto-main, html.ephoto-on #ephoto, html.ephoto-on #ephoto *{visibility:visible !important}
  #ephoto{position:fixed;inset:0;z-index:2147483001;display:none;touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none;font-family:system-ui,sans-serif}
  #ephoto.drag{cursor:grabbing}
  html.ephoto-on #ephoto{display:block}
  #ephoto .ep-top{position:absolute;top:12px;left:50%;transform:translateX(-50%);background:rgba(10,14,22,.6);color:#fff;padding:7px 14px;border-radius:20px;
    font-size:13px;max-width:calc(100% - 24px);width:max-content;text-align:center;box-sizing:border-box;pointer-events:none}
  #ephoto .ep-bar{position:absolute;bottom:16px;left:50%;transform:translateX(-50%);display:flex;gap:8px;align-items:center}
  #ephoto button{border:0;border-radius:24px;padding:11px 16px;font:600 14px system-ui,sans-serif;cursor:pointer;color:#fff;background:rgba(10,14,22,.7);white-space:nowrap}
  #ephoto button:hover{background:rgba(10,14,22,.9)}
  #ephoto .ep-snap{background:#e8783c;font-size:16px;padding:13px 22px}
  #ephoto .ep-snap:hover{background:#d4652a}
  #ephoto .ep-flash{position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none;transition:opacity .35s}
  #ephoto .ep-pad{position:absolute;left:14px;bottom:80px;display:none;grid-template-columns:repeat(3,48px);gap:6px}
  #ephoto .ep-pad button{padding:0;height:48px;font-size:20px;border-radius:12px}
  #ephoto .ep-pad2{position:absolute;right:14px;bottom:80px;display:none;flex-direction:column;gap:6px}
  #ephoto .ep-pad2 button{width:56px;height:48px;padding:0;border-radius:12px;font-size:13px}
  #ephoto .ep-touch{display:none}
  @media (pointer:coarse){#ephoto .ep-touch{display:inline}#ephoto .ep-pad{display:grid}#ephoto .ep-pad2{display:flex}#ephoto .ep-keys{display:none}}
  @media (max-width:560px){#ephoto button{padding:10px 12px;font-size:13px}#ephoto .ep-snap{padding:12px 16px}}`;

  let ui = null, btn = null, pad = {}, hint = null, hintHTML = '', filterBtn = null;
  function buildUI() {
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    btn = document.createElement('button'); btn.id = 'ephoto-btn'; btn.title = 'Photo mode (F2)'; btn.setAttribute('aria-label', 'Photo mode'); btn.textContent = '📷';
    btn.addEventListener('click', e => { e.stopPropagation(); open(); });
    document.body.appendChild(btn);

    ui = document.createElement('div'); ui.id = 'ephoto';
    ui.innerHTML = `<div class="ep-flash"></div>
      <div class="ep-top">📷 Photo mode · drag to spin · <span class="ep-keys">scroll to zoom · W A S D to fly · Q E down/up · F filter · Enter takes it</span><span class="ep-touch">pinch to zoom</span></div>
      <div class="ep-pad">
        <span></span><button data-k="f">▲</button><span></span>
        <button data-k="l">◀</button><button data-k="b">▼</button><button data-k="r">▶</button>
      </div>
      <div class="ep-pad2"><button data-k="u">Up</button><button data-k="d">Down</button></div>
      <div class="ep-bar">
        <button class="ep-filter">🎨 Normal</button>
        <button class="ep-snap">📸 Take photo</button>
        <button class="ep-close">✕ Back</button>
      </div>`;
    document.body.appendChild(ui);
    hint = ui.querySelector('.ep-top'); hintHTML = hint.innerHTML;
    filterBtn = ui.querySelector('.ep-filter');
    filterBtn.addEventListener('click', () => { filterIx = (filterIx + 1) % FILTERS.length; showFilter(); });
    ui.querySelector('.ep-snap').addEventListener('click', snap);
    ui.querySelector('.ep-close').addEventListener('click', close);
    ui.querySelectorAll('[data-k]').forEach(b => {
      const k = b.dataset.k;
      b.addEventListener('pointerdown', e => { e.stopPropagation(); pad[k] = true; });
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => { pad[k] = false; });
    });
    ui.querySelectorAll('button').forEach(b => b.addEventListener('pointerdown', e => e.stopPropagation()));

    // drag to spin, two fingers to zoom, wheel to zoom
    const pts = new Map(); let pinch = 0;
    ui.addEventListener('pointerdown', e => { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); ui.classList.add('drag'); try { ui.setPointerCapture(e.pointerId); } catch (x) {} });
    ui.addEventListener('pointermove', e => {
      const p = pts.get(e.pointerId); if (!p) return;
      if (pts.size === 1) {
        orb.yaw -= (e.clientX - p.x) * 0.006;
        orb.pitch += (e.clientY - p.y) * 0.005;
      }
      p.x = e.clientX; p.y = e.clientY;
      if (pts.size === 2) {
        const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch) orb.dist *= pinch / d;
        pinch = d;
      }
    });
    const up = e => { pts.delete(e.pointerId); pinch = 0; if (!pts.size) ui.classList.remove('drag'); };
    ui.addEventListener('pointerup', up); ui.addEventListener('pointercancel', up);
    // the paused game should not see any of these
    for (const ev of ['mousedown', 'mousemove', 'mouseup', 'click', 'dblclick', 'contextmenu', 'touchstart', 'touchmove', 'touchend', 'pointerdown', 'pointermove', 'pointerup'])
      ui.addEventListener(ev, e => { e.stopPropagation(); if (ev === 'contextmenu') e.preventDefault(); });
    ui.addEventListener('wheel', e => { e.preventDefault(); orb.dist *= Math.exp(e.deltaY * 0.0012); }, { passive: false });
  }
  function showFilter() {
    const f = FILTERS[filterIx];
    filterBtn.textContent = '🎨 ' + f.name;
    if (shot) shot.renderer.domElement.style.filter = f.css === 'none' ? '' : f.css;
  }

  // keys: F2 opens/closes; while open, the game does not get any keys
  window.addEventListener('keydown', e => {
    if (e.code === 'F2' || (P.on && e.code === 'Escape')) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (P.on) close(); else open();
      return;
    }
    if (!P.on) return;
    e.preventDefault(); e.stopImmediatePropagation();
    keys.add(e.code);
    if (e.code === 'Enter') snap();
    if (e.code === 'KeyF') { filterIx = (filterIx + 1) % FILTERS.length; showFilter(); }
  }, true);
  window.addEventListener('keyup', e => { if (!P.on) return; keys.delete(e.code); e.stopImmediatePropagation(); }, true);

  /* ---------- open / close ---------- */
  let loopOn = false, lastT = 0;
  function gameShowing() {
    if (!shot) return false;
    const c = shot.renderer.domElement;
    return realNow() - lastShotAt < 2500 && c.isConnected && c.clientWidth > 100;
  }
  function open() {
    if (P.on || !gameShowing()) return;
    P.on = true; frozenAt = realNow();
    soundsOff();
    if (document.pointerLockElement) try { document.exitPointerLock(); } catch (e) {}
    const c = shot.renderer.domElement;
    c.classList.add('ephoto-main');
    document.documentElement.classList.add('ephoto-on');
    pickTarget(shot.scene, shot.camera);
    cam.layers.mask = shot.camera.layers.mask;   // some games keep your own car on its own layer
    cam.fov = shot.camera.fov; cam.near = Math.max(0.05, shot.camera.near); cam.far = Math.max(cam.far, shot.camera.far);
    keys.clear(); pad = {}; filterIx = 0; showFilter();
    hint.innerHTML = hintHTML;
    lastT = realNow();
    if (!loopOn) { loopOn = true; realRAF(tick); }
  }
  function close() {
    if (!P.on) return;
    const c = shot.renderer.domElement;
    c.style.filter = ''; c.classList.remove('ephoto-main');
    document.documentElement.classList.remove('ephoto-on');
    offset += realNow() - frozenAt;
    P.on = false;
    keys.clear();
    soundsOn();
    releaseHeld();
  }
  function draw() {
    const r = shot.renderer, c = r.domElement, main = shot.calls[shot.main];
    const t = main.target;
    cam.aspect = t ? t.width / t.height : (c.clientWidth || c.width) / (c.clientHeight || c.height || 1);
    cam.updateProjectionMatrix();
    placeCam();
    const ac = r.autoClear, was = r.getRenderTarget(), render = realRender(r);
    drawing = true;
    try {
      shot.calls.forEach((k, i) => {
        if (i > shot.main && k.camera.isPerspectiveCamera) return;   // overlays such as a cockpit
        r.setRenderTarget(k.target);
        r.autoClear = i === shot.main ? true : k.autoClear;
        render.call(r, k.scene, i === shot.main ? cam : k.camera);
      });
    } finally { drawing = false; r.autoClear = ac; r.setRenderTarget(was); }
  }
  function tick() {
    if (!P.on) { loopOn = false; return; }
    realRAF(tick);
    const t = realNow(), dt = Math.min(0.1, (t - lastT) / 1000); lastT = t;
    fly(dt);
    try { draw(); } catch (e) { console.error(e); close(); }
  }

  /* ---------- take the picture ---------- */
  function gameName() {
    const t = (document.title || 'Delta').split(/[—–|:-]/)[0].trim();
    return t || 'Delta';
  }
  function snap() {
    if (!P.on) return;
    let url;
    try {
      draw();   // draw and read in the same moment, so the picture is not blank
      if (window.DeltaGFX) window.DeltaGFX.flush();   // gfx.js finishes its picture (glow, shading) right after the draw: do it now
      const src = shot.renderer.domElement;
      const out = document.createElement('canvas'); out.width = src.width; out.height = src.height;
      const g = out.getContext('2d');
      const f = FILTERS[filterIx].css;
      if (f !== 'none' && 'filter' in g) g.filter = f;
      g.drawImage(src, 0, 0);
      g.filter = 'none';
      const s = Math.max(14, Math.round(out.height / 40));
      g.font = `600 ${s}px system-ui, sans-serif`; g.textAlign = 'right'; g.textBaseline = 'bottom';
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillText(gameName(), out.width - s + 1, out.height - s * 0.7 + 1);
      g.fillStyle = 'rgba(255,255,255,.85)'; g.fillText(gameName(), out.width - s, out.height - s * 0.7);
      url = out.toDataURL('image/png');
      flash();
      save(out, url);
    } catch (e) { console.error(e); hint.textContent = 'Sorry, the photo did not work here.'; }
  }
  function flash() {
    const fl = ui.querySelector('.ep-flash');
    fl.style.transition = 'none'; fl.style.opacity = .85;
    realRAF(() => { fl.style.transition = 'opacity .35s'; fl.style.opacity = 0; });
  }
  function save(canvas, url) {
    const d = new Date(), pad2 = n => String(n).padStart(2, '0');
    const file = `${gameName().replace(/\s+/g, '-').toLowerCase()}-photo-${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}.png`;
    const phone = matchMedia('(pointer:coarse)').matches;
    if (phone && navigator.canShare && canvas.toBlob) {
      canvas.toBlob(blob => {
        const f = new File([blob], file, { type: 'image/png' });
        if (navigator.canShare({ files: [f] })) navigator.share({ files: [f] }).catch(() => {});
        else download(url, file);
      }, 'image/png');
      return;
    }
    download(url, file);
  }
  function download(url, file) {
    const a = document.createElement('a'); a.href = url; a.download = file;
    document.body.appendChild(a); a.click(); a.remove();
    hint.textContent = '✓ Saved ' + file;
  }

  /* ---------- show the camera button only while a game is on screen ---------- */
  function watch() {
    if (btn) btn.classList.toggle('show', !P.on && gameShowing());
    setTimeout(watch, 400);
  }
  function start() { buildUI(); watch(); }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
