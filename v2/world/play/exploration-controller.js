// First person for the living library: where the eyes are, how they turn, how the keys and thumbs steer.
// Movement itself (speed easing, collision, stairs, tapped paths, chairs) stays in library.js; this only decides the
// direction asked for and places the camera at eye height.
//
// Touch (every character: first person, Reader, Owl, later Rowan):
//  - left thumb: a floating analogue stick. It is born where the thumb lands in the lower-left zone, reads 360°, has a
//    dead zone (prefs.dead) and a soft response curve (a slight push walks slowly); past the outer ring it runs/boosts.
//    It recentres on release. In first person it feeds input(); for the Reader/Owl library.js can read stick() (analogue,
//    see the coordinator patch); until it does, the stick presses the arrow keys in ctx.keys (8 directions).
//  - right side: library.js's canvas drag turns the view (one finger); two fingers on the room pinch-zoom (zoom getter:
//    first person narrows the field of view, the follow camera can read ctrl.zoom for its distance).
//  - action buttons near the right thumb, shown only when they apply. Rowan walking: Transform (always) and Interact
//    (play-ui's .play-act, when something is in reach). Rowan flying: Rise, Descend, Boost and Land. They dispatch
//    window 'rowan:fly' { up, down, boost, land } (booleans, sent on every change); Transform dispatches 'rowan:transform'.
//    Add more with addAction({ cls, label, svg, show: () => bool, hold: (on) => {} }).
//
// Keys while flying (rowan-mode.js): W A S D fly, Space or Shift boost, E up, Q or C down, T land. No beam and no time
// reversal (removed 2026-12-25).
//  - C also descends (as Q does in rowan-mode.js). Ctrl is deliberately not a descend key: Ctrl+W closes the tab,
//    Ctrl+D bookmarks, Ctrl+S saves, and browsers do not let a page stop Ctrl+W.
//  - everything lets go on pointercancel, lostpointercapture, blur, hidden tab, dialogue, reading and the lever.
const EYE = 1.65, SEAT_EYE = 1.12, WALK = 1.55, RUN = 3.4, TURN = 1.9; // metres, m/s, rad/s

const SVG = {
  run: '<svg viewBox="0 0 24 24"><path d="M5 6.5 10.5 12 5 17.5M12.5 6.5 18 12l-5.5 5.5"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M6 12.5l6-6 6 6M6 18.5l6-6 6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M6 5.5l6 6 6-6M6 11.5l6 6 6-6"/></svg>',
  boost: '<svg viewBox="0 0 24 24"><path d="M13 3 6 13.5h5L10 21l8-11h-5z"/></svg>',
  land: '<svg viewBox="0 0 24 24"><path d="M12 3.5v9M8.5 9 12 12.5 15.5 9"/><path d="M4 16.5h16M7 20h10"/></svg>',
  transform: '<svg viewBox="0 0 24 24"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/><circle cx="12" cy="12" r="2.2"/></svg>',
  fire: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/></svg>',
  reverse: '<svg viewBox="0 0 24 24"><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4 3.8v4.4h4.4"/><path d="M12 8v4.3l2.8 1.8"/></svg>',
};

export function makeController(ctx, state, ui) {
  const { THREE, camera, reduce } = ctx, raw = new Set(), touch = matchMedia('(pointer: coarse)').matches;
  let pitch = 0, bob = 0, sitEase = 0, locked = false, runHeld = false;
  const joy = { x: 0, y: 0, id: null, mag: 0, run: false, ox: 0, oy: 0 }, dir = new THREE.Vector3(), eye = new THREE.Vector3(), tgt = new THREE.Vector3();
  const sens = () => (state.prefs.sens || 1);
  const room = document.getElementById('room'), body = document.body;
  if (touch) body.classList.add('play-touch');

  // keys are tracked here by their real names, so A/D can strafe while the arrows turn
  const MOVE = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);
  function key(e, down) { if (!MOVE.has(e.code)) return; if (down) raw.add(e.code); else raw.delete(e.code); }

  // [strafe, forward], each -1..1, or analog from the thumb stick
  function input(dt, busy) {
    if (busy) return [0, 0];
    const k = (c) => raw.has(c) ? 1 : 0;
    const turn = k('ArrowLeft') - k('ArrowRight'); if (turn) ctx.yaw += turn * TURN * sens() * dt;
    let x = k('KeyD') - k('KeyA') + joy.x, y = k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown') + joy.y;
    const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; } return [x, y];
  }
  const running = () => raw.has('ShiftLeft') || raw.has('ShiftRight') || ctx.keys.has('Space') || runHeld || joy.run;
  const speed = (mag) => Math.min(1, mag) * (running() ? RUN : WALK);

  // drag: the view follows the finger (grab), like a photo you pull around; pointer lock: the view follows the mouse.
  // On touch the turn is eased over a few frames (smooth yaw and pitch); the mouse stays direct.
  let lookX = 0, lookY = 0;
  function drag(dx, dy) { const k = (touch ? .0058 : .0042) * sens(); if (touch) { lookX += dx * k; lookY += dy * k; return; } ctx.yaw += dx * k; pitch = Math.max(-1.35, Math.min(1.35, pitch + dy * k)); }
  addEventListener('mousemove', (e) => { if (!locked || !ctx.FP) return; const k = .0021 * sens(); ctx.yaw -= e.movementX * k; pitch = Math.max(-1.35, Math.min(1.35, pitch - e.movementY * k)); });
  document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === room; ui.lockChanged(locked); });
  const lock = () => { if (ctx.FP) room.requestPointerLock?.(); };
  const unlock = () => { if (locked) document.exitPointerLock?.(); };

  /* ---------- touch: the floating stick ---------- */
  const zone = document.createElement('div'); zone.id = 'joyZone'; zone.setAttribute('aria-hidden', 'true');
  const stick = document.createElement('div'); stick.id = 'joy'; stick.innerHTML = '<span></span>'; stick.hidden = true; stick.setAttribute('aria-hidden', 'true');
  if (touch) document.body.append(zone, stick);
  const knob = stick.firstChild, R = 46, RUN_AT = 1.12, FOLLOW = 1.55; // px: knob travel; beyond RUN_AT×R runs; the origin trails the thumb past FOLLOW×R
  const curve = (c) => { const dz = Math.min(.4, Math.max(0, state.prefs.dead ?? .12)); if (c <= dz) return 0; const u = (c - dz) / (1 - dz); return Math.min(1, .18 + .82 * Math.pow(u, 1.5)); }; // .18: the first step past the dead zone is a slow walk, not nothing
  function stickAt(cx, cy) { stick.style.left = cx + 'px'; stick.style.top = cy + 'px'; stick.style.bottom = 'auto'; }
  zone.addEventListener('pointerdown', (e) => {
    if (joy.id !== null || off) return; e.preventDefault(); e.stopPropagation();
    try { zone.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    joy.id = e.pointerId; joy.ox = e.clientX; joy.oy = e.clientY; joy.t0 = performance.now(); joy.far = 0; stick.classList.add('on'); stickAt(joy.ox, joy.oy); knob.style.transform = '';
  });
  // a quick, still tap in the stick's zone is still a tap on the room (walk there, use the thing): hand it to library.js
  function tapRoom(x, y) {
    synth = true; room.setPointerCapture = () => {}; // the synthetic pointer has no capture to take
    try { for (const type of ['pointerdown', 'pointerup']) room.dispatchEvent(new PointerEvent(type, { pointerId: 9999, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true, cancelable: true })); }
    finally { delete room.setPointerCapture; synth = false; }
  }
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joy.id) return; e.preventDefault();
    let dx = e.clientX - joy.ox, dy = e.clientY - joy.oy, m = Math.hypot(dx, dy); joy.far = Math.max(joy.far, m);
    if (m > FOLLOW * R) { const k = (m - FOLLOW * R) / m; joy.ox += dx * k; joy.oy += dy * k; stickAt(joy.ox, joy.oy); dx = e.clientX - joy.ox; dy = e.clientY - joy.oy; m = Math.hypot(dx, dy); }
    const c = Math.min(1, m / R), ux = m ? dx / m : 0, uy = m ? dy / m : 0, mag = curve(c);
    joy.mag = mag; joy.x = ux * mag; joy.y = -uy * mag;
    joy.run = joy.run ? m > R * (RUN_AT - .08) : m > R * RUN_AT; stick.classList.toggle('run', joy.run);
    knob.style.transform = `translate(${ux * c * R}px,${uy * c * R}px)`;
    if (mag > 0) { if (ctx.path) ctx.cancel(); if (ctx.sit && !ctx.sit.out) ctx.standUp?.(); ui.moved(); }
    keysFromStick();
  });
  function releaseStick() { joy.id = null; joy.x = joy.y = joy.mag = 0; joy.run = false; knob.style.transform = ''; stick.classList.remove('on', 'run'); stick.style.left = stick.style.top = stick.style.bottom = ''; keysFromStick(); }
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(t, (e) => { if (e.pointerId !== joy.id) return; const tap = t === 'pointerup' && joy.far < 9 && performance.now() - joy.t0 < 350, x = joy.ox, y = joy.oy; releaseStick(); if (tap && !off) tapRoom(x, y); });

  // Reader / Owl: library.js reads stick() every frame once patched; until then the stick presses the arrow keys
  let consumed = -1e9; const held = new Set();
  function stick3() { consumed = performance.now(); if (ctx.FP || joy.id === null || joy.mag <= 0) return null; return [joy.x, joy.y, joy.mag]; }
  function setKey(k, on) { if (on && !held.has(k)) { held.add(k); ctx.keys.add(k); } else if (!on && held.has(k)) { held.delete(k); ctx.keys.delete(k); } }
  function keysFromStick() {
    const third = !ctx.FP && joy.id !== null, analog = performance.now() - consumed < 300;
    const T = .38, dig = third && !analog && joy.mag > 0;
    setKey('ArrowUp', dig && joy.y > T); setKey('ArrowDown', dig && joy.y < -T); setKey('ArrowLeft', dig && joy.x < -T); setKey('ArrowRight', dig && joy.x > T);
    setKey('Space', (third && joy.run && joy.mag > 0) || runBtn);
  }

  /* ---------- touch: two fingers on the room pinch-zoom ---------- */
  const pts = new Map(); let pinch = null, swallow = false, synth = false, zFP = 1, z3 = 1, fovDirty = false;
  const isRoom = (e) => e.target === room;
  function onDown(e) {
    if (synth || !touch || e.pointerType === 'mouse' || !isRoom(e)) return;
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2 && !off) {
      const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, z: ctx.FP ? zFP : z3 }; swallow = true;
      const first = [...pts.keys()].find((id) => id !== e.pointerId); synth = true; // end library.js's one-finger drag of the first finger without a tap
      try { room.dispatchEvent(new PointerEvent('pointercancel', { pointerId: first, pointerType: 'touch', bubbles: true })); } catch { /* old browsers */ }
      synth = false;
    }
    if (swallow) e.stopPropagation();
  }
  function onMove(e) {
    if (synth || !pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && pts.size >= 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, z = pinch.z * pinch.d / d;
      if (ctx.FP) { zFP = Math.max(.7, Math.min(1, z)); fovDirty = true; } else z3 = Math.max(.75, Math.min(1.25, z)); }
    if (swallow) e.stopPropagation();
  }
  function onUp(e) { if (synth || !pts.has(e.pointerId)) return; pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (swallow) { e.stopPropagation(); if (!pts.size) swallow = false; } }
  if (touch) { addEventListener('pointerdown', onDown, true); addEventListener('pointermove', onMove, true); for (const t of ['pointerup', 'pointercancel']) addEventListener(t, onUp, true); }
  const baseFov = () => innerWidth < innerHeight ? 70 : 58; // mirrors library.js size()
  addEventListener('resize', () => { fovDirty = true; });
  document.addEventListener('gesturestart', (e) => { if (!e.target.closest?.('dialog')) e.preventDefault(); }, { passive: false }); // iOS: no page zoom over the room

  /* ---------- touch: action buttons near the right thumb ---------- */
  const acts = [];
  let runBtn = false, fly = { up: false, down: false, boost: false, land: false };
  const char = () => document.getElementById('characterBar')?.dataset.current || (window.__rowan ? 'rowan' : ctx.FP ? 'first' : ctx.OWL ? 'owl' : 'reader');
  const rowanFlying = () => char() === 'rowan' && (body.classList.contains('rowan-flying') || !!(window.__chars && window.__chars.rowanFlight) || (window.__rowan && window.__rowan.mode === 'flying'));
  function sendFly(k, on) { if (fly[k] === on) return; fly = { ...fly, [k]: on }; window.dispatchEvent(new CustomEvent('rowan:fly', { detail: { ...fly } })); }
  function addAction({ cls, label, svg, show, hold }) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'play-ctl ' + cls; b.hidden = true; b.setAttribute('aria-label', label); b.title = label; b.innerHTML = svg + `<span class="vh">${label}</span>`;
    let on = false; const set = (v) => { if (on === v) return; on = v; b.classList.toggle('on', v); hold(v); };
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch { /* synthetic */ } set(true); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => set(false));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    b.addEventListener('keydown', (e) => { if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) { e.preventDefault(); e.stopPropagation(); set(true); } });
    b.addEventListener('keyup', (e) => { if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); e.stopPropagation(); set(false); } });
    b.addEventListener('blur', () => set(false));
    const a = { b, show, release: () => set(false) }; acts.push(a); if (touch) document.body.append(b); return a;
  }
  const grounded = () => !ctx.OWL && char() !== 'rowan' || (char() === 'rowan' && !rowanFlying());
  const rowanWalking = () => char() === 'rowan' && !rowanFlying() && !!window.__rowan && window.__rowan.mode === 'walk';
  addAction({ cls: 'ctl-transform', label: 'Transform', svg: SVG.transform, show: rowanWalking, hold: (v) => { if (v && rowanWalking()) window.dispatchEvent(new CustomEvent('rowan:transform', { detail: { source: 'touch' } })); } });
  addAction({ cls: 'ctl-run', label: 'Hold to run', svg: SVG.run, show: () => char() !== 'rowan' && grounded() && (joy.id !== null || !!ctx.path || !!ctx.stair), hold: (v) => { runHeld = v; runBtn = v && !ctx.FP; keysFromStick(); } });
  addAction({ cls: 'ctl-up', label: 'Rise', svg: SVG.up, show: () => ctx.OWL || rowanFlying(), hold: (v) => { if (rowanFlying()) sendFly('up', v); else { if (v) ctx.cancel(); setKey('KeyE', v); } } });
  addAction({ cls: 'ctl-down', label: 'Descend', svg: SVG.down, show: () => ctx.OWL || rowanFlying(), hold: (v) => { if (rowanFlying()) sendFly('down', v); else { if (v) ctx.cancel(); setKey('KeyQ', v); } } });
  addAction({ cls: 'ctl-boost', label: 'Boost', svg: SVG.boost, show: () => rowanFlying(), hold: (v) => sendFly('boost', v) });
  addAction({ cls: 'ctl-land', label: 'Land', svg: SVG.land, show: () => rowanFlying(), hold: (v) => sendFly('land', v) });

  /* ---------- flying keys handled here: C also descends (rowan-mode reads E up, Q/C down, Space/Shift boost).
     The beam and time reversal were removed on 2026-12-25; fire() and reverse() stay as no-ops for old callers. ---------- */
  let cDown = false;
  const typing = () => { const a = document.activeElement; return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable); };
  const fire = () => {}, reverse = () => {}, canAct = () => false;
  addEventListener('keydown', (e) => {
    if (!rowanFlying() || e.metaKey || e.ctrlKey || e.altKey || typing()) return;
    if (e.code === 'KeyF' || e.code === 'KeyR') { e.preventDefault(); e.stopImmediatePropagation(); } /* in the air F and R do nothing (no "Read by the fire" by accident) */
  }, true);

  /* ---------- touch: when the controls step away, and letting go ---------- */
  let off = false;
  function letGoAll() { if (cDown) { cDown = false; sendFly('down', false); } if (joy.id !== null) { try { zone.releasePointerCapture(joy.id); } catch { /* gone */ } } releaseStick(); for (const a of acts) a.release(); for (const k of [...held]) setKey(k, false); runHeld = runBtn = false; pts.clear(); pinch = null; swallow = false; lookX = lookY = 0; }
  addEventListener('blur', () => { raw.clear(); letGoAll(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) letGoAll(); });
  addEventListener('orientationchange', letGoAll); addEventListener('resize', () => { if (joy.id === null) return; letGoAll(); });
  const padMode = () => !!state.prefs.pad;
  function tick() {
    requestAnimationFrame(tick);
    if (cDown && !rowanFlying()) { cDown = false; sendFly('down', false); }
    if (!touch) return;
    const nowOff = ui.blocked() || body.classList.contains('play-reading') || body.classList.contains('play-operating') || body.classList.contains('play-talking') || !!ctx.reader.open;
    if (nowOff !== off) { off = nowOff; body.classList.toggle('ctl-off', off); if (off) letGoAll(); }
    body.classList.toggle('play-padmode', padMode());
    for (const a of acts) { const s = !off && !padMode() && a.show(); if (a.b.hidden === s) a.b.hidden = !s; if (!s) a.release(); }
    if (joy.id !== null) keysFromStick(); else if (held.size && !runBtn) for (const k of [...held]) if (k.startsWith('Arrow')) setKey(k, false);
  }
  requestAnimationFrame(tick);
  const showStick = () => {
    stick.hidden = !touch; document.body.classList.toggle('fp', !!ctx.FP); document.body.classList.toggle('fp-touch', touch && !!ctx.FP);
    if (!ctx.FP && camera.fov !== baseFov() && zFP !== 1) { camera.fov = baseFov(); camera.updateProjectionMatrix(); }
    letGoAll();
  };

  // every frame in first person: eyes at standing or seated height, a little sway only while walking, if wanted
  let last = 0;
  function place(dt, t) {
    if (lookX || lookY) { const k = Math.min(1, dt * 22), ax = lookX * k, ay = lookY * k; lookX -= ax; lookY -= ay; if (Math.abs(lookX) < 1e-5) lookX = 0; if (Math.abs(lookY) < 1e-5) lookY = 0; ctx.yaw += ax; pitch = Math.max(-1.35, Math.min(1.35, pitch + ay)); }
    if (fovDirty) { fovDirty = false; const f = baseFov() * zFP; if (Math.abs(camera.fov - f) > .01) { camera.fov = f; camera.updateProjectionMatrix(); } }
    const p = ctx.pos, s = ctx.sit, sp = Math.hypot(ctx.vel.x, ctx.vel.z);
    sitEase += ((s && !s.out ? s.k : s ? s.k : 0) - sitEase) * Math.min(1, dt * 10);
    if (s && !s.out && s.k < .98 && last !== s) { last = s; const a = s.s.r, d = ((a - ctx.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; ctx.yaw += d; pitch = -.12; } // seated: face the fire once
    if (!s) last = 0;
    const swayOn = state.prefs.sway && !reduce && !s && !ctx.stair; bob += dt * sp * 5.6;
    const amp = swayOn ? Math.min(1, sp / WALK) : 0, by = Math.abs(Math.sin(bob)) * .012 * amp - .006 * amp, bx = Math.sin(bob) * .006 * amp;
    const fx = -Math.sin(ctx.yaw), fz = -Math.cos(ctx.yaw), rx = Math.cos(ctx.yaw), rz = -Math.sin(ctx.yaw);
    eye.set(p.x + rx * bx, p.y + EYE + (SEAT_EYE - EYE) * sitEase + by, p.z + rz * bx);
    if (s) eye.add(dir.set(s.s.fx, 0, s.s.fz).multiplyScalar(-.42 * sitEase)); // sit back into the chair: the eye is over the seat's back half, not its front edge
    const cp = Math.cos(pitch); tgt.set(eye.x + fx * cp, eye.y + Math.sin(pitch), eye.z + fz * cp);
    camera.position.copy(eye); camera.up.set(0, 1, 0); camera.lookAt(tgt);
    ctx.cam.copy(eye); ctx.look.copy(tgt); // so the third-person camera starts from here if the visitor switches
  }

  return {
    key, input, speed, drag, place, lock, unlock, showStick, addAction, letGo: letGoAll, fire, reverse, get canFire() { return canAct(); },
    stick: stick3, // [x, y, magnitude] for the Reader/Owl (null when the thumb is off), read each frame by library.js
    get stickRun() { return joy.run; }, get zoom() { return ctx.FP ? zFP : z3; }, get lookSens() { return sens(); },
    get debug() { return { joy: { id: joy.id, x: +joy.x.toFixed(3), y: +joy.y.toFixed(3), mag: +joy.mag.toFixed(3), run: joy.run }, held: [...held], off, zFP, z3, fly: { ...fly }, runHeld, firing: false }; },
    get locked() { return locked; }, get pitch() { return pitch; }, set pitch(v) { pitch = v; }, get eye() { return eye; },
    forward: (out) => out.set(-Math.sin(ctx.yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(ctx.yaw) * Math.cos(pitch)),
  };
}
