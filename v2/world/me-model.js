// The 3D Ethan for the painted look (?look=paint). Loads the rigged model and its clips, and poses him
// "on twos": the pose and his place in the world only change 12 times a second, while the camera stays smooth.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { calmIdle } from './calm-idle.js';

const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const NAMES = ['idle', 'walk', 'run', 'stairs_up', 'stairs_down', 'stairs_up_s', 'stairs_down_s', 'sit_down', 'sit_read', 'stand_up'];
const GREYS = { Body: '#8a8178', Outfit: '#99938a', Shirt: '#a39d93', Shoes: '#b4b0a9', Hair: '#2f2b29', Brows: '#2f2b29', Eyes: '#d9d5cf', Book: '#6e6459' }; // untextured, mid-greys (?look=paint without the painted room)
const PAINTED = ['Body', 'Outfit', 'Shirt', 'Shoes', 'Hair', 'Brows', 'Eyes'];
// Painted light: the colours come from the painting (baked onto his UVs); the room's lights only lift or lower them a
// little, toward their colour, so he sits in the same light as the painted room without going plastic or blowing out.
// The inverse tone curve is the room's, so his colours reach the screen as painted.
const PAINT_GLSL = `
uniform float uExp, uFireAmt, uWinAmt, uRimK, uShade, uKeyK, uTint;
uniform vec3 uKeyDir, uKeyCol, uFillCol;
uniform vec3 uFireDir, uWinDir, uFireCol, uWinCol;
const mat3 PIN = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
const mat3 POUT = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
vec3 invAces(vec3 c, float ex) {
  vec3 v = clamp(inverse(POUT) * clamp(c, 0.0, 1.0), 0.0, 1.0);
  vec3 A = 1.0 - 0.983729 * v, B = 0.0245786 - 0.4329510 * v, C = -(0.000090537 + 0.238081 * v);
  vec3 x = (-B + sqrt(max(B * B - 4.0 * A * C, 0.0))) / (2.0 * A);
  return max(inverse(PIN) * x, 0.0) / (ex / 0.6); }`;
const PAINT_OUT = `
  vec3 irr = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / max(diffuseColor.rgb, vec3(0.004)) * PI;
  float lum = dot(irr, vec3(0.2126, 0.7152, 0.0722));
  float f = uShade + (1.01 - uShade) * smoothstep(0.6, 4.2, lum);          // shade .7 (or the tone's), hall ~.85, lamp or sun ~1: never past the painting
  vec3 tint = mix(vec3(1.0), irr / max(lum, 0.001), uTint);                  // some of the light's colour: the room's gold reaches him
  vec3 nW = inverseTransformDirection(normal, viewMatrix), vW = inverseTransformDirection(normalize(vViewPosition), viewMatrix);
  float edge = smoothstep(0.36, 0.5, 1.0 - clamp(dot(nW, vW), 0.0, 1.0));    // rim light: a drawn band along his outline, not a soft glow
  #ifdef ME_PILOT
  edge = smoothstep(0.56, 0.72, 1.0 - clamp(dot(nW, vW), 0.0, 1.0));         // pilot: a thinner band, kept to the true outline (the wide one lit the cheeks in pale facets)
  #endif
  vec3 col = min(diffuseColor.rgb * f * tint, vec3(1.0));                  // the edge takes on the light's colour: reads on the white shirt as well as the dark hair
  #ifdef ME_PILOT
  // pilot light (?me=pilot): a warm key from above the camera's left, so the head keeps its planes as the camera circles; the turn
  // into shadow is a short, painted band (not a smooth falloff), and the shadow side takes a cool fill. Kept shallow: the
  // painting already carries its own shading, the light only models the form a little more.
  float nl = dot(normalize(normal), uKeyDir);
  float lit = smoothstep(-0.05, 0.3, nl);
  col *= mix(vec3(1.0), mix(uFillCol, uKeyCol, lit), uKeyK);
  #endif
  col = mix(col, uFireCol, uRimK * uFireAmt * edge * smoothstep(0.0, 0.3, dot(nW, uFireDir)));
  col = mix(col, uWinCol, uRimK * uWinAmt * edge * smoothstep(0.1, 0.4, dot(nW, uWinDir)));
  gl_FragColor = vec4(invAces(col, uExp), diffuseColor.a);
  #ifdef ME_STYL
  gl_FragColor.a = ME_STYL;   // cp15: alpha < 1 tells the painterly (Kuwahara) pass to leave most of him alone: at .9 it erased his eyes, brows and mouth
  #endif`;
// the rim lights' place and strength, shared by all his materials; the page sets them every frame (warm from the fire, cool from the windows)
export const RIM = { uFireDir: { value: new THREE.Vector3(-1, 0, 0) }, uFireAmt: { value: 0 }, uFireCol: { value: new THREE.Color('#ff9a52') }, uWinDir: { value: new THREE.Vector3(.75, .6, .25).normalize() }, uWinAmt: { value: 0 }, uWinCol: { value: new THREE.Color('#c6d6ec') } };
async function loadPaint(base, only = null) {
  const L = new THREE.TextureLoader(), out = {};
  await Promise.all((only || PAINTED).map((n) => L.loadAsync(`${base}/${n}.webp`).then((t) => { t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; out[n] = t; }).catch(() => {})));
  return out;
}
function ownMat(src, name, exp, side) { // its own colours, kept inside the painting's value range (near-white would bloom through the inverse tone curve)
  const m = paintedMat(name, src.map || null, exp, side); if (src.map) m.color.setScalar(.8); else m.color.copy(src.color).multiplyScalar(.8); return m; }
function paintedMat(name, map, exp, side, tone) {
  const m = new THREE.MeshLambertMaterial({ map: map || null, color: map ? '#ffffff' : name === 'Book' ? '#7a3426' : GREYS[name] || '#b9b3a9', side });
  if (map && tone && tone[name]) m.color.setRGB(...tone[name]); // per part: lamplit value and warmth (keeps near-whites from blooming, skin left fair)
  const shade = (tone && tone.shade) || .7;
  const rimK = (tone && tone.pilot ? { Body: .55, Hair: .3, Brows: 0, Shirt: .85 } : {})[name] ?? { Hair: .35, Brows: .35, Book: 0, Eyes: 0 }[name] ?? 1; // hair is many thin cards seen edge-on: a full rim would grey it all
  const pilot = !!(tone && tone.pilot);
  if (pilot) { m.defines = { ME_PILOT: '' }; if (name === 'Eyes' && map) m.alphaTest = .5; }
  const styl = tone && tone.styl != null; if (styl) m.defines = Object.assign(m.defines || {}, { ME_STYL: (+tone.styl).toFixed(3) });
  const keyK = { Hair: .7, Brows: .5, Eyes: .4 }[name] ?? 1; // dark hair barely shows a key: keep its painted strokes in charge
  m.customProgramCacheKey = () => 'me' + (pilot ? 'p' : '') + (styl ? 's' + tone.styl : '');
  m.onBeforeCompile = (sh) => { sh.uniforms.uKeyK = { value: keyK }; sh.uniforms.uKeyDir = { value: new THREE.Vector3(-.45, .55, .7).normalize() }; sh.uniforms.uKeyCol = { value: new THREE.Color(1.05, 1.0, .93) }; sh.uniforms.uFillCol = { value: new THREE.Color(...((tone && tone.fill) || [.74, .77, .84])) }; sh.uniforms.uTint = { value: (tone && tone.tint) ?? .3 }; sh.uniforms.uExp = { value: exp }; sh.uniforms.uRimK = { value: rimK }; sh.uniforms.uShade = { value: shade }; Object.assign(sh.uniforms, RIM); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + PAINT_GLSL).replace('#include <opaque_fragment>', PAINT_OUT); };
  return m;
}

export async function loadMe(scene, { url = 'models/me-essays.glb', meta = 'models/me-essays.json', fps = 12, paint = '', exposure = 1, own = false, tone = null, motion = 1, lp = '', paintOnly = null, hidden = false } = {}) {
  const gl = new GLTFLoader();   // cp13 mo=1: meshopt-compressed files need the decoder (loaded only for them)
  if (/\.meshopt\.glb$/.test(url) || /\.meshopt\.glb$/.test(lp)) { const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js'); gl.setMeshoptDecoder(MeshoptDecoder); }
  const [g, M, P, LPG] = await Promise.all([gl.loadAsync(url), fetch(meta).then((r) => (r.ok ? r.json() : {})).catch(() => ({})), paint ? loadPaint(paint, paintOnly) : null, lp ? gl.loadAsync(lp) : null]);
  const holder = new THREE.Group(), body = g.scene; body.rotation.y = Math.PI; holder.add(body); holder.visible = !hidden; scene.add(holder); // the model faces +z; the page's walker faces -z
  body.traverse((o) => { if (o.isMesh) { const side = o.name === 'Body' || o.name === 'Eyes' ? THREE.FrontSide : THREE.DoubleSide; // cloth is open-ended (collar, cuffs): draw its inside too
    o.material = P ? (P[o.name] || !tone || !tone.pilot ? paintedMat(o.name, P[o.name], exposure, side, tone) : ownMat(o.material, o.name, exposure, side)) // pilot: parts with no painting (jeans, shoes) keep their own colours
      : own ? ownMat(o.material, o.name, exposure, side) // the model's own colours (v2 avatar, before its paint), in the same painted light
      : new THREE.MeshLambertMaterial({ color: GREYS[o.name] || '#b9b3a9', side }); o.frustumCulled = false; } });
  const book = body.getObjectByName('Book'); if (book) book.visible = false;
  // cp13 (?me=lp): the low-poly head (face, eyes, hair, ears) on the v4 body. Its parts were built in the rig's rest space, so each is
  // fixed to the head bone at the bind pose; v4's own hair, brows, eyes and the skin above the collar are hidden.
  let LPH = null;
  if (LPG) {
    const hb = body.getObjectByName('head'), sk = []; body.traverse((o) => { if (o.isSkinnedMesh) sk.push(o); }); sk.forEach((o) => o.skeleton.pose());
    body.updateMatrixWorld(true); LPG.scene.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(body.matrixWorld).invert(), hbRest = inv.clone().multiply(hb.matrixWorld), hbInv = hbRest.clone().invert();
    const parts = []; LPG.scene.traverse((o) => { if (o.isMesh) parts.push(o); });
    for (const o of parts) {
      const m4 = hbInv.clone().multiply(o.matrixWorld); hb.add(o); m4.decompose(o.position, o.quaternion, o.scale);
      const nm = o.name.replace(/_\d+$/, ''), as = /Hair/.test(nm) ? 'Hair' : /Eye/.test(nm) ? 'Eyes' : 'Body';
      const mm = paintedMat(as, o.material.map || null, exposure, THREE.DoubleSide, tone);
      if (!o.material.map) mm.color.copy(o.material.color).multiplyScalar(.8);
      if (o.geometry.attributes.color) mm.vertexColors = true;
      if (/LP_Cards/.test(nm)) { mm.alphaTest = .5; mm.transparent = false; }
      o.material = mm; o.frustumCulled = false;
    }
    { // the low-poly neck is skinned to v4's skeleton: head bone under the jaw, neck bone at the collar (a rigid neck swings out of the shirt when the head tips)
      const bm = body.getObjectByName('Body'), nb = body.getObjectByName('neck_01'), li = parts.findIndex((o) => /LP_Head/.test(o.name));
      if (bm && bm.isSkinnedMesh && nb && li >= 0) {
        const lh = parts[li], v = new THREE.Vector3(); body.updateMatrixWorld(true);
        const M = new THREE.Matrix4().copy(bm.matrixWorld).invert().multiply(lh.matrixWorld), N3 = new THREE.Matrix3().setFromMatrix4(M);
        const g = lh.geometry.clone();   // quantised attributes (gltfpack) are widened to floats before they are moved into body space
        const f32 = (a) => (a.array instanceof Float32Array && !a.isInterleavedBufferAttribute ? a : (() => { const o = new THREE.Float32BufferAttribute(a.count * a.itemSize, a.itemSize); for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) o.array[i * a.itemSize + c] = a.getComponent(i, c); return o; })());
        for (const k of Object.keys(g.attributes)) g.setAttribute(k, f32(g.attributes[k]));
        for (const k of Object.keys(g.morphAttributes)) g.morphAttributes[k] = g.morphAttributes[k].map(f32);
        g.applyMatrix4(M);
        for (const a of (g.morphAttributes.position || [])) for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix3(N3); a.setXYZ(i, v.x, v.y, v.z); }
        const p = g.attributes.position, n = p.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), bones = bm.skeleton.bones, ih = bones.indexOf(hb), inb = bones.indexOf(nb);
        const toBody = inv.clone().multiply(bm.matrixWorld);
        for (let i = 0; i < n; i++) { v.fromBufferAttribute(p, i).applyMatrix4(toBody); const t = Math.min(1, Math.max(0, (v.y + Math.max(0, v.z) * .7 - 1.46) / .06)), w = t * t * (3 - 2 * t); si[i * 4] = ih; si[i * 4 + 1] = inb; sw[i * 4] = w; sw[i * 4 + 1] = 1 - w; }
        g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
        const sm = new THREE.SkinnedMesh(g, lh.material); sm.name = lh.name; sm.frustumCulled = false;
        if (lh.morphTargetDictionary) { sm.morphTargetDictionary = { ...lh.morphTargetDictionary }; sm.morphTargetInfluences = lh.morphTargetInfluences.slice(); }
        bm.parent.add(sm); sm.position.copy(bm.position); sm.quaternion.copy(bm.quaternion); sm.scale.copy(bm.scale); sm.updateMatrixWorld(true); sm.bind(bm.skeleton, bm.bindMatrix);
        lh.removeFromParent(); parts[li] = sm;
      }
    }
    for (const n of ['Hair', 'Brows', 'Eyes']) { const o = body.getObjectByName(n); if (o) o.visible = false; }
    const bodyMesh = body.getObjectByName('Body');
    if (bodyMesh && bodyMesh.geometry.index) { // drop the v4 skin above the collar (the low-poly neck runs down inside the shirt)
      const g2 = bodyMesh.geometry, p = g2.attributes.position, idx = g2.index.array, keep = [], mw = bodyMesh.matrixWorld.clone().premultiply(inv), v = new THREE.Vector3();
      const hi = new Uint8Array(p.count); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(mw); hi[i] = v.y > 1.468 ? 1 : 0; }
      for (let i = 0; i < idx.length; i += 3) if (!(hi[idx[i]] && hi[idx[i + 1]] && hi[idx[i + 2]])) keep.push(idx[i], idx[i + 1], idx[i + 2]);
      g2.setIndex(keep);
    }
    const face = parts.find((o) => /LP_Head/.test(o.name) && o.morphTargetDictionary), eyes = parts.filter((o) => /LP_Eye[LR]/.test(o.name));
    LPH = { face, eyes, eyeQ: eyes.map((e) => e.quaternion.clone()), t: 0, nextBlink: 1.5, blink: 0, gaze: new THREE.Euler(), gazeT: new THREE.Euler(), nextGaze: .8 };
  }
  function lpFace(dt) { // blinks every 2-6 s, small saccades, a relaxed resting mouth (a hint of the smile)
    const L = LPH; if (!L) return; L.t += dt;
    if (L.t > L.nextBlink) { L.blink = .14; L.nextBlink = L.t + 2 + Math.random() * 4; }
    const b = L.blink > 0 ? Math.sin(Math.PI * (1 - L.blink / .14)) : 0; L.blink = Math.max(0, L.blink - dt);
    if (L.face) { const D = L.face.morphTargetDictionary, I = L.face.morphTargetInfluences;
      if (D.smile_soft !== undefined) I[D.smile_soft] = .45;
      const cap = 1 - .12 * (I[D.smile_soft] || 0) - .26 * (I[D.smile_big] || 0);   // a smile raises the lower lid: the blink stops at it (cp13 validator)
      if (D.blink_L !== undefined) I[D.blink_L] = b * cap; if (D.blink_R !== undefined) I[D.blink_R] = b * cap; }
    if (L.t > L.nextGaze) { L.gazeT.set((Math.random() - .5) * .08, (Math.random() - .5) * .16, 0); L.nextGaze = L.t + .6 + Math.random() * 2.2; }
    L.gaze.x += (L.gazeT.x - L.gaze.x) * Math.min(1, dt * 25); L.gaze.y += (L.gazeT.y - L.gaze.y) * Math.min(1, dt * 25);
    const q = new THREE.Quaternion().setFromEuler(L.gaze); L.eyes.forEach((e, i) => e.quaternion.copy(L.eyeQ[i]).multiply(q));
  }
  if ((tone && tone.pilot) || motion >= 2) for (const c of g.animations) { // pilot only: the idle loop (CMU 111_28) drifts ~1.7 m sideways each loop and snaps back; take the straight-line drift out of looping clips (a no-op on a clean loop)
    if (!/^(idle|walk|run|sit_read)$/.test(c.name)) continue;
    for (const t of c.tracks) { if (t.name !== 'pelvis.position') continue; const v = t.values, n = v.length / 3; if (n < 2) continue;
      const d = [0, 1, 2].map((k) => v[(n - 1) * 3 + k] - v[k]); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) v[i * 3 + k] -= d[k] * i / (n - 1); } }
  calmIdle(g.animations, M.calm_idle);
  const mixer = new THREE.AnimationMixer(body), A = {};
  for (const c of g.animations) { const a = mixer.clipAction(c); a.play(); a.paused = true; a.setEffectiveWeight(0); A[c.name] = a; }
  const missing = NAMES.filter((n) => !A[n]); if (missing.length) console.warn('me-model: missing clips', missing);
  // cp15 (?me=stylized, motion 3): on the floor the authored footstep walk (ref/avatar/cp15/gait15.js) owns the legs, pelvis, spine,
  // arms and head over the idle clip; stairs and the chair keep the clips (and their foot locking). One authority for travel: the page's walker.
  let GT = null; const gv = new THREE.Vector3(), glast = new THREE.Vector3(); let gHave = false;
  const GB = []; body.traverse((o) => { if (o.isBone) GB.push(o); }); let gSnap = null, gBlend = 0, gMode = '';   // a 0.2 s pose blend where the walk and the clips hand over
  const gKeep = () => GB.map((o) => [o.quaternion.clone(), o.position.clone()]);
  const gMix = (d) => { if (gBlend <= 0 || !gSnap) return; gBlend = Math.max(0, gBlend - d); const w = 1 - gBlend / .2, e = w * w * (3 - 2 * w); GB.forEach((o, i) => { o.quaternion.slerpQuaternions(gSnap[i][0], o.quaternion.clone(), e); o.position.lerpVectors(gSnap[i][1], o.position.clone(), e); }); };
  if (motion === 3) { const { Gait } = await import('./gait15.js');
    for (const n of NAMES) if (A[n]) A[n].setEffectiveWeight(n === 'idle' ? 1 : 0); if (A.idle) A.idle.time = 0; mixer.update(0);
    holder.position.set(0, 0, 0); holder.rotation.y = Math.PI; holder.updateMatrixWorld(true);   // the gait calibrates facing +z at the origin
    GT = new Gait(body).calibrate(new THREE.Vector3(), 0); holder.rotation.y = 0; holder.updateMatrixWorld(true); GT.active = false; }
  const info = (n) => (M.clips && M.clips[n]) || {};
  const dur = (n) => (A[n] ? A[n].getClip().duration : 1);
  const head = body.getObjectByName('head'), neck = body.getObjectByName('neck_01'), qa = new THREE.Quaternion(), ax = new THREE.Vector3(1, 0, 0);
  // motion 2 (?mv=2): foot locking. While the clip has a foot flat on the floor, that foot is pinned where it landed and the leg
  // is re-solved with a two-bone IK, so starts, stops, turns and blends between clips no longer skate.
  const LEG = motion >= 2 ? ['l', 'r'].map((s) => ({ th: body.getObjectByName('thigh_' + s), ca: body.getObjectByName('calf_' + s), ft: body.getObjectByName('foot_' + s), ba: body.getObjectByName('ball_' + s), w: 0, lock: null, up: 0 })) : [];
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), q4 = new THREE.Quaternion();
  let floorA = null, floorB = null; // the ankle and ball heights (in the holder's frame) of a planted foot, measured from the idle pose
  function worldQ(o, out) { return o.getWorldQuaternion(out); }
  function setWorldQ(o, qw) { o.parent.getWorldQuaternion(q4); o.quaternion.copy(q4.invert().multiply(qw)); o.updateMatrixWorld(true); }
  const SOFT_IK = +((typeof location !== 'undefined' && (location.search.match(/[?&]softik=([\d.]+)/) || [])[1]) ?? .035); // soft IK inside procedural steps only: the fraction of the leg length eased (softik=0 turns it off). Planted, idle and seated feet stay exact (soft IK there lifted them 0.4-2 cm)
  function solveLeg(L, T, QF = null, soft = 0) { // two-bone IK in world space: bend the knee to the right length, swing the thigh onto the target, keep the foot's world rotation
    const hip = L.th.getWorldPosition(v1), knee = L.ca.getWorldPosition(v2), ank = L.ft.getWorldPosition(v3); worldQ(L.ft, q3);
    const a = knee.distanceTo(hip), b = ank.distanceTo(knee), ds = soft * (a + b), dr = T.distanceTo(hip), da = a + b - ds;   // soft IK (cp14): near full reach the knee eases straight instead of
    const c = Math.min(a + b - 1e-3, Math.max(Math.abs(a - b) + 1e-3, ds > 0 && dr > da ? da + ds * (1 - Math.exp(-(dr - da) / ds)) : dr));   // clamping, which popped it ~20 deg in a frame
    const u = v4.copy(hip).sub(knee).normalize(), w = ank.clone().sub(knee).normalize(), cur = Math.acos(Math.min(1, Math.max(-1, u.dot(w))));
    const want = Math.acos(Math.min(1, Math.max(-1, (a * a + b * b - c * c) / (2 * a * b))));
    const n = knee.clone().sub(hip).cross(ank.clone().sub(knee)); if (n.lengthSq() < 1e-10) n.set(1, 0, 0).applyQuaternion(worldQ(L.th, q1)); n.normalize();
    q1.setFromAxisAngle(n, cur - want); worldQ(L.ca, q2); setWorldQ(L.ca, q1.multiply(q2));
    const ank2 = L.ft.getWorldPosition(new THREE.Vector3()), hip2 = L.th.getWorldPosition(new THREE.Vector3());
    q1.setFromUnitVectors(ank2.sub(hip2).normalize(), T.clone().sub(hip2).normalize()); worldQ(L.th, q2); setWorldQ(L.th, q1.multiply(q2));
    setWorldQ(L.ft, QF ? q3.slerp(QF, 1) : q3); }
  // Each foot is either swinging (the clip moves it), locked (pinned where it landed), or taking a small procedural step (when the
  // body turns or shifts on the spot and a locked foot falls too far behind where the pose wants it).
  let landed = false, sinceFoot = 9; // cp13: a procedural foot-lock step (starts, stops, turns) landed this frame / seconds since the last footstep
  let TABR = null; // the same table for the run, only for a model whose meta says its run has its own footfalls (Ethan: the walk's table pinned a boot in mid-air)
  let TAB = null; // the walk clip read at 64 phases: which feet are flat on the floor, and how far apart the ankles are
  function readWalk() { TAB = readGait('walk'); if (A.run && info('run').own_contacts) TABR = readGait('run'); }
  function readGait(gait) {
    if (!A[gait]) return null; holder.updateMatrixWorld(true); const keep = NAMES.map((n) => A[n] && [A[n].getEffectiveWeight(), A[n].time]), rows = [];
    for (const n of NAMES) if (A[n]) A[n].setEffectiveWeight(n === gait ? 1 : 0);
    for (let i = 0; i < 64; i++) { A[gait].time = i / 64 * dur(gait); mixer.update(0); holder.updateMatrixWorld(true);
      rows.push(LEG.map((L) => [holder.worldToLocal(L.ft.getWorldPosition(v1)).toArray(), holder.worldToLocal(L.ba.getWorldPosition(v1)).y])); }
    NAMES.forEach((n, k) => { if (keep[k]) { A[n].setEffectiveWeight(keep[k][0]); A[n].time = keep[k][1]; } }); mixer.update(0);
    const a0 = Math.min(...rows.flatMap((r) => r.map((f) => f[0][1]))), b0 = Math.min(...rows.flatMap((r) => r.map((f) => f[1])));
    const flat = rows.map((r) => r.map((f) => f[0][1] < a0 + .03 && f[1] < b0 + .025));
    const gap = rows.map((r) => Math.hypot(r[0][0][0] - r[1][0][0], r[0][0][2] - r[1][0][2]));
    const rest = []; for (let i = 0; i < 64; i++) { const p = gap[(i + 63) % 64], n = gap[(i + 1) % 64]; if (gap[i] <= p && gap[i] < n) rest.push(i / 64); } // the feet pass each other here
    // heel strikes: the phases where an ankle reaches the floor (the clip has two full cycles, so four per loop): footsteps fire here
    const strikes = []; for (let i = 0; i < 64; i++) for (let f = 0; f < 2; f++) { const lo = (k) => rows[(k + 64) % 64][f][0][1] < a0 + .03; if (lo(i) && !lo(i - 1)) strikes.push(i / 64); }
    return { flat, rest: rest.length ? rest : [0, .5], strikes: strikes.sort((x, y) => x - y) };
  }
  const nextRest = (p) => { const f = ((p % 1) + 1) % 1; let best = 1; for (const r of TAB.rest) for (const k of [0, 1]) { const dd = r + k - f; if (dd >= -1e-6 && dd < best) best = dd; } return best; };
  function footLock(d, allow, plant, slow, sitting = false) {
    if (!LEG.length) return; holder.updateMatrixWorld(true);
    if (floorA == null) { floorA = Math.min(...LEG.map((L) => holder.worldToLocal(L.ft.getWorldPosition(v1)).y)); floorB = Math.min(...LEG.map((L) => holder.worldToLocal(L.ba.getWorldPosition(v1)).y)); }
    LEG.forEach((L, i) => {
      const ank = L.ft.getWorldPosition(new THREE.Vector3()), la = holder.worldToLocal(ank.clone()).y, lb = holder.worldToLocal(L.ba.getWorldPosition(v1)).y;
      const jump = L.hp ? L.hp.distanceTo(holder.position) : 0; L.hp = holder.position.clone();   // the figure moved this far this frame (a teleport if > 0.3 m)
      const down = allow && (plant ? plant[i] : la < floorA + (sitting ? .06 : .035) && lb < floorB + (sitting ? .05 : .03));
      const other = LEG[1 - i];
      if (L.step) { // a procedural step: from where it was pinned to where the pose now wants it, lifted a little on the way
        L.step.t = Math.min(1, L.step.t + d / L.step.dur); const e = L.step.t * L.step.t * (3 - 2 * L.step.t), T = L.step.from.clone().lerp(ank, e); T.y += Math.sin(Math.PI * L.step.t) ** 2 * .06;   // a step that ends in the air hands back through the eased release (cp14: w = 0 there dropped the foot up to 24 cm in one frame when the clip pose had moved on). soft IK eases in and out with sin(pi t) so a step from a straight leg does not snap the knee (cp14). lifts before it travels and lands after (no drag at either end); sin^2 starts and lands at zero speed: the sqrt(sin) of cp13 jumped ~2 cm on the first and last frames and popped the knee (cp14)
        const qs = L.step.q.clone().slerp(L.ft.getWorldQuaternion(new THREE.Quaternion()), e); solveLeg(L, T, qs, SOFT_IK * Math.sin(Math.PI * L.step.t)); L.w = 1; L.lq = qs.clone(); if (L.step.t >= 1) { if (L.step.swing && !down) { L.w = 1; L.rel = 0; } else { L.lock = ank.clone(); L.q = qs.clone(); landed = true; } L.step = null; } L.last = T.clone(); return; }
      const qa2 = L.ft.getWorldQuaternion(new THREE.Quaternion());
      if (down && !L.lock) { L.lock = L.w > .02 && L.last ? ank.clone().lerp(L.last, L.w).setY(ank.y) : ank.clone(); L.q = L.w > .02 && L.lq ? qa2.clone().slerp(L.lq, L.w) : qa2.clone(); } // plant where the foot is drawn now: mid-release (w < 1) the old hold point was up to 44 cm behind and the foot snapped back to it (cp14, running)
      if (!down && L.lock && !other.step) { // let go (never while the other foot is in the air: it holds until that foot lands): a far gap (starting from a standstill, both feet were pinned while the walk faded in) becomes a lifted
        // step timed by its length, not a 40/s catch-up that crossed 20 cm in one frame (cp13 review: 18.00 / 18.47 / 30.55 s)
        const gap = Math.hypot(L.lock.x - ank.x, L.lock.z - ank.z);
        if (gap > .06 && L.w > .5 && !other.step) { L.step = { from: L.lock.clone(), q: L.q.clone(), t: 0, dur: Math.min(.36, Math.max(.16, .1 + gap / 1.8)), swing: true }; L.lock = null; L.last = L.step.from.clone(); solveLeg(L, L.step.from, L.q); return; }
        L.lock = null; L.rel = slow ? 0 : null; }
      if (L.lock) {
        const err = Math.hypot(L.lock.x - ank.x, L.lock.z - ank.z);
        const twist = L.q ? 2 * Math.acos(Math.min(1, Math.abs(L.q.dot(qa2)))) : 0;
        if (slow && (err > .085 || twist > .45) && !other.step && L.w > .9 && (!other.lock || err >= Math.hypot((other.lock.x - other.ft.getWorldPosition(v1).x), (other.lock.z - v1.z)))) { L.step = { from: L.lock.clone(), q: L.q.clone(), t: 0, dur: .3 }; L.lock = null; L.last = L.step.from.clone(); solveLeg(L, L.step.from, L.step.q); return; } // keep the planted foot's turn on this first frame (cp14: without it the toe swung ~90 deg for one frame)
        if (err > .45) { if (jump > .3) L.lock = ank.clone(); else { L.step = { from: L.lock.clone(), q: L.q.clone(), t: 0, dur: .36, swing: !down }; L.lock = null; L.last = L.step.from.clone(); solveLeg(L, L.step.from, L.q); return; } } // a teleport: let go; otherwise step there
      }
      if (!L.lock && L.rel != null && L.rel < 1) { L.rel = Math.min(1, L.rel + d / .16); L.w = Math.min(L.w, 1 - L.rel * L.rel * (3 - 2 * L.rel)); } else { if (L.lock) L.rel = null; L.w += ((L.lock ? 1 : 0) - L.w) * (1 - Math.exp(-d * (L.lock ? 30 : 22))); } // a plain release when slow (stopping) eases out over 0.16 s from zero speed; at walking speed that hold made the foot whip forward (cp14: the 22/s fade dropped 31% of the hold in one frame and a straight knee snapped bent) // release more gently: at 40/s half the hold went in one frame and the knee popped (cp14)
      if (!L.lock) { if (L.w > .01 && L.last) { const T = ank.clone().lerp(L.last, L.w); T.y = Math.max(T.y, ank.y); solveLeg(L, T, L.lq ? qa2.clone().slerp(L.lq, L.w) : null); } else L.w = 0; return; }
      const T = ank.clone().lerp(L.lock, L.w); L.last = L.lock.clone(); L.lq = L.q.clone(); solveLeg(L, T, qa2.clone().slerp(L.q, L.w)); });
  }
  const W = Object.fromEntries(NAMES.map((n) => [n, 0])), T = Object.fromEntries(NAMES.map((n) => [n, 0]));
  let plantNow = null, acc = 0, phase = 0, idleT = 0, readT = 0, sp = 0, look = 0, up = true, lastStair = '', lastPh = 0;
  const vWalk = +(info('walk').natural_speed ?? 1.2), vRun = +(info('run').natural_speed ?? 3);
  const cycle = (n, v) => v * dur(n); // metres travelled in one loop of a gait clip
  const bookFrom = +(info('sit_down').book_from ?? .82), bookUntil = +(info('stand_up').book_until ?? .13);

  function pose(st, d) {
    const want = Object.fromEntries(NAMES.map((n) => [n, 0])); let foot = null, snap = false; plantNow = null;
    sp += (st.speed - sp) * (1 - Math.exp(-d * 14));
    if (st.sit) { // sitting down is scrubbed by the page's 0..1 progress; settled, he reads; getting up plays the other way
      const { k, out } = st.sit; snap = true;
      if (out) { want.stand_up = 1; T.stand_up = (1 - k) * dur('stand_up'); readT = 0; }
      else if (k >= .999 && A.sit_read) { want.sit_read = 1; readT += d; T.sit_read = readT % dur('sit_read'); }
      else { want.sit_down = 1; T.sit_down = k * dur('sit_down'); readT = 0; }
      if (book) book.visible = out ? 1 - k <= bookUntil : k >= bookFrom;
    } else if (st.stair) { // treads: one loop is two steps, and the loop's phase is read off his height, so every foot lands on a tread
      if (book) book.visible = false;
      const s = st.stair; if (Math.abs(s.vy) > .05) up = s.vy > 0;
      const n = (up ? 'stairs_up' : 'stairs_down') + (s.kind === 's' ? '_s' : ''), I = info(n), cr = +(I.cycle_rise || 2 * s.rise), dz = +(I.land_dz || 0);
      const ph = ((((up ? 1 : -1) * (s.y + dz)) / cr) % 1 + 1) % 1; want[n] = 1; T[n] = ph * dur(n); snap = n !== lastStair && !!lastStair;
      if (n === lastStair && Math.abs(s.vy) > .05 && Math.floor(lastPh * 2) !== Math.floor(ph * 2)) foot = 'stair';
      lastStair = n; lastPh = ph;
    } else { // the floor: idle, walk and run, with walk and run locked to one shared footfall phase
      if (book) book.visible = false; lastStair = '';
      const r = ss(2, 2.8, sp), still = 1 - ss(.08, .45, sp), L = cycle('walk', vWalk) * (1 - r) + cycle('run', vRun) * r;
      const was = phase; phase += sp * d / Math.max(.3, L);
      want.walk = (1 - r) * (1 - still); want.run = r * (1 - still); want.idle = still;
      if (TAB) { // motion 2: start walking from, and finish on, the point of the stride where the feet pass each other (no skating crossfade)
        if (W.walk + W.run < .03 && still < .97) { const f = phase - Math.floor(phase), nr = nextRest(f); phase = Math.floor(phase) + f + nr; }
        if (still > .5 && W.walk > .04) { const nr = nextRest(phase); if (nr > .004 && nr < .26) { phase += Math.min(nr, d / dur('walk')); want.walk = Math.max(want.walk, W.walk + .001); want.idle = 1 - want.walk; } }
        const wk = W.walk + W.run, bin = Math.floor(((phase % 1) + 1) % 1 * 64) % 64; plantNow = wk < .5 ? [true, true] : (TABR && W.run > W.walk ? TABR : TAB).flat[bin]; }
      T.walk = (phase % 1) * dur('walk'); T.run = (phase % 1) * dur('run');
      idleT += d; T.idle = idleT % dur('idle');
      if (still < .5) { if (TAB && TAB.strikes.length) { const a = ((was % 1) + 1) % 1, b = a + (phase - was); for (const s of (TABR && W.run > W.walk ? TABR : TAB).strikes) if ((s > a && s <= b) || (s + 1 > a && s + 1 <= b)) foot = 'floor'; } // motion 2: on each heel strike
        else if (Math.floor(was * 2) !== Math.floor(phase * 2)) foot = 'floor'; }
    }
    const k = snap ? 1 - Math.exp(-d * 18) : 1 - Math.exp(-d * 9);
    for (const n of NAMES) { W[n] += (want[n] - W[n]) * k; if (!A[n]) continue; A[n].setEffectiveWeight(W[n] < .002 ? 0 : W[n]); A[n].time = T[n]; }
    for (const L of LEG) if (L.sv) { L.th.quaternion.copy(L.sv[0]); L.ca.quaternion.copy(L.sv[1]); L.ft.quaternion.copy(L.sv[2]); } // cp14: three's PropertyMixer only writes a bone whose clip value changed, so on held
    mixer.update(0);                                                                                                                  // stretches of a clip the legs kept last frame's IK and a step fed on itself (the foot rose ~20 cm, then snapped back)
    for (const L of LEG) L.sv = [L.th.quaternion.clone(), L.ca.quaternion.clone(), L.ft.quaternion.clone()];
    look += ((st.look || 0) - look) * (1 - Math.exp(-d * 6)); // looking down at the open book on a desk (+x on these bones bows the head)
    if (head && look > .001) { qa.setFromAxisAngle(ax, .32 * look); head.quaternion.multiply(qa); if (neck) { qa.setFromAxisAngle(ax, .14 * look); neck.quaternion.multiply(qa); } }
    if (LEG.length && !st.own) { if (!TAB) readWalk(); landed = false; footLock(d, !st.stair, st.sit ? null : plantNow, sp < .35, !!st.sit);
      if (landed && !foot && !st.sit && !st.stair && sinceFoot > .2) foot = 'floor'; } // the steps of starts, stops and turns are heard too (cp13 footstep audit)
    sinceFoot = foot ? 0 : sinceFoot + d;
    return foot;
  }
  /* 2026-12-25: joint-snap guard (motion 2: the NPCs). The integrity run caught single-frame jumps of 25-28 deg at the
     knees and hips (and 18 deg turns of the whole body) when a clip change, an errand start or an IK target switch landed
     between two frames. After the pose, each of these bones may turn at most SNAP_STEP from the previous frame (local
     rotation); the rest of the motion is untouched, so a normal stride (well under the step) passes through exactly.
     A teleport, a long frame or the first frame resets the memory. */
  const SNAP_BONES = ['pelvis', 'spine_01', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'foot_l', 'foot_r'].map((n) => body.getObjectByName(n)).filter(Boolean);
  const snapPrev = { have: false, yaw: 0, q: SNAP_BONES.map(() => new THREE.Quaternion()) };
  const SNAP_OFF = /[?&]snap=0\b/.test(location.search); /* ?snap=0: the guard off, for comparison runs */
  function limitSnaps(d, reset) {
    if (SNAP_OFF) return;
    const m = (8 + 380 * d) * Math.PI / 180;
    for (let i = 0; i < SNAP_BONES.length; i++) {
      const b = SNAP_BONES[i], q = snapPrev.q[i];
      if (!reset && snapPrev.have) { const a = q.angleTo(b.quaternion); if (a > m) b.quaternion.copy(q.slerp(b.quaternion, m / a)); }
      q.copy(b.quaternion);
    }
    snapPrev.have = true;
  }

  return {
    holder, actions: A, meta: M, dur, info, book, lp: LPH, gait: GT,
    // call every frame with the walker's state; returns { foot } on the frames where the pose changed
    update(dt, st, place) {
      lpFace(dt);
      if (GT) { // motion 3 (cp15): the footstep walk on the floor; clips on stairs and in the chair
        const d = Math.max(dt, 1e-4); holder.position.copy(place.position); holder.rotation.y = place.rotation.y;
        const mode = st.sit || st.stair ? 'clip' : 'gait'; if (gMode && mode !== gMode) { gSnap = gKeep(); gBlend = .2; } gMode = mode;
        if (st.sit || st.stair) { if (GT.active) { holder.updateMatrixWorld(true); for (const L of LEG) { L.lock = L.ft.getWorldPosition(new THREE.Vector3()); L.q = L.ft.getWorldQuaternion(new THREE.Quaternion()); L.step = null; L.w = 1; L.rel = null; L.last = L.lock.clone(); L.lq = L.q.clone(); L.sv = null; } } // hand the feet over where they stand: the clip's foot locking holds them and steps them on if the clip wants them elsewhere
          GT.active = false; gHave = false; GT.wasClip = true; const f0 = pose(st, d); gMix(d); return { foot: f0 }; }
        const P = place.position.clone().setY(0), yawNow = place.rotation.y + Math.PI;
        if (!gHave || P.distanceTo(glast) > .5) { glast.copy(P); gv.set(0, 0, 0); gHave = true; GT.active = false; }   // a jump (teleport, page set): plant the feet afresh
        gv.lerp(P.clone().sub(glast).divideScalar(d), 1 - Math.exp(-d * 14)); glast.copy(P);
        if (!GT.active) { holder.updateMatrixWorld(true); if (GT.wasClip) GT.standFrom(P, yawNow); else GT.standAt(P, yawNow); GT.active = true; GT.wasClip = false; }
        pose({ speed: 0, look: 0, own: true }, d);   // the idle clip as the base (breathing, shoulders, hands)
        const sp = gv.length(), vel = gv.clone(), mvYaw = sp > .05 ? Math.atan2(vel.x, vel.z) : GT.yaw;
        const pred = (k) => ({ pos: P.clone().addScaledVector(vel, k), yaw: mvYaw, vel });
        const wantYaw = sp < .2 && Math.abs(Math.atan2(Math.sin(yawNow - GT.yaw), Math.cos(yawNow - GT.yaw))) > .2 ? yawNow : undefined;
        if (st.lookAt) { const dx = st.lookAt.x - P.x, dz = st.lookAt.z - P.z, a = Math.atan2(Math.sin(Math.atan2(dx, dz) - GT.yaw), Math.cos(Math.atan2(dx, dz) - GT.yaw)); GT.lookT.yaw = Math.abs(a) < 1.9 ? Math.max(-1.0, Math.min(1.0, a)) : 0; GT.lookT.pitch = .12 + .22 * (st.look || 0); }
        else { GT.lookT.yaw = 0; GT.lookT.pitch = .3 * (st.look || 0); }
        holder.updateMatrixWorld(true);
        const ev = GT.update(d, { pos: P, vel }, pred, wantYaw); GT.apply(); gMix(d); look = 0;
        sinceFoot += d; let foot = null; for (const e of ev) if (e.type === 'heel') { foot = 'floor'; sinceFoot = 0; }
        return { foot, gait: ev }; }
      if (motion >= 2) { // every frame: no stepping of pose or place
        const d = Math.max(dt, 1e-4), jump = !snapPrev.have || dt > .25 || holder.position.distanceToSquared(place.position) > .25;
        holder.position.copy(place.position);
        let y = place.rotation.y; if (!jump && !st.sit && !st.stair && !SNAP_OFF) { const dy = Math.atan2(Math.sin(y - snapPrev.yaw), Math.cos(y - snapPrev.yaw)), m = (7 + 300 * d) * Math.PI / 180; if (Math.abs(dy) > m) y = snapPrev.yaw + Math.sign(dy) * m; }
        holder.rotation.y = y; snapPrev.yaw = y;
        const foot = pose(st, d); limitSnaps(d, jump); return { foot }; }
      acc += dt; if (acc < 1 / fps && !st.force) return null;
      const d = acc; acc = 0; const foot = pose(st, d); holder.position.copy(place.position); holder.rotation.y = place.rotation.y; return { foot };
    },
  };
}
