// Rowan's effects: the light, dust and sound around the Lantern-Warden's transformation and flight. An original design;
// warm palette only (verdigris bronze, amber, parchment, forest green).
//
//   import { createRowanFX } from './rowan-fx.js';
//   const fx = createRowanFX({ scene, camera, renderer, listener, quality, snd, reduce });
//
//   options   scene, camera, renderer (required)
//             quality   'high' (default) | 'low': low has fewer motes and no point light (emissive floor glow only)
//             reduce    prefers-reduced-motion (default: read from matchMedia): no particles, only a brief glow
//             snd       the page's sound module (library.js makeSound; default window.__lib.snd). Audio follows its
//                       mute gate (snd.on) exactly like play/sfx.js, and uses its AudioContext and listener
//             listener  optional THREE.AudioListener: if given, sounds go into it (its context) instead; still gated
//   fx.ready             (addition) a Promise: the room's materials compiled with the lantern light added. Create the fx
//                       while loading and await this before play, or the first frame after creation recompiles every material
//   fx.transform(t01, pos, lantern?)  call every frame of the transformation with progress 0..1 and his feet position
//                       (Vector3-like). lantern: world position of the staff's lantern (default pos + 1.9 m up).
//                       Starting again from 0 restarts it. Swell at the start, chimes as the armour forms (.3-.65), the
//                       staff tone at .8; the peak (.7) sends window 'rowan:spectacle' { x, y, z, strength: 1 } and turns
//                       the heads of nearby people through library-people.js's glance hook (person.glance.st)
//   fx.flight(state)    every flying frame: { pos, vel?: {x,y,z} | speed?: m/s, height?: m above the floor below,
//                       turn?: rad/s (yaw rate), lantern?: Vector3, active?: true }. Wind rises with speed; a sharp turn
//                       rustles the cloak; low and fast over the floor kicks a ground-dust ring; a close fast pass sends
//                       'rowan:spectacle' with strength .3-.8. flight({ active: false }) ends the flight (wind fades).
//   fx.land(pos)        the feet touch: a dust ring, a soft thump, a brief glow
//   fx.update(dt)       every frame (seconds)
//   fx.lantern(k)       the lantern's steady level 0..1 (0 when he turns back into the traveller); eases there
//   fx.dispose()        removes everything it added (meshes, geometry, materials, textures, light, audio nodes)
//   fx.info             counters for tests: { motes, alive, light, quality, reduce, wind }
import * as THREE from 'three';

const AMBER = new THREE.Color('#ffb25e'), PARCH = new THREE.Color('#f3dcae'), BRONZE = new THREE.Color('#7fa58c');
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v), ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const DUST_VS = `
attribute vec3 vel; attribute vec4 meta; /* birth, life, drag, size */ attribute vec3 tint;
uniform float uTime, uPx; varying float vA; varying vec3 vC;
void main() {
  float age = uTime - meta.x, life = meta.y, k = meta.z; vA = 0.0; vC = tint;
  if (age < 0.0 || age > life) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float s = k > 0.0 ? (1.0 - exp(-k * age)) / k : age;               /* travel with drag */
  vec3 p = position + vel * s;
  p.x += sin(age * 2.3 + position.z * 7.0) * 0.04 * age; p.z += cos(age * 1.9 + position.x * 7.0) * 0.04 * age; /* a little drift */
  float u = age / life; vA = smoothstep(0.0, 0.12, u) * (1.0 - smoothstep(0.55, 1.0, u));
  vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
  gl_PointSize = meta.w * uPx / max(0.3, -mv.z);
}`;
const DUST_FS = `
varying float vA; varying vec3 vC; uniform float uOpacity;
void main() { vec2 d = gl_PointCoord - 0.5; float r = dot(d, d) * 4.0; if (r > 1.0) discard; gl_FragColor = vec4(vC, vA * uOpacity * (1.0 - r)); }`;
const DISC_VS = `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SHADOW_FS = `varying vec2 vUv; uniform float uSoft, uOpacity;
void main() { float r = length(vUv - 0.5) * 2.0; float a = 1.0 - smoothstep(1.0 - uSoft, 1.0, r); gl_FragColor = vec4(0.06, 0.04, 0.03, a * uOpacity); }`;
const GLOW_FS = `varying vec2 vUv; uniform vec3 uColor; uniform float uOpacity;
void main() { float r = length(vUv - 0.5) * 2.0; float a = pow(max(0.0, 1.0 - r), 2.2); gl_FragColor = vec4(uColor * a * uOpacity, 1.0); }`;

export function createRowanFX({ scene, camera, renderer, listener = null, quality = 'high', snd = null, reduce = null } = {}) {
  const low = quality === 'low', RM = reduce ?? (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const N = RM ? 0 : low ? 160 : 520, root = new THREE.Group(); root.name = 'rowan-fx'; scene.add(root);
  let time = 0, disposed = false;

  /* ---------- dust: one Points cloud, a ring buffer of motes, reused ---------- */
  let dust = null, geo = null, mat = null, next = 0, aliveUntil = 0;
  if (N) {
    geo = new THREE.BufferGeometry();
    const P = new Float32Array(N * 3), Vv = new Float32Array(N * 3), M = new Float32Array(N * 4), C = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) M[i * 4] = -1e6; // all dead
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('vel', new THREE.BufferAttribute(Vv, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('meta', new THREE.BufferAttribute(M, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('tint', new THREE.BufferAttribute(C, 3).setUsage(THREE.DynamicDrawUsage));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    mat = new THREE.ShaderMaterial({ vertexShader: DUST_VS, fragmentShader: DUST_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uPx: { value: 300 }, uOpacity: { value: low ? .5 : .4 } } });
    dust = new THREE.Points(geo, mat); dust.frustumCulled = false; dust.renderOrder = 3; root.add(dust);
  }
  const _c = new THREE.Color(), _sz = new THREE.Vector2();
  function emit(n, x, y, z, mode) { // mode 'rise' (transformation) | 'ring' (landing, low pass)
    if (!dust) return; const P = geo.attributes.position.array, Vv = geo.attributes.vel.array, M = geo.attributes.meta.array, C = geo.attributes.tint.array;
    for (let j = 0; j < n; j++) {
      const i = next; next = (next + 1) % N; const a = Math.random() * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      if (mode === 'rise') { const r = .25 + Math.random() * .95; P[i * 3] = x + ca * r; P[i * 3 + 1] = y + .02 + Math.random() * .1; P[i * 3 + 2] = z + sa * r;
        const up = .35 + Math.random() * .7, sw = .25; Vv[i * 3] = ca * .08 - sa * sw; Vv[i * 3 + 1] = up; Vv[i * 3 + 2] = sa * .08 + ca * sw;
        M[i * 4] = time + Math.random() * .05; M[i * 4 + 1] = 1.8 + Math.random() * 1.4; M[i * 4 + 2] = .15; M[i * 4 + 3] = .016 + Math.random() * .018; }
      else { const r = .15 + Math.random() * .3, sp = 1.1 + Math.random() * 1.1; P[i * 3] = x + ca * r; P[i * 3 + 1] = y + .03; P[i * 3 + 2] = z + sa * r;
        Vv[i * 3] = ca * sp; Vv[i * 3 + 1] = .08 + Math.random() * .22; Vv[i * 3 + 2] = sa * sp;
        M[i * 4] = time; M[i * 4 + 1] = .9 + Math.random() * .7; M[i * 4 + 2] = 2.6; M[i * 4 + 3] = .018 + Math.random() * .02; }
      const k = Math.random(); _c.copy(PARCH).lerp(k < .75 ? AMBER : BRONZE, k < .75 ? .45 + k * .6 : .5).multiplyScalar(.45 + Math.random() * .3);
      C[i * 3] = _c.r; C[i * 3 + 1] = _c.g; C[i * 3 + 2] = _c.b; aliveUntil = Math.max(aliveUntil, M[i * 4] + M[i * 4 + 1]);
    }
    for (const k of ['position', 'vel', 'meta', 'tint']) geo.attributes[k].needsUpdate = true;
  }

  /* ---------- light: the lantern, a floor glow, a blob shadow ---------- */
  const LMAX = 4.0; /* a desk lamp is 4.2 over 7 m; the lantern reaches 4.2 m */ let light = null;
  if (!low) { light = new THREE.PointLight(AMBER, 0, 4.2, 1.8); light.castShadow = false; light.name = 'rowan-lantern'; root.add(light); } // added once, at intensity 0: no shader recompiles mid-effect
  // a new light changes every lit material's program: compile them now, in parallel where the browser can (await fx.ready
  // while loading, before the visitor can move), instead of as a hitch on the first frame of the transformation
  const compiled = Promise.resolve().then(() => renderer.compileAsync ? renderer.compileAsync(scene, camera) : renderer.compile(scene, camera)).catch(() => {});
  const disc = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const glowM = new THREE.ShaderMaterial({ vertexShader: DISC_VS, fragmentShader: GLOW_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2,
    uniforms: { uColor: { value: AMBER.clone().lerp(PARCH, .2) }, uOpacity: { value: 0 } } });
  const shadowM = new THREE.ShaderMaterial({ vertexShader: DISC_VS, fragmentShader: SHADOW_FS, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
    uniforms: { uSoft: { value: .5 }, uOpacity: { value: 0 } } });
  const glow = new THREE.Mesh(disc, glowM), shadow = new THREE.Mesh(disc, shadowM); glow.renderOrder = 2; shadow.renderOrder = 1; glow.visible = shadow.visible = false; root.add(shadow, glow);

  /* ---------- sound: synthesised, gated like play/sfx.js ---------- */
  const S = () => snd || (typeof window !== 'undefined' && window.__lib && window.__lib.snd) || null;
  const pref = () => { try { return localStorage.getItem('essays-sound') === '1'; } catch { return false; } };
  let white = null, bus = null, actx = null, wind = null, windIdle = 0;
  function ready() {
    const s = S(); const on = s ? s.on : pref(); if (!on) return null;
    const c = listener ? listener.context : s && s.ctx; if (!c || c.state === 'closed') return null;
    if (c !== actx) { actx = c; white = null; bus = null; wind = null; }
    if (!white) { const n = c.sampleRate * 3; white = c.createBuffer(1, n, c.sampleRate); const d = white.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      const X = Math.floor(c.sampleRate * .25); for (let i = 0; i < X; i++) { const k = i / X; d[n - X + i] = d[n - X + i] * Math.sqrt(1 - k) + d[i] * Math.sqrt(k); } // equal-power crossfade: no loop seam
      bus = c.createGain(); bus.gain.value = .85; bus.connect(listener ? listener.getInput() : c.destination); }
    return c;
  }
  const temp = new Set(); // nodes that outlive a call, so dispose() can stop them
  function at(c, p, ref = 1.4) { const pn = c.createPanner(); pn.panningModel = 'HRTF'; pn.distanceModel = 'inverse'; pn.refDistance = ref; pn.rolloffFactor = 1.1; pn.maxDistance = 50;
    if (pn.positionX) { pn.positionX.value = p.x; pn.positionY.value = p.y; pn.positionZ.value = p.z; } else pn.setPosition(p.x, p.y, p.z); pn.connect(bus); temp.add(pn); setTimeout(() => { pn.disconnect(); temp.delete(pn); }, 7000); return pn; }
  function osc(c, dest, t, f, dur, g, { type = 'sine', fall = 1, attack = .004 } = {}) { const o = c.createOscillator(), e = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (fall !== 1) o.frequency.exponentialRampToValueAtTime(f * fall, t + dur);
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + attack); e.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(e).connect(dest); o.start(t); o.stop(t + dur + .05); }
  function noise(c, dest, t, f, q, dur, g, type = 'bandpass') { const s = c.createBufferSource(), b = c.createBiquadFilter(), e = c.createGain(); s.buffer = white; b.type = type; b.frequency.value = f; b.Q.value = q;
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + Math.min(.01, dur / 3)); e.gain.exponentialRampToValueAtTime(.0001, t + dur); s.connect(b).connect(e).connect(dest); s.start(t, Math.random() * 2, dur + .05); }
  const sfx = {
    swell(p) { const c = ready(); if (!c) return; const d = at(c, p, 2), t = c.currentTime + .02, dur = 2.6, lp = c.createBiquadFilter(), e = c.createGain();
      lp.type = 'lowpass'; lp.Q.value = 6; lp.frequency.setValueAtTime(160, t); lp.frequency.exponentialRampToValueAtTime(820, t + dur * .7); lp.frequency.exponentialRampToValueAtTime(300, t + dur);
      e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(.11, t + dur * .65); e.gain.exponentialRampToValueAtTime(.0001, t + dur); lp.connect(e).connect(d);
      for (const [f, ty] of [[55, 'triangle'], [55.4, 'sawtooth'], [82.5, 'sine'], [110.2, 'sine']]) { const o = c.createOscillator(), g = c.createGain(); o.type = ty; o.frequency.value = f; g.gain.value = ty === 'sawtooth' ? .25 : .5; o.connect(g).connect(lp); o.start(t); o.stop(t + dur + .1); }
      noise(c, d, t, 260, .8, dur, .05, 'lowpass'); },
    chime(p, k = 0) { const c = ready(); if (!c) return; const d = at(c, p, 1.2), t = c.currentTime + .01, f = [1318, 1568, 1760, 2093][k % 4] * (1 + (Math.random() - .5) * .006);
      for (const [m, g] of [[1, .016], [2.76, .006], [5.4, .003]]) osc(c, d, t, f * m, 1.4 / Math.sqrt(m), g, { attack: .002 }); noise(c, d, t, 6000, 3, .02, .01); },
    staff(p) { const c = ready(); if (!c) return; const d = at(c, p, 1.4), t = c.currentTime + .01;
      for (const [f, g, dur] of [[1760, .02, 2.2], [2637, .011, 1.8], [3520, .006, 1.3], [1764, .012, 2.4]]) osc(c, d, t, f, dur, g, { attack: .01 }); }, /* 1760 against 1764: a slow 4 Hz shimmer */
    thump(p, hard = 1) { const c = ready(); if (!c) return; const d = at(c, p, 1.3), t = c.currentTime + .005; noise(c, d, t, 170, .7, .26, .32 * hard, 'lowpass'); osc(c, d, t, 72, .28, .09 * hard, { fall: .6 }); noise(c, d, t + .02, 900, 1.5, .2, .025 * hard); },
    rustle(p, k = 1) { const c = ready(); if (!c) return; const d = at(c, p, 1), t = c.currentTime + .005; for (let i = 0; i < 6; i++) noise(c, d, t + i * .04 + Math.random() * .02, 1800 + Math.random() * 1800, 1.1, .05 + Math.random() * .06, .035 * k * Math.sin(.4 + i / 5 * 2.4)); },
  };
  function windTo(p, speed, on) { // the bed: two decorrelated copies of a seam-free noise loop, bandpassed and pitched by speed
    const c = on ? ready() : actx;
    if (!c) { if (wind) windStop(); return; }
    if (!wind && on) { const pn = c.createPanner(); pn.panningModel = 'equalpower'; pn.refDistance = 2; pn.rolloffFactor = .6; pn.connect(bus); const g = c.createGain(); g.gain.value = 0; const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = .7; bp.frequency.value = 500;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1600; const srcs = [0, 1].map((i) => { const s = c.createBufferSource(); s.buffer = white; s.loop = true; s.playbackRate.value = i ? .83 : 1; s.connect(bp); s.start(c.currentTime, Math.random() * 2.5); return s; });
      bp.connect(lp).connect(g).connect(pn); wind = { pn, g, bp, lp, srcs }; }
    if (!wind) return; const t = c.currentTime, v = clamp(speed / 6.5);
    const s = S(); const muted = s ? !s.on : !pref();
    wind.g.gain.setTargetAtTime(muted || !on ? 0 : .07 * Math.pow(v, 1.4) + (v > .02 ? .004 : 0), t, .25); wind.bp.frequency.setTargetAtTime(380 + 1100 * v, t, .3); wind.lp.frequency.setTargetAtTime(1200 + 2400 * v, t, .3);
    if (p) { const q = wind.pn; if (q.positionX) { q.positionX.setTargetAtTime(p.x, t, .05); q.positionY.setTargetAtTime(p.y + 1, t, .05); q.positionZ.setTargetAtTime(p.z, t, .05); } else q.setPosition(p.x, p.y + 1, p.z); }
  }
  function windStop() { if (!wind) return; for (const s of wind.srcs) { try { s.stop(); } catch { /* */ } s.disconnect(); } wind.g.disconnect(); wind.pn.disconnect(); wind.bp.disconnect(); wind.lp.disconnect(); wind = null; }

  /* ---------- state ---------- */
  const tr = { t: -1, chimes: 0, staff: false, peak: false, pos: new THREE.Vector3() }, fl = { on: false, pos: new THREE.Vector3(), h: 0, speed: 0, lastRustle: -9, lastRing: -9, lastSpect: -9, floor: 0 };
  const lant = new THREE.Vector3(), feet = new THREE.Vector3(); let lightK = 0, lightWant = 0, flash = 0, glowH = 0, shadowOn = 0, emitAcc = 0;
  // seen by the people in the room: the event for anyone listening, and the existing glance hook in library-people.js
  // (person.glance.st: want / target / targetAt, the same one the librarian uses to look at a desk) for those close by
  const glances = new Map();
  const spectacle = (p, strength) => {
    if (typeof window === 'undefined') return; const x = +p.x.toFixed(2), y = +(p.y + 1.5).toFixed(2), z = +p.z.toFixed(2);
    window.dispatchEvent(new CustomEvent('rowan:spectacle', { detail: { x, y, z, strength: +strength.toFixed(2) } }));
    const P = window.__people && window.__people.people; if (!P || RM) return; const now = performance.now(), R = 5 + 7 * strength;
    P.forEach((q, i) => { const st = q.glance && q.glance.st; if (!st || st.attend || q.attending || q.culled) return; const d = Math.hypot(q.pos.x - x, q.pos.z - z);
      if (d > R || Math.random() > .6 + .4 * strength - .3 * d / R) return; const start = now + 150 + (i % 6) * 90 + d * 40; glances.set(q, { start, until: start + 1500 + 1300 * strength, x, y, z }); });
  };
  function glanceFrame() { if (!glances.size) return; const now = performance.now();
    for (const [q, g] of glances) { const st = q.glance.st; if (now < g.start) continue; if (now < g.until && !st.attend) { st.target.set(g.x, g.y, g.z); st.targetAt = now; st.want = 1; } else { st.want = 0; glances.delete(q); } } }

  function transform(t01, pos, lantern) {
    if (disposed) return; const t = clamp(t01); feet.copy(pos); tr.pos.copy(pos);
    if (tr.t < 0 || t < tr.t - .05) { tr.chimes = 0; tr.staff = false; tr.peak = false; if (t < .2) sfx.swell(pos); }
    // dust: a bell around the middle of the transformation
    if (!RM) { const rate = (low ? 70 : 220) * Math.sin(Math.PI * clamp(t / .85)); emitAcc += rate * Math.max(0, t - Math.max(0, tr.t)) * 2.6; const n = Math.floor(emitAcc); if (n > 0) { emitAcc -= n; emit(Math.min(n, 40), pos.x, pos.y, pos.z, 'rise'); } }
    for (const [k, at] of [[1, .3], [2, .42], [3, .54], [4, .65]]) if (tr.chimes < k && t >= at) { tr.chimes = k; sfx.chime(lantern || pos, k - 1); }
    if (!tr.staff && t >= .8) { tr.staff = true; sfx.staff(lantern || { x: pos.x, y: pos.y + 1.9, z: pos.z }); }
    if (!tr.peak && t >= .7) { tr.peak = true; flash = 1; spectacle(pos, 1); }
    lant.copy(lantern || pos); if (!lantern) lant.y += 1.9;
    lightWant = RM ? 0 : ss(.45, .9, t) * .75; glowH = 0; shadowOn = 1; fl.floor = pos.y;
    tr.t = t; if (t >= 1) tr.t = 1;
  }

  function flight(st = {}) {
    if (disposed) return; if (st.active === false) { fl.on = false; lightWant = 0; windTo(null, 0, false); return; }
    const p = st.pos || fl.pos; fl.on = true; fl.pos.copy(p); feet.copy(p);
    const v = st.vel, speed = st.speed ?? (v ? Math.hypot(v.x, v.y || 0, v.z) : 0), h = Math.max(0, st.height ?? p.y - (st.floorY ?? 0));
    fl.speed = speed; fl.h = h; fl.floor = p.y - h;
    if (st.lantern) lant.copy(st.lantern); else lant.set(p.x, p.y + 1.9, p.z);
    lightWant = .55 + .2 * clamp(speed / 6.5); glowH = h; shadowOn = 1;
    windTo(p, speed, true);
    const turn = Math.abs(st.turn || 0); if (turn > 1.6 && speed > 1.5 && time - fl.lastRustle > .7) { fl.lastRustle = time; sfx.rustle(p, clamp(turn / 3, .4, 1)); }
    if (!RM && h < 1.3 && speed > 2.2 && time - fl.lastRing > .22) { fl.lastRing = time; emit(low ? 3 : 8, p.x, fl.floor, p.z, 'ring'); }
    if (h < 3.2 && speed > 3.2 && time - fl.lastSpect > 4) { fl.lastSpect = time; spectacle(p, clamp(.3 + .5 * (speed - 3.2) / 3.3 * (1 - h / 3.2), .3, .8)); }
  }

  function land(pos) {
    if (disposed) return; feet.copy(pos); fl.on = false; fl.h = 0; fl.floor = pos.y; glowH = 0; flash = Math.max(flash, .5);
    if (!RM) emit(low ? 28 : 90, pos.x, pos.y, pos.z, 'ring'); sfx.thump(pos, 1); windTo(null, 0, false); lightWant = Math.min(lightWant, .55);
  }

  function update(dt) {
    if (disposed) return; dt = Math.min(.1, Math.max(0, dt)); time += dt; glanceFrame();
    if (wind) { const s = S(); if (!fl.on || (s ? !s.on : !pref())) { windIdle += dt; if (windIdle > .7) windStop(); } else windIdle = 0; } /* the bed fades (setTarget .25 s), then its nodes go */
    if (dust) { mat.uniforms.uTime.value = time; mat.uniforms.uPx.value = renderer.getSize(_sz).y * .5 * renderer.getPixelRatio() / Math.tan((camera.fov || 50) * Math.PI / 360); dust.visible = time < aliveUntil + .1; }
    flash = Math.max(0, flash - dt * (RM ? 1.6 : 1.1));
    const want = clamp(lightWant + flash * .35); lightK += (want - lightK) * (1 - Math.exp(-dt * 4));
    if (light) { light.position.copy(lant); light.intensity = LMAX * lightK * (1 - .04 + .04 * Math.sin(time * 9.1) * Math.sin(time * 3.7)); }
    // glow and shadow sit on the floor below him; both fade with altitude
    const h = fl.on ? fl.h : glowH, fade = 1 - ss(.2, 6, h);
    glow.position.set(feet.x, fl.floor + .035, feet.z); shadow.position.set(feet.x, fl.floor + .03, feet.z); /* above the room's own floor decals */
    glowM.uniforms.uOpacity.value = (low ? .75 : .55) * (lightK + flash * .5) * fade; glow.scale.setScalar(2.4 + h * .25); glow.visible = glowM.uniforms.uOpacity.value > .004;
    const sk = shadowOn * (1 - ss(.5, 9, h)); shadowM.uniforms.uOpacity.value = .42 * sk * (h > .05 ? 1 : .0); shadowM.uniforms.uSoft.value = .45 + .5 * ss(0, 5, h); shadow.scale.setScalar(Math.max(.45, 1.05 - h * .07)); shadow.visible = shadowM.uniforms.uOpacity.value > .004;
    if (!fl.on && tr.t >= 1) { tr.t = 1; }
  }

  function dispose() {
    if (disposed) return; disposed = true; for (const [q] of glances) q.glance.st.want = 0; glances.clear(); windStop(); for (const n of temp) { try { n.disconnect(); } catch { /* */ } } temp.clear(); if (bus) { bus.disconnect(); bus = null; } white = null;
    scene.remove(root); if (geo) geo.dispose(); if (mat) mat.dispose(); disc.dispose(); glowM.dispose(); shadowM.dispose(); if (light) light.dispose?.();
    root.clear();
  }

  return {
    transform, flight, land, update, dispose, ready: compiled,
    lantern(k) { lightWant = RM ? 0 : clamp(k); if (!k) glowH = 0; }, /* set the lantern's steady level (0 off, 1 full): e.g. 0 when he turns back */
    get info() { let alive = 0; if (geo) { const M = geo.attributes.meta.array; for (let i = 0; i < N; i++) { const a = time - M[i * 4]; if (a >= 0 && a <= M[i * 4 + 1]) alive++; } }
      return { motes: N, alive, glancing: glances.size, light: light ? +light.intensity.toFixed(3) : null, quality: low ? 'low' : 'high', reduce: !!RM, wind: !!wind, glow: +glowM.uniforms.uOpacity.value.toFixed(3), shadow: +shadowM.uniforms.uOpacity.value.toFixed(3) }; },
  };
}
