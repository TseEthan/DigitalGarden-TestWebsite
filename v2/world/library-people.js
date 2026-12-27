// Opt-in cast for the photographic room: twelve people (a librarian at the front desk and eleven readers) plus the
// Reader avatar. Models and textures are local, and the projection pass never touches their materials. Rebuild the
// models with ref/avatar/people/; the errand clips come from ref/avatar/people/life/tools/export_anims.py.
// Behaviour (errands, routes, reservations) is in library-npc-life.js; the front desk and its talk in library-librarian.js.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { loadMe } from './me-model.js';
import { makeLife } from './library-npc-life.js';
import { buildStation, STATION } from './library-librarian.js';

const base = 'models/library-people/';
// Phones (a coarse pointer or a small screen) get the phone textures in m/ (at most 512 px, the visitor's own skin and
// outfit 1024; made by ref/avatar/people/life/tools/phone-tex.py, listed in m/list.json; anything not listed loads the
// original). ?tex=m or ?tex=full forces either set.
const TEXQ = new URLSearchParams(location.search).get('tex');
export const PHONE = TEXQ ? TEXQ === 'm' : matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 600;
const V = THREE.Vector3, Q = THREE.Quaternion, PI = Math.PI;
const { clamp, smoothstep } = THREE.MathUtils;

// Who sits (or stands) where. desk: one of library.js's three occupied chairs (it keeps their collision); chair: another
// desk chair (x, z of the chair, facing = the way they face, exit = the way they face to get up: a quarter turn on the
// seat toward the table's middle, clear of its legs); arm: a leather armchair (library-npc-life.js ROOM.ARM); stand: reading at a shelf.
// pace, wait and hold: their own reading speed and how they look up at a passer-by.
// the leather armchairs (library.js armchair()): x, z, turn
const ARM = [[-5.15, -1.95, PI / 2 - .35], [-5.15, -.65, PI / 2 + .1], [-5.15, .7, PI / 2 - .1], [-5.15, 2, PI / 2 - .4], [-6.6, -5, PI * .75], [-6.6, 5, PI * .3]];
// loading order: the people seen first from the opening view come in first
const ORDER = { tom: 0, priya: 0, margaret: 1, arthur: 1, mei: 2, omar: 2, grace: 3, kenji: 3, rosa: 4, ellis: 4, samuel: 5, lena: 5 };
const CAST = [
  { id: 'margaret', role: 'librarian', still: true, pace: .9, wait: .12, hold: 2.2 },
  // none of the cast sits at the three lit essay tables (library.js SPOTS 0-2: x 3.1 z 10, x -3.1 z 4.6, x 3.1 z -.8)
  { id: 'mei', chair: [1.98, -7.3, PI / 2, 0], pace: 1.03, phase: 1.4, wait: .15, hold: 1.45 },
  { id: 'arthur', chair: [-1.98, .3, -PI / 2, PI], pace: .81, phase: 3.1, wait: .38, hold: 1.85 },
  { id: 'ellis', chair: [1.98, -12.7, PI / 2, 0], pace: .94, phase: .1, wait: .24, hold: 1.12 },
  { id: 'tom', chair: [-1.98, 8.9, -PI / 2, 0], pace: .9, phase: 2.2, wait: .3, hold: 1.5 },
  { id: 'priya', chair: [1.98, 5.7, PI / 2, PI], pace: 1.06, phase: .7, wait: .2, hold: 1.3 },
  { id: 'kenji', chair: [-1.98, -5.1, -PI / 2, PI], pace: .97, phase: 3.6, wait: .26, hold: 1.6 },
  { id: 'grace', arm: 5, pace: .88, phase: 1.9, wait: .22, hold: 1.4 },
  { id: 'samuel', arm: 0, pace: .85, phase: 2.8, wait: .33, hold: 1.7 },
  { id: 'rosa', stand: [7.2, 4.35, -PI / 2], pace: 1, phase: 0, wait: .2, hold: 1.3 },
  { id: 'lena', stand: [7.56, -8.5, -PI / 2], level: 1, pace: 1, phase: 0, wait: .2, hold: 1.3 },
  { id: 'omar', stand: [7.56, 8.5, -PI / 2], level: 1, pace: 1, phase: 0, wait: .2, hold: 1.3 },
];

// Keep the page edges and skin below the bloom threshold in direct sun.
// Scale by a common factor to retain the hue of the window and fire light.
function softenHighlights(shader) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
    float peak = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
    float excess = max(peak - .16, 0.);
    outgoingLight *= (min(peak, .16) + excess / (1. + 1.36 * excess)) / max(peak, .00001);
    #include <opaque_fragment>
  `);
}

// The beam's defeat (rowan-combat.js): each person's materials share one uniform, dis.value 0..1. Above 0, fragments go
// in a fixed pattern on the body (bind-pose cells about 2.6 cm), with a warm rim at the edge of what remains.
function dissolve(shader, dis, disK) {
  shader.uniforms.uDis = dis; shader.uniforms.uDisK = disK; /* uDisK: metres per position unit (the phone cast's quantized meshes carry it as the node scale) */
  shader.vertexShader = 'uniform float uDisK;\nvarying vec3 vDisP;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vDisP = position * uDisK;');
  shader.fragmentShader = 'uniform float uDis;\nvarying vec3 vDisP;\n' + shader.fragmentShader
    .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
    float dE = 0.;
    if (uDis > 0.) { float dN = fract(sin(dot(floor(vDisP * 38.), vec3(12.9898, 78.233, 37.719))) * 43758.5453); if (dN < uDis) discard; dE = 1. - smoothstep(0., .12, dN - uDis); }`)
    .replace('#include <opaque_fragment>', `outgoingLight += dE * vec3(1., .62, .25) * 1.4;
    #include <opaque_fragment>`);
}

async function materials() {
  const [res, small] = await Promise.all([fetch(base + 'materials.json'), PHONE ? fetch(base + 'm/list.json').then((r) => (r.ok ? r.json() : [])).catch(() => []) : []]);
  if (!res.ok) throw new Error('Missing cast materials');
  const table = await res.json(), cache = new Map(), loader = new THREE.TextureLoader(), M = new Set(small);
  function texture(key, file) {
    if (!cache.has(file)) cache.set(file, loader.loadAsync(base + (M.has(file) ? 'm/' : '') + file).then(tex => {
      tex.flipY = false;
      if (key === 'map') tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      return tex;
    }));
    return cache.get(file);
  }
  return async name => {
    const dis = { value: 0 }, disK = { value: 1 };
    const mats = { Book: new THREE.MeshStandardMaterial({ roughness: .82, vertexColors: true }) };
    await Promise.all(Object.entries(table[name] || {}).map(async ([part, files]) => {
      if (typeof files !== 'object' || files === null) return;
      const props = {};
      await Promise.all(Object.entries(files).map(async ([k, file]) => { if (typeof file === 'string' && /\.(webp|png|jpe?g)$/.test(file)) props[k] = await texture(k, file); }));
      const cards = ['Hair', 'Brows', 'Lashes'].includes(part);
      if (cards) Object.assign(props, { alphaTest: part === 'Hair' ? .29 : .08, alphaToCoverage: true });
      if (part === 'Hair' && name === 'arthur') Object.assign(props, { emissive: 0x312c26, emissiveIntensity: .47, color: 0xffefd8 });
      if (part === 'Brows' || part === 'Lashes') Object.assign(props, { transparent: true, depthWrite: false, alphaToCoverage: false, opacity: part === 'Brows' ? .73 : .62 });
      if (part === 'Outfit' || cards) props.side = THREE.DoubleSide;
      if (props.aoMap) props.aoMapIntensity = .68;
      if (props.normalMap) props.normalScale = new THREE.Vector2(.64, .64);
      props.roughness = ({ Eyes: .22, Body: .63, Hair: .59, Shoes: .47 })[part] ?? .87;
      mats[part] = new THREE.MeshStandardMaterial(props);
    }));
    const dress = root => root.traverse(o => {
      if (!o.isMesh || !mats[o.name]) return;
      o.material = mats[o.name];
      if (Math.abs(o.scale.x - 1) > 1e-6) disK.value = o.scale.x;
      o.material.onBeforeCompile = (sh) => { softenHighlights(sh); dissolve(sh, dis, disK); };
      if (o.name === 'Book') o.material.vertexColors = !!o.geometry.attributes.color;
      o.receiveShadow = true;
      o.frustumCulled = false;
    });
    dress.dis = dis;
    return dress;
  };
}

// me-model.js loads one GLB per person. The seated readers' GLBs carry only their reading loop, so their errand clips
// (idle, walk, sit_down, stand_up, from the same retarget run) are added from anims/<name>.meshopt.glb as they load.
const EXTRA = new Map(), UNUSED = ['run', 'stairs_up', 'stairs_down', 'stairs_up_s', 'stairs_down_s'];
let patched = false;
function addClipsOnLoad(url, animUrl, loader) {
  if (!patched) {
    patched = true; const orig = GLTFLoader.prototype.loadAsync;
    GLTFLoader.prototype.loadAsync = function (u, ...rest) {
      const extra = EXTRA.get(u), main = orig.call(this, u, ...rest); if (!extra) return main;
      EXTRA.delete(u);
      return Promise.all([main, extra]).then(([g, clips]) => { for (const c of clips) if (!g.animations.some((a) => a.name === c.name)) g.animations.push(c);
        for (const n of UNUSED) if (!g.animations.some((a) => a.name === n)) g.animations.push(new THREE.AnimationClip(n, 1, [])); // run and stairs: never used by the cast (empty, so me-model.js has its full set)
        return g; });
    };
  }
  EXTRA.set(url, loader.loadAsync(animUrl).then((a) => a.animations));
}

// Rotate eyes in bind space around the two eyeball centres. The small mesh
// stays skinned to the head. Each update starts from the unmodified vertices.
function gaze(root) {
  const mesh = root.getObjectByName('Eyes'); if (!mesh) return () => {};
  const geom = mesh.geometry, attr = geom.attributes.position, rest = attr.clone(), v = new V();
  const boxes = [new THREE.Box3(), new THREE.Box3()];
  for (let i = 0; i < rest.count; i++) { v.fromBufferAttribute(rest, i); boxes[+(v.x > 0)].expandByPoint(v); }
  const centres = boxes.map(b => b.getCenter(new V()));
  const euler = new THREE.Euler(0, 0, 0, 'YXZ'), turn = new Q();
  let lastX, lastY;
  return (pitch, yaw) => {
    if (Math.abs(lastX - pitch) < 1e-4 && Math.abs(lastY - yaw) < 1e-4) return;
    lastX = pitch; lastY = yaw;
    turn.setFromEuler(euler.set(-pitch, yaw, 0));
    for (let i = 0; i < rest.count; i++) {
      v.fromBufferAttribute(rest, i);
      const c = centres[+(v.x > 0)];
      v.sub(c).applyQuaternion(turn).add(c);
      attr.setXYZ(i, v.x, v.y, v.z);
    }
    attr.needsUpdate = true;
  };
}

// Brief asymmetrical lid motion with different intervals for each person.
function lids(root, phase) {
  const parts = ['Body', 'Lashes'].map(name => root.getObjectByName(name))
    .filter(o => o?.morphTargetDictionary?.Blink !== undefined);
  let next = 2.7 + phase, cycle = 0;
  return (dt, rest = 0) => {
    next -= dt;
    if (next < -.22) next = 2.7 + 1.3 * (1 + Math.sin(++cycle * 2.39 + phase));
    const w = smoothstep(-next, 0, .067) * (1 - smoothstep(-next, .078, .21));
    for (const o of parts) o.morphTargetInfluences[o.morphTargetDictionary.Blink] = rest + (.96 - rest) * w;
  };
}

// A seated reader looks up at a passing visitor: eyes first, then the head; back to the page even if the visitor stops.
// (The original seated behaviour, now on any seat and any heading; `force` holds the look, for the librarian's talk.)
function glance(person, cfg, reduce) {
  const root = person.body, neck = root.getObjectByName('neck_01'), head = root.getObjectByName('head');
  const eyes = gaze(root), blink = lids(root, cfg.phase || cfg.pace || .5);
  const bindHead = person.headRest ? person.headRest.clone() : head.getWorldQuaternion(new Q()); // level and straight ahead, not the reading pose's bowed head
  const frame = new THREE.Matrix4(), up = new V(0, 1, 0), origin = new V();
  const delta = new Q(), parent = new Q(), identity = new Q(), target = new V(), eye = new V();
  const { wait = .2, hold = 1.4 } = cfg;
  let since = Infinity, armed = true, strength = 0, turns = 0, yaw = 0, pitch = 0, prev = null, moving = false;
  function aim(bone, fraction) {
    frame.lookAt(target, origin, up);
    delta.setFromRotationMatrix(frame).multiply(bindHead)
      .multiply(head.getWorldQuaternion(parent).invert()).slerp(identity, 1 - fraction);
    bone.parent.getWorldQuaternion(parent);
    delta.multiply(parent).premultiply(parent.invert());
    bone.quaternion.premultiply(delta).normalize();
  }
  // st.want / st.force: hold the look (the librarian's talk); st.target: a world point to look at instead of the
  // visitor (a head position, or a desk when she points the way); st.attend: in conversation (intermittent eye contact)
  const st = { force: 0, want: 0, attend: false, target: new V(), targetAt: -1, down: 0, nextDown: 4 };
  const tpos = new V();
  person.onPose = (dt, pos) => {
    if (st.attend) { // in conversation: eyes on the visitor, now and then a short glance down at her book, then back
      st.nextDown -= dt; if (st.nextDown <= 0) { st.down = .7 + Math.random() * .6; st.nextDown = 4 + Math.random() * 4 + st.down; }
      st.down = Math.max(0, st.down - dt); st.want = st.down > 0 ? 0 : 1;
    }
    if (st.targetAt > 0 && (st.attend || st.want) && performance.now() - st.targetAt < 600) { tpos.set(st.target.x, st.target.y - 1.62 + person.y0, st.target.z); pos = tpos; }
    blink(reduce ? 0 : dt, .10 * (1 - (st.eyes || 0)));
    const seated = person.sit && !person.sit.out && person.sit.k >= 1;
    if (!pos || (!seated && !st.force && !st.want)) { eyes(-.05, 0); strength = 0; since = Infinity; return; }
    if (!st.want && st.force <= 0 && strength <= 0 && Math.hypot(pos.x - person.pos.x, pos.z - person.pos.z) > 6.5) { armed = true; prev = null; return; } // nobody near: nothing to look at
    if (!prev) prev = pos.clone();
    const change = prev.distanceTo(pos); moving = change > .04 * dt && change < .4; prev.copy(pos);
    since += dt;
    const fx = -Math.sin(person.h), fz = -Math.cos(person.h);
    { const hd = person.actor.holder, f = hd.matrixWorldAutoUpdate; hd.matrixWorldAutoUpdate = true; hd.updateMatrixWorld(true); hd.matrixWorldAutoUpdate = f; } // fresh even off screen
    head.getWorldPosition(eye); eye.y += .095; eye.x += fx * .078; eye.z += fz * .078;
    const dx = pos.x - eye.x, dz = pos.z - eye.z, dist = Math.hypot(dx, dz);
    const bearing = Math.atan2(fz * dx - fx * dz, fx * dx + fz * dz);
    const sameFloor = Math.abs(pos.y - person.y0) < .35, inView = sameFloor && Math.abs(bearing) < 1.12 && dist < 5.4;
    if ((!sameFloor || dist > 5.6) && since > hold + 2) armed = true;
    // not every time: each reader looks up at a passing visitor with their own likelihood (the librarian always)
    if (armed && moving && inView && dist < 4.85) { armed = false; if (cfg.role === 'librarian' || Math.random() < (person.ack ?? 1) * 1.2) { since = 0; turns++; } }
    const elapsed = since - wait;
    if (!inView && elapsed < hold) { if (elapsed < -.105) since = Infinity; else if (elapsed >= .44) since = hold + wait; }
    const ramp = (lead, duration) => smoothstep(elapsed + lead, 0, duration) * (1 - smoothstep(elapsed + lead, hold, hold + .56));
    st.force = Math.max(0, Math.min(1, st.force + (st.want ? dt : -dt) * 2.2));
    strength = Math.max(ramp(0, .44), st.force);
    const eyeAmount = Math.max(ramp(.105, .20), st.force); st.eyes = eyeAmount;
    if (inView || st.force) { yaw = clamp(bearing, -.91, .91); pitch = clamp(Math.atan2(1.62 + (pos.y - person.y0) - eye.y, dist), st.force ? -.45 : .01, st.force ? .55 : .32); }
    if (strength > 0) {
      const facing = Math.atan2(fx, fz);
      target.set(Math.sin(facing + yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(facing + yaw) * Math.cos(pitch));
      aim(neck, .36 * strength); aim(head, .92 * strength);
    }
    eyes(-.235 * (1 - eyeAmount) + .18 * (eyeAmount - strength) + .044 * strength, yaw * clamp(eyeAmount - strength + .05 * strength, -.15, .28));
  };
  return { st, status: () => ({ turns, strength: +strength.toFixed(3), armed, eye: eye.toArray().map(n => +n.toFixed(2)) }) };
}

export async function loadPeople({ desks, reduce, blob, room = {}, camera = null }) {
  const group = new THREE.Group();
  group.name = 'Library people';
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const url = name => base + name + '.meshopt.glb';
  /* phones: the simplified cast (A2: gltfpack -si 0.5, same skeleton, morphs and clips) for the readers listed in m/geo.json */
  const geo = PHONE ? fetch(base + 'm/geo.json').then((r) => (r.ok ? r.json() : [])).then((a) => new Set(a)).catch(() => new Set()) : Promise.resolve(new Set());
  const style = materials();
  const station = buildStation(group);
  const playerTask = Promise.all([loadMe(group, { url: url('julian'), meta: base + 'julian.json', motion: 2 }), style.then(make => make('julian'))])
    .then(([player, dress]) => { dress(player.holder); player.dis = dress.dis; player.holder.name = 'julian'; return player; });
  const loadOne = async (cfg) => {
    const G = await geo, u = G.has(cfg.id + '.meshopt.glb') ? base + 'm/' + cfg.id + '.meshopt.glb' : url(cfg.id);
    addClipsOnLoad(u, base + 'anims/' + cfg.id + '.meshopt.glb', loader);
    const [actor, dress] = await Promise.all([loadMe(group, { url: u, meta: base + 'anims/' + cfg.id + '.json', motion: 2 }), style.then(make => make(cfg.id))]);
    dress(actor.holder); actor.dis = dress.dis; actor.holder.name = cfg.id;
    return actor;
  };
  const player = await playerTask;
  const life = makeLife({ scene: group, people: [], room, reduce, camera });
  const people = [];
  const join = (cfg, actor) => {
    const c = { ...cfg };
    const seatAt = (x, z, facing, exit = facing) => ({ px: x + Math.sin(facing) * .035, pz: z + Math.cos(facing) * .035, h: facing + PI, he: exit + PI, drop: 0 });
    if (cfg.role === 'librarian') c.seat = Object.assign(seatAt(STATION.seat.x, STATION.seat.z, STATION.seat.facing), { drop: -.12 });
    else if (cfg.desk != null) { const d = desks[cfg.desk]; if (!d) return; c.seat = seatAt(d.x, d.z, d.facing, cfg.exit ?? d.facing); }
    else if (cfg.chair) c.seat = seatAt(...cfg.chair);
    else if (cfg.arm != null) { const [x, z, r] = ARM[cfg.arm]; c.seat = { px: x - Math.sin(r) * .07, pz: z - Math.cos(r) * .07, h: r, he: r, drop: .065, key: 'arm' + cfg.arm }; }
    else if (cfg.stand) c.stand = { x: cfg.stand[0], z: cfg.stand[1], h: cfg.stand[2] };
    const p = life.add(c, actor); p.y0 = c.level ? 5.2 : 0; p.pos.y = p.y0;
    if (c.seat && c.seat.key) life.reserve(c.seat.key, p);
    for (let t = cfg.phase || 0; t > 0; t -= .25) actor.update(Math.min(.25, t), { speed: 0, sit: p.sit, look: 0 }, p.place); // their own point in the reading loop
    p.glance = glance(p, cfg, reduce);
    // a soft contact shadow under the seat and one under the feet; they follow the person
    p.shadows = [0, 1].map((k) => { const s = blob.clone(); s.material = blob.material.clone(); s.material.opacity = .62; s.visible = true; s.scale.setScalar(k ? .81 : 1.08); s.renderOrder = 1; group.add(s); return s; });
    people.push(p);
    if (cfg.role === 'librarian') {
      // her chair is a tall counter chair: the hips sit .12 m higher than a desk chair's and the feet rest on its
      // footrest, so her face is clear of the counter
      p.footrest = .1;
      const st = p.glance.st;
      // for the desk and dialogue code (library-librarian.js): attend(on) while talking; lookAt(v3) each frame with the
      // visitor's head (or a desk to point the way). After attend(false) she goes back to her book.
      life.librarian = {
        person: p,
        attend(on) { on = !!on; if (on === st.attend) return; st.attend = on; p.attending = on; st.want = on ? 1 : 0; st.down = 0; st.nextDown = 3.5 + Math.random() * 2; },
        lookAt(v) { if (!v) return; st.target.set(v.x, v.y, v.z); st.targetAt = performance.now(); },
        status: () => ({ attend: st.attend, force: +st.force.toFixed(2), down: st.down > 0 }),
      };
      if (station.attach) station.attach(p);
    }
  };
  // The room is usable as soon as the Reader is in. The cast waits until the play layer and the projected room are up,
  // then comes in one person at a time on idle time: parse, upload the textures, compile the shaders (in parallel where
  // the GPU driver allows), then show. Nothing in play's ready path waits on any of this.
  const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
  // while the loading cover is up there is nothing on screen to keep smooth, so don't wait for idle time (2026-12-27)
  const idle = () => new Promise((res) => (window.__veilOpen ? setTimeout(res, 0) : window.requestIdleCallback ? requestIdleCallback(() => res(), { timeout: 400 }) : setTimeout(res, 50)));
  const warm = async (holder) => {
    const R = window.__lib?.renderer, S = window.__lib?.scene, cam = window.__play?.ctx?.camera || camera; if (!R) return;
    const tex = new Set(); holder.traverse((o) => { if (!o.material) return; for (const k of ['map', 'normalMap', 'aoMap', 'roughnessMap', 'alphaMap']) if (o.material[k]) tex.add(o.material[k]); });
    let n = 0; for (const t of tex) { R.initTexture(t); if (++n % 4 === 0) await idle(); }
    if (R.compileAsync && S && cam) { holder.visible = true; try { await R.compileAsync(holder, cam, S); } catch (e) { /* compiled on first draw instead */ } }
  };
  // Order: whoever is nearest the visitor and in front of the camera comes next (the librarian a little ahead, since she
  // talks; the other floor counts as 8 m further), chosen afresh each time, as the visitor may have walked on. The next
  // person's files are fetched while the last one is being uploaded and compiled. On a phone the cast also waits for the
  // projected room (up to 30 s after play is ready), so the room's own images get the bandwidth first.
  const placeOf = (c) => c.role === 'librarian' ? [STATION.seat.x, STATION.seat.z] : c.chair ? c.chair : c.arm != null ? ARM[c.arm] : c.stand ? c.stand : c.desk != null && desks[c.desk] ? [desks[c.desk].x, desks[c.desk].z] : [0, 0];
  const left = CAST.slice(), fwd = new V(), loadLog = [];
  const pick = () => {
    const L = window.__lib, v = L?.pos, cam = window.__play?.ctx?.camera || camera, up = v && v.y > 2.5 ? 1 : 0; if (cam) cam.getWorldDirection(fwd);
    let bi = 0, bs = Infinity;
    left.forEach((c, i) => { const [x, z] = placeOf(c); let s = (ORDER[c.id] ?? 9) * .01;
      if (v) { const dx = x - v.x, dz = z - v.z, d = Math.hypot(dx, dz); s += d + ((c.level || 0) !== up ? 8 : 0) + (cam && d > .5 && (dx * fwd.x + dz * fwd.z) / d < 0 ? 4 : 0); } else s += (ORDER[c.id] ?? 9) * 4;
      if (c.role === 'librarian') s -= 3; if (s < bs) { bs = s; bi = i; } });
    return left.splice(bi, 1)[0];
  };
  const start = (cfg) => ({ cfg, task: loadOne(cfg) });
  const ready = (async () => {
    /* 2026-12-27: everyone's files are fetched at once while the loading cover is up (one at a time took until ~10 s, so
       readers popped into chairs after the reveal); the cover now waits for this. Each is still uploaded and compiled in turn. */
    const queue = []; while (left.length) queue.push(start(pick()));
    const t0 = performance.now(); while (!window.__play?.ix && performance.now() - t0 < 60000) await sleep(100);
    for (const next of queue) {
      const { cfg, task } = next; await idle();
      let actor = null; try { actor = await task; } catch (e) { console.warn('Library cast member unavailable', e); }
      if (!actor) continue;
      actor.holder.visible = false; await warm(actor.holder); actor.holder.visible = false;
      join(cfg, actor); loadLog.push([cfg.id, Math.round(performance.now())]);
    }
  })();
  const pelvisW = new V();
  let started = false;
  window.__npc = life; life.loadLog = loadLog; life.phone = PHONE;
  // the beam struck near here: everyone within r (on any floor, in sight of it) looks over for 1.2-2 s
  life.startle = (pt, r = 9, except = null) => { const now = performance.now(); for (const p of people) { if (p === except || p.down || p.attending || !p.glance) continue;
    if (Math.hypot(p.pos.x - pt.x, p.pos.z - pt.z) > r) continue; p.startle = { pt: pt.clone(), until: now + 1200 + Math.random() * 800 + Math.random() * 300 }; } };
  return {
    group, player, life, station, people, ready,
    // standing and walking people, as [x, z, r, level] circles for the visitor's collision
    obstacles: life.obstacles,
    status: () => people.map((p) => Object.assign({ name: p.id }, p.glance.status())),
    update(dt, pos, free) {
      if (!life.camera) life.camera = camera || window.__play?.ctx?.camera || null;
      life.update(started ? dt : 0, pos);
      started = true;
      for (const p of people) {
        p.actor.holder.visible = !p.culled && (!p.down || !!p.showDown);
        p.pelvis.getWorldPosition(pelvisW); const y = p.y0 + .017;
        p.shadows[0].position.set(pelvisW.x, y, pelvisW.z); p.shadows[1].position.set(p.pos.x, y + .001, p.pos.z);
        p.shadows[0].visible = p.shadows[1].visible = !p.culled && !p.down;
      }
      // seated readers sometimes look up at someone walking past (about a third of the time, not the librarian in a
      // conversation), briefly, then back to the book
      // standing or walking, giving way to the visitor: a brief look at them now and then (life sets ackUntil), never a stare
      // something happened at a point (the beam): a look there for a moment, seated or standing, then back
      const nowT = performance.now();
      for (const p of people) { if (!p.startle || !p.glance || p.down || p.attending) continue; const st = p.glance.st;
        if (nowT < p.startle.until) { st.target.copy(p.startle.pt); st.targetAt = nowT; st.want = 1; } else { st.want = 0; p.startle = null; p.peekCool = nowT + 4000; } }
      if (!reduce) for (const p of people) { if (p.sit || !p.glance || p.startle) continue; const st = p.glance.st, on = (p.ackUntil || 0) > life.t;
        if (on) { st.want = 1; p.acking = true; } else if (p.acking) { st.want = 0; p.acking = false; } }
      if (!reduce) for (const p of people) { if (!p.sit || p.attending || !p.glance || p.startle) continue; const st = p.glance.st;
        if (p.peek) { const w = p.peek.who; if (performance.now() < p.peek.until && !w.seat) { w.head.getWorldPosition(st.target); st.targetAt = performance.now(); } else { st.want = 0; p.peek = null; p.peekCool = performance.now() + 8000; } continue; }
        if (performance.now() < (p.peekCool || 0)) continue;
        for (const w of people) { if (w === p || w.seat || w.v < .3 || w.level !== p.level) continue; const d = Math.hypot(w.pos.x - p.pos.x, w.pos.z - p.pos.z);
          if (d < 3 && d > 1) { if (Math.random() < .2 + (p.ack || .5) * .3) { p.peek = { who: w, until: performance.now() + 900 + Math.random() * 900 }; st.want = 1; } else p.peekCool = performance.now() + 6000; break; } } }
      if (station.update) station.update(dt, pos, free);
    },
  };
}
