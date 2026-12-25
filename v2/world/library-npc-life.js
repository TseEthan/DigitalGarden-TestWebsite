// Life for the library cast (essays.html?look=real&people=1): each reader now and then gets up, walks somewhere with a
// purpose (a book from a shelf, a fireside armchair, a stroll), and comes back. A grid A* over the room's own obstacle
// lists plans the walks; other people and the visitor are yielded to and planned around; seats and shelf slots are
// reserved so two people never want the same spot. The pose comes from me-model.js (the Reader's walk: distance-driven
// cadence, foot locking, stepping turns); this file adds the standing read, the reach into a shelf and the seat drop.
import * as THREE from 'three';

const V = THREE.Vector3, Q = THREE.Quaternion, PI = Math.PI;
const ang = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

/* ---------- the room (mirrors library.js; library.js may pass its own lists in opts.room) ---------- */
export const ROOM = {
  W: 8.5, L: 20, GLY: 5.2,
  // the six leather armchairs: x, z, turn (library.js armchair()). 1 and 2 are the visitor's fireside seats: never used here
  ARM: [[-5.15, -1.95, PI / 2 - .35], [-5.15, -.65, PI / 2 + .1], [-5.15, .7, PI / 2 - .1], [-5.15, 2, PI / 2 - .4], [-6.6, -5, PI * .75], [-6.6, 5, PI * .3]],
  VISITOR_SEATS: [1, 2],
  // low bookcases along the side walls (library.js line ~226): x of the spines, z centre; top shelf at .58
  CASES: [[1, -12], [1, -4], [1, 4], [1, 12], [-1, -12], [-1, 12]].map(([s, z]) => ({ s, z, x: s * (8.5 - .86), y: .58, h: .44, len: .88, level: 0 })),
  // the gallery's wall shelves (top shelf), one per bay
  GCASES: [-16, -8, 0, 8, 16].map((z) => ({ s: 1, z, x: 8.5 - .5, y: 5.2 + .06 + 2 * .38, h: .32, len: 2.5, level: 1 })),
  // the librarian's station (library-librarian.js): a box the cast walks around
  STATION: [-6.75, -5.25, 14.9, 17.5],
};

/* ---------- grid A* ---------- */
class Grid {
  constructor(x0, z0, x1, z1, cell, open) {
    this.x0 = x0; this.z0 = z0; this.c = cell; this.nx = Math.ceil((x1 - x0) / cell) + 1; this.nz = Math.ceil((z1 - z0) / cell) + 1;
    const n = this.nx * this.nz; this.o = new Uint8Array(n);
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) this.o[j * this.nx + i] = open(x0 + i * cell, z0 + j * cell) ? 1 : 0;
    this.g = new Float32Array(n); this.came = new Int32Array(n); this.seen = new Uint32Array(n); this.stamp = 0;
    this.heap = new Int32Array(n * 4); this.hf = new Float32Array(n * 4);
  }
  ci(x) { return clamp(Math.round((x - this.x0) / this.c), 0, this.nx - 1); }
  cj(z) { return clamp(Math.round((z - this.z0) / this.c), 0, this.nz - 1); }
  blockedBy(x, z, discs) { if (discs) for (const d of discs) if ((x - d[0]) ** 2 + (z - d[1]) ** 2 < d[2] * d[2]) return true; return false; }
  ok(x, z, discs) {
    const fi = (x - this.x0) / this.c, fj = (z - this.z0) / this.c;
    if (fi < 0 || fj < 0 || fi > this.nx - 1 || fj > this.nz - 1) return false;
    const i = Math.round(fi), j = Math.round(fj); return !!this.o[j * this.nx + i] && !this.blockedBy(x, z, discs);
  }
  line(ax, az, bx, bz, discs) { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / .07); for (let k = 1; k <= n; k++) { const t = k / n; if (!this.ok(ax + (bx - ax) * t, az + (bz - az) * t, discs)) return false; } return true; }
  nearest(x, z, discs, r = 10) {
    const i0 = this.ci(x), j0 = this.cj(z); let best = -1, bd = 1e9;
    for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) { const i = i0 + di, j = j0 + dj; if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) continue; const k = j * this.nx + i;
      if (!this.o[k]) continue; const cx = this.x0 + i * this.c, cz = this.z0 + j * this.c; if (this.blockedBy(cx, cz, discs)) continue; const d = (cx - x) ** 2 + (cz - z) ** 2; if (d < bd) { bd = d; best = k; } }
    return best;
  }
  // a path of points from a to b (both may sit just off the grid: the ends are joined straight)
  find(a, b, discs) {
    const S = this.nearest(a.x, a.z, discs), E = this.nearest(b.x, b.z, discs); if (S < 0 || E < 0) return null;
    const nx = this.nx, st = ++this.stamp, g = this.g, came = this.came, seen = this.seen, H = this.heap, F = this.hf; let hn = 0;
    const ei = E % nx, ej = (E / nx) | 0;
    const push = (k, f) => { let i = hn++; while (i > 0) { const p = (i - 1) >> 1; if (F[p] <= f) break; H[i] = H[p]; F[i] = F[p]; i = p; } H[i] = k; F[i] = f; };
    const pop = () => { const top = H[0], k = H[--hn], f = F[hn]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && F[c + 1] < F[c]) c++; if (F[c] >= f) break; H[i] = H[c]; F[i] = F[c]; i = c; } H[i] = k; F[i] = f; return top; };
    g[S] = 0; came[S] = -1; seen[S] = st; push(S, 0); let found = false;
    while (hn > 0 && hn < H.length - 9) {
      const k = pop(); if (k === E) { found = true; break; } const i = k % nx, j = (k / nx) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { if (!di && !dj) continue; const a2 = i + di, b2 = j + dj; if (a2 < 0 || b2 < 0 || a2 >= nx || b2 >= this.nz) continue; const n = b2 * nx + a2;
        if (!this.o[n] || (di && dj && (!this.o[j * nx + a2] || !this.o[b2 * nx + i]))) continue;
        if (discs && this.blockedBy(this.x0 + a2 * this.c, this.z0 + b2 * this.c, discs)) continue;
        const c = g[k] + (di && dj ? 1.4142 : 1); if (seen[n] !== st || c < g[n]) { seen[n] = st; g[n] = c; came[n] = k; push(n, c + Math.hypot(a2 - ei, b2 - ej)); } }
    }
    if (!found) return null;
    const pts = []; for (let k = E; k !== -1; k = came[k]) pts.push(new V(this.x0 + (k % nx) * this.c, a.y, this.z0 + ((k / nx) | 0) * this.c)); pts.reverse();
    pts[0] = new V(a.x, a.y, a.z); pts.push(new V(b.x, b.y, b.z));
    // pull the corners tight where the straight line stays clear
    const out = [pts[0]]; let i = 0;
    while (i < pts.length - 1) { let j = pts.length - 1; while (j > i + 1 && !this.line(pts[i].x, pts[i].z, pts[j].x, pts[j].z, discs)) j--; out.push(pts[j]); i = j; }
    return out;
  }
}

/* ---------- two-bone IK (world space) ----------
   Every input is copied into this solver's own vectors before any maths, so a caller's target or pole can never be
   overwritten mid-solve, and no other code shares these scratch objects. The middle joint goes into the plane of the
   pole (knees forward, elbows back and down), unreachable targets are clamped to a slightly bent limb (no stretching),
   and the end bone ends with the world rotation it had (or the one given). Returns the miss in metres. */
const IK = { a: new V(), b: new V(), c: new V(), t: new V(), p: new V(), d: new V(), u: new V(), m: new V(), x: new V(), y: new V(), e: new V(), qEnd: new Q(), q: new Q(), qw: new Q(), qp: new Q() };
function setWorldQ(o, qw) { o.parent.getWorldQuaternion(IK.qp); IK.qp.invert().multiply(qw); o.quaternion.copy(IK.qp); o.updateMatrixWorld(true); }
function ik2(A, B, C, target, pole, endQ = null) {
  const S = IK; S.t.copy(target); S.p.copy(pole);
  if (endQ) S.qEnd.copy(endQ); else C.getWorldQuaternion(S.qEnd);
  A.getWorldPosition(S.a); B.getWorldPosition(S.b); C.getWorldPosition(S.c);
  const la = S.a.distanceTo(S.b), lb = S.b.distanceTo(S.c);
  S.d.subVectors(S.t, S.a); const dist = S.d.length(); if (dist < 1e-5 || la < 1e-4 || lb < 1e-4) return 0; S.d.divideScalar(dist);
  const dc = clamp(dist, Math.abs(la - lb) + .01, (la + lb) * .995); IK.last = [dist, la, lb];
  S.u.copy(S.p).addScaledVector(S.d, -S.p.dot(S.d));
  if (S.u.lengthSq() < 1e-8) { S.u.subVectors(S.b, S.a); S.u.addScaledVector(S.d, -S.u.dot(S.d)); }
  if (S.u.lengthSq() < 1e-8) return S.c.distanceTo(S.t); S.u.normalize();
  const cosA = clamp((la * la + dc * dc - lb * lb) / (2 * la * dc), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
  S.m.copy(S.a).addScaledVector(S.d, la * cosA).addScaledVector(S.u, la * sinA);
  S.x.subVectors(S.b, S.a).normalize(); S.y.subVectors(S.m, S.a).normalize();
  S.q.setFromUnitVectors(S.x, S.y); A.getWorldQuaternion(S.qw); S.q.multiply(S.qw); setWorldQ(A, S.q);
  B.getWorldPosition(S.b); C.getWorldPosition(S.c); S.e.copy(S.a).addScaledVector(S.d, dc);
  S.x.subVectors(S.c, S.b).normalize(); S.y.subVectors(S.e, S.b).normalize();
  S.q.setFromUnitVectors(S.x, S.y); B.getWorldQuaternion(S.qw); S.q.multiply(S.qw); setWorldQ(B, S.q);
  setWorldQ(C, S.qEnd);
  return C.getWorldPosition(S.c).distanceTo(S.t);
}
export const _ik2 = ik2; // for the tests

/* ---------- the seated reading pose as an upper-body layer (standing read, carrying a book) ---------- */
const ARM = /^(clavicle|upperarm|lowerarm|hand|(thumb|index|middle|ring|pinky)_0\d)_[lr]$/;
function makeLayer(body, clip) {
  const T = [], pel = { bone: body.getObjectByName('pelvis') }; const qa = new Q(), qb = new Q(), qc = new Q();
  for (const tr of clip.tracks) {
    const m = /^(.+)\.quaternion$/.exec(tr.name); if (!m) continue; const bone = body.getObjectByName(m[1]); if (!bone) continue;
    const kind = m[1] === 'pelvis' ? 'pelvis' : ARM.test(m[1]) ? 'arm' : /^spine_0[123]$/.test(m[1]) ? 'spine' : /^(neck_01|head)$/.test(m[1]) ? 'head' : null; if (!kind) continue;
    const it = { bone, kind, interp: tr.createInterpolant(), first: m[1] === 'spine_01' }; if (kind === 'pelvis') Object.assign(pel, it); else T.push(it);
  }
  const dur = clip.duration;
  // wArm: arms and hands as when reading seated; wSpine: the chest held as it was in the chair; wHead: eyes on the page
  return (t, wArm, wSpine, wHead) => {
    if (wArm < .001 && wSpine < .001 && wHead < .001) return; const tt = ((t % dur) + dur) % dur;
    if (pel.interp) { const r = pel.interp.evaluate(tt); qb.fromArray(r).normalize(); }
    for (const it of T) {
      const w = it.kind === 'arm' ? wArm : it.kind === 'spine' ? wSpine : wHead; if (w < .001) continue;
      qa.fromArray(it.interp.evaluate(tt)).normalize();
      if (it.first && pel.interp) qa.premultiply(qb).premultiply(qc.copy(pel.bone.quaternion).invert()); // the chest's seated attitude, not the seated pelvis's tilt
      it.bone.quaternion.slerp(qa, w);
    }
  };
}

/* ---------- a shelf book: one object from shelf to hands and back ----------
   Origin at the bottom of the spine; +Z runs from the spine to the fore-edge, +Y up, X across the thickness. Closed it
   is one box (one draw call); opening shows the two hinged halves of exactly the same size, colour and spine. */
let PAGE_T = null;
function pageTexture() {
  if (PAGE_T || typeof document === 'undefined') return PAGE_T;
  const c = document.createElement('canvas'); c.width = 128; c.height = 128; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 128, 128);
  x.fillStyle = '#8f8578'; for (let i = 0; i < 15; i++) { const y = 14 + i * 7; x.fillRect(64 + 8, y, i % 5 === 4 ? 30 : 46, 2); }
  PAGE_T = new THREE.CanvasTexture(c); PAGE_T.colorSpace = THREE.SRGBColorSpace; return PAGE_T;
}
const PAGE_C = new THREE.Color('#e9dcc0');
// a box whose faces get a colour each (cover or pages) and, on one face, the printed page (uv in the right half)
function coloredBox(w, h, d, cx, cy, cz, faceCols, textFace) {
  const g = new THREE.BoxGeometry(w, h, d).translate(cx, cy, cz).toNonIndexed(); const n = g.attributes.position.count, col = new Float32Array(n * 3), uv = g.attributes.uv;
  for (let f = 0; f < 6; f++) for (let k = 0; k < 6; k++) { const i = f * 6 + k, c = faceCols[f]; col.set([c.r, c.g, c.b], i * 3);
    if (f === textFace) uv.setXY(i, .5 + uv.getX(i) * .5, uv.getY(i)); else uv.setXY(i, .2, .5); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
}
class Book {
  constructor(w, h, d, cover) {
    this.w = w; this.h = h; this.d = d; this.theta = 0;
    const C = new THREE.Color(cover), mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, map: pageTexture() });
    const g = this.g = new THREE.Group();
    // faces: +x, -x, +y, -y, +z (fore-edge), -z (spine side)
    this.closed = new THREE.Mesh(coloredBox(w, h, d, 0, h / 2, d / 2, [C, C, PAGE_C, PAGE_C, PAGE_C, C], -1), mat);
    this.parts = new THREE.Group(); this.parts.visible = false;
    this.parts.add(new THREE.Mesh(coloredBox(w, h, .004, 0, h / 2, -.002, [C, C, C, C, C, C], -1), mat));
    this.halves = [-1, 1].map((s) => { const hinge = new THREE.Group(); hinge.position.x = s * w / 4;
      const cols = s > 0 ? [C, PAGE_C, PAGE_C, PAGE_C, PAGE_C, C] : [PAGE_C, C, PAGE_C, PAGE_C, PAGE_C, C];
      hinge.add(new THREE.Mesh(coloredBox(w / 2, h, d, 0, h / 2, d / 2, cols, s > 0 ? 1 : 0), mat)); this.parts.add(hinge); return hinge; });
    g.add(this.closed, this.parts); g.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
  }
  setOpen(theta) { this.theta = theta; const o = theta > .002; this.closed.visible = !o; this.parts.visible = o; if (o) { this.halves[0].rotation.y = -theta; this.halves[1].rotation.y = theta; } }
  // where a palm holds it: the spine near the top, or behind a half's cover near the fore-edge (s = +1 right, -1 left)
  spineGrip(out) { return out.set(0, this.h * .88, -.035); }
  edgeGrip(s, theta, out) { const w4 = this.w / 4, px = w4 + .014, pz = this.d * .82, c = Math.cos(theta), sn = Math.sin(theta);
    return out.set(s * (w4 + px * c + pz * sn), this.h * .36, -px * sn + pz * c); }
}

// the instanced shelf books in the scene: find the gaps on each top shelf that a book fits in
function shelfSlots(scene, cases) {
  const ims = []; scene.traverse((o) => { if (o.isInstancedMesh && o.material && o.material.map && o.count > 40 && o.geometry.attributes.position.count === 24) ims.push(o); });
  const m4 = new THREE.Matrix4(), box = new THREE.Box3(), unit = new THREE.Box3(new V(-.5, 0, -.5), new V(.5, 1, .5)), slots = [];
  const occ = cases.map(() => []);
  for (const im of ims) for (let i = 0; i < im.count; i++) {
    im.getMatrixAt(i, m4); const y = m4.elements[13], x = m4.elements[12], z = m4.elements[14];
    cases.forEach((c, k) => { if (Math.abs(y - c.y) < .015 && Math.abs(x - c.x) < .25 && Math.abs(z - c.z) < c.len + .1) { box.copy(unit).applyMatrix4(m4); occ[k].push([box.min.z, box.max.z]); } });
  }
  cases.forEach((c, k) => {
    if (!occ[k].length) return; const iv = occ[k].sort((a, b) => a[0] - b[0]); let edge = c.z - c.len + .03;
    for (const [a, b] of iv.concat([[c.z + c.len - .03, 9]])) { if (a - edge > .075) { const z = (a + edge) / 2, w = Math.min(.05, a - edge - .028); slots.push({ c, z, w, h: c.h * .78, d: .17, level: c.level }); } edge = Math.max(edge, b); }
  });
  return slots;
}

/* ---------- one person ---------- */
const UP = new V(0, 1, 0);
let SEQ = 0;
// scratch for the pose pass only (updatePose and the helpers it calls; never handed to ik2 as anything but a copy)
const PALM_ = new V();
const R_ = { T: new V(), aim: new V(), a: new V(), b: new V(), c: new V(), d: new V(), e: new V(), f: new V(), g: new V(), tgt: new V(), pole: new V(), q1: new Q(), q2: new Q(), q3: new Q() };
const L_ = { T: new V(), a: new V(), b: new V(), c: new V(), q1: new Q(), q2: new Q(), q3: new Q() };
const P_ = { a: new V(), b: new V(), c: new V(), d: new V(), e: new V(), f: new V(), g: new V(), h: new V(), pole: new V(), tgt: new V(), q1: new Q(), q2: new Q(), q3: new Q(), m4: new THREE.Matrix4(), id: new Q() };
class Person {
  constructor(life, cfg, actor) {
    this.life = life; this.cfg = cfg; this.id = cfg.id; this.actor = actor; this.body = actor.holder.children[0]; this.idx = SEQ++;
    this.level = cfg.level || 0; this.y0 = this.level ? ROOM.GLY : 0;
    this.pos = new V(0, this.y0, 0); this.h = 0; this.v = 0; this.vWalk = (+actor.info('walk').natural_speed || 1.2) * .8;
    this.place = { position: new V(), rotation: { y: 0 } };
    this.sit = null; this.drop = 0; this.seat = null; this.layerT = Math.random() * 4; this.wArm = 0; this.wSpine = 0; this.wHead = 0;
    this.steps = []; this.path = null; this.pi = 0; this.goal = null; this.blockT = 0; this.errand = null; this.last = null; this.log = [];
    this.sitRead = actor.actions.sit_read; this.layer = makeLayer(this.body, this.sitRead.getClip());
    this.book = actor.book; this.bk = null; this.lean = 0; this.crouch = 0; this.lookW = 0; this.lookT = new V(); this.ikErr = [0, 0];
    this.LEG = ['l', 'r'].map((s) => ({ th: this.body.getObjectByName('thigh_' + s), ca: this.body.getObjectByName('calf_' + s), ft: this.body.getObjectByName('foot_' + s), ba: this.body.getObjectByName('ball_' + s) }));
    this.ARM = ['l', 'r'].map((s) => ['upperarm_', 'lowerarm_', 'hand_', 'middle_01_'].map((n) => this.body.getObjectByName(n + s)));
    this.spine = ['spine_01', 'spine_02', 'spine_03'].map((n) => this.body.getObjectByName(n));
    this.neck = this.body.getObjectByName('neck_01'); this.head = this.body.getObjectByName('head');
    this.pelvis = this.body.getObjectByName('pelvis'); this.handR = this.ARM[1][2];
    this.touch = []; this.body.traverse((o) => { if (o.isBone && (ARM.test(o.name) || /^(spine_0[123]|neck_01|head)$/.test(o.name))) this.touch.push(o); });
    this.touchQ = this.touch.map((o) => o.quaternion.clone());
    // the head looking level and straight ahead (standing idle, turned to face +Z): the reference a look-at turns from
    this.place.position.set(0, 0, 0); this.place.rotation.y = PI; for (let i = 0; i < 3; i++) actor.update(.3, { speed: 0, sit: null }, this.place);
    actor.holder.updateMatrixWorld(true); this.headRest = this.head.getWorldQuaternion(new Q()); this.ankleStand = this.LEG.map((L) => L.ft.getWorldPosition(new V()).y);
    this.measure();
    this.shiftF = 2 * PI / (7 + (this.idx * 2.3) % 5); this.restAt = 0;
    // their own manner, fixed per person (from the name, so it is the same every visit): how far off they notice the
    // visitor, how much room they like, how fast they walk, how long they pause before setting off, how often they look up
    let hsh = 2166136261; for (const ch of this.id) hsh = Math.imul(hsh ^ ch.charCodeAt(0), 16777619) >>> 0;
    const rr = (k) => ((Math.imul(hsh ^ (k * 2654435761), 2246822519) >>> 0) % 1000) / 1000;
    this.react = 2.3 + rr(1) * 1.3; this.space = .78 + rr(2) * .3; this.vWalk *= .9 + rr(3) * .2; this.pauseBefore = .3 + rr(4) * 1.1; this.ack = .25 + rr(5) * .5;
    this.threat = 0; this.avN = new V(); this.avSide = 0; this.lookV = 0; this.yielding = false; this.vCap = 0; this.pred = { tca: 9, dmin: 9, dist: 9 };
    this.nextAt = 0; this.away = false; this.tmp = new V(); this.tmp2 = new V(); this.fw = new V();
  }
  // where the pelvis sits in the holder's frame in the seated loop (holder at the origin, unturned)
  measure() {
    const a = this.actor; this.place.position.set(0, 0, 0); this.place.rotation.y = 0;
    for (let i = 0; i < 6; i++) a.update(.5, { speed: 0, sit: { k: 1, out: false } }, this.place);
    a.holder.updateMatrixWorld(true); const p = this.pelvis.getWorldPosition(new V()); this.pl = { x: p.x, z: p.z, y: p.y }; this.ankleSeat = this.LEG.map((L) => L.ft.getWorldPosition(new V()).y);
  }
  feetFor(seat, h) { const c = Math.cos(h), s = Math.sin(h); return new V(seat.px - (this.pl.x * c + this.pl.z * s), this.y0, seat.pz - (-this.pl.x * s + this.pl.z * c)); }
  fwd(h = this.h, out = this.fw) { return out.set(-Math.sin(h), 0, -Math.cos(h)); }
  note(s) { this.log.push([+this.life.t.toFixed(1), s]); if (this.log.length > 80) this.log.shift(); this.life.events.push([+this.life.t.toFixed(1), this.id, s]); if (this.life.events.length > 600) this.life.events.shift(); }

  /* ---- placing at home ---- */
  settle(seat) { // seated at once (load time)
    this.seat = seat; this.h = seat.h; this.pos.copy(this.feetFor(seat, seat.h)); this.sit = { k: 1, out: false }; this.drop = seat.drop || 0;
    if (this.book) this.book.visible = true;
  }
  standAt(spot) { this.seat = null; this.h = spot.h; this.pos.set(spot.x, this.y0, spot.z); this.sit = null; this.wArm = this.wSpine = this.wHead = 1; this.home = spot; }

  /* ---- steps: each returns true when done ---- */
  stepStand() { // swivel on the seat to the side that's free, then up
    let S = null, phase = '', t = 0, h0 = 0; // the seat they are in when this step starts (not when the errand was planned)
    return (dt) => {
      if (!S) { S = this.seat; if (!S) return true; phase = S.he !== S.h ? 'swivel' : 'up'; h0 = S.h; }
      if (phase === 'swivel') { t += dt / 1.3; this.h = h0 + ang(S.he - h0) * ease(t); this.pos.copy(this.feetFor(S, this.h)); if (t >= 1) { phase = 'up'; t = 0; } return false; }
      if (!this.sit.out && t < 8 && this.life.visitorNear(this, 1.3)) { t += dt; return false; } // let the visitor by first
      if (!this.sit.out) { if (this.life.token && this.life.token !== this) return false; this.life.token = this; this.sit.out = true; this.note('stand up'); }
      this.sit.k = Math.max(0, this.sit.k - dt / this.actor.dur('stand_up'));
      if (this.sit.k <= 0) { this.sit = null; this.seatLeft = S; this.seat = null; this.drop = 0; if (this.life.token === this) this.life.token = null; return true; }
      return false;
    };
  }
  stepSit(S) {
    let phase = 'down', t = 0, from = null;
    return this.bound((dt) => {
      if (phase === 'down') {
        if (!this.sit) { if (this.life.token && this.life.token !== this) return false; this.life.token = this; this.seat = S; this.sit = { k: 0, out: false }; this.drop = S.drop || 0; from = this.pos.clone(); this.note('sit at ' + S.name); }
        // the feet settle onto their seated marks during the first third of the sit (weight shifts before the hips go down)
        this.sit.k = Math.min(1, this.sit.k + dt / this.actor.dur('sit_down'));
        this.pos.lerpVectors(from, this.feetFor(S, this.h), ease(this.sit.k / .35));
        if (this.sit.k >= 1) { phase = S.he !== S.h ? 'swivel' : 'done'; t = 0; } return false;
      }
      if (phase === 'swivel') { t += dt / 1.3; this.h = S.he + ang(S.h - S.he) * ease(t); this.pos.copy(this.feetFor(S, this.h)); if (t >= 1) phase = 'done'; return false; }
      if (this.life.token === this) this.life.token = null; return true;
    });
  }
  stepGo(target, faceH = null) {
    let planned = false, pause = null;
    return (dt) => {
      if (pause === null) pause = this.v < .05 && !this.path ? this.pauseBefore * (.6 + .8 * this.life.rand(0, 1)) : 0;
      if (pause > 0) { pause -= dt; return false; } // a moment before setting off (their own)
      if (!planned) { planned = true; if (!this.plan(target)) { this.note('no route'); this.stuck = true; return true; } }
      if (this.path) return false;
      if (faceH == null) return true;
      const e = ang(faceH - this.h); if (Math.abs(e) < .03) return true; this.turnTo(faceH, dt); return false;
    };
  }
  stepWait(t) { return (dt) => (t -= dt) <= 0; }
  stepLayer(wArm, wSpine, wHead, dur = .9) {
    let t = 0, a0, s0, h0; return (dt) => { if (t === 0) { a0 = this.wArm; s0 = this.wSpine; h0 = this.wHead; } t = Math.min(1, t + dt / dur); const e = ease(t);
      this.wArm = a0 + (wArm - a0) * e; this.wSpine = s0 + (wSpine - s0) * e; this.wHead = h0 + (wHead - h0) * e; return t >= 1; };
  }
  stepFace(h) { return (dt) => { if (Math.abs(ang(h - this.h)) < .03) return true; this.turnTo(h, dt); return false; }; }
  stepBook(v) { return () => { this.bookOn = v; return true; }; }
  /* The shelf book, one continuous sequence (the book is the same object throughout):
     look at the spine, reach, take hold of the spine, pull it straight out along the shelf, bring it up while the
     other hand comes to it, open it, read, close it, lower it, slide it back into its own gap, let go, withdraw.
     The step only moves the phase weights; updatePose places the book and solves the hands against it. */
  stepShelf(slot, readFor, from = 'look') { return this.bound(this.stepShelf0(slot, readFor, from)); }
  bound(f) { f.bound = true; return f; } // a step tied to the exact spot it starts from
  stepShelf0(slot, readFor, from) {
    const PH = [['look', .55], ['reach', 1.15], ['grip', .3], ['pull', .95], ['lift', 1.35], ['open', 1.0], ['read', readFor], ['close', .9], ['lower', 1.35], ['push', .95], ['release', .25], ['withdraw', 1.0]];
    let i = PH.findIndex((x) => x[0] === from), t = 0;
    return (dt) => {
      const bk = this.bk || (this.bk = { slot, book: slot.book, held: false, reachW: 0, out: 0, carry: 0, open: 0, phase: '', contact: null, extra: this.lastExtra || 0 });
      const [name, D] = PH[i]; if (bk.phase !== name) { bk.phase = name; this.note('book ' + name); }
      t += dt; const u = clamp(t / D, 0, 1), e = ease(u);
      if (name === 'look') { this.lookW = .85 * e; }
      else if (name === 'reach') { bk.reachW = e; this.lean = LEAN * e; if (u > .5 && this.lastContact > .008) bk.extra = Math.min(.14, bk.extra + dt * .3); this.crouch = (CROUCH + bk.extra) * e; }
      else if (name === 'grip') { // a shorter reach bends the knees a little more until the palm is on the spine (up to a second)
        if (!bk.held && this.lastContact > .008 && bk.extra < .14 && t < 1) { bk.extra = Math.min(.14, bk.extra + dt * .3); this.crouch = CROUCH + bk.extra; return false; }
        if (!bk.held && u >= 1) { this.updatePose(0, null, true); bk.contact = this.lastContact; bk.held = true; this.life.held.add(bk.book); this.note('take book (palm to spine ' + (bk.contact * 100).toFixed(1) + ' cm)'); } }
      else if (name === 'pull') bk.out = e;
      else if (name === 'lift') { bk.carry = u; this.wArm = e; this.wSpine = .8 * e; this.wHead = e; this.lean = LEAN * (1 - e); this.crouch = (CROUCH + bk.extra) * (1 - e); this.lookW = .85 * (1 - e); }
      else if (name === 'open') bk.open = e;
      else if (name === 'read') { /* small head movement comes from the reading loop */ }
      else if (name === 'close') bk.open = 1 - e;
      else if (name === 'lower') { bk.carry = 1 - u; this.wArm = 1 - e; this.wSpine = .8 * (1 - e); this.wHead = 1 - e; this.lean = LEAN * e; this.crouch = (CROUCH + bk.extra) * e; this.lookW = .85 * e; }
      else if (name === 'push') bk.out = 1 - e;
      else if (name === 'release') { if (bk.held && u >= 1) { this.updatePose(0, null, true); bk.held = false; this.life.held.delete(bk.book); this.life.placeInSlot(slot); this.note('return book (palm to spine ' + (this.lastContact * 100).toFixed(1) + ' cm)'); } }
      else if (name === 'withdraw') { bk.reachW = 1 - e; this.lean = LEAN * (1 - e); this.crouch = (CROUCH + bk.extra) * (1 - e); this.lookW = .85 * (1 - e); }
      if (u < 1) return false;
      t = 0; i++; if (i < PH.length) return false;
      this.lastExtra = bk.extra; this.bk = null; this.lean = this.crouch = this.lookW = 0; return true;
    };
  }

  /* ---- planning and walking ---- */
  plan(target, strict = false) {
    const g = this.level ? this.life.gridU : this.life.grid; const discs = this.life.discs(this, .62);
    let path = g.find(this.pos, target, discs) || (strict ? null : g.find(this.pos, target, null));
    if (!path) return false; this.path = path; this.pi = 1; this.goal = target.clone(); this.blockT = 0; return true;
  }
  turnTo(h, dt) { const e = ang(h - this.h); const r = 1.7 * dt; this.h += clamp(e, -r, r); }
  walk(dt) {
    const P = this.path; if (!P) { this.v = Math.max(0, this.v - dt * 1.6); this.threat = Math.max(0, this.threat - dt * 1.2); return; }
    let tgt = P[this.pi]; const fx = tgt.x - this.pos.x, fz = tgt.z - this.pos.z; let dist = Math.hypot(fx, fz);
    if (dist < .25 && this.pi < P.length - 1) { this.pi++; tgt = P[this.pi]; dist = Math.hypot(tgt.x - this.pos.x, tgt.z - this.pos.z); }
    let rem = dist; for (let k = this.pi; k < P.length - 1; k++) rem += P[k].distanceTo(P[k + 1]);
    let want = Math.atan2(-(tgt.x - this.pos.x), -(tgt.z - this.pos.z));
    // the visitor has right of way. Seen coming (where they are, how they move, where that takes them), the walker
    // bends to the side it committed to, well before they meet, and slows; with no room to that side it slows to a
    // stop and lets them by (and, held up in a one-person passage, steps back to a waiting spot: see update)
    let give = 1; const kv = this.yielding ? 0 : this.avoid(dt);
    if (kv > .02) {
      P_.a.set(tgt.x - this.pos.x, 0, tgt.z - this.pos.z).normalize().addScaledVector(this.avN, kv * 1.8).normalize();
      if (this.life.clearAt(this.pos.x + P_.a.x * .45, this.pos.z + P_.a.z * .45, this.level) && this.life.clearAt(this.pos.x + P_.a.x * .25, this.pos.z + P_.a.z * .25, this.level) && !this.life.personAt(this, this.pos.x + P_.a.x * .45, this.pos.z + P_.a.z * .45, .6)) { want = Math.atan2(-P_.a.x, -P_.a.z); give = 1 - .5 * kv; }
      else give = clamp(1.1 - 1.5 * kv, 0, 1);
    }
    const err = ang(want - this.h);
    if (rem < .04 || (this.pi === P.length - 1 && dist < .04)) { this.path = null; this.v = 0; return; }
    // turn on the spot (stepping) for big turns, an arc otherwise; slow for corners, ease to a stop at the end
    const rate = this.v < .35 ? 1.7 : 1.15; this.h += clamp(err, -rate * dt, rate * dt);
    let vt = this.vWalk * clamp(1 - (Math.abs(err) - .25) / .9, 0, 1); vt = Math.min(vt, Math.sqrt(2 * .55 * Math.max(0, rem - .02)) + .05);
    vt *= give; if (this.vCap) vt = Math.min(vt, this.vCap);
    const block = this.life.blocked(this, rem); this.lastBlock = block;
    if (block) { vt = block === 'slow' ? Math.min(vt, .35) : 0; if (block !== 'slow') { this.blockT += dt; this.blockedFor = (this.blockedFor || 0) + dt; } } else this.blockT = Math.max(0, this.blockT - dt * 2);
    // blocked on and off for long (the way keeps closing as soon as they move): drop the errand rather than dither
    if (this.blockedFor > 18 && !this.givingUp && !this.waiting) { this.blockedFor = 0; this.giveUp(); return; }
    if (this.blockedFor > 30 && !this.givingUp) { this.blockedFor = 0; this.giveUp(); return; } // waited long enough: give the errand up
    if (this.blockT > (block === 'still' ? .7 : 1.6)) { this.blockT = 0; const keep = this.goal;
      // someone standing on the goal itself, or no way round them: pause where they are and wait for the way to clear
      // (no re-planning back and forth); otherwise plan a way round
      const onGoal = this.life.blockerNear(this, keep, 1.0);
      if (onGoal || !this.plan(keep, true)) { this.path = P; if (!this.waiting) { this.waiting = true; this.note('wait for the way to clear'); } }
      else { this.waiting = false; this.replans = (this.replans || 0) + 1; this.note('replan around ' + block); if (this.replans > 12 && !this.givingUp) this.giveUp(); } }
    if (!block && this.waiting) this.waiting = false;
    if (this.v > .3) this.replans = 0;
    const acc = vt > this.v ? .9 : 2.2; this.v += clamp(vt - this.v, -acc * dt, acc * dt);
    const step = Math.min(this.v * dt, Math.max(rem, 0)); this.fwd(); const nx = this.pos.x + this.fw.x * step, nz = this.pos.z + this.fw.z * step;
    const cl = this.life.clearAt;
    const last = P[P.length - 1], seatEnd = rem < .9 && !cl(last.x, last.z, this.level); // the last steps up to a chair are inside its clearance
    if (this.life.intoVisitor(this, nx, nz)) { this.v = 0; this.blockT += dt; this.life.stats.coreStops++; return; } // never a step into the visitor
    if (seatEnd || cl(nx, nz, this.level) || !cl(this.pos.x, this.pos.z, this.level)) { this.pos.x = nx; this.pos.z = nz; } else { this.v = 0; this.blockT += dt; } // never step into furniture
  }

  /* ---- per frame ---- */
  update(dt, visitor) {
    if (!this.yielding && !this.seat && !this.sit && this.life.t > (this.yieldCool || 0)) this.maybeYield();
    this.tuck = (this.tuck || 0) + clamp((this.tuckWant || 0) - (this.tuck || 0), -dt * .25, dt * .25);
    const s = this.steps[0]; if (s && s(dt)) { this.steps.shift(); if (!this.steps.length && (this.errand || this.givingUp)) this.finish(); }
    this.walk(dt);
    this.updatePose(dt, visitor);
  }
  /* ---- right of way: the visitor first ---- */
  // where the visitor will pass, relative to this person: their position now, their velocity, the time to the closest
  // approach (relative motion, so a walker meeting them counts its own walk) and how close that is
  sense() {
    const L = this.life, vis = L.visitor, vv = L.visitorV, pr = this.pred;
    if (L.vLevel !== this.level) { pr.dist = pr.dmin = 9; pr.tca = 9; pr.dx = pr.dz = 9; return pr; }
    this.fwd(); const dx = vis.x - this.pos.x, dz = vis.z - this.pos.z, rvx = vv.x - this.fw.x * this.v, rvz = vv.z - this.fw.z * this.v, r2 = rvx * rvx + rvz * rvz;
    const tca = r2 > 1e-3 ? clamp(-(dx * rvx + dz * rvz) / r2, 0, 4) : 0;
    pr.dx = dx; pr.dz = dz; pr.cx = dx + rvx * tca; pr.cz = dz + rvz * tca; pr.dist = Math.hypot(dx, dz); pr.dmin = Math.hypot(pr.cx, pr.cz); pr.tca = tca; pr.vs = Math.hypot(vv.x, vv.z);
    return pr;
  }
  // a walker's need to give way now (0..1, eased), and the side it gives way to (chosen once per meeting, kept)
  avoid(dt) {
    const pr = this.sense(), room = this.space + .3, L_ = this.life; let k = 0;
    if (pr.dist < this.react + .9 * pr.vs && pr.dmin < room && pr.tca < 3.2) k = (1 - pr.dmin / room) * clamp(1.25 - pr.tca / 3, 0, 1);
    const along = pr.dx * this.fw.x + pr.dz * this.fw.z; if (pr.dist < this.space + .2 && along > 0) k = Math.max(k, 1 - pr.dist / (this.space + .2));
    // coming up from behind (overtaking) or alongside and closing: make room too, before they are shoulder to shoulder
    const closing = pr.vs > .25 && pr.dist > .05 && -(pr.dx * (L_.visitorV.x - this.fw.x * this.v) + pr.dz * (L_.visitorV.z - this.fw.z * this.v)) / pr.dist > .12;
    if (closing && pr.dist < this.space + .8) k = Math.max(k, .9 * (1 - pr.dist / (this.space + .8)));
    if (this.threat < .02 && k > .05) {
      const rx = -this.fw.z, rz = this.fw.x, side = pr.cx * rx + pr.cz * rz; // the visitor's closest point: to my right if > 0
      this.avSide = this.level ? (Math.sign(rx) || 1) : side > .1 ? -1 : 1; // on the gallery always the shelf side
      this.life.stats.notices++; if (this.life.chance(this.ack * .6)) this.ackUntil = this.life.t + this.life.rand(.7, 1.4);
    }
    this.threat += clamp(k - this.threat, -dt * 1.2, dt * 3);
    this.avN.set(-this.fw.z * this.avSide, 0, this.fw.x * this.avSide);
    return this.threat;
  }
  // somewhere off the visitor's way: d metres along direction (x, z), a clear step all the way, nobody there
  freeSpot(x, z, d) {
    const L = this.life;
    for (let f = .2; f <= 1.001; f += .2) if (!L.clearAt(this.pos.x + x * d * f, this.pos.z + z * d * f, this.level)) return null;
    const tx = this.pos.x + x * d, tz = this.pos.z + z * d; if (this.level === 0 && !L.grid.ok(tx, tz)) return null;
    for (const q of L.people) if (q !== this && q.level === this.level && Math.hypot(q.pos.x - tx, q.pos.z - tz) < (q.seat ? .62 : .55)) return null;
    return new V(tx, this.y0, tz);
  }
  // how far a point is from the visitor's way ahead (the line they are walking, from where they are now)
  offLine(x, z) {
    const L = this.life, vis = L.visitor, vv = L.visitorV, s = Math.hypot(vv.x, vv.z); if (s < .2) return Math.hypot(x - vis.x, z - vis.z);
    const ux = vv.x / s, uz = vv.z / s, t = Math.max(0, (x - vis.x) * ux + (z - vis.z) * uz); return Math.hypot(x - vis.x - ux * t, z - vis.z - uz * t);
  }
  // standing in the visitor's way (or, walking, held up face to face with no room to pass): notice, glance, check the
  // room around, step aside (or back to a waiting spot), let them by, then carry on. A reader at the shelf with a
  // book open leans in to it instead; anyone mid-reach or mid-sit keeps still and the visitor goes round.
  maybeYield() {
    const L = this.life, pr = this.sense(); if (pr.dist > 4.5) { this.tuckWant = 0; return; }
    const walking = !!this.path, coming = pr.vs > .25 && pr.tca > .05 && pr.tca < 2.8 && pr.dmin < this.space * .85 && pr.dist < this.react + .8 * pr.vs;
    if (this.bk) { this.tuckWant = coming && this.bk.phase === 'read' ? 1 : this.tuckWant && pr.dist < 1.6 ? 1 : 0; return; }
    if (walking ? !(this.v < .12 && this.threat > .55 && pr.dist < 2.6 && (coming || pr.dist < 1.2)) : !coming) return;
    // where to: off their line, clear of furniture and people; the shortest turn first (a step forward or half aside
    // reads better than a turn on the spot), and never toward them
    const vv = L.visitorV, s = Math.max(pr.vs, 1e-3), ux = pr.vs > .2 ? vv.x / s : -pr.dx / Math.max(pr.dist, 1e-3), uz = pr.vs > .2 ? vv.z / s : -pr.dz / Math.max(pr.dist, 1e-3);
    let nx = -uz, nz = ux; if (nx * -pr.dx + nz * -pr.dz < 0) { nx = -nx; nz = -nz; } // the side of their line I am on
    if (this.level) { nx = 1; nz = 0; } // the gallery is one person wide: always in to the shelf side
    this.fwd(); let best = null, bs = -1e9;
    const dirs = []; for (const a of [0, .6, -.6, 1.0, -1.0]) { const c = Math.cos(a), sn = Math.sin(a); dirs.push([nx * c - nz * sn, nx * sn + nz * c]); }
    if (walking && !this.level) for (const a of [2.2, -2.2, PI]) { const c = Math.cos(a), sn = Math.sin(a); dirs.push([ux * c - uz * sn, ux * sn + uz * c].map((v) => -v)); }
    for (const [x, z] of dirs) for (const d of this.level ? [.32, .24, .16] : walking ? [1.6, 1.1, .8] : [.55, .42, .3]) {
      if (x * pr.dx + z * pr.dz > .1 * d) continue; // toward them
      const sp = this.freeSpot(x, z, d); if (!sp) continue; const off = this.offLine(sp.x, sp.z); if (off < this.offLine(this.pos.x, this.pos.z) + (this.level ? .08 : .15) || (!this.level && off < (walking ? .55 : .42))) continue;
      const turn = Math.abs(Math.acos(clamp(x * this.fw.x + z * this.fw.z, -1, 1))), sc = off * 1.2 - turn * .35 - d * .3; if (sc > bs) { bs = sc; best = sp; }
    }
    this.yieldCool = L.t + (best ? 2.5 : .8);
    if (!best) { if (!this.noRoomAt || L.t - this.noRoomAt > 6) { this.noRoomAt = L.t; this.note('no room to step aside'); L.stats.noRoom++; } return; }
    this.steps.unshift(this.stepYield(best, walking)); L.stats.yields++;
  }
  stepYield(spot, walking) {
    const L = this.life, h0 = this.h, saved = this.path ? this.goal.clone() : null, home0 = this.pos.clone(); let phase = 'notice', t = 0;
    const tied = !walking && this.steps[0] && this.steps[0].bound; // about to take a book or sit down from this exact spot: come back to it
    this.yielding = true; this.path = null; this.v = Math.min(this.v, .2); this.note((walking ? 'step back for the visitor to ' : 'step aside for the visitor to ') + spot.x.toFixed(2) + ',' + spot.z.toFixed(2));
    if (L.chance(.35 + this.ack * .6)) this.ackUntil = L.t + L.rand(.6, 1.2);
    return (dt) => {
      t += dt;
      if (phase === 'notice') { if (t < .12 + this.pauseBefore * .15) return false; this.path = [this.pos.clone(), spot]; this.pi = 1; this.goal = spot.clone(); this.vCap = walking ? .75 : .55; phase = 'go'; t = 0; return false; }
      if (phase === 'go') { if (this.path && t < 4) return false; this.path = null; phase = 'hold'; t = 0; return false; }
      if (phase === 'back') { if (this.path && t < 5) return false; this.path = null; if (Math.abs(ang(h0 - this.h)) > .03 && t < 7) { this.turnTo(h0, dt); return false; } }
      else {
      const pr = this.sense();
      if (!walking) this.turnTo(h0, dt * .8); // back to what they were doing
      else if (pr.dist < 3) this.turnTo(Math.atan2(-pr.dx, -pr.dz) + (this.avSide || 1) * .6, dt * .6); // half toward them, not a stare
      const gone = (pr.tca <= .01 && pr.dist > 1.1 && (pr.dx * L.visitorV.x + pr.dz * L.visitorV.z) > 0) || pr.dist > 2.6 || (pr.vs < .1 && pr.dist > 1.6 && t > 2);
      if (!(gone && t > .6 + this.pauseBefore) && t < 9) return false;
      if (tied) { phase = 'back'; this.path = [this.pos.clone(), home0]; this.pi = 1; this.goal = home0.clone(); t = 0; return false; }
      }
      this.yielding = false; this.vCap = 0; this.yieldCool = L.t + 2; L.stats.resumed++;
      if (saved && !this.plan(saved)) { this.path = [this.pos.clone(), saved]; this.pi = 1; this.goal = saved.clone(); }
      return true;
    };
  }
  // the way stays blocked (someone standing in a one-person passage), or the errand is interrupted: drop it and go back.
  // A book in hand is put back first, the whole way (never snapped back to its shelf).
  giveUp() {
    this.givingUp = true; this.note('give up ' + this.errand); this.replans = 0; this.path = null;
    const home = this.homeSeat, S = [];
    if (this.bk && this.bk.held) { const ph = this.bk.phase, from = ['pull', 'grip'].includes(ph) ? 'push' : ['lift', 'open'].includes(ph) ? 'lower' : ph === 'read' ? 'close' : null; if (from) S.push(this.stepShelf(this.bk.slot, 0, from)); }
    else if (this.bk) { S.push(this.stepShelf(this.bk.slot, 0, 'withdraw')); }
    if (home) { S.push(this.stepGo(this.feetFor(home, home.he), home.he)); S.push(this.stepSit(home)); } else { S.push(this.stepGo(new V(this.home.x, this.y0, this.home.z), this.home.h)); S.push(this.stepLayer(1, 1, 1, 1)); }
    this.steps = S;
  }
  finish() { this.givingUp = false; if (this.errand) { this.note('done ' + this.errand); this.last = this.errand; } this.errand = null; this.away = false; this.life.release(this); this.nextAt = this.life.t + this.life.rand(40, 150); }

  // the palm's centre (between the wrist and the knuckles) of hand s (0 left, 1 right), world
  palm(s, out) { const [, , hand, mid] = this.ARM[s]; hand.getWorldPosition(PALM_); mid.getWorldPosition(out); return out.lerp(PALM_, .45); }
  // the right (s=1) or left (s=0) hand to world point T with weight w: the palm, not the wrist, goes to T. Inputs are
  // copied first; this uses only its own scratch (R_).
  reachHand(s, T, w, aimDir = null, aimW = 0) {
    if (w < .001) return 0; const [up, lo, hand] = this.ARM[s], r = R_;
    r.T.copy(T); if (aimDir) r.aim.copy(aimDir).normalize();
    this.palm(s, r.a); r.tgt.copy(r.a).lerp(r.T, w);
    hand.getWorldQuaternion(r.q1);
    if (aimDir && aimW > .001) { hand.getWorldPosition(r.b); r.c.subVectors(r.a, r.b).normalize(); r.q2.setFromUnitVectors(r.c, r.aim); r.q3.identity().slerp(r.q2, aimW); r.q1.premultiply(r.q3); }
    // the wrist target: the palm offset turned the way the hand will end
    hand.getWorldPosition(r.b); hand.getWorldQuaternion(r.q2); r.c.subVectors(r.a, r.b).applyQuaternion(r.q2.invert()).applyQuaternion(r.q1);
    r.d.subVectors(r.tgt, r.c);
    // elbows back, down and out
    this.fwd(this.h, r.e); r.pole.set(0, -1, 0).addScaledVector(r.e, -.55); r.f.set(-r.e.z, 0, r.e.x).multiplyScalar(s ? -.6 : .6); r.pole.add(r.f);
    ik2(up, lo, hand, r.d, r.pole, r.q1); if (s) this.ikDbg = IK.last;
    return this.palm(s, r.g).distanceTo(r.tgt);
  }
  // the head and neck turn toward a point (weight w), on top of whatever the clip and the layer did (own scratch: L_)
  lookAtPoint(T, w) {
    if (w < .001) return; const l = L_; l.T.copy(T); this.head.getWorldPosition(l.a); l.b.subVectors(l.T, l.a).normalize(); this.fwd(this.h, l.c);
    l.c.y = -.25; l.c.normalize(); l.q2.setFromUnitVectors(l.c, l.b);
    l.q3.identity().slerp(l.q2, w * .4); this.neck.getWorldQuaternion(l.q1); l.q1.premultiply(l.q3); setWorldQ(this.neck, l.q1);
    l.q3.identity().slerp(l.q2, w * .6); this.head.getWorldQuaternion(l.q1); l.q1.premultiply(l.q3); setWorldQ(this.head, l.q1);
  }
  // the held book: between the pose at its shelf (pulled out by `out`) and the reading pose between both palms (`carry`)
  placeBook(bk) {
    const B = bk.book, s = bk.slot, dir = s.c.s;
    // at the shelf: the slot's own pose, slid out along the shelf's own direction
    P_.a.copy(s.p); P_.a.x -= dir * bk.out * (B.d + .05); P_.q1.copy(s.q);
    if (bk.carry > .001) {
      // reading: the open book spans the two palms (the reading layer's hands), pages turned to the eyes
      this.palm(1, P_.b); this.palm(0, P_.c); const span = P_.b.distanceTo(P_.c);
      const full = Math.asin(clamp(span / (2 * (B.w / 4 + .014 + B.d * .82)), .3, .98)), th = full * bk.open;
      B.edgeGrip(1, th, P_.d); B.edgeGrip(-1, th, P_.e); const ly = P_.d.y, lz = (P_.d.z + P_.e.z) / 2;
      const X = P_.f.subVectors(P_.b, P_.c).normalize(), mid = P_.b.add(P_.c).multiplyScalar(.5);
      this.head.getWorldPosition(P_.g); const Z = P_.g.sub(mid); Z.addScaledVector(X, -Z.dot(X)).normalize(); const Y = P_.h.crossVectors(Z, X);
      P_.m4.makeBasis(X, Y, Z); P_.q2.setFromRotationMatrix(P_.m4);
      mid.addScaledVector(Y, -ly).addScaledVector(Z, -lz);
      // the way up curves in toward the body (a quadratic through a point pulled toward the chest), so the hand that
      // holds it never has to reach further than the arm is long
      const k = ease(bk.carry); P_.g.addVectors(P_.a, mid).multiplyScalar(.5); P_.g.x += (this.pos.x - P_.g.x) * .75; P_.g.z += (this.pos.z - P_.g.z) * .75; P_.g.y += .1;
      const k1 = 1 - k; P_.a.multiplyScalar(k1 * k1).addScaledVector(P_.g, 2 * k * k1).addScaledVector(mid, k * k); P_.q1.slerp(P_.q2, k);
      B.setOpen(th);
    } else B.setOpen(0);
    B.g.position.copy(P_.a); B.g.quaternion.copy(P_.q1); B.g.updateMatrixWorld(true);
  }
  updatePose(dt, visitor, force = false) {
    const a = this.actor, pl = this.place, sd = this.sit ? ease(this.sit.k * 1.6 - .5) * this.drop : 0, d = sd + this.crouch;
    pl.position.set(this.pos.x, this.pos.y - d, this.pos.z); pl.rotation.y = this.h;
    // level of detail: off screen, pose twice a second and skip the skeleton's matrices; settled in a seat, pose less often
    // the further from the camera (the reading loop is slow); walking, getting up or down, or a book in hand: every frame
    const cull = this.life.cull(this), settled = this.sit && !this.sit.out && this.sit.k >= 1 && this.wArm < .001 && !this.bk && !this.attending;
    if (cull !== this.culled) { this.culled = cull; a.holder.matrixWorldAutoUpdate = !cull; }
    const cd = this.life.camDist(this), every = force ? 0 : cull ? .45 : settled ? (cd > 12 ? .1 : cd > 6 ? .05 : .033) : this.bk ? 0 : (cd > 18 ? .033 : 0);
    if (dt > 0 && every > 0) { this.skip = (this.skip || 0) + dt; if (this.skip < every) { a.holder.position.copy(pl.position); a.holder.rotation.y = pl.rotation.y; return; } dt = this.skip; this.skip = 0; } else if (!force) this.skip = 0;
    // the bones this file changes after the clips (layer, lean, IK, look) go back to the clips' values first: three's
    // mixer only writes a bone when its clip value changes, so on a held stretch the last frame's change would compound
    for (let i = 0; i < this.touch.length; i++) this.touch[i].quaternion.copy(this.touchQ[i]);
    // foot locking stays on in the chair too, so its planted points are always fresh (switched off while seated, a stale
    // lock from before the sit straightened a leg for 0.3 s as they stood up)
    a.update(this.sit ? dt * (this.cfg.pace || 1) : dt, { speed: this.v, sit: this.sit, look: 0, own: false }, pl);
    for (let i = 0; i < this.touch.length; i++) this.touchQ[i].copy(this.touch[i].quaternion);
    // the reader's own book: seated, as the clips show it; carried (bookOn), held the whole way down and up again
    if (this.book) this.book.visible = this.bookOn || (this.sit ? (this.sit.out ? 1 - this.sit.k <= .13 : this.sit.k >= .823) : false);
    // the layer runs on the seated loop's own clock, so a carried book and the chair's reading pose are one motion
    if (this.sit && this.sitRead) this.layerT = this.sitRead.time; else this.layerT += dt;
    const arm = this.bookOn && this.sit ? 1 : this.wArm;
    if (!this.sit || this.sit.out || arm > 0 || this.sit.k < 1) this.layer(this.layerT, arm, this.sit ? 0 : this.wSpine, this.sit ? 0 : this.wHead * (this.v > .2 ? .25 : 1));
    if (!this.sit && this.v < .05 && !this.bk) { // standing still: a slow weight shift from one hip to the other, unsynchronised
      const w = Math.sin(this.life.t * this.shiftF + this.idx * 1.7) * .035; P_.q1.setFromAxisAngle(P_.a.set(0, 0, 1), w); this.spine[0].quaternion.multiply(P_.q1); P_.q1.setFromAxisAngle(P_.a, -w * .6); this.spine[2].quaternion.multiply(P_.q1); }
    const lean = this.lean + (this.tuck || 0) * .1; // tuck: in to the shelf while the visitor passes behind
    if (lean > .001) for (const b of this.spine) { P_.q1.setFromAxisAngle(P_.a.set(1, 0, 0), lean / 3); b.quaternion.multiply(P_.q1); }
    // everything after this works in world space: fresh matrices. Off screen the holder has matrixWorldAutoUpdate off,
    // and three then skips its own world matrix even on a forced update, so turn it on for this one update (without it
    // the bones were solved in the frame of wherever the person was when they went off screen: a held book 9.7 m out)
    freshMatrices(a.holder);
    if (this.lookW > .001 && this.bk) { this.bk.book.g.getWorldPosition(P_.tgt); P_.tgt.y += this.bk.book.h * .6; this.lookAtPoint(P_.tgt, this.lookW); }
    const bk = this.bk;
    if (bk) {
      const B = bk.book; let eR = 0, eL = 0;
      if (bk.held) this.placeBook(bk);
      // the right palm on the spine (reach, pull, push), sliding round to the cover's edge as the book comes up; the left
      // palm comes to the other cover as it lifts
      const k = ease(bk.carry), th = B.theta;
      B.spineGrip(P_.a); B.edgeGrip(1, th, P_.b); P_.a.lerp(P_.b, k); B.g.localToWorld(P_.a);
      P_.c.set(dirS(bk.slot), -.75, 0).normalize(); const wR = bk.held ? 1 : bk.reachW;
      eR = this.reachHand(1, P_.a, wR, P_.c, (1 - k) * wR * .8);
      // held: if this arm can't quite reach the planned path, the book stays in the palm and gives way instead (the
      // hand leads; the shift is recorded for the tests)
      if (bk.held && eR > .002) { this.palm(1, P_.d); P_.d.sub(P_.a); B.g.position.add(P_.d); B.g.updateMatrixWorld(true); this.bookShift = Math.max(this.bookShift || 0, P_.d.length()); if (P_.d.length() > .05) this.note('book gave way ' + (P_.d.length() * 100).toFixed(0) + ' cm in ' + bk.phase + (this.culled ? ' (off screen)' : '') + ' palm ' + this.palm(1, P_.e).toArray().map((x) => x.toFixed(2)) + ' grip ' + P_.a.toArray().map((x) => x.toFixed(2))); eR = 0; }
      if (bk.held && k > .001) { B.edgeGrip(-1, th, P_.b); B.g.localToWorld(P_.b); eL = this.reachHand(0, P_.b, k); }
      this.lastContact = eR; this.ikErr[0] = eL; this.ikErr[1] = eR;
      if (this.life.trace) this.life.trace(this, eR, eL);
    }
    if (d > .0005 || (d < -.0005 && this.footrest != null)) {
      // a lower seat, a crouch, or a raised seat: the ankles go to their own rest height above the floor (or the
      // footrest), measured from this person's seated and standing poses. An absolute height, not "+ the drop": with the
      // foot lock already holding a planted foot, adding the drop lifted it twice and the knee snapped
      this.fwd(this.h, P_.pole);
      for (let i = 0; i < 2; i++) { const L = this.LEG[i]; L.ft.getWorldPosition(P_.tgt); P_.tgt.y = this.y0 + (this.sit ? this.ankleSeat[i] : this.ankleStand[i]) + (d < 0 ? this.footrest : 0); ik2(L.th, L.ca, L.ft, P_.tgt, P_.pole); }
    }
    if (this.sit && this.footrest == null) { // seated: no part of a shoe below the floor (some seated loops put the toes 2-4 cm under)
      this.fwd(this.h, P_.pole);
      for (const L of this.LEG) { if (!L.ba) continue; L.ba.getWorldPosition(P_.a); const under = this.y0 + .012 - P_.a.y; if (under <= 0) continue;
        L.ft.getWorldPosition(P_.tgt); P_.tgt.y += under; ik2(L.th, L.ca, L.ft, P_.tgt, P_.pole); }
    }
    if (this.onPose) this.onPose(dt, visitor);
  }
}
const dirS = (slot) => slot.c.s;
function freshMatrices(o) { const f = o.matrixWorldAutoUpdate; o.matrixWorldAutoUpdate = true; o.updateMatrixWorld(true); o.matrixWorldAutoUpdate = f; }
const LEAN = .46, CROUCH = .1; // the bend into a low shelf: spine (radians over three bones) and knees (metres the hips drop)

/* ---------- the life of the room ---------- */
const GAP = 12;
export function makeLife({ scene, people, room = {}, reduce = false, camera = null }) {
  const R = Object.assign({}, ROOM, room), rnd = Math.random;
  const lib = (typeof window !== 'undefined' && window.__lib) || {};
  const SOLID = R.SOLID || lib.SOLID || [], CIRC = R.CIRC || lib.CIRC || [];
  const LOW = R.LOW || R.ARM.map(([x, z, r]) => [x, z, Math.cos(r), Math.sin(r), .52, -.4, .46]);
  const lowD = ([cx, cz, c, s, hx, z0, z1], x, z) => { const dx = x - cx, dz = z - cz, lx = c * dx - s * dz, lz = s * dx + c * dz; return Math.hypot(Math.max(Math.abs(lx) - hx, 0), Math.max(z0 - lz, lz - z1, 0)); };
  const [sx0, sx1, sz0, sz1] = R.STATION;
  const open = (x, z, r0 = .27) => {
    if (Math.abs(x) > R.W - .75 || Math.abs(z) > R.L - 1) return false;
    for (const [x0, x1, z0, z1] of SOLID) if (x > x0 - r0 && x < x1 + r0 && z > z0 - r0 && z < z1 + r0) return false;
    if (x > sx0 - r0 && x < sx1 + r0 && z > sz0 - r0 && z < sz1 + r0) return false;
    for (const [cx, cz, r] of CIRC) if (Math.hypot(x - cx, z - cz) < r + r0 - .04) return false;
    for (const o of LOW) if (lowD(o, x, z) < r0 - .07) return false;
    return true;
  };
  const openU = (x, z) => x >= 6.92 && x <= 7.68 && z > -14.6 && z < 18.9;
  const life = {
    t: 0, timeScale: 1, scene, token: null, events: [], people: [], grid: new Grid(-R.W, -R.L, R.W, R.L, .2, open),
    gridU: new Grid(6.4, -R.L, R.W, R.L, .1, (x, z) => x >= 6.95 && x <= 7.65 && z > -14.5 && z < 18.8),
    // the exact test for a step (the grid's cells are only for planning): a body of radius .2 clear of everything
    clearAt: (x, z, level) => (level ? openU(x, z) : open(x, z, .2)),
    rand: (a, b) => a + (b - a) * rnd(), reserved: new Map(), lastStart: -1e9, starts: [], visitor: new V(), visitorV: new V(), vLevel: 0, visitorStill: 0, slots: null, camera, obstacles: [],
  };
  const vPrev = new V(), vRaw = new V(); let vInit = false;
  life.chance = (p) => rnd() < p;
  // what the right of way did (tests and the soak read these)
  life.stats = { notices: 0, yields: 0, resumed: 0, noRoom: 0, coreStops: 0, safetyStops: 0 };
  // would this step bring a person closer to the visitor than .62 m (centre to centre: their bodies about touching)?
  life.personAt = (me, x, z, r) => life.people.some((q) => q !== me && q.level === me.level && Math.hypot(q.pos.x - x, q.pos.z - z) < (q.seat ? r + .1 : r));
  life.visitorNear = (me, r) => { const v = life.visitor; return life.vLevel === me.level && Math.hypot(me.pos.x - v.x, me.pos.z - v.z) < r; };
  life.intoVisitor = (me, nx, nz) => { const v = life.visitor; if (life.vLevel !== me.level) return false; const dn = Math.hypot(nx - v.x, nz - v.z); return dn < .62 && dn < Math.hypot(me.pos.x - v.x, me.pos.z - v.z); }; const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere();
  const camP = new V(); life.camDist = (p) => (life.camera ? camP.setFromMatrixPosition(life.camera.matrixWorld).distanceTo(p.pos) : 5);
  life.cull = (p) => { if (!life.camera) return false; sph.center.set(p.pos.x, p.pos.y + .9, p.pos.z); sph.radius = 1.1; return !frustum.intersectsSphere(sph); };
  // other people near this one, as discs to plan around (the visitor wider while they stand still)
  // (a seated person's feet too: in an armchair they reach out in front of it, past the chair's own collision)
  life.discs = (me, r) => { const out = []; for (const p of life.people) if (p !== me && p.level === me.level) out.push([p.pos.x, p.pos.z, p.seat ? .58 : r]);
    const vl = life.vLevel; if (vl === me.level) out.push([life.visitor.x, life.visitor.z, r + (life.visitorStill > 1 ? .15 : 0)]); return out; };
  // is someone in the way of the next stretch of the walk? 'still' when they are not moving (plan around them sooner)
  life.blocked = (me, rem) => {
    const look = Math.min(1.1, rem + .1); me.fwd();
    for (const p of life.people) { if (p === me || p.level !== me.level || (p.seat && p.sit && !p.sit.out && p.sit.k >= 1)) continue; if (hit(me, p.pos, look, .62)) { if (p.path && me.idx > p.idx && p.v > .1 && !hit(p, me.pos, 1.1, .62)) return false; return p.v > .1 ? 'moving' : 'still'; } }
    // the visitor: a close-range safety stop only (giving way to them starts much earlier, in walk's steering)
    const vl = life.vLevel; if (vl === me.level && hit(me, life.visitor, Math.min(look + .1, .95), .58)) { life.stats.safetyStops++; return life.visitorStill > .4 ? 'still' : 'visitor'; }
    return false;
  };
  function hit(me, q, look, r) { const dx = q.x - me.pos.x, dz = q.z - me.pos.z, along = dx * me.fw.x + dz * me.fw.z, d = Math.hypot(dx, dz); if (d < r * .85) return along > -.1; if (along < 0 || along > look) return false; return Math.abs(dx * me.fw.z - dz * me.fw.x) < r; }
  // the visitor or a standing person within r of point g (same floor)
  life.blockerNear = (me, g, r) => { const vl = life.vLevel; if (vl === me.level && Math.hypot(life.visitor.x - g.x, life.visitor.z - g.z) < r) return true;
    for (const q of life.people) if (q !== me && !q.seat && q.level === me.level && q.v < .1 && Math.hypot(q.pos.x - g.x, q.pos.z - g.z) < r) return true; return false; };
  life.reserve = (key, p) => { if (life.reserved.has(key) && life.reserved.get(key) !== p) return false; life.reserved.set(key, p); (p.keys ||= []).push(key); return true; };
  // an errand's reservations end with it; a home seat stays its owner's (in it, or away and due back)
  life.release = (p) => { const home = p.homeSeat && p.homeSeat.key; for (const k of p.keys || []) if (k !== home && life.reserved.get(k) === p) life.reserved.delete(k); p.keys = home && life.reserved.get(home) === p ? [home] : []; };
  life.free = (k) => !life.reserved.has(k);
  // books in a hand right now; a returned book is set to its slot's exact saved pose, closed
  life.held = new Set();
  life.placeInSlot = (slot) => { const B = slot.book; B.setOpen(0); B.g.position.copy(slot.p); B.g.quaternion.copy(slot.q); B.g.updateMatrixWorld(true); };
  // debug: interrupt someone's errand (they put back anything they hold, the whole way, then go home)
  life.interrupt = (id) => { const p = life.people.find((q) => q.id === id); if (!p || !p.away) return false; p.giveUp(); return true; };

  // ---- the Lantern-Warden's beam (rowan-combat.js) ----
  // defeat(p): out of the simulation at once (the caller hides the body). The errand, its reservations and the stand-up
  // token are dropped; a book in hand is handed back in the record (book, slot) for the caller to let fall and later fly
  // home, and its slot stays reserved meanwhile so nobody goes looking for it. The home seat stays theirs.
  // revive(rec): back where they fell, then back to what they were doing: in their own seat at once, reading; standing
  // at home, reading; anywhere else, walking home. paused: the whole cast holds still (during the time reversal).
  life.down = []; life.paused = false;
  life.defeat = (who) => {
    const p = typeof who === 'string' ? life.people.find((q) => q.id === who) : who; if (!p || p.down) return null;
    const i = life.people.indexOf(p); if (i < 0) return null;
    const rec = { p, id: p.id, t: life.t, pos: p.pos.clone(), h: p.h, level: p.level, seat: p.seat, sitK: p.sit ? p.sit.k : null, away: p.away, errand: p.errand, home: !!(p.seat && p.seat === p.homeSeat), book: null, bookKey: null };
    if (p.bk) { const bk = p.bk; if (bk.held || bk.out > .001) { life.held.delete(bk.book); rec.book = { book: bk.book, slot: bk.slot }; } p.bk = null; }
    if (life.token === p) life.token = null;
    p.steps = []; p.path = null; p.goal = null; p.errand = null; p.givingUp = false; p.yielding = false; p.v = 0; p.tuckWant = 0; p.lean = p.crouch = p.lookW = 0; p.stuck = false;
    life.release(p);
    if (rec.book && rec.book.slot.key) { rec.bookKey = rec.book.slot.key; if (life.free(rec.bookKey)) life.reserved.set(rec.bookKey, rec); }
    p.down = true; life.people.splice(i, 1); life.down.push(p); p.note('defeated');
    return rec;
  };
  life.revive = (rec) => {
    const p = rec.p; if (!p.down) return false;
    p.down = false; const j = life.down.indexOf(p); if (j >= 0) life.down.splice(j, 1);
    let k = life.people.findIndex((q) => q.idx > p.idx); if (k < 0) k = life.people.length; life.people.splice(k, 0, p);
    if (rec.bookKey && life.reserved.get(rec.bookKey) === rec) life.reserved.delete(rec.bookKey);
    const home = p.homeSeat, S = [];
    p.away = false; p.errand = null; p.givingUp = false; p.steps = []; p.path = null; p.v = 0;
    if (rec.home) { p.settle(home); p.nextAt = life.t + life.rand(30, 90); p.note('revived, reading'); return true; }
    // standing (or caught half in or out of another chair): where they fell, or the nearest clear spot to it
    p.seat = null; p.sit = null; p.drop = 0; p.h = rec.h;
    const at = rec.pos, g = p.level ? life.gridU : life.grid;
    let x = at.x, z = at.z; const clear = (a, b) => life.clearAt(a, b, p.level) && !life.personAt(p, a, b, .55);
    if (!clear(x, z)) { let best = null; for (let r = .15; r <= 1.5 && !best; r += .15) for (let a = 0; a < 16; a++) { const tx = x + r * Math.cos(a * PI / 8), tz = z + r * Math.sin(a * PI / 8); if (clear(tx, tz) && (p.level || g.ok(tx, tz))) { best = [tx, tz]; break; } } if (best) [x, z] = best; }
    p.pos.set(x, p.y0, z);
    if (p.home && Math.hypot(x - p.home.x, z - p.home.z) < .3) { p.h = p.home.h; p.wArm = p.wSpine = p.wHead = 1; p.bookOn = true; p.note('revived, reading'); return true; }
    if (home) { S.push(p.stepGo(p.feetFor(home, home.he), home.he)); S.push(p.stepSit(home)); }
    else if (p.home) { S.push(p.stepGo(new V(p.home.x, p.y0, p.home.z), p.home.h)); S.push(p.stepLayer(1, 1, 1, 1)); }
    p.steps = S; p.away = true; p.givingUp = true; p.note('revived, going home');
    return true;
  };
  // someone fell near here: those idle on their feet within 2.2 m step back half a metre and come back
  // (people walking or seated only look, see library-people.js)
  life.react = (point, level) => {
    for (const p of life.people) {
      if (p.level !== level || p.seat || p.sit || p.bk || p.steps.length || p.path) continue;
      const dx = p.pos.x - point.x, dz = p.pos.z - point.z, d = Math.hypot(dx, dz); if (d > 2.2 || d < .05) continue;
      const spot = p.freeSpot(dx / d, dz / d, .5); if (!spot) continue;
      const back = p.home ? new V(p.home.x, p.y0, p.home.z) : p.pos.clone(), hb = p.home ? p.home.h : p.h;
      p.steps = [p.stepLayer(.3, .5, .2, .35), p.stepGo(spot, p.h), p.stepWait(1.2 + life.rand(0, .8)), p.stepGo(back, hb), p.stepLayer(1, 1, 1, 1)]; p.note('step back');
    }
  };

  function initSlots() {
    if (life.slots) return; let top = scene; while (top.parent) top = top.parent; if (top === scene && !scene.isScene) return; life.slots = [];
    const raw = shelfSlots(top, R.CASES.concat(R.GCASES));
    const tints = ['#4a2418', '#2d3b2a', '#26364a', '#5a3a1c', '#3d2233', '#6a2a20'];
    // keep the gaps a person can stand square in front of, at most two per case
    const per = new Map();
    for (const s of raw) {
      const n = per.get(s.c) || 0; if (n >= 2) continue;
      const g = s.level ? life.gridU : life.grid, sx = s.c.x - s.c.s * (s.level ? .55 : .36), stand = new V(sx, s.level ? R.GLY : 0, s.z);
      if (!g.ok(stand.x, stand.z)) continue; per.set(s.c, n + 1);
      // a reading-size book (it opens to the span of the reading hands); the thickness fits its gap
      const B = new Book(s.w, .235, .15, tints[life.slots.length % tints.length]); const book = B.g; book.name = 'npc-book-' + life.slots.length;
      book.position.set(s.c.x, s.c.y, s.z); book.rotation.y = s.c.s * PI / 2; book.userData.interactable = 'npc-shelf-book'; book.userData.book = B;
      scene.add(book); book.updateMatrixWorld(true);
      Object.assign(s, { book: B, stand, p: book.position.clone(), q: book.quaternion.clone(), key: 'slot' + life.slots.length });
      // the reader faces the shelf: facing (-sin h, -cos h) = (s, 0)
      s.h = s.c.s > 0 ? -PI / 2 : PI / 2; life.slots.push(s);
    }
  }

  // errands: each a list of steps; the person's own seat is where they come back to
  const seatsArm = R.ARM.map(([x, z, r], i) => ({ name: 'armchair ' + i, i, px: x - Math.sin(r) * .07, pz: z - Math.cos(r) * .07, h: r, he: r, drop: .065, key: 'arm' + i }));
  function plans(p) {
    const opts = [];
    if (reduce) return opts;
    const vis = life.visitor;
    // never toward a spot the visitor is near or another person stands on (a standing reader's place is theirs)
    const away = (x, z) => Math.hypot(x - vis.x, z - vis.z) > 2.2 && !life.people.some((q) => q !== p && !q.seat && q.level === p.level && Math.hypot(x - q.pos.x, z - q.pos.z) < 1);
    if (p.level === 0 && (p.seat || p.homeSeat)) {
      const slots = (life.slots || []).filter((s) => !s.level && life.free(s.key) && s !== p.lastSlot && away(s.stand.x, s.stand.z));
      if (slots.length) opts.push(['shelf', 3, slots[(rnd() * slots.length) | 0]]);
      // never the visitor's two fireside seats, nor anyone's home armchair (whether they are in it or away)
      const arms = seatsArm.filter((s) => !R.VISITOR_SEATS.includes(s.i) && !life.people.some((q) => q.homeSeat && q.homeSeat.key === s.key) && life.free(s.key) && away(s.px, s.pz));
      if (arms.length) opts.push(['armchair', 2, arms[(rnd() * arms.length) | 0]]);
    }
    if (p.level === 1) { const slots = (life.slots || []).filter((s) => s.level && life.free(s.key) && away(s.stand.x, s.stand.z) && Math.abs(s.z - p.pos.z) > 3 && galleryOk(p, s.z)); if (slots.length) opts.push(['browse', 2, slots[(rnd() * slots.length) | 0]]); }
    opts.push(['stroll', 1.5, null]);
    return opts.filter((o) => o[0] !== p.last || opts.length === 1);
  }
  // the gallery walk is one person wide: each gallery reader keeps to their own half of it, so they never meet head on
  const galleryOk = (p, z) => { const h = p.home ? p.home.z : p.pos.z; return Math.sign(z) === Math.sign(h) && Math.abs(z) > 1.2; };
  function strollPoint(p) {
    const g = p.level ? life.gridU : life.grid;
    for (let i = 0; i < 40; i++) {
      const x = p.level ? life.rand(7.05, 7.55) : life.rand(-1.3, 1.3), z = p.level ? life.rand(-13, 18) : life.rand(-14, 14);
      if (p.level && !galleryOk(p, z)) continue;
      const d = Math.hypot(x - p.pos.x, z - p.pos.z); if (d < 4 || d > 13 || !g.ok(x, z) || Math.hypot(x - life.visitor.x, z - life.visitor.z) < 2.2 || life.people.some((q) => q !== p && !q.seat && q.level === p.level && Math.hypot(x - q.pos.x, z - q.pos.z) < 1)) continue;
      const key = 'pt' + Math.round(x) + ',' + Math.round(z); if (!life.free(key)) continue; return { x, z, key };
    }
    return null;
  }
  function start(p, forced = null) {
    if (!forced && (life.vLevel) === p.level && Math.hypot(life.visitor.x - p.pos.x, life.visitor.z - p.pos.z) < 1.8) return false; // not while the visitor is beside them
    const list = forced || plans(p); if (!list.length) return false; let tot = 0; for (const o of list) tot += o[1]; let r = rnd() * tot, pick = list[0];
    for (const o of list) { r -= o[1]; if (r <= 0) { pick = o; break; } }
    const [kind, , target] = pick, home = p.homeSeat, S = [];
    const leave = () => { if (p.seat) S.push(p.stepStand()); };
    const back = () => { if (home) { S.push(p.stepGo(p.feetFor(home, home.he), home.he)); S.push(p.stepSit(home)); } else { S.push(p.stepGo(new V(p.home.x, p.y0, p.home.z), p.home.h)); } };
    if (kind === 'shelf') {
      if (!life.reserve(target.key, p)) return false; p.lastSlot = target; p.bookOn = false;
      leave(); S.push(p.stepGo(target.stand, target.h)); S.push(p.stepShelf(target, life.rand(14, 32))); back();
    } else if (kind === 'armchair') {
      if (!life.reserve(target.key, p)) return false; p.bookOn = true;
      leave(); S.push(p.stepGo(p.feetFor(target, target.he), target.he)); S.push(p.stepSit(target)); S.push(p.stepWait(life.rand(25, 60))); S.push(p.stepStand()); back();
    } else if (kind === 'browse') {
      if (!life.reserve(target.key, p)) return false; p.bookOn = true;
      S.push(p.stepLayer(1, .2, 0, .8)); S.push(p.stepGo(target.stand, target.h)); S.push(p.stepLayer(1, 1, 1, 1)); S.push(p.stepWait(life.rand(12, 26))); S.push(p.stepLayer(1, .2, 0, .8)); back(); S.push(p.stepLayer(1, 1, 1, 1));
    } else {
      const pt = strollPoint(p); if (!pt || !life.reserve(pt.key, p)) return false; p.bookOn = !!(p.home || home);
      leave(); if (!home) S.push(p.stepLayer(1, .2, 0, .8));
      S.push(p.stepGo(new V(pt.x, p.y0, pt.z), null)); S.push(p.stepWait(life.rand(5, 12))); back(); if (!home) S.push(p.stepLayer(1, 1, 1, 1));
    }
    if (home) life.reserve('home' + p.id, p);
    p.steps = S; p.errand = kind; p.away = true; p.blockedFor = 0; p.note('errand ' + kind + (target && target.name ? ' ' + target.name : target && target.key ? ' ' + target.key : ''));
    return true;
  }

  life.add = (cfg, actor) => {
    const p = new Person(life, cfg, actor); life.people.push(p);
    if (cfg.seat) { const S = Object.assign({ name: cfg.id + "'s chair", drop: 0 }, cfg.seat); S.he ??= S.h; p.homeSeat = S; p.settle(S); }
    else if (cfg.stand) { p.standAt(cfg.stand); p.bookOn = true; }
    p.nextAt = cfg.still ? Infinity : life.rand(25, 150) + p.idx * 6;
    return p;
  };
  life._plans = plans; // debug: what would be offered to a person now (tests)
  // debug: start an errand of one kind now (soak tests and recordings)
  life.force = (id, kind, target) => { const p = life.people.find((q) => q.id === id); if (!p || p.away) return false; if (target) return start(p, [[kind, 1, target]]); const l = plans(p).filter((o) => !kind || o[0] === kind); return l.length ? start(p, l) : false; };

  // dt: real seconds; visitor: the walker's position
  life.update = (dt, visitorPos) => {
    initSlots(); if (life.paused) return;
    if (life.camera) { pm.multiplyMatrices(life.camera.projectionMatrix, life.camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pm); }
    const sub = life.timeScale > 1 ? Math.ceil(life.timeScale * dt / .034) : 1, h = dt * life.timeScale / sub;
    for (let s = 0; s < sub; s++) {
      life.t += h;
      // the visitor's velocity, in this clock's seconds, lightly smoothed (it moves once per frame, not per sub-step)
      if (s === 0) { if (!vInit) { vPrev.copy(visitorPos); vInit = true; } const T = Math.max(dt * life.timeScale, 1e-4); vRaw.set((visitorPos.x - vPrev.x) / T, 0, (visitorPos.z - vPrev.z) / T); if (vRaw.length() > 12) vRaw.set(0, 0, 0); life.visitorV.lerp(vRaw, Math.min(1, dt * 10)); }
      const mv = s === 0 ? vRaw.length() : 0; if (s === 0) life.visitorStill = mv < .15 ? life.visitorStill + dt * life.timeScale : 0; vPrev.copy(visitorPos); life.visitor.copy(visitorPos);
      // the visitor's floor, from their position only (whoever they are: the Reader, another character, a flying form):
      // on the hall floor 0, on the gallery 1, off both (in the air, on the stairs between) -1, which nobody gives way to
      { const y = visitorPos.y; life.vLevel = Math.abs(y) < .9 ? 0 : Math.abs(y - (R.GLY ?? 5.2)) < .9 && visitorPos.x > 6.3 ? 1 : -1; }
      // at most one getting up or sitting down at a time; one away in the first three minutes, then two
      let moving = 0; for (const p of life.people) if (p.away) moving++;
      const cap = life.t < 180 ? 1 : 2;
      // each person's own rhythm (40-150 s after their last errand), and across the room never two starts within GAP
      // seconds of each other, so errands do not come in bursts
      for (const p of life.people) if (!p.away && !p.steps.length && life.t >= p.nextAt) {
        if (moving < cap && !life.token && life.t - life.lastStart >= GAP && start(p)) { moving++; life.lastStart = life.t; life.starts.push([+life.t.toFixed(1), p.id, p.errand]); if (life.starts.length > 200) life.starts.shift(); }
        else p.nextAt = life.t + life.rand(4, 12); }
      // a standing reader at home now and then lowers the book for a few seconds and looks up, then reads on
      for (const p of life.people) if (!reduce && p.home && !p.away && !p.steps.length && life.t >= p.restAt) {
        if (p.restAt) { p.steps = [p.stepLayer(.3, .5, .2, 1.3), p.stepWait(life.rand(2.5, 5)), p.stepLayer(1, 1, 1, 1.4)]; p.note('rest'); }
        p.restAt = life.t + life.rand(30, 70); }
      for (const p of life.people) p.update(h, visitorPos);
    }
    // standing and walking people as round obstacles for the visitor (library.js collide(), see the patch notes)
    // (the hall and the gallery alike: level 0 or 1; seated people are inside their chair's own collision)
    life.obstacles.length = 0; for (const p of life.people) if (!p.seat) { const o = p.obs || (p.obs = [0, 0, .12, 0]); o[0] = p.pos.x; o[1] = p.pos.z; o[3] = p.level; life.obstacles.push(o); }
  };
  life.status = () => life.people.map((p) => ({ id: p.id, x: +p.pos.x.toFixed(2), z: +p.pos.z.toFixed(2), y: p.level, h: +p.h.toFixed(2), v: +p.v.toFixed(2), errand: p.errand, seated: !!p.seat, k: p.sit ? +p.sit.k.toFixed(2) : null, culled: !!p.culled, next: +(p.nextAt - life.t).toFixed(1), held: !!(p.bk && p.bk.held), phase: p.bk ? p.bk.phase : null }));
  return life;
}
