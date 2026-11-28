// Daily challenge for the home page.
// Every day picks three challenges (easy, medium, hard) in three different games. Same picks for everyone on the same day.
// It checks the saves each game already keeps in this browser, so the games themselves don't need to change:
// it remembers how the saves looked before, and a challenge is done when the right number goes up.
// Finishing one gives stars (easy 1, medium 2, hard 3). Doing at least one challenge a day keeps your streak going.
(() => {
  const KEY = 'erika.daily';
  const box = document.getElementById('daily');
  if (!box) return;

  // ---------- reading the games' saves ----------
  const get = (k) => { try { const v = localStorage.getItem(k); return v == null ? null : JSON.parse(v); } catch (e) { return null; } };
  const keys = (pre) => { const o = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(pre)) o.push(k); } } catch (e) { /* storage blocked */ } return o; };
  // best laps: one time per save key (track + car), so a new track or a faster time both count
  const laps = (pre) => { const t = {}; keys(pre).forEach((k) => { const v = get(k), s = typeof v === 'number' ? v : v && v.time; if (isFinite(s) && s > 0) t[k.slice(pre.length)] = s; }); return t; };
  const sum = (o) => Object.values(o || {}).reduce((a, n) => a + (+n || 0), 0);

  function snap() {
    const air = keys('aerosim.best.').concat(keys('aerosim.tbest.')).map(get).filter(Boolean);
    const gp = get('cargame.v2.career') || {}, mo = get('erikamoto.v1.career') || {}, bo = get('erikaboats.licence') || {};
    const tr = Object.values(get('erika.train.best') || {}), ro = Object.values(get('erika.rocket.best') || {});
    return {
      air: { cr: (get('aerosim.wallet') || {}).credits || 0, n: air.length, n3: air.filter((v) => (v.stars || 0) >= 3).length, sc: air.reduce((a, v) => a + (v.score || 0), 0) },
      race: { races: gp.races || 0, wins: gp.wins || 0, laps: laps('cargame.v2.best.') },
      moto: { races: mo.races || 0, wins: mo.wins || 0, laps: laps('erikamoto.v1.best.') },
      boat: { races: bo.races || 0, wins: bo.wins || 0, laps: laps('erikaboats.best.') },
      kart: { pts: (get('erika.kart.lic') || {}).pts || 0, won: sum(get('erika.kart.won')), laps: laps('erika.kart.best.') },
      train: { pts: (get('erika.train.lic') || {}).pts || 0, as: tr.filter((v) => v.grade === 'S' || v.grade === 'A').length, s: tr.filter((v) => v.grade === 'S').length },
      rocket: { pts: (get('erika.rocket.rank') || {}).pts || 0, n: ro.length, n3: ro.filter((v) => (v.stars || 0) >= 3).length },
    };
  }
  const up = (g, f) => (a, b) => ((b[g] || {})[f] || 0) > ((a[g] || {})[f] || 0);
  const newLap = (g) => (a, b) => { const o = (a[g] || {}).laps || {}, n = (b[g] || {}).laps || {}; return Object.keys(n).some((k) => !(o[k] > 0) || n[k] < o[k] - 1e-6); };

  // ---------- the challenges ----------
  const GAMES = {
    air: ['fly', 'Air', 'air.html'], race: ['race', 'Racing', 'gp.html'], moto: ['moto', 'Moto', 'moto.html'], boat: ['boat', 'Boats', 'boat.html'],
    kart: ['kart', 'Karts', 'kart.html'], train: ['train', 'Trains', 'train.html'], rocket: ['rocket', 'Rockets', 'rocket.html'],
  };
  const C = {
    easy: [
      ['air', 'Fly any challenge', 'Pick a challenge in Air and fly it to the end.', (a, b) => up('air', 'cr')(a, b) || up('air', 'sc')(a, b) || up('air', 'n')(a, b)],
      ['race', 'Finish a career race', 'Race any career event in Racing and cross the line.', up('race', 'races')],
      ['moto', 'Finish a career race', 'Ride any career event in Moto to the flag.', up('moto', 'races')],
      ['boat', 'Finish a race', 'Race any course in Boats.', up('boat', 'races')],
      ['kart', 'Race a career event', 'Race any career event in Karts.', (a, b) => up('kart', 'pts')(a, b) || up('kart', 'won')(a, b)],
      ['train', 'Drive a service', 'Drive any train service in Trains to the last stop.', up('train', 'pts')],
      ['rocket', 'Fly a mission', 'Fly any mission in Rockets and make it.', up('rocket', 'pts')],
    ],
    medium: [
      ['air', 'Beat a score', 'Fly a new challenge in Air, or beat your best score on one.', (a, b) => up('air', 'sc')(a, b) || up('air', 'n')(a, b)],
      ['race', 'Set a new best lap', 'Go faster than ever on any circuit in Racing.', newLap('race')],
      ['moto', 'Set a new best lap', 'Go faster than ever on any circuit in Moto.', newLap('moto')],
      ['boat', 'Set a new best lap', 'Go faster than ever on any course in Boats.', newLap('boat')],
      ['kart', 'Set a new best lap', 'Go faster than ever on any track in Karts.', newLap('kart')],
      ['train', 'Get an A grade', 'Drive a service in Trains well enough to get an A or an S.', up('train', 'as')],
      ['rocket', 'Fly a new mission', 'Make it on a Rockets mission you have never done before.', up('rocket', 'n')],
    ],
    hard: [
      ['air', 'Get 3 stars', 'Score 90 or more on a new Air challenge for all 3 stars.', up('air', 'n3')],
      ['race', 'Win a race', 'Take first place in a career race in Racing.', up('race', 'wins')],
      ['moto', 'Win a race', 'Take first place in a career race in Moto.', up('moto', 'wins')],
      ['boat', 'Win a race', 'Take first place in a race in Boats.', up('boat', 'wins')],
      ['kart', 'Win an event', 'Win a career event in Karts.', up('kart', 'won')],
      ['train', 'Get an S grade', 'Drive a perfect service in Trains for an S grade.', up('train', 's')],
      ['rocket', 'Get 3 stars', 'Fly a Rockets mission and earn all 3 stars.', up('rocket', 'n3')],
    ],
  };
  const TIERS = [['easy', 'Easy', 1], ['medium', 'Medium', 2], ['hard', 'Hard', 3]];

  // ---------- dates and picking today's three ----------
  const dayStr = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const today = () => dayStr(new Date());
  const yesterday = () => { const d = new Date(); d.setDate(d.getDate() - 1); return dayStr(d); };
  const rng = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return () => { h = h + 0x6D2B79F5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  function pick(day) {
    const r = rng('erika-daily-' + day), games = Object.keys(GAMES);
    for (let i = games.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [games[i], games[j]] = [games[j], games[i]]; }
    return TIERS.map(([t], i) => C[t].find((c) => c[0] === games[i]));
  }

  // ---------- saved progress ----------
  const load = () => get(KEY) || {};
  const save = (st) => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* storage blocked */ } };

  function check() {
    const st = load(), now = snap(), day = today();
    // a new day: start from the saves as they were last seen, so play since your last visit still counts today
    if (st.day !== day) { st.day = day; st.base = st.last || now; st.done = {}; }
    const list = pick(day);
    const fresh = {};
    TIERS.forEach(([t, , stars], i) => {
      if (st.done[t]) return;
      let ok = false; try { ok = list[i][3](st.base, now); } catch (e) { ok = false; }
      if (ok) {
        st.done[t] = true; st.stars = (st.stars || 0) + stars; fresh[t] = true;
        if (st.lastDay !== day) { st.streak = st.lastDay === yesterday() ? (st.streak || 0) + 1 : 1; st.lastDay = day; st.best = Math.max(st.best || 0, st.streak); }
        if (Object.keys(st.done).length === 3) st.perfect = (st.perfect || 0) + 1;
      }
    });
    st.last = now;
    save(st);
    draw(st, list, fresh);
  }

  // ---------- drawing ----------
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const star = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8z"/></svg>';
  const tick = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const flame = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2c1 3.5 5.5 5.6 5.5 11a5.5 5.5 0 0 1-11 0c0-2.7 1.3-4.3 2.6-5.6.2 1.6.9 2.8 2 3.4C10.6 7.7 11.4 4.6 12 2z"/></svg>';
  function draw(st, list, fresh) {
    const streak = st.lastDay === today() || st.lastDay === yesterday() ? st.streak || 0 : 0;
    const doneN = Object.keys(st.done || {}).length;
    const msLeft = (() => { const d = new Date(); d.setHours(24, 0, 0, 0); return d - Date.now(); })();
    const hrs = Math.floor(msLeft / 3600000), mins = Math.floor(msLeft / 60000) % 60;
    box.querySelector('.dstat').innerHTML =
      '<span class="streak' + (streak ? ' on' : '') + '" title="Days in a row with a challenge done">' + flame + '<b>' + streak + '</b> day' + (streak === 1 ? '' : 's') + ' in a row</span>' +
      '<span class="stars" title="Stars from all your daily challenges">' + star + '<b>' + (st.stars || 0) + '</b> stars</span>' +
      '<span class="left">New challenges in ' + (hrs ? hrs + 'h ' : '') + mins + 'm</span>';
    box.querySelector('.dlist').innerHTML = list.map((c, i) => {
      const [t, label, stars] = TIERS[i], g = GAMES[c[0]], done = st.done && st.done[t];
      return '<a class="dch ' + g[0] + (done ? ' done' : '') + (fresh[t] ? ' pop' : '') + '" href="' + g[2] + '">' +
        '<span class="tier">' + label + '<i>' + star.repeat(stars) + '</i></span>' +
        '<span class="game">Erika <i>' + esc(g[1]) + '</i></span>' +
        '<b>' + esc(c[1]) + '</b><span class="how">' + esc(c[2]) + '</span>' +
        (done ? '<span class="ok">' + tick + 'Done! +' + stars + ' star' + (stars > 1 ? 's' : '') + '</span>' : '<span class="go">Play &rsaquo;</span>') + '</a>';
    }).join('');
    box.querySelector('.dnote').textContent = doneN === 3 ? 'All three done today. Amazing! Come back tomorrow for new ones.'
      : doneN ? doneN + ' of 3 done today. Your streak is safe for today!'
      : 'Do any one of them today to keep your streak going.';
  }

  check();
  // coming back from a game (same tab or another tab): look again
  addEventListener('pageshow', (e) => { if (e.persisted) check(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  addEventListener('storage', (e) => { if (e.key !== KEY) check(); });
  setInterval(() => { if (!document.hidden) check(); }, 60000);
  window.__daily = { snap, pick, check, today };
})();
