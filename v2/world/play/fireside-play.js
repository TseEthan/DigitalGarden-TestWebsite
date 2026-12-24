// Sitting by the fire, in first person: the armchair becomes a reading place. While you are seated this owns the
// camera: a composed view of the firebox and the mantel worked out from the screen's shape (a phone held upright backs
// the eye off over the chair so the whole fire still fits), a little free look that drifts home, a smooth settle in and
// rise out, and a small strip of things to do from the chair. library.js still does the sitting itself (walking to the
// chair, ctx.sit.k going 0..1 and back) and the controller still places the standing eye; this blends on top of both.
const FIRE_X = -7.0, MANTEL_X = -6.62; // the firebox opening's face and the mantel shelf's front edge (library.js, the great fireplace)
const BOT = .08, TOP = 2.95, HALF = 1.62; // what must be in frame: the hearth stone, up to the corbels under the mantel, the arch's full width
const V_TALL = 74, RISE = .3, BACK = 1.9; // portrait's vertical fov; how much the eye rises per metre backed off; the most it backs off
const IN = 1.7, OUT = 1.6; // seconds to settle into the seated view and to rise out of it
const YAW_MAX = 70 * Math.PI / 180, P_MIN = -.6, P_MAX = .5, IDLE = 2.2; // free look limits; seconds before the view drifts home

export function makeFireside(ctx, { state = null, sfx = null, cams = null, ui = null, ctrl = null, env = null } = {}) {
  const { THREE, camera, reduce } = ctx, V = () => new THREE.Vector3();
  const ease = (x) => x * x * (3 - 2 * x), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const E = V(), T = V(), prevP = V(), prevQ = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), q0 = new THREE.Quaternion(), qL = new THREE.Quaternion(), p0 = V(), pL = V(), pS = V(), qS = new THREE.Quaternion(), dir = V();
  let fovS = 58, w = 0, u = 0, seat = null, prevOk = false, out = false, comp = null, aspect = 0, yawW = 0, pitW = 0, idle = 0, fov0 = 0, owned = false, stoodYaw = null;

  /* ---------- the composition: from the seat, back off along the line to the fire until the fire fits ---------- */
  function compose(S) {
    const a = camera.aspect;
    const v = (a >= 1.3 ? 58 : a <= .5 ? V_TALL : V_TALL - (a - .5) / .8 * (V_TALL - 58)) * Math.PI / 180, h = 2 * Math.atan(Math.tan(v / 2) * a); // portrait opens up a little, like the library's own 70°
    const bx = S.x - S.fx * .42, bz = S.z - S.fz * .42; // the controller's seated eye: over the back half of the seat
    const ax = FIRE_X, az = 0, dx = bx - ax, dz = bz - az, d0 = Math.hypot(dx, dz), ux = dx / d0, uz = dz / d0; // backing off along the line from the hearth through that eye
    const fit = (d) => { // does everything fit from d metres out? [ok, pitch, yaw, eye x, y, z]
      const ex = ax + ux * d, ez = az + uz * d, ey = 1.12 + Math.max(0, d - d0) * RISE; // backing off, the eye rises a touch (seen over the chair back)
      const df = ex - FIRE_X, dm = ex - MANTEL_X, lo = Math.atan2(BOT - ey, df), hi = Math.atan2(TOP - ey, dm);
      const l = Math.atan2(df, HALF + ez), r = Math.atan2(df, ez - HALF); // the yaw (forward = -sin, -cos) to each side of the arch
      const ok = hi - lo <= v * .9 && Math.abs(l - r) <= h * .92;
      return [ok, (lo + hi) / 2, (l + r) / 2, ex, ey, ez];
    };
    let d = d0; for (let i = 0; i < 40 && !fit(d)[0] && d < d0 + BACK; i++) d += .08; // a phone upright needs the most room; never further than the chairs' own aisle
    const [, pit, yw, ex, ey, ez] = fit(d);
    return { v: v * 180 / Math.PI, pitch: pit, yaw: yw, eye: new THREE.Vector3(ex, ey, ez), d, d0 };
  }
  const eyeNow = V(); // the composed eye, eased: turning a phone recomposes without a jump
  const poseAt = (c, yaw, pitch, outE, outQ) => { const e = eyeNow; outE.copy(e); const cp = Math.cos(pitch); T.set(e.x - Math.sin(yaw) * cp, e.y + Math.sin(pitch), e.z - Math.cos(yaw) * cp); m4.lookAt(e, T, up); outQ.setFromRotationMatrix(m4); };

  /* ---------- the seated strip: stand up, read here; the walking controls step aside ---------- */
  const css = document.createElement('style'); css.dataset.fireside = '';
  css.textContent = `.fs-strip { position: fixed; left: 50%; bottom: max(1.2rem, env(safe-area-inset-bottom)); transform: translate(-50%, .6rem); z-index: 7; display: flex; gap: .5rem; padding: .4rem; border-radius: 14px; background: #1e130dde; box-shadow: 0 4px 18px #0007; opacity: 0; pointer-events: none; transition: opacity .45s, transform .45s; }
    .fs-strip.on { opacity: 1; transform: translate(-50%, 0); pointer-events: auto; }
    .fs-strip button { padding: .6rem 1rem; min-height: 2.75rem; border: 0; border-radius: 10px; background: #ffffff1c; color: #fbeedd; font: 600 .98rem/1.2 'Hanken Grotesk', system-ui, sans-serif; cursor: pointer; white-space: nowrap; }
    .fs-strip button:hover { background: #ffffff2e; } .fs-strip button.fs-read { background: #ffdaa0; color: #2b1810; }
    .fs-strip button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
    .fs-strip kbd { margin-left: .45rem; }
    @media (pointer: coarse) { .fs-strip kbd { display: none; } }
    @media (max-height: 500px) and (orientation: landscape) { .fs-strip { left: max(1rem, env(safe-area-inset-left)); transform: translate(0, .6rem); } .fs-strip.on { transform: none; } } /* a phone on its side: out of the way of the hearth */
    body.fs-seated #joy, body.fs-seated #pad, body.fs-seated .play-continue, body.fs-seated #hint, body.fs-seated .play-dot, body.fs-seated .play-act { display: none !important; }
    @media (prefers-reduced-motion: reduce) { .fs-strip { transition: none; } }`;
  document.head.append(css);
  const touch = matchMedia('(pointer: coarse)').matches;
  const strip = document.createElement('div'); strip.className = 'fs-strip'; strip.setAttribute('role', 'toolbar'); strip.setAttribute('aria-label', 'Seated by the fire'); strip.hidden = true;
  strip.innerHTML = `<button type="button" class="fs-stand">Stand up${touch ? '' : '<kbd>Esc</kbd>'}</button><button type="button" class="fs-read"></button>`;
  document.body.append(strip);
  const readB = strip.querySelector('.fs-read');
  strip.querySelector('.fs-stand').onclick = () => ctx.standUp();
  readB.onclick = () => { const r = state?.resume, e = r && ctx.ESSAYS.find((x) => x.slug === r.slug); if (e) ctx.openEssay(e); else document.getElementById('listBtn')?.click(); };
  for (const t of ['pointerdown', 'pointerup', 'click']) strip.addEventListener(t, (e) => e.stopPropagation()); // a press on the strip is not a click on the room (which would stand you up)
  let stripOn = false, readLabel = '';
  function showStrip(on) {
    if (on) { const r = state?.resume, e = r && ctx.ESSAYS.find((x) => x.slug === r.slug), l = e ? `Read here: ${e.title}` : 'Read here'; if (l !== readLabel) { readLabel = l; readB.textContent = l; readB.title = e ? `Continue reading ${e.title} · ${Math.round(r.progress * 100)}%` : 'Choose an essay to read in the chair'; } }
    if (on === stripOn) return; stripOn = on;
    if (on) { strip.hidden = false; requestAnimationFrame(() => strip.classList.add('on')); } else { strip.classList.remove('on'); setTimeout(() => { if (!stripOn) strip.hidden = true; }, reduce ? 0 : 460); }
  }

  /* ---------- every frame, after the controller has placed its eye ---------- */
  function frame(dt, t = 0) {
    const s = ctx.sit, fp = !!ctx.FP;
    const blocked = ctx.reader?.open || ctx.list?.open;
    document.body.classList.toggle('fs-seated', !!(s && !s.out)); // the walking controls step aside as soon as you sit
    showStrip(!!(s && !s.out && s.k > .9 && !blocked));
    if (!fp) { if (owned) release(); seat = null; prevOk = false; return false; }
    if (s && s !== seat) { // just sat down: compose for this chair, start from where the eye was last frame (the controller turns to the fire in one go this frame)
      seat = s; out = false; comp = compose(s.s); aspect = camera.aspect; idle = 0; stoodYaw = null; u = 0; // (sat again mid-rise: p0 is that blended view, so start the clock over)
      if (prevOk) { p0.copy(prevP); q0.copy(prevQ); } else { p0.copy(camera.position); q0.copy(camera.quaternion); } fov0 = camera.fov;
      eyeNow.copy(comp.eye); yawW = comp.yaw; pitW = comp.pitch; ctx.yaw = yawW; if (ctrl) ctrl.pitch = pitW; owned = true;
    }
    if (!owned) { prevP.copy(camera.position); prevQ.copy(camera.quaternion); prevOk = true; return false; }
    if (!s && !out) { release(); return false; } // the seat vanished without rising (a character switch resets everything in library.js): let go at once, as it does
    if (s && camera.aspect !== aspect) { comp = compose(s.s); aspect = camera.aspect; } // turned the phone: recompose
    if (s && s.out && !out) { out = true; stoodYaw = yawW; ctx.yaw = yawW; ctrl?.place(0, t); pS.copy(prevP); qS.copy(prevQ); fovS = camera.fov; u = 1; } // rising: from exactly where the view is now (even mid-settle). library.js turned "yaw" for its third-person camera; keep looking where you were, and place the eye again with that
    if (stoodYaw != null && s) { ctx.yaw = stoodYaw; }

    // free look: drags, the arrow keys' turn and pointer lock all move ctx.yaw / ctrl.pitch; clamp them and drift home
    if (s && !s.out) {
      const moved = Math.abs(angle(ctx.yaw - yawW)) > 1e-5 || (ctrl && Math.abs(ctrl.pitch - pitW) > 1e-5);
      let dy = angle(ctx.yaw - comp.yaw), pc = ctrl ? ctrl.pitch : comp.pitch;
      idle = moved ? 0 : idle + dt;
      if (idle > IDLE) { const k = reduce ? 1 : 1 - Math.exp(-dt * .9); dy -= dy * k; pc += (comp.pitch - pc) * k; } // drift back to the composition
      dy = clamp(dy, -YAW_MAX, YAW_MAX); pc = clamp(pc, P_MIN, P_MAX);
      yawW = comp.yaw + dy; pitW = pc; ctx.yaw = yawW; if (ctrl) ctrl.pitch = pitW;
    }

    // the weight of the seated view: in with the sitting, out with the rising (reduced motion: cut)
    // its own clock, a little slower than the body's 1.2 s sit: the eye travels up to 2 m and turns, so it settles after you do
    eyeNow.lerp(comp.eye, reduce ? 1 : 1 - Math.exp(-dt * 1.1));
    const want = s && !s.out ? 1 : 0; u = reduce ? want : clamp(u + (want ? dt / IN : -dt / OUT), 0, 1); w = ease(u);
    const libFov = innerWidth < innerHeight ? 70 : 58; let f; // library.js size(): what the room uses when nothing else is framing it
    if (want) { // settling in: from where the eye was when you sat, to the composed view
      poseAt(comp, yawW, pitW, E, q); camera.position.lerpVectors(p0, E, w); camera.quaternion.slerpQuaternions(q0, q, w); f = fov0 + (comp.v - fov0) * w;
    } else { // rising (or risen): from the view at the moment you stood to the controller's live standing eye
      pL.copy(camera.position); qL.copy(camera.quaternion); camera.position.lerpVectors(pL, pS, w); camera.quaternion.slerpQuaternions(qL, qS, w); f = libFov + (fovS - libFov) * w;
    }
    if (Math.abs(camera.fov - f) > .01) { camera.fov = f; camera.updateProjectionMatrix(); }
    camera.getWorldDirection(dir); ctx.cam.copy(camera.position); ctx.look.copy(camera.position).add(dir); // a switch to the reader or owl starts from this view
    prevP.copy(camera.position); prevQ.copy(camera.quaternion); prevOk = true;
    if (!s && u <= 0) release();
    return true;
  }
  function release() { owned = false; seat = null; out = false; w = 0; u = 0; stoodYaw = null; const f = innerWidth < innerHeight ? 70 : 58; if (camera.fov !== f && !cams?.active) { camera.fov = f; camera.updateProjectionMatrix(); } }

  return {
    frame,
    get owns() { return owned && w > .001; },
    get debug() { return { owned, w: +w.toFixed(3), comp: comp && { v: +comp.v.toFixed(1), d: +comp.d.toFixed(2), d0: +comp.d0.toFixed(2), eye: comp.eye.toArray().map((n) => +n.toFixed(2)), yaw: +comp.yaw.toFixed(3), pitch: +comp.pitch.toFixed(3) }, yaw: +yawW.toFixed(3), pitch: +pitW.toFixed(3), idle: +idle.toFixed(2), strip: stripOn }; },
  };
}
