// A few more sounds for things you handle, made like the rest of the room's (sound.js): noise and tones, placed where
// they happen. They use the page's audio context and stay silent unless sound is on.
export function makeSfx(snd) {
  let white = null, bus = null;
  const ready = () => { const ctx = snd.ctx; if (!ctx || !snd.on) return null;
    if (!white) { const n = ctx.sampleRate; white = ctx.createBuffer(1, n, ctx.sampleRate); const d = white.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      bus = ctx.createGain(); bus.gain.value = .9; bus.connect(ctx.destination); }
    return ctx; };
  const at = (ctx, x, y, z, ref = 1) => { const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1.2;
    if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z); p.connect(bus); setTimeout(() => p.disconnect(), 4000); return p; };
  function noise(ctx, dest, t, f, q, dur, g, type = 'bandpass') { const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), e = ctx.createGain(); s.buffer = white; b.type = type; b.frequency.value = f; b.Q.value = q;
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + Math.min(.006, dur / 3)); e.gain.exponentialRampToValueAtTime(.0001, t + dur); s.connect(b).connect(e).connect(dest); s.start(t, Math.random() * .8, dur + .05); }
  function tone(ctx, dest, t, f, dur, g, fall = .8, type = 'sine') { const o = ctx.createOscillator(), e = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * fall, t + dur);
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + .004); e.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(e).connect(dest); o.start(t); o.stop(t + dur + .05); }
  return {
    // brass on brass: the beam reaching its stop
    clunk(p, hard = 1) { const c = ready(); if (!c) return; const d = at(c, p.x, p.y, p.z), t = c.currentTime + .005; tone(c, d, t, 210, .16, .16 * hard, .7); tone(c, d, t, 1180, .25, .03 * hard, .99); tone(c, d, t, 1730, .18, .018 * hard, .99); noise(c, d, t, 2400, 1.5, .03, .08 * hard); },
    // the pivot taking load: a short dry creak, pitched by how fast it turns
    creak(p, speed = 1) { const c = ready(); if (!c) return; const d = at(c, p.x, p.y, p.z), t = c.currentTime + .005, n = 5 + Math.floor(Math.random() * 4);
      for (let i = 0; i < n; i++) noise(c, d, t + i * (.018 + Math.random() * .012), 900 + speed * 500 + Math.random() * 300, 9, .02, .05); },
    // the brass weight rolling along the arm
    roll(p, dur = .35) { const c = ready(); if (!c) return; const d = at(c, p.x, p.y, p.z), t = c.currentTime + .005; noise(c, d, t, 520, 1.2, dur, .05); tone(c, d, t + dur, 900, .08, .03, .9); },
    // dry paper: a page lifting, a sheet settling
    paper(p, loud = 1) { const c = ready(); if (!c) return; const d = at(c, p.x, p.y, p.z), t = c.currentTime + .01; for (let i = 0; i < 6; i++) noise(c, d, t + i * .05 + Math.random() * .02, 3000 + Math.random() * 2500, .9, .03 + Math.random() * .05, .3 * loud * Math.sin(.3 + i / 5 * 2.6)); },
    // a lamp's switch
    click(p) { const c = ready(); if (!c) return; const d = at(c, p.x, p.y, p.z), t = c.currentTime + .005; noise(c, d, t, 4200, 4, .012, .18); noise(c, d, t + .06, 3600, 4, .01, .12); },
    // a sleeping cat, close by
    purr(p, dur = 2.4) { const c = ready(); if (!c) return; const d = at(c, p.x, p.y, p.z, .6), t = c.currentTime + .02, o = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter(), am = c.createOscillator(), amg = c.createGain();
      o.type = 'sawtooth'; o.frequency.value = 26; lp.type = 'lowpass'; lp.frequency.value = 240; am.frequency.value = .45; amg.gain.value = .03; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.05, t + .5); g.gain.linearRampToValueAtTime(0, t + dur);
      am.connect(amg).connect(g.gain); o.connect(lp).connect(g).connect(d); o.start(t); am.start(t); o.stop(t + dur + .1); am.stop(t + dur + .1); },
  };
}
