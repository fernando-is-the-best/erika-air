// Delta Proxy: turns on the saved copy of the website (sw.js) and, on the home page, shows the
// "Delta Proxy" box: how many games are saved on this device and an "Install Delta" button.
(function () {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => { /* not allowed here */ }); });

  // the browser offers to install the site as an app: keep that offer for the button
  let offer = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer = e; paint(); });
  window.addEventListener('appinstalled', () => { offer = null; paint(); });

  const box = document.getElementById('offline');
  if (!box) return;
  const GAMES = [['air.html', 'Air'], ['gp.html', 'Racing'], ['moto.html', 'Moto'], ['boat.html', 'Boats'], ['kart.html', 'Karts'], ['train.html', 'Trains'], ['rocket.html', 'Rockets']];
  const $ = (s) => box.querySelector(s);
  const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  let saved = [];

  async function count() {
    try {
      const names = (await caches.keys()).filter((k) => k.startsWith('erika-offline-'));
      const have = new Set();
      for (const n of names) { const c = await caches.open(n); for (const [f] of GAMES) if (await c.match(f)) have.add(f); }
      saved = GAMES.filter(([f]) => have.has(f));
    } catch (e) { saved = []; }
    paint();
  }

  function paint() {
    if (!box) return;   // game pages have no box
    const all = saved.length === GAMES.length, none = !saved.length;
    box.classList.toggle('ready', all);
    $('.state').textContent = all ? 'Ready! All 7 games work with no internet on this device.'
      : none ? (navigator.onLine ? 'Saving the games on this device…' : 'Connect to the internet once to save the games.')
      : 'Saving the games… ' + saved.length + ' of ' + GAMES.length + ' done.';
    $('.games').innerHTML = GAMES.map(([f, n]) => '<li class="' + (saved.some((s) => s[0] === f) ? 'on' : '') + '">' + n + '</li>').join('');
    const net = $('.net'); net.textContent = navigator.onLine ? 'Online' : 'No internet'; net.classList.toggle('off', !navigator.onLine);
    const btn = $('.install');
    btn.hidden = !offer || installed();
    $('.tip').hidden = !!offer || installed();
  }

  $('.install').addEventListener('click', async () => {
    if (!offer) return;
    offer.prompt();
    try { await offer.userChoice; } catch (e) { /* closed */ }
    offer = null; paint();
  });
  window.addEventListener('online', paint);
  window.addEventListener('offline', paint);
  navigator.serviceWorker.addEventListener('message', (e) => { if (e.data === 'saved') count(); });
  count();
  // keep the count going while the first save runs
  let n = 0; const t = setInterval(() => { count(); if (++n > 60 || saved.length === GAMES.length) clearInterval(t); }, 2000);
})();
