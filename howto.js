// How to play: one screen per game with the goal, the computer keys and the phone buttons.
// Each game loads this file after its menu. It adds a "How to play" button next to the game's name on the menu,
// and opens the screen by itself the first time someone plays that game (remembered in this browser).
// The game is picked from window.ERIKA_GAME (set by each game page). Nothing here changes how a game plays.
(function () {
  'use strict';

  // Phone buttons: x / y are where the button sits on a sideways phone, in % from the left and top.
  // r = round button, w = wide; label is what the game shows on the button.
  const GAMES = {
    air: {
      name: 'Delta Air',
      goal: [
        'Fly any plane or helicopter from real airports all over the world.',
        'To take off: give full power, roll down the runway, then gently lift the nose when you are fast.',
        'Land softly on the runway with the wheels down. Challenges and Trips give you missions and credits.'
      ],
      keys: [
        ['W S / ↑ ↓', 'Nose down / nose up'],
        ['A D / ← →', 'Tip the wings to turn'],
        ['Q / E', 'Rudder, and steer on the ground'],
        ['Shift / Ctrl', 'More power / less power'],
        ['G', 'Wheels up and down'],
        ['F / V', 'Flaps down / up (slower landings)'],
        ['B or Space', 'Wheel brakes'],
        ['C · Esc', 'Camera · pause'],
        ['More', 'All the keys are in the Controls tab']
      ],
      pad: [
        { x: 15, y: 66, r: 1, big: 1, label: 'STICK', say: 'Drag the stick: up and down for the nose, left and right to turn' },
        { x: 90, y: 58, w: 1, tall: 1, label: 'PWR', say: 'Slide the power bar up for more engine' },
        { x: 70, y: 22, w: 1, label: 'Gear', say: 'Wheels up and down' },
        { x: 70, y: 40, w: 1, label: 'Flap', say: 'Flaps for slow landings' },
        { x: 50, y: 22, w: 1, label: 'Brake', say: 'Hold to stop on the ground' }
      ],
      phoneNote: 'Phone buttons come on by themselves. You can switch them in the Controls tab.'
    },
    race: {
      name: 'Delta Racing',
      goal: [
        'Race real cars round famous circuits and try to finish first.',
        'Brake before the corners, then turn in. Too fast and you slide off.',
        'Win races for credits, then buy faster cars.'
      ],
      keys: [
        ['W / ↑', 'Gas'],
        ['S / ↓', 'Brake'],
        ['A D / ← →', 'Steer (hold for more)'],
        ['H', 'Handbrake'],
        ['1–6 · 0 · T', 'Gears · reverse · auto or manual'],
        ['R · C · M', 'Restart · camera · sound'],
        ['Esc', 'Pause and menu']
      ],
      pad: [
        { x: 9, y: 76, r: 1, label: '◀', say: 'Steer left' },
        { x: 25, y: 76, r: 1, label: '▶', say: 'Steer right' },
        { x: 75, y: 76, r: 1, label: 'BRAKE', say: 'Brake' },
        { x: 91, y: 76, r: 1, label: 'GAS', say: 'Gas' },
        { x: 91, y: 14, r: 1, sm: 1, label: 'II', say: 'Pause' },
        { x: 79, y: 14, r: 1, sm: 1, label: '📷', say: 'Camera' }
      ]
    },
    moto: {
      name: 'Delta Moto',
      goal: [
        'Ride a Grand Prix bike round famous circuits and try to finish first.',
        'Bikes are fast but easy to crash: brake while you are still straight, then lean into the corner.',
        'Win races for credits.'
      ],
      keys: [
        ['W / ↑', 'Gas'],
        ['S / ↓', 'Brake'],
        ['A D / ← →', 'Lean and steer (hold for more)'],
        ['1–6 · T', 'Gears · auto or manual'],
        ['R · C · M', 'Restart · camera · sound'],
        ['Esc', 'Pause and menu']
      ],
      pad: [
        { x: 9, y: 76, r: 1, label: '◀', say: 'Lean left' },
        { x: 25, y: 76, r: 1, label: '▶', say: 'Lean right' },
        { x: 75, y: 76, r: 1, label: 'BRAKE', say: 'Brake' },
        { x: 91, y: 76, r: 1, label: 'GAS', say: 'Gas' },
        { x: 91, y: 14, r: 1, sm: 1, label: 'II', say: 'Pause' },
        { x: 79, y: 14, r: 1, sm: 1, label: '📷', say: 'Camera' }
      ]
    },
    boat: {
      name: 'Delta Boats',
      goal: [
        'Race powerboats round buoy courses between islands.',
        'Go through every gate in order. Follow the arrow. A missed gate costs 5 seconds.',
        'Win races for credits and licence points, then buy faster boats in the Garage.'
      ],
      keys: [
        ['W / ↑', 'Throttle'],
        ['S / ↓', 'Slow down / reverse'],
        ['A D / ← →', 'Steer (let off the gas to turn tighter)'],
        ['R', 'Back on course'],
        ['C · Esc', 'Camera · pause']
      ],
      pad: [
        { x: 9, y: 76, r: 1, label: '◀', say: 'Steer left' },
        { x: 25, y: 76, r: 1, label: '▶', say: 'Steer right' },
        { x: 75, y: 76, r: 1, label: 'BACK', say: 'Slow down / reverse' },
        { x: 91, y: 76, r: 1, label: 'GAS', say: 'Throttle' },
        { x: 82, y: 12, w: 1, label: 'Pause · Cam', say: 'Pause and camera buttons at the top' }
      ]
    },
    kart: {
      name: 'Delta Karts',
      goal: [
        'Race karts on twisty tracks and try to finish first, or set your best time in Time trial.',
        'Brake in a straight line before a corner. Too much steering and the tyres slide.',
        'Win races for credits, then buy faster karts in the Garage.'
      ],
      keys: [
        ['W / ↑', 'Gas'],
        ['S / ↓', 'Brake (hold when stopped to go back)'],
        ['A D / ← →', 'Steer'],
        ['Q / E', 'Gear down / up (karts with gears)'],
        ['C · M · R', 'Camera · sound · restart'],
        ['Esc', 'Pause']
      ],
      pad: [
        { x: 9, y: 76, r: 1, label: '◀', say: 'Steer left' },
        { x: 25, y: 76, r: 1, label: '▶', say: 'Steer right' },
        { x: 75, y: 76, r: 1, label: 'BRAKE', say: 'Brake' },
        { x: 91, y: 76, r: 1, label: 'GAS', say: 'Gas' },
        { x: 84, y: 12, w: 1, label: 'Pause · Cam', say: 'Pause and camera buttons at the top' }
      ]
    },
    train: {
      name: 'Delta Trains',
      goal: [
        'Drive real trains from station to station.',
        'Keep under the speed limit and stop at red signals.',
        'Stop with the front of the train on the mark, open the doors, and be on time. Smooth, on-time drives earn the most.'
      ],
      keys: [
        ['W / ↑', 'More power (or less brake)'],
        ['S / ↓', 'Less power, then brake. Each press is one step'],
        ['Space', 'Emergency brake'],
        ['Enter / O', 'Open the doors at the platform'],
        ['H · C · Esc', 'Horn · camera · pause']
      ],
      pad: [
        { x: 91, y: 44, r: 1, label: 'POWER +', say: 'More power' },
        { x: 91, y: 78, r: 1, label: 'BRAKE −', say: 'Less power, then brake' },
        { x: 74, y: 78, r: 1, red: 1, label: 'EMERG', say: 'Emergency brake' },
        { x: 50, y: 82, w: 1, label: 'Doors', say: 'Open the doors when you have stopped' },
        { x: 82, y: 12, w: 1, label: 'Pause · Cam · Horn', say: 'Buttons at the top' }
      ]
    },
    rocket: {
      name: 'Delta Rockets',
      goal: [
        'Fly real rockets into space. Each mission tells you its goals at the top left.',
        'Press Space to light the engines. When a stage is empty, press Space again to drop it.',
        'Turn slowly sideways as you climb to reach orbit. Assist can steer for you.'
      ],
      keys: [
        ['Space', 'Light the engines, then drop empty stages'],
        ['Shift / W', 'More throttle (Z for full)'],
        ['Ctrl / S', 'Less throttle (X for off)'],
        ['1\u20139 \u00b7 0', 'Set the throttle (0 is full)'],
        ['A / D', 'Turn the rocket'],
        ['T · M · C', 'Assist · orbit map · camera'],
        [', / .', 'Time warp slower / faster (in space)'],
        ['Esc', 'Pause']
      ],
      pad: [
        { x: 9, y: 80, r: 1, label: '↺', say: 'Turn left' },
        { x: 24, y: 80, r: 1, label: '↻', say: 'Turn right' },
        { x: 91, y: 46, r: 1, label: 'THR +', say: 'More throttle' },
        { x: 91, y: 80, r: 1, label: 'THR −', say: 'Less throttle' },
        { x: 76, y: 80, r: 1, red: 1, label: 'STAGE', say: 'Light the engines, then drop stages' },
        { x: 76, y: 46, r: 1, label: 'ASSIST', say: 'Let the computer steer' }
      ]
    }
  };

  const id = window.ERIKA_GAME;
  const G = GAMES[id];
  if (!G) return;
  const SEEN = 'erika.howto.seen.' + id;
  const touchy = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const store = {
    get() { try { return localStorage.getItem(SEEN); } catch (e) { return '1'; } },
    set() { try { localStorage.setItem(SEEN, '1'); } catch (e) { /* private window: fine */ } }
  };

  const css = `
#htBtn { display: inline-flex; align-items: center; gap: 7px; margin: 0 0 0 12px; padding: 6px 13px 6px 7px; vertical-align: middle;
  border: 1px solid rgba(255,255,255,.22); border-radius: 999px; background: rgba(255,255,255,.06); color: #f1f4f7; cursor: pointer;
  font: 600 13px/1 system-ui, -apple-system, "Segoe UI", sans-serif; letter-spacing: .02em; text-transform: none; pointer-events: auto; white-space: nowrap }
#htBtn i { display: grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; background: var(--accent, #ff6b3d); color: #111; font: 800 13px/1 system-ui, sans-serif; font-style: normal }
#htBtn:hover { background: rgba(255,255,255,.12) }
#htOv { position: fixed; inset: 0; z-index: 99990; display: flex; overflow: auto; padding: max(14px, env(safe-area-inset-top)) 14px max(14px, env(safe-area-inset-bottom));
  background: rgba(3,6,10,.78); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); color: #eef2f5;
  font: 15px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; -webkit-user-select: none; user-select: none; touch-action: pan-y }
#htOv[hidden] { display: none }
#htOv .hc { margin: auto; width: min(880px, 100%); padding: 24px 26px 22px; border-radius: 18px; background: linear-gradient(180deg, #151d25, #0c1218);
  border: 1px solid rgba(255,255,255,.1); box-shadow: 0 30px 80px rgba(0,0,0,.55) }
#htOv h2 { margin: 0 0 4px; font: 800 30px/1.1 system-ui, sans-serif; letter-spacing: .01em }
#htOv h2 b { color: var(--accent, #ff6b3d) }
#htOv h3 { margin: 0 0 10px; font: 700 12px/1 system-ui, sans-serif; letter-spacing: .14em; text-transform: uppercase; color: #9fb0bf }
#htOv ol { margin: 14px 0 20px; padding: 0; list-style: none; display: grid; gap: 8px; counter-reset: g }
#htOv ol li { position: relative; padding-left: 36px; counter-increment: g }
#htOv ol li::before { content: counter(g); position: absolute; left: 0; top: 0; width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center;
  background: var(--accent, #ff6b3d); color: #111; font: 800 13px/1 system-ui, sans-serif }
#htOv .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 22px }
#htOv .col { min-width: 0 }
#htOv dl { margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 7px 12px; align-items: baseline }
#htOv dt { justify-self: start; padding: 3px 8px; border-radius: 6px; background: #22303c; border-bottom: 2px solid #0a0f14; font: 700 13px/1.3 ui-monospace, Menlo, Consolas, monospace; white-space: nowrap }
#htOv dd { margin: 0; color: #d4dde4 }
#htOv .ph { position: relative; aspect-ratio: 2 / 1; border-radius: 16px; border: 3px solid #3a4652; background: linear-gradient(180deg, #2c4a5e 0%, #2c4a5e 45%, #3d4b2f 45%, #2d3a22 100%); overflow: hidden; margin-bottom: 10px }
#htOv .ph .b { position: absolute; transform: translate(-50%, -50%); display: grid; place-items: center; text-align: center; color: #fff;
  background: rgba(8,11,15,.62); border: 1px solid rgba(255,255,255,.4); font: 700 10px/1.05 system-ui, sans-serif; letter-spacing: .04em }
#htOv .ph .b.r { width: 12%; aspect-ratio: 1; border-radius: 50% }
#htOv .ph .b.r.sm { width: 7% }
#htOv .ph .b.r.big { width: 20% }
#htOv .ph .b.w { padding: 4px 8px; border-radius: 7px; white-space: nowrap }
#htOv .ph .b.tall { padding: 0; width: 7%; height: 56%; border-radius: 8px }
#htOv .ph .b.red { background: rgba(140,20,14,.75) }
#htOv .ph .b span { position: absolute; top: -7px; right: -7px; width: 17px; height: 17px; border-radius: 50%; background: var(--accent, #ff6b3d); color: #111; display: grid; place-items: center; font: 800 10px/1 system-ui, sans-serif }
#htOv ul.pl { margin: 0; padding: 0; list-style: none; display: grid; gap: 5px }
#htOv ul.pl li { display: flex; gap: 9px; align-items: baseline; color: #d4dde4 }
#htOv ul.pl li b { flex: none; width: 19px; height: 19px; border-radius: 50%; display: grid; place-items: center; background: var(--accent, #ff6b3d); color: #111; font: 800 11px/1 system-ui, sans-serif }
#htOv .pn { margin: 8px 0 0; color: #9fb0bf; font-size: 13px }
#htOv .ft { display: flex; justify-content: flex-end; margin-top: 20px }
#htOv .go { padding: 12px 28px; border: 0; border-radius: 10px; background: var(--accent, #ff6b3d); color: #111; cursor: pointer; font: 800 15px/1 system-ui, sans-serif; letter-spacing: .1em; text-transform: uppercase }
#htOv .x { float: right; width: 36px; height: 36px; margin: -8px -8px 0 8px; border: 0; border-radius: 50%; background: rgba(255,255,255,.08); color: #fff; font: 22px/1 system-ui, sans-serif; cursor: pointer }
@media (max-width: 700px) { #htOv .cols { grid-template-columns: 1fr } #htOv .hc { padding: 18px 16px } #htOv h2 { font-size: 24px } }
@media (max-height: 520px) and (min-width: 640px) { #htOv .hc { padding: 16px 20px } #htOv ol { margin: 8px 0 12px; gap: 4px } #htOv .ft { margin-top: 10px } }`;

  function card() {
    // the site name comes from the page title ("Delta Karts" -> "Delta"), so a new site name needs no change here
    const m = /^(.+?)\s+\S+\s*$/.exec(document.title || ''), site = m ? m[1] : G.name.split(' ')[0];
    const name = esc(site) + ' <b>' + esc(G.name.replace(/^\S+\s+/, '')) + '</b>';
    const goal = G.goal.map((g) => '<li>' + esc(g) + '</li>').join('');
    const keys = '<dl>' + G.keys.map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>').join('') + '</dl>';
    const btns = G.pad.map((p, i) => '<div class="b ' + (p.w ? 'w' : 'r') + (p.sm ? ' sm' : '') + (p.big ? ' big' : '') + (p.tall ? ' tall' : '') + (p.red ? ' red' : '') +
      '" style="left:' + (7 + p.x * 0.86).toFixed(1) + '%;top:' + (8 + p.y * 0.84).toFixed(1) + '%">' + esc(p.label) + '<span>' + (i + 1) + '</span></div>').join('');
    const list = G.pad.map((p, i) => '<li><b>' + (i + 1) + '</b>' + esc(p.say) + '</li>').join('');
    const kb = '<div class="col"><h3>On a computer</h3>' + keys + '</div>';
    const ph = '<div class="col"><h3>On a phone or tablet</h3><div class="ph" aria-hidden="true">' + btns + '</div><ul class="pl">' + list + '</ul>' +
      (G.phoneNote ? '<p class="pn">' + esc(G.phoneNote) + '</p>' : '') + '</div>';
    return '<div class="hc" role="dialog" aria-modal="true" aria-labelledby="htTitle"><button class="x" type="button" aria-label="Close">&times;</button>' +
      '<h2 id="htTitle">How to play ' + name + '</h2><h3 style="margin-top:14px">Your goal</h3><ol>' + goal + '</ol>' +
      '<div class="cols">' + (touchy ? ph + kb : kb + ph) + '</div>' +
      '<div class="ft"><button class="go" type="button">Got it</button></div></div>';
  }

  let ov = null, lastFocus = null;
  function open() {
    if (!ov) {
      ov = document.createElement('div'); ov.id = 'htOv'; ov.hidden = true; ov.innerHTML = card(); document.body.appendChild(ov);
      ov.addEventListener('click', (e) => { if (e.target === ov || e.target.closest('.x, .go')) close(); });
    }
    lastFocus = document.activeElement; ov.hidden = false; store.set();
    const go = ov.querySelector('.go'); if (go) go.focus({ preventScroll: true }); ov.scrollTop = 0;
  }
  function close() { if (!ov || ov.hidden) return; ov.hidden = true; if (lastFocus && lastFocus.focus) try { lastFocus.focus(); } catch (e) { /* gone */ } }
  window.ErikaHowTo = { open, close };

  // while it is open, keys belong to this screen and not to the game behind it
  window.addEventListener('keydown', (e) => {
    if (!ov || ov.hidden) return;
    if (e.code === 'Escape' || e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); close(); }
    e.stopImmediatePropagation();
  }, true);

  function menuShown() {
    const m = document.getElementById('menu');
    if (!m || m.hidden) return false;
    const s = getComputedStyle(m); return s.display !== 'none' && s.visibility !== 'hidden' && m.getClientRects().length > 0;
  }

  function addButton() {
    if (document.getElementById('htBtn')) return;
    const h1 = document.querySelector('#menu h1'); if (!h1) return;
    const b = document.createElement('button'); b.id = 'htBtn'; b.type = 'button'; b.title = 'Goal, keys and phone buttons';
    b.innerHTML = '<i>?</i>How to play';
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); open(); });
    h1.insertAdjacentElement('afterend', b);
  }

  function start() {
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    addButton();
    // the first time: open by itself once the code is in and the menu is showing
    (window.__gateReady || Promise.resolve()).then(() => {
      addButton();
      if (store.get()) return;
      let tries = 0;
      const t = setInterval(() => {
        if (store.get() || ++tries > 240) return clearInterval(t);
        if (menuShown()) { clearInterval(t); open(); }
      }, 500);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
