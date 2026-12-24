// The reading room's sound. Nothing here is a recording: the fire, the hush of the room, footsteps, pages and the clock
// are all made on the spot from noise and a few tones, then placed in the room so they come from where they happen.
export function makeSound({ fire, clock, ctx: given = null } = {}) {
  const mix = {}; let crackG = 1, ctx = null, out = null, wet = null, on = false, white = null, fireP = null, clockP = null, feetP = null, next = 0;

  const place = (p, x, y, z) => { if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z); };
  // a point in the room that sounds can come from; part of it also goes to the hall's echo
  const spot = (x, y, z, ref = 1.6, roll = 1.1) => { const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = roll; p.maxDistance = 60; place(p, x, y, z); p.connect(out); const s = ctx.createGain(); s.gain.value = .4; p.connect(s).connect(wet); return p; };
  const filter = (type, f, q = .7) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
  const loop = (buf) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(ctx.currentTime, Math.random() * buf.duration); return s; };

  // a short burst of filtered noise: the body of nearly every sound here
  function burst(t, f, q, dur, g, dest, type = 'bandpass') {
    const s = ctx.createBufferSource(), b = filter(type, f, q), e = ctx.createGain(); s.buffer = white;
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + Math.min(.004, dur / 3)); e.gain.exponentialRampToValueAtTime(.0001, t + dur);
    s.connect(b).connect(e).connect(dest); s.start(t, Math.random() * 1.8, dur + .05);
  }
  // a tone that falls a little as it dies: the thump of a heel, the ring of iron
  function tone(t, f, dur, g, dest, fall = .7) {
    const o = ctx.createOscillator(), e = ctx.createGain(); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * fall, t + dur);
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + .003); e.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(e).connect(dest); o.start(t); o.stop(t + dur + .05);
  }

  function build() {
    ctx = given || new (window.AudioContext || window.webkitAudioContext)();
    out = ctx.createGain(); out.gain.value = 0; const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 4; out.connect(comp).connect(ctx.destination);
    const sr = ctx.sampleRate, n = sr * 2; white = ctx.createBuffer(1, n, sr); const brown = ctx.createBuffer(1, n, sr), wd = white.getChannelData(0), bd = brown.getChannelData(0);
    let last = 0; for (let i = 0; i < n; i++) { const r = Math.random() * 2 - 1; wd[i] = r; last = (last + .02 * r) / 1.02; bd[i] = last * 3.5; }
    for (let i = 0; i < 2000; i++) { const k = i / 2000; bd[n - 2000 + i] = bd[n - 2000 + i] * (1 - k) + bd[i] * k; } // so the loop doesn't click
    // a tall stone hall: a soft echo that darkens as it fades
    const ir = ctx.createBuffer(2, Math.floor(sr * 2.6), sr); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = (Math.random() * 2 - 1) * Math.exp(-t * 2.6) * Math.min(1, t / .015); } }
    const conv = ctx.createConvolver(); conv.buffer = ir; wet = ctx.createGain(); wet.gain.value = .55; wet.connect(conv).connect(filter('lowpass', 2400)).connect(out);
    // the room itself: a low hush, and a little air up in the roof
    const hush = mix.hush = ctx.createGain(); hush.gain.value = .018; loop(brown).connect(filter('lowpass', 240)).connect(hush).connect(out);
    const air = mix.air = ctx.createGain(); air.gain.value = .0024; loop(white).connect(filter('bandpass', 5200, .4)).connect(air).connect(out);
    // the fire: a slow, breathing roar under the crackle
    fireP = spot(fire.x, fire.y, fire.z, 2.2, 1.15); const roar = mix.roar = ctx.createGain(); roar.gain.value = .1; loop(brown).connect(filter('lowpass', 600)).connect(roar).connect(fireP);
    const lfo = ctx.createOscillator(), depth = ctx.createGain(); lfo.frequency.value = .21; depth.gain.value = .035; lfo.connect(depth).connect(roar.gain); lfo.start();
    const hiss = mix.hiss = ctx.createGain(); hiss.gain.value = .0024; loop(white).connect(filter('bandpass', 1900, .6)).connect(hiss).connect(fireP);
    clockP = spot(clock.x, clock.y, clock.z, 1.4, 1.3); feetP = spot(0, 0, 0, 1.6, 1);
    document.addEventListener('visibilitychange', () => { if (!given) { if (document.hidden) ctx.suspend(); else if (on) ctx.resume(); } });
  }
  // one crack of the fire; now and then a bigger pop with some weight to it
  const crack = (t) => { const big = Math.random() < .12, g = (big ? .64 : .24) * (.4 + Math.random() * .6) * crackG; burst(t, 1700 + Math.random() * 4300, 1.4 + Math.random() * 3, .006 + Math.random() * (big ? .045 : .016), g, fireP); if (big) burst(t, 260 + Math.random() * 260, 1, .06, .28, fireP); };

  return {
    get on() { return on; },
    // must be called from a click or key press the first time, or the browser keeps it silent
    enable(v) {
      on = v; if (v && !ctx) build(); if (!ctx) return; const t = ctx.currentTime;
      if (v) { if (!given) ctx.resume(); out.gain.cancelScheduledValues(t); out.gain.setTargetAtTime(.9, t, .5); }
      else { out.gain.cancelScheduledValues(t); out.gain.setTargetAtTime(0, t, .12); if (!given) setTimeout(() => { if (!on) ctx.suspend(); }, 900); }
    },
    // every frame: the ears go where the camera is, the footsteps where you are, and the fire is kept crackling a moment ahead
    frame(camera, feet, ahead = .15) {
      if (!ctx || !on) return; const L = ctx.listener, e = camera.matrixWorld.elements, p = { x: e[12], y: e[13], z: e[14] }, f = { x: -e[8], y: -e[9], z: -e[10] }, u = { x: e[4], y: e[5], z: e[6] };
      if (L.positionX) { L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z; L.forwardX.value = f.x; L.forwardY.value = f.y; L.forwardZ.value = f.z; L.upX.value = u.x; L.upY.value = u.y; L.upZ.value = u.z; }
      else { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z); }
      place(feetP, feet.x, feet.y + .05, feet.z);
      const now = ctx.currentTime; if (next < now) next = now; while (next < now + ahead) { crack(next); next += -Math.log(1 - Math.random()) / 6 * (Math.random() < .18 ? .2 : 1); }
    },
    // a footfall: soft soles on tile, a hollow board on the gallery, a wooden tread that makes the iron stair ring
    cane(at = 0) { if (!ctx || !on) return; const t = (at || ctx.currentTime) + .004, v = .9 + Math.random() * .2; burst(t, 2300 * v, 2.2, .025, .05 * v, feetP); tone(t, 420 * v, .045, .07, feetP); tone(t, 980 * v, .3, .012, feetP, .97); },
    step(kind, at = 0) {
      if (!ctx || !on) return; const t = (at || ctx.currentTime) + .005, v = .88 + Math.random() * .24;
      if (kind === 'tile') { burst(t, 1500 * v, .8, .045, .09 * v, feetP); burst(t, 300 * v, 1.1, .07, .24, feetP); tone(t, 100 * v, .05, .15, feetP); }
      else if (kind === 'wood') { burst(t, 900 * v, 1.3, .06, .075, feetP); tone(t, 150 * v, .12, .14, feetP); }
      else { burst(t, 1100 * v, 1.2, .05, .1, feetP); tone(t, 185 * v, .1, .16, feetP); tone(t, 1320 + Math.random() * 260, .55, .016, feetP, .98); tone(t, 2140 + Math.random() * 300, .3, .008, feetP, .98); }
    },
    // a page turning: a run of tiny dry rustles that swell and fade
    rustle(x, y, z, loud = 1) {
      if (!ctx || !on) return; const p = spot(x, y, z, 1.2, 1.2), t0 = ctx.currentTime + .02;
      for (let i = 0; i < 9; i++) { const k = i / 8, t = t0 + k * .34 + Math.random() * .03; burst(t, 2600 + Math.random() * 2600, .8, .03 + Math.random() * .05, .56 * loud * Math.sin(.15 + k * 2.9), p); }
      setTimeout(() => p.disconnect(), 1500);
    },
    // the clock on the chimney: tick, tock
    tick(odd) { if (!ctx || !on) return; const t = ctx.currentTime + .01; burst(t, odd ? 3300 : 3800, 7, .02, .055, clockP); tone(t, odd ? 2300 : 2600, .03, .01, clockP); },
    // settling into a leather armchair
    thump(x, y, z, delay = 0) { if (!ctx || !on) return; const p = spot(x, y, z, 1.4, 1), t = ctx.currentTime + delay; burst(t, 170, .7, .22, .6, p, 'lowpass'); burst(t + .03, 700, 2, .18, .06, p); setTimeout(() => p.disconnect(), 2000 + delay * 1000); },
    get ctx() { return ctx; }, mix, set crackle(v) { crackG = v; }, // for measuring levels
  };
}
