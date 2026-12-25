// Rowan's ascended form (the Lantern-Warden): free flight in the reading room.
//
// createFlight({ scene, camera, room: { SOLID, CIRC, LOW }, lib }) -> { enter(pos, yaw), exit(), update(dt, input), state,
// pos, vel, landingTarget, canLand, pose, cam, ... }. window.__flight is the last one made (tests).
//
// - Physics runs in fixed 1/120 s steps (an accumulator), so 20, 30 and 60 fps give the same flight; pos is the render
//   position, interpolated between the last two steps.
// - Collision: the hall's own geometry, sampled once into a 10 cm occupancy grid (every visible opaque mesh: walls,
//   floors, the gallery and its rail, roof slopes, hammer beams, ridge timbers, lamps, chandeliers, stairs, furniture),
//   plus the room's outer bounds and the people as upright cylinders. The body is a capsule (1.85 m, r .3) taken as four
//   spheres; each fixed step moves at most a few centimetres, so nothing is tunnelled through even at boost speed.
// - Altitude is world height: flying off the balcony keeps it; nothing snaps to the stairs; under the gallery he fits
//   wherever the grid says the capsule fits.
// - Landing (T, or land()): the nearest walkable, clear, unoccupied spot on the hall floor or the gallery below him;
//   horizontal speed bleeds off while he comes down until the feet touch. No spot: he keeps hovering, landingTarget says
//   where he would come down and valid: false.
// - Input (keyboard, mobile buttons, clicks) comes in through update(dt, input):
//   { x, y: move (-1..1; y forward), up, down, boost, land (true on the frame T is pressed), flyTo: {x, y, z, land} | null,
//     look: { dx, dy } (radians, camera orbit), yaw: camera yaw if the caller owns it }
//   keyInput(set) turns a Set of KeyboardEvent.code values into that (O up, P down, Space or Shift boost, WASD / arrows, T).
// - Clicks (input.flyTo): a route over a coarse 40 cm grid (A*, weighted, worked in 6 ms slices while he hovers a moment,
//   at most 400 ms of work), shortened to straight legs the capsule clears, then flown with the same physics; no route:
//   the straight line. route / routeInfo show the plan; planRoute(from, to) plans on demand; noRoute = true forces the
//   straight line (tests).
// - Camera: enter() blends from the camera's current pose into the flight rig over 0.7 s (smoothstep, position and
//   look); the camera never moves faster than ~5.5 m/s relative to him (12 only while it is inside something).
// - exit() removes only what enter() added (the stand-in), and returns the feet position.
// - pose: values for the rig (A2): tilt (forward lean, up to 22 deg), bank (up to 15 deg), yaw, and the turn lead
//   head -> shoulders -> hips as yaw offsets from the body.
import * as THREE from 'three';

const H = 1 / 120; // fixed physics step
const R = .3, TALL = 1.85, SPH = [.3, .717, 1.133, 1.55]; // capsule radius and height; the four sphere centres above the feet
export const SPEED = { cruise: 4, boost: 6.5, ascent: 2.4, descent: 2.8 };
const GLY = 5.2, GLX = 6.3, CEIL = 17.2; // the gallery floor, its inner edge (x beyond it), the skylight
const DEG = Math.PI / 180, TILT = 22 * DEG, BANK = 15 * DEG;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ang = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const damp = (k, dt) => 1 - Math.exp(-k * dt);

/* ---------- the room as a 10 cm occupancy grid, built from the scene's meshes ---------- */
export class Grid {
  constructor(min = [-9.65, -.35, -27.25], max = [9.65, 17.65, 27.25], h = .1) {
    this.h = h; this.o = min; this.nx = Math.ceil((max[0] - min[0]) / h); this.ny = Math.ceil((max[1] - min[1]) / h); this.nz = Math.ceil((max[2] - min[2]) / h);
    this.bits = new Uint32Array(Math.ceil(this.nx * this.ny * this.nz / 32)); this.count = 0;
  }
  idx(i, j, k) { return (k * this.ny + j) * this.nx + i; }
  mark(x, y, z) {
    const i = Math.floor((x - this.o[0]) / this.h), j = Math.floor((y - this.o[1]) / this.h), k = Math.floor((z - this.o[2]) / this.h);
    if (i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz) return; const n = this.idx(i, j, k), w = n >>> 5, b = 1 << (n & 31);
    if (!(this.bits[w] & b)) { this.bits[w] |= b; this.count++; }
  }
  has(i, j, k) { if (i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz) return false; const n = this.idx(i, j, k); return (this.bits[n >>> 5] & (1 << (n & 31))) !== 0; }
  // a triangle, sampled finer than a cell so its surface is closed in the grid
  tri(a, b, c) {
    const l = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)), n = Math.max(1, Math.ceil(l / (this.h * .7)));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, v = j / n; this.mark(a.x + (b.x - a.x) * u + (c.x - a.x) * v, a.y + (b.y - a.y) * u + (c.y - a.y) * v, a.z + (b.z - a.z) * u + (c.z - a.z) * v); }
  }
  // the scene's solid surfaces: visible, opaque meshes, not people, not effects; instanced only if a few (chairs, rail
  // balusters), not the thousands of books (they sit inside their cases)
  build(scene, skip = () => false) {
    const t0 = performance.now(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), M = new THREE.Matrix4(), I = new THREE.Matrix4(); let tris = 0, meshes = 0;
    scene.updateMatrixWorld(true);
    const visible = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
    scene.traverse((o) => {
      if (!o.isMesh || o.isSkinnedMesh || skip(o) || !visible(o)) return;
      const mats = [].concat(o.material); if (mats.every((m) => !m || m.transparent && (m.opacity < .95 || m.blending !== THREE.NormalBlending || m.depthWrite === false) || m.colorWrite === false || m.visible === false)) return;
      const g = o.geometry, P = g.attributes.position; if (!P) return; const ix = g.index, nt = ix ? ix.count / 3 : P.count / 3;
      const n = o.isInstancedMesh ? o.count : 1; if (o.isInstancedMesh && n > 1000) return; meshes++;
      for (let q = 0; q < n; q++) {
        if (o.isInstancedMesh) { o.getMatrixAt(q, I); M.multiplyMatrices(o.matrixWorld, I); } else M.copy(o.matrixWorld);
        for (let t = 0; t < nt; t++) {
          const a = ix ? ix.getX(t * 3) : t * 3, b = ix ? ix.getX(t * 3 + 1) : t * 3 + 1, c = ix ? ix.getX(t * 3 + 2) : t * 3 + 2;
          A.fromBufferAttribute(P, a).applyMatrix4(M); B.fromBufferAttribute(P, b).applyMatrix4(M); C.fromBufferAttribute(P, c).applyMatrix4(M); this.tri(A, B, C); tris++;
        }
      }
    });
    this.stats = { ms: +(performance.now() - t0).toFixed(0), tris, meshes, cells: this.count, mb: +(this.bits.byteLength / 1048576).toFixed(2) };
    return this;
  }
  // the nearest occupied cell centre within r of (x, y, z): [distance, nx, ny, nz] or null
  nearest(x, y, z, r, out) {
    const h = this.h, o = this.o, i0 = Math.floor((x - r - o[0]) / h), i1 = Math.floor((x + r - o[0]) / h), j0 = Math.floor((y - r - o[1]) / h), j1 = Math.floor((y + r - o[1]) / h), k0 = Math.floor((z - r - o[2]) / h), k1 = Math.floor((z + r - o[2]) / h);
    let best = r * r, bx = 0, by = 0, bz = 0, hit = false;
    for (let k = k0; k <= k1; k++) { const cz = o[2] + (k + .5) * h - z; if (cz * cz >= best) continue;
      for (let j = j0; j <= j1; j++) { const cy = o[1] + (j + .5) * h - y; if (cy * cy + cz * cz >= best) continue;
        for (let i = i0; i <= i1; i++) { const cx = o[0] + (i + .5) * h - x, d = cx * cx + cy * cy + cz * cz; if (d < best && this.has(i, j, k)) { best = d; bx = cx; by = cy; bz = cz; hit = true; } } } }
    if (!hit) return null; const d = Math.sqrt(best); out[0] = d; if (d > 1e-6) { out[1] = -bx / d; out[2] = -by / d; out[3] = -bz / d; } else { out[1] = 0; out[2] = 1; out[3] = 0; } return out;
  }
  // a 20 cm copy (a cell is set if any of its 8 fine cells is): the route planner's quick test
  coarse() {
    if (this.c) return this.c; const cx = Math.ceil(this.nx / 2), cy = Math.ceil(this.ny / 2), cz = Math.ceil(this.nz / 2), c = new Uint8Array(cx * cy * cz), nx = this.nx, ny = this.ny;
    for (let w = 0; w < this.bits.length; w++) { let v = this.bits[w]; if (!v) continue; for (let b = 0; b < 32; b++) if (v & (1 << b)) { const n = w * 32 + b, i = n % nx, j = ((n / nx) | 0) % ny, k = (n / (nx * ny)) | 0; c[((k >> 1) * cy + (j >> 1)) * cx + (i >> 1)] = 1; } }
    this.c = { c, cx, cy, cz, h: this.h * 2 }; return this.c;
  }
  // is any 20 cm cell overlapping the box?
  boxHit(x0, x1, y0, y1, z0, z1) {
    const C = this.coarse(), o = this.o, h = C.h, i0 = Math.max(0, Math.floor((x0 - o[0]) / h)), i1 = Math.min(C.cx - 1, Math.floor((x1 - o[0]) / h)), j0 = Math.max(0, Math.floor((y0 - o[1]) / h)), j1 = Math.min(C.cy - 1, Math.floor((y1 - o[1]) / h)), k0 = Math.max(0, Math.floor((z0 - o[2]) / h)), k1 = Math.min(C.cz - 1, Math.floor((z1 - o[2]) / h));
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) { const row = (k * C.cy + j) * C.cx; for (let i = i0; i <= i1; i++) if (C.c[row + i]) return true; } return false;
  }
  // is any cell within r of the point?
  any(x, y, z, r) { return !!this.nearest(x, y, z, r, [0, 0, 0, 0]); }
}

let shared = null; // one grid per page: the room does not move (built on the first createFlight)

export function createFlight({ scene, camera, room = {}, lib = (typeof window !== 'undefined' ? window.__lib : null) || {}, people = () => (typeof window !== 'undefined' ? window.__npc : null), driveCamera = true, standIn = true } = {}) {
  let added = false; // the stand-in is in the scene because enter() put it there
  const SOLID = room.SOLID || lib.SOLID || [], CIRC = room.CIRC || lib.CIRC || [], LOW = room.LOW || lib.LOW || [];
  const W = 8.5, L = 20;
  const body = new THREE.Group(); body.name = 'rowan-flight-standin';
  if (standIn) { // the stand-in until the real model (rowan-ascend.js) attaches: a capsule and a staff
    const mat = new THREE.MeshStandardMaterial({ color: '#cfc6b4', roughness: .7 }), wood = new THREE.MeshStandardMaterial({ color: '#5a3b22', roughness: .8 }), glow = new THREE.MeshBasicMaterial({ color: '#ffd9a0' });
    const cap = new THREE.Mesh(new THREE.CapsuleGeometry(R, TALL - 2 * R, 6, 16), mat); cap.position.y = TALL / 2; body.add(cap);
    const staff = new THREE.Mesh(new THREE.CylinderGeometry(.018, .022, 1.75, 8), wood); staff.position.set(.38, .95, -.05); staff.rotation.z = -.08; body.add(staff);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(.06, 12, 8), glow); lamp.position.set(.45, 1.86, -.05); body.add(lamp); body.userData.flightSkip = true;
    body.traverse((o) => { o.userData.flightSkip = true; o.castShadow = true; });
  }
  const skip = (o) => { for (let p = o; p; p = p.parent) { if (p.userData && p.userData.flightSkip) return true; if (p.name === 'Library people' || p.name === 'julian' || /^rowan/i.test(p.name || '')) return true; } return false; };
  if (!shared) { shared = new Grid().build(scene, skip); const t0 = performance.now(); shared.coarse(); shared.stats.coarseMs = +(performance.now() - t0).toFixed(0); }
  const grid = shared;

  // state
  const S = { mode: 'off', floor: 0, speed: 0, airborne: false, t: 0, steps: 0, blocked: 0, contacts: 0 };
  const P = new THREE.Vector3(), P0 = new THREE.Vector3(), V = new THREE.Vector3(), A = new THREE.Vector3(); // feet position (sim), previous step, velocity, its rate of change
  const pos = new THREE.Vector3(), vel = V; // pos: render position (interpolated)
  let assist = 0, vy = 0, ay = 0, holdY = 0, yaw = 0, yawRate = 0, acc = 0, want = 0, wantH = 0, route = null, planner = null, ri = 0, routeInfo = null, routeBest = 1e9, routeStall = 0, replanned = false, flyTo = null, landT = null, lastLandKey = false, previewAt = 0;
  const pose = { tilt: 0, bank: 0, yaw: 0, head: 0, shoulders: 0, hips: 0, com: new THREE.Vector3() };
  const landingTarget = { x: 0, y: 0, z: 0, valid: false, floor: 0 };
  const cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), yaw: 0, pitch: -.18, dist: 4.2, jump: 0 };
  const tmp = [0, 0, 0, 0], T1 = new THREE.Vector3(), T2 = new THREE.Vector3();

  // the layered drift of a hover: three octaves of smooth value noise, incommensurate rates (never a plain sine)
  const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const vnoise = (t, seed) => { const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f); return hash(i + seed) * (1 - u) + hash(i + 1 + seed) * u - .5; };
  const drift = (t, seed) => vnoise(t * .37, seed) * .6 + vnoise(t * .91 + 3.1, seed + 17) * .3 + vnoise(t * 2.3 + 7.7, seed + 41) * .1;

  const floorAt = (x, z, y) => (y >= GLY - .25 && (x > GLX || Math.abs(z) > L + .9) ? GLY : 0); // the floor under the feet: the gallery past GLX, the end galleries beyond the end walls
  // the hall floor's walkable test (the walker's own), else the room's footprints
  const walkable0 = (x, z) => {
    if (lib.freeAt) return lib.freeAt(x, z);
    if (Math.abs(x) > W - .75 || Math.abs(z) > L - .5) return false;
    for (const [x0, x1, z0, z1] of SOLID) if (x > x0 - R && x < x1 + R && z > z0 - R && z < z1 + R) return false;
    for (const [cx, cz, r] of CIRC) if (Math.hypot(x - cx, z - cz) < r + R) return false; return true;
  };
  // upstairs: the balcony, the doors through the end walls and the end galleries, less their stairwells and tables
  // (library.js UPR / UPB)
  const UPR = [[6.92, 7.7, -19.2, 19.2], [7.05, 7.55, -L - 1.6, L + 1.6]], UPB = [];
  for (const e of [-1, 1]) { const zz = (a, b) => (e > 0 ? [L + a, L + b] : [-L - b, -L - a]); UPR.push([-W + .4, W - .4, ...zz(1.2, 5.3)]); UPB.push([-6.2, -2.95, ...zz(4.35, 5.7)]); for (const x of [-1.8, 3.6]) UPB.push([x - 1.35, x + 1.35, ...zz(2.05, 3.6)]); }
  const walkable1 = (x, z) => UPR.some(([a, b, c, d]) => x >= a && x <= b && z >= c && z <= d) && !UPB.some(([a, b, c, d]) => x > a - .3 && x < b + .3 && z > c - .3 && z < d + .3);
  // people as upright cylinders: [x, z, r, y0, y1]
  const crowd = [];
  const gatherPeople = () => { crowd.length = 0; const N = people && people(); if (!N || !N.people) return;
    for (const q of N.people) { const y0 = q.y0 || 0, seated = !!(q.seat || q.sit); crowd.push([q.pos.x, q.pos.z, seated ? .42 : .3, y0, y0 + (seated ? 1.35 : 1.8)]); } };

  // the body's spheres against the grid, the outer bounds and people: pushes P out, takes the push out of the velocity
  function resolve() {
    let n = 0;
    for (let it = 0; it < 3; it++) { let moved = false;
      for (const s of SPH) { const cy = P.y + s;
        const h = grid.nearest(P.x, cy, P.z, R, tmp); if (h) { const d = R - tmp[0] + 1e-4; P.x += tmp[1] * d; P.y += tmp[2] * d; P.z += tmp[3] * d; const vn = V.x * tmp[1] + vy * tmp[2] + V.z * tmp[3]; if (vn < 0) { V.x -= tmp[1] * vn; vy -= tmp[2] * vn; V.z -= tmp[3] * vn; } moved = true; n++; } }
      for (const [x, z, r, y0, y1] of crowd) { if (P.y + TALL < y0 || P.y > y1) continue; const dx = P.x - x, dz = P.z - z, d = Math.hypot(dx, dz), m = r + R; if (d >= m || d < 1e-5) continue; const nx = dx / d, nz = dz / d; P.x = x + nx * m; P.z = z + nz * m; const vn = V.x * nx + V.z * nz; if (vn < 0) { V.x -= nx * vn; V.z -= nz * vn; } moved = true; n++; }
      // the room's shell (windows and the skylight are glass, which the grid leaves out)
      if (P.x < -W + R) { P.x = -W + R; V.x = Math.max(0, V.x); } if (P.x > W - R) { P.x = W - R; V.x = Math.min(0, V.x); }
      if (P.z < -L - 6.1 + R) { P.z = -L - 6.1 + R; V.z = Math.max(0, V.z); } if (P.z > L + 6.1 - R) { P.z = L + 6.1 - R; V.z = Math.min(0, V.z); }
      if (P.y < 0) { P.y = 0; vy = Math.max(0, vy); } if (P.y + TALL > CEIL - .02) { P.y = CEIL - .02 - TALL; vy = Math.min(0, vy); }
      if (!moved) break; }
    return n;
  }
  // does the capsule fit with its feet at (x, y, z)? (grid only: furniture, walls; people separately)
  const fits = (x, y, z, r = R - .02) => { for (const s of SPH) if (grid.any(x, y + s, z, r)) return false; return !(Math.abs(x) > W - R || y + TALL > CEIL || y < -.001); };

  /* ---- routes for a click: a coarse 3D grid (40 cm nodes over the 10 cm one, each node a capsule that fits with
     8 cm to spare), A* over it, then shortened to the fewest straight legs that are clear for the capsule. The flight
     itself still flies them (same physics): nothing snaps. No route inside the budget: the straight line. ---- */
  // a node line runs down the middle of the gallery and its end doors (x 7.3: the doors are only 62 cm wide)
  const RS = .4, RX0 = 7.3 - 39 * RS, RZ0 = -L - 6.1 + R, RNX = Math.floor(2 * (W - R) / RS) + 1, RNY = Math.floor((CEIL - TALL - .1) / RS) + 1, RNZ = Math.floor(2 * (L + 6.1 - R) / RS) + 1, RN = RNX * RNY * RNZ;
  const rc = shared.route || (shared.route = new Uint8Array(RN)); // 0 not looked at yet, 1 fits, 2 does not (kept: the room does not move)
  const gS = new Float32Array(RN), par = new Int32Array(RN), stamp = new Uint32Array(RN), shut = new Uint32Array(RN); let gen = 0;
  const nid = (i, j, k) => (k * RNY + j) * RNX + i;
  // a node fits: the quick 20 cm box test first; near something, the exact capsule (so doorways stay open)
  const nfree = (i, j, k) => { if (i < 0 || j < 0 || k < 0 || i >= RNX || j >= RNY || k >= RNZ) return false; const n = nid(i, j, k); if (!rc[n]) { const x = RX0 + i * RS, y = j * RS + .02, z = RZ0 + k * RS, e = R + .06; rc[n] = y + TALL < CEIL && (!grid.boxHit(x - e, x + e, y - .04, y + TALL + .06, z - e, z + e) || fits(x, y, z, R - .01)) ? 1 : 2; } return rc[n] === 1; };
  const nodeNear = (x, y, z) => { const i0 = Math.round((x - RX0) / RS), j0 = Math.round(y / RS), k0 = Math.round((z - RZ0) / RS); let best = null, bd = 1e9;
    for (let r = 0; r <= 3 && !best; r++) for (let k = k0 - r; k <= k0 + r; k++) for (let j = j0 - r; j <= j0 + r; j++) for (let i = i0 - r; i <= i0 + r; i++) { if (Math.max(Math.abs(i - i0), Math.abs(j - j0), Math.abs(k - k0)) !== r || !nfree(i, j, k)) continue; const d = (RX0 + i * RS - x) ** 2 + (j * RS - y) ** 2 + (RZ0 + k * RS - z) ** 2; if (d < bd) { bd = d; best = [i, j, k]; } }
    return best; };
  // a straight leg the capsule can fly (sampled every 15 cm)
  const clearLeg = (a, b) => { const d = a.distanceTo(b), n = Math.max(1, Math.ceil(d / .15)); for (let q = 1; q <= n; q++) { const t = q / n; if (!fits(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t)) return false; } return true; };
  const NB = []; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) if (a || b || c) NB.push([a, b, c, Math.hypot(a, b, c) * RS]);
  // a generator: it works in slices (sliceMs at a time, the flight hovering meanwhile) up to budgetMs of work in all
  function* planRouteSliced(from, to, budgetMs = 400, sliceMs = 6) {
    let work = 0, t0 = performance.now(); const info = { found: false, expanded: 0, ms: 0, legs: 0, slices: 1 };
    from = from.clone();
    const s0 = nodeNear(from.x, from.y, from.z), g0 = nodeNear(to.x, to.y, to.z); if (!s0 || !g0) { info.ms = +(performance.now() - t0).toFixed(1); info.why = 'no node'; return { info, pts: null }; }
    gen++; const heap = [], push = (n, f) => { heap.push([f, n]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    const gx = g0[0], gy = g0[1], gz = g0[2], hh = (i, j, k) => Math.hypot(i - gx, j - gy, k - gz) * RS * 1.8, goal = nid(gx, gy, gz), start = nid(...s0);
    stamp[start] = gen; gS[start] = 0; par[start] = -1; push(start, hh(...s0));
    while (heap.length) {
      if ((info.expanded & 127) === 0) { const now = performance.now(); if (work + now - t0 > budgetMs) { info.why = 'budget'; break; } if (now - t0 > sliceMs) { work += now - t0; yield info; t0 = performance.now(); info.slices++; } }
      const [, n] = pop(); if (shut[n] === gen) continue; shut[n] = gen; info.expanded++;
      if (n === goal) { info.found = true; break; }
      const i = n % RNX, j = ((n / RNX) | 0) % RNY, k = (n / (RNX * RNY)) | 0;
      for (const [a, b, c, w] of NB) { const ii = i + a, jj = j + b, kk = k + c; if (!nfree(ii, jj, kk)) continue; if ((a && b && !nfree(i + a, j, k)) || (b && c && !nfree(i, j + b, k)) || (a && c && (!nfree(i + a, j, k) || !nfree(i, j, k + c)))) continue; // no cutting a corner
        const m = nid(ii, jj, kk); if (shut[m] === gen) continue; const g = gS[n] + w; if (stamp[m] === gen && gS[m] <= g) continue; stamp[m] = gen; gS[m] = g; par[m] = n; push(m, g + hh(ii, jj, kk)); }
    }
    if (!info.found) { info.ms = +(work + performance.now() - t0).toFixed(1); return { info, pts: null }; }
    const raw = []; for (let n = goal; n !== -1; n = par[n]) { const i = n % RNX, j = ((n / RNX) | 0) % RNY, k = (n / (RNX * RNY)) | 0; raw.push(new THREE.Vector3(RX0 + i * RS, j * RS + .02, RZ0 + k * RS)); } raw.reverse();
    raw[0] = from.clone(); const end = new THREE.Vector3(to.x, to.y, to.z); if (clearLeg(raw[raw.length - 1], end)) raw.push(end);
    // the fewest straight legs: from each kept point, the furthest point still in a clear line
    const pts = [raw[0]]; let a = 0; while (a < raw.length - 1) { let b = raw.length - 1; while (b > a + 1 && !clearLeg(raw[a], raw[b])) b--; pts.push(raw[b]); a = b; }
    info.legs = pts.length - 1; info.ms = +(work + performance.now() - t0).toFixed(1); info.nodes = raw.length; return { info, pts };
  }
  // the same, all at once (tests, tools)
  function planRoute(from, to, budgetMs = 400) { const g = planRouteSliced(from, to, budgetMs, 1e9); let r = g.next(); while (!r.done) r = g.next(); return r.value; }
  const occupied = (x, z, y) => { gatherPeople(); for (const [px, pz, r, y0] of crowd) if (Math.abs(y0 - y) < 1 && Math.hypot(px - x, pz - z) < r + R + .25) return true; return false; };
  // the floor surface is really there (a cell row at that height under the feet)
  const solidUnder = (x, z, F) => { const g = grid, i = Math.floor((x - g.o[0]) / g.h), j = Math.floor((F - g.o[1]) / g.h), k = Math.floor((z - g.o[2]) / g.h); return g.has(i, j, k) || g.has(i, j - 1, k); };
  // somewhere to land: the floors below the feet (gallery first if he is over it), rings out from below him and a
  // little ahead; walkable, the capsule fits standing there and on the way straight down, nobody there
  function findLanding(px, py, pz, aheadX = 0, aheadZ = 0, maxR = 2.6) {
    const floors = []; if (py >= GLY - .05) floors.push(GLY); floors.push(0);
    const cx = px + aheadX, cz = pz + aheadZ; gatherPeople();
    for (const F of floors) {
      if (F > py + .01) continue;
      for (let r = 0; r <= maxR + 1e-6; r += .2) { const n = r < .01 ? 1 : Math.ceil(2 * Math.PI * r / .25);
        for (let a = 0; a < n; a++) { const x = cx + Math.cos(a / n * 2 * Math.PI) * r, z = cz + Math.sin(a / n * 2 * Math.PI) * r;
          if (F === 0 ? !walkable0(x, z) : !walkable1(x, z)) continue;
          if (!solidUnder(x, z, F) || !fits(x, F + .01, z)) continue;
          let clear = true; for (const [qx, qz, qr, y0] of crowd) if (Math.abs(y0 - F) < 1 && Math.hypot(qx - x, qz - z) < qr + R + .25) { clear = false; break; } if (!clear) continue;
          // straight down from flight height to it: the capsule fits all the way (steps of 25 cm)
          for (let y = Math.max(F, Math.min(py, F + 3)); y > F; y -= .25) if (!fits(x, y, z)) { clear = false; break; } if (!clear) continue;
          return { x, y: F, z, valid: true, floor: F === GLY ? 1 : 0 };
        } }
    }
    return null;
  }

  function step(h, inp) {
    S.t += h; S.steps++; P0.copy(P);
    if (S.steps % 6 === 0) gatherPeople();
    const boost = !!inp.boost, top = boost ? SPEED.boost : SPEED.cruise;
    // where the input points, in the camera's frame
    const cy = inp.yaw ?? cam.yaw, fx = -Math.sin(cy), fz = -Math.cos(cy), rx = -fz, rz = fx;
    let mx = (inp.x || 0), my = (inp.y || 0); const ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; }
    let tx = (fx * my + rx * mx) * top, tz = (fz * my + rz * mx) * top;
    if (ml > .05 || inp.up || inp.down) { flyTo = null; route = null; planner = null; }
    if (inp.flyTo && !(flyTo && flyTo.src === inp.flyTo)) { flyTo = { x: inp.flyTo.x, y: inp.flyTo.y ?? P.y, z: inp.flyTo.z, land: !!inp.flyTo.land, src: inp.flyTo }; if (S.mode === 'landing') { S.mode = 'flying'; landT = null; } planTo(); replanned = false; }
    let vyRoute = null;
    if (flyTo && route && S.mode === 'flying') { // along the planned legs: straight at the next corner (3D), speed capped by the climb and descent rates
      let wp = route[ri]; const last = ri === route.length - 1;
      if (!last && (P.distanceTo(wp) < .55 || (S.steps % 12 === 0 && clearLeg(P, route[ri + 1])))) { ri++; wp = route[ri]; routeBest = 1e9; }
      const dx = wp.x - P.x, dy = wp.y - P.y, dz = wp.z - P.z, d = Math.hypot(dx, dy, dz), sp = ri === route.length - 1 ? Math.min(top, d * 1.9) : top;
      let ux = d > 1e-4 ? dx / d * sp : 0, uy = d > 1e-4 ? dy / d * sp : 0, uz = d > 1e-4 ? dz / d * sp : 0; const k = uy > SPEED.ascent ? SPEED.ascent / uy : uy < -SPEED.descent ? -SPEED.descent / uy : 1;
      tx = ux * k; tz = uz * k; vyRoute = uy * k; holdY = P.y;
      if (d < routeBest - .05) { routeBest = d; routeStall = 0; } else routeStall += h;
      if (routeStall > 2) { routeStall = 0; if (!replanned) { replanned = true; planTo(); } else { route = null; routeInfo.fallback = true; } }
      if (ri === route.length - 1 && d < .25 && S.speed < .3) { const l = flyTo.land; flyTo = null; route = null; holdY = P.y; if (l) requestLand(); }
    } else if (flyTo && planner && S.mode === 'flying') { tx = tz = 0; // thinking about the way: a hover for a moment
    } else if (flyTo && S.mode === 'flying') { // to a clicked point: there at cruise, easing in over the last metre and a half, a little above it
      const dx = flyTo.x - P.x, dz = flyTo.z - P.z, d = Math.hypot(dx, dz), sp = Math.min(top, d * 1.9);
      tx = d > 1e-3 ? dx / d * sp : 0; tz = d > 1e-3 ? dz / d * sp : 0; holdY = clamp(Math.max(flyTo.y + 1.1, Math.min(P.y, flyTo.y + 3)), 0, CEIL - TALL - .1);
      if (d < .25 && S.speed < .3) { const l = flyTo.land; flyTo = null; if (l) requestLand(); }
    }
    // landing: the horizontal speed bleeds off toward the spot, then down, softly at the end
    let vyT;
    if (S.mode === 'landing' && landT) {
      if (S.steps % 30 === 0 && occupied(landT.x, landT.z, landT.y)) { const n = findLanding(landT.x, P.y, landT.z); if (n) Object.assign(landT, n); else { S.mode = 'flying'; landT = null; holdY = P.y; } }
    }
    if (S.mode === 'landing' && landT) {
      const dx = landT.x - P.x, dz = landT.z - P.z, d = Math.hypot(dx, dz), sp = Math.min(1.8, d * 2.2);
      tx = d > 1e-4 ? dx / d * sp : 0; tz = d > 1e-4 ? dz / d * sp : 0;
      const above = P.y - landT.y; vyT = d > .6 ? -Math.min(.6, above) : -clamp(above * 1.5, .3, 1.6); if (above < .25) vyT = -clamp(above * 1.6, .08, .4);
      if (above < .004 && d < .06) { P.y = landT.y; V.set(0, 0, 0); vy = ay = 0; A.set(0, 0, 0); S.mode = 'landed'; holdY = P.y; }
    } else if (S.mode === 'flying') {
      if (inp.up) { vyT = SPEED.ascent; holdY = P.y; } else if (inp.down) { vyT = -SPEED.descent; holdY = P.y; }
      else if (vyRoute !== null) vyT = vyRoute;
      else { const tgt = holdY + drift(S.t, 1) * .06; vyT = clamp((tgt - P.y) * 2.6, -SPEED.descent, SPEED.ascent); }
      const fl = floorAt(P.x, P.z, P.y); if (holdY < fl + .05) holdY = fl + .05; holdY = Math.min(holdY, CEIL - TALL - .05);
    } else vyT = 0;
    // openings (2026-12-25): flying at an arch or a door a little too high or too low, he eases to the height where he fits,
    // instead of bumping off; only while moving under his own steam, not when rising or sinking on purpose
    if (S.mode === 'flying' && !vyRoute && !inp.up && !inp.down && !flyTo && Math.hypot(tx, tz) > .5 && S.steps % 4 === 0) {
      const tl = Math.hypot(tx, tz), ux = tx / tl, uz = tz / tl, far = .45 + Math.min(1.6, Math.hypot(V.x, V.z) * .4);
      const clearAt = (y) => { for (let d = .2; d <= far + 1e-6; d += .2) if (!fits(P.x + ux * d, y, P.z + uz * d)) return false; return true; };
      if (!clearAt(P.y)) for (let q = 1; q <= 9; q++) { let hit = null; for (const sg of [1, -1]) { const y = P.y + sg * q * .1; if (y >= floorAt(P.x, P.z, P.y) && y + TALL < CEIL && fits(P.x, y, P.z) && clearAt(y)) { hit = y; break; } } if (hit !== null) { holdY = hit; vyT = clamp((hit - P.y) * 4, -SPEED.descent, SPEED.ascent); assist++; break; } }
    }
    if (S.mode === 'landed' || S.mode === 'off') { S.speed = 0; return; }
    // velocity follows its target through a critically damped spring (no jump in acceleration): to cruise in ~0.65 s,
    // to a stop in ~0.55 s
    const moving = Math.hypot(tx, tz) > Math.hypot(V.x, V.z) - .01 && Math.hypot(tx, tz) > .05, w = moving ? 7.3 : 8.6;
    A.x += (w * w * (tx - V.x) - 2 * w * A.x) * h; A.z += (w * w * (tz - V.z) - 2 * w * A.z) * h; V.x += A.x * h; V.z += A.z * h;
    const wy = 6.5; ay += (wy * wy * (vyT - vy) - 2 * wy * ay) * h; vy += ay * h;
    // a small lateral drift while hovering (not when flying somewhere)
    const still = Math.hypot(tx, tz) < .05 ? 1 : 0, sx = still * (drift(S.t, 5) - drift(S.t - h, 5)) * .05 / h, sz = still * (drift(S.t, 9) - drift(S.t - h, 9)) * .05 / h;
    P.x += (V.x + sx) * h; P.y += vy * h; P.z += (V.z + sz) * h;
    const c = resolve(); if (c) S.contacts++;
    // heading: toward the way he moves (or the input), a turning rate; the body leans into speed and banks into turns
    const hs = Math.hypot(V.x, V.z); S.speed = hs;
    if (hs > .3 || ml > .05) wantH = hs > .3 ? Math.atan2(-V.x, -V.z) : Math.atan2(-tx, -tz);
    const e = ang(wantH - yaw), yr = clamp(e * 4, -3, 3); yawRate += (yr - yawRate) * damp(10, h); yaw = ang(yaw + yawRate * h);
    const fwdV = V.x * -Math.sin(yaw) + V.z * -Math.cos(yaw), fwdA = A.x * -Math.sin(yaw) + A.z * -Math.cos(yaw);
    const tiltT = TILT * clamp(fwdV / SPEED.boost * .8 + fwdA / 14 * .35, -.35, 1), bankT = clamp(Math.atan(hs * yawRate / 9.81) * 1.6, -BANK, BANK);
    pose.tilt += (tiltT - pose.tilt) * damp(7, h); pose.bank += (bankT - pose.bank) * damp(7, h);
    // turn lead: the head first, then the shoulders, then the hips (offsets from the body's yaw)
    pose.head += (clamp(e, -1.1, 1.1) - pose.head) * damp(14, h); pose.shoulders += (clamp(e, -1.1, 1.1) * .55 - pose.shoulders) * damp(6, h); pose.hips += (clamp(e, -1.1, 1.1) * .22 - pose.hips) * damp(3.5, h);
    S.floor = P.y - floorAt(P.x, P.z, P.y) < .02 ? (floorAt(P.x, P.z, P.y) === GLY ? 1 : 0) : -1; S.airborne = S.floor < 0;
  }

  // where a click sends him: a hover just above the clicked point (1.1 m over a floor), by the planned route
  function planTo() {
    const goal = new THREE.Vector3(flyTo.x, clamp(flyTo.y + 1.1, 0, CEIL - TALL - .1), flyTo.z);
    if (api.noRoute) { route = null; routeInfo = { fallback: true, disabled: true }; return; } // tests: the straight line only
    planner = planRouteSliced(P, goal); route = null; routeInfo = { planning: true }; pump(); // most routes finish in the first slice
  }
  // a few more milliseconds of an unfinished plan (called once per frame); done: fly it, or the straight line
  function pump() {
    if (!planner) return; const r = planner.next(); if (!r.done) return; planner = null;
    routeInfo = r.value.info; routeInfo.fallback = !r.value.pts; route = r.value.pts; ri = route ? Math.min(1, route.length - 1) : 0; routeBest = 1e9; routeStall = 0;
  }
  function requestLand() {
    const N = findLanding(P.x, P.y, P.z, V.x * .35, V.z * .35);
    if (N) { landT = N; Object.assign(landingTarget, N); S.mode = 'landing'; flyTo = null; route = null; planner = null; return true; }
    const F = floorAt(P.x, P.z, P.y); Object.assign(landingTarget, { x: P.x, y: F, z: P.z, valid: false, floor: F === GLY ? 1 : 0 }); return false;
  }

  // the camera: behind and a little above the body's centre of mass, further back at speed; it never passes through the
  // room (pulled in along its line when something is between), eases back out slowly, keeps the horizon level, no shake
  const camTarget = new THREE.Vector3(), rigP = new THREE.Vector3(), rigL = new THREE.Vector3(), outP = new THREE.Vector3(), outL = new THREE.Vector3(), blendP = new THREE.Vector3(), blendL = new THREE.Vector3(), lastT = new THREE.Vector3(); let blend = 1;
  function updateCamera(dt, inp, snap = false) {
    camTarget.set(pos.x, pos.y + 1.05, pos.z);
    if (inp && inp.look) { cam.yaw = ang(cam.yaw - (inp.look.dx || 0)); cam.pitch = clamp(cam.pitch - (inp.look.dy || 0), -1.0, .5); }
    else if (S.speed > .6) { const e = ang(yaw - cam.yaw); cam.yaw = ang(cam.yaw + e * damp(1.4, dt)); } // swings round behind him when he flies on
    const want = 3.9 + .32 * Math.min(S.speed, SPEED.boost);
    const dx = Math.sin(cam.yaw) * Math.cos(cam.pitch), dy = -Math.sin(cam.pitch), dz = Math.cos(cam.yaw) * Math.cos(cam.pitch);
    // the furthest free distance along that line, now and where he will be in a third of a second (so a beam or a
    // column coming between is seen early and the camera draws in smoothly rather than jumping)
    const freeAlong = (ox, oy, oz, r) => { for (let d = .35; d <= want; d += .1) { const x = ox + dx * d, y = oy + dy * d, z = oz + dz * d; if (grid.any(x, y, z, r) || Math.abs(x) > W - .25 || y > CEIL - .25 || y < .3) return Math.max(.35, d - .12); } return want; };
    const free = Math.min(freeAlong(camTarget.x, camTarget.y, camTarget.z, .24), freeAlong(camTarget.x + V.x * .35, camTarget.y + vy * .35, camTarget.z + V.z * .35, .3) + .25);
    if (snap) cam.dist = free;
    else if (free < cam.dist) { const inside = grid.any(camTarget.x + dx * cam.dist, camTarget.y + dy * cam.dist, camTarget.z + dz * cam.dist, .1); cam.dist = Math.max(free, cam.dist - (inside ? 14 : 7) * dt, cam.dist + (free - cam.dist) * damp(inside ? 14 : 7, dt) - 1e-9); cam.dist = Math.min(cam.dist, Math.max(free, cam.dist)); }
    else cam.dist += (free - cam.dist) * damp(1.3, dt);
    const p0 = T1.copy(cam.pos); rigP.set(camTarget.x + dx * cam.dist, camTarget.y + dy * cam.dist, camTarget.z + dz * cam.dist); rigL.copy(camTarget);
    if (snap) { cam.pos.copy(rigP); cam.look.copy(rigL); }
    else {
      // just after enter(): from the camera's own pose into the flight rig, over 0.7 s (smoothstep, position and look)
      if (blend < 1) { blend = Math.min(1, blend + dt / .7); const s = blend * blend * (3 - 2 * blend); outP.lerpVectors(blendP, rigP, s); outL.lerpVectors(blendL, rigL, s); } else { outP.copy(rigP); outL.copy(rigL); }
      // and never faster than ~5.5 m/s against him (12 if the camera is inside something), position and look alike
      const lim = (out, prev, cur, k) => { const ex = out.x - camTarget.x - (prev.x - lastT.x), ey = out.y - camTarget.y - (prev.y - lastT.y), ez = out.z - camTarget.z - (prev.z - lastT.z), m = Math.hypot(ex, ey, ez), cap = k * dt;
        const f = m > cap ? cap / m : 1; cur.set(prev.x - lastT.x + camTarget.x + ex * f, prev.y - lastT.y + camTarget.y + ey * f, prev.z - lastT.z + camTarget.z + ez * f); };
      const inside = grid.any(cam.pos.x, cam.pos.y, cam.pos.z, .1);
      lim(outP, p0, cam.pos, inside ? 12 : 5.5); T2.copy(cam.look); lim(outL, T2, cam.look, 5.5);
    }
    lastT.copy(camTarget); cam.jump = snap ? 0 : p0.distanceTo(cam.pos) / Math.max(dt, 1e-4);
    if (driveCamera && camera) { camera.position.copy(cam.pos); camera.up.set(0, 1, 0); camera.lookAt(cam.look); }
  }

  function placeBody() {
    body.position.copy(pos); body.rotation.order = 'YXZ'; body.rotation.set(-pose.tilt, yaw, pose.bank * Math.sign(1));
    pose.yaw = yaw; pose.com.set(pos.x, pos.y + 1.0, pos.z);
  }

  const api = {
    get state() { return S.mode; }, get assist() { return assist; }, info: S, pos, vel, pose, cam, landingTarget, grid,
    get canLand() { return landingTarget.valid; },
    get route() { return route; }, get routeInfo() { return routeInfo; }, planRoute,
    get sim() { return P; }, get vy() { return vy; }, get holdY() { return holdY; }, body,
    enter(p, y = 0) {
      P.copy(p); P0.copy(p); pos.copy(p); V.set(0, 0, 0); A.set(0, 0, 0); vy = ay = 0; yaw = wantH = y; yawRate = 0; acc = 0; flyTo = null; landT = null; lastLandKey = false;
      pose.tilt = pose.bank = pose.head = pose.shoulders = pose.hips = 0;
      const fl = floorAt(p.x, p.z, p.y); holdY = Math.max(p.y, fl + 1.1); // lifts off to a hover just above head height of the floor
      S.mode = 'flying'; S.t = 0; S.steps = 0; S.contacts = 0; gatherPeople();
      cam.yaw = y; cam.pitch = -.18; if (camera) { // from wherever the camera is now: no cut
        const toCam = T1.copy(camera.position).sub(T2.set(p.x, p.y + 1.05, p.z)); const d = toCam.length(); if (d > .5) { cam.yaw = Math.atan2(toCam.x, toCam.z); cam.pitch = clamp(-Math.asin(clamp(toCam.y / d, -1, 1)), -1, .5); cam.dist = Math.min(d, 6); } }
      if (standIn && !body.parent) { scene.add(body); added = true; } placeBody();
      // the camera starts where it is and blends into the rig (no cut)
      lastT.set(p.x, p.y + 1.05, p.z);
      if (camera) { blendP.copy(camera.position); camera.getWorldDirection(T1); blendL.copy(camera.position).addScaledVector(T1, Math.max(1, camera.position.distanceTo(lastT))); cam.pos.copy(blendP); cam.look.copy(blendL); blend = 0; updateCamera(0, null, false); }
      else { blend = 1; updateCamera(0, null, true); }
      route = null; planner = null; routeInfo = null; return api;
    },
    exit() { S.mode = 'off'; V.set(0, 0, 0); A.set(0, 0, 0); vy = ay = 0; flyTo = null; landT = null; if (added && body.parent === scene) scene.remove(body); added = false; route = null; planner = null; return P.clone(); }, // only what enter() added
    land() { return requestLand(); },
    findLanding: (x, y, z) => findLanding(x, y, z), fits,
    update(dt, inp = {}) {
      if (S.mode === 'off') return;
      if (inp.land && !lastLandKey && S.mode === 'flying') requestLand(); lastLandKey = !!inp.land;
      pump(); acc += Math.min(Math.max(dt, 0), .25); let n = 0;
      while (acc >= H - 1e-9 && n < 40) { step(H, inp); acc -= H; n++; }
      const a = clamp(acc / H, 0, 1); pos.lerpVectors(P0, P, a);
      if (S.mode === 'flying' && S.t >= previewAt) { previewAt = S.t + .25; const N = findLanding(P.x, P.y, P.z, V.x * .35, V.z * .35, 1.6); if (N) Object.assign(landingTarget, N); else { const F = floorAt(P.x, P.z, P.y); Object.assign(landingTarget, { x: P.x, y: F, z: P.z, valid: false, floor: F === GLY ? 1 : 0 }); } }
      placeBody(); updateCamera(dt, inp);
    },
  };
  if (typeof window !== 'undefined') window.__flight = api;
  return api;
}

// keyboard codes held -> flight input (the UI's mobile buttons can build the same object)
export function keyInput(keys) {
  const k = (c) => keys.has(c);
  return { x: (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0), y: (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0),
    up: k('KeyO'), down: k('KeyP'), boost: k('Space') || k('ShiftLeft') || k('ShiftRight') || k('Shift'), land: k('KeyT') };
}
