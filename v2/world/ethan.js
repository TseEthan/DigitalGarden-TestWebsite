// Ethan, as a small jointed figure: dark side-swept hair, white open-collar shirt, jeans.
// Faces +z. The origin is the hips. Poses are plain numbers, so any two poses can blend into each other.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const PI = Math.PI, V = (x, y, z) => new THREE.Vector3(x, y, z);

// R and L are the hand positions (his right is -x). N is the way the palm faces. c is how closed the fingers are.
export const REST = {
  Rx: -.1, Ry: .27, Rz: .36, RNx: 0, RNy: -1, RNz: .1, Rc: .5, Lx: .1, Ly: .27, Lz: .36, LNx: 0, LNy: -1, LNz: .1, Lc: .5,
  lean: .08, twist: 0, roll: 0, rise: 0, turn: 0, el: 0, hx: .0, hy: 0, hz: 0, hs: 1, shake: 0, hairUp: 0,
  open: 1, happy: 0, wide: 0, lid: 0, lx: 0, ly: 0, by: 0, ba: 0, mw: .19, mc: .5, mo: 0, teeth: 1, grit: 0, wob: 0, blush: .25, red: 0, sweat: 0, vein: 0,
};

/* the head: an egg and a jaw melted into one surface, so the drawn face can wrap it exactly */
const hit = (d, c, r) => { const ox = -c[0] / r[0], oy = -c[1] / r[1], oz = -c[2] / r[2], x = d.x / r[0], y = d.y / r[1], z = d.z / r[2], A = x * x + y * y + z * z, B = ox * x + oy * y + oz * z, C = ox * ox + oy * oy + oz * oz - 1, q = B * B - A * C; return q < 0 ? 0 : (-B + Math.sqrt(q)) / A; };
const egg = (d) => { const a = hit(d, [0, 0, 0], [.111, .137, .12]), b = hit(d, [0, -.06, .02], [.088, .08, .089]), k = .014, h = clamp(.5 + .5 * (a - b) / k); return b + (a - b) * h + k * h * (1 - h); };

/* The modelled head (blender/head.py -> models/head.glb): skin, hair and ears, in this file's head space. The skin was cast
   from the head's origin on a regular grid of directions, so its vertices are also a table of how far the surface is in each
   direction: `skull(d)` reads it, and the drawn face and HORUS's implants sit on the new surface. Falls back to the egg. */
const HG = { nu: 121, nv: 89 }, HEAD = await (async () => {
  if (!/head=new/.test(location.search)) return null;   // off by default: the user preferred the original head (2026-12-14)
  try {
    const [{ GLTFLoader }, { DRACOLoader }] = await Promise.all([import('three/addons/loaders/GLTFLoader.js'), import('three/addons/loaders/DRACOLoader.js')]);
    const draco = new DRACOLoader().setDecoderPath(new URL('./vendor/three/addons/libs/draco/gltf/', import.meta.url).href);
    const gl = await new GLTFLoader().setDRACOLoader(draco).loadAsync(new URL('./models/head.glb', import.meta.url).href); draco.dispose();
    const G = {}; gl.scene.traverse((o) => { if (o.isMesh) { o.updateWorldMatrix(true, false); G[o.name] = o.geometry.applyMatrix4(o.matrixWorld); } });
    const T = new Float32Array(HG.nu * HG.nv), p = G.head_skin.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const r = v.length(), a = Math.atan2(v.x, v.z), e = Math.asin(clamp(v.y / r, -1, 1)), iu = Math.round((a + Math.PI) / (2 * Math.PI) * (HG.nu - 1)), iv = Math.round((e + Math.PI / 2) / Math.PI * (HG.nv - 1)); T[iv * HG.nu + iu] = r; if (iu === 0) T[iv * HG.nu + HG.nu - 1] = r; if (iu === HG.nu - 1) T[iv * HG.nu] = r; }
    for (const iv of [0, HG.nv - 1]) { let m = 0; for (let iu = 0; iu < HG.nu; iu++) m = Math.max(m, T[iv * HG.nu + iu]); T.fill(m, iv * HG.nu, iv * HG.nu + HG.nu); }
    return { G, T };
  } catch (e) { console.warn('head.glb did not load; using the simple head', e); return null; }
})();
export const skull = HEAD ? (d) => {
  const l = Math.hypot(d.x, d.y, d.z), fu = (Math.atan2(d.x, d.z) + Math.PI) / (2 * Math.PI) * (HG.nu - 1), fv = (Math.asin(clamp(d.y / l, -1, 1)) + Math.PI / 2) / Math.PI * (HG.nv - 1);
  const u0 = Math.min(HG.nu - 2, fu | 0), v0 = Math.min(HG.nv - 2, fv | 0), a = fu - u0, b = fv - v0, T = HEAD.T, i = v0 * HG.nu + u0;
  return (T[i] * (1 - a) + T[i + 1] * a) * (1 - b) + (T[i + HG.nu] * (1 - a) + T[i + HG.nu + 1] * a) * b;
} : egg;

// where the drawn features sit (elevation, radians), on the modelled head or the egg
const FY = HEAD ? { eye: .058, mouth: -.66, blush: -.3 } : { eye: .035, mouth: -.475, blush: -.2 };
const AZ = .98, TOP = .66, LOW = -1.06, PX = 430, CW = Math.round(AZ * 2 * PX), CH = Math.round((TOP - LOW) * PX), INK = '#17110f';
// Painted face (?face=paint): a front-view painting remapped onto the head's face patch. PF.fit sets where the painting's
// eyes sit (px, in a 900-wide copy) and how much taller than wide its face is drawn (ry).
export const PF = { want: /face=paint/.test(location.search), base: null, fit: { cx: 460, eyeY: 285, half: 122.5, ry: 1.25, mx: 330, my: 380, rx: 335, rh: 375 } };
function remapFace(im) {
  const W = im.width, H = im.height, k = W / 900, F = PF.fit, sc = document.createElement('canvas'); sc.width = W; sc.height = H; const sx = sc.getContext('2d'); sx.drawImage(im, 0, 0); const sd = sx.getImageData(0, 0, W, H).data;
  const out = document.createElement('canvas'); out.width = CW; out.height = CH; const ox = out.getContext('2d'), od = ox.createImageData(CW, CH), D = od.data, SX = F.half * k / .338, SY = SX * F.ry;
  for (let j = 0; j < CH; j++) for (let i = 0; i < CW; i++) {
    const a = i / PX - AZ, e = TOP - j / PX, X = Math.sin(a) * Math.cos(e), Y = Math.sin(e), px = F.cx * k + X * SX, py = F.eyeY * k - (Y - Math.sin(FY.eye)) * SY;
    if (px < 0 || py < 0 || px >= W - 1 || py >= H - 1) continue;
    const s0 = ((py | 0) * W + (px | 0)) * 4, o = (j * CW + i) * 4, d = ((px - F.cx * k) / (F.rx * k)) ** 2 + ((py - F.my * k) / (F.rh * k)) ** 2;
    D[o] = sd[s0]; D[o + 1] = sd[s0 + 1]; D[o + 2] = sd[s0 + 2]; D[o + 3] = 255 * (1 - ss(.72, 1, d));
  }
  ox.putImageData(od, 0, 0); return { canvas: out, skin: [sd, W, k] };
}
function drawFace(x, s, blink) {
  if (PF.base) { x.clearRect(0, 0, CW, CH); x.drawImage(PF.base, 0, 0); return; }
  x.clearRect(0, 0, CW, CH); x.save(); x.translate(AZ * PX, TOP * PX); x.scale(PX, -PX); x.lineCap = x.lineJoin = 'round';
  if (s.blush > .02) for (const k of [-1, 1]) { const g = x.createRadialGradient(k * .52, FY.blush, 0, k * .52, FY.blush, .24); g.addColorStop(0, `rgba(222,92,70,${.42 * s.blush})`); g.addColorStop(1, 'rgba(222,92,70,0)'); x.fillStyle = g; x.fillRect(k * .52 - .3, FY.blush - .3, .6, .6); }
  const op = s.open * (1 - blink);
  for (const k of [-1, 1]) {
    const ex = k * .345, ey = FY.eye;
    if (s.happy > .5) { x.strokeStyle = INK; x.lineWidth = .036; x.beginPath(); x.moveTo(ex - .088, ey - .03); x.quadraticCurveTo(ex, ey + .12, ex + .088, ey - .03); x.stroke(); }
    else if (op < .16) { x.strokeStyle = INK; x.lineWidth = .03; x.beginPath(); x.moveTo(ex - .075, ey); x.quadraticCurveTo(ex, ey - .03, ex + .075, ey); x.stroke(); }
    else {
      const lidY = ey + .135 * (1 - s.lid * 1.05) * Math.max(op, .3), slope = s.ba * .05 * k + (s.lid > .1 ? -.004 * k : 0), at = (u) => lidY + slope * u / .11; x.save(); x.beginPath(); x.moveTo(ex - .2, at(-.2)); x.lineTo(ex + .2, at(.2)); x.lineTo(ex + .2, -.4); x.lineTo(ex - .2, -.4); x.clip();
      if (s.wide > .05) { x.fillStyle = '#fffdf8'; x.strokeStyle = INK; x.lineWidth = .014; x.beginPath(); x.ellipse(ex, ey + .01, .118 * ss(0, .6, s.wide), .145 * ss(0, .6, s.wide), 0, 0, 7); x.fill(); x.stroke(); }
      const shrink = 1 - .42 * s.wide, px = ex + s.lx * .05, py = ey + s.ly * .05; x.fillStyle = INK; x.beginPath(); x.ellipse(px, py, .06 * shrink, .088 * Math.min(1.15, op) * shrink, 0, 0, 7); x.fill();
      x.fillStyle = 'rgba(255,255,255,.92)'; x.beginPath(); x.arc(px + .02, py + .034 * shrink, .0175 * shrink, 0, 7); x.fill(); x.restore();
      if (s.lid > .12) { x.strokeStyle = INK; x.lineWidth = .022; x.beginPath(); x.moveTo(ex - .092, at(-.092)); x.lineTo(ex + .092, at(.092)); x.stroke(); }
    }
    // brows: thick, nearly straight, thinner toward the outside
    const y = .245 + s.by * .1, inY = y - s.ba * .105, outY = y + s.ba * .035 - .022, mid = y + .03 - Math.abs(s.ba) * .012, a = k * .205, b = k * .49; x.fillStyle = INK; x.beginPath(); x.moveTo(a, inY + .022); x.quadraticCurveTo(k * .35, mid + .03, b, outY + .006); x.quadraticCurveTo(k * .35, mid - .022, a, inY - .022); x.closePath(); x.fill();
  }
  /* mouth */
  const my = FY.mouth, w = s.mw, cy = my + s.mc * .062, ty = my - s.mc * .075;
  if (s.mo < .05 && s.grit < .3) {
    x.strokeStyle = '#8c4238'; x.lineWidth = .024; x.beginPath(); if (s.wob > .08) for (let i = 0; i <= 24; i++) { const u = i / 24 * 2 - 1; x[i ? 'lineTo' : 'moveTo'](u * w, my + s.mc * .05 * (u * u * 2 - 1) + Math.sin(u * 9) * .026 * s.wob); } else { x.moveTo(-w, cy); x.quadraticCurveTo(0, ty - s.mc * .03, w, cy); } x.stroke();
  } else {
    const o = Math.max(s.mo, s.grit * .42), by = ty - o * .52; const lips = () => { x.beginPath(); x.moveTo(-w, cy); x.quadraticCurveTo(0, ty + o * .07, w, cy); x.bezierCurveTo(w * .86, by, -w * .86, by, -w, cy); x.closePath(); }; lips(); x.save(); x.fillStyle = '#4d1518'; x.fill(); x.clip();
    x.fillStyle = '#d9625c'; x.beginPath(); x.ellipse(0, by + o * .05, w * .58, o * .15, 0, 0, 7); x.fill();
    if (s.teeth > .05 || s.grit > .3) { const th = s.grit > .3 ? 1 : .085 + .04 * s.teeth; x.fillStyle = '#fffdf6'; x.beginPath(); x.moveTo(-w, cy + .1); x.lineTo(w, cy + .1); x.lineTo(w, cy - th); x.quadraticCurveTo(0, ty + o * .07 - th, -w, cy - th); x.fill(); if (s.grit > .3) { x.strokeStyle = 'rgba(77,21,24,.5)'; x.lineWidth = .009; for (let i = -4; i <= 4; i++) { x.beginPath(); x.moveTo(i * w / 4.5, 0); x.lineTo(i * w / 4.5, -1); x.stroke(); } x.beginPath(); x.moveTo(-w, (cy + ty + by) / 3 + .02); x.lineTo(w, (cy + ty + by) / 3 + .02); x.stroke(); } }
    x.restore(); lips(); x.strokeStyle = '#8c4238'; x.lineWidth = .016; x.stroke();
  }
  if (s.mc > .6) { x.strokeStyle = 'rgba(140,66,56,.5)'; x.lineWidth = .014; for (const k of [-1, 1]) { x.beginPath(); x.arc(k * (w + .012), cy + .004, .034, k > 0 ? -1.1 : PI - .9, k > 0 ? .9 : PI + 1.1); x.stroke(); } }
  if (s.vein > .05) { x.save(); x.translate(-.5, .47); x.scale(s.vein, s.vein); x.strokeStyle = '#b3201c'; x.lineWidth = .026; for (let i = 0; i < 4; i++) { x.rotate(PI / 2); x.beginPath(); x.moveTo(.02, .075); x.quadraticCurveTo(.022, .022, .075, .02); x.stroke(); } x.restore(); }
  if (s.sweat > .05) { x.save(); x.translate(.63, .3 - .16 * (1 - s.sweat)); x.fillStyle = `rgba(176,222,245,${Math.min(1, s.sweat * 1.4)})`; x.strokeStyle = `rgba(70,130,170,${.8 * s.sweat})`; x.lineWidth = .01; x.beginPath(); x.moveTo(0, .1); x.bezierCurveTo(.06, .01, .06, -.06, 0, -.06); x.bezierCurveTo(-.06, -.06, -.06, .01, 0, .1); x.fill(); x.stroke(); x.restore(); }
  x.restore();
}

export function makeEthan({ standing = false } = {}) {
  const mat = (c, o) => new THREE.MeshStandardMaterial({ color: c, roughness: .82, ...o }), K = { shirt: mat('#eef0f1'), jean: mat('#456489'), hair: mat('#1b1412', { roughness: .62 }), skin: mat('#f0c09c', { roughness: .7 }), shoe: mat('#d8d2c6'), trim: mat('#b9b2a5') };
  const root = new THREE.Group(), body = new THREE.Group(), neck = new THREE.Group(), head = new THREE.Group(); root.add(body); const put = (geo, m, x, y, z, par = body) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = m !== K.skin; par.add(o); return o; };
  const prof = [[.0, -.14], [.15, -.13], [.172, -.06], [.164, .08], [.172, .22], [.187, .34], [.196, .41], [.188, .468], [.158, .512], [.108, .55], [.062, .588], [0, .588]].map((a) => new THREE.Vector2(...a)); put(new THREE.LatheGeometry(new THREE.SplineCurve(prof).getPoints(40), 40).scale(1.13, 1, .7), K.shirt, 0, 0, 0);
  put(new THREE.CylinderGeometry(.049, .056, .14, 18), K.skin, 0, .6, .004);
  { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.042, .575, .071, .042, .575, .071, 0, .475, .137], 3)); g.setIndex([0, 2, 1]); g.computeVertexNormals(); put(g, K.skin, 0, 0, 0).castShadow = false; }
  for (const s of [-1, 1]) { const c = put(new RoundedBoxGeometry(.078, .013, .082, 2, .006), K.shirt, s * .048, .566, .07); c.rotation.set(.92, s * -.5, s * .46); }
  { const b = put(new THREE.CylinderGeometry(.062, .074, .055, 24, 1, true, PI / 2, PI), new THREE.MeshStandardMaterial({ color: '#eef0f1', roughness: .82, side: THREE.DoubleSide }), 0, .59, 0); b.scale.z = 1.08; } for (let i = 0; i < 4; i++) put(new THREE.SphereGeometry(.0068, 10, 8).scale(1, 1, .5), K.trim, 0, .41 - i * .1, [.139, .131, .121, .117][i]);

  /* head */
  neck.position.set(0, .6, .006); body.add(neck); head.position.set(0, .145, 0); neck.add(head); const N = new THREE.Vector3(); let hair;
  if (HEAD) { const G = HEAD.G; put(G.head_skin, K.skin, 0, 0, 0, head).receiveShadow = true; put(G.head_ear_l, K.skin, 0, 0, 0, head); put(G.head_ear_r, K.skin, 0, 0, 0, head); hair = put(G.head_hair, K.hair, 0, 0, 0, head); }
  else {
    const sg = new THREE.SphereGeometry(1, 72, 54), sp = sg.attributes.position; for (let i = 0; i < sp.count; i++) { N.fromBufferAttribute(sp, i).normalize(); N.multiplyScalar(skull(N)); sp.setXYZ(i, N.x, N.y, N.z); } sg.computeVertexNormals(); put(sg, K.skin, 0, 0, 0, head).receiveShadow = true;
    for (const s of [-1, 1]) { put(new THREE.SphereGeometry(.023, 16, 12).scale(.55, 1.2, .9), K.skin, s * .111, -.006, -.008, head); } put(new THREE.SphereGeometry(.0138, 18, 14).scale(.95, 1.02, 1), K.skin, 0, -.024, .1225, head).castShadow = false;
    const hg = new THREE.SphereGeometry(1, 150, 110), hp = hg.attributes.position; for (let i = 0; i < hp.count; i++) { N.fromBufferAttribute(hp, i); const c = N.z, u = -N.x, front = .46 + .3 * u + .05 * u * u, line = c > 0 ? .02 + (front - .02) * ss(.12, .72, c) : .02 - .62 * ss(0, .75, -c), on = ss(line - .035, line + .075, N.y), top = ss(.15, .95, N.y), lift = top * (.022 + .013 * ss(-.2, .9, c) - .009 * u) + .0026 * Math.sin((u * .9 - c * .9) * 20 + N.y * 7) * ss(.45, .8, N.y), r = .098 + on * (.037 + lift); hp.setXYZ(i, N.x * r * .95, N.y * r * 1.07 + .002, N.z * r - .003); } hg.computeVertexNormals(); hair = put(hg, K.hair, 0, 0, 0, head);
  }
  const cv = document.createElement('canvas'); cv.width = CW; cv.height = CH; const cx = cv.getContext('2d'), ft = new THREE.CanvasTexture(cv); ft.colorSpace = THREE.SRGBColorSpace; ft.anisotropy = 8;
  { const nx = 44, ny = 38, p = [], uv = [], ix = []; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const a = -AZ + 2 * AZ * i / nx, e = LOW + (TOP - LOW) * j / ny; N.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)); N.multiplyScalar(skull(N) + .0012); p.push(N.x, N.y, N.z); uv.push(i / nx, j / ny); } for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; ix.push(a, a + 1, b, a + 1, b + 1, b); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); const f = put(g, new THREE.MeshStandardMaterial({ map: ft, transparent: true, roughness: .75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), 0, 0, 0, head); f.castShadow = false; f.renderOrder = 2; }

  /* arms: the hand goes where it is told, the elbow works itself out */
  const L1 = .268, L2 = .245, arms = [-1, 1].map((s) => {
    const ua = new THREE.Group(), fa = new THREE.Group(), tips = []; body.add(ua, fa); put(new THREE.CapsuleGeometry(.054, L1, 6, 18), K.shirt, 0, -L1 / 2, 0, ua); put(new THREE.CapsuleGeometry(.0455, L2 - .02, 6, 18), K.shirt, 0, -L2 / 2 + .012, 0, fa); put(new THREE.CylinderGeometry(.044, .043, .045, 20), K.shirt, 0, -L2 + .004, 0, fa); put(new THREE.CylinderGeometry(.027, .025, .05, 14), K.skin, 0, -L2 - .018, 0, fa);
    const hand = new THREE.Group(); hand.position.y = -L2 - .03; fa.add(hand); put(new RoundedBoxGeometry(.074, .08, .03, 3, .013), K.skin, 0, -.04, 0, hand); for (let i = 0; i < 4; i++) { const f = new THREE.Group(); f.position.set((i - 1.5) * .0182, -.076, 0); f.rotation.z = (i - 1.5) * .05; hand.add(f); put(new THREE.CapsuleGeometry(.0092, .03 + [.004, .01, .008, 0][i], 4, 10), K.skin, 0, -.02, 0, f); tips.push(f); }
    const th = new THREE.Group(); th.position.set(-s * .034, -.03, .004); hand.add(th); put(new THREE.CapsuleGeometry(.0105, .03, 4, 10), K.skin, 0, -.024, 0, th); th.rotation.z = -s * .75; return { s, ua, fa, hand, tips, th, S: V(s * .198, .452, 0) };
  });
  const D = V(), E = V(), P = V(), T = V(), Yv = V(), Zv = V(), Xv = V(), M = new THREE.Matrix4(), DOWN = V(0, -1, 0);
  function reach(a, x, y, z, nx, ny, nz, curl, el) {
    T.set(x, y, z); D.subVectors(T, a.S); const d = clamp(D.length(), .05, L1 + L2 - .004); D.normalize(); const c = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1); P.set(a.s * .75, -1, -.45 + el * 1.9); P.addScaledVector(D, -P.dot(D)).normalize(); E.copy(a.S).addScaledVector(D, c * L1).addScaledVector(P, Math.sqrt(1 - c * c) * L1);
    a.ua.position.copy(a.S); Yv.subVectors(E, a.S).normalize(); a.ua.quaternion.setFromUnitVectors(DOWN, Yv); T.copy(a.S).addScaledVector(D, d); a.fa.position.copy(E); Yv.subVectors(E, T).normalize(); Zv.set(nx, ny, nz); Zv.addScaledVector(Yv, -Zv.dot(Yv)); if (Zv.lengthSq() < 1e-4) Zv.set(0, 0, 1).addScaledVector(Yv, -Yv.z); Zv.normalize(); Xv.crossVectors(Yv, Zv); M.makeBasis(Xv, Yv, Zv); a.fa.quaternion.setFromRotationMatrix(M);
    for (const f of a.tips) f.rotation.x = -curl; a.th.rotation.x = -curl * .5;
  }
  /* legs */
  const limb = (r0, len, m, x, y, par) => { const o = new THREE.Group(); o.position.set(x, y, 0); par.add(o); put(new THREE.CapsuleGeometry(r0, len, 6, 16), m, 0, -len / 2, 0, o); return o; }, legs = [-1, 1].map((s) => { const t = limb(.079, .42, K.jean, s * .092, -.03, root), k = limb(.06, .4, K.jean, 0, -.42, t); put(new RoundedBoxGeometry(.1, .085, .25, 3, .035), K.shoe, 0, -.435, .045, k); if (!standing) { t.rotation.x = -PI / 2 + .06; t.rotation.y = s * .06; k.rotation.x = PI / 2 - .02; } return [t, k]; });

  const skin0 = new THREE.Color('#f0c09c'), skin1 = new THREE.Color('#d2452f'); let key = '', next = 2, blinkT = 9; if (PF.want) { const im = new Image(); im.onload = () => { const r = remapFace(im), [sd, W, k] = r.skin, o = ((420 * k | 0) * W + (300 * k | 0)) * 4; PF.base = r.canvas; skin0.setRGB(sd[o] / 255, sd[o + 1] / 255, sd[o + 2] / 255, THREE.SRGBColorSpace); K.skin.color.copy(skin0); key = ''; }; im.src = 'ref/face/neutral.png'; };
  return {
    root, body, neck, head, hair, arms, legs, K,
    apply(s, t, dt) {
      next -= dt; if (next < 0) { next = 2.2 + Math.random() * 3.2; blinkT = 0; } blinkT += dt; const blink = s.wide > .4 ? 0 : Math.max(0, 1 - Math.abs(blinkT - .07) / .07), j = s.shake, q = (k, f) => j ? Math.sin(t * f + k * 2.1) * j : 0;
      body.position.set(q(1, 61) * .012, s.rise + Math.sin(t * 1.6) * .0035 + q(2, 73) * .006, q(3, 67) * .01); body.rotation.set(s.lean, s.twist, s.roll + q(4, 57) * .03); neck.rotation.set(s.hx, s.hy, s.hz + q(5, 79) * .07); neck.scale.setScalar(s.hs); hair.position.y = s.hairUp * .03; hair.scale.y = 1 + s.hairUp * .28;
      reach(arms[0], s.Rx, s.Ry, s.Rz, s.RNx, s.RNy, s.RNz, s.Rc, s.el); reach(arms[1], s.Lx, s.Ly, s.Lz, s.LNx, s.LNy, s.LNz, s.Lc, s.el); K.skin.color.lerpColors(skin0, skin1, s.red * .85);
      const now = ['open', 'happy', 'wide', 'lid', 'lx', 'ly', 'by', 'ba', 'mw', 'mc', 'mo', 'teeth', 'grit', 'wob', 'blush', 'sweat', 'vein'].map((k) => s[k].toFixed(2)).join() + blink.toFixed(1); if (now !== key) { key = now; drawFace(cx, s, blink); ft.needsUpdate = true; }
    },
  };
}
// move every number in `s` toward `to`, quickly or slowly
export const ease = (s, to, dt, rate) => { const k = 1 - Math.exp(-dt * rate); for (const n in REST) s[n] += ((to[n] ?? REST[n]) - s[n]) * k; };
