// Daily games for the home page (Fernando's idea, 2026-12-03): every game has its own one-day game, new every day and
// gone at midnight (Coin Hunt, Balloon Pop, Speed Gates ...). The games themselves are in each game page, with dayplay.js;
// this draws today's seven cards, with the twist of the day and your best score and stars from today.
// Stars: the best stars you get in each one-day game today (up to 3 each) add to your total.
// Playing at least one one-day game a day keeps your streak going.
(() => {
  const KEY = 'erika.daily';
  const box = document.getElementById('daily');
  if (!box || !window.DayPlay) return;
  const DP = window.DayPlay;
  const get = (k) => { try { const v = localStorage.getItem(k); return v == null ? null : JSON.parse(v); } catch (e) { return null; } };
  const save = (st) => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* storage blocked */ } };

  // [game key, card colour class, name, page, today's game, what you do]
  const GAMES = [
    ['air', 'fly', 'Air', 'air.html', 'Balloon Pop', 'Fly into the balloons floating all round the airfield.'],
    ['race', 'race', 'Racing', 'gp.html', 'Speed Gates', 'Go through each gate faster than the speed on it.'],
    ['moto', 'moto', 'Moto', 'moto.html', 'Slalom Stars', 'Lean left and right to grab rows of stars.'],
    ['boat', 'boat', 'Boats', 'boat.html', 'Buoy Blitz', 'Hit the rings on the water. Each one adds time.'],
    ['kart', 'kart', 'Karts', 'kart.html', 'Coin Hunt', 'Drive anywhere and grab the gold coins.'],
    ['train', 'train', 'Trains', 'train.html', 'Speed Signs', 'Pass under each arch at the speed it shows.'],
    ['rocket', 'rocket', 'Rockets', 'rocket.html', 'Sky Rings', 'Steer your rocket through rings up into the sky.'],
  ];

  const dayStr = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const yesterday = () => { const d = new Date(); d.setDate(d.getDate() - 1); return dayStr(d); };

  function check() {
    const st = get(KEY) || {}, day = DP.today();
    if (st.day !== day) { st.day = day; st.got = {}; }   // stars counted so far today, per game
    st.got = st.got || {};
    const fresh = {};
    let played = false;
    for (const [g] of GAMES) {
      const r = DP.result(g); if (!r) continue; played = true;
      const had = st.got[g] || 0; if (r.stars > had) { st.stars = (st.stars || 0) + r.stars - had; st.got[g] = r.stars; fresh[g] = true; }
    }
    if (played && st.lastDay !== day) { st.streak = st.lastDay === yesterday() ? (st.streak || 0) + 1 : 1; st.lastDay = day; st.best = Math.max(st.best || 0, st.streak); }
    save(st);
    draw(st, fresh);
  }

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const star = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8z"/></svg>';
  const flame = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2c1 3.5 5.5 5.6 5.5 11a5.5 5.5 0 0 1-11 0c0-2.7 1.3-4.3 2.6-5.6.2 1.6.9 2.8 2 3.4C10.6 7.7 11.4 4.6 12 2z"/></svg>';
  function draw(st, fresh) {
    const streak = st.lastDay === DP.today() || st.lastDay === yesterday() ? st.streak || 0 : 0;
    const msLeft = (() => { const d = new Date(); d.setHours(24, 0, 0, 0); return d - Date.now(); })();
    const hrs = Math.floor(msLeft / 3600000), mins = Math.floor(msLeft / 60000) % 60;
    let playedN = 0;
    box.querySelector('.dstat').innerHTML =
      '<span class="streak' + (streak ? ' on' : '') + '" title="Days in a row with a daily game played">' + flame + '<b>' + streak + '</b> day' + (streak === 1 ? '' : 's') + ' in a row</span>' +
      '<span class="stars" title="Stars from all your daily games">' + star + '<b>' + (st.stars || 0) + '</b> stars</span>' +
      '<span class="left">New games in ' + (hrs ? hrs + 'h ' : '') + mins + 'm</span>';
    box.querySelector('.dlist').innerHTML = GAMES.map(([g, cls, name, page, title, how]) => {
      const r = DP.result(g), tw = DP.TWISTS[DP.twistOf(g)], n = r ? r.stars : 0; if (r) playedN++;
      return '<a class="dch ' + cls + (r ? ' done' : '') + (fresh[g] ? ' pop' : '') + '" href="' + DP.url(page) + '">' +
        '<span class="tier">Delta ' + esc(name) + '<i title="' + n + ' of 3 stars">' + star.repeat(n) + '<s>' + star.repeat(3 - n) + '</s></i></span>' +
        '<b>' + esc(title) + '</b><span class="how">' + esc(how) + '</span>' +
        '<span class="tw">Today: ' + esc(tw.name) + '</span>' +
        (r ? '<span class="ok">Best ' + r.best + ' &middot; Play again &rsaquo;</span>' : '<span class="go">Play &rsaquo;</span>') + '</a>';
    }).join('');
    box.querySelector('.dnote').textContent = playedN === GAMES.length ? 'You played all seven today. Amazing! New games come at midnight.'
      : playedN ? playedN + ' of ' + GAMES.length + ' played today. Your streak is safe for today!'
      : 'Seven new games, one for each game, here today only. Play any one to keep your streak going.';
  }

  check();
  // coming back from a game (same tab or another tab): look again
  addEventListener('pageshow', (e) => { if (e.persisted) check(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  addEventListener('storage', (e) => { if (e.key !== KEY) check(); });
  setInterval(() => { if (!document.hidden) check(); }, 60000);
  window.__daily = { check };
})();
