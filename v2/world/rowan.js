// Rowan, the traveller: a playable character for the essays library (an original design; models/rowan/).
// Drops into the Reader's slot. library.js loads the Reader as `cast.player` (me-model.js loadMe, motion 2) and each frame
// calls player.update(dt, { speed, stair, sit, look }, place) and plays snd.step on { foot }. loadRowan returns the same
// interface, so the page can use it in that slot: holder, update, dur, info, meta, actions, book.
// On top of the shared clips (the same CMU walk, run, idle, stairs, sit set as the Reader, retargeted to Rowan's own longer
// proportions by ref/avatar/rowan/build_motion.py), this module adds:
//  - the walking stick: a knotted walnut cane in his right hand, planted with his LEFT foot (the natural opposite-side
//    pattern), tip pinned to the floor while planted (no slide), swung forward with the left leg, carried off the floor at a
//    jog and on stairs, leaned beside the chair when he sits and taken up again when he stands; the right arm reaches it by
//    two-bone IK and the fist closes round the grip
//  - a slight forward lean while walking and a mild asymmetry (the stick side shoulder a touch lower)
//  - secondary motion: jacket hem (three spring bones), satchel (pendulum), hair (a small lagging spring)
//  - a wooden tap on each plant through the page's sound module (snd.cane if it has one, else a soft snd.step('wood')),
//    silent while the sound is off
// Speeds and easing for the page's walker are in ROWAN (25-35% faster than the Reader's 1.378 / 2.045 m/s): the clips keep
// their stride (longer legs: 1.58 m per two steps) and the cadence rises with speed (no playback-rate cheating).
import * as THREE from 'three';
import { loadMe } from './me-model.js';

export const ROWAN = {
  speed: { walk: 1.35, shift: 2.85, dash: 3.3, far: 1.5, stair: .95 },   // m/s, close to the pace his clips were made for, for the page's SPD table
  hand: .8,                                                                // size of both hands against the model
  accel: .28, decel: .24,                                                  // seconds to reach / lose most of the target speed
  cane: { length: 0, side: .24, ahead: .05, palmFwd: -.25, gripOut: .07, carryBack: .55, lift: .065, carryFrom: 2.05, carryTo: 2.3 },
  spring: { hem: [38, 5.5, .055], satchel: [22, 3.2, .09], hair: [55, 7, .02] },   // stiffness, damping, gain (rad per m/s^2)
};

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export async function loadRowan(scene, { base = 'models/ethan/', snd = null, reduce = false, ready = null } = {}) {
  // `ready` (a renderer): keep him off stage until his colours are on the graphics card; the page then shows him itself
  const colours = fetch(base + 'materials.json').then((r) => r.json()).then(paints); colours.catch(() => {}); // his colours download alongside his body, not after it
  const [player, mats] = await Promise.all([
    loadMe(scene, { url: base + 'ethan.meshopt.glb', meta: base + 'ethan.json', motion: 2, hidden: !!ready }),
    colours,
  ]);
  async function paints(table) {
  // ---- materials (me-model.js gave every part a plain material; Rowan's own maps and colours replace them by part name)
  const loader = new THREE.TextureLoader(), cache = new Map();
  const tex = (file, srgb, repeat) => { const k = file + srgb + repeat; if (!cache.has(k)) cache.set(k, loader.loadAsync(base + file).then((t) => {
    t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; })); return cache.get(k); };
  const mats = {};
  await Promise.all(Object.entries(table).map(async ([part, e]) => {
    const p = { color: new THREE.Color().setRGB(...(e.map ? [1, 1, 1] : e.color), THREE.SRGBColorSpace), roughness: e.roughness, metalness: e.metalness };
    if (e.map) p.map = await tex(e.map, true, !!e.repeat);
    if (e.normalMap) { p.normalMap = await tex(e.normalMap, false, !!e.repeat); p.normalScale = new THREE.Vector2(.7, .7); }
    if (e.ormMap) { p.roughnessMap = p.metalnessMap = await tex(e.ormMap, false, !!e.repeat); }
    if (e.emissiveMap) { p.emissiveMap = await tex(e.emissiveMap, true, false); p.emissive = new THREE.Color().setRGB(...e.emissive, THREE.SRGBColorSpace); p.emissiveIntensity = e.emissiveIntensity; }   /* a faint lift on his skin only: the lamps are deep orange */
    if (e.alphaTest) Object.assign(p, { alphaTest: e.alphaTest, transparent: part === 'Brows' || part === 'Lashes', depthWrite: false });
    if (part === 'Body' || part === 'Eyes') p.side = THREE.FrontSide; else p.side = THREE.DoubleSide;
    mats[part] = new THREE.MeshStandardMaterial(p);
  }));
  if (ready) for (const m of Object.values(mats)) for (const k of ['map', 'normalMap', 'roughnessMap', 'emissiveMap']) if (m[k]) ready.initTexture(m[k]);
  return mats;
  }
  const holder = player.holder; holder.name = 'rowan';
  holder.traverse((o) => { const m = o.isMesh && (mats[o.name] || mats[o.parent && o.parent.name]); if (m) { o.material = m; o.receiveShadow = true; o.frustumCulled = false; } });
  // ---- bones
  const bone = (n) => holder.getObjectByName(n);
  const B = { head: bone('head'), neck: bone('neck_01'), ua: bone('upperarm_r'), la: bone('lowerarm_r'), hd: bone('hand_r'), fl: bone('foot_l'), fr: bone('foot_r'), pel: bone('pelvis'),
    sp: [bone('spine_01'), bone('spine_02'), bone('spine_03')], clr: bone('clavicle_r'), hem: ['hem_l', 'hem_r', 'hem_b'].map(bone), sat: bone('satchel'), hair: bone('hair') };
  const fingers = ['index', 'middle', 'ring', 'pinky'].flatMap((f) => [1, 2, 3].map((k) => bone(`${f}_0${k}_r`))).filter(Boolean);
  const thumb = [1, 2, 3].map((k) => bone(`thumb_0${k}_r`)).filter(Boolean);
  // rest-pose measurements (the skeleton's bind pose): the fist centre and the cane's axis in the hand's frame, finger curl axes
  const skinned = []; holder.traverse((o) => { if (o.isSkinnedMesh) skinned.push(o); });
  const sk = skinned[0].skeleton; const saved = sk.bones.map((b) => [b.position.clone(), b.quaternion.clone()]); sk.pose(); for (const b of sk.bones) b.scale.set(1, 1, 1); holder.updateMatrixWorld(true);   /* pose() also writes the packed file's size factor into the root bone (it made him 17% too big): undo it */
  for (const n of ['hand_l', 'hand_r']) bone(n)?.scale.setScalar(ROWAN.hand); holder.updateMatrixWorld(true);   /* the modelled hands are too big for his body */
  const wp = (o) => o.getWorldPosition(V()), wpInto = (o, v) => o.getWorldPosition(v), hInv = new THREE.Matrix4().copy(B.hd.matrixWorld).invert();
  const iK = wp(bone('index_01_r')), pK = wp(bone('pinky_01_r')), mT = wp(bone('middle_02_r')), hP = wp(B.hd);
  const palm = V().subVectors(pK, iK).cross(V().subVectors(mT, hP)).normalize();     // toward the palm side (sign fixed below)
  const fist = iK.clone().add(pK).multiplyScalar(.5).lerp(mT, .35);
  const toPalmSign = palm.dot(V().subVectors(wp(bone('thumb_02_r')), hP)) > 0 ? 1 : -1; palm.multiplyScalar(toPalmSign);
  fist.addScaledVector(palm, .018);
  const gripLocal = fist.clone().applyMatrix4(hInv);
  const axisLocal = V().subVectors(pK, iK).normalize().transformDirection(hInv).normalize();
  const palmLocal = palm.clone().transformDirection(hInv); palmLocal.addScaledVector(axisLocal, -palmLocal.dot(axisLocal)).normalize();
  const basis = (a, p, m) => m.makeBasis(a, p, tmpC.crossVectors(a, p)), tmpC = V();
  const qLocInv = new THREE.Quaternion().setFromRotationMatrix(basis(axisLocal, palmLocal, new THREE.Matrix4())).invert();   /* hand-local grip frame */   // the cane runs from the index side out past the little finger
  const curl = fingers.concat(thumb).map((b) => { const d = V().subVectors(wp(b.children[0] || b), wp(b)); if (d.lengthSq() < 1e-8) d.copy(V().subVectors(wp(b), wp(b.parent))); d.normalize();
    const axW = d.clone().cross(palm).normalize(); const inv = Q().copy(b.getWorldQuaternion(Q())).invert(); return { b, ax: axW.applyQuaternion(inv).normalize() }; });
  // the free (left) hand: which way its palm faces and how each finger bends, so it can hang relaxed instead of clawed
  const HL = bone('hand_l'), LL = bone('lowerarm_l'), lF = ['index', 'middle', 'ring', 'pinky', 'thumb'].flatMap((f) => [1, 2, 3].map((k) => [bone(`${f}_0${k}_l`), f, k])).filter((x) => x[0]);
  const free = (() => { const iL = wp(bone('index_01_l')), pL = wp(bone('pinky_01_l')), pm = V().subVectors(pL, iL).cross(V().subVectors(wp(bone('middle_02_l')), wp(HL))).normalize();
    if (pm.dot(V().subVectors(wp(bone('thumb_02_l')), wp(HL))) < 0) pm.negate();
    const bend = { index: .13, middle: .18, ring: .22, pinky: .25, thumb: .04 }, dirOf = (b) => V().subVectors(wp(b.children[0]), wp(b)).normalize(), mid = dirOf(bone('middle_01_l'));
    return { palm: pm.clone().transformDirection(new THREE.Matrix4().copy(HL.matrixWorld).invert()), f: lF.map(([b, f, k]) => { const d = V().subVectors(wp(b.children[0] || b), wp(b)); if (d.lengthSq() < 1e-8) d.subVectors(wp(b), wp(b.parent)); d.normalize();
      const ax = d.cross(pm).normalize().applyQuaternion(Q().copy(b.getWorldQuaternion(Q())).invert()).normalize(); const q = b.quaternion.clone(); if (k === 1 && f !== 'middle') { /* close the gaps: each finger most of the way to the middle finger's line */ const to = dirOf(b).lerp(mid, f === 'thumb' ? .4 : .8).normalize(), W0 = b.getWorldQuaternion(Q()), PW = b.parent.getWorldQuaternion(Q()).invert(); q.copy(PW.multiply(Q().setFromUnitVectors(dirOf(b), to).multiply(W0))); }
      return { b, q: q.multiply(Q().setFromAxisAngle(ax, bend[f])) }; }), along: mid.clone().transformDirection(new THREE.Matrix4().copy(HL.matrixWorld).invert()) }; })();
  const lenU = wp(B.ua).distanceTo(wp(B.la)), lenL = wp(B.la).distanceTo(wp(B.hd));
  sk.bones.forEach((b, i) => { b.position.copy(saved[i][0]); b.quaternion.copy(saved[i][1]); }); holder.updateMatrixWorld(true);
  // ---- the cane: its own node (grip at the origin, tip at -Y * length), placed in world space every frame
  const reachMax = lenU + lenL + (ROWAN.cane.reach ?? .05);
  const caneLen = +(ROWAN.cane.length || player.meta?.cane?.length || .95);
  const cane = new THREE.Group(); cane.name = 'rowan-cane';
  for (const n of ['Cane', 'Ferrule']) { const o = holder.getObjectByName(n); if (o) { o.removeFromParent(); cane.add(o); /* both parts sit at the stick's own origin; a packed file keeps its size and offset on the node, so leave them */ } }
  if (player.meta?.cane?.model_length) cane.scale.setScalar(caneLen / player.meta.cane.model_length);
  scene.add(cane);
  // ---- state
  const S = { tip: V(), planted: false, have: false, lastL: V(), lastPel: V(), vPel: V(), aPel: V(), lFlat: false, lMin: 0, mode: 'walk', lean: V(), held: 1, k: 0,
    springs: { hem: B.hem.map(() => ({ x: 0, y: 0, vx: 0, vy: 0 })), sat: { x: 0, y: 0, vx: 0, vy: 0 }, hair: { x: 0, y: 0, vx: 0, vy: 0 } }, taps: 0, drift: 0 };
  const fwd = V(), right = V(), up = new THREE.Vector3(0, 1, 0), tmp = V(), tmp2 = V(), qa = Q(), qb = Q(), m4 = new THREE.Matrix4();
  const u1 = V(), u2 = V(), u3 = V(), u4 = V(), u5 = V(), u6 = V(), u7 = V(), u8 = V(), u9 = V(), u10 = V(), u11 = V(), u12 = V();
  const grip = V(), tipW = V(), wrist = V(), hNat = V(), tmp3 = V(), palmT = V(), qh0 = Q(), m4b = new THREE.Matrix4();
  const qc = Q();
  function setWorldQuat(b, qw) { b.parent.getWorldQuaternion(qc).invert(); b.quaternion.copy(qc.multiply(qw)); b.updateMatrixWorld(true); }
  function rotateWorld(b, axis, ang) { b.getWorldQuaternion(qa); qb.setFromAxisAngle(axis, ang); setWorldQuat(b, qb.multiply(qa)); }
  const t1 = V(), t2 = V(), t3 = V(), t4 = V(), t5 = V(), t6 = V(), t7 = V(), t8 = V(), t9 = V(), downY = new THREE.Vector3(0, -1, 0), qd = Q(), qe = Q();   /* per-frame scratch: nothing is allocated per frame */
  function aimBone(b, child, target) { // turn bone b so that its child's position lies on the line toward target
    const p = wpInto(b, t1), c = wpInto(child, t2); const from = c.sub(p).normalize(), to = t3.subVectors(target, p).normalize();
    b.getWorldQuaternion(qa); qb.setFromUnitVectors(from, to); setWorldQuat(b, qb.multiply(qa)); }
  function armIK(target, pole) { // two-bone IK: upperarm/lowerarm so the wrist reaches target, elbow toward pole
    const s = wpInto(B.ua, t4), d = t5.subVectors(target, s), L = Math.min(d.length(), (lenU + lenL) * .999), dn = d.normalize();
    const a = Math.acos(Math.min(1, Math.max(-1, (lenU * lenU + L * L - lenL * lenL) / (2 * lenU * L))));
    const pl = t6.subVectors(pole, s); pl.addScaledVector(dn, -pl.dot(dn)).normalize();
    const elbow = t7.copy(s).addScaledVector(dn, Math.cos(a) * lenU).addScaledVector(pl, Math.sin(a) * lenU);
    aimBone(B.ua, B.la, elbow); s.copy(wpInto(B.ua, t8)); aimBone(B.la, B.hd, t8.addScaledVector(dn, L)); }
  function reachable(t) { /* can the arm hold the grip with the tip at t? shoulder to grip against the arm plus the fist offset, with a margin */
    tmp.subVectors(hNat, t).normalize().multiplyScalar(caneLen).add(t); return wpInto(B.ua, tmp3).distanceTo(tmp) < reachMax; }
  function placeCane(g, t) { // grip g, tip t (world): the cane's -Y axis along g->t
    const dir = t9.subVectors(t, g).normalize(); qa.setFromUnitVectors(downY, dir);
    const inv = m4.copy(scene.matrixWorld).invert(); cane.position.copy(g).applyMatrix4(inv); cane.quaternion.copy(scene.getWorldQuaternion(qb).invert().multiply(qa)); }
  function spring(s, ax, ay, [k, c, g], d) { s.vx += (-k * s.x - c * s.vx - ax * g) * d; s.vy += (-k * s.y - c * s.vy - ay * g) * d; s.x += s.vx * d; s.y += s.vy * d;
    s.x = Math.max(-.5, Math.min(.5, s.x)); s.y = Math.max(-.5, Math.min(.5, s.y)); }

  // three's PropertyMixer writes a bone only when its clip value changes, so every bone adjusted here is put back to its clip
  // value before the next mixer update (otherwise the adjustments would pile up frame on frame on held stretches of a clip)
  const touched = [B.head, B.neck, B.ua, B.la, B.hd, B.clr, ...B.sp, ...B.hem, B.sat, B.hair, ...fingers, ...thumb, LL, HL, ...free.f.map((x) => x.b)].filter(Boolean), snap = touched.map(() => Q());
  let snapped = false;
  const inner = player.update;
  player.update = (dt, st, place) => {
    if (snapped) for (let i = 0; i < touched.length; i++) touched[i].quaternion.copy(snap[i]);
    // On the fitted model, acquire the initial foot locks from idle instead of the A-pose crossfade.
    const idleGrip = player.meta?.cane?.idleGrip;
    const atRest = idleGrip && !S.have && !st.sit && !st.stair && !st.speed;
    const r = inner(atRest ? 1 : dt, st, place); const d = Math.max(dt, 1e-4);
    for (let i = 0; i < touched.length; i++) snap[i].copy(touched[i].quaternion); snapped = true;
    holder.updateMatrixWorld(true);
    const yaw = holder.rotation.y; fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw)); right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    const P = holder.position, floorY = P.y, speed = st.speed || 0;
    // pelvis velocity and acceleration (for the springs)
    const pel = wpInto(B.pel, u1); if (!S.have) { S.lastPel.copy(pel); wpInto(B.fl, S.lastL); }
    const v = tmp.subVectors(pel, S.lastPel).divideScalar(d); if (v.length() > 8) v.set(0, 0, 0);
    S.aPel.lerp(tmp2.subVectors(v, S.vPel).divideScalar(d), 1 - Math.exp(-d * 12)); S.vPel.copy(v); S.lastPel.copy(pel);
    // posture: a slight forward lean when walking, the stick-side shoulder a touch lower
    const walkK = ss(.2, 1.2, speed) * (st.sit || st.stair ? 0 : 1);
    if (walkK > .001) { for (let i = 0; i < B.sp.length; i++) rotateWorld(B.sp[i], right, -.022 * walkK); }
    // he leans a little into the stick: the spine bends toward the right just enough for the hand to keep the grip (adapted every
    // frame from how far the arm had to reach), and the right shoulder sits a touch lower (the asymmetry of a stick user)
    const want = (S.need || 0) - .955 * (lenU + lenL); S.bend = Math.max(.012, Math.min(.11, (S.bend ?? .03) + want * d * 6));
    const bendK = st.sit ? 0 : 1 - S.k; rotateWorld(B.sp[1], fwd, S.bend * .5 * bendK); rotateWorld(B.sp[2], fwd, S.bend * .5 * bendK);
    if (B.clr) rotateWorld(B.clr, fwd, .05 * bendK);
    if (st.headDown) { rotateWorld(B.neck, right, -.22 * st.headDown); rotateWorld(B.head, right, -.2 * st.headDown); }   /* the transformation: he lowers his head */
    // ---- the free hand hangs easy: soft fingers, palm toward the thigh (not while he sits: those clips place it)
    S.free = (S.free ?? (st.sit ? 0 : 1)) + ((st.sit ? 0 : 1) - (S.free ?? 1)) * (1 - Math.exp(-d * 6));
    if (S.free > .01) {
      for (const { b, q } of free.f) b.quaternion.slerp(q, S.free);
      const ax = u9.subVectors(wpInto(HL, u10), wpInto(LL, u11)).normalize();
      if (S.free * (1 - walkK) > .01) { u12.copy(ax).lerp(u10.set(0, -1, 0).addScaledVector(right, -.1).addScaledVector(fwd, .12).normalize(), .6 * S.free * (1 - walkK)).normalize(); qb.setFromUnitVectors(ax, u12); LL.getWorldQuaternion(qa); setWorldQuat(LL, qb.multiply(qa)); ax.copy(u12); }   /* standing: the forearm hangs */
      u10.copy(free.along).transformDirection(HL.matrixWorld); u12.copy(u10).lerp(ax, .8 * S.free).normalize(); qb.setFromUnitVectors(u10, u12); HL.getWorldQuaternion(qa); setWorldQuat(HL, qb.multiply(qa));   /* no kink at the wrist */
      const pn = u12.copy(free.palm).transformDirection(HL.matrixWorld), to = u10.copy(right).addScaledVector(fwd, -.3);   /* his left side: the thigh is to its right */
      pn.addScaledVector(ax, -pn.dot(ax)).normalize(); to.addScaledVector(ax, -to.dot(ax)).normalize();
      const a = Math.atan2(u11.crossVectors(pn, to).dot(ax), pn.dot(to)) * S.free; S.twist = a;
      rotateWorld(LL, ax, a * .5); rotateWorld(HL, ax, a * .5);
    }
    // ---- the cane
    const mode = st.sit ? 'sit' : st.stair ? 'carry' : ss(ROWAN.cane.carryFrom, ROWAN.cane.carryTo, speed) > .5 ? 'carry' : 'walk';
    const lf = wpInto(B.fl, u2); const lv = u3.subVectors(lf, S.lastL).divideScalar(d); lv.y = 0; S.lastL.copy(lf);
    S.lMin = S.have ? Math.min(S.lMin + d * .05, lf.y - floorY) : lf.y - floorY;
    const lFlat = (lf.y - floorY) < S.lMin + .03 && lv.length() < .35;
    hNat.copy(gripLocal).applyMatrix4(B.hd.matrixWorld).addScaledVector(right, ROWAN.cane.gripOut);  /* the clip's fist, a little out from the thigh */
    if (idleGrip && mode === 'walk' && speed < .85) {
      // Leave room beside the longer coat. Keep the same planted tip and blend back into the arm swing.
      const aim = u5.copy(P).addScaledVector(right, idleGrip[0]).addScaledVector(fwd, idleGrip[1]);
      aim.y = hNat.y;
      hNat.lerp(aim, 1 - ss(.08, .85, speed));
    }
    const idleSpot = u4.copy(P).addScaledVector(right, ROWAN.cane.side).addScaledVector(fwd, .14); idleSpot.y = floorY;
    if (!S.have) { S.tip.copy(idleSpot); S.planted = true; S.have = true; }
    let carry = 0, sitK = 0;
    if (mode === 'walk') {
      if (speed < .12) { // standing: keep the tip planted; if it is far from beside the right foot, step it there
        if (S.tip.distanceTo(idleSpot) > .14 || !S.planted) { const k = 1 - Math.exp(-d * 7); S.tip.lerp(idleSpot, k); S.tip.y = floorY + Math.sin(Math.PI * Math.min(1, S.tip.distanceTo(idleSpot) / .3)) * .04; S.planted = false;
          if (S.tip.distanceTo(idleSpot) < .01) { S.tip.copy(idleSpot); S.planted = true; S.taps++; tap(); } }
      } else if (lFlat && !S.lifted && reachable(S.planted ? S.tip : tmp2.set(S.tip.x, floorY, S.tip.z))) { // the left foot is down: the tip is down and pinned, until the hand would have to leave it
        if (!S.planted) { S.tip.y = floorY; S.planted = true; S.taps++; tap(); }
      } else { // the left foot swings: the stick swings with it, a little to the right and just ahead of it
        if (lFlat && S.planted) S.lifted = true; else if (!lFlat) S.lifted = false;  /* once lifted for reach, it waits for the next stance */
        S.planted = false;
        const rel = u5.subVectors(lf, P); const ahead = Math.min(.2, rel.dot(fwd) + ROWAN.cane.ahead);
        const want = u6.copy(P).addScaledVector(fwd, ahead).addScaledVector(right, ROWAN.cane.side); want.y = floorY;
        const k = 1 - Math.exp(-d * 18); S.tip.x += (want.x - S.tip.x) * k; S.tip.z += (want.z - S.tip.z) * k;
        const lift = Math.min(1, (lf.y - floorY - S.lMin) / .08); S.tip.y = floorY + ROWAN.cane.lift * lift;
      }
    } else if (mode === 'carry') carry = 1;
    else sitK = st.sit.k;
    S.k += ((carry ? 1 : 0) - S.k) * (1 - Math.exp(-d * 8));
    // grip and tip: the stick's top sits in the fist, its length fixed; the arm reaches for the grip
    const held = mode === 'sit' ? 1 - ss(.38, .55, sitK) : 1;
    tipW.copy(S.tip);
    const toHand = u7.subVectors(hNat, tipW).normalize();
    grip.copy(tipW).addScaledVector(toHand, caneLen);                                     // on the line from the tip toward the natural hand
    if (S.k > .001) { /* carried: the stick trails a little behind, tip clear of the floor */
      const ct = u8.copy(fwd).multiplyScalar(-ROWAN.cane.carryBack).addScaledVector(up, -1).normalize().multiplyScalar(caneLen).add(hNat);
      grip.lerp(hNat, S.k); tipW.lerp(ct, S.k); }
    if (held > .001) {
      const w = held * (1 - .0 * S.k);
      // wrist target: grip minus the fist offset (with the hand turned so the cane leaves the fist along its axis)
      const caneDir = u9.subVectors(tipW, grip).normalize();
      /* the grip frame: the cane leaves the fist along its axis, the palm turned in toward his thigh (knuckles out, thumb forward) */
      palmT.copy(right).multiplyScalar(-1).addScaledVector(fwd, ROWAN.cane.palmFwd); palmT.addScaledVector(caneDir, -palmT.dot(caneDir)).normalize();
      const qh = qh0.setFromRotationMatrix(basis(caneDir, palmT, m4b)).multiply(qLocInv);
      const gOff = u10.copy(gripLocal).applyQuaternion(qh);
      wrist.copy(grip).sub(gOff.multiplyScalar(B.hd.getWorldScale(u11).x));
      const tgt = wpInto(B.hd, u11).lerp(wrist, w);
      const pole = wpInto(B.la, u12).addScaledVector(fwd, -.3).addScaledVector(right, .25);
      armIK(tgt, pole);
      setWorldQuat(B.hd, B.hd.getWorldQuaternion(qd).slerp(qh, w));
      for (let ci = 0; ci < curl.length; ci++) { const { b, ax } = curl[ci]; qa.setFromAxisAngle(ax, (thumb.includes(b) ? .95 : 1.25) * w); b.quaternion.multiply(qa); }
      holder.updateMatrixWorld(true);
      // place the cane from the actual fist (any IK shortfall shows as a tilt, never as a gap)
      const fistNow = u10.copy(gripLocal).applyMatrix4(B.hd.matrixWorld);
      if (!S.planted || S.k > .5) placeCane(fistNow, u11.copy(fistNow).addScaledVector(caneDir, caneLen));
      else { placeCane(fistNow, tipW); S.drift = Math.abs(fistNow.distanceTo(tipW) - caneLen); }
      S.reach = fistNow.distanceTo(S.tip); S.ikErr = fistNow.distanceTo(grip); S.need = wpInto(B.ua, u12).distanceTo(wrist); S.arm = lenU + lenL; S.wristErr = wpInto(B.hd, u12).distanceTo(wrist);
    }
    if (held < 1) { // seated: the stick leans against the chair, on his right
      const lg = u5.copy(P).addScaledVector(right, .46).addScaledVector(fwd, .1); lg.y = floorY + .84;
      const lt = u6.copy(P).addScaledVector(right, .54).addScaledVector(fwd, .3); lt.y = floorY; const lgt = u8.subVectors(lg, lt).normalize().multiplyScalar(caneLen).add(lt);
      const fistNow = u10.copy(gripLocal).applyMatrix4(B.hd.matrixWorld), k = 1 - held;
      placeCane(fistNow.lerp(lgt, k), u11.copy(tipW).lerp(lt, k));
      if (k > .99) { S.tip.copy(idleSpot); S.planted = true; }
    }
    // ---- secondary motion: springs driven by the pelvis acceleration in his own frame (forward, right)
    if (!reduce) {
      const af = S.aPel.dot(fwd), ar = S.aPel.dot(right), ay = S.aPel.y;
      for (let i = 0; i < S.springs.hem.length; i++) { const s = S.springs.hem[i]; spring(s, af + ay * .3, ar, ROWAN.spring.hem, d); const b = B.hem[i]; if (b) { rotateWorld(b, right, -s.x); rotateWorld(b, fwd, s.y); } }
      spring(S.springs.sat, af, ar + ay * .2, ROWAN.spring.satchel, d); if (B.sat) { rotateWorld(B.sat, right, -S.springs.sat.x); rotateWorld(B.sat, fwd, S.springs.sat.y); }
      spring(S.springs.hair, af, ar, ROWAN.spring.hair, d); if (B.hair) { rotateWorld(B.hair, right, -S.springs.hair.x); rotateWorld(B.hair, fwd, S.springs.hair.y); }
    }
    cane.visible = holder.visible;
    return r;
  };
  function tap() { if (!snd) return; if (snd.cane) snd.cane(); else if (snd.step) snd.step('wood'); }   // wood on stone; silent unless the page's sound is on (snd checks)
  player.cane = cane; player.rowan = { state: S, config: ROWAN, caneLen, bones: B };
  window.__chars = Object.assign(window.__chars || {}, { rowan: true });
  return player;
}
