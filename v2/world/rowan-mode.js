// rowan-mode.js: Rowan in the reading room. Imported by library.js once the people have loaded:
//   rowanMode({ people, scene, camera, renderer, snd, reduce, room, lib })
// - The character switch: on window 'character:switched' to 'rowan' (and ?me=rowan at load) it loads rowan.js lazily and puts
//   Rowan in people.player's slot (the Reader is hidden, never disposed, and comes back when you switch away). Position,
//   facing and floor carry over, because library.js places whoever is in the slot. Rowan's speeds and acceleration
//   (ROWAN.speed / accel / decel) go into the page's SPD table through lib.setSpeed / lib.setAccel, and are put back after.
// - The transformation into the Lantern-Warden (T, #charTransform, or window 'rowan:transform'): about 2.3 s in real time,
//   both rigs at the same holder, in the same pose, on the same bones; an upward dissolve (a world-height mask in the
//   materials) carries him from one to the other; the stick becomes the branch staff in its own frame (the cane and the
//   staff share it: grip at the origin, tip down). After the first time it plays a 0.9 s version (localStorage);
//   prefers-reduced-motion: a 0.4 s crossfade, no rise. Not while talking, reading, seated, on the stair or at a lever.
// - Flight (rowan-flight.js, A3): the Warden follows the flight's pos and pose; keys O up, P down, Space/Shift boost, T
//   land, WASD/arrows to move; the mobile 'rowan:fly' { up, down, boost, land } events; the touch stick through lib.stick.
//   E / Enter are held back while he flies so nothing is used by accident.
// - Landing: flight.land(); when the feet touch, the mask runs back down, the staff becomes the stick, control returns.
// - Effects: rowan-fx.js (if present) gets transform / flight / land / update calls.
// - Rowan is the only character (swarm 2): he is the default from page load. preloadRowan() (library.js calls it as early as
//   it can) starts his rig loading off-stage, so the page stays usable; rowanMode() puts him in the slot the moment it is
//   ready. Saved choices 'reader', 'owl' and 'first' all mean Rowan.
// - Double-click while he flies: fly to that point. Walking click-to-walk stays. (The beam and time reversal were removed 2026-12-25.)
// window.__rowan: { mode ('walk' | 'transforming' | 'flying' | 'landing' | 'reversing'), state (the internal mode), ready,
//   onMode(fn(to, from)) -> unsubscribe (also window 'rowan:mode' { to, from }), staffTip(outV3) -> outV3 | null (the
//   lantern seed, or the top of the stick on foot; no allocation), aim() -> world direction Vector3 while airborne | null,
//   transform(), land(), toggle(), flyTo(x, y, z, land), info }.
import * as THREE from 'three';

const T_FULL = 2.3, T_SHORT = .9, T_REDUCED = .4, T_BACK = 1.0;
const SEEN_KEY = 'essays.rowan.transformed';
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, k) => a + (b - a) * k;
const reducedMQ = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- preload: Rowan's rig loads off-stage (a group outside the scene, so nothing of his is ever in the paint-pilot
   projection), and the Warden's modules are fetched, while the room and the people are still coming in ---------- */
let pre = null;
export function preloadRowan({ snd = null, reduce = false } = {}) {
  if (!pre) {
    const stage = new THREE.Group();
    pre = import('./rowan.js').then(async ({ loadRowan, ROWAN }) => ({ R: await loadRowan(stage, { snd, reduce: reduce || reducedMQ() }), ROWAN }));
    pre.catch((e) => console.warn('Rowan did not preload', e));
    for (const m of ['./rowan-ascend.js', './rowan-flight.js', './rowan-fx.js']) import(m).catch(() => {});
  }
  return pre;
}

/* ---------- the dissolve: a height mask in any MeshStandardMaterial (world height, or the object's own y for the stick) ---------- */
function maskUniforms(dir, local = 0, width = .07) {
  return { uCut: { value: 99 }, uDir: { value: dir }, uOn: { value: 0 }, uLocal: { value: local }, uWidth: { value: width },
    uEdge: { value: new THREE.Color(1.0, .62, .22) }, uPulse: { value: -99 }, uPulseW: { value: .07 } };
}
function maskMaterial(m, U) {
  if (!m || m.userData.rowanMask) return; m.userData.rowanMask = U;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(m, sh, r);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRmW; varying float vRmL;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvRmW = (modelMatrix * vec4(transformed, 1.0)).xyz; vRmL = transformed.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRmW; varying float vRmL; uniform float uCut, uDir, uOn, uLocal, uWidth, uPulse, uPulseW; uniform vec3 uEdge;')
      .replace('#include <clipping_planes_fragment>', [
        '#include <clipping_planes_fragment>',
        'float rmN = fract(sin(dot(floor(vRmW * 55.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453) - .5;',
        'float rmH = mix(vRmW.y, vRmL, uLocal) + rmN * uWidth * .7;',
        'float rmD = (rmH - uCut) * uDir;',
        'if (uOn > .5 && rmD > 0.0) discard;'].join('\n'))
      .replace('#include <emissivemap_fragment>', [
        '#include <emissivemap_fragment>',
        'if (uOn > .5) totalEmissiveRadiance += uEdge * 2.2 * smoothstep(uWidth, 0.0, -rmD);',
        'if (uPulse > -50.0) totalEmissiveRadiance += uEdge * 2.5 * smoothstep(uPulseW, 0.0, abs(mix(vRmW.y, vRmL, uLocal) - uPulse));'].join('\n'));
  };
  const key = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : null;
  m.customProgramCacheKey = () => (key ? key() : '') + '|rowanMask';
  m.needsUpdate = true;
}
function maskObject(root, U, skip) {
  root.traverse((o) => { if (!o.isMesh || (skip && skip(o))) return; for (const m of [].concat(o.material)) maskMaterial(m, U); });
}

export function rowanMode({ people, scene, camera, renderer, snd = null, reduce = false, room = {}, lib = window.__lib } = {}) {
  window.__chars = Object.assign(window.__chars || {}, { rowan: true });
  const reader = people.player;                       // the Reader, kept for switching back
  const host = reader.holder.parent || scene;
  const phone = matchMedia('(max-width: 820px), (pointer: coarse)').matches;
  const reduced = reduce || reducedMQ();
  const st = {
    mode: 'off',            // off | walk | transform | flying | landing | revert
    R: null, ROWAN: null, W: null, flight: null, fx: null,
    loadingR: null, loadingW: null, speedWas: null, t: 0, dur: T_FULL, lift: 0, cycles: 0, lastErr: null,
  };
  const U = { body: maskUniforms(-1), cane: maskUniforms(-1, 1, .05), wBody: maskUniforms(1), wFace: maskUniforms(-1, 0, .04), wStaff: maskUniforms(1, 1, .05) };
  const place = new THREE.Object3D();
  const feet = new THREE.Vector3(), tmp = new THREE.Vector3(), lantern = new THREE.Vector3(), lastPos = new THREE.Vector3(), velW = new THREE.Vector3();
  let yaw0 = 0, floorY = 0, lastYaw = 0, prevT = 0;

  /* ---------- loading ---------- */
  function loadRowanRig() {
    if (!st.loadingR) st.loadingR = preloadRowan({ snd, reduce: reduced }).then(({ R, ROWAN }) => {
      host.add(R.holder); host.add(R.cane);           /* off-stage until now (the stage group is identity, as the host is) */
      R.holder.visible = false; R.cane.visible = false;
      maskObject(R.holder, U.body); maskObject(R.cane, U.cane);
      st.R = R; st.ROWAN = ROWAN; return R;
    });
    return st.loadingR;
  }
  function loadWardenRig() {
    if (!st.loadingW) st.loadingW = Promise.all([import('./rowan-ascend.js'), import('./rowan-flight.js'), import('./rowan-fx.js').catch(() => null)]).then(async ([A, F, X]) => {
      const W = await A.loadWarden(host, { reduce: reduced });
      W.holder.visible = false;
      const staffSet = new Set(); if (W.staff) W.staff.traverse((o) => staffSet.add(o));
      const face = new Set(['Visor', 'LensRings', 'Lenses', 'Halo']);
      const isFace = (o) => { for (let p = o; p; p = p.parent) if (face.has(p.name)) return true; return false; };
      maskObject(W.holder, U.wBody, (o) => staffSet.has(o) || isFace(o));
      W.holder.traverse((o) => { if (o.isMesh && isFace(o)) for (const m of [].concat(o.material)) maskMaterial(m, U.wFace); });
      if (W.staff) maskObject(W.staff, U.wStaff);
      if (st.R) W.linkPose(st.R.holder);
      st.W = W;
      st.flight = F.createFlight({ scene, camera, room, lib, standIn: false, driveCamera: true });
      if (X && X.createRowanFX) {
        try { st.fx = X.createRowanFX({ scene, camera, renderer, quality: phone ? 'low' : 'high', snd, reduce: reduced }); if (st.fx.ready) await st.fx.ready; }
        catch (e) { console.warn('rowan-fx unavailable', e); st.fx = null; }
      }
      // compile the Warden's programs now (hidden), so the transformation does not hitch on its first frame
      try { W.holder.visible = true; U.wBody.uOn.value = U.wFace.uOn.value = U.wStaff.uOn.value = 1; U.wBody.uCut.value = -99; U.wFace.uCut.value = 99; U.wStaff.uCut.value = -99;
        if (renderer.compileAsync) await renderer.compileAsync(W.holder, camera, scene); else renderer.compile(scene, camera); } catch (e) { /* not fatal */ }
      W.holder.visible = false; st.wReady = true;
      return W;
    });
    st.loadingW.catch(() => { st.wFail = true; });
    return st.loadingW;
  }

  /* ---------- the character switch ---------- */
  const wantRowan = () => lib.who === 'rowan' || lib.who === 'reader';   /* the Reader's slot is Rowan's now */
  async function becomeRowan() {
    const R = await loadRowanRig();
    if (!wantRowan()) return;                           /* switched away while it loaded */
    if (people.player !== R) { reader.holder.visible = false; people.player = R; window.__me = R; }
    R.holder.visible = true;
    if (!st.speedWas && lib.setSpeed) st.speedWas = lib.setSpeed(st.ROWAN.speed);
    if (lib.setAccel) lib.setAccel(st.ROWAN.accel, st.ROWAN.decel);
    st.mode = 'walk'; showButton(true); syncMode();
    loadWardenRig().catch((e) => { st.lastErr = e; console.warn('Lantern-Warden did not load', e); }); /* 2026-12-27: right away, behind the loading cover */
  }
  function becomeReader() {
    if (st.mode === 'loading' || st.mode === 'transform' || st.mode === 'flying' || st.mode === 'landing' || st.mode === 'revert') abortToWalk();
    if (st.R && people.player === st.R) { st.R.holder.visible = false; st.R.cane.visible = false; people.player = reader; window.__me = reader; reader.holder.visible = true; }
    if (st.speedWas && lib.setSpeed) { lib.setSpeed(st.speedWas); st.speedWas = null; }
    if (lib.setAccel) lib.setAccel(null);
    st.mode = 'off'; showButton(false);
  }
  addEventListener('character:switched', (e) => { const to = e.detail && e.detail.to; if (to === 'rowan' || to === 'reader') becomeRowan(); else if (st.mode !== 'off') becomeReader(); });
  if (wantRowan()) becomeRowan();
  else { const b = document.querySelector('#characterBar [data-character="rowan"]'); if (b) b.click(); }   /* an old 'owl' / 'first' choice: the switch brings him */

  /* ---------- the button and the keys ---------- */
  const btn = document.getElementById('charTransform');
  function showButton(on) { if (btn) { btn.hidden = !on; btn.setAttribute('aria-pressed', String(st.mode === 'flying')); btn.title = st.mode === 'flying' ? 'Land' : 'Transform'; btn.setAttribute('aria-label', btn.title); } }
  if (btn) btn.addEventListener('click', (e) => { e.preventDefault(); toggle(); btn.blur(); });
  addEventListener('rowan:transform', () => toggle());
  const keys = new Set(), fly = { up: false, down: false, boost: false };
  const FLY_KEYS = new Set(['Space', 'KeyO', 'KeyP', 'ShiftLeft', 'ShiftRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
  const airborne = () => st.mode === 'loading' || st.mode === 'transform' || st.mode === 'flying' || st.mode === 'landing' || st.mode === 'revert';
  addEventListener('keydown', (e) => {
    if (st.mode === 'off' || e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = e.target && e.target.tagName; if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target && e.target.isContentEditable)) return;
    if (e.code === 'KeyT' && !e.repeat) { if (lib.busy && st.mode === 'walk') return; e.preventDefault(); e.stopImmediatePropagation(); toggle(); return; }
    if (!airborne()) return;
    if (e.code === 'KeyE') { e.preventDefault(); e.stopImmediatePropagation(); return; }   // E does nothing in the air (never interacts there)
    if (e.code === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (FLY_KEYS.has(e.code)) { keys.add(e.code); if (e.code === 'Space') e.preventDefault(); }
  }, true);
  addEventListener('keyup', (e) => { keys.delete(e.code); }, true);
  addEventListener('blur', () => keys.clear());
  addEventListener('rowan:fly', (e) => { const d = e.detail || {}; fly.up = !!d.up; fly.down = !!d.down; fly.boost = !!d.boost; if (d.land && st.mode === 'flying') land(); });

  /* ---------- transform / land ---------- */
  function locked() { return !!(lib.busy || lib.reading || lib.sitting); }
  function toggle() { if (st.mode === 'walk') transform(); else if (st.mode === 'flying') land(); }
  async function transform() {
    if (st.mode !== 'walk' || locked()) return false;
    const R = st.R; if (!R) return false;
    st.mode = 'loading';                                // claims it now, so a second press does nothing while it loads
    let W; try { W = await loadWardenRig(); } catch (e) { st.mode = 'walk'; return false; }
    if (lib.who !== 'rowan' || st.mode !== 'loading') { if (st.mode === 'loading') st.mode = 'off'; return false; }
    if (locked()) { st.mode = 'walk'; return false; }
    W.linkPose(R.holder);
    let seen = false; try { seen = localStorage.getItem(SEEN_KEY) === '1'; localStorage.setItem(SEEN_KEY, '1'); } catch { /* private mode */ }
    st.dur = reduced ? T_REDUCED : seen ? T_SHORT : T_FULL; st.t = 0; st.lift = 0; prevT = 0;
    feet.copy(lib.pos); floorY = lib.pos.y; yaw0 = lib.heading ?? R.holder.rotation.y;
    lib.suspendMove(true);
    place.position.copy(feet); place.rotation.y = yaw0;
    W.holder.position.copy(feet); W.holder.rotation.set(0, yaw0, 0); W.holder.visible = true; W.setGlow(0, 0, 0, 0); W.fold(-.9);
    U.body.uOn.value = 1; U.body.uCut.value = floorY - 1; U.cane.uOn.value = 1; U.cane.uCut.value = -9; U.cane.uPulse.value = -99;
    U.wBody.uOn.value = 1; U.wBody.uCut.value = floorY - 1; U.wFace.uOn.value = 1; U.wFace.uCut.value = 99; U.wStaff.uOn.value = 1; U.wStaff.uCut.value = -9;
    st.mode = 'transform'; showButton(true); syncMode();
    return true;
  }
  function land() { if (st.mode !== 'flying' || !st.flight) return false; st.flight.land(); st.mode = 'landing'; syncMode(); return true; }
  function startRevert() {
    const F = st.flight, L = F.landingTarget || {};
    st.mode = 'revert'; st.t = 0; st.dur = reduced ? T_REDUCED : T_BACK;
    feet.set(F.pos.x, F.pos.y, F.pos.z); floorY = F.pos.y; yaw0 = st.W.holder.rotation.y; st.landFloor = L.floor ? 1 : (F.pos.y > 2 ? 1 : 0);
    place.position.copy(feet); place.rotation.y = yaw0;
    U.body.uOn.value = 1; U.body.uDir.value = -1; U.body.uCut.value = floorY + 3; U.cane.uOn.value = 1; U.cane.uCut.value = 9;
    U.wBody.uOn.value = 1; U.wBody.uCut.value = floorY + 3; U.wFace.uOn.value = 0; U.wStaff.uOn.value = 1; U.wStaff.uCut.value = 9;
    if (st.fx) { st.fx.land(feet); st.fx.flight({ active: false }); }
  }
  function finishRevert() {
    const W = st.W, F = st.flight;
    F.exit(); W.holder.visible = false; W.setGlow(1);
    for (const k of ['body', 'cane', 'wBody', 'wFace', 'wStaff']) U[k].uOn.value = 0;
    U.cane.uPulse.value = -99;
    lib.set(feet.x, feet.z, yaw0, 0, st.landFloor);
    lib.suspendMove(false);
    if (st.fx && st.fx.lantern) st.fx.lantern(0);
    st.mode = 'walk'; st.cycles++; keys.clear(); showButton(true);
  }
  function abortToWalk() {              // switching character mid-air: no ceremony, he is back on his feet where library.js puts him
    if (st.flight && st.flight.state !== 'off') st.flight.exit();
    if (st.W) st.W.holder.visible = false;
    for (const k of ['body', 'cane', 'wBody', 'wFace', 'wStaff']) U[k].uOn.value = 0;
    if (lib.suspended) lib.suspendMove(false);
    if (st.fx) { st.fx.flight({ active: false }); if (st.fx.lantern) st.fx.lantern(0); }
    st.mode = st.R && people.player === st.R ? 'walk' : 'off'; keys.clear();
  }

  /* ---------- every frame (library.js calls it just before rendering) ---------- */
  const rowanSt = { speed: 0, stair: null, sit: null, look: 0, headDown: 0 };
  const flyIn = { x: 0, y: 0, up: false, down: false, boost: false, land: false };
  function rowanPose(dt, headDown) {      // library.js is held: Rowan is posed here, standing where he is
    const R = st.R; R.holder.visible = true; rowanSt.headDown = headDown; R.update(dt, rowanSt, place);
  }
  /* ---------- camera guard, after the flight rig has placed the camera ----------
     The flight camera (rowan-flight.js) pulls in along its line when something is between it and him, and is speed-limited,
     so on a landing beside a wall it can end up a few cm behind his shoulders, and a fast turn can drag it through a small
     prop. Here, against the same occupancy grid: while landing (and the revert after it) it keeps at least CAM_MIN from him,
     rising over his shoulder when straight back is blocked; and at any time in the air the camera itself is never left
     inside something. The correction is eased, so the view never jumps. No allocations. */
  const CAM_MIN = 2.7, camT = new THREE.Vector3(), camC = new THREE.Vector3(), camCorr = new THREE.Vector3(), camLook = new THREE.Vector3();
  let bodyFly = false, camOn = 0, camLive = false, camW = 0; const camOut = new THREE.Vector3(); const camDbg = { d: 0, want: 0, found: false, corr: 0, after: 0 };
  function camFree(G, x, y, z, r) { return !G.any(x, y, z, r) && y > camT.y - 1.6; }
  function lineFree(G, tx, ty, tz, dx, dy, dz, D, r) { for (let d = .4; d <= D; d += .12) if (!camFree(G, tx + dx * d, ty + dy * d, tz + dz * d, r)) return false; return true; }
  function camGuard(dt) {
    const F = st.flight, G = F && F.grid; const air = st.mode === 'flying' || st.mode === 'landing' || (st.mode === 'revert' && lib.suspended);
    if (!air || !G || !G.any) { camLive = false; camW = 0; camOn = 0; return; }
    camT.set(F.pos.x, F.pos.y + 1.05, F.pos.z); if (st.mode === 'revert') camT.set(feet.x, feet.y + 1.05, feet.z);
    camC.copy(camera.position); if (!camLive) { camOut.copy(camC); camLive = true; }
    camera.getWorldDirection(camLook); camLook.multiplyScalar(Math.max(1, camC.distanceTo(camT))).add(camC);
    let dx = camC.x - camT.x, dy = camC.y - camT.y, dz = camC.z - camT.z; const d = Math.hypot(dx, dy, dz) || 1; dx /= d; dy /= d; dz /= d;
    const landing = !(st.mode === 'flying' && F.state !== 'landing');   /* a flyTo landing runs inside the flight while st.mode is still 'flying' */
    const wantMin = landing ? CAM_MIN : 0, rawFree = camFree(G, camC.x, camC.y, camC.z, .2);
    /* engaged: from 0.5 m before the limit, all through the change back (whoever drives the raw camera then, it may jump), or when the raw camera is inside something */
    const need = (landing && d < wantMin + .5) || st.mode === 'revert' || !rawFree;
    let gx = camC.x, gy = camC.y, gz = camC.z, found = false;
    if (need && (d < wantMin || !rawFree)) {
      const D = Math.max(d, wantMin), yaw = Math.atan2(dx, dz), pit = Math.asin(Math.max(-1, Math.min(1, dy)));
      for (let k = 0; k < 7 && !found; k++) {                            /* straight back first (the same line: no swing), then rising over him, then a little to each side */
        const p = Math.min(1.15, pit + k * .18), sy = k > 4 ? (k === 5 ? .5 : -.5) : 0, yw = yaw + sy;
        const ex = Math.sin(yw) * Math.cos(p), ey = Math.sin(p), ez = Math.cos(yw) * Math.cos(p);
        for (let DD = D; DD >= Math.max(1.2, wantMin * .9) && !found; DD -= .2) if (lineFree(G, camT.x, camT.y, camT.z, ex, ey, ez, DD + .15, .2)) { gx = camT.x + ex * DD; gy = camT.y + ey * DD; gz = camT.z + ez * DD; found = true; }
      }
      if (!found && !rawFree) for (let dd = d; dd > .35; dd -= .1) { gx = camT.x + dx * dd; gy = camT.y + dy * dd; gz = camT.z + dz * dd; if (camFree(G, gx, gy, gz, .2)) { found = true; break; } }
    }
    /* the output point eases toward the goal (the raw camera, or the free point); the weight brings it in and lets it go */
    const ko = 1 - Math.exp(-dt * 7), kw = 1 - Math.exp(-dt * (need ? 10 : 2.5));
    camOut.x += (gx - camOut.x) * ko; camOut.y += (gy - camOut.y) * ko; camOut.z += (gz - camOut.z) * ko;
    camW += ((need ? 1 : 0) - camW) * kw; if (camW < .002 && !need) camW = 0;
    camCorr.copy(camOut).sub(camC).multiplyScalar(camW); camC.add(camCorr);
    if (found && !camFree(G, camC.x, camC.y, camC.z, .12)) { camC.set(gx, gy, gz); camOut.copy(camC); }   /* the eased point would be inside a prop: go straight to the free one */
    camOn = camW > 0 ? 1 : 0; camDbg.d = d; camDbg.want = wantMin; camDbg.found = found; camDbg.corr = camCorr.length(); camDbg.after = camC.distanceTo(camT);
    if (camOn) { camera.position.copy(camC); camera.lookAt(camLook.lerp(camT, .35 * camW * Math.min(1, camCorr.length() / .4 + .3))); }
  }
  function frame(dt) {
    try {
      if (st.fx) st.fx.update(dt);
      if (st.mode === 'transform' && st.W) stepTransform(dt);
      else if (st.mode === 'flying' || st.mode === 'landing') stepFlight(dt);
      else if (st.mode === 'revert') stepRevert(dt);
      camGuard(dt);
      const airborne = st.mode === 'flying' || st.mode === 'landing';
      if (airborne !== bodyFly) { bodyFly = airborne; document.body.classList.toggle('rowan-flying', airborne); }   /* the phone flight buttons follow this too */
      if (api.camHook) api.camHook(camera, st);
      syncMode();
    } catch (e) { st.lastErr = e; console.warn('rowan-mode', e); abortToWalk(); }
  }
  let seedObj = null;
  function seedPos() { if (!seedObj && st.W.staff) seedObj = st.W.staff.getObjectByName('StaffSeed') || null; if (seedObj) seedObj.getWorldPosition(lantern); else lantern.copy(st.W.holder.position).setY(st.W.holder.position.y + 1.9); return lantern; }
  function stepTransform(dt) {
    const W = st.W, R = st.R, D = st.dur; st.t += dt; const t = Math.min(st.t, D), u = t / D * T_FULL;   // u: time on the full 2.3 s score
    const rise = reduced ? 0 : ss(.7, 1.2, u) * .3; st.lift = rise;
    place.position.set(feet.x, feet.y + rise, feet.z);
    // 0-0.3 settle, head lowers, a pulse runs up the stick; 0.3-0.7 the stick becomes the staff, lines of light climbing it
    rowanPose(dt, reduced ? 0 : ss(0, .3, u) * (1 - ss(.6, 1.0, u)));
    U.cane.uPulse.value = u < .32 ? lerp(-.96, 0, ss(0, .3, u)) : -99;
    const grow = ss(.3, .7, u);
    U.cane.uCut.value = lerp(-1.05, .2, grow); U.wStaff.uCut.value = lerp(-1.05, .7, grow);
    // 0.7-1.2 he rises; the armour and mantle grow in from the feet up while the traveller goes
    const sweep = ss(.7, 1.2, u), top = floorY + rise;
    U.body.uCut.value = lerp(top - .1, top + 2.15, sweep); U.wBody.uCut.value = U.body.uCut.value;
    // 1.2-1.75 the visor closes, the halo resolves, the lenses and the seed light; the mantle unfurls with one pulse
    const face = ss(1.2, 1.55, u); U.wFace.uCut.value = lerp(top + 2.25, top + 1.4, face);
    if (prevT < 1.2 && u >= 1.2) W.impulse(3.2);
    const ignite = ss(1.3, 1.5, u), flare = ignite * (1 + 1.4 * (1 - ss(1.5, 1.75, u)));
    W.setGlow(1, ss(1.25, 1.5, u), flare, ss(1.4, 1.75, u));
    W.holder.position.copy(place.position); W.holder.rotation.set(0, yaw0, 0);
    R.cane.updateMatrixWorld(true);
    W.update(dt, { fromK: 1 - ss(.7, 1.75, u), staffAt: u < 1.2 ? R.cane.matrixWorld : null });
    if (st.fx) st.fx.transform(t / D, feet, seedPos());
    // 1.75 the flight takes him (it blends the camera from where it is); 2.3 control returns
    if (prevT < 1.75 && u >= 1.75) { st.flight.enter(tmp.set(feet.x, feet.y + rise, feet.z), yaw0); lastPos.copy(st.flight.pos); }
    if (u >= 1.75) {
      st.flight.update(dt, { x: 0, y: 0, up: false, down: false, boost: false, land: false });
      W.holder.position.copy(st.flight.pos); W.holder.rotation.set(0, st.flight.pose.yaw, 0);
      R.holder.visible = false; R.cane.visible = false;
    }
    prevT = u;
    if (st.t >= D) {
      if (prevT < 1.75 || st.flight.state === 'off') st.flight.enter(tmp.set(feet.x, feet.y + rise, feet.z), yaw0);
      R.holder.visible = false; R.cane.visible = false;
      for (const k of ['body', 'cane', 'wBody', 'wFace', 'wStaff']) U[k].uOn.value = 0;
      U.cane.uPulse.value = -99; W.setGlow(1);
      st.mode = 'flying'; keys.clear(); showButton(true);
    }
  }
  function stepFlight(dt) {
    const F = st.flight, W = st.W;
    const k = (c) => keys.has(c);
    const stk = lib.stick;
    flyIn.x = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0);
    flyIn.y = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0);
    if (stk && (stk[0] || stk[1])) { flyIn.x = stk[0]; flyIn.y = stk[1]; }
    flyIn.up = k('KeyO') || fly.up; flyIn.down = k('KeyP') || fly.down; flyIn.boost = k('Space') || k('ShiftLeft') || k('ShiftRight') || fly.boost; /* 2026-12-25: Space speeds up (walking and flying), E up, Q/C down */ flyIn.land = false;
    if (lib.busy && st.mode === 'flying') { flyIn.x = flyIn.y = 0; flyIn.up = flyIn.down = false; }
    flyIn.flyTo = st.flyTo; st.flyTo = null;
    F.update(dt, flyIn);
    if (st.R) { st.R.holder.visible = false; st.R.cane.visible = false; }
    W.holder.position.copy(F.pos); W.holder.rotation.set(0, F.pose.yaw, 0);
    velW.copy(F.vel || velW.set(0, 0, 0));
    W.update(dt, { vel: velW, pose: F.pose });
    // library.js keeps its own idea of where he is (the people step aside, the camera resumes from here)
    lib.pos.x = F.pos.x; lib.pos.z = F.pos.z;
    if (st.fx) { const dy = F.pose.yaw - lastYaw; st.fx.flight({ pos: F.pos, vel: velW, turn: Math.atan2(Math.sin(dy), Math.cos(dy)) / Math.max(dt, 1e-4), lantern: seedPos(), height: F.pos.y - (F.landingTarget ? F.landingTarget.y : 0) }); }
    lastYaw = F.pose.yaw;
    if (F.state === 'landed') startRevert();                    // T / land(), or a flyTo that lands
    else if (st.mode === 'landing' && F.state === 'flying' && !F.landingTarget.valid) st.mode = 'flying';   // nowhere to come down: he keeps hovering
  }
  function stepRevert(dt) {
    const W = st.W, R = st.R, D = st.dur; st.t += dt; const u = Math.min(st.t / D, 1);
    const top = floorY;
    // the mask runs back down: the traveller from the head down, the Warden gone; the staff becomes the stick again
    const sweep = ss(0, .65, u); U.body.uCut.value = lerp(top + 2.2, top - .1, sweep); U.wBody.uCut.value = U.body.uCut.value;
    const back = ss(.35, .85, u); U.wStaff.uCut.value = lerp(.7, -1.05, back); U.cane.uCut.value = lerp(.2, -1.05, back);
    W.setGlow(1 - sweep, 1 - ss(0, .3, u), 1 - back, 1 - sweep);
    rowanPose(dt, (1 - u) * .4);
    W.holder.position.copy(place.position); W.holder.rotation.set(0, yaw0, 0);
    R.cane.updateMatrixWorld(true);
    W.update(dt, { fromK: ss(0, .6, u), staffAt: R.cane.matrixWorld });
    if (u >= 1) finishRevert();
  }
  if (lib.onFrame) lib.onFrame(frame);
  else { let last = performance.now(); const raf = (n) => { frame(Math.min(.05, (n - last) / 1000)); last = n; requestAnimationFrame(raf); }; requestAnimationFrame(raf); }

  /* ---------- the public mode, and its event ---------- */
  function pubMode() {
    const m = st.mode;
    if (m === 'loading' || m === 'transform') return 'transforming';
    if (m === 'revert') return 'reversing';
    if (m === 'landing' || (m === 'flying' && st.flight && st.flight.state === 'landing')) return 'landing';   /* a flyTo landing runs inside the flight */
    if (m === 'flying') return 'flying';
    return 'walk';
  }
  const modeFns = new Set(); let lastPub = 'walk';
  function syncMode() {
    const to = pubMode(); if (to === lastPub) return; const from = lastPub; lastPub = to;
    for (const fn of modeFns) { try { fn(to, from); } catch (e) { console.warn('rowan onMode', e); } }
    dispatchEvent(new CustomEvent('rowan:mode', { detail: { to, from } }));
  }
  /* ---------- the staff tip and the aim (rowan-combat.js) ---------- */
  const aimV = new THREE.Vector3();
  function staffTip(out) {
    if (!out) return null;
    if (st.W && st.W.holder.visible && st.mode !== 'walk' && st.mode !== 'off') return out.copy(seedPos());
    if (st.R && st.R.cane && people.player === st.R) { st.R.cane.updateMatrixWorld(); return out.setFromMatrixPosition(st.R.cane.matrixWorld); }   /* the stick's grip end: its top */
    return null;
  }
  function aim() { const p = pubMode(); if (p !== 'flying' && p !== 'landing') return null; return camera.getWorldDirection(aimV); }

  /* ---------- double-click while flying: fly to the point under the pointer ---------- */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), hits = [], cands = [], nW = new THREE.Vector3(), nM = new THREE.Matrix3();
  function gather(o) {                       /* the room's own still meshes: not the people, not him, nothing hidden or skinned */
    if (!o.visible || o === host || o.userData.noFlyTo || (st.W && o === st.W.holder) || (st.R && (o === st.R.holder || o === st.R.cane))) return;
    if (o.isMesh && !o.isSkinnedMesh) cands.push(o);
    for (const c of o.children) gather(c);
  }
  const dbl = (e) => {
    if (st.mode !== 'flying' || !st.flight || st.flight.state !== 'flying' || locked()) return;
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2);
    ray.setFromCamera(ndc, camera); ray.far = 60; hits.length = 0; cands.length = 0; for (const c of scene.children) gather(c);
    ray.intersectObjects(cands, false, hits); const h = hits.length ? hits[0] : null;
    const P = h ? h.point : tmp.copy(ray.ray.direction).multiplyScalar(14).add(ray.ray.origin);
    let x = P.x, y = P.y, z = P.z;
    if (h && h.face) {
      nW.copy(h.face.normal).applyMatrix3(nM.getNormalMatrix(h.object.matrixWorld)).normalize();
      if (nW.y > .7) y += 1.1;                                       /* a floor, a desk top, the gallery: hover above it */
      else { x += nW.x * .9; y += nW.y * .9; z += nW.z * .9; }      /* a wall or a shelf: stop short of it */
    }
    st.flyTo = { x, y, z, land: false };
    e.preventDefault(); e.stopPropagation();
  };
  renderer.domElement.addEventListener('dblclick', dbl, true);

  const api = {
    get mode() { return pubMode(); }, get state() { return st.mode; }, get ready() { return !!st.R && people.player === st.R; },
    onMode(fn) { if (typeof fn !== 'function') return () => {}; modeFns.add(fn); return () => modeFns.delete(fn); },
    staffTip, aim, get rowan() { return st.R; }, get warden() { return st.W; }, get wardenReady() { return !!st.wReady; }, get wardenFailed() { return !!st.wFail; }, get flight() { return st.flight; }, get fx() { return st.fx; },
    get info() { return { mode: st.mode, t: +st.t.toFixed(3), dur: st.dur, cycles: st.cycles, lift: st.lift, err: st.lastErr && String(st.lastErr), reader: reader.holder.visible, player: people.player === st.R ? 'rowan' : 'reader' }; },
    transform, land, toggle, loadWarden: loadWardenRig, U, camHook: null, camDbg,
    flyTo(x, y, z, landThere = false) { st.flyTo = { x, y, z, land: landThere }; },
  };
  window.__rowan = api;
  return api;
}
