/* Delta sound settings, shared by the home page and every game.
   The home page saves them in this browser (localStorage 'erika.sound'):
     on:    false makes every game quiet
     fx:    0-100, game sounds (engines, beeps, radio and voice)
     music: 0-100, the theme song
   Games only need <script src="sound.js"></script> before their own code: it puts a volume knob
   between every sound and the speakers, so no game code has to change.
   It also follows changes made in another tab right away. */
(function () {
  var KEY = 'erika.sound';
  var num = function (v, d) { v = Number(v); return isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : d; };
  function read() {
    var s = {};
    try { s = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { s = {}; }
    return { on: s.on !== false, fx: num(s.fx, 100), music: num(s.music, 100) };
  }
  var S = read(), knobs = [], songs = [], listeners = [];
  var fxLevel = function () { return S.on ? S.fx / 100 : 0; };
  var musicLevel = function () { return S.on ? S.music / 100 : 0; };

  function apply() {
    var f = fxLevel(), m = musicLevel();
    knobs.forEach(function (g) { try { g.gain.setTargetAtTime(f, g.context.currentTime, 0.03); } catch (e) { g.gain.value = f; } });
    songs.forEach(function (el) { try { el.volume = m; } catch (e) { /* ignore */ } });
    if (!S.on && window.speechSynthesis) try { speechSynthesis.cancel(); } catch (e) { /* ignore */ }
    listeners.forEach(function (fn) { try { fn(S); } catch (e) { /* ignore */ } });
  }

  // game sounds: anything sent to the speakers goes through one volume knob per audio context
  var AN = window.AudioNode, ADN = window.AudioDestinationNode;
  if (AN && ADN && !AN.prototype.__erikaSound) {
    AN.prototype.__erikaSound = true;
    var connect = AN.prototype.connect, disconnect = AN.prototype.disconnect;
    var knobFor = function (dest) {
      var ctx = dest.context, g = ctx.__erikaKnob;
      if (!g) { g = ctx.__erikaKnob = ctx.createGain(); g.gain.value = fxLevel(); connect.call(g, dest); knobs.push(g); }
      return g;
    };
    AN.prototype.connect = function (dest) {
      if (dest instanceof ADN) { connect.call(this, knobFor(dest)); return dest; }
      return connect.apply(this, arguments);
    };
    AN.prototype.disconnect = function (dest) {
      if (dest instanceof ADN) { if (dest.context.__erikaKnob) return disconnect.call(this, dest.context.__erikaKnob); return; }
      return disconnect.apply(this, arguments);
    };
  }

  // the theme song (audio files): set its volume each time it starts
  var HM = window.HTMLMediaElement;
  if (HM && !HM.prototype.__erikaSound) {
    HM.prototype.__erikaSound = true;
    var play = HM.prototype.play;
    HM.prototype.play = function () {
      if (songs.indexOf(this) < 0) songs.push(this);
      try { this.volume = musicLevel(); } catch (e) { /* ignore */ }
      return play.apply(this, arguments);
    };
  }

  // spoken words (radio calls, station names) count as game sounds
  if (window.speechSynthesis && !speechSynthesis.__erikaSound) {
    var synth = window.speechSynthesis, speak = synth.speak.bind(synth);
    synth.__erikaSound = true;
    synth.speak = function (u) {
      var f = fxLevel(); if (f <= 0) return;
      try { u.volume = (u.volume == null ? 1 : u.volume) * f; } catch (e) { /* ignore */ }
      return speak(u);
    };
  }

  // a change in another tab (like the home page) reaches open games straight away
  window.addEventListener('storage', function (e) { if (e.key === KEY || e.key === null) { S = read(); apply(); } });

  window.ErikaSound = {
    get: function () { return { on: S.on, fx: S.fx, music: S.music }; },
    set: function (part) {
      part = part || {};
      if ('on' in part) S.on = !!part.on;
      if ('fx' in part) S.fx = num(part.fx, S.fx);
      if ('music' in part) S.music = num(part.music, S.music);
      try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* storage blocked: still works for this page */ }
      apply();
    },
    onChange: function (fn) { listeners.push(fn); }
  };
})();
