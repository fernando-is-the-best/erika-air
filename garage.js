// Garage on the home page: reads which vehicles you own from each game's save in this browser (same site, so same storage)
// and shows them, one bay per game, with the next vehicle to save up for. The vehicle lists come from garage-data.js
// (made by tools/make-garage.py), so run that again after adding vehicles to a game.
(() => {
  const D = window.GARAGE_DATA, box = document.getElementById('bays');
  if (!D || !box) return;
  const get = (k) => { try { const v = localStorage.getItem(k); return v == null ? null : JSON.parse(v); } catch (e) { return null; } };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = (n) => Math.round(n || 0).toLocaleString('en-US');
  const rankIdx = (R, pts) => { let i = 0; R.forEach((p, k) => { if ((pts || 0) >= p) i = k; }); return i; };
  const pts = (k) => (get(k) || {}).pts || 0;
  // a wallet that holds a list of owned ids; free ones (price 0) count as owned in Air and Boats
  const wallet = (k, start, owned) => { const w = get(k); return w && Array.isArray(w.owned) ? w : { credits: start, owned }; };

  // each game: what you own, your credits, and the rank you have reached (to pick a next vehicle you can buy)
  const games = [
    (() => { const w = wallet('aerosim.wallet', 600, []); return { cls: 'fly', name: 'Air', href: 'air.html', word: 'aircraft', list: D.air, own: (v) => v[2] === 0 || w.owned.includes(v[0]), credits: w.credits, rank: 99 }; })(),
    (() => { const p = Object.assign({ credits: 5000, cars: ['road'] }, get('cargame.v2.career') || {}); return { cls: 'race', name: 'Racing', href: 'gp.html', word: 'cars', list: D.race, own: (v) => p.cars.includes(v[0]), credits: p.credits, rank: 99 }; })(),
    { cls: 'moto', name: 'Moto', href: 'moto.html', word: 'bike', list: D.moto, own: () => true },
    (() => { const w = wallet('erikaboats.wallet', 800, []); return { cls: 'boat', name: 'Boats', href: 'boat.html', word: 'boats', list: D.boat, own: (v) => v[2] === 0 || w.owned.includes(v[0]), credits: w.credits,
      rank: rankIdx([0, 150, 400, 850, 1500, 2400, 3600, 5200], pts('erikaboats.licence')) }; })(),
    (() => { const w = wallet('erika.kart.wallet', 1000, ['rental', 'erika']); return { cls: 'kart', name: 'Karts', href: 'kart.html', word: 'karts', list: D.kart, own: (v) => w.owned.includes(v[0]), credits: w.credits,
      rank: rankIdx([0, 100, 260, 520, 900, 1400], pts('erika.kart.lic')) }; })(),
    (() => { const w = wallet('erika.train.wallet', 500, ['shunter', 'erika']); return { cls: 'train', name: 'Trains', href: 'train.html', word: 'trains', list: D.train, own: (v) => w.owned.includes(v[0]), credits: w.credits,
      rank: rankIdx([0, 300, 900, 2000, 4000, 7000], pts('erika.train.lic')) }; })(),
    (() => { const w = wallet('erika.rocket.wallet', 500, ['v2', 'grasshopper', 'erika']); return { cls: 'rocket', name: 'Rockets', href: 'rocket.html', word: 'rockets', list: D.rocket, own: (v) => w.owned.includes(v[0]), credits: w.credits,
      rank: rankIdx([0, 900, 2600, 5400, 9500, 16000], pts('erika.rocket.rank')) }; })(),
  ];

  const SHOW = 8;   // chips shown before "and N more"
  let total = 0, all = 0;
  box.innerHTML = games.map((g) => {
    const mine = g.list.filter(g.own), left = g.list.filter((v) => !g.own(v));
    total += mine.length; all += g.list.length;
    // the next one: the cheapest you are allowed to buy at your rank (or the cheapest of all if none yet)
    const ok = left.filter((v) => v[3] <= (g.rank || 0)), pool = ok.length ? ok : left;
    const next = pool.slice().sort((a, b) => a[2] - b[2])[0];
    const pct = Math.round(mine.length / g.list.length * 100);
    // the most expensive ones first: they are the most fun to see
    const sorted = mine.slice().sort((a, b) => b[2] - a[2]);
    const chip = (v) => '<li>' + esc(v[1]) + '</li>';
    let nextLine = '';
    if (next) {
      const need = next[2] - (g.credits || 0), locked = !ok.length;
      nextLine = '<p class="next"><span>Next to get</span><b>' + esc(next[1]) + '</b><span class="cost">' + fmt(next[2]) + ' credits' +
        (locked ? ' · needs a higher rank' : need > 0 ? ' · ' + fmt(need) + ' to go' : ' · you can buy it now!') + '</span></p>';
    } else if (g.list.length > 1) nextLine = '<p class="next done"><b>You have them all!</b></p>';
    return '<a class="bay ' + g.cls + '" href="' + g.href + '">' +
      '<div class="top"><span class="name">Erika <i>' + g.name + '</i></span><span class="count"><b>' + mine.length + '</b> of ' + g.list.length + ' ' + g.word + '</span></div>' +
      '<div class="bar" role="img" aria-label="' + pct + '% owned"><i style="width:' + Math.max(pct, 2) + '%"></i></div>' +
      '<ul class="owned">' + sorted.slice(0, SHOW).map(chip).join('') + (sorted.length > SHOW ? '<li class="more">+' + (sorted.length - SHOW) + ' more</li>' : '') + '</ul>' +
      (g.credits != null ? '<p class="wallet">' + fmt(g.credits) + ' credits saved</p>' : '') + nextLine + '</a>';
  }).join('');
  const t = document.getElementById('garageTotal');
  if (t) t.innerHTML = '<b>' + total + '</b> of ' + all + ' vehicles';
})();
