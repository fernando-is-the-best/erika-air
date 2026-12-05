/* Delta graphics booster (gfx.js): makes every 3D game look better, on any three.js version the games use.
   Add <script src="gfx.js"></script> right AFTER photo.js (it hooks renderer.render the same way photo.js does,
   and keeps photo.js working). It needs nothing from the game itself.

   What it adds, depending on the quality level:
   - a cleaner, sharper picture: the world is drawn into a smoothed (multisampled) picture first
   - glow (bloom) around bright things: the sun on water, lights, flames, shiny paint
   - a gentle color grade (richer colors, a bit more depth) and a soft darker edge (vignette)
   - sharper ground textures when looked at from low angles (anisotropic filtering)
   - sky reflections on shiny (standard) materials, made from the game's own sky colors and sun
   - crisper shadows on the higher levels
   Quality levels: Low, Medium, High, Ultra, or Auto (picks for the device and steps down if the game gets slow).
   The choice is saved in localStorage 'delta.gfx' and works in every game. A small ✨ button (under the 📷 button)
   lets the player change it. window.DeltaGFX has the same controls for code: DeltaGFX.set('high'), DeltaGFX.flush(). */
(function () {
  'use strict';
  const THREE = window.THREE;
  if (!THREE || !THREE.WebGLRenderer || window.DeltaGFX) return;

  const REV = parseInt(THREE.REVISION, 10) || 0;
  const MODERN = REV >= 152;                     // r152+: render targets are linear HDR, tone mapping happens at the end
  const KEY = 'delta.gfx';
  const ORDER = ['low', 'medium', 'high', 'ultra'];
  const NAMES = { auto: 'Auto', low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' };
  const LEVEL = {
    low:    { ao: 0, post: false, samples: 0, pr: 1,    aniso: 2,  env: false, bloom: 0,    shadow: 1024, sharpen: 0,   levels: 0 },
    medium: { ao: 0, post: true,  samples: 2, pr: 1.5,  aniso: 4,  env: true,  bloom: .8,   shadow: 0,    sharpen: 0,   levels: 4 },
    high:   { ao: 10, post: true,  samples: 4, pr: 2,    aniso: 8,  env: true,  bloom: 1,    shadow: 2048, sharpen: .22, levels: 5 },
    ultra:  { ao: 16, post: true,  samples: 4, pr: 2.5,  aniso: 16, env: true,  bloom: 1.1,  shadow: 4096, sharpen: .3,  levels: 6, ss: true },
  };
  const touch = (() => { try { return matchMedia('(pointer: coarse)').matches; } catch (e) { return false; } })();

  const G = window.DeltaGFX = {
    setting: 'auto',          // what the player picked
    level: 'high',            // what is used now
    autoLevel: null,          // what Auto picked (it can step down while playing)
    renderers: [],
    version: 1,
    tune: { ao: 1, env: 1, bloom: 1, grade: 1 },   // for testing: switch single effects off
  };
  try { const s = localStorage.getItem(KEY); if (s && (s === 'auto' || LEVEL[s])) G.setting = s; } catch (e) { /* no storage */ }

  /* ---------- picking a level for this device ---------- */
  function gpuName(gl) {
    try { const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : ''; } catch (e) { return ''; }
  }
  function pickAuto(renderer) {
    let gpu = '';
    try { gpu = gpuName(renderer.getContext()); } catch (e) { /* ignore */ }
    G.gpu = gpu;
    if (/swiftshader|llvmpipe|software|softpipe/i.test(gpu)) return 'low';
    const mem = navigator.deviceMemory || 4, cores = navigator.hardwareConcurrency || 4;
    if (touch) {
      const weak = /Mali-(T|4|G[0-5]\d\b)|Mali-G5[0-9]|Adreno \(TM\) ([1-5]\d\d|6[0-1]\d)\b|PowerVR|Vivante|VideoCore/i.test(gpu) || mem < 3 || cores < 4;
      if (weak) return 'low';
      const strong = /Apple/i.test(gpu) || /Adreno \(TM\) (6[4-9]\d|[7-9]\d\d)/i.test(gpu) || /Mali-G(7[1-9]|[7-9]\d\d)|Immortalis|Xclipse/i.test(gpu);
      return strong && mem >= 4 ? 'high' : 'medium';
    }
    if (/Intel/i.test(gpu) && !/Iris|Arc/i.test(gpu)) return 'medium';
    if (mem <= 2 || cores <= 2) return 'medium';
    return 'high';
  }
  function chosen() { return G.setting === 'auto' ? (G.autoLevel || 'high') : G.setting; }

  /* ---------- small helpers for drawing pictures ---------- */
  const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  function quadMat(frag, uniforms, extra) {
    return new THREE.ShaderMaterial(Object.assign({ uniforms, vertexShader: VERT, fragmentShader: frag, depthTest: false, depthWrite: false, toneMapped: false }, extra || {}));
  }
  const quadScene = new THREE.Scene(), quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null); quad.frustumCulled = false; quadScene.add(quad);

  // bright parts only (soft knee), then blur down and back up (dual filter): a smooth glow at any size
  const BRIGHT = `uniform sampler2D tSrc; uniform vec2 texel; uniform float thr, knee; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tSrc, vUv + texel * vec2(-.5,-.5)).rgb + texture2D(tSrc, vUv + texel * vec2(.5,-.5)).rgb
             + texture2D(tSrc, vUv + texel * vec2(-.5,.5)).rgb + texture2D(tSrc, vUv + texel * vec2(.5,.5)).rgb;
      c *= .25;
      float l = max(dot(c, vec3(.2126, .7152, .0722)), min(c.r, min(c.g, c.b)));
      float s = clamp(l - thr + knee, 0.0, 2.0 * knee); s = s * s / (4.0 * knee + 1e-4);
      float w = max(s, l - thr) / max(l, 1e-4);
      gl_FragColor = vec4(min(c * w, vec3(8.0)), 1.0);
    }`;
  const DOWN = `uniform sampler2D tSrc; uniform vec2 texel; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tSrc, vUv).rgb * 4.0;
      c += texture2D(tSrc, vUv + texel * vec2(-1.,-1.)).rgb; c += texture2D(tSrc, vUv + texel * vec2(1.,-1.)).rgb;
      c += texture2D(tSrc, vUv + texel * vec2(-1.,1.)).rgb;  c += texture2D(tSrc, vUv + texel * vec2(1.,1.)).rgb;
      gl_FragColor = vec4(c / 8.0, 1.0);
    }`;
  const UP = `uniform sampler2D tSrc, tAdd; uniform vec2 texel; uniform float mixK; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tSrc, vUv + texel * vec2(-2.,0.)).rgb + texture2D(tSrc, vUv + texel * vec2(2.,0.)).rgb
             + texture2D(tSrc, vUv + texel * vec2(0.,-2.)).rgb + texture2D(tSrc, vUv + texel * vec2(0.,2.)).rgb;
      c += 2.0 * (texture2D(tSrc, vUv + texel * vec2(-1.,-1.)).rgb + texture2D(tSrc, vUv + texel * vec2(1.,-1.)).rgb
             + texture2D(tSrc, vUv + texel * vec2(-1.,1.)).rgb + texture2D(tSrc, vUv + texel * vec2(1.,1.)).rgb);
      gl_FragColor = vec4(c / 12.0 + texture2D(tAdd, vUv).rgb * mixK, 1.0);
    }`;
  // the final picture: scene + glow, sharpen, color grade, vignette, tiny dither against color banding
  const FINAL = `uniform sampler2D tScene, tBloom; uniform vec2 texel; uniform float bloomK, sharpen, sat, contrast, vig, useBloom;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec3 c = texture2D(tScene, vUv).rgb;
      if (sharpen > 0.0) {
        vec3 n = texture2D(tScene, vUv + vec2(texel.x, 0.)).rgb + texture2D(tScene, vUv - vec2(texel.x, 0.)).rgb
               + texture2D(tScene, vUv + vec2(0., texel.y)).rgb + texture2D(tScene, vUv - vec2(0., texel.y)).rgb;
        c = max(c + sharpen * (c - n * .25), 0.0);
      }
      vec3 b = useBloom > .5 ? texture2D(tBloom, vUv).rgb * bloomK : vec3(0.);
      #ifdef HDR
        c += b;
      #else
        c = 1.0 - (1.0 - c) * (1.0 - min(b, 1.0));
      #endif
      float l = dot(c, vec3(.2126, .7152, .0722));
      float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
      c = max(mix(vec3(l), c, sat + (sat - 1.0) * 2.0 * (1.0 - (mx - mn)) * (1.0 - smoothstep(.65, .95, mx))), 0.0);   // (not on near-white: no tinted halos)   // vibrance: dull colors get a bit more color than bright ones
      #ifndef HDR
        c = clamp((c - .5) * contrast + .5 + (contrast - 1.0) * .05, 0.0, 1.0);
      #endif
      vec2 d = vUv - .5; d.x *= texel.y / texel.x * .75 + .25;
      c *= 1.0 - vig * smoothstep(.55, 1.05, length(d) * 1.35) * (1.0 - smoothstep(.75, 1.0, max(c.r, max(c.g, c.b))));   // the sun stays bright in a corner
      gl_FragColor = vec4(c, 1.0);
      ${MODERN ? '#include <tonemapping_fragment>\n#include <colorspace_fragment>' : ''}
      gl_FragColor.rgb += (hash(gl_FragCoord.xy) - .5) / 255.0;
    }`;

  // ambient occlusion: corners, creases and the ground under things get a soft natural shade (high + ultra)
  const AO = `#include <packing>
    uniform sampler2D tDepth, tNormal; uniform vec2 res; uniform mat4 proj, invProj; uniform float radius, intensity, fadeA, fadeB;
    varying vec2 vUv;
    vec3 viewPos(vec2 uv, float d){ vec4 v = invProj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return v.xyz / v.w; }
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      float d = texture2D(tDepth, vUv).x;
      if (d >= .99999) { gl_FragColor = vec4(1.0, 1.0, 1.0, 1.0); return; }
      vec3 P = viewPos(vUv, d), N = normalize(unpackRGBToNormal(texture2D(tNormal, vUv).rgb));
      float dist = -P.z, rad = radius * (1.0 + dist * .015);
      P += N * (.01 + dist * .003);   // start a little off the surface: no speckles on flat ground far away
      float pr = min(rad * proj[1][1] / dist * .5, .1);
      float ang = hash(gl_FragCoord.xy) * 6.2831, occ = 0.0;
      for (int i = 0; i < SAMPLES; i++) {
        float t = (float(i) + .5) / float(SAMPLES), a = ang + t * 7.0 * 6.2831;
        vec2 suv = vUv + vec2(cos(a) * res.y / res.x, sin(a)) * pr * t;
        float sd = texture2D(tDepth, suv).x;
        vec3 v = viewPos(suv, sd) - P; float vl = length(v) + 1e-4;
        occ += max(dot(v, N) / vl - .18, 0.0) * clamp(1.0 - vl / rad, 0.0, 1.0) * step(sd, .99999);
      }
      float ao = 1.0 - clamp(occ / float(SAMPLES) * intensity, 0.0, .85);
      ao = mix(ao, 1.0, smoothstep(fadeA, fadeB, dist));
      gl_FragColor = vec4(ao, clamp(dist / fadeB, 0.0, 1.0), 0.0, 1.0);
    }`;
  const AOBLUR = `uniform sampler2D tSrc; uniform vec2 dir; varying vec2 vUv;
    void main(){
      vec2 c = texture2D(tSrc, vUv).rg; float sum = c.x, w = 1.0;
      for (int i = -4; i <= 4; i++) { if (i == 0) continue;
        vec2 s = texture2D(tSrc, vUv + dir * float(i)).rg;
        float k = exp(-float(i * i) * .08) * max(0.0, 1.0 - abs(s.y - c.y) * 60.0);
        sum += s.x * k; w += k; }
      gl_FragColor = vec4(sum / w, c.y, 0.0, 1.0);
    }`;
  const AOAPPLY = `uniform sampler2D tSrc; varying vec2 vUv; void main(){ float a = texture2D(tSrc, vUv).r; gl_FragColor = vec4(a, a, a, 1.0); }`;

  /* ---------- per-renderer state ---------- */
  const STATE = Symbol('deltaGfx');
  function makeTarget(w, h, samples, renderer) {
    const opts = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, depthBuffer: true, stencilBuffer: false };
    let rt;
    if (MODERN) {
      opts.type = THREE.HalfFloatType; opts.samples = samples;
      rt = new THREE.WebGLRenderTarget(w, h, opts);
    } else if (samples > 0 && renderer.capabilities.isWebGL2 && THREE.WebGLMultisampleRenderTarget) {
      rt = new THREE.WebGLMultisampleRenderTarget(w, h, opts); rt.samples = samples;
    } else rt = new THREE.WebGLRenderTarget(w, h, opts);
    if (!MODERN) rt.texture.encoding = renderer.outputEncoding;   // r128: the picture comes out exactly like the screen would
    return rt;
  }
  function makeSmall(w, h) {
    const rt = new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false, type: MODERN ? THREE.HalfFloatType : THREE.UnsignedByteType });
    rt.texture.generateMipmaps = false;
    return rt;
  }
  function state(r) {
    let S = r[STATE];
    if (S) return S;
    S = r[STATE] = { r, rt: null, w: 0, h: 0, samples: -1, down: [], up: [], pending: false, bypassUntil: 0, inPost: false,
      size: new THREE.Vector2(), vp: new THREE.Vector4(), lastFrame: 0, frames: [], scanned: new WeakMap(), aoHide: new WeakMap(), aoScale: new WeakMap(), aoDone: false, env: null, envKey: '', envAt: 0, prWanted: null };
    const defines = MODERN ? { HDR: 1 } : {};
    S.bright = quadMat(BRIGHT, { tSrc: { value: null }, texel: { value: new THREE.Vector2() }, thr: { value: MODERN ? 1.1 : .955 }, knee: { value: MODERN ? .6 : .035 } });
    S.down1 = quadMat(DOWN, { tSrc: { value: null }, texel: { value: new THREE.Vector2() } });
    S.up1 = quadMat(UP, { tSrc: { value: null }, tAdd: { value: null }, texel: { value: new THREE.Vector2() }, mixK: { value: 1 } });
    S.final = quadMat(FINAL, { tScene: { value: null }, tBloom: { value: null }, texel: { value: new THREE.Vector2() }, bloomK: { value: 1 }, sharpen: { value: 0 },
      sat: { value: 1.08 }, contrast: { value: 1.06 }, vig: { value: .16 }, useBloom: { value: 1 } }, { defines, toneMapped: MODERN });
    G.renderers.push(S);
    if (!G.autoLevel) { G.autoLevel = pickAuto(r); G.level = chosen(); }
    wrapClear(S); wrapRatio(S);
    return S;
  }
  function wrapClear(S) {
    const r = S.r;
    if (r.__gfxClear || typeof r.clear !== 'function') return;
    const realClear = r.clear;
    r.__gfxClear = true;
    r.clear = function () {
      if (S.inPost || !redirectOK(S)) return realClear.apply(this, arguments);
      ensureTargets(S);
      this.setRenderTarget(S.rt);
      try { return realClear.apply(this, arguments); } finally { this.setRenderTarget(null); schedule(S); }
    };
  }
  function L() { return LEVEL[G.level] || LEVEL.high; }
  function redirectOK(S) {
    const r = S.r;
    if (MODERN || !L().post || r.getRenderTarget() !== null) return false;   // Racing + Moto (newer three.js) have their own glow and grade
    if (r.xr && r.xr.isPresenting) return false;
    if (r.getScissorTest && r.getScissorTest()) { S.bypassUntil = Date.now() + 1200; S.pending = false; return false; }   // split screen: draw it as before
    if (Date.now() < S.bypassUntil) return false;
    const c = r.domElement;
    if (!c || !c.isConnected || c.clientWidth * c.clientHeight < innerWidth * innerHeight * 0.25) return false;   // small previews stay as they are
    return true;
  }
  function ensureTargets(S) {
    const r = S.r, lv = L();
    r.getDrawingBufferSize(S.size);
    const w = S.size.x | 0, h = S.size.y | 0, samples = lv.samples;
    if (S.rt && S.w === w && S.h === h && S.samples === samples && S.levels === lv.levels) return;
    if (S.rt) S.rt.dispose(); for (const t of S.down.concat(S.up)) t.dispose();
    S.rt = makeTarget(w, h, samples, r); S.w = w; S.h = h; S.samples = samples; S.levels = lv.levels;
    S.down = []; S.up = [];
    let bw = Math.max(1, w >> 1), bh = Math.max(1, h >> 1);
    for (let i = 0; i < lv.levels; i++) { S.down.push(makeSmall(bw, bh)); S.up.push(makeSmall(bw, bh)); bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1); }
  }
  function schedule(S) {
    if (S.pending) return;
    S.pending = true;
    Promise.resolve().then(() => { if (S.pending) composite(S); });   // right after the game's frame code, before the screen updates
  }

  function aoOK(S) {
    const lv = L();
    if (!lv.ao || !G.tune.ao || (touch && G.level !== 'ultra')) return false;
    if (S.r.capabilities.logarithmicDepthBuffer) return false;     // Rockets: space-sized depth, skip
    return !!THREE.DepthTexture;
  }
  function runAO(S, scene, camera, target) {
    const r = S.r, lv = L(), dst = target || S.rt;
    const w = Math.max(1, dst.width >> 1), h = Math.max(1, dst.height >> 1);
    if (!S.aoRT || S.aoRT.width !== w || S.aoRT.height !== h) {
      if (S.aoRT) { S.aoRT.dispose(); S.aoA.dispose(); S.aoB.dispose(); }
      S.aoRT = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true, stencilBuffer: false });
      S.aoRT.depthTexture = new THREE.DepthTexture(w, h); S.aoRT.depthTexture.type = THREE.UnsignedIntType;
      S.aoA = makeSmall(w, h); S.aoB = makeSmall(w, h);
    }
    if (!S.normalMat) {
      S.normalMat = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide }); S.normalMat.toneMapped = false;
      S.aoMats = {};
      S.blurMat = quadMat(AOBLUR, { tSrc: { value: null }, dir: { value: new THREE.Vector2() } });
      S.applyMat = quadMat(AOAPPLY, { tSrc: { value: null } }, { transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor });
    }
    let am = S.aoMats[lv.ao];
    if (!am) am = S.aoMats[lv.ao] = quadMat(AO, { tDepth: { value: null }, tNormal: { value: null }, res: { value: new THREE.Vector2() }, proj: { value: new THREE.Matrix4() }, invProj: { value: new THREE.Matrix4() },
      radius: { value: 1 }, intensity: { value: 3.2 }, fadeA: { value: 60 }, fadeB: { value: 200 } }, { defines: { SAMPLES: lv.ao } });
    // 1. what is where: depth + which way each surface faces (a cheap extra drawing at half size)
    const hide = S.aoHide.get(scene) || [], was = [];
    for (const o of hide) { was.push(o.visible); o.visible = false; }
    const ov = scene.overrideMaterial, bg = scene.background, autoClear = r.autoClear, shAuto = r.shadowMap.autoUpdate, shNeed = r.shadowMap.needsUpdate;
    scene.overrideMaterial = S.normalMat; scene.background = null; r.autoClear = true; r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = false;
    r.setRenderTarget(S.aoRT);
    try { S.real.call(r, scene, camera); }
    finally {
      scene.overrideMaterial = ov; scene.background = bg; r.autoClear = autoClear; r.shadowMap.autoUpdate = shAuto; r.shadowMap.needsUpdate = shNeed;
      for (let i = 0; i < hide.length; i++) hide[i].visible = was[i];
    }
    r.autoClear = false;
    // 2. shade, 3. smooth it (keeping edges), 4. darken the picture with it
    const U = am.uniforms, f = scene.fog;
    U.tDepth.value = S.aoRT.depthTexture; U.tNormal.value = S.aoRT.texture; U.res.value.set(w, h);
    U.proj.value.copy(camera.projectionMatrix); U.invProj.value.copy(camera.projectionMatrixInverse || new THREE.Matrix4().copy(camera.projectionMatrix).invert());
    const scale = S.aoScale.get(scene) || 1;
    U.radius.value = 1.1 * scale;
    U.fadeA.value = f && f.isFog ? Math.max(f.near, 1) : 80 * scale; U.fadeB.value = f && f.isFog ? Math.max(f.near + 1, f.near + (f.far - f.near) * .35) : 260 * scale;
    if (f && f.isFogExp2) { U.fadeA.value = .3 / f.density; U.fadeB.value = 1.0 / f.density; }
    pass(S, am, S.aoA);
    S.blurMat.uniforms.tSrc.value = S.aoA.texture; S.blurMat.uniforms.dir.value.set(1 / w, 0); pass(S, S.blurMat, S.aoB);
    S.blurMat.uniforms.tSrc.value = S.aoB.texture; S.blurMat.uniforms.dir.value.set(0, 1 / h); pass(S, S.blurMat, S.aoA);
    S.applyMat.uniforms.tSrc.value = S.aoA.texture; pass(S, S.applyMat, dst);
    r.autoClear = autoClear;
  }

  /* ---------- the post steps ---------- */
  function pass(S, mat, target) {
    quad.material = mat;
    S.r.setRenderTarget(target);
    S.real.call(S.r, quadScene, quadCam);
  }
  function composite(S) {
    S.pending = false; S.aoDone = false;
    if (!S.rt) return;
    const r = S.r, lv = L();
    S.inPost = true;
    const autoClear = r.autoClear, prevTarget = r.getRenderTarget();
    r.getViewport(S.vp);
    const scissor = r.getScissorTest ? r.getScissorTest() : false;
    try {
      r.autoClear = false;
      if (scissor) r.setScissorTest(false);
      const useBloom = lv.bloom > 0 && G.tune.bloom && S.down.length > 1;
      if (useBloom) {
        S.bright.uniforms.tSrc.value = S.rt.texture; S.bright.uniforms.texel.value.set(1 / S.w, 1 / S.h);
        pass(S, S.bright, S.down[0]);
        for (let i = 1; i < S.down.length; i++) {
          const src = S.down[i - 1];
          S.down1.uniforms.tSrc.value = src.texture; S.down1.uniforms.texel.value.set(1 / src.width, 1 / src.height);
          pass(S, S.down1, S.down[i]);
        }
        let prev = S.down[S.down.length - 1];
        for (let i = S.down.length - 2; i >= 0; i--) {
          S.up1.uniforms.tSrc.value = prev.texture; S.up1.uniforms.tAdd.value = S.down[i].texture;
          S.up1.uniforms.texel.value.set(1 / prev.width, 1 / prev.height); S.up1.uniforms.mixK.value = i === 0 ? .5 : 1;
          pass(S, S.up1, S.up[i]); prev = S.up[i];
        }
      }
      const U = S.final.uniforms;
      U.tScene.value = S.rt.texture; U.tBloom.value = useBloom ? S.up[0].texture : S.rt.texture; U.useBloom.value = useBloom ? 1 : 0;
      U.texel.value.set(1 / S.w, 1 / S.h); U.bloomK.value = (MODERN ? .12 : 1.6) * lv.bloom; U.sharpen.value = lv.sharpen; U.sat.value = G.tune.grade ? 1.08 : 1; U.contrast.value = G.tune.grade ? 1.04 : 1; U.vig.value = G.tune.grade ? .07 : 0;
      r.setRenderTarget(null);
      const pr = r.getPixelRatio();
      r.setViewport(0, 0, S.w / pr, S.h / pr);
      pass(S, S.final, null);
    } catch (e) {
      console.warn('gfx: post effects failed, drawing plainly from now on', e);
      S.bypassUntil = Infinity;
    } finally {
      r.setRenderTarget(prevTarget);
      r.setViewport(S.vp.x, S.vp.y, S.vp.z, S.vp.w);
      if (scissor) r.setScissorTest(true);
      r.autoClear = autoClear;
      S.inPost = false;
    }
    watchSpeed(S);
  }

  /* ---------- Auto: step down if the game gets slow ---------- */
  function watchSpeed(S) {
    const t = performance.now();
    if (G.setting !== 'auto' || document.hidden || (window.ErikaPhoto && window.ErikaPhoto.on)) { S.frames.length = 0; S.lastFrame = t; return; }
    const dt = t - S.lastFrame; S.lastFrame = t;
    if (dt > 250) { S.frames.length = 0; return; }      // a pause or a loading hitch: start over
    S.frames.push(dt);
    if (S.frames.length < 150) return;
    const avg = S.frames.reduce((a, b) => a + b, 0) / S.frames.length; S.frames.length = 0;
    if (avg > 24 && G.autoLevel !== 'low') {           // under ~42 frames a second: one step lighter
      G.autoLevel = ORDER[Math.max(0, ORDER.indexOf(G.autoLevel) - 1)];
      apply();
    }
  }

  /* ---------- making the scene itself nicer (done now and then, cheap) ---------- */
  const TEXKEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'bumpMap', 'emissiveMap', 'aoMap', 'specularMap', 'alphaMap'];
  const anisoDone = new WeakMap();
  function improveScene(S, scene) {
    const now = Date.now(), last = S.scanned.get(scene) || 0;
    if (now - last < 2500) return;
    S.scanned.set(scene, now);
    const lv = L(), r = S.r;
    const maxA = r.capabilities.getMaxAnisotropy ? r.capabilities.getMaxAnisotropy() : 1;
    const A = Math.min(maxA, lv.aniso);
    let standard = false, sun = null, hemi = null;
    const hide = [];
    scene.traverse(o => {
      if (o.isPoints || o.isLine || o.isSprite) hide.push(o);
      else if (o.isMesh && o.material) {
        const m0 = Array.isArray(o.material) ? o.material[0] : o.material;
        if (m0 && (m0.transparent || m0.depthWrite === false || m0.alphaTest > 0 || m0.side === THREE.BackSide || m0.isShaderMaterial || m0.isMeshBasicMaterial && o.geometry && o.geometry.boundingSphere && o.geometry.boundingSphere.radius > 500)) hide.push(o);
      }
      if (o.isDirectionalLight) {
        if (!sun || o.intensity > sun.intensity) sun = o;
        if (o.castShadow && r.shadowMap.enabled && lv.shadow) {
          const want = Math.min(lv.shadow, r.capabilities.maxTextureSize || 4096);
          const base = o.shadow.__gfxBase || (o.shadow.__gfxBase = o.shadow.mapSize.x);
          const size = lv.shadow <= 1024 ? Math.min(base, want) : Math.max(base, want);
          if (o.shadow.mapSize.x !== size) { o.shadow.mapSize.set(size, size); if (o.shadow.map) { o.shadow.map.dispose(); o.shadow.map = null; } }
        }
      } else if (o.isHemisphereLight) { if (!hemi) hemi = o; }
      const m = o.material;
      if (!m) return;
      const list = Array.isArray(m) ? m : [m];
      for (const mm of list) {
        if (!mm) continue;
        if (mm.isMeshStandardMaterial && !mm.envMap) {
          standard = true;
          if (mm.__gfxEnvK === undefined) mm.__gfxEnvK = mm.envMapIntensity;
        }
        for (const k of TEXKEYS) {
          const t = mm[k];
          if (!t || !t.isTexture || t.isRenderTargetTexture || !t.image) continue;
          const want = t.minFilter === THREE.NearestFilter ? 1 : A;
          if (anisoDone.get(t) === want) continue;
          anisoDone.set(t, want);
          if (t.anisotropy !== want) { t.anisotropy = want; t.needsUpdate = true; }
        }
      }
    });
    S.aoHide.set(scene, hide);
    if (!S.aoScale.has(scene)) S.aoScale.set(scene, window.DeltaGFXScale || 1);
    // sky reflections for shiny materials, only where the game has none of its own
    const ownEnv = scene.environment && !scene.environment.__gfx;   // the game made its own: leave it
    if (!MODERN && !ownEnv) {
      if (lv.env && G.tune.env && standard) skyEnv(S, scene, sun, hemi);
      else if (scene.environment && scene.environment.__gfx) scene.environment = null;
    }
  }

  const ENV_FRAG = `uniform vec3 top, horizon, ground, sunDir, sunCol; varying vec3 vDir;
    void main(){
      vec3 d = normalize(vDir);
      vec3 c = d.y > 0.0 ? mix(horizon, top, pow(clamp(d.y, 0.0, 1.0), .55)) : mix(horizon, ground, pow(clamp(-d.y * 3.0, 0.0, 1.0), .7));
      float s = max(dot(d, sunDir), 0.0);
      c += sunCol * (pow(s, 900.0) * 30.0 + pow(s, 24.0) * .35);
      gl_FragColor = vec4(c, 1.0);
      #include <encodings_fragment>
    }`;   // r128's reflection maker stores its picture in a packed format: encodings_fragment packs it
  const ENV_VERT = 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  function colorOf(v, fallback) { return v && v.isColor ? v : fallback; }
  function skyEnv(S, scene, sun, hemi) {
    const now = Date.now();
    const fogC = scene.fog && scene.fog.color;
    const horizon = colorOf(fogC, colorOf(scene.background, new THREE.Color(0x9fb8d0)));
    const top = colorOf(hemi && hemi.color, colorOf(scene.background, horizon));
    const ground = colorOf(hemi && hemi.groundColor, new THREE.Color(0x4a4a40));
    const dir = new THREE.Vector3(0.4, 0.8, 0.3);
    if (sun) { sun.updateMatrixWorld(); const tp = new THREE.Vector3(); sun.getWorldPosition(dir); if (sun.target) { sun.target.updateMatrixWorld(); sun.target.getWorldPosition(tp); dir.sub(tp); } }
    dir.normalize();
    const sk = sun ? sun.color.clone().multiplyScalar(Math.min(3, sun.intensity) / 3) : new THREE.Color(0, 0, 0);
    const key = [horizon, top, ground, sk].map(c => c.getHexString()).join('') + dir.toArray().map(v => v.toFixed(1)).join(',');
    if (scene.environment && scene.environment.__gfx && key === S.envKey) return;
    if (scene.environment && scene.environment.__gfx && now - S.envAt < 4000) return;
    S.envKey = key; S.envAt = now;
    if (!S.pmrem) S.pmrem = new THREE.PMREMGenerator(S.r);
    if (!S.envScene) {
      S.envScene = new THREE.Scene();
      S.envMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, vertexShader: ENV_VERT, fragmentShader: ENV_FRAG,
        uniforms: { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, ground: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, sunCol: { value: new THREE.Color() } } });
      S.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), S.envMat));
    }
    const u = S.envMat.uniforms; u.top.value.copy(top); u.horizon.value.copy(horizon); u.ground.value.copy(ground); u.sunDir.value.copy(dir); u.sunCol.value.copy(sk);
    const prevT = S.r.getRenderTarget(), inPost = S.inPost;
    S.inPost = true;
    let tex;
    try { tex = S.pmrem.fromScene(S.envScene, 0.02).texture; } finally { S.inPost = inPost; S.r.setRenderTarget(prevT); }
    tex.__gfx = true;
    const old = scene.environment && scene.environment.__gfx ? scene.environment : null;
    scene.environment = tex;
    if (MODERN && 'environmentIntensity' in scene) scene.environmentIntensity = .3;
    // only shiny things (paint, metal, glass, wet) reflect the sky; rough ground and plants stay as the game made them
    else scene.traverse(o => { const m = o.material; if (!m) return; for (const mm of Array.isArray(m) ? m : [m]) if (mm && mm.__gfxEnvK !== undefined && !mm.envMap) mm.envMapIntensity = mm.roughness < .6 || mm.metalness > .3 ? mm.__gfxEnvK * .6 : 0; });
    if (old) old.dispose();
  }

  /* ---------- hooking into three.js ---------- */
  function wrapRender(fn) {
    return function (scene, camera) {
      const S = state(this);
      S.real = S.real || fn;
      if (S.inPost) return fn.apply(this, arguments);
      if (scene && scene.isScene && camera && camera.isPerspectiveCamera) { try { improveScene(S, scene); } catch (e) { /* never break the game */ } }
      if (!redirectOK(S)) { if (S.pending) S.pending = false; return fn.apply(this, arguments); }
      ensureTargets(S);
      if (this.autoClear) S.aoDone = false;     // a fresh picture starts
      this.setRenderTarget(S.rt);
      let out;
      try { out = fn.apply(this, arguments); } finally { this.setRenderTarget(null); schedule(S); }
      if (!S.aoDone && scene && scene.isScene && camera && camera.isPerspectiveCamera && aoOK(S)) {
        S.aoDone = true; S.inPost = true;
        try { runAO(S, scene, camera); } catch (e) { console.warn('gfx: shading failed, turned off', e); LEVEL.high.ao = LEVEL.ultra.ao = 0; }
        finally { S.inPost = false; this.setRenderTarget(null); }
      }
      return out;
    };
  }
  const proto = THREE.WebGLRenderer.prototype;
  const before = Object.getOwnPropertyDescriptor(proto, 'render');
  const MINE = Symbol('gfxRender');
  try {
    Object.defineProperty(proto, 'render', {
      configurable: true,
      get() { return before && before.get ? before.get.call(this) : this[MINE]; },
      set(fn) {
        const w = wrapRender(fn);
        try { state(this); } catch (e) { /* not ready yet: done on the first draw */ }
        if (before && before.set) before.set.call(this, w); else this[MINE] = w;
      }
    });
  } catch (e) { return; }
  // the game's own pixel ratio is the most it gets on lower levels; Ultra draws extra pixels and shrinks them (sharper)
  function wrapRatio(S) {
    const r = S.r;
    if (r.__gfxRatio || typeof r.setPixelRatio !== 'function') return;
    r.__gfxRatio = true;
    const real = S.realSPR = r.setPixelRatio;
    S.prWanted = r.getPixelRatio ? r.getPixelRatio() : 1;
    r.setPixelRatio = function (v) { S.prWanted = v; return real.call(this, ratioFor(v)); };
  }
  function ratioFor(v) {
    const lv = L();
    let pr = Math.min(v, lv.pr);
    if (touch) pr = Math.min(pr, G.level === 'ultra' ? 2.25 : 1.75);
    if (lv.ss) pr = Math.max(pr, Math.min((window.devicePixelRatio || 1) * 1.5, lv.pr));
    return pr;
  }

  /* ---------- changing the level ---------- */
  function apply() {
    G.level = chosen();
    for (const S of G.renderers) {
      if (S.prWanted != null && S.realSPR) S.realSPR.call(S.r, ratioFor(S.prWanted));
      S.scanned = new WeakMap(); S.frames.length = 0;
      if (!L().post) { S.pending = false; }
    }
    updateButton();
  }
  G.set = function (name) {
    if (name !== 'auto' && !LEVEL[name]) return;
    G.setting = name;
    try { localStorage.setItem(KEY, name); } catch (e) { /* ignore */ }
    if (name === 'auto' && G.renderers[0]) G.autoLevel = pickAuto(G.renderers[0].r);
    apply();
  };
  // for games with their own picture steps (Racing, Moto): shade corners in their own picture, right after the world is drawn into it
  G.ao = function (r, scene, camera, target) {
    const S = r[STATE]; if (!S || !S.real || !target || !aoOK(S)) return;
    const prev = r.getRenderTarget(), inPost = S.inPost; S.inPost = true;
    try { if (!S.aoScale.has(scene)) improveScene(S, scene); runAO(S, scene, camera, target); }
    catch (e) { console.warn('gfx: shading failed, turned off', e); LEVEL.high.ao = LEVEL.ultra.ao = 0; }
    finally { S.inPost = inPost; r.setRenderTarget(prev); }
  };
  // a first guess without a game running (Racing + Moto pick their own Graphics setting from it)
  G.quickLevel = function () {
    if (G.setting !== 'auto') return G.setting;    // the player already picked a level (in any game)
    try {
      const c = document.createElement('canvas'), gl = c.getContext('webgl');
      if (!gl) return 'low';
      const lvl = pickAuto({ getContext: () => gl });
      const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
      return lvl;
    } catch (e) { return 'high'; }
  };
  G.flush = function () { for (const S of G.renderers) if (S.pending) composite(S); };   // draw the finished picture now (photo mode uses this)
  G.info = () => ({ setting: G.setting, level: G.level, auto: G.autoLevel, gpu: G.gpu, three: REV });

  /* ---------- the ✨ button ---------- */
  let btn = null, panel = null;
  function shownCanvas() {
    if (MODERN) return false;     // Racing + Moto keep their own Graphics setting in the menu
    for (const S of G.renderers) { const c = S.r.domElement; if (c && c.isConnected && c.clientWidth * c.clientHeight >= innerWidth * innerHeight * .25 && getComputedStyle(c).visibility !== 'hidden') return true; }
    return false;
  }
  function updateButton() {
    if (!panel) return;
    for (const b of panel.querySelectorAll('button[data-q]')) b.classList.toggle('on', b.dataset.q === G.setting);
    const now = panel.querySelector('.eg-now');
    if (now) now.textContent = G.setting === 'auto' ? 'Auto is using ' + NAMES[G.level] : '';
  }
  function makeButton() {
    const css = `#egfx-btn{position:fixed;right:12px;top:calc(42% + 56px);z-index:2147483000;width:46px;height:46px;border-radius:50%;border:1px solid rgba(255,255,255,.45);
      background:rgba(10,14,22,.55);color:#fff;font:20px/44px system-ui;text-align:center;cursor:pointer;display:none;padding:0;
      backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);box-shadow:0 2px 10px rgba(0,0,0,.35)}
      #egfx-btn:hover{background:rgba(232,120,60,.85)} #egfx-btn.show{display:block}
      #egfx{position:fixed;right:68px;top:calc(42% - 40px);z-index:2147483002;display:none;background:rgba(10,14,22,.88);color:#fff;border:1px solid rgba(255,255,255,.18);
      border-radius:14px;padding:12px;font:600 14px system-ui,sans-serif;width:188px;box-shadow:0 10px 30px rgba(0,0,0,.45);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}
      #egfx.open{display:block} #egfx h4{margin:0 0 8px;font:700 13px system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#ffb27a}
      #egfx button{display:block;width:100%;text-align:left;margin:4px 0;padding:9px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.05);color:#fff;font:600 14px system-ui,sans-serif;cursor:pointer}
      #egfx button.on{background:#e8783c;border-color:#e8783c} #egfx button small{float:right;opacity:.7;font-weight:500}
      #egfx .eg-now{margin-top:6px;font:500 12px system-ui,sans-serif;color:#b9c3cf;min-height:1em}
      html.ephoto-on #egfx-btn, html.ephoto-on #egfx{display:none !important}`;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    btn = document.createElement('button'); btn.id = 'egfx-btn'; btn.type = 'button'; btn.title = 'Graphics quality'; btn.setAttribute('aria-label', 'Graphics quality'); btn.textContent = '✨';
    panel = document.createElement('div'); panel.id = 'egfx';
    panel.innerHTML = '<h4>Graphics</h4>' + ['auto', 'low', 'medium', 'high', 'ultra'].map(q => `<button type="button" data-q="${q}">${NAMES[q]}<small>${{ auto: 'best for you', low: 'fastest', medium: '', high: '', ultra: 'prettiest' }[q]}</small></button>`).join('') + '<div class="eg-now"></div>';
    btn.addEventListener('click', e => { e.stopPropagation(); panel.classList.toggle('open'); updateButton(); });
    panel.addEventListener('click', e => { e.stopPropagation(); const b = e.target.closest('button[data-q]'); if (b) { G.set(b.dataset.q); } });
    for (const el of [btn, panel]) for (const ev of ['pointerdown', 'mousedown', 'touchstart', 'keydown']) el.addEventListener(ev, e => e.stopPropagation());
    document.addEventListener('pointerdown', () => panel.classList.remove('open'));
    document.body.appendChild(btn); document.body.appendChild(panel);
    setInterval(() => { const s = shownCanvas(); btn.classList.toggle('show', s); if (!s) panel.classList.remove('open'); }, 700);
    updateButton();
  }
  if (document.body) makeButton(); else document.addEventListener('DOMContentLoaded', makeButton);
})();
