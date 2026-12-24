// cp15 movement study B: an authored, footstep-driven walk for the MPFB game_engine rig (thigh/calf/foot/ball, spine_01-03, neck_01, head, upperarm/lowerarm/hand).
// One authority for movement: the body point B (from the caller's controller) is the only thing that travels; the feet are planted
// on the floor by plan and never move while they bear weight; legs are solved with two-bone IK to those plants; heading changes
// only through steps (no spinning on two planted feet). Key poses per step, in step phase u (0 = this foot's heel strike):
//   contact u=0 (heel down, toes up 16°, leading knee ~170°) · down u≈.12 (pelvis lowest, knee takes the load) · passing u≈.5
//   (stance leg under the hips, pelvis highest) · up/heel-off u≈.75 · toe-off u≈1.24 (other foot already down) · swing.
// Upper body: the caller's base pose (an idle clip) plus authored layers: pelvis yaw/list, spine counter-rotation, arm swing with
// elbow and wrist lag, a stabilised head that can look at things (eyes may lead). Small built-in left/right asymmetry.
import * as THREE from 'three';
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), X_AX = new THREE.Vector3(1, 0, 0);
const ss = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const s5 = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * x * (x * (6 * x - 15) + 10); };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const fwdOf = (h, o = V()) => o.set(Math.sin(h), 0, Math.cos(h)), leftOf = (h, o = V()) => o.set(Math.cos(h), 0, -Math.sin(h));
const qAxis = (ax, a) => Q().setFromAxisAngle(ax, a), qYaw = (a) => qAxis(UP, a);

export const DEFAULTS = {
  width: .082,          // feet either side of the line of travel (m)
  toeOut: .11,          // radians, each foot turned out
  hsPitch: .30, toPitch: .80,   // toes up at heel strike / foot pitch at toe-off (rad)
  lift: .095,           // ankle lift in swing above the straight line (m)
  bob: .010, sway: .022, surge: .010,   // pelvis: half vertical travel, side shift toward the stance foot, fore-aft surge (m) at 1.1 m/s
  pelvisYaw: .075, pelvisList: .045, crouch: .008,   // rad, rad, m lower than standing while walking
  armFwd: .19, armBack: .15, elbow: .0, elbowFwd: .16, wristLag: .10, armOut: .07,
  spineCounter: .7, lean: .045, headPitch: .05,
  asym: { l: { step: 1.0, arm: 1.0 }, r: { step: 1.035, arm: .86 } },   // the right step a touch longer in time, the right arm swings less
  maxReach: .994,       // fraction of leg length the IK may use (no locked knees)
  preSwing: .03,        // reach given up by the trailing leg through the heel rise (knee bends before toe-off, hips lowest in double support)
};
const CAD = (v) => Math.min(.72, Math.max(.50, .70 - .13 * v));   // step time (s) at speed v: ~104 steps/min at 1.1 m/s, slower when slow

export class Gait {
  constructor(root, opt = {}) {
    this.o = { ...DEFAULTS, ...opt }; this.root = root;
    const g = (n) => root.getObjectByName(n); this.b = {};
    for (const n of ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head']) this.b[n] = g(n);
    for (const s of 'lr') for (const n of ['thigh', 'calf', 'foot', 'ball', 'clavicle', 'upperarm', 'lowerarm', 'hand']) this.b[n + '_' + s] = g(n + '_' + s);
    this.ready = false; this.t = 0; this.events = [];
  }
  // capture rest facts from the base pose with the body at its origin facing +z (call once, after the base clip has posed the rig)
  calibrate(bodyPos = V(), bodyYaw = 0) {
    this.root.updateMatrixWorld(true); const b = this.b, inv = qYaw(-bodyYaw), wp = (o) => o.getWorldPosition(V()), wq = (o) => o.getWorldQuaternion(Q());
    this.sc = new THREE.Vector3(); this.b.pelvis.matrixWorld.decompose(V(), Q(), this.sc); this.sc = this.sc.x;
    this.H0 = wp(b.pelvis).y; this.feet = {}; this.base = {};
    const legs = {}; for (const s of 'lr') legs[s] = { L1: wp(b['calf_' + s]).distanceTo(wp(b['thigh_' + s])), L2: wp(b['foot_' + s]).distanceTo(wp(b['calf_' + s])), lat: wp(b['foot_' + s]).sub(bodyPos).dot(leftOf(bodyYaw)) };
    const hl0 = wp(b.thigh_l), hr0 = wp(b.thigh_r), pq0 = wq(b.pelvis);
    // feet from the bind pose (soles flat on the floor): the idle clip has one heel raised, which would plant that foot on tiptoe
    const saved = []; this.root.traverse((o) => { if (o.isBone) saved.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]); });
    let sk = null; this.root.traverse((o) => { if (o.isSkinnedMesh && !sk) sk = o.skeleton; }); sk.pose(); this.root.updateMatrixWorld(true);
    let floorY = Infinity; for (const s of 'lr') floorY = Math.min(floorY, wp(b['ball_' + s]).y - .0056 / 1);
    for (const s of 'lr') {
      const A = wp(b['foot_' + s]), Bl = wp(b['ball_' + s]), qfw = wq(b['foot_' + s]), qbw = wq(b['ball_' + s]);
      const restYaw = 0, qf = qYaw(-restYaw).multiply(qfw.clone()), qb = qbw.clone();
      const heelW = new THREE.Vector3(A.x, floorY, A.z).add(V().set(0, 0, -.045)), ballW = new THREE.Vector3(Bl.x, floorY, Bl.z);
      const toL = (p) => p.clone().sub(A).applyQuaternion(qfw.clone().invert()).divideScalar(this.sc);
      this.feet[s] = { qf, qb, heelL: toL(heelW), ballL: toL(ballW), ankH: A.y - floorY, ...legs[s] };
    }
    for (const [o, p, q, sc] of saved) { o.position.copy(p); o.quaternion.copy(q); o.scale.copy(sc); } this.root.updateMatrixWorld(true);
    // the idle stands with its weight on one hip: level the pelvis (both hip joints at one height, square to the facing) for the walk's base
    this.twist = {}; for (const s of 'lr') {   // the CMU idle holds its palms forward: the forearm twist that turns each palm to face the thigh
      const la = b['lowerarm_' + s], hd = b['hand_' + s], g = (n) => this.root.getObjectByName(n + '_' + s);
      if (!g('index_01') || !g('pinky_01') || !g('middle_01')) { this.twist[s] = 0; continue; }
      const ax = wp(hd).sub(wp(la)).normalize(), across = wp(g('index_01')).sub(wp(g('pinky_01'))), along = wp(g('middle_01')).sub(wp(hd));
      let n = along.clone().cross(across).normalize(); if (s === 'r') n.negate();   // palm normal
      const inward = leftOf(bodyYaw).multiplyScalar(s === 'l' ? -1 : 1), proj = (v) => v.clone().sub(ax.clone().multiplyScalar(v.dot(ax))).normalize();
      const pn = proj(n), pi = proj(inward); let ang = Math.acos(Math.max(-1, Math.min(1, pn.dot(pi)))); if (pn.clone().cross(pi).dot(ax) < 0) ang = -ang;
      this.twist[s] = ang * .8;   // most of the way: a relaxed hand turns slightly forward
    }
    const c = hl0.clone().sub(hr0).normalize(), want = leftOf(bodyYaw);
    this._basePelvisQ = inv.clone().multiply(Q().setFromUnitVectors(c, want).multiply(pq0));
    this._headBaseQ = { h: inv.clone().multiply(wq(b.head)) };   // the head's rest turn, captured facing +z (cp15 fix: captured lazily on the first frame it took that frame's facing, and in the library he looked backwards)
    this.ready = true; return this;
  }
  // start standing: both feet planted beside the body
  standAt(pos, yaw) {
    this.yaw = yaw; this.t = 0; this.pos = pos.clone(); this.vel = V(); this.state = 'stand'; this.look = { yaw: 0, pitch: 0, eyes: 0 }; this.lookT = { yaw: 0, pitch: 0 };
    this.plants = {}; for (const s of 'lr') this.plants[s] = this._plantNear(s, pos, yaw, 0, s === 'r' ? .02 : -.015, s === 'r' ? .05 : 0);
    this.swing = null; this.lastLand = { side: 'r', t: -10 }; this.next = 'l'; this.idleT = 0; this.weight = 0; return this;
  }
  // start standing where the feet already are (after a clip: standing up from the chair, off the stairs): no jump at the hand-over
  standFrom(pos, yaw) {
    this.standAt(pos, yaw); const b = this.b;
    for (const s of 'lr') { const A = b['foot_' + s].getWorldPosition(V()), q = b['foot_' + s].getWorldQuaternion(Q()).multiply(this.feet[s].qf.clone().invert());
      const fy = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x)), qf = this._footQ(s, fy, 0);
      const heel = A.clone().add(this.feet[s].heelL.clone().multiplyScalar(this.sc).applyQuaternion(qf)); heel.y = 0; this.plants[s] = { heel, yaw: fy, t: this.t, k: 1 }; }
    return this;
  }
  _plantNear(s, pos, yaw, fwd, fwdExtra = 0, toeExtra = 0) { // heel point for side s next to body point pos (feet apart, toes out)
    const sg = s === 'l' ? 1 : -1, F = this.feet[s], fy = yaw + sg * (this.o.toeOut + toeExtra);
    const heel = pos.clone().add(leftOf(yaw).multiplyScalar(sg * Math.max(this.o.width, Math.abs(F.lat) * .62))).add(fwdOf(yaw).multiplyScalar(fwd + fwdExtra - .06)); heel.y = 0;
    return { heel, yaw: fy, t: this.t, k: 1 };
  }
  _footQ(s, fy, p) { return qYaw(fy).multiply(qAxis(X_AX, -p)).multiply(this.feet[s].qf); }   // bind-pose feet point straight ahead: the plant's yaw carries the toe-out
  _toeQ(s, fy, p) { return qYaw(fy).multiply(qAxis(X_AX, -p)).multiply(this.feet[s].qb); }   // pitch about the foot's own side axis, then the yaw (cp15 fix: the yawed axis was turned twice)
  // the stance foot of side s at time t: ankle position, foot and toe rotation, pivoting heel -> flat -> ball
  _stance(s, t) {
    const pl = this.plants[s], o = this.o, F = this.feet[s], Ts = pl.Ts || .6, tau = t - pl.t;
    const flatQ = this._footQ(s, pl.yaw, 0), ankleFlat = pl.heel.clone().sub(F.heelL.clone().multiplyScalar(this.sc).applyQuaternion(flatQ));
    const ballG = ankleFlat.clone().add(F.ballL.clone().multiplyScalar(this.sc).applyQuaternion(flatQ));
    let p = 0, A;
    const hEnd = .16 * Ts, rise = pl.rise ?? Infinity, toff = pl.toff ?? Infinity;
    if (tau < hEnd && pl.fromSwing) { p = o.hsPitch * (1 - ss(tau / hEnd)) * pl.k; const q = this._footQ(s, pl.yaw, p); A = pl.heel.clone().sub(F.heelL.clone().multiplyScalar(this.sc).applyQuaternion(q)); return { A, q, qb: this._toeQ(s, pl.yaw, p), p, contact: 'heel' }; }
    if (t > rise) { const u = Math.min(1, (t - rise) / Math.max(.05, toff - rise)); const kNow = Math.min(1, .35 + (this.vel ? this.vel.length() : 0) / 1.1); p = -o.toPitch * Math.pow(u, 1.5) * kNow; if (t > toff) p = -o.toPitch * kNow * (1 - ss((t - toff) / .3)); /* push-off as strong as the current pace */ const q = this._footQ(s, pl.yaw, p); A = ballG.clone().sub(F.ballL.clone().multiplyScalar(this.sc).applyQuaternion(q)); return { A, q, qb: this._toeQ(s, pl.yaw, 0), p, contact: 'ball', ballG, bu: u }; }   // toes stay flat while the heel rises (bu: how far into the heel rise)
    return { A: ankleFlat, q: flatQ, qb: this._toeQ(s, pl.yaw, 0), p: 0, contact: 'flat', ballG };
  }
  // the caller moves the body point; we plan steps from where it will be. pred(dt) -> {pos, yaw} predicted dt seconds ahead.
  update(dt, body, pred, wantYaw) {
    const o = this.o; this.t += dt; this._dt = dt; const t = this.t; const v = body.vel.length();
    this.pos.copy(body.pos); this.vel.copy(body.vel);
    const sup = this.plants, ctr = sup.l.heel.clone().add(sup.r.heel).multiplyScalar(.5);
    const yawErr = wantYaw === undefined ? 0 : wrap(wantYaw - this.yaw), off = this.pos.clone().sub(ctr).setY(0).length();
    // begin a step when moving, when the body has drifted off its feet, or when it should face elsewhere
    if (!this.swing) {
      const need = v > .12 || off > .16 || Math.abs(yawErr) > .45;
      // the trailing foot also goes at once when it has fallen far behind (speeding up: the body outruns the step rhythm and the hips would have to sink)
      const fw = fwdOf(this.yaw), trail = Math.max(...['l', 'r'].map((s) => -sup[s].heel.clone().sub(this.pos).dot(fw)));
      if (need && (t - this.lastLand.t > (this.lastLand.Ts || 0) * .24 || (v > .3 && trail > .42))) this._startSwing(pred, v, wantYaw);
    } else if (this.swing) {
      const sw = this.swing, u = (t - sw.t0) / (sw.t1 - sw.t0);
      if (u < .7) this._aimSwing(sw, pred, wantYaw);   // late changes of mind still move the landing, until the last 30% of the swing
      if (t >= sw.t1) this._land(sw);
    }
    if (!this.swing && v < .05) this.idleT += dt; else this.idleT = 0;
    // body yaw follows the feet (no spin on planted feet): the stance foot's line, blended toward the swing foot's landing
    const fy = (s) => this.plants[s].yaw - (s === 'l' ? 1 : -1) * o.toeOut;
    let yb = Math.atan2(Math.sin(fy('l')) + Math.sin(fy('r')), Math.cos(fy('l')) + Math.cos(fy('r')));
    if (this.swing) { const sw = this.swing, u = ss((t - sw.t0) / (sw.t1 - sw.t0)), st = sw.side === 'l' ? 'r' : 'l', y1 = sw.yaw - (sw.side === 'l' ? 1 : -1) * o.toeOut; yb = fy(st) + wrap(Math.atan2(Math.sin(fy(st)) + Math.sin(y1), Math.cos(fy(st)) + Math.cos(y1)) - fy(st)) * (.5 + .5 * u); }
    this.yaw = this.yaw + wrap(yb - this.yaw) * Math.min(1, dt * 10);
    // look: head follows its target critically damped; eyes jump ahead (glances: eyes, then head, then shoulders)
    const lk = this.look, lt = this.lookT, kh = 1 - Math.exp(-dt * 7);
    lk.eyesYaw = (lk.eyesYaw ?? 0) + (wrap(lt.yaw) - (lk.eyesYaw ?? 0)) * (1 - Math.exp(-dt * 30));
    lk.yaw += (lt.yaw - lk.yaw) * kh; lk.pitch += ((lt.pitch || 0) - lk.pitch) * kh;
    return this.events.splice(0);
  }
  _startSwing(pred, v, wantYaw) {
    const o = this.o; let side = this.next;
    if (v < .2 && wantYaw !== undefined && this.t - this.lastLand.t > 1) { const e = wrap(wantYaw - this.yaw); if (Math.abs(e) > .45) side = e > 0 ? 'l' : 'r'; }   // a turn from standing opens with the foot on the turning side
    this.next = side; const other = side === 'l' ? 'r' : 'l', asym = o.asym[side];
    const Ts = CAD(Math.max(v, .2)) * asym.step, t0 = this.t;
    const pl = this.plants[side], st = this._stance(side, t0);
    const sw = { side, t0, t1: t0 + Math.max(.34, Ts * .78), Ts, fromA: st.A.clone(), fromQ: st.q.clone(), fromP: st.p, fromYaw: pl.yaw, k: Math.min(1, .35 + v / 1.1) };
    if (v > .25) { this.plants[other].rise = Math.min(this.plants[other].rise ?? Infinity, t0 + Ts * .42); this.plants[other].toff = t0 + Ts * 1.02; this.plants[other].k = this.plants[other].k ?? sw.k; }   // the stance foot's heel rises during this swing
    this._aimSwing(sw, pred, wantYaw); this.swing = sw; this.events.push({ type: 'lift', side, t: t0 });
  }
  _aimSwing(sw, pred, wantYaw) {
    const o = this.o, dt = Math.max(0, sw.t1 - this.t), P = pred(dt), vv = P.vel ? P.vel.length() : 0;
    let yaw = P.yaw; if (wantYaw !== undefined && vv < .2) { const e = wrap(wantYaw - this.yaw); yaw = this.yaw + Math.max(-.85, Math.min(.85, e)); }   // turning on the spot: up to ~50° per step
    const lead = Math.min(.42, vv * sw.Ts * .5);  // at heel strike the leading heel is half a step ahead of the body
    const pl = this._plantNear(sw.side, P.pos, yaw, lead, vv < .2 && sw.side === 'r' ? .05 : 0, vv < .2 ? .04 : 0);
    // never cross the feet: keep the landing at least 13 cm out to its own side of the standing foot (turns, sidesteps)
    const st = this.plants[sw.side === 'l' ? 'r' : 'l'].heel, sgn = sw.side === 'l' ? 1 : -1, lat = leftOf(yaw), d = pl.heel.clone().sub(st).dot(lat) * sgn;
    if (d < .13) pl.heel.add(lat.multiplyScalar(sgn * (.13 - d)));
    if (!sw.heel) { sw.heel = pl.heel; sw.yaw = pl.yaw; } else {   // a change of plan moves the landing smoothly (at most 1.4 m/s, 4 rad/s): the foot never jumps
      const dt = this._dt || 1 / 60, dv = pl.heel.clone().sub(sw.heel), m = dv.length(), lim = 1.4 * dt; sw.heel.add(m > lim ? dv.multiplyScalar(lim / m) : dv);
      const dy = wrap(pl.yaw - sw.yaw); sw.yaw += Math.max(-4 * dt, Math.min(4 * dt, dy)); }
    sw.lead = lead;
  }
  _land(sw) {
    const pl = { heel: sw.heel.clone(), yaw: sw.yaw, t: this.t, Ts: sw.Ts, fromSwing: true, k: sw.k };
    this.plants[sw.side] = pl; this.swing = null; this.lastLand = { side: sw.side, t: this.t, Ts: sw.Ts }; this.next = sw.side === 'l' ? 'r' : 'l';
    this.events.push({ type: 'heel', side: sw.side, t: this.t, k: sw.k });
  }
  _swingPose(sw, t) {
    const o = this.o, u = Math.min(1, Math.max(0, (t - sw.t0) / (sw.t1 - sw.t0)));
    const qEnd = this._footQ(sw.side, sw.yaw, o.hsPitch * sw.k), F = this.feet[sw.side];
    const Aend = sw.heel.clone().sub(F.heelL.clone().multiplyScalar(this.sc).applyQuaternion(qEnd));
    const A = sw.fromA.clone().lerp(Aend, .35 * u + .65 * ss(u)); A.y += o.lift * (.4 + .6 * sw.k) * Math.pow(Math.sin(Math.PI * Math.pow(u, .62)), 1.1) * ss(Math.min(1, u / .2));   /* eased out of the toe-off (it rose ~4 cm in the first frame) */   // the foot leaves at once and peaks early (knee folded in early swing)
    // pitch: from toe-off (toes behind) through level to toes up for the heel strike
    const pitch = u < .55 ? sw.fromP * (1 - ss(u / .55)) - .12 * Math.sin(Math.PI * u / .55) * sw.k : o.hsPitch * sw.k * ss((u - .55) / .45);
    const yaw = sw.fromYaw + wrap(sw.yaw - sw.fromYaw) * ss(u);
    const q = this._footQ(sw.side, yaw, pitch); return { A, q, qb: this._toeQ(sw.side, yaw, pitch + .12 * Math.sin(Math.PI * u)), u };
  }
  // pose the rig. Call after the base clip has posed it this frame (it supplies breathing, shoulders, hands).
  apply() {
    const o = this.o, b = this.b, t = this.t, v = Math.min(1.4, this.vel.length()), kv = Math.min(1.2, v / 1.1);
    const feet = {}; for (const s of 'lr') feet[s] = this.swing && this.swing.side === s ? { ...this._swingPose(this.swing, t), swing: true } : this._stance(s, t);
    // gait phase: u of the current step since the last heel strike (0..1), and which side bears weight
    const ls = this.lastLand, Ts = ls.Ts || .6, u = Math.min(1.6, (t - ls.t) / Ts), stanceSide = ls.side, sg = stanceSide === 'l' ? 1 : -1;
    const walking = kv > .05 || this.swing;
    // pelvis: body point, shifted toward the weight-bearing foot, low just after heel strike, high as the stance leg passes under
    const yaw = this.yaw, F = fwdOf(yaw), L = leftOf(yaw);
    const sup = feet[stanceSide].A, other = feet[stanceSide === 'l' ? 'r' : 'l'].A;
    const idleShift = this.idleT > 0 ? Math.min(1, this.idleT / .8) : 0;     // standing: weight settles onto one leg
    const bob = walking ? -o.bob * kv * Math.cos(2 * Math.PI * (Math.min(u, 1) - .12)) : 0;
    const swayW = walking ? o.sway * (.5 + .5 * kv) * Math.sin(Math.PI * Math.min(u, 1)) : 0;
    const P = this.pos.clone().setY(this.H0 - o.crouch * kv + bob - .006 * idleShift);
    P.add(L.clone().multiplyScalar(sg * swayW + (this.idleT > 0 ? .018 * idleShift : 0)));
    P.add(F.clone().multiplyScalar(walking ? o.surge * kv * Math.sin(2 * Math.PI * (u - .12)) : 0));
    this._setPelvis(P, yaw, walking ? -sg * o.pelvisYaw * kv * Math.cos(Math.PI * Math.min(u, 1)) : 0, walking ? sg * o.pelvisList * kv * Math.sin(Math.PI * Math.min(u, 1)) : (this.idleT > 0 ? .03 * idleShift : 0), o.lean * kv * .4);   // the swing side's hip drops
    // keep both feet within reach (no locked knees): measured from the real hip joints, lowered at once, let back up gently
    let drop = 0; for (const s of 'lr') { if (feet[s].swing && feet[s].u > .2 && feet[s].u < .88) continue; const hip = this.b['thigh_' + s].getWorldPosition(V()), A = feet[s].A, Lg = (this.feet[s].L1 + this.feet[s].L2) * (o.maxReach - (feet[s].contact === 'ball' ? o.preSwing * ss(feet[s].bu || 0) : 0));   /* cp15 review: the trailing knee pre-bends through the heel rise instead of staying locked and snapping 19 deg in one frame at toe-off */
      const dx = Math.hypot(hip.x - A.x, hip.z - A.z); if (dx < Lg) { const need = (hip.y - A.y) - Math.sqrt(Lg * Lg - dx * dx); if (need > drop) { drop = need; this._dbg = [s, feet[s].contact || 'swing', +dx.toFixed(3), +(hip.y - A.y).toFixed(3), +A.y.toFixed(3), +(feet[s].p || 0).toFixed(2)]; } } }
    this._drop = drop > (this._drop || 0) ? drop : (this._drop || 0) + (drop - (this._drop || 0)) * Math.min(1, this._dt * 8);
    if (this._drop > 1e-4) { const pv = this.b.pelvis; pv.position.copy(pv.parent.worldToLocal(P.clone().setY(P.y - this._drop))); pv.updateMatrixWorld(true); }
    // spine counter-rotation and lean; head stabilised and looking
    const pyaw = walking ? -sg * o.pelvisYaw * kv * Math.cos(Math.PI * Math.min(u, 1)) : 0;
    for (const [n, k] of [['spine_01', -.25], ['spine_02', -.35], ['spine_03', -.4]]) this._rotW(b[n], qYaw(pyaw * k * o.spineCounter * 1.4));
    this._rotW(b.spine_03, qAxis(L, o.lean * kv * .6));
    this._lookHead(yaw);
    for (const s of 'lr') this._leg(s, feet[s]);
    this._arms(u, stanceSide, kv, walking);
    return feet;
  }
  _wq(o) { return o.getWorldQuaternion(Q()); }
  _setWQ(o, q) { const p = o.parent ? this._wq(o.parent) : Q(); o.quaternion.copy(p.invert().multiply(q)); o.updateMatrixWorld(true); }
  _rotW(o, d) { this._setWQ(o, d.clone().multiply(this._wq(o))); }
  _setPelvis(P, yaw, dyaw, list, pitch) {
    const pv = this.b.pelvis, base = this._wq(pv), cur = Math.atan2(2 * (base.w * base.y + base.x * base.z), 1 - 2 * (base.y * base.y + base.x * base.x));
    // the base clip faces +z: turn it to the body's yaw, then the walk's own pelvis motion
    const q = qYaw(yaw + dyaw).multiply(qAxis(V().set(1, 0, 0), pitch)).multiply(this._basePelvisQ);
    const lq = qAxis(fwdOf(yaw + dyaw), list); this._setWQ(pv, lq.multiply(q));
    const parent = pv.parent; parent.updateMatrixWorld(true); pv.position.copy(parent.worldToLocal(P.clone())); pv.updateMatrixWorld(true);
  }
  _lookHead(yaw) {
    const b = this.b, lk = this.look, hb = this._headBaseQ;
    const L = leftOf(yaw + lk.yaw), tgt = qYaw(yaw + lk.yaw).multiply(qAxis(leftOf(0), this.o.headPitch + lk.pitch));
    const curH = this._wq(b.head), want = tgt.clone().multiply(hb.h);
    const d = want.clone().multiply(curH.clone().invert()); const dn = Q().slerp(d, .4); this._rotW(b.neck_01, dn);
    this._setWQ(b.head, want);
  }
  _leg(s, f) {
    const b = this.b, th = b['thigh_' + s], ca = b['calf_' + s], fo = b['foot_' + s], ba = b['ball_' + s], F = this.feet[s];
    const H = th.getWorldPosition(V()), K0 = ca.getWorldPosition(V()), A0 = fo.getWorldPosition(V());
    const L1 = F.L1, L2 = F.L2, D = f.A.clone().sub(H); const d = Math.min(Math.max(D.length(), Math.abs(L1 - L2) + 1e-4), (L1 + L2) * .9995), u = D.clone().normalize();
    const yaw = this.yaw, pole = fwdOf(yaw).add(leftOf(yaw).multiplyScalar((s === 'l' ? 1 : -1) * .12)).normalize();
    const vv = pole.clone().sub(u.clone().multiplyScalar(pole.dot(u))).normalize();
    const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(L1 * L1 - a * a, 0)), K = H.clone().add(u.clone().multiplyScalar(a)).add(vv.multiplyScalar(h)), A = H.clone().add(u.clone().multiplyScalar(d));
    this._rotW(th, Q().setFromUnitVectors(K0.clone().sub(H).normalize(), K.clone().sub(H).normalize()));
    const K1 = ca.getWorldPosition(V()), A1 = fo.getWorldPosition(V());
    this._rotW(ca, Q().setFromUnitVectors(A1.clone().sub(K1).normalize(), A.clone().sub(K1).normalize()));
    this._setWQ(fo, f.q); this._setWQ(ba, f.qb);
  }
  _arms(u, stanceSide, kv, walking) {
    const o = this.o, b = this.b, L = leftOf(this.yaw);
    for (const s of 'lr') {
      // an arm swings forward with the opposite leg: forward peak when the other foot strikes; a little behind the legs (lag)
      const ph = stanceSide === s ? Math.min(u, 1) : Math.min(u, 1) + 1, a = walking ? -Math.cos(Math.PI * (ph - .1)) : 0;   // +1 = forward: back as the same-side heel strikes, forward with the other
      const amp = (a > 0 ? o.armFwd : o.armBack) * kv * o.asym[s].arm, sw = a * amp;
      this._rotW(b['upperarm_' + s], qAxis(fwdOf(this.yaw), (s === 'l' ? 1 : -1) * o.armOut * (.4 + .6 * kv)));   // arms held a little out, clear of hips and shirt
      this._rotW(b['upperarm_' + s], qAxis(L, -sw));
      if (this.twist[s]) { const ax = b['hand_' + s].getWorldPosition(V()).sub(b['lowerarm_' + s].getWorldPosition(V())).normalize(); this._rotW(b['lowerarm_' + s], qAxis(ax, this.twist[s])); }
      const ae = walking ? -Math.cos(Math.PI * (ph - .2)) : 0;   // the elbow bends most just after the arm comes forward
      this._rotW(b['lowerarm_' + s], qAxis(L, -(o.elbow * (walking ? 1 : .55) + o.elbowFwd * kv * Math.max(0, ae))));
      const aw = walking ? -Math.cos(Math.PI * (ph - .1 - o.wristLag * 2)) : 0;
      this._rotW(b['hand_' + s], qAxis(L, -.07 * kv * aw));   // the hand follows the forearm a little late: fingers lead down-forward, never flick up
    }
  }
}

// a small path follower: the controller that moves the body point B with gentle acceleration, slowing for corners and stops
export class Mover {
  constructor(pos, yaw) { this.pos = pos.clone(); this.vel = V(); this.yaw = yaw; this.path = []; this.vmax = 1.1; this.acc = .9; this.dec = 1.0; this.delay = 0; }
  goTo(points, opts = {}) { this.path = points.map((p) => p.clone()); this.vmax = opts.v || 1.1; this.delay = opts.delay ?? .22; this.faceAt = opts.face; }
  remaining() { let d = 0, p = this.pos; for (const q of this.path) { d += p.distanceTo(q); p = q; } return d; }
  step(dt) {
    if (this.delay > 0 && this.path.length) { this.delay -= dt; return; }   // the weight shift before the first step
    if (!this.path.length) { this.vel.multiplyScalar(Math.max(0, 1 - dt * 6)); this.pos.addScaledVector(this.vel, dt); return; }
    const tgt = this.path[0], to = tgt.clone().sub(this.pos).setY(0), d = to.length(), rem = this.remaining();
    // corner speed: slow before a sharp turn
    let vc = this.vmax; if (this.path.length > 1) { const a = to.clone().normalize(), bb = this.path[1].clone().sub(tgt).setY(0).normalize(); const turn = Math.acos(Math.max(-1, Math.min(1, a.dot(bb)))); vc = Math.min(vc, Math.max(.45, this.vmax * (1 - turn / 2.2))); }
    const vStop = Math.sqrt(2 * this.dec * Math.max(0, rem - .05)), vCorner = this.path.length > 1 ? Math.sqrt(vc * vc + 2 * this.dec * d) : Infinity;
    const vt = Math.min(this.vmax, vStop, vCorner), sp = this.vel.length();
    const ns = sp < vt ? Math.min(vt, sp + this.acc * dt) : Math.max(vt, sp - this.dec * 1.4 * dt);
    const dir = d > 1e-4 ? to.normalize() : this.vel.clone().normalize();
    const cur = sp > 1e-3 ? this.vel.clone().normalize() : dir; const blend = cur.lerp(dir, Math.min(1, dt * 4)).normalize();   // gentle arcs, no instant direction flips
    this.vel.copy(blend.multiplyScalar(ns)); this.pos.addScaledVector(this.vel, dt);
    if (d < Math.max(.12, ns * dt * 2)) this.path.shift();
    if (sp > .05) this.yaw = Math.atan2(this.vel.x, this.vel.z);
  }
  predict(dt) {   // where B will be dt seconds from now, following the path with the current speed plan (coarse, 30 ms steps)
    const m = Object.assign(Object.create(Mover.prototype), { pos: this.pos.clone(), vel: this.vel.clone(), yaw: this.yaw, path: this.path.map((p) => p.clone()), vmax: this.vmax, acc: this.acc, dec: this.dec, delay: this.delay });
    for (let k = 0, n = Math.ceil(dt / .03); k < n; k++) m.step(Math.min(.03, dt - k * .03));
    return { pos: m.pos, yaw: m.vel.length() > .05 ? Math.atan2(m.vel.x, m.vel.z) : this.yaw, vel: m.vel };
  }
}
