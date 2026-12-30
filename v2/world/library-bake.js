// The room, painted once (2026-12-30). paint-pilot.js works out every wall pixel from ~21 photographs, every frame; that was most of the
// cost of drawing the library. Here the same shader runs once, behind the loading cover, into a set of textures laid over the walls, roof
// and windows. After that the room is one cheap mesh, and the photographs, their depth maps and the heavy shader are let go.
//   - surfaces are cut into cells of at most 2 m, each given its own patch of the textures (with a rim, so no seams)
//   - patches near where people walk get more pixels than those high up
//   - the few places that change with where you stand (the wall beside the gallery, the corner by the stair) are painted both ways and mixed
// ?bake=0 keeps the old live shader, for comparisons.
import * as THREE from 'three';

const ROOM = ['stone', 'trim', 'brick', 'plaster', 'ceil', 'timber', 'roofPlaster', 'roofTimber'];
const CELL = 2, RIM = 4;
const nook = (x, y, z) => x > 6.2 && x < 9.6 && y < 4.88 && z > -21.6 && z < -15.3;
const beside = (x, y, z, nx) => x > 8 && y > 5.25 && y < 11 && Math.abs(z) < 19.7 && Math.abs(nx) > .7;

function clip(poly, ax, at, keepBelow) { // poly: [u, v] points; cut along one line
  const out = []; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], da = keepBelow ? at - a[ax] : a[ax] - at, db = keepBelow ? at - b[ax] : b[ax] - at;
    if (da >= 0) out.push(a); if ((da > 0 && db < 0) || (da < 0 && db > 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } }
  return out;
}

export function bakeRoom({ scene, renderer, M, pilot, W, L, small }) {
  const t0 = performance.now(), U = pilot.U, jobs = [];
  const meshes = []; scene.traverse((o) => { if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || !o.material?.userData?.uFlat) return;
    const k = ROOM.find((r) => M[r] === o.material), glass = !k && o.material.isMeshBasicMaterial && o.material.fog === false && o.name !== 'roofGlass' && o.material.map; if (k || glass) meshes.push([o, k, glass]); });
  /* ---------- 1. cut every surface into flat patches ---------- */
  const charts = new Map(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), ax = new THREE.Vector3(), ay = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  const X1 = W + .95, Z1 = L + 6.5, Y1 = 17.6; let tris = 0;
  meshes.forEach(([o, k, glass], mi) => { o.updateMatrixWorld(); const g = o.geometry, p = g.attributes.position, ix = g.index, uv = g.attributes.uv, N = ix ? ix.count : p.count, ud = o.material.userData;
    for (let i = 0; i < N; i += 3) { const I = [0, 1, 2].map((j) => ix ? ix.getX(i + j) : i + j); [a, b, c].forEach((v, j) => v.fromBufferAttribute(p, I[j]).applyMatrix4(o.matrixWorld));
      n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a)); if (n.lengthSq() < 1e-14) continue; n.normalize(); if (glass && n.x * a.x + n.z * a.z > 0 && Math.abs(n.y) < .5) n.negate(); /* window panes: painted from inside */
      const cx = (a.x + b.x + c.x) / 3, cy = (a.y + b.y + c.y) / 3, cz = (a.z + b.z + c.z) / 3;
      if (!glass && Math.max(n.x * (X1 - .5 - cx), n.x * (-X1 + .5 - cx)) + Math.max(n.y * (Y1 - cy), n.y * (0 - cy)) + Math.max(n.z * (Z1 - cz), n.z * (-Z1 - cz)) < .06) continue; // faces away from everywhere anyone can be
      if (Math.abs(n.y) > .92) ax.set(1, 0, 0).addScaledVector(n, -n.x).normalize(); else ax.crossVectors(up, n).normalize(); ay.crossVectors(n, ax);
      const d = n.dot(a), nk = `${mi}|${Math.round(n.x * 60)},${Math.round(n.y * 60)},${Math.round(n.z * 60)}|${Math.round(d * 250)}`;
      const pts = [a, b, c].map((v) => [ax.dot(v), ay.dot(v)]), us = pts.map((q) => q[0]), vs = pts.map((q) => q[1]);
      const suv = glass && uv ? I.map((q) => [uv.getX(q), uv.getY(q)]) : null; // window glass keeps its own glazing pattern under the photo
      const den = suv ? (pts[1][0] - pts[0][0]) * (pts[2][1] - pts[0][1]) - (pts[2][0] - pts[0][0]) * (pts[1][1] - pts[0][1]) : 1;
      for (let iu = Math.floor(Math.min(...us) / CELL + 1e-6); iu * CELL < Math.max(...us) - 1e-5; iu++) for (let iv = Math.floor(Math.min(...vs) / CELL + 1e-6); iv * CELL < Math.max(...vs) - 1e-5; iv++) {
        let q = clip(pts, 0, iu * CELL, false); if (q.length > 2) q = clip(q, 0, (iu + 1) * CELL, true); if (q.length > 2) q = clip(q, 1, iv * CELL, false); if (q.length > 2) q = clip(q, 1, (iv + 1) * CELL, true); if (q.length < 3) continue;
        const key = `${nk}|${iu},${iv}`; let ch = charts.get(key); if (!ch) { ch = { n: n.clone(), ax: ax.clone(), ay: ay.clone(), d, u0: 1e9, u1: -1e9, v0: 1e9, v1: -1e9, polys: [], mi, ud, glass: !!glass, k }; charts.set(key, ch); }
        for (const [u, v] of q) { ch.u0 = Math.min(ch.u0, u); ch.u1 = Math.max(ch.u1, u); ch.v0 = Math.min(ch.v0, v); ch.v1 = Math.max(ch.v1, v); }
        const quv = suv ? q.map(([u, v]) => { const s = ((u - pts[0][0]) * (pts[2][1] - pts[0][1]) - (pts[2][0] - pts[0][0]) * (v - pts[0][1])) / den, t = ((pts[1][0] - pts[0][0]) * (v - pts[0][1]) - (u - pts[0][0]) * (pts[1][1] - pts[0][1])) / den; return [suv[0][0] + s * (suv[1][0] - suv[0][0]) + t * (suv[2][0] - suv[0][0]), suv[0][1] + s * (suv[1][1] - suv[0][1]) + t * (suv[2][1] - suv[0][1])]; }) : null;
        ch.polys.push([q, quv]); tris += q.length - 2; } } });
  /* ---------- 2. how many pixels each patch gets, and where it goes ---------- */
  const P = new THREE.Vector3(), at = (ch, u, v) => P.copy(ch.ax).multiplyScalar(u).addScaledVector(ch.ay, v).addScaledVector(ch.n, ch.d), list = [];
  for (const ch of charts.values()) { at(ch, (ch.u0 + ch.u1) / 2, (ch.v0 + ch.v1) / 2); const { x, y } = P; ch.ppm = ch.k?.startsWith('roof') || y > 13.4 ? 60 : y > 8.6 ? 88 : y > 4.7 && x < 5.5 && Math.abs(P.z) < 20 ? 105 : 150;
    ch.kind = nook(P.x, P.y, P.z) ? 1 : beside(P.x, P.y, P.z, ch.n.x) ? 2 : 0; list.push({ ch, s: 0 }); if (ch.kind) list.push({ ch, s: 1 }); }
  const S = Math.min(small ? 2048 : 4096, renderer.capabilities.maxTextureSize), maxL = small ? 4 : 3; let k = small ? .62 : 1, layers = 0;
  for (; ;) { for (const r of list) { r.w = Math.min(S, Math.max(2, Math.ceil((r.ch.u1 - r.ch.u0) * r.ch.ppm * k)) + 2 * RIM); r.h = Math.min(S, Math.max(2, Math.ceil((r.ch.v1 - r.ch.v0) * r.ch.ppm * k)) + 2 * RIM); }
    list.sort((p, q) => q.h - p.h || q.w - p.w); let x = 0, y = 0, rh = 0; layers = 1; for (const r of list) { if (x + r.w > S) { x = 0; y += rh; rh = 0; } if (y + r.h > S) { layers++; x = y = rh = 0; } r.x = x; r.y = y; r.l = layers - 1; x += r.w; rh = Math.max(rh, r.h); } if (layers <= maxL) break; k *= .95; }
  /* ---------- 3. paint them: the room's own shader, once ---------- */
  const probe = { uniforms: {}, vertexShader: '', fragmentShader: '#include <common>\n#include <fog_fragment>' }; meshes[0][0].material.onBeforeCompile(probe); let [hd, body] = probe.fragmentShader.split('#include <fog_fragment>'); hd = hd.replace('#include <common>', '');
  const swap = (s, x, y) => { if (!s.includes(x)) throw new Error('bake: shader changed near ' + x.slice(0, 50)); return s.split(x).join(y); };
  hd = swap(hd, 'uniform float uEdgeR, uFlat, uLoose, uTwoSide, uFill;', 'uniform float uEdgeR, uFill; varying float vTwo, vState, vRoof; varying vec4 vFb; varying float vCh; vec3 bakeCam = vec3(0.0); vec3 bkC = vec3(0.0); float bkW = 0.0;\n#define uFlat 0.0\n#define uLoose 0.0\n#define uTwoSide vTwo\n#define uFbOn (vFb.w >= 0.0 ? 1.0 : 0.0)\n#define uFbK vFb.w\n#define uFbC vFb.rgb\n#define uFbCh vCh\n#define uRoof vRoof\n#define cameraPosition bakeCam');
  hd = swap(hd, 'uniform vec3 uFbC; uniform float uFbOn, uFbK, uFbCh, uFea, uRoof;', 'uniform float uFea;');
  hd = swap(hd, 'return smoothstep(1.0, 2.4, cameraPosition.x) * (1.0 - smoothstep(-12.4, -10.8, cameraPosition.z));', 'return vState;');
  hd = hd.replace(/vec3 invAces\([\s\S]*?\/ \(ex \/ 0\.6\); }/, 'vec3 invAces(vec3 c, float ex) { return clamp(c, 0.0, 1.0); }');
  body = swap(body, 'smoothstep(4.0, 5.6, cameraPosition.y) * smoothstep(4.5, 6.0, cameraPosition.x)', 'vState'); body = swap(body, '&& !gl_FrontFacing', '&& false');
  body = swap(body, 'gl_FragColor.a = 1.0 - max(w, fw);', 'gl_FragColor.a = 1.0 - max(w, fw); bkC = mix(c2, c1, k); bkW = w;');
  const mat = new THREE.ShaderMaterial({ uniforms: U, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NoBlending, toneMapped: false,
    vertexShader: 'attribute vec3 wp, wn; attribute vec4 fb; attribute vec4 ex; varying vec3 vPW, vPN; varying float vTwo, vState, vRoof, vCh; varying vec4 vFb; void main() { vPW = wp; vPN = wn; vFb = fb; vTwo = ex.x; vState = ex.y; vRoof = ex.z; vCh = ex.w; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: hd + `\nvoid main() { bakeCam = vPW + normalize(vPN) * 3.0; vec4 diffuseColor = vec4(0.0); gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);\n${body}\n
      vec3 o = clamp(gl_FragColor.rgb, 0.0, 1.0); float al = gl_FragColor.a; if (vTwo > 0.5) { o = bkC; al = bkW; } gl_FragColor = vec4(mix(o * 12.92, 1.055 * pow(max(o, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, o)), al); }` });
  const rt = new THREE.WebGLArrayRenderTarget(S, S, layers, { depthBuffer: false }), tx = rt.texture; tx.generateMipmaps = true; tx.minFilter = THREE.LinearMipmapLinearFilter; tx.magFilter = THREE.LinearFilter; tx.anisotropy = Math.min(small ? 4 : 8, renderer.capabilities.getMaxAnisotropy()); tx.colorSpace = THREE.NoColorSpace;
  const sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), keep = renderer.getRenderTarget(), auto = renderer.shadowMap.needsUpdate; renderer.shadowMap.needsUpdate = false;
  for (let l = 0; l < layers; l++) { const pos = [], wp = [], wn = [], fb = [], ex = []; for (const r of list) { if (r.l !== l) continue; const { ch } = r, f = ch.ud, su = (ch.u1 - ch.u0) / (r.w - 2 * RIM), sv = (ch.v1 - ch.v0) / (r.h - 2 * RIM);
      const u0 = ch.u0 - RIM * su, u1 = ch.u1 + RIM * su, v0 = ch.v0 - RIM * sv, v1 = ch.v1 + RIM * sv, C = f.uFbC.value, on = f.uFbOn.value > .5;
      for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { pos.push((r.x + i * r.w) / S * 2 - 1, (r.y + j * r.h) / S * 2 - 1, 0); at(ch, i ? u1 : u0, j ? v1 : v0); wp.push(P.x, P.y, P.z); wn.push(ch.n.x, ch.n.y, ch.n.z); fb.push(C.x, C.y, C.z, on ? f.uFbK.value : -1); ex.push(ch.glass ? 1 : 0, r.s, f.uRoof.value, f.uFbCh.value); } }
    const g = new THREE.BufferGeometry(); for (const [k2, v, s] of [['position', pos, 3], ['wp', wp, 3], ['wn', wn, 3], ['fb', fb, 4], ['ex', ex, 4]]) g.setAttribute(k2, new THREE.Float32BufferAttribute(v, s)); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; sc.clear(); sc.add(m); tx.generateMipmaps = l === layers - 1; renderer.setRenderTarget(rt, l); renderer.render(sc, cam); g.dispose(); }
  renderer.setRenderTarget(keep); renderer.shadowMap.needsUpdate = auto; mat.dispose();
  /* ---------- 4. the finished room: one mesh for walls and roof, one per window pattern ---------- */
  const where = new Map(); for (const r of list) { const w = where.get(r.ch) || []; w[r.s] = r; where.set(r.ch, w); }
  const mk = () => ({ p: [], ua: [], ub: [], kd: [], uv: [] }), room = mk(), panes = new Map();
  for (const ch of charts.values()) { const o = ch.glass ? (panes.get(ch.mi) || panes.set(ch.mi, mk()).get(ch.mi)) : room, [A, B = A] = where.get(ch);
    const put = ([u, v], q) => { at(ch, u, v); o.p.push(P.x, P.y, P.z); for (const [r, t] of [[A, o.ua], [B, o.ub]]) t.push((r.x + RIM + (u - ch.u0) / (ch.u1 - ch.u0 || 1) * (r.w - 2 * RIM)) / S, (r.y + RIM + (v - ch.v0) / (ch.v1 - ch.v0 || 1) * (r.h - 2 * RIM)) / S, r.l); o.kd.push(ch.kind); if (q) o.uv.push(q[0], q[1]); };
    for (const [q, quv] of ch.polys) for (let i = 1; i < q.length - 1; i++) for (const j of [0, i, i + 1]) put(q[j], quv?.[j]); }
  const inv = (m) => { const e = new THREE.Matrix3().set(...m).invert().elements; return `mat3(${[...e].map((v) => v.toFixed(7)).join(', ')})`; };
  const R = { uT: { value: tx }, uCamK: { value: new THREE.Vector2() }, uExp: U.uExp };
  const VS = 'attribute vec3 ua, ub; attribute float kd; varying vec3 vA, vB; varying float vK; varying vec2 vU; uniform vec2 uCamK; void main() { vA = ua; vB = ub; vK = kd > 1.5 ? uCamK.y : kd > 0.5 ? uCamK.x : 0.0; vU = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }';
  const FS = `uniform highp sampler2DArray uT; uniform float uExp; varying vec3 vA, vB; varying float vK; varying vec2 vU;
    vec3 toL(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
    vec3 invAces(vec3 c) { vec3 v = clamp(${inv([1.60475, -.53108, -.07367, -.10208, 1.10813, -.00605, -.00327, -.07276, 1.07602])} * clamp(c, 0.0, 1.0), 0.0, 1.0);
      vec3 A = 1.0 - 0.983729 * v, B = 0.0245786 - 0.4329510 * v, C = -(0.000090537 + 0.238081 * v); vec3 x = (-B + sqrt(max(B * B - 4.0 * A * C, 0.0))) / (2.0 * A);
      return max(${inv([.59719, .35458, .04823, .076, .90834, .01566, .0284, .13383, .83777])} * x, 0.0) / (uExp / 0.6); }
    vec4 look() { vec4 t = texture(uT, vA); if (vK > 0.0) t = mix(t, texture(uT, vB), vK); return t; }`;
  const add = (o, m, name) => { const g = new THREE.BufferGeometry(); for (const [k2, v, s] of [['position', o.p, 3], ['ua', o.ua, 3], ['ub', o.ub, 3], ['kd', o.kd, 1], ['uv', o.uv, 2]]) if (v.length) g.setAttribute(k2, new THREE.Float32BufferAttribute(v, s)); const h = new THREE.Mesh(g, m); h.name = name; h.matrixAutoUpdate = false; scene.add(h); return h; };
  const wall = new THREE.ShaderMaterial({ name: 'painted room', uniforms: R, vertexShader: VS, fragmentShader: FS + 'void main() { vec4 t = look(); gl_FragColor = vec4(invAces(toL(t.rgb)), t.a); }', blending: THREE.NoBlending });
  const out = [add(room, wall, 'painted room')];
  out[0].onBeforeRender = (r, s, cm) => { const e = cm.matrixWorld.elements, ss = (p, q, v) => { v = Math.min(1, Math.max(0, (v - p) / (q - p))); return v * v * (3 - 2 * v); }; R.uCamK.value.set(ss(1, 2.4, e[12]) * (1 - ss(-12.4, -10.8, e[14])), ss(4, 5.6, e[13]) * ss(4.5, 6, e[12])); };
  for (const [mi, o] of panes) { const om = meshes[mi][0].material; out.push(add(o, new THREE.ShaderMaterial({ name: 'painted glass', side: THREE.DoubleSide, blending: THREE.NoBlending, uniforms: { ...R, uMap: { value: om.map }, uCol: { value: om.color } }, vertexShader: VS,
    fragmentShader: FS + 'uniform sampler2D uMap; uniform vec3 uCol; void main() { vec4 t = look(); vec3 g = texture2D(uMap, vU).rgb * uCol; float w = t.a * (1.0 - vK); vec3 far = mix(g, invAces(toL(t.rgb)), w); gl_FragColor = vec4(mix(far, invAces(clamp(g * 0.5, 0.0, 1.0) * vec3(0.8, 0.9, 1.06)), vK), 1.0 - w); }' }), 'painted glass')); }
  /* the old walls stay only to cast the sun's shadow (drawn once); the main camera skips them */
  const old = meshes.map((m) => m[0]); for (const o of old) o.visible = false;
  const sunOnce = () => { const t = new THREE.WebGLRenderTarget(1, 1), k2 = renderer.getRenderTarget(), c2 = new THREE.PerspectiveCamera(1, 1, .01, .02), h = out.map((o) => o.visible); for (const o of old) o.visible = !o.userData.gone; for (const o of out) o.visible = false; renderer.shadowMap.needsUpdate = true; renderer.setRenderTarget(t); renderer.render(scene, c2); renderer.setRenderTarget(k2); for (const o of old) o.visible = false; out.forEach((o, i) => { o.visible = h[i]; }); t.dispose(); };
  return { sunOnce, meshes: out, old, texture: rt, stats: { ms: Math.round(performance.now() - t0), patches: list.length, tris, layers, size: S, scale: +k.toFixed(2) } };
}

/* the photographs and the heavy shader go; whatever still wore them gets its plain material back */
export function dropPhotos({ scene, pilot, keep = [] }) {
  const U = pilot.U, seen = new Set(); const one = () => { const t = new THREE.DataArrayTexture(new Uint8Array(4), 1, 1, 1); t.needsUpdate = true; return t; };
  scene.traverse((o) => { for (const m of [].concat(o.material || [])) { if (!m?.userData?.uFlat || seen.has(m)) continue; seen.add(m); if (keep.includes(o.name)) { m.userData.uFlat.value = 2; continue; } if (!Object.hasOwn(m, 'customProgramCacheKey')) continue; delete m.onBeforeCompile; delete m.customProgramCacheKey; m.needsUpdate = true; } });
  for (const k of ['uPTA', 'uPDA']) { const rt = U[k].value?.renderTarget; U[k].value?.dispose?.(); rt?.dispose?.(); U[k].value = one(); }
}
