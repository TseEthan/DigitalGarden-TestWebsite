// Identity momentum: a brass gyroscope balanced on a point. The motion is real rigid-body physics (a heavy symmetric top):
// gravity pulls the top over, its spin turns that pull into a slow sideways turn (precession), and a push makes it
// wobble (nutation) before it settles. Push it one way and it moves at right angles, the way spinning things do.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches, cv = document.getElementById('top');
const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true }); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, .1, 100);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .55;

/* ---------- light: one warm key from high on the left, a cool rim behind ---------- */
const key = new THREE.DirectionalLight('#ffd9a6', 2.6); key.position.set(-4, 9, 5); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 6; key.shadow.bias = -.0004;
Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 25 }); scene.add(key);
const rim = new THREE.DirectionalLight('#9fc4ff', 1.1); rim.position.set(3, 3, -6); scene.add(rim); scene.add(new THREE.HemisphereLight('#fff1dd', '#2a1d14', .35));

/* ---------- the stand: a dark stone column with a polished cup on top; the pivot is at the origin ---------- */
const brass = new THREE.MeshPhysicalMaterial({ color: '#d9a85a', metalness: 1, roughness: .22, clearcoat: .4, clearcoatRoughness: .2 });
const steel = new THREE.MeshPhysicalMaterial({ color: '#c9ccd2', metalness: 1, roughness: .18 });
const stone = new THREE.MeshPhysicalMaterial({ color: '#211915', roughness: .42, clearcoat: .6, clearcoatRoughness: .25 });
const FLOOR = -2.3, mesh = (g, m, shadow = true) => { const o = new THREE.Mesh(g, m); o.castShadow = shadow; o.receiveShadow = true; return o; };
const stand = new THREE.Group(); scene.add(stand);
stand.add(mesh(new THREE.LatheGeometry([[0, FLOOR], [.78, FLOOR], [.8, FLOOR + .1], [.62, FLOOR + .2], [.3, FLOOR + .32], [.22, FLOOR + .5], [.2, -.32], [.26, -.22], [.27, -.12], [.06, -.05], [0, -.05]].map(([x, y]) => new THREE.Vector2(x, y)), 64), stone));
stand.add(mesh(new THREE.LatheGeometry([[.0, -.08], [.27, -.12], [.28, -.06], [.2, -.03], [.05, -.02], [0, -.02]].map(([x, y]) => new THREE.Vector2(x, y)), 48), new THREE.MeshPhysicalMaterial({ color: '#a8803f', metalness: 1, roughness: .45 })));
const floor = new THREE.Mesh(new THREE.CircleGeometry(14, 64).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: .42 })); floor.position.y = FLOOR; floor.receiveShadow = true; scene.add(floor);

/* ---------- the gyroscope: a spoked flywheel inside a two-ring cage, on one axle ---------- */
const AX = 1, TIP = 2.1; // the flywheel's centre and the top of the axle, measured up the axle from the pivot
const body = new THREE.Group(), cage = new THREE.Group(), wheel = new THREE.Group(); scene.add(body, cage); body.add(wheel);
{ const s = new THREE.Shape(); s.absarc(0, 0, .78, 0, Math.PI * 2, false); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, h = new THREE.Path(); h.absarc(Math.cos(a) * .45, Math.sin(a) * .45, .16, 0, Math.PI * 2, true); s.holes.push(h); }
  const web = new THREE.ExtrudeGeometry(s, { depth: .06, bevelEnabled: true, bevelSize: .01, bevelThickness: .01, curveSegments: 40 }).translate(0, 0, -.03).rotateX(Math.PI / 2); wheel.add(mesh(web, brass));
  wheel.add(mesh(new THREE.TorusGeometry(.8, .1, 24, 96).rotateX(Math.PI / 2).scale(1, 1.5, 1), brass)); wheel.add(mesh(new THREE.CylinderGeometry(.13, .13, .22, 32), brass));
  for (let i = 0; i < 6; i++) { const m = mesh(new THREE.BoxGeometry(.05, .05, .02), new THREE.MeshStandardMaterial({ color: '#3a2414', roughness: .6 })); const a = i / 6 * Math.PI * 2 + Math.PI / 6; m.position.set(Math.cos(a) * .82, .155, Math.sin(a) * .82); m.rotation.y = -a; wheel.add(m); } // small dark marks on the rim, so the spin reads
  wheel.position.y = AX; }
cage.add(mesh(new THREE.CylinderGeometry(.035, .035, TIP - .08, 16).translate(0, (TIP - .08) / 2 + .08, 0), steel), mesh(new THREE.ConeGeometry(.05, .1, 16).rotateX(Math.PI).translate(0, .05, 0), steel), mesh(new THREE.SphereGeometry(.09, 24, 16).translate(0, TIP, 0), brass));
for (const r of [0, Math.PI / 2]) { const ring = mesh(new THREE.TorusGeometry(1.0, .03, 16, 120), steel); ring.rotation.y = r; ring.position.y = AX; cage.add(ring); }
cage.add(mesh(new THREE.TorusGeometry(1.0, .025, 12, 120).rotateX(Math.PI / 2).translate(0, AX, 0), steel));

/* ---------- the physics: a heavy symmetric top on a fixed point, in toy units ---------- */
// mgl: gravity's lever on the top; A: inertia across the axle (about the pivot); C: inertia along it; SPIN: the spin a small motor in the stand keeps up
const mgl = 1, A = .7, C = .55, SPIN = 5;
const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, .35).normalize(), .42), Lm = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const axis = (qq, out) => out.set(0, 1, 0).applyQuaternion(qq);
{ const e = axis(q, new THREE.Vector3()), Om = mgl / (C * SPIN); Lm.copy(e).multiplyScalar(C * SPIN).add(UP.clone().sub(e.clone().multiplyScalar(e.y)).multiplyScalar(A * Om)); } // start in a steady turn
const _e = new THREE.Vector3(), _w = new THREE.Vector3(), _t = new THREE.Vector3(), _a = new THREE.Vector3();
// how fast it turns (world frame) for a given momentum: across the axle it is light, along it heavier
const omega = (qq, L, out) => { axis(qq, _e); return out.copy(L).multiplyScalar(1 / A).addScaledVector(_e, (1 / C - 1 / A) * L.dot(_e)); };
const torque = (qq, out) => { axis(qq, _e); return out.crossVectors(_e, UP).multiplyScalar(-mgl); }; // (l·axis) × (−m g up)
function deriv(qq, L) { const w = omega(qq, L, new THREE.Vector3()), dq = new THREE.Quaternion(w.x, w.y, w.z, 0).multiply(qq); return [new THREE.Vector4(dq.x * .5, dq.y * .5, dq.z * .5, dq.w * .5), torque(qq, new THREE.Vector3())]; }
const addQ = (qq, d, h) => new THREE.Quaternion(qq.x + d.x * h, qq.y + d.y * h, qq.z + d.z * h, qq.w + d.w * h).normalize();
function rk4(h) {
  const [d1, t1] = deriv(q, Lm), [d2, t2] = deriv(addQ(q, d1, h / 2), Lm.clone().addScaledVector(t1, h / 2)), [d3, t3] = deriv(addQ(q, d2, h / 2), Lm.clone().addScaledVector(t2, h / 2)), [d4, t4] = deriv(addQ(q, d3, h), Lm.clone().addScaledVector(t3, h));
  const d = new THREE.Vector4().addScaledVector(d1, 1).addScaledVector(d2, 2).addScaledVector(d3, 2).addScaledVector(d4, 1); q.copy(addQ(q, d, h / 6));
  Lm.addScaledVector(t1, h / 6).addScaledVector(t2, h / 3).addScaledVector(t3, h / 3).addScaledVector(t4, h / 6);
}
// what keeps it going: the motor holds the spin, the bearing slowly calms the wobble, and past a steep lean it is eased back up
function hold(h) {
  axis(q, _e); const s = Lm.dot(_e); Lm.addScaledVector(_e, (C * SPIN - s) * (1 - Math.exp(-h * .8)));
  const tilt = Math.acos(Math.min(1, _e.y)), Om = mgl / (C * SPIN), right = .03 + 2.2 * smooth(.95, 1.35, tilt);
  omega(q, Lm, _w); _t.copy(_w).addScaledVector(_e, -_w.dot(_e)); // the turning across the axle
  _a.copy(UP).addScaledVector(_e, -_e.y).multiplyScalar(Om).add(new THREE.Vector3().crossVectors(_e, UP).multiplyScalar(right)); // a steady turn, plus a little lift
  Lm.addScaledVector(_a.sub(_t), A * (1 - Math.exp(-h * .35)));
}
const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

/* ---------- pushing it: a drag is a sideways push on the top of the axle ---------- */
let drag = null; const push = new THREE.Vector3(), right = new THREE.Vector3(), fwd = new THREE.Vector3();
cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); document.body.classList.add('pushed'); });
cv.addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
  camera.getWorldDirection(fwd).setY(0).normalize(); right.crossVectors(fwd, UP); const f = right.multiplyScalar(dx).addScaledVector(fwd, -dy).multiplyScalar(.0016 * 1000 / Math.max(innerWidth, innerHeight));
  axis(q, _e); push.crossVectors(_e.multiplyScalar(TIP), f); Lm.add(push); if (reduce) last = performance.now(); });
for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, () => { drag = null; });

/* ---------- the path the top of the axle draws: loops when it wobbles, a smooth circle when it settles ---------- */
const N = 900, trailP = new Float32Array(N * 3), trailC = new Float32Array(N * 4), trailG = new THREE.BufferGeometry(); trailG.setAttribute('position', new THREE.BufferAttribute(trailP, 3)); trailG.setAttribute('color', new THREE.BufferAttribute(trailC, 4));
const trail = new THREE.Line(trailG, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })); trail.frustumCulled = false; scene.add(trail); let filled = 0;
const pushTrail = (p) => { trailP.copyWithin(3, 0, (N - 1) * 3); trailP.set([p.x, p.y, p.z], 0); filled = Math.min(N, filled + 1); for (let i = 0; i < N; i++) { const k = i < filled ? Math.pow(1 - i / N, 1.6) * .55 : 0; trailC.set([1, .86, .6, k], i * 4); } trailG.attributes.position.needsUpdate = trailG.attributes.color.needsUpdate = true; };

/* ---------- numbers, quietly ---------- */
const out = { spin: document.getElementById('spin'), tilt: document.getElementById('tilt'), prec: document.getElementById('prec') }; let az = null, azRate = 0, shown = 0;
const read = (dt) => { axis(q, _e); const a = Math.atan2(_e.z, _e.x); if (az !== null) { let d = a - az; d = (d + Math.PI * 3) % (Math.PI * 2) - Math.PI; azRate += (d / Math.max(dt, 1e-3) - azRate) * Math.min(1, dt * .35); } az = a;
  if ((shown -= dt) > 0) return; shown = .25; out.spin.textContent = (Lm.dot(_e) / C / (2 * Math.PI)).toFixed(2) + ' turns/s'; out.tilt.textContent = Math.round(Math.acos(Math.min(1, _e.y)) * 180 / Math.PI) + '°';
  out.prec.textContent = Math.abs(azRate) > .02 ? Math.round(2 * Math.PI / Math.abs(azRate)) + ' s a lap' : 'still'; };

/* ---------- picture ---------- */
const look = new THREE.Vector3(0, .35, 0); let spinA = 0, last = performance.now(), mx = 0, my = 0, sx = 0, sy = 0;
addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; } });
function place() { const tall = camera.aspect < .9; sx += (mx - sx) * .03; sy += (my - sy) * .03; const r = tall ? 15.5 : 10.4, a = -.5 + sx * .25, el = .3 + sy * .08; camera.position.set(Math.sin(a) * Math.cos(el) * r, Math.sin(el) * r + .2, Math.cos(a) * Math.cos(el) * r); look.set(tall ? 0 : -1.25, tall ? 1.9 : .15, 0); camera.lookAt(look); }
function frame(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  if (!reduce || drag) { const n = 8, h = dt / n; for (let i = 0; i < n; i++) { rk4(h); hold(h); } }
  // the cage follows the axle without the spin; the flywheel adds the spin on top
  axis(q, _e); cage.quaternion.setFromUnitVectors(UP, _e); omega(q, Lm, _w); if (!reduce || drag) spinA += _w.dot(_e) * dt; body.quaternion.copy(cage.quaternion); wheel.rotation.y = spinA;
  pushTrail(_e.clone().multiplyScalar(TIP)); read(dt); place(); renderer.render(scene, camera); requestAnimationFrame(frame);
}
const size = () => { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 40 : 32; camera.updateProjectionMatrix(); };
addEventListener('resize', size); size(); requestAnimationFrame(frame);
