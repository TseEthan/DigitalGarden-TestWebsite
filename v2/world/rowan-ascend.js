// rowan-ascend.js: the Lantern-Warden, Rowan's ascended form (models/rowan/warden.meshopt.glb, built by
// ref/avatar/rowan/build_ascend.py). Lazy: nothing loads until loadWarden() is called. Same skeleton as Rowan (game_engine
// bones + hem_l/hem_r/hem_b/satchel/hair) plus the mantle chain mantle_{l,c,r}_01..05 under spine_03.
// It is a model and a small runtime, not a controller: the transformation / flight controller drives it with
//   const W = await loadWarden(scene); W.update(dt, { vel, hover }); W.holder.position / rotation as it likes.
// Exposes W.bones, W.parts (armour meshes by name), W.staff (placed from the GripR marker under hand_r every frame),
// W.actions (every Rowan clip + 'hover'), W.mixer, W.meta (models/rowan/warden.json) and W.setGlow(k).
// window.__chars.warden is set once it has loaded.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { calmIdle } from './calm-idle.js';

export const WARDEN = {
  scale: 1.03,                                                      // he is a little taller ascended (a uniform scale of the same skeleton)
  mantle: { k: 26, c: 5.6, gain: .06, drag: .32, max: .6, sway: .03, hang: 1.5, hangSign: -1, bankSign: -1, lean: 0, kneeGap: .17, coverK: 1.4 },  // hang: how much of the torso's bank the chains take back (weight: it hangs instead of swinging out sideways); lean: the same for the forward lean (0: in flight the legs trail, so the mantle follows the body); kneeGap/coverK: the mantle is kept at least kneeGap behind the knees at their depth, so the skirt never pokes through it when the legs trail  // spring per chain: stiffness, damping, lag per m/s² of body acceleration (rad), streaming back with speed (rad at 6 m/s), clamp, idle sway (rad)
  halo: { bob: .006, rate: .55 },                                    // metres, Hz
  motes: { spin: .8 },                                               // rad/s around the seed
  glow: { seed: 1.6, lens: 1.4, stars: .35, pulse: .18, rate: .7 },  // emissive intensities and a slow breathing pulse
};

/* restrained verdigris on the bronze, only in edges and recesses: the build bakes a per-vertex mask (COLOR_0, renamed vmask
   below so three does not multiply the colour by it) from open borders, sharp convex edges and concave recesses; here the
   bronze is mixed toward a matte green patina by it */
const VERD = new THREE.Color(.30, .48, .36).convertSRGBToLinear();
function verdigris(m) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uVerd = { value: VERD };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 vmask; varying float vVm;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvVm = vmask.r;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uVerd; varying float vVm;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, uVerd * (.8 + .4 * diffuseColor.g / max(.05, diffuseColor.r)), clamp(vVm, 0., 1.) * .78);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .82, clamp(vVm, 0., 1.) * .78);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, .12, clamp(vVm, 0., 1.) * .78);');
  };
  m.customProgramCacheKey = () => 'warden-verdigris';
}

/* round brass goggles over his own eyes (built here, in the model's rest pose, then hung from the head bone) */
function goggles(root, byName) {
  const rings = new THREE.Group(), lenses = new THREE.Group(); rings.name = 'LensRings'; lenses.name = 'Lenses';
  root.updateMatrixWorld(true); const cx = -.006, y = byName.head.getWorldPosition(new THREE.Vector3()).y - root.getWorldPosition(new THREE.Vector3()).y + .0365, z = .161, half = .0352, R = .0205, add = (g, geo, f) => { const m = new THREE.Mesh(geo); if (f) f(m); g.add(m); return m; };
  const tube = (pts, r) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 24, r, 8);
  for (const s of [-1, 1]) {
    const at = (m) => { m.position.set(cx + s * half, y, z - .002); m.rotation.y = s * .2; };
    add(rings, new THREE.TorusGeometry(R, .0032, 12, 48), at);
    add(rings, new THREE.CylinderGeometry(R + .001, R + .0025, .014, 40, 1, true), (m) => { at(m); m.rotation.order = 'YXZ'; m.rotation.x = Math.PI / 2; m.translateY(-.007); });
    add(lenses, new THREE.CircleGeometry(R - .001, 40), at);
    add(rings, tube([[cx + s * (half + R), y + .002, z - .006], [cx + s * .073, y + .004, .125], [cx + s * .0825, y + .003, .085], [cx + s * .083, y, .05]], .0024));
  }
  add(rings, tube([[cx - half + R - .001, y + .004, z + .002], [cx, y + .009, z + .005], [cx + half - R + .001, y + .004, z + .002]], .0026));
  root.updateMatrixWorld(true);
  for (const g of [rings, lenses]) { root.add(g); g.updateMatrixWorld(true); byName.head.attach(g); byName[g.name] = g; }
}

export async function loadWarden(scene, { base = 'models/ethan/', reduce = false, clip = 'hover' } = {}) {
  const gl = new GLTFLoader();
  const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js'); gl.setMeshoptDecoder(MeshoptDecoder);
  const [gltf, table, meta] = await Promise.all([gl.loadAsync(base + 'warden.meshopt.glb'), fetch(base + 'warden-materials.json').then((r) => r.json()), fetch(base + 'warden.json').then((r) => r.json())]);
  const holder = new THREE.Group(); holder.name = 'warden'; gltf.scene.rotation.y = Math.PI; holder.add(gltf.scene); scene.add(holder);   /* the GLB faces +Z; turned like me-model.js so the holder faces the same way as Rowan and the Reader */
  // ---- materials by node name (a list = one per primitive, in order)
  const loader = new THREE.TextureLoader(), cache = new Map();
  const tex = (file, srgb, repeat) => { const k = file + srgb + repeat; if (!cache.has(k)) cache.set(k, loader.loadAsync(base + file).then((t) => {
    t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; })); return cache.get(k); };
  const make = async (part, e) => {
    const p = { color: new THREE.Color().setRGB(...(e.map ? [1, 1, 1] : e.color), THREE.SRGBColorSpace), roughness: e.roughness, metalness: e.metalness };
    if (e.map) p.map = await tex(e.map, true, !!e.repeat);
    if (e.normalMap) { p.normalMap = await tex(e.normalMap, false, !!e.repeat); p.normalScale = new THREE.Vector2(.8, .8); }
    if (e.ormMap) { const t = await tex(e.ormMap, false, !!e.repeat); p.roughnessMap = t; p.metalnessMap = t; p.roughness = 1; p.metalness = 1; }
    if (e.emissive) { p.emissive = new THREE.Color().setRGB(...e.emissive, THREE.SRGBColorSpace); p.emissiveIntensity = e.emissiveIntensity; }
    if (e.emissiveMap) p.emissiveMap = await tex(e.emissiveMap, true, false);
    if (e.alphaTest) Object.assign(p, { alphaTest: e.alphaTest, transparent: true, depthWrite: false });
    p.side = part === 'Body' || part === 'Eyes' ? THREE.FrontSide : THREE.DoubleSide;
    const m = new THREE.MeshStandardMaterial(p);
    if (e.verdigris) verdigris(m);
    return m;
  };
  const mats = {};
  await Promise.all(Object.entries(table).map(async ([part, e]) => { mats[part] = Array.isArray(e) ? await Promise.all(e.map((x) => make(part, x))) : await make(part, e); }));
  const byName = {};
  gltf.scene.traverse((o) => { if (o.name && !byName[o.name]) byName[o.name] = o; });
  if (!byName.LensRings && byName.head) goggles(gltf.scene, byName);
  for (const [part, m] of Object.entries(mats)) {
    const o = byName[part]; if (!o) continue;
    const meshes = o.isMesh ? [o] : o.children.filter((c) => c.isMesh);
    meshes.forEach((c, i) => { c.material = Array.isArray(m) ? m[Math.min(i, m.length - 1)] : m; c.frustumCulled = false; c.castShadow = true;
      const g = c.geometry; if (g.attributes.color) { g.setAttribute('vmask', g.attributes.color); g.deleteAttribute('color'); } });   /* the verdigris mask, not a tint */
  }
  const glowMats = { seed: [mats.StaffSeed, mats.StaffMotes].filter(Boolean), lens: [mats.Lenses].filter(Boolean), fil: [mats.StaffFilaments].filter(Boolean), stars: Array.isArray(mats.Mantle) ? [mats.Mantle[0]] : [] };
  // ---- bones, parts, staff
  const bone = (n) => byName[n];
  const bones = {}; gltf.scene.traverse((o) => { if (o.isBone) bones[o.name] = o; });
  const parts = {}; for (const n of meta.armour.concat(meta.cloth)) if (byName[n]) parts[n] = byName[n];
  const staff = byName.Staff, grip = byName.GripR, motes = byName.StaffMotes, halo = byName.Halo;
  if (staff) { staff.removeFromParent(); staff.matrixAutoUpdate = false; holder.add(staff); }
  const haloY = halo ? halo.position.y : 0;
  // ---- animation
  calmIdle(gltf.animations, meta.calm_idle);
  const mixer = new THREE.AnimationMixer(gltf.scene), actions = {};
  for (const a of gltf.animations) actions[a.name] = mixer.clipAction(a);
  if (actions[clip]) actions[clip].play();
  // ---- mantle chain: rest pose + a damped spring per chain, lag opposite to the body's acceleration in its own frame
  const chains = ['l', 'c', 'r'].map((k) => (meta.mantle.bones[k] || []).map(bone).filter(Boolean));
  const rest = new Map(); chains.flat().forEach((b) => rest.set(b, b.quaternion.clone()));
  const S = chains.map(() => ({ x: 0, y: 0, vx: 0, vy: 0 }));
  const lastPos = new THREE.Vector3(), vNow = new THREE.Vector3(), vPrev = new THREE.Vector3(), acc = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), ax = new THREE.Vector3(1, 0, 0), az = new THREE.Vector3(0, 0, 1);
  const inv = new THREE.Matrix4(), pNow = new THREE.Vector3(), yAxis = new THREE.Vector3(0, 1, 0), hq = new THREE.Quaternion(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion();
  const fwd = new THREE.Vector3(), right = new THREE.Vector3(), upW = new THREE.Vector3(0, 1, 0);
  const hangInfo = { lean: 0, bank: 0, legAft: 0 }, coverNeed = [0, 0, 0], cv1 = new THREE.Vector3(), cv2 = new THREE.Vector3(), cv3 = new THREE.Vector3();
  let t = 0, have = false, glow = { lens: 1, seed: 1, stars: 1 };
  /* glow levels 0..n per channel (the transformation ramps them; 1 = steady) */
  function setGlow(k, lens = k, seed = k, stars = k) { glow.lens = Math.max(0, lens); glow.seed = Math.max(0, seed); glow.stars = Math.max(0, stars); }
  /* three's mixer writes a bone only when its clip value changes: every bone is put back to its clip value before the next mixer
     update, so the pose borrowed from Rowan and the flight lean never pile up frame on frame */
  const allB = Object.values(bones), snapQ = allB.map(() => new THREE.Quaternion()), snapP = allB.map(() => new THREE.Vector3()); let snapped = false;
  const link = [];
  /* borrow another rig's pose (Rowan's, same skeleton and rest) with weight st.fromK: the transformation starts in his pose */
  function linkPose(root) { link.length = 0; const m = {}; root.traverse((o) => { if (o.isBone) m[o.name] = o; }); for (const b of allB) if (m[b.name] && !b.name.startsWith('mantle_')) link.push([b, m[b.name]]); }
  function rotW(b, axis, a) { if (!b || !a) return; b.getWorldQuaternion(qa); qb.setFromAxisAngle(axis, a).multiply(qa); b.parent.getWorldQuaternion(qc).invert(); b.quaternion.copy(qc.multiply(qb)); b.updateMatrixWorld(true); }
  /* a kick to the mantle chains (the unfurl), and a folded start */
  function impulse(x, y = 0) { for (const s of S) { s.vx += x; s.vy += y; } }
  function fold(a) { for (const s of S) { s.x = a; s.vx = 0; s.y = 0; s.vy = 0; } }
  const B0 = { pel: bone('pelvis'), sp: [bone('spine_01'), bone('spine_02'), bone('spine_03')], head: bone('head'), neck: bone('neck_01'), knees: [bone('calf_l'), bone('calf_r')] };
  function update(dt, st = {}) {
    const d = Math.max(dt, 1e-4); t += d;
    if (snapped) for (let i = 0; i < allB.length; i++) { allB[i].quaternion.copy(snapQ[i]); allB[i].position.copy(snapP[i]); }
    mixer.update(dt);
    for (let i = 0; i < allB.length; i++) { snapQ[i].copy(allB[i].quaternion); snapP[i].copy(allB[i].position); } snapped = true;
    const fk = st.fromK || 0;
    gltf.scene.scale.setScalar(1 + (WARDEN.scale - 1) * (1 - fk));
    if (fk > 0 && link.length) for (let i = 0; i < link.length; i++) { const w = link[i][0], r = link[i][1]; w.quaternion.slerp(r.quaternion, fk); if (w === B0.pel) w.position.lerp(r.position, fk); }
    holder.updateMatrixWorld(true);
    // flight pose (rowan-flight.js pose): lean and bank through the pelvis and spine, the turn led by head, then shoulders, then hips
    const P = st.pose;
    if (P) {
      holder.getWorldQuaternion(hq); fwd.set(0, 0, -1).applyQuaternion(hq); fwd.y = 0; fwd.normalize(); right.set(-fwd.z, 0, fwd.x);
      const tl = -(P.tilt || 0), bk = P.bank || 0;
      rotW(B0.pel, upW, P.hips || 0); rotW(B0.pel, right, tl * .45); rotW(B0.pel, fwd, bk * .5);
      for (const b of B0.sp) { rotW(b, right, tl * .55 / 3); rotW(b, fwd, bk * .5 / 3); }
      rotW(B0.sp[2], upW, (P.shoulders || 0) - (P.hips || 0)); rotW(B0.head, upW, (P.head || 0) - (P.shoulders || 0));
    }
    // body acceleration (world) -> in the holder's frame
    holder.getWorldPosition(vNow);
    if (!have) { lastPos.copy(vNow); have = true; }
    if (st.vel) vNow.copy(st.vel); else { pNow.copy(vNow); vNow.sub(lastPos).divideScalar(d); lastPos.copy(pNow); }
    acc.subVectors(vNow, vPrev).divideScalar(d); vPrev.copy(vNow);
    if (acc.lengthSq() > 400) acc.setLength(20);
    holder.getWorldQuaternion(hq).invert(); acc.applyQuaternion(hq);
    const M = WARDEN.mantle, sway = reduce ? 0 : M.sway;
    /* gravity: the chains hang from spine_03, so when the torso leans (the flight tilt, the hover pose) they would lift away
       from the legs with it; measure that lean and bank against world vertical, in the body's own heading, and spring back */
    let lean = 0, bank = 0;
    if (B0.sp[2] && M.hang) { holder.getWorldQuaternion(qa); fwd.set(0, 0, -1).applyQuaternion(qa); fwd.y = 0; fwd.normalize(); right.set(-fwd.z, 0, fwd.x);
      B0.sp[2].getWorldQuaternion(qb); pNow.set(0, 1, 0).applyQuaternion(qb); lean = Math.asin(Math.max(-1, Math.min(1, pNow.dot(fwd)))); bank = Math.asin(Math.max(-1, Math.min(1, pNow.dot(right)))); }
    /* cover: the knees (offset back by the thigh, tunic and skirt layers, kneeGap) against each chain's line from its root to
       its hem, at the knees' depth below the root, in the body's heading; where the skirt would reach past the mantle there
       (the flight lean tips the pelvis and the legs trail), the shortfall, as an angle, streams that chain back */
    let legAft = 0;
    if (M.coverK && B0.knees[0] && B0.knees[1]) { if (!M.hang) { holder.getWorldQuaternion(qa); fwd.set(0, 0, -1).applyQuaternion(qa); fwd.y = 0; fwd.normalize(); }
      B0.knees[0].getWorldPosition(cv1); B0.knees[1].getWorldPosition(cv3); cv3.add(cv1).multiplyScalar(.5);
      for (let i = 0; i < chains.length; i++) { const ch = chains[i]; if (ch.length < 2) { coverNeed[i] = 0; continue; } ch[0].getWorldPosition(cv2); ch[ch.length - 1].getWorldPosition(cv1); cv1.sub(cv2);
        const depth = Math.max(.2, cv2.y - cv3.y), mAft = -cv1.dot(fwd) / Math.max(.2, -cv1.y) * depth, kAft = -(cv3.x - cv2.x) * fwd.x - (cv3.z - cv2.z) * fwd.z + M.kneeGap;
        if (i === 1) legAft = kAft - mAft;
        coverNeed[i] = Math.max(0, Math.min(.6, Math.atan2(kAft - mAft, depth))) * (i === 1 ? 1 : .7); } }
    hangInfo.lean = lean; hangInfo.bank = bank; hangInfo.legAft = legAft;
    for (let i = 0; i < chains.length; i++) {
      const s = S[i], fx = -acc.z * M.gain - (st.vel ? Math.min(1, Math.hypot(vNow.x, vNow.z) / 6) * M.drag : 0) + lean * (M.lean || 0) * M.hangSign - coverNeed[i] * (M.coverK || 0), fy = -acc.x * M.gain - bank * M.hang * M.bankSign;   // forward accel swings it back; sideways the other way; speed streams it back
      s.vx += (-M.k * s.x - M.c * s.vx + M.k * fx) * d; s.vy += (-M.k * s.y - M.c * s.vy + M.k * fy) * d; s.x += s.vx * d; s.y += s.vy * d;
      s.x = Math.max(-M.max, Math.min(M.max, s.x)); s.y = Math.max(-M.max, Math.min(M.max, s.y));
      const idle = Math.sin(t * 1.3 + i * 1.1) * sway;
      const ch = chains[i];
      for (let k = 0; k < ch.length; k++) {
        const b = ch[k], f = (k + 1) / ch.length;
        b.quaternion.copy(rest.get(b)).multiply(tmpQ.setFromAxisAngle(ax, (s.x + idle) * .35 * f)).multiply(tmpQ.setFromAxisAngle(az, s.y * .3 * f));
      }
    }
    // halo bob, motes orbit, the seed breathing
    if (halo && !reduce) halo.position.y = haloY + Math.sin(t * 2 * Math.PI * WARDEN.halo.rate) * WARDEN.halo.bob;
    if (motes && !reduce) motes.rotateOnAxis(yAxis, WARDEN.motes.spin * d);
    const G = WARDEN.glow, pulse = 1 + (reduce ? 0 : Math.sin(t * 2 * Math.PI * G.rate) * G.pulse);
    for (const m of glowMats.seed) m.emissiveIntensity = G.seed * pulse * glow.seed;
    for (const m of glowMats.fil) m.emissiveIntensity = G.seed * 1.4 * pulse * glow.seed;
    for (const m of glowMats.lens) m.emissiveIntensity = G.lens * glow.lens;
    for (const m of glowMats.stars) m.emissiveIntensity = G.stars * glow.stars;
    // the staff: from the grip marker under hand_r (same canonical frame as Rowan's cane: grip at the origin, tip down -Y),
    // or, while the stick becomes the staff, from the cane's own world matrix (st.staffAt)
    if (staff && grip) { holder.updateMatrixWorld(true); inv.copy(holder.matrixWorld).invert(); staff.matrix.multiplyMatrices(inv, st.staffAt || grip.matrixWorld); staff.matrixWorldNeedsUpdate = true; }
    staff && (staff.visible = holder.visible);
  }
  const materials = [...new Set(Object.values(mats).flat())];
  const W = { holder, root: gltf.scene, mixer, actions, bones, parts, staff, grip, meta, materials, config: WARDEN, update, setGlow, linkPose, impulse, fold, hangInfo };
  window.__chars = Object.assign(window.__chars || {}, { warden: true });
  return W;
}
