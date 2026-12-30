// The library's real furniture (2026-12-30): six models made in Tripo from words alone (chair, table, wall lamp, stair post, bookcase,
// books), trimmed for the web. They go in after the room has been painted (library-bake.js), because the photographs were lined up
// against the old, plainer shapes. library.js keeps those shapes as the fallback: if a model can't load, its old version simply stays.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const DIR = 'models/library/';
// where each of the fourteen spines sits in paint/library/spines.webp: left, bottom, width, height
const SPINES = [[0.0034, 0.005, 0.0845, 0.9842], [0.0947, 0.005, 0.0698, 0.8933], [0.1714, 0.005, 0.0845, 0.9425], [0.2627, 0.0067, 0.0513, 0.8467], [0.3208, 0.0075, 0.0547, 0.8783], [0.3823, 0.0075, 0.0566, 0.8867], [0.4458, 0.0075, 0.0713, 0.92], [0.5239, 0.01, 0.0586, 0.7775], [0.5894, 0.0108, 0.0703, 0.8467], [0.6665, 0.0108, 0.0791, 0.925], [0.7524, 0.0108, 0.0522, 0.85], [0.8115, 0.0108, 0.0522, 0.7958], [0.8706, 0.0108, 0.0615, 0.8375], [0.939, 0.0108, 0.0576, 0.7708]];
export const loadFurniture = () => { const L = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), out = {};
  const jobs = ['chair', 'table', 'sconce', 'baluster', 'bookcase', 'books'].map((n) => L.loadAsync(DIR + n + '.glb').then((g) => { g.scene.updateMatrixWorld(true); g.scene.traverse((o) => { if (o.isMesh) out[n] = { geo: o.geometry, mat: o.material, m: o.matrixWorld.clone() }; }); }).catch((e) => console.warn('furniture did not load:', n, e)));
  jobs.push(new THREE.TextureLoader().loadAsync('paint/library/spines.webp').then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; out.spines = t; }).catch(() => {}));
  return Promise.all(jobs).then(() => out); };

export function furnish({ scene, F, places, books, env, W, L, small }) {
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3(), done = {};
  const hide = (...names) => scene.traverse((o) => { if (names.includes(o.name)) { o.visible = false; o.userData.gone = true; } });
  // a little of each piece's own colour is always there, as the photographed walls carry their light with them
  const glow = (m, k) => { m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * ${k.toFixed(3)};`); }; m.customProgramCacheKey = () => 'lib-glow-' + k; return m; };
  const set = (name, list, { tint = '#ffffff', k = .12, envK = .55, rough = null, metal = null, cast = true } = {}) => { const f = F[name]; if (!f || !list.length) return false; const mat = f.mat; mat.name = 'library ' + name; Array.isArray(tint) ? mat.color.setRGB(...tint) : mat.color.set(tint); mat.envMap = env || null; mat.envMapIntensity = envK; mat.side = THREE.FrontSide; if (rough != null) mat.roughness = rough; if (metal != null) mat.metalness = metal; glow(mat, k);
    // pieces near each other are drawn together, so whatever is out of view costs nothing
    const zones = new Map(); for (const e of list) { const z = e[2] < -20.4 ? 'n' : e[2] > 20.4 ? 's' : (e[0] > 0 ? 'e' : 'w') + (e[1] > 4.8 ? 'u' : '') + Math.floor((e[2] + 20.4) / 13.7); if (!zones.has(z)) zones.set(z, []); zones.get(z).push(e); }
    for (const [z, a] of zones) { const im = new THREE.InstancedMesh(f.geo, mat, a.length); a.forEach(([x, y, zz, r, sx, sy, sz], i) => im.setMatrixAt(i, m4.compose(P.set(x, y, zz), q.setFromAxisAngle(up, r), S.set(sx, sy, sz)).multiply(f.m))); im.computeBoundingSphere(); im.castShadow = cast; im.receiveShadow = true; im.name = 'library ' + name + ' ' + z; scene.add(im); }
    done[name] = list.length; return true; };
  // [x, y of the middle, z, turn, scale x (front to back), y, z (side to side)]
  if (set('chair', places.chairs.map(([x, z, r, y = 0]) => [x, y + .475, z, r + Math.PI / 2, .9, .95, .9]), { tint: [.8, 1.12, 1.02], k: .16 })) hide('old chairs');
  if (set('table', places.tables.map(([x, y, z, len, wide, turned]) => [x, y + .3925, z, turned ? Math.PI / 2 : 0, wide / .463, .785 / .298, len]), { tint: [1.0, 1.55, 1.42], k: .17, envK: .4 })) hide('old tableW');
  if (set('sconce', places.sconces.map(([x, y, z, s]) => [x, y, z, s > 0 ? Math.PI : 0, .6, .6, .6]), { k: .3, envK: .9, cast: false })) hide('old sconceB', 'old sconceC');
  if (set('baluster', places.balusters.map(([x, y, z, h, r = 0]) => [x, y + h / 2, z, r, .62, h, .62]), { tint: '#8d8884', k: .08, envK: .8 })) hide('old railI');
  if (set('bookcase', places.cases.map(([x, y, z, s]) => [x, y + 2.2, z, s > 0 ? Math.PI : 0, 1.5, 4.4, 4.62]), { tint: '#a8978d', k: .2, envK: .35 })) hide('old caseW', 'old caseD');
  set('books', places.rows.map(([x, y, z, s, len, h]) => [x, y + h / 2, z, s > 0 ? Math.PI : 0, len * 1.15, h / .583, len]), { tint: '#cfc6bd', k: .3, envK: .3 });
  /* every other book on every shelf: one of the fourteen leather spines, its own size and shade */
  if (F.spines && books.length) { hide('old books');
    const g = new THREE.BufferGeometry(), pos = [], nor = [], uv = [], pg = [], idx = []; const face = (v, n, t, k) => { const b = pos.length / 3; v.forEach((c, i) => { pos.push(...c); nor.push(...(Array.isArray(n[0]) ? n[i] : n)); uv.push(...t[i]); pg.push(k); }); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    // the spine is gently rounded: three strips; then the two boards and the page edges on top
    const a = [[-.5, .46], [-.2, .5], [.2, .5], [.5, .46]], nn = [[-.55, 0, .83], [-.16, 0, .98], [.16, 0, .98], [.55, 0, .83]]; for (let i = 0; i < 3; i++) { const [x0, z0] = a[i], [x1, z1] = a[i + 1], u0 = x0 + .5, u1 = x1 + .5; face([[x0, 0, z0], [x1, 0, z1], [x1, 1, z1], [x0, 1, z0]], [nn[i], nn[i + 1], nn[i + 1], nn[i]], [[u0, 0], [u1, 0], [u1, 1], [u0, 1]], 0); }
    face([[-.5, 0, -.5], [-.5, 0, .46], [-.5, 1, .46], [-.5, 1, -.5]], [-1, 0, 0], [[.12, .22], [.2, .22], [.2, .3], [.12, .3]], 0); face([[.5, 0, .46], [.5, 0, -.5], [.5, 1, -.5], [.5, 1, .46]], [1, 0, 0], [[.8, .22], [.88, .22], [.88, .3], [.8, .3]], 0); face([[-.5, 1, .46], [.5, 1, .46], [.5, 1, -.5], [-.5, 1, -.5]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], 1);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('pg', new THREE.Float32BufferAttribute(pg, 1)); g.setIndex(idx);
    const mat = new THREE.MeshLambertMaterial({ name: 'library spines', map: F.spines }); mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 sp; attribute float pg; varying float vPg;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = sp.xy + uv * sp.zw; vPg = pg;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vPg;').replace('#include <map_fragment>', '#include <map_fragment>\nif (vPg > 0.5) diffuseColor.rgb = vec3(0.42, 0.35, 0.25);').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.34;'); };
    const zones = new Map(), e = new THREE.Vector3(); for (const b of books) { e.setFromMatrixPosition(b[0]); const z = e.z < -20.4 ? 'n' + (e.y > 5) : e.z > 20.4 ? 's' + (e.y > 5) : (e.x > 0 ? 'e' : 'w') + (e.y > 5) + Math.floor((e.z + 20.4) / 13.7); if (!zones.has(z)) zones.set(z, []); zones.get(z).push(b); }
    let sd = 5; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647, c = new THREE.Color(); let last = -1;
    for (const [z, a2] of zones) { const h = g.clone(), sp = new Float32Array(a2.length * 4), im = new THREE.InstancedMesh(h, mat, a2.length); a2.forEach(([m], i) => { let k; do k = r() * 14 | 0; while (k === last); last = k; sp.set(SPINES[k], i * 4); im.setMatrixAt(i, m); const v = .62 + r() * .38, w = r() * .08; im.setColorAt(i, c.setRGB(v, v * (1 - w * .5), v * (1 - w))); });
      h.setAttribute('sp', new THREE.InstancedBufferAttribute(sp, 4)); im.computeBoundingSphere(); im.receiveShadow = true; im.name = 'library spines ' + z; scene.add(im); }
    done.spines = books.length; }
  return done;
}
