// A walkable, code-drawn reading room. Inspired by a real library's architecture; every model and texture here is original.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { addInk } from './ess-ink.js';
import { ESSAYS } from './essays.js';
import { makeEthan, REST } from './ess-ethan.js';
import { makeReader } from './library-reader.js';
import { makeFlight } from './library-flight.js';
import { makeOwl } from './library-owl.js';
import { makeSound } from './ess-sound.js';
const REAL = /[?&]look=real\b/.test(location.search); /* the hyper-real look (2026-12-22): photographs wrapped onto the room the same way the painted look wraps its paintings; no avatar */
const PLAY = REAL && /[?&]play=1\b/.test(location.search); /* the living library (2026-12-22): first person, interactions, reading state; modules in play/ */
const PAINT = REAL || /[?&]look=paint\b/.test(location.search);
const PILOT = REAL ? 'a' : PAINT ? ((location.search.match(/[?&]pilot=(\w+)/) || [])[1] || '') : ''; // look pilot: a = painted views wrapped onto the room, b = painterly shading only
const MEV = PAINT ? ((location.search.match(/[?&]me=(\w+)/) || [])[1] || '') : ''; // me=v2: the re-rigged avatar (arms-down rest, smooth 24 fps), before its paint; me=v3: the rebuild from the reference sheets, unpainted; me=v4: b9 (approved face/hair b8, hand-built shirt and sneakers), unpainted; me=pilot: v4 with the feasibility pilot's painted textures and painterly light (paint/me-pilot); me=lp: cp13 Experiment A, the low-poly hand-textured head on the v4 body (ref/avatar/cp13/model)
const PLATE = PAINT && /[?&]plate\b/.test(location.search); // clean views for the painter: no people, no outlines // the painted look, in progress: a rigged 3D Ethan instead of the toy figure
// Optional fully rigged cast for the photographic room and its play mode.
const PEOPLE = REAL && !PLATE && (PLAY || new URLSearchParams(location.search).get('people') === '1'); /* Rowan lives in the people module's player slot */
const PLAIN = PEOPLE; /* 2026-12-25: with Rowan, one plain chase camera everywhere: no still shots on the stairs, no balcony or door cameras, no swinging round walls */
let cast = null;
// Explicit previews take precedence over the saved character preference.
const requestedAvatar = new URLSearchParams(location.search).get('me'), avatar = requestedAvatar === 'ethan' ? 'rowan' : requestedAvatar;
const CHOICE = !PLATE && (!REAL || PLAY) && (!avatar || avatar === 'owl' || avatar === 'reader' || avatar === 'rowan' || (PLAY && avatar === 'first'));
let savedCharacter;
try { savedCharacter = localStorage.getItem('essays.character'); } catch {}
let playSaved = null; if (PLAY) try { playSaved = localStorage.getItem('essays.play.character'); } catch {}
const pickC = CHOICE ? 'rowan' : PLAY ? (avatar || playSaved || 'first') : (avatar || savedCharacter); /* Rowan is the only character; saved 'reader' / 'owl' / 'first' mean him */
let OWL = CHOICE && pickC === 'owl', FP = PLAY && pickC === 'first', ROWAN = CHOICE && pickC === 'rowan', P = null; /* ROWAN: walks like the reader until the Rowan module takes over (listen for 'character:switched') */
const curC = () => FP ? 'first' : OWL ? 'owl' : ROWAN ? 'rowan' : 'reader'; /* FP: first person (play only); P: the play layer once loaded */
const STYL = PAINT && MEV === 'stylized'; const STYL_L = STYL && /[?&]light=1/.test(location.search); /* cp15: light=1 -> B with the shirt and shoes simplified (cp14 settings), its unused embedded textures dropped, 1024 px paint */ // cp15 Candidate B: the approved 3B/4A paintings transferred onto the v4 model, kept out of the painterly filter, walking with the authored footstep gait (ref/avatar/cp15)
const MV = PEOPLE && !CHOICE ? 2 : CHOICE ? 1 : STYL ? 3 : +((location.search.match(/[?&]mv=(\d)/) || [])[1] || 1); // mv=2: the cp13 motion prototype (natural speed, eased starts/stops, arc turns, foot locking, pose every frame)
const SPD = CHOICE ? { walk: 1.38, shift: 2.05, dash: 2.77, far: 1.89, stair: .93 } : STYL ? { walk: .95, shift: 1.35, dash: 1.6, far: 1.05, stair: .62 } : PAINT && MV >= 2 ? { walk: 1.2, shift: 2.2, dash: 5, far: 1.4, stair: .62 } : PAINT ? { walk: 1.6, shift: 3, dash: 5, far: 3, stair: .62 } : { walk: 3.3, shift: 5.6, dash: 8.5, far: 5.2, stair: 1.35 }; // a real-sized person walks slower than the toy
let ACC = [3.2, 6], HOLD = false; const FRAME_HOOKS = []; /* rowan-mode.js: accel/decel rates (1/s), HOLD = library movement+camera suspended (transform, flight), per-frame hooks */

const $ = (id) => document.getElementById(id), reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
let seed = 7; const rnd = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647; };
const PI = Math.PI, W = 8.5, L = 20; // half width and half length of the room, in metres

/* ---------- essays find their desks: one spot per table, filled in this order ---------- */
const ROWS = [10, 4.6, -.8, -6.2, -11.6], TX = 3.1;
const SPOTS = [[1, 0], [-1, 1], [1, 2], [-1, 3], [1, 4], [-1, 0], [1, 1], [-1, 2], [1, 3], [-1, 4]].map(([s, r], i) => ({ s, x: s * TX, z: ROWS[r], essay: ESSAYS[i] }));
for (const o of SPOTS) { o.book = new THREE.Vector3(o.x - o.s * .42, .95, o.z); o.stand = new THREE.Vector3(o.x - o.s * 1.2, 0, o.z); }

/* ---------- renderer ---------- */
const renderer = new THREE.WebGLRenderer({ canvas: $('room'), antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
let finial = null; // the brass ball on top of the spiral stair's pole: it shrinks away when the camera passes right by it
const scene = new THREE.Scene(); scene.background = new THREE.Color('#2a1a12'); scene.fog = new THREE.Fog('#7a543a', 26, 78);
const camera = new THREE.PerspectiveCamera(58, 1, .1, 120);

/* ---------- drawn textures ---------- */
const tex = (w, h, draw, repeat = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
const g255 = (v) => `rgb(${v | 0},${v | 0},${v | 0})`;
const stoneT = tex(1024, 1024, (x, w, h) => { x.fillStyle = '#a98f74'; x.fillRect(0, 0, w, h); const rows = 8, rh = h / rows; for (let r = 0; r < rows; r++) { let u = r % 2 ? -70 : 0; const first = u; while (u < w + first) { const bw = 150 + rnd() * 110, end = u + bw > w + first - 60 ? w + first : u + bw; const v = 222 + rnd() * 33; for (const o of [0, w]) { x.fillStyle = `rgb(${v | 0},${v - 5 - rnd() * 6 | 0},${v - 14 | 0})`; x.fillRect(u + 3 + o, r * rh + 3, end - u - 6, rh - 6); x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(u + 3 + o, r * rh + 3, end - u - 6, 5); } u = end; } } for (let i = 0; i < 5000; i++) { x.fillStyle = `rgba(90,60,40,${rnd() * .07})`; x.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 5, 2 + rnd() * 4); } });
const brickT = tex(512, 512, (x, w, h) => { x.fillStyle = '#8d7a70'; x.fillRect(0, 0, w, h); const rh = h / 16, bw = w / 8; for (let r = 0; r < 16; r++) for (let i = -1; i < 9; i++) { const v = 190 + ((i + 8) % 8 * 37 + r * 53) % 65; x.fillStyle = g255(v); x.fillRect(i * bw + (r % 2 ? bw / 2 : 0) + 1.5, r * rh + 1.5, bw - 3, rh - 3); } });
const woodT = tex(256, 256, (x, w, h) => { x.fillStyle = '#e6e6e6'; x.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(40,20,10,${rnd() * .16})`; x.fillRect(0, rnd() * h, w, 1 + rnd() * 3); } });
const floorT = tex(512, 512, (x, w) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.fillStyle = g255(((i + j) % 2 ? 236 : 205) + rnd() * 12); x.fillRect(i * w / 4, j * w / 4, w / 4, w / 4); x.strokeStyle = 'rgba(40,40,40,.4)'; x.lineWidth = 2; x.strokeRect(i * w / 4, j * w / 4, w / 4, w / 4); } });
const booksT = tex(1024, 256, (x, w, h) => { x.fillStyle = '#1d110c'; x.fillRect(0, 0, w, h); const pal = ['#7d3327', '#4e5b3e', '#2f4753', '#a8793c', '#6a4330', '#b59a6c', '#3c2a35', '#8a4a2c', '#59655f']; let u = 0; while (u < w) { const b = 12 + rnd() * 20, hh = h * (.62 + rnd() * .26); if (rnd() < .05) { u += 18; continue; } x.fillStyle = pal[rnd() * pal.length | 0]; x.fillRect(u, h - hh, b - 1.5, hh); x.fillStyle = 'rgba(255,220,150,.5)'; x.fillRect(u + 2, h - hh + 18, b - 6, 3); x.fillRect(u + 2, h - 34, b - 6, 3); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(u + b - 5, h - hh, 4, hh); u += b; } });
// leaded glass: a radial leaf pattern for round heads, diamonds for tall panes
const lead = (x, w, h, round) => { x.strokeStyle = '#3a2a22'; x.lineWidth = round ? 7 : 5; x.beginPath(); if (round) { for (let i = 0; i <= 8; i++) { const a = PI + i / 8 * PI; x.moveTo(w / 2, h); x.lineTo(w / 2 + Math.cos(a) * w, h + Math.sin(a) * w); } for (const r of [.2, .34]) { x.moveTo(w / 2 + w * r, h); x.arc(w / 2, h, w * r, 0, PI, true); } } else { for (let i = -6; i < 12; i++) { x.moveTo(i * w / 5, 0); x.lineTo(i * w / 5 + h * .6, h); x.moveTo(i * w / 5, 0); x.lineTo(i * w / 5 - h * .6, h); } } x.stroke(); x.lineWidth = round ? 22 : 18; x.strokeRect(0, 0, w, h); };
const dayRound = tex(512, 256, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#fff8e6'); g.addColorStop(1, '#ffdca0'); x.fillStyle = g; x.fillRect(0, 0, w, h); lead(x, w, h, true); }, false);
const dayTall = tex(192, 320, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#f2f6f2'); g.addColorStop(1, '#ffe9bd'); x.fillStyle = g; x.fillRect(0, 0, w, h); lead(x, w, h, false); }, false);
const stained = tex(512, 256, (x, w, h) => { const pal = ['#31607a', '#477f86', '#c9973f', '#7d3d3a', '#54794f', '#2c4763', '#d8b968']; for (let i = 0; i < 8; i++) for (const [k, r] of [[0, 1], [1, .34], [2, .2]]) { x.fillStyle = pal[(i * 3 + k * 2) % 7]; x.beginPath(); x.moveTo(w / 2, h); x.arc(w / 2, h, w * r, PI + i / 8 * PI, PI + (i + 1) / 8 * PI); x.fill(); } lead(x, w, h, true); }, false);
const skyT = tex(512, 512, (x, w, h) => { const g = x.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * .7); g.addColorStop(0, '#fdfbe9'); g.addColorStop(1, '#cfe0cc'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.strokeStyle = '#6f7a5c'; x.lineWidth = 4; for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const cx = (i + .5) * w / 2, cy = (j + .5) * h / 2; x.beginPath(); for (const r of [34, 70, 108]) { x.moveTo(cx + r, cy); x.arc(cx, cy, r, 0, 7); } for (let a = 0; a < 12; a++) { x.moveTo(cx + Math.cos(a * PI / 6) * 34, cy + Math.sin(a * PI / 6) * 34); x.lineTo(cx + Math.cos(a * PI / 6) * 108, cy + Math.sin(a * PI / 6) * 108); } x.stroke(); x.lineWidth = 9; x.strokeRect(i * w / 2, j * h / 2, w / 2, h / 2); x.lineWidth = 4; } });
const grilleT = tex(256, 256, (x, w, h) => { x.fillStyle = '#140d0b'; x.fillRect(0, 0, w, h); x.strokeStyle = '#6d4534'; x.lineWidth = 13; x.beginPath(); for (let i = -4; i < 9; i++) { x.moveTo(i * w / 4, 0); x.lineTo(i * w / 4 + h, h); x.moveTo(i * w / 4, 0); x.lineTo(i * w / 4 - h, h); } x.stroke(); x.lineWidth = 26; x.strokeRect(0, 0, w, h); }, false);
const haloT = tex(128, 128, (x) => { const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,214,150,1)'); g.addColorStop(.3, 'rgba(255,180,100,.42)'); g.addColorStop(1, 'rgba(255,150,70,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }, false);

/* ---------- static geometry is collected per material, then merged ---------- */
const lam = (color, map, size, o = {}) => Object.assign(new THREE.MeshLambertMaterial({ color, map, ...o }), { userData: { size } });
const M = {
  stone: lam('#dfb886', stoneT, 4), trim: lam('#efd0a0', null, 4), brick: lam('#984231', brickT, 1.7), plaster: lam('#e6c99c', null, 4, { emissive: '#6e5232' }), timber: lam('#2f1b14', woodT, 1.5), wood: lam('#6d3a22', woodT, 1.2), dark: lam('#1c120e', null, 1),
  floor: Object.assign(new THREE.MeshPhongMaterial({ color: '#7c7d76', map: floorT, shininess: 34, specular: '#4d3a28' }), { userData: { size: 2.4 } }),
  ceil: lam('#e6c99c', null, 4, { emissive: '#6e5232' }), // painted look only: the gallery ceilings, which no painting sees squarely
  books: lam('#ffffff', booksT, 1, { emissive: '#3a2110', emissiveMap: booksT }), leather: lam('#8e332f', null, 1), brass: lam('#c99a4c', null, 1), cream: lam('#e8dcc0', null, 1), coal: lam('#120b09', null, 1), iron: lam('#2a201b', null, 1), rod: lam('#2b231d', null, 1), // rod: painted look only, the hanging lamps' rods
};
for (const [k, a] of [['tableW', 'wood'], ['caseW', 'wood'], ['caseD', 'dark'], ['railI', 'iron'], ['sconceB', 'brass'], ['sconceC', 'cream']]) M[k] = M[a]; /* the same materials, collected apart: library-furnish.js swaps these pieces for real models */
const PLACES = { chairs: [], tables: [], sconces: [], balusters: [], cases: [], rows: [] };
const bins = new Map(); const _n = new THREE.Vector3();
function put(mat, g, keepUV) {
  g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  if (!keepUV) { const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2), s = M[mat].userData.size; for (let i = 0; i < p.count; i++) { _n.fromBufferAttribute(n, i); const ax = Math.abs(_n.x), ay = Math.abs(_n.y), az = Math.abs(_n.z); let u, v; if (ay > ax && ay > az) { u = p.getX(i); v = p.getZ(i); } else if (ax > az) { u = p.getZ(i); v = p.getY(i); } else { u = p.getX(i); v = p.getY(i); } uv[i * 2] = u / s; uv[i * 2 + 1] = v / s; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
  if (!bins.has(mat)) bins.set(mat, []); bins.get(mat).push(g); return g;
}
const box = (mat, x, y, z, w, h, d, ry = 0, rz = 0) => put(mat, new THREE.BoxGeometry(w, h, d).rotateZ(rz).rotateY(ry).translate(x, y, z));
const cyl = (mat, x, y, z, r1, r2, h, n = 10) => put(mat, new THREE.CylinderGeometry(r1, r2, h, n).translate(x, y, z));
const glass = (map, gain, g) => { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, color: new THREE.Color(gain, gain, gain), side: THREE.DoubleSide, fog: false })); scene.add(m); return m; };

/* ---------- walls ---------- */
const SHELF = []; // runs of books: from (ax, az) to (bx, bz) at height y, spines facing (nx, nz), at most h tall
const shelf = (ax, az, bx, bz, y, nx, nz, h, d = .2, real = false) => SHELF.push([ax, az, bx, bz, y, nx, nz, h, d, real]); /* real: a shelf that gets whole modelled rows (library-furnish.js) */
const arch = (c, hw, y0, sp) => { const p = new THREE.Path(); p.moveTo(c - hw, y0); p.lineTo(c + hw, y0); p.lineTo(c + hw, sp); p.absarc(c, sp, hw, 0, PI, false); p.lineTo(c - hw, y0); return p; };
const rect = (c, hw, y0, y1) => { const p = new THREE.Path(); p.moveTo(c - hw, y0); p.lineTo(c + hw, y0); p.lineTo(c + hw, y1); p.lineTo(c - hw, y1); p.lineTo(c - hw, y0); return p; };
const ringG = (r0, r1, d) => { const s = new THREE.Shape(); s.absarc(0, 0, r1, 0, PI, false); s.absarc(0, 0, r0, PI, 0, true); return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 18 }); };
const BAYS = [-16, -8, 0, 8, 16], HEARTH = 0, WALL = 14;
for (const s of [1, -1]) {
  const sh = new THREE.Shape([[-L, 0], [L, 0], [L, WALL], [-L, WALL]].map((a) => new THREE.Vector2(...a))), hearth = (z) => s < 0 && z === HEARTH;
  // u runs along the room, depth runs outward
  const place = (g, proud) => { g.rotateY(-PI / 2); g.translate(s > 0 ? W + (g.userData.d || 0) - proud : -W + proud, 0, 0); return g; }, at = (g, d) => { g.userData.d = d; return g; };
  for (const z of BAYS) { if (!hearth(z)) { sh.holes.push(arch(z, 2.1, .02, 2.3), arch(z, 2.1, 7, 7.15)); } sh.holes.push(rect(z - 1.45, .72, 11, 13.1), rect(z + 1.45, .72, 11, 13.1)); }
  put('stone', place(at(new THREE.ExtrudeGeometry(sh, { depth: .9, bevelEnabled: false, curveSegments: 18 }), .9), 0));
  for (const z of BAYS) {
    if (!hearth(z)) {
      for (const [y, r0, r1] of [[2.3, 2.1, 2.62], [7.15, 2.1, 2.58]]) put('trim', place(at(ringG(r0, r1, .2).translate(z, y, 0), .2), .12));
      const gl = new THREE.Shape(); gl.moveTo(-2.1, -.15); gl.lineTo(2.1, -.15); gl.absarc(0, 0, 2.1, 0, PI, false); const gg = new THREE.ShapeGeometry(gl, 18), p = gg.attributes.position, uv = gg.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + 2.1) / 4.2, (p.getY(i) + .15) / 2.25);
      glass(s > 0 ? dayRound : stained, s > 0 ? 1.9 : .95, gg.rotateY(-PI / 2).translate(s * (W + .5), 7.15, z));
      // a bookcase sits inside every arch
      PLACES.cases.push([s * (W + .68), 0, z, s]); const bx = s * (W + .75); box('caseD', s * (W + 1.0), 2.3, z, .3, 4.8, 4.6); for (let k = 0; k < 7; k++) { const y = REAL ? 2.2 + 4.4 * [-.435, -.314, -.204, -.082, .042, .165, .293][k] : .35 + k * .58; box('caseW', bx - s * .1, y - .03, z, .45, .05, 4.2); for (const [a, b] of REAL ? [[-1.88, -.09], [.09, 1.88]] : [[-1.97, -.05], [.05, 1.97]]) shelf(bx - s * .3, z + a, bx - s * .3, z + b, y - .005, -s, 0, REAL ? [.49, .44, .49, .5, .49, .52, .44][k] : .5); }
      for (const o of [-2.02, 0, 2.02]) box('caseW', bx - s * .1, 2.1, z + o, .5, 4.2, .1);
      if (REAL) { box('caseW', bx - s * .1, 4.23, z, .5, .06, 4.2); box('caseW', bx - s * .36, 4.3, z, .05, .3, 4.2); } /* photo look only: a cap board on the uprights and a pelmet across the front hide the top shelf's ragged edge */
    }
    for (const o of [-1.45, 1.45]) { glass(dayTall, s > 0 ? 1.7 : .8, new THREE.PlaneGeometry(1.44, 2.1).rotateY(-PI / 2).translate(s * (W + .45), 12.05, z + o)); box('trim', s * (W - .04), 10.92, z + o, .3, .16, 1.8); box('trim', s * (W - .02), 13.2, z + o, .24, .2, 1.8); if (!hearth(z)) { const gr = new THREE.PlaneGeometry(1.15, .95); glass(grilleT, .8, gr.rotateY(-s * PI / 2).translate(s * (W - .03), 5.85, z + o)); } }
    box('brick', s * (W - .03), 12.05, z, .14, 2.1, 1.1);
    if (!hearth(z)) box('brick', s * (W - .03), 5.85, z, .12, 1, 1.3);
  }
  for (const z of [-20, -12, -4, 4, 12, 20]) { // piers between the bays
    box('brick', s * (W - .1), 2.75, z, .36, 3.9, 1.5); box('trim', s * (W - .14), .42, z, .5, .84, 1.7); box('trim', s * (W - .14), 4.72, z, .52, .26, 1.75); box('brick', s * (W - .03), 12.05, z, .14, 2.6, 1.9); box('brick', s * (W - .03), 5.85, z, .12, 1, 2.0); box('brick', s * (W - .03), 8.4, z, .1, 2.4, 1.1);
  }
  for (const [y, h, d] of [[5.1, .3, .5], [5.28, .12, .7], [6.55, .22, .4], [10.15, .34, .6], [10.4, .16, .95], [13.75, .3, .7], [13.95, .14, 1]]) { const dd = s > 0 && y === 5.28 ? .3 : d; /* on the gallery's side this ledge ended exactly at the bookcases' fronts, and the two flickered: it stays behind them */ box('trim', s * (W + .2 - dd / 2), y, 0, dd, h, 2 * L); }
  for (let z = -L + .25; z < L; z += .5) box('trim', s * (W - .22), 9.88, z, .36, .2, .24);
}
const HALLCH = [], HALLLAMP = [], HALLWALL = [], HALLPEND = [], GLY = 5.2; // GLY: the height of every upper floor
// the two end walls: big twin arches, a small arcade, then windows up into the gable
for (const e of [-1, 1]) {
  const sh = new THREE.Shape([[-W - .9, 0], [W + .9, 0], [W + .9, WALL], [W, WALL], [3.2, 17.1], [-3.2, 17.1], [-W, WALL], [-W - .9, WALL]].map((a) => new THREE.Vector2(...a)));
  const turn = (g, proud, d) => { g.translate(0, 0, e < 0 ? -d + proud : -proud); return g.translate(0, 0, e * L); };
  for (const x of [-3.7, 3.7]) sh.holes.push(arch(x, 2.75, .02, 1.75)); for (const x of [-5.4, -1.8, 1.8, 5.4]) sh.holes.push(arch(x, 1, 5.63, 7.3), rect(x, .7, 9.7, 11.2)); for (const x of [-1.1, 1.1]) sh.holes.push(arch(x, .6, 12.8, 14.3)); sh.holes.push(arch(7.3, .55, GLY, 6.6)); // the door from the balcony
  put('stone', turn(new THREE.ExtrudeGeometry(sh, { depth: .9, bevelEnabled: false, curveSegments: 18 }), 0, .9));
  for (const x of [-3.7, 3.7]) { put('trim', turn(ringG(2.75, 3.35, .2).translate(x, 1.75, 0), .12, .2)); } put('trim', turn(ringG(.55, .75, .2).translate(7.3, 6.6, 0), .12, .2));
  box('wood', 7.5, GLY - .1, e * (L - .2), 2, .2, .45); box('wood', 6.57, GLY + 1, e * (L - .2), .1, .07, .45); for (const o of [-.1, .1]) cyl('iron', 6.57, GLY + .56, e * (L - .2 + o), .013, .013, .88, 5);
  for (const x of [-5.4, -1.8, 1.8, 5.4]) { put('trim', turn(ringG(1, 1.35, .2).translate(x, 7.3, 0), .12, .2)); glass(dayTall, .9, new THREE.PlaneGeometry(1.4, 1.5).translate(x, 10.45, e * (L + .5))); box('trim', x, 9.6, e * (L - .05), 1.8, .16, .3); for (let i = 0; i < 8; i++) cyl('iron', x - .84 + i * .24, 5.905, e * (L - .32), .018, .018, .55, 6); box('iron', x, 6.18, e * (L - .32), 2.05, .06, .07); /* 2026-12-25: the arcade rail lowered from 6.47 so Rowan can fly through the arch over it */ box('iron', x, 5.7, e * (L - .32), 2.05, .04, .05); }
  for (const x of [-1.1, 1.1]) { const g = new THREE.PlaneGeometry(1.2, 2.2); glass(dayTall, 1.3, g.translate(x, 13.8, e * (L + .5))); }
  for (const x of [-7.4, -3.6, 0, 3.6, 7.4]) { box('brick', x, 10.45, e * (L - .02), Math.abs(x) > 7 ? 1.7 : 1.5, 1.7, .14); if (x < 7) box('trim', x, 7.1, e * (L - .08), .5, 2, .3); } for (const x of [-4.6, 4.6]) box('brick', x, 13, e * (L - .02), 4.4, 1.5, .12); box('brick', 0, 15.6, e * (L - .02), 4.6, .9, .12);
  for (const [y, h, d] of [[5.35, .34, .5], [5.56, .14, .75], [8.95, .3, .45], [11.6, .3, .55], [11.8, .14, .8]]) { const cut = y < 6 ? 2.05 : 0; box('trim', -cut / 2, y, e * (L + .2 - d / 2), 2 * W - cut, h, d); } // the low ledges stop short of the balcony
  // the room beyond the arches: warm, lined with books
  box('wood', 0, 2.5, e * (L + 6.2), 2 * W, 5.2, .2); box('plaster', 0, GLY - .1, e * (L + 2.25), 2 * W, .2, 4.3); box('plaster', 0, GLY - .1, e * (L + 6.2), 2 * W, .2, 1); box('plaster', (W - 3) / 2, GLY - .1, e * (L + 5.05), W + 3, .2, 1.3); box('plaster', (-W - 6.2) / 2, GLY - .1, e * (L + 5.05), W - 6.2, .2, 1.3); // open over the stair, with a landing at its head for (const x of [-1, 1]) box('stone', x * (W + .1), 2.5, e * (L + 3.4), .2, 5.2, 6.4);
  for (let k = 0; k < 7; k++) { box('wood', 0, .42 + k * .6, e * (L + 6), 2 * W, .05, .3); shelf(-W + .05, e * (L + 5.86), W - .05, e * (L + 5.86), .445 + k * .6, 0, -e, .52, .22); }
  // the reading room: a long table behind each arch, lamps lit, chairs drawn up
  for (const x of [-3.7, 3.7]) { const z = e * (L + 2.9); PLACES.tables.push([x, 0, z, 3.4, 1.2, 1]); box('tableW', x, .75, z, 3.4, .07, 1.2); box('tableW', x, .64, z, 3.1, .16, 1); for (const a of [-1.5, 1.5]) for (const b of [-.48, .48]) box('tableW', x + a, .33, z + b, .1, .66, .1);
    for (const a of [-1.05, 0, 1.05]) for (const sd of [-1, 1]) HALLCH.push([x + a, z + sd * .8, sd > 0 ? 0 : PI, 0]); HALLWALL.push([x - 1.7, x + 1.7, z - .6, z + .6, 0, .9]); for (const a of [-.85, .85]) HALLLAMP.push([x + a, 0, z]); }
  // a stair along the back wall, climbing to the gallery over the arches
  { const N = 18, x0 = .8, x1 = -6.2, run = (x0 - x1) / N, rise = GLY / N, zf = e * (L + 4.5), zb = e * (L + 5.6), zc = (zf + zb) / 2, ang = Math.atan2(GLY, x0 - x1), len = Math.hypot(GLY, x0 - x1);
    for (let i = 0; i < N; i++) { const x = x0 - (i + .5) * run, y = (i + 1) * rise; box('wood', x, y - .03, zc, run + .05, .06, 1.12); box('dark', x + run / 2, y - rise / 2, zc, .03, rise, 1.06); if (i % 2 === 0) cyl('iron', x, y + .45, zf + e * .06, .016, .016, .9, 6); }
    for (const z of [zf, zb]) box('wood', (x0 + x1) / 2, GLY / 2 - .15, z, len + .3, .32, .08, 0, -ang); box('brass', (x0 + x1) / 2 + .1, GLY / 2 + .9, zf + e * .06, len + .4, .05, .06, 0, -ang); box('wood', x0 + .1, .6, zf + e * .06, .12, 1.2, .12);
    HALLWALL.push([-W - 1, x0 + .3, Math.min(zf, zb) - .12, Math.max(zf, zb) + .12, 0, 5.5]); }
  // the gallery over the arches: open to the hall through the upper arcade, its back wall all books
  { const G0 = GLY, G1 = 9.3, gm = (G0 + G1) / 2; box('wood', 0, gm, e * (L + 6.2), 2 * W, G1 - G0, .2); for (const x of [-1, 1]) box('stone', x * (W + .1), gm, e * (L + 3.4), .2, G1 - G0, 6.4); box(PAINT ? 'ceil' : 'plaster', 0, G1, e * (L + 3.4), 2 * W, .2, 6.6);
    for (let k = 0; k < 5; k++) { box('wood', 0, G0 + .42 + k * .6, e * (L + 6), 2 * W, .05, .3); shelf(-W + .05, e * (L + 5.86), W - .05, e * (L + 5.86), G0 + .445 + k * .6, 0, -e, .52, .22); } box('wood', 0, G0 + 3.4, e * (L + 6), 2 * W, .08, .34);
    // a rail round the top of the stair
    box('iron', -4.6, G0 + .95, e * (L + 4.38), 3.2, .05, .05); box('iron', -2.98, G0 + .95, e * (L + 5.05), .05, .05, 1.34); for (let x = -6.1; x < -2.9; x += .3) cyl('iron', x, G0 + .47, e * (L + 4.38), .014, .014, .94, 6); for (let k = 1; k < 5; k++) cyl('iron', -2.98, G0 + .47, e * (L + 4.38 + k * .27), .014, .014, .94, 6);
    for (const x of [-1.8, 3.6]) { const z = e * (L + 2.6); PLACES.tables.push([x, G0, z, 2.6, 1, 1]); box('tableW', x, G0 + .75, z, 2.6, .06, 1); box('tableW', x, G0 + .64, z, 2.3, .14, .8); for (const a of [-1.15, 1.15]) for (const b of [-.4, .4]) box('tableW', x + a, G0 + .33, z + b, .08, .66, .08); for (const a of [-.7, .7]) { HALLCH.push([x + a, z + e * .7, e > 0 ? 0 : PI, G0]); HALLLAMP.push([x + a, G0, z]); } }
    for (const x of [-5.4, -1.8, 1.8, 5.4]) HALLPEND.push([x, 8.2, e * (L + 2.4)]); }
  if (REAL) for (const sd of [-1, 1]) box('dark', sd * (W - .03), 1.45, e * (L + 3.35), .05, 2.95, 4.6);
  for (const sd of [-1, 1]) for (let k = 0; k < 6; k++) { const y = .06 + k * .45; box('wood', sd * (W - .2), y - .025, e * (L + 3.35), .4, .05, 4.6); shelf(sd * (W - .4), e * (L + 1.1), sd * (W - .4), e * (L + 5.6), y, -sd, 0, .4, .2); }
  if (PAINT) { for (const sd of [-1, 1]) box('stone', sd * (W + .1), GLY / 2, e * (L + 3.35), .2, GLY, 5.8); // the room's side walls: the old look left them open to the dark
    for (const [cx, w, cz, d] of [[0, 2 * W, L + 2.25, 4.3], [0, 2 * W, L + 6.2, 1], [(W - 3) / 2, W + 3, L + 5.05, 1.3], [(-W - 6.2) / 2, W - 6.2, L + 5.05, 1.3]]) box('floor', cx, GLY + .01, e * cz, w, .02, d); } // the gallery floors upstairs match the hall's
}
box('floor', 0, -.05, 0, 2 * W + 2, .1, 2 * L + 14);

/* ---------- roof: plaster slopes, dark timber, a long leaded skylight ---------- */
const rise = 3.1, run = W - 3.2, slopeA = Math.atan2(rise, run), slopeL = Math.hypot(rise, run);
/* the real look (phase 5): the roof is its own tagged materials (plaster, timber, glass), shaded by paint-pilot.js, never photo-projected; posts reach the rafters, wall posts carry the braces */
const RP = REAL ? 'roofPlaster' : 'plaster', RT = REAL ? 'roofTimber' : 'timber'; if (REAL) { M.roofPlaster = lam('#e0d4c0', null, 4); M.roofTimber = lam('#62402a', null, 1); }
for (const s of [1, -1]) {
  box(RP, s * (3.2 + run / 2), WALL + rise / 2 + .14, 0, slopeL + .2, .16, 2 * L, 0, -s * slopeA);
  for (const [x, y, w, h] of [[3.15, 17.0, .34, .5], [5.85, 15.5, .2, .26], [8.3, 14.1, .3, .34]]) box(RT, s * x, y, 0, w, h, 2 * L);
  if (REAL) box(RT, s * (W - .06), 13.98, 0, .14, .3, 2 * L); /* a fascia board closing the gap between the wall head and the roof slope */
  for (const z of [-20, -16, -12, -8, -4, 0, 4, 8, 12, 16, 20]) { const main = z % 8 !== 0; box(RT, s * (3.2 + run / 2), WALL + rise / 2 - .06, z, slopeL, main ? .42 : .16, main ? .36 : .14, 0, -s * slopeA); if (!main) continue;
    box(RT, s * (W - 1.5), 13.45, z, 3, .34, .34); // hammer beam
    if (REAL) { const xp = W - 2.9, top = WALL + rise / 2 - .06 - (xp - 3.2 - run / 2) * Math.tan(slopeA) - .21 / Math.cos(slopeA) + .04; box(RT, s * xp, (13.6 + top) / 2, z, .28, top - 13.6, .28); box(RT, s * (W - .16), 10.66, z, .3, .5, .26); } /* the post runs up into the rafter (it stopped 0.45 m short); a wall post under each brace's foot, down to the ledge */
    else box('timber', s * (W - 2.9), 14.2, z, .28, 1.5, .28); // post
    const b = new THREE.Shape(); b.moveTo(0, 0); b.lineTo(0, 2.5); b.lineTo(2.7, 2.5); b.lineTo(2.7, 2.24); b.quadraticCurveTo(.55, 2.1, .3, 0); b.lineTo(0, 0); const g = new THREE.ExtrudeGeometry(b, { depth: .26, bevelEnabled: false, curveSegments: 10 }).translate(0, 10.85, -.13); if (s > 0) g.rotateY(PI); put(RT, g.translate(s * W, 0, z)); }
}
for (const z of [-20, -16, -12, -8, -4, 0, 4, 8, 12, 16, 20]) box(RT, 0, 17.05, z, 6.4, z % 8 ? .5 : .26, z % 8 ? .36 : .18);
for (const x of [-1.05, 1.05]) box(RT, x, 17.1, 0, .16, .22, 2 * L);
{ const g = new THREE.PlaneGeometry(6.3, 2 * L).rotateX(PI / 2).translate(0, 17.2, 0), u = g.attributes.uv; if (!REAL) for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 1.5, u.getY(i) * 10); glass(skyT, 1.25, g).name = 'roofGlass'; /* real look: uv 0..1 over the whole laylight, for its own glazing texture */ box('coal', 0, 17.5, 0, 6.8, .1, 2 * L); }

/* ---------- the great fireplace, with a clock that keeps real time ---------- */
const SOLID = []; // rectangles the visitor can't walk through: x0, x1, z0, z1
const clock = new THREE.Group(), fire = new THREE.Group(); fire.name = 'fire'; // the painted look swaps these cones for a drawn flame (paint-pilot.js)
{
  const z = HEARTH, sh = new THREE.Shape([[-3.1, 0], [3.1, 0], [3.1, 3.1], [-3.1, 3.1]].map((a) => new THREE.Vector2(...a))); const o = new THREE.Path(); o.moveTo(-1.5, .02); o.lineTo(1.5, .02); o.lineTo(1.5, .9); o.absellipse(0, .9, 1.5, 1.05, 0, PI, false, 0); o.lineTo(-1.5, .02); sh.holes.push(o);
  put('stone', new THREE.ExtrudeGeometry(sh, { depth: 1.5, bevelEnabled: false, curveSegments: 18 }).rotateY(PI / 2).translate(-W, 0, z)); box('coal', -W + .1, 1, z, .1, 2.2, 3.2); box('trim', -W + .95, .06, z, 2.3, .12, 6.6);
  for (const [y, h, p, w] of [[3.2, .3, 1.85, 6.6], [3.45, .24, 2.1, 6.9], [3.66, .16, 2.3, 7.1]]) box('trim', -W + p / 2, y, z, p, h, w);
  for (const k of [-2.6, 2.6]) { box('trim', -W + 1.65, 2.75, z + k, .5, .7, .5); box('trim', -W + 1.6, 2.2, z + k, .32, .5, .4); }
  const V = [[2, 3.74, 3.2], [.75, 10, 1.35]], pts = []; const q = (a, b, c, d) => pts.push(...a, ...b, ...c, ...a, ...c, ...d), P = ([p, y, h], s) => [-W + p, y, z + s * h], B = ([, y, h], s) => [-W, y, z + s * h];
  q(P(V[0], 1), P(V[0], -1), P(V[1], -1), P(V[1], 1)); q(B(V[0], 1), P(V[0], 1), P(V[1], 1), B(V[1], 1)); q(P(V[0], -1), B(V[0], -1), B(V[1], -1), P(V[1], -1));
  const hood = new THREE.BufferGeometry(); hood.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); hood.computeVertexNormals(); put('stone', hood); box('stone', -W + .35, 11.9, z, .7, 3.9, 2.6);
  const tilt = Math.atan2(1.25, 6.26), face = (y) => -W + 2 - (y - 3.74) * 1.25 / 6.26; clock.position.set(face(6.3) + .04, 6.3, z); clock.rotation.order = 'YXZ'; clock.rotation.y = PI / 2; clock.rotation.x = -tilt; scene.add(clock);
  const disc = (r, d, m, zz) => { const a = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d, 40).rotateX(PI / 2), m); a.position.z = zz; clock.add(a); return a; };
  const halfRing = new THREE.Mesh(ringG(1.2, 1.62, .3), M.trim); halfRing.position.y = -.1; clock.add(halfRing); disc(1.02, .16, M.trim, .04); disc(.86, .2, M.brass, .05); disc(.78, .22, new THREE.MeshLambertMaterial({ color: '#f5ead0', emissive: '#6b5433' }), .06);
  const hands = new THREE.MeshBasicMaterial({ color: '#2a1a12' }); for (let i = 0; i < 12; i++) { const t = new THREE.Mesh(new THREE.BoxGeometry(i % 3 ? .03 : .055, i % 3 ? .1 : .16, .02), hands), a = i / 12 * 2 * PI; t.position.set(Math.sin(a) * .64, Math.cos(a) * .64, .18); t.rotation.z = -a; clock.add(t); }
  const hand = (w, l) => { const h = new THREE.Mesh(new THREE.BoxGeometry(w, l, .02).translate(0, l / 2 - .07, 0), hands); h.position.z = .2; clock.add(h); return h; }; clock.h = hand(.06, .44); clock.m = hand(.04, .62); clock.s = hand(.018, .66);
  for (let i = 0; i < 4; i++) cyl('wood', -W + .55 + (i % 2) * .3, .2 + (i > 1 ? .16 : 0), z, .09, .09, .01, 6); for (const [dx, dy, r] of [[.5, .2, .12], [.85, .2, .13], [.68, .4, .11]]) put('timber', new THREE.CylinderGeometry(r, r, 1.7, 9).rotateX(PI / 2).translate(-W + dx, dy, z));
  const fm = [new THREE.MeshBasicMaterial({ color: new THREE.Color(.95, .13, .008), transparent: true, opacity: .8 }), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.25, .4, .02), transparent: true, opacity: .85 })];
  for (let i = 0; i < 9; i++) { const f = new THREE.Mesh(new THREE.ConeGeometry(.2 - (i % 2) * .07, .95 - (i % 3) * .2, 7).translate(0, .42, 0), fm[i % 2]); f.position.set(-W + .62 + (i % 2) * .12, .42, z - .72 + i * .18); f.userData.p = rnd() * 9; fire.add(f); } scene.add(fire);
  SOLID.push([-W, -W + 2.1, z - 3.3, z + 3.3]); // the slab's front edge: it's low, so you can stand right at it
}
const snd = makeSound({ fire: new THREE.Vector3(-W + .8, .7, HEARTH), clock: clock.position }); // off until you turn it on
const fireLight = new THREE.PointLight('#ff8a3c', 24, 14, 1.6); fireLight.position.set(-W + 1.7, 1.7, HEARTH); scene.add(fireLight);

/* ---------- furniture ---------- */
const CIRC = []; // round obstacles: x, z, radius
const LOW = []; // low furniture you can stand right up against (the armchairs): x, z, cos, sin of its turn, half-width, front and back edge along its own z
// the end walls (open only through the two big arches) and the stacks beyond them; the camera stays out of these too
const WALLS = []; for (const e of [-1, 1]) { const z0 = e > 0 ? L - .4 : -L - .9, z1 = e > 0 ? L + .9 : -L + .4; for (const [a, b] of [[-W - 1, -6.45], [-.95, .95], [6.45, W + 1]]) WALLS.push([a, b, z0, z1, 0, 4.3]); WALLS.push([-W - 1, 6.75, z0, z1, 4.3, 99], [7.85, W + 1, z0, z1, 4.3, 99], [6.75, 7.85, z0, z1, 7.05, 99]); } /* the camera's walls above the arches, open through the balcony door (2026-12-25), so a following camera fits through it behind him */ WALLS.push(...HALLWALL);
for (const w of WALLS) if (w[4] === 0) SOLID.push(w.slice(0, 4));
if (PEOPLE) SOLID.push([-6.75, -5.25, 14.9, 17.5]); /* the librarian's front desk (library-librarian.js STATION.box) */
const desks = []; /* the cast no longer sits at the lit essay tables (library-people.js CAST) */
const chairs = [...HALLCH];
for (const s of [1, -1]) for (const z of ROWS) {
  const x = s * TX; PLACES.tables.push([x, 0, z, 3.5, 1.5, 0]); box('tableW', x, .75, z, 1.5, .07, 3.5); box('tableW', x, .64, z, 1.25, .16, 3.2); for (const a of [-.58, .58]) for (const b of [-1.5, 1.5]) box('tableW', x + a, .33, z + b, .1, .66, .1);
  SOLID.push([x - .75, x + .75, z - 1.75, z + 1.75]); for (const b of [-1.1, 1.1]) { chairs.push([x - s * 1.12, z + b, s > 0 ? -PI / 2 : PI / 2]); chairs.push([x + s * 1.12, z + b, s > 0 ? PI / 2 : -PI / 2]); }
}
for (const d of desks) {
  const chair = chairs.find(([x,z])=> Math.abs(z-d.z)<.01 && Math.abs(x-d.x)<.16);
  if (chair) { chair[0]=d.x; chair[2]=d.facing + PI; }
  CIRC.push([d.x+.39*Math.sin(d.facing), d.z+.39*Math.cos(d.facing), .265]);
}
{ // one chair, repeated
  const parts = [], add = (g) => parts.push(g.index ? g.toNonIndexed() : g); add(new THREE.CylinderGeometry(.23, .2, .05, 14).translate(0, .46, 0)); for (const a of [-.15, .15]) for (const b of [-.14, .14]) add(new THREE.CylinderGeometry(.018, .022, .46, 6).rotateZ(-a * .5).rotateX(b * .5).translate(a * 1.12, .22, b * 1.12)); add(new THREE.TorusGeometry(.22, .02, 6, 16, PI).scale(1, 2.1, 1).translate(0, .48, .19)); for (let i = -2; i <= 2; i++) add(new THREE.CylinderGeometry(.008, .008, .44 - Math.abs(i) * .05, 5).translate(i * .075, .69 - Math.abs(i) * .025, .19));
  const im = new THREE.InstancedMesh(mergeGeometries(parts), lam('#5b2a1a', null, 1), chairs.length), m = new THREE.Matrix4(); im.name = 'old chairs'; chairs.forEach(([x, z, r0, y = 0], i) => { const r = r0 + (rnd() - .5) * .3; PLACES.chairs.push([x, z, r, y]); im.setMatrixAt(i, m.makeRotationY(r).setPosition(x, y, z)); if (!y) CIRC.push([x, z, .22]); }); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; scene.add(im);
}
const armchair = (x, z, r) => { for (const [w, h, d, px, py, pz] of [PAINT ? [.86, .23, .8, 0, .305, 0] : [.86, .3, .8, 0, .34, 0], [.9, .66, .2, 0, .66, .36], [.2, .34, .8, -.42, .52, 0], [.2, .34, .8, .42, .52, 0], ...(PAINT ? [[.74, .47, .21, 0, .665, .155]] : [])]) put('leather', new RoundedBoxGeometry(w, h, d, 3, .08).translate(px, py, pz).rotateY(r).translate(x, 0, z)); for (const a of [-.34, .34]) for (const b of [-.3, .3]) put('wood', new THREE.CylinderGeometry(.03, .02, .2, 6).translate(a, .1, b).rotateY(r).translate(x, 0, z)); LOW.push([x, z, Math.cos(r), Math.sin(r), .52, -.4, .46]); };
// the two in the middle face the fire, and you can sit in them
const SEATS = [[-5.15, -.65, PI / 2 + .1, -1], [-5.15, .7, PI / 2 - .1, 1]].map(([x, z, r, side]) => ({ x, z, r, side, fx: -Math.sin(r), fz: -Math.cos(r) }));
armchair(-5.15, -1.95, -PI / 2 - .35 + PI); armchair(-5.15, -.65, PI / 2 + .1 + PI * 0); armchair(-5.15, .7, PI / 2 - .1); armchair(-5.15, 2, PI / 2 - .4); armchair(-6.6, -5, PI * .75); armchair(-6.6, 5, PI * .3);
for (const s of [1, -1]) for (const z of [-12, -4, 4, 12]) if (!(s < 0 && Math.abs(z) === 4)) { box('dark', s * (W - .4), .55, z, .04, 1.1, 1.9); for (const o of [-1, 1]) box('wood', s * (W - .62), .55, z + o * .925, .5, 1.1, .05); box('wood', s * (W - .62), 1.12, z, .6, .06, 2.05); for (const y of [.05, .58]) { box('wood', s * (W - .62), y - .02, z, .48, .04, 1.82); if (REAL) for (const o of [-.58, 0, .58]) PLACES.rows.push([s * (W - .72), y, z + o, s, .575, y > .3 ? .37 : .4]); shelf(s * (W - .86), z - .88, s * (W - .86), z + .88, y, -s, 0, .44, .2, REAL); } SOLID.push(s > 0 ? [W - .92, W, z - 1.05, z + 1.05] : [-W, -W + .92, z - 1.05, z + 1.05]); }

/* ---------- lamps: lit only where an essay is waiting ---------- */
const add = (map, color, size, pos, op = 1) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); s.scale.setScalar(size); s.position.copy(pos); scene.add(s); return s; };
const V3 = (x, y, z) => new THREE.Vector3(x, y, z), lit = [];
const shadeOn = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.3, 1.62, .86), side: THREE.DoubleSide }), page = new THREE.MeshLambertMaterial({ color: '#fff6e2', emissive: '#3a2c18', side: THREE.DoubleSide });
for (const o of SPOTS) {
  const lx = o.x + o.s * .2; cyl('brass', lx, .8, o.z, .09, .12, .04, 16); cyl('brass', lx, 1.02, o.z, .014, .014, .44, 8); const shade = new THREE.CylinderGeometry(.09, .2, .17, 20, 1, true).translate(lx, 1.28, o.z);
  if (!o.essay) { put('cream', shade); put('cream', new THREE.CircleGeometry(.09, 20).rotateX(-PI / 2).translate(lx, 1.365, o.z)); continue; }
  scene.add(new THREE.Mesh(shade, shadeOn)); add(haloT, '#ffd9a0', 1.7, V3(lx, 1.25, o.z), .6); lit.push(o);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(3, 3.6).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: haloT, transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending })); pool.position.set(o.x - o.s * .1, .792, o.z); pool.scale.set(.5, 1, .95); scene.add(pool);
  // an open book on a small stand, turned toward the aisle
  const bk = new THREE.Group(), half = (d) => { const g = new THREE.PlaneGeometry(.27, .38, 8, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = (p.getX(i) + .135) / .27; p.setZ(i, Math.sin(u * PI) * .035 * (1 - u * .4)); } g.translate(.137, 0, 0); if (d < 0) g.scale(-1, 1, 1); g.computeVertexNormals(); return new THREE.Mesh(g, page); };
  const cover = new THREE.Mesh(new THREE.BoxGeometry(.6, .42, .02), new THREE.MeshLambertMaterial({ color: ['#7d2f26', '#38513f', '#2c4658', '#8a5a24', '#513045'][lit.length % 5] })); cover.position.z = -.012; bk.add(cover, half(1), half(-1)); const ink = new THREE.MeshBasicMaterial({ color: '#8d7a62' }); for (const d of [-1, 1]) for (let i = 0; i < 8; i++) { const l = new THREE.Mesh(new THREE.PlaneGeometry(i === 7 ? .11 : .19, .008), ink); l.position.set(d * .14 - (i === 7 ? .04 : 0), .13 - i * .035, .04); bk.add(l); }
  const hold = new THREE.Group(); bk.rotation.x = -PI / 2 + .62; hold.add(bk); hold.position.copy(o.book); hold.rotation.y = -o.s * PI / 2; scene.add(hold); o.mesh = cover; cover.userData.spot = o; box('wood', o.x - o.s * .38, .86, o.z, .16, .14, .34);
}
const pool = Array.from({ length: Math.min(4, lit.length) }, () => { const l = new THREE.PointLight('#ffbe73', 4.2, 7, 1.5); scene.add(l); return l; });
for (const s of [1, -1]) for (const z of [-12, -4, 4, 12]) { const x = s * (W - .55); if (s < 0 && Math.abs(z) === 4) continue; PLACES.sconces.push([s * (W - .415), 3.6, z, s]); box('sconceB', s * (W - .38), 3.55, z, .4, .05, .05); for (const o of [-.22, .22]) put('sconceC', new THREE.SphereGeometry(.11, 14, 10).translate(x, 3.68, z + o)); }
// every other lamp in the room stays dark: brass and a cream shade, no glow
for (const [x, y, z] of HALLLAMP) { cyl('brass', x, y + .8, z, .09, .12, .04, 16); cyl('brass', x, y + 1.02, z, .014, .014, .44, 8); put('cream', new THREE.CylinderGeometry(.09, .2, .17, 20, 1, true).translate(x, y + 1.28, z)); put('cream', new THREE.CircleGeometry(.09, 20).rotateX(-PI / 2).translate(x, y + 1.365, z)); }
for (const [x, y, z] of HALLPEND) { put('cream', new THREE.SphereGeometry(.14, 14, 10).translate(x, y, z)); if (PAINT) { cyl('rod', x, (y + 9.2) / 2, z, .02, .02, 9.2 - y, 8); cyl('brass', x, 9.16, z, .06, .08, .08, 12); cyl('brass', x, y + .15, z, .025, .055, .06, 12); } else cyl('iron', x, (y + 9.2) / 2, z, .012, .012, 9.2 - y, 5); } // painted look: a rod thick enough to read on a phone, so the globes hang instead of float
for (const e of [-1, 1]) for (const x of [-5.6, -3.7, -1.8, 1.8, 3.7, 5.6]) { put('cream', new THREE.SphereGeometry(.12, 12, 8).translate(x, 3.5, e * (L + 3))); if (PAINT) { cyl('rod', x, (3.6 + GLY - .15) / 2, e * (L + 3), .018, .018, GLY - .15 - 3.6, 8); cyl('brass', x, GLY - .235, e * (L + 3), .06, .08, .07, 12); cyl('brass', x, 3.63, e * (L + 3), .022, .05, .05, 12); } } // painted look: hung from the gallery floor above on a rod (they used to float)



/* ---------- the gallery: a balcony along the sunny wall, reached by an iron spiral stair ---------- */
const GLX = W - 2, GLZ = L - .4; // gallery floor height, its inner edge, its half length
const STC = V3(GLX - 1.32, 0, -16.8), STR = 1.3, STW = .82, TURN = PI * 2.5, NT = 24; // stair centre and radius, the line you walk, how far it winds, how many treads
const helix = (u, r = STW, lift = 0) => { const a = -PI / 2 - (1 - u) * TURN; return V3(STC.x + Math.cos(a) * r, GLY * clamp((u * NT + .5) / (NT + 1)) + lift, STC.z + Math.sin(a) * r); };
const STB0 = V3(STC.x - STW, 0, STC.z + STR + 1.4), STB = V3(STC.x - STW, 0, STC.z + STR + .45), STT = V3(GLX + .45, GLY, STC.z - STW), STT2 = V3(GLX + .78, GLY, STC.z - STW + .6);
const GX0 = GLX + .12 + .3, GX1 = W - .5 - .3, GZ1 = GLZ - .1 - .3;
// where you can stand up there: the balcony, the door through each end wall, the gallery beyond; less the stairwells and the gallery tables
const UPR = [[GX0, GX1, -GZ1, GZ1], [7.05, 7.55, -L - 1.6, L + 1.6]], UPB = [], zz = (e, a, b) => e > 0 ? [L + a, L + b] : [-L - b, -L - a];
for (const e of [-1, 1]) { UPR.push([-W + .4, W - .4, ...zz(e, 1.2, 5.3)]); UPB.push([-6.2, -2.95, ...zz(e, 4.35, 5.7)]); for (const x of [-1.8, 3.6]) UPB.push([x - 1.35, x + 1.35, ...zz(e, 2.05, 3.6)]); }
const freeU = (x, z) => UPR.some(([a, b, c, d]) => x >= a && x <= b && z >= c && z <= d) && !UPB.some(([a, b, c, d]) => x > a - .3 && x < b + .3 && z > c - .3 && z < d + .3);
{
  const gap = [STC.z - STR, STC.z - .2], cx = (GLX + W) / 2;
  box('wood', cx, GLY - .1, 0, W - GLX, .2, 2 * GLZ); box('trim', GLX + .03, GLY - .2, 0, .16, .44, 2 * GLZ); box('trim', GLX - .01, GLY - .02, 0, .24, .07, 2 * GLZ); box('trim', GLX + .02, GLY - .43, 0, .2, .06, 2 * GLZ); box('plaster', (GLX + .1 + W) / 2, GLY - .215, 0, W - GLX - .1, .03, 2 * GLZ); for (let z = -GLZ + .5; z < GLZ; z += 1.6) box('trim', (GLX + .1 + W) / 2, GLY - .26, z, W - GLX - .1, .07, .1); // a warm plaster soffit with light ribs, so the underside never reads as a black band
  // the rail, open where the stair arrives
  for (const [z0, z1] of [[-GLZ, gap[0]], [gap[1], GLZ]]) { const zc = (z0 + z1) / 2, len = z1 - z0; box('wood', GLX + .07, GLY + 1, zc, .1, .07, len); box('iron', GLX + .07, GLY + .12, zc, .05, .04, len); for (let z = z0 + .1; z < z1 - .04; z += .19) PLACES.balusters.push([GLX + .07, GLY + .13, z, .86]); for (let z = z0 + .08; z < z1 - .04; z += .15) cyl('railI', GLX + .07, GLY + .56, z, .013, .013, .88, 5); }
  for (const z of [-GLZ + .05, gap[0], gap[1], -12, -4, 4, 12, GLZ - .05]) box('wood', GLX + .07, GLY + .53, z, .11, 1.06, .11);
  // iron brackets carry it, a pair either side of each pier
  for (const z of [-19.35, -12.5, -11.5, -4.5, -3.5, 3.5, 4.5, 11.5, 12.5, 19.35]) { put('iron', new THREE.TorusGeometry(1, .03, 6, 22, PI / 2).scale(1.2, 1.5, 1).translate(W - 1.48, GLY - 1.75, z)); box('iron', W - .3, GLY - 1.2, z, .05, 1.5, .07); box('iron', W - .88, GLY - .23, z, 1.2, .05, .07); }
  // low bookcases under the high windows
  for (const bz of BAYS) { const z0 = bz - 2.55, z1 = bz + 2.55, len = z1 - z0; box('dark', W - .13, GLY + .6, bz, .04, 1.2, len); box('wood', W - .31, GLY + 1.2, bz, .42, .05, len + .04); for (const o of [-1, 1]) box('wood', W - .31, GLY + .6, bz + o * len / 2, .4, 1.2, .05);
    for (let k = 0; k < 3; k++) { const y = GLY + .06 + k * .38; box('wood', W - .31, y - .025, bz, .38, .05, len); shelf(W - .5, z0 + .04, W - .5, z1 - .04, y, -1, 0, .32, .25); } }
  // the stair: wooden treads winding round an iron column, a brass rail on the outside
  const da = TURN / NT, w = da / 2 + .03;
  for (let i = 0; i < NT; i++) { const a = -PI / 2 - TURN + (i + .5) * da, top = GLY * (i + 1) / (NT + 1), sh = new THREE.Shape(); sh.moveTo(Math.cos(-w) * .06, Math.sin(-w) * .06); sh.absarc(0, 0, STR, -w, w, false); sh.lineTo(Math.cos(w) * .06, Math.sin(w) * .06);
    put('wood', new THREE.ExtrudeGeometry(sh, { depth: .06, bevelEnabled: false, curveSegments: 6 }).rotateX(PI / 2).rotateY(-a).translate(STC.x, top, STC.z)); const bx = STC.x + Math.cos(a) * (STR - .05), bz = STC.z + Math.sin(a) * (STR - .05); PLACES.balusters.push([bx, top, bz, .92, -a]); cyl('railI', bx, top + .46, bz, .012, .012, .92, 5); }
  cyl('iron', STC.x, (GLY + 1.1) / 2, STC.z, .065, .065, GLY + 1.1, 12); cyl('iron', STC.x, .03, STC.z, .22, .24, .06, 18); finial = new THREE.Mesh(new THREE.SphereGeometry(.09, 14, 10), M.brass); finial.position.set(STC.x, GLY + 1.18, STC.z); scene.add(finial);
  const rail = []; for (let k = 0; k <= 96; k++) rail.push(helix(k / 96, STR - .05, .92)); rail.push(V3(STC.x + .4, GLY + 1, STC.z - STR + .03), V3(GLX + .07, GLY + 1, STC.z - STR + .03));
  put('brass', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rail), 220, .024, 6)); cyl('brass', rail[0].x, .5, rail[0].z, .03, .035, 1.02, 10);
  // the landing, railed on both sides
  box('wood', (STC.x + GLX) / 2 + .05, GLY - .05, STC.z - (STR + .2) / 2, GLX - STC.x + .1, .1, STR - .2);
  box('wood', (STC.x + .2 + GLX) / 2, GLY + 1, STC.z - .2, GLX - STC.x - .2, .06, .06); for (let x = STC.x + .25; x < GLX; x += .15) for (const z of [STC.z - .2, STC.z - STR + .03]) PLACES.balusters.push([x, GLY, z, .98]), cyl('railI', x, GLY + .5, z, .012, .012, 1, 5);
  CIRC.push([STC.x, STC.z, STR + .02]);
}

let BOOKS = [];
/* ---------- real books: every shelf run filled one book at a time ---------- */
{
  // three spine designs; each book is tinted by its own color, so no two shelves repeat
  const spine = (k) => tex(64, 256, (x, w, h) => { x.fillStyle = '#d8d0c4'; x.fillRect(0, 0, w, h); x.fillStyle = '#c4baac'; x.fillRect(0, 0, w, 6); const B = [[[.08, .1], [.84, .86]], [[.12, .135], [.17, .18], [.78, .8], [.86, .875]], [[.06, .07], [.3, .5], [.9, .91]]][k]; for (const [a, b] of B) { x.fillStyle = k === 2 && b - a > .1 ? 'rgba(255,240,205,.55)' : 'rgba(255,226,150,.95)'; x.fillRect(4, a * h, w - 8, (b - a) * h); } if (k !== 2) { x.fillStyle = 'rgba(30,18,10,.35)'; x.fillRect(10, .3 * h, w - 20, .32 * h); } x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(0, 0, 5, h); x.fillRect(w - 5, 0, 5, h); x.fillStyle = '#efe3c8'; x.fillRect(0, h - 4, w, 4); }, false);
  const geo = () => { const g = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), uv = g.attributes.uv; for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; if (f === 4) uv.setXY(k, uv.getX(k) * .84 + .08, uv.getY(k) * .98); else uv.setXY(k, .5, .993); } return g; }; // spine on +z, the rest reads as page edges
  const PAL = ['#7d2f26', '#38513f', '#2c4658', '#8a5a24', '#513045', '#6b3a2a', '#24403d', '#9a7440', '#3a3a52', '#5b2324', '#7a6a4a', '#2f2a26'].map((c) => new THREE.Color(c));
  const list = [[], [], []], m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YZX'), v = V3(0, 0, 0), sc = V3(0, 0, 0);
  let realRow = false; const add = (x, y, z, ry, lean, w, h, d) => { e.set(0, ry, lean); q.setFromEuler(e); sc.set(w, h, d); v.set(x, y, z); list[rnd() * 3 | 0].push([m4.compose(v, q, sc).clone(), PAL[rnd() * PAL.length | 0].clone().multiplyScalar(.75 + rnd() * .5), realRow]); };
  for (const [ax, az, bx, bz, y, nx, nz, H, D, real] of SHELF) { realRow = real;
    const len = Math.hypot(bx - ax, bz - az), rx = (bx - ax) / len, rz = (bz - az) / len, ry = Math.atan2(nx, nz), sgn = Math.sign(Math.cos(ry) * rx - Math.sin(ry) * rz) || 1; let u = 0;
    const at = (t, back) => [ax + rx * t - nx * back, az + rz * t - nz * back];
    while (u < len - .03) {
      const r = rnd();
      if (r < .035 && len - u > .5) { // a short stack lying flat
        let yy = y; const n = 2 + (rnd() * 3 | 0), L0 = H * (.55 + rnd() * .3); for (let i = 0; i < n; i++) { const t = .028 + rnd() * .02, ln = L0 * (.85 + rnd() * .15), dd = D * (.8 + rnd() * .2), [px, pz] = at(u + ln / 2 + .01, dd / 2); add(px, yy + t, pz, ry, sgn * PI / 2, t, ln, dd); yy += t; } u += L0 + .04; continue; }
      if (r < .07) { u += .04 + rnd() * .1; continue; } // a gap
      const w = .022 + Math.pow(rnd(), 1.6) * .05, h = H * (.62 + rnd() * .36), d = D * (.72 + rnd() * .28);
      if (r < .1 && u > .1) { const lean = sgn * (.18 + rnd() * .2), [px, pz] = at(u + w / 2 + Math.sin(Math.abs(lean)) * h / 2, d / 2); add(px, y, pz, ry, -lean, w, h, d); u += w + Math.sin(Math.abs(lean)) * h + .005; continue; } // leaning into the gap
      const [px, pz] = at(u + w / 2, d / 2 + (rnd() < .2 ? rnd() * .03 : 0)); add(px, y, pz, ry, 0, w, h, d); u += w + .001;
    }
  }
  list.forEach((L, k) => { const mat = new THREE.MeshLambertMaterial({ map: spine(k), emissive: '#2a170b' }), im = new THREE.InstancedMesh(geo(), mat, L.length); L.forEach(([m, c], i) => { im.setMatrixAt(i, m); im.setColorAt(i, c); }); im.name = 'old books'; im.receiveShadow = true; scene.add(im); }); BOOKS = list.flat().filter((b) => !b[2]);
}
// a rolling ladder against one of the tall bookcases
{ const x0 = W - .55, x1 = W + .3, y1 = 3.95, z = 8.9, n = 13; for (const o of [-.24, .24]) put('wood', new THREE.CylinderGeometry(.03, .03, Math.hypot(x1 - x0, y1), 8).rotateZ(-Math.atan2(x1 - x0, y1)).translate((x0 + x1) / 2, y1 / 2, z + o)); for (let i = 1; i < n; i++) { const t = i / n; put('brass', new THREE.CylinderGeometry(.015, .015, .48, 6).rotateX(PI / 2).translate(x0 + (x1 - x0) * t, y1 * t, z)); } put('brass', new THREE.CylinderGeometry(.018, .018, 4.4, 8).rotateX(PI / 2).translate(W + .32, 4.05, 8)); SOLID.push([x0 - .06, x0 + .3, z - .3, z + .3]); }

/* ---------- one object on each essay's desk, from its story ---------- */
const LEVERS = [];
for (const o of lit) {
  const g = new THREE.Group(), L2 = (c, o2 = {}) => new THREE.MeshLambertMaterial({ color: c, ...o2 }), add = (geo, m, x, y, z, par = g) => { const k = new THREE.Mesh(geo, m); k.position.set(x, y, z); k.castShadow = true; par.add(k); return k; };
  g.position.set(o.x + o.s * .02, .785, o.z - .95); g.rotation.y = -o.s * PI / 2; scene.add(g); o.g = g;
  if (o.essay.slug === 'public-health') { // the degree: textbooks, a mortarboard, a rolled diploma
    let y = 0; for (const [w, h, d, c, r] of [[.3, .055, .22, '#2c4658', .05], [.27, .045, .2, '#7d2f26', -.08], [.24, .05, .18, '#38513f', .12]]) { add(new THREE.BoxGeometry(w, h, d), L2(c), 0, y + h / 2, 0).rotation.y = r; add(new THREE.BoxGeometry(w - .012, h - .01, d - .006), L2('#efe3c8'), .006, y + h / 2, 0).rotation.y = r; y += h; }
    const cap = new THREE.Group(); cap.position.set(0, y, 0); cap.rotation.y = .5; g.add(cap); add(new THREE.CylinderGeometry(.075, .08, .06, 20), L2('#1b1714'), 0, .03, 0, cap); add(new THREE.BoxGeometry(.24, .012, .24), L2('#1b1714'), 0, .066, 0, cap).rotation.y = PI / 4; add(new THREE.SphereGeometry(.01, 8, 6), L2('#c99a4c'), 0, .076, 0, cap);
    const ts = add(new THREE.CylinderGeometry(.004, .004, .12, 5), L2('#c99a4c'), .1, .02, 0, cap); ts.rotation.z = .15; add(new THREE.CylinderGeometry(.012, .006, .04, 8), L2('#c99a4c'), .108, -.05, 0, cap);
    const dp = o.dp = add(new THREE.CylinderGeometry(.022, .022, .32, 16).rotateZ(PI / 2), L2('#f3ead6'), .05, .022, .2); dp.rotation.y = .4; add(new THREE.TorusGeometry(.024, .005, 6, 16).rotateY(PI / 2), L2('#8e332f'), 0, 0, 0, dp);
  } else if (o.essay.slug === 'unstuck') { // the microgreens: a tray of sprouts, thick enough to look like a lawn
    add(new THREE.BoxGeometry(.52, .05, .32), L2('#1d1a17'), 0, .025, 0); add(new THREE.BoxGeometry(.49, .02, .29), L2('#3b2a1c'), 0, .045, 0);
    const N = 900, stem = new THREE.InstancedMesh(new THREE.CylinderGeometry(.0018, .0022, 1, 4).translate(0, .5, 0), L2('#d9e6b8'), N), leafG = new THREE.SphereGeometry(1, 6, 4).scale(.011, .002, .006), leafs = new THREE.InstancedMesh(leafG, L2('#5c9a3a', { emissive: '#1d3410' }), N * 2), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = V3(0, 0, 0), sc = V3(1, 1, 1), c = new THREE.Color();
    for (let i = 0; i < N; i++) { const x = (rnd() - .5) * .46, z = (rnd() - .5) * .26, h = .045 + rnd() * .035, lx = (rnd() - .5) * .25, lz = (rnd() - .5) * .25; e.set(lx, 0, lz); q.setFromEuler(e); stem.setMatrixAt(i, m4.compose(v.set(x, .055, z), q, sc.set(1, h, 1))); const top = V3(0, h, 0).applyQuaternion(q).add(V3(x, .055, z)), a = rnd() * PI;
      for (const k of [0, 1]) { e.set(0, a + k * PI, .35); q.setFromEuler(e); const off = V3(Math.cos(a + k * PI) * .009, 0, -Math.sin(a + k * PI) * .009); leafs.setMatrixAt(i * 2 + k, m4.compose(v.copy(top).add(off), q, sc.set(1, 1, 1))); leafs.setColorAt(i * 2 + k, c.setHSL(.26 + rnd() * .05, .45, .38 + rnd() * .12)); } }
    g.add(stem, leafs); o.sprouts = [stem, leafs];
  } else { // the lever: a little effort on the long side lifts the heavy block, when you come close
    add(new THREE.BoxGeometry(.5, .02, .16), L2('#5b2a1a'), 0, .01, 0); const f = new THREE.Shape([[-.05, 0], [.05, 0], [0, .09]].map((a) => new THREE.Vector2(...a))); add(new THREE.ExtrudeGeometry(f, { depth: .06, bevelEnabled: false }).translate(0, 0, -.03), L2('#c99a4c'), 0, .02, 0);
    const beam = new THREE.Group(); beam.position.set(0, .11, 0); g.add(beam); add(new THREE.BoxGeometry(.62, .016, .05), L2('#8a5a3a'), .1, 0, 0, beam);
    o.block = add(new THREE.BoxGeometry(.075, .075, .075), L2('#3a3632', { emissive: '#0d0b09' }), -.17, .046, 0, beam); o.ball = add(new THREE.SphereGeometry(.022, 16, 12), L2('#c99a4c'), .38, .03, 0, beam);
    const rest = Math.atan2(.11 - .02 - .038, .2), lo = -Math.atan2(.11 - .02 - .022 - .008, .38); LEVERS.push({ o, beam, a: rest, v: 0, rest, lo }); o.lever = LEVERS[LEVERS.length - 1];
  }
}
function stepLevers(dt) { for (const L of LEVERS) { if (L.own) { L.beam.rotation.z = L.a; continue; } const want = near === L.o || openAt === L.o ? L.lo : L.rest; L.v += ((want - L.a) * 38 - L.v * 6.5) * dt; L.a += L.v * dt; if (L.a > L.rest) { L.a = L.rest; L.v *= -.25; } if (L.a < L.lo) { L.a = L.lo; L.v *= -.3; } L.beam.rotation.z = L.a; } }

/* ---------- merge everything static ---------- */
for (const [k, list] of bins) { const m = new THREE.Mesh(mergeGeometries(list), M[k]); if (/^(tableW|case.|railI|sconce.)$/.test(k)) m.name = 'old ' + k; m.castShadow = k !== 'floor'; m.receiveShadow = true; scene.add(m); }

/* ---------- light: late sun from the right, soft fill from the skylight ---------- */
scene.add(new THREE.HemisphereLight('#ffe7c2', '#8a5738', 1.45));
const fill = new THREE.DirectionalLight('#dfeadf', .55); fill.position.set(-.3, 1, .35); scene.add(fill);
const SUN = V3(22, 17.5, 7), sun = new THREE.DirectionalLight('#ffc983', 4.6); sun.position.copy(SUN).multiplyScalar(1.5); sun.target.position.set(0, 4, 0); scene.add(sun, sun.target); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -27, right: 27, top: 22, bottom: -20, near: 4, far: 90 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .04;
const shaftT = tex(64, 256, (x, w, h) => { const im = x.createImageData(w, h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const u = Math.sin(i / (w - 1) * PI), v = j / (h - 1); im.data.set([255, 214, 150, 255 * u * u * Math.pow(1 - v, 1.5) * Math.min(1, v * 12)], (j * w + i) * 4); } x.putImageData(im, 0, 0); }, false);
const shaftM = new THREE.MeshBasicMaterial({ map: shaftT, transparent: true, opacity: .17, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });
{ const d = sun.target.position.clone().sub(sun.position).normalize(); for (const z of BAYS) for (const [off, w] of [[.3, 3.8], [.9, 3.6], [1.5, 2.6]]) { const len = 15, a = V3(W, 7 + off, z), g = new THREE.BufferGeometry(), q = [[-w / 2, 0], [w / 2, 0], [w / 2, len], [-w / 2, len]].flatMap(([u, t]) => [a.x + d.x * t, a.y + d.y * t, a.z + d.z * t + u]); g.setAttribute('position', new THREE.Float32BufferAttribute(q, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); scene.add(new THREE.Mesh(g, shaftM)); } }

/* ---------- people ---------- */
function person({ coat, pants = '#33302f', hair = '#1d1512', skin = '#c99673', shoe = '#e9dfcd' }) {
  const m = (c) => new THREE.MeshLambertMaterial({ color: c }), K = { coat: m(coat), pants: m(pants), hair: m(hair), skin: m(skin), shoe: m(shoe) }, g = new THREE.Group(), body = new THREE.Group(); g.add(body); const mesh = (geo, mat, x, y, z, par = body) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); par.add(o); return o; };
  const prof = [[0, .0], [.15, .0], [.165, .08], [.16, .2], [.19, .38], [.2, .47], [.15, .55], [.065, .6], [0, .6]].map((a) => new THREE.Vector2(...a)); mesh(new THREE.LatheGeometry(prof, 28).scale(1.08, 1, .7), K.coat, 0, .88, 0);
  mesh(new THREE.CylinderGeometry(.05, .055, .12, 10), K.skin, 0, 1.49, 0); const head = new THREE.Group(); head.position.set(0, 1.62, 0); body.add(head); mesh(new THREE.SphereGeometry(.125, 28, 22).scale(.92, 1.08, 1), K.skin, 0, 0, 0, head); mesh(new THREE.SphereGeometry(.14, 20, 14, 0, 2 * PI, 0, PI * .56).scale(.96, 1.04, 1.04), K.hair, 0, .022, .016, head).rotation.x = .42; for (const s of [-1, 1]) mesh(new THREE.SphereGeometry(.028, 12, 10).scale(.6, 1.15, .9), K.skin, s * .111, -.008, .012, head);
  mesh(new THREE.TorusGeometry(.085, .03, 8, 18).rotateX(PI / 2 - .2), K.coat, 0, 1.455, .012);
  const limb = (r0, r1, len, mat, x, y, par) => { const o = new THREE.Group(); o.position.set(x, y, 0); par.add(o); mesh(new THREE.CapsuleGeometry(r0, len - r0, 5, 12).scale(1, 1, 1), mat, 0, -len / 2, 0, o); return o; };
  const legs = [], arms = []; for (const s of [-1, 1]) { const th = limb(.078, .07, .44, K.pants, s * .088, .9, body), shn = limb(.062, .05, .42, K.pants, 0, -.44, th); mesh(new RoundedBoxGeometry(.11, .085, .25, 3, .035), K.shoe, 0, -.415, -.045, shn); legs.push([th, shn]); const ua = limb(.054, .05, .29, K.coat, s * .222, 1.37, body), fa = limb(.046, .04, .25, K.coat, 0, -.28, ua); mesh(new THREE.SphereGeometry(.045, 10, 8), K.skin, 0, -.29, 0, fa); ua.rotation.z = s * .1; arms.push([ua, fa]); }
  return { g, body, head, legs, arms };
}
// The owl has its own local heading and flight controller.
const human = CHOICE && makeReader({paint: !!PILOT, reduce});
const owl = CHOICE && makeOwl({paint: !!PILOT, reduce});
let me = CHOICE ? (OWL ? owl : human) : makeEthan({standing:true});
const pose = { ...REST, lean: .03, Rc: .35, Lc: .35, el: -.1 }, you = { g: new THREE.Group() };
if (CHOICE) {
  you.g.add(human.root,owl.root);
  owl.root.visible=OWL; human.root.visible=!OWL&&!FP;
  human.setFootstep(onStair => snd.step(onStair ? 'stair' : lvl ? 'wood' : 'tile'));
} else { me.root.position.y = .935; me.root.rotation.y = PI; you.g.add(me.root); }
scene.add(you.g);
if (PEOPLE && !OWL) me.root.visible = false;
const MO = /[?&]mo=1/.test(location.search); // mo=1: the cp13 Meshoptimizer candidates (gltfpack -cc -vpf; ref/avatar/cp13/optimized), with mv=2 on the v4 body only
const withMV0 = (o) => (MV >= 2 ? Object.assign(o, { motion: MV }, o.url === 'models/me-v4.glb' ? { url: 'models/me-v4m.glb', meta: 'models/me-v4m.json' } : {}) : o);
const MO2 = /[?&]mo=2/.test(location.search); // mo=2: the cp14 lightweight candidate (me=lp only): shirt 10k / shoes 3k tris, hidden head skin dropped, 1024 painted maps on desktop and 512 on phones (ref/avatar/cp14/optimized)
const withMV = (o) => { o = withMV0(o); if (MO2 && o.lp && o.url === 'models/me-v4m.glb') { const ph = matchMedia('(max-width: 820px), (pointer: coarse)').matches, C = 'ref/avatar/cp14/optimized/'; const tx = (location.search.match(/[?&]tx=(\d+)/) || [])[1], TX = { 2048: 'paint/me-pilot', 1024: 'paint/me-pilot/m', 512: 'ref/avatar/cp14/paint/s' }; return Object.assign(o, { url: C + (ph ? 'me-v4m-lp-light-m.meshopt.glb' : 'me-v4m-lp-light.meshopt.glb'), lp: (tx ? +tx <= 512 : ph) ? C + 'lp-head-m.meshopt.glb' : 'ref/avatar/cp13/optimized/lp-head.meshopt.glb', paint: TX[tx] || (ph ? 'ref/avatar/cp14/paint/s' : 'paint/me-pilot/m'), paintOnly: ['Body', 'Shirt'] }); } /* tx=2048|1024|512: cp14 texture comparison only */ if (MO && o.url === 'models/me-v4m.glb') { const O = 'ref/avatar/cp13/optimized/'; Object.assign(o, o.lp ? { url: O + 'me-v4m-lp.meshopt.glb', lp: O + 'lp-head.meshopt.glb', paintOnly: ['Body', 'Shirt'] } : { url: O + 'me-v4m.meshopt.glb' }); } return o; }; // mv=2 on the v4 body: the cp13 walk (CMU 02_01, two natural cycles)
let ME = null, meRim = null; if (PAINT && !PLATE && !REAL && !CHOICE) import('./me-model.js').then(({ loadMe, RIM }) => (meRim = RIM, loadMe(scene, withMV(MEV === 'v2' ? { url: 'models/me-v2.glb', meta: 'models/me-v2.json', fps: +((location.search.match(/[?&]step=(\d+)/) || [])[1] || 24), paint: matchMedia('(max-width: 820px), (pointer: coarse)').matches ? 'paint/me-v2/m' : 'paint/me-v2', exposure: renderer.toneMappingExposure, tone: { Body: [.95, .935, .915], Outfit: [.8, .77, .72], Shoes: [.58, .56, .53], shade: .6 } } : MEV === 'v3' ? { url: 'models/me-v3.glb', meta: 'models/me-v3.json', fps: +((location.search.match(/[?&]step=(\d+)/) || [])[1] || 24), own: true, exposure: renderer.toneMappingExposure } : MEV === 'pilot' ? { url: 'models/me-v4.glb', meta: 'models/me-v4.json', fps: +((location.search.match(/[?&]step=(\d+)/) || [])[1] || 24), paint: matchMedia('(max-width: 820px), (pointer: coarse)').matches ? 'paint/me-pilot/m' : 'paint/me-pilot', exposure: renderer.toneMappingExposure, tone: Object.assign({ pilot: true, shade: .8, fill: [.86, .88, .93], tint: .18 }, (location.search.match(/[?&]pl=old/) ? { shade: .66, fill: [.74, .77, .84], tint: .3 } : {})) } : MEV === 'lp' ? { url: 'models/me-v4.glb', meta: 'models/me-v4.json', fps: 24, lp: 'ref/avatar/cp13/model/lp-head.glb', paint: matchMedia('(max-width: 820px), (pointer: coarse)').matches ? 'paint/me-pilot/m' : 'paint/me-pilot', exposure: renderer.toneMappingExposure, tone: { pilot: true, shade: .8, fill: [.86, .88, .93], tint: .18 } } : STYL ? { url: STYL_L ? 'ref/avatar/cp15/optimized/me-v4m-styl-light' + (matchMedia('(max-width: 820px), (pointer: coarse)').matches ? '-m' : '') + '.meshopt.glb' : 'ref/avatar/cp13/optimized/me-v4m.meshopt.glb', meta: 'models/me-v4m.json', fps: 60, paint: STYL_L || matchMedia('(max-width: 820px), (pointer: coarse)').matches ? 'ref/avatar/cp15/paint/styl/m' : 'ref/avatar/cp15/paint/styl', paintOnly: STYL_L ? ['Body', 'Shirt', 'Hair', 'Brows', 'Eyes'] : undefined, exposure: renderer.toneMappingExposure, tone: { pilot: true, shade: .8, fill: [.86, .88, .93], tint: .18, styl: +((location.search.match(/[?&]kwc=([\d.]+)/) || [])[1] ?? .3) } } : MEV === 'v4' ? { url: 'models/me-v4.glb', meta: 'models/me-v4.json', fps: +((location.search.match(/[?&]step=(\d+)/) || [])[1] || 24), own: true, exposure: renderer.toneMappingExposure } : PILOT === 'a' ? { paint: 'paint/essays-char', exposure: renderer.toneMappingExposure } : {})))).then((m) => { ME = m; me.root.visible = false; window.__me = m; }).catch((e) => console.warn('painted Ethan did not load', e));
const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: tex(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, 'rgba(20,8,4,.75)'); g.addColorStop(1, 'rgba(20,8,4,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }, false), transparent: true, depthWrite: false })); blob.position.y = .015; scene.add(blob);
const readers = [[1, 1, 1.1, '#8d4a3a', '#2b1b14', '#8a5a3e'], [-1, 2, -1.1, '#c2a265', '#4a2e1c', '#e0b594'], [1, 3, -1.1, '#3f5872', '#15100e', '#b98560'], [-1, 0, 1.1, '#5d6b4a', '#6b4526', '#e6c0a2'], [1, 4, 1.1, '#75506a', '#1a1210', '#6f452f']].map(([s, r, dz, coat, hair, skin]) => { const p = person({ coat, hair, skin, pants: '#3a3433' }); p.g.position.set(s * (TX + 1.04), -.4, ROWS[r] + dz); p.g.rotation.y = s * PI / 2; for (const [a, b] of p.legs) { a.rotation.x = 1.5; b.rotation.x = -1.5; } for (const [a, b] of p.arms) { a.rotation.x = .75; b.rotation.x = .75; } p.body.rotation.x = -.06; p.head.rotation.x = -.42; scene.add(p.g); // their own open book: the spine points at them, so a page turns from their right to their left
  const bk = new THREE.Group(), pm = new THREE.MeshLambertMaterial({ color: '#f1e6cf', side: THREE.DoubleSide }), leaf = new THREE.PlaneGeometry(.28, .19).rotateX(-PI / 2).translate(0, 0, .095); bk.position.set(s * (TX + .42), .8, ROWS[r] + dz); scene.add(bk);
  bk.add(new THREE.Mesh(new THREE.BoxGeometry(.3, .02, .41), new THREE.MeshLambertMaterial({ color: ['#6b3a2a', '#2c4658', '#38513f', '#7d2f26', '#3a3a52'][r] }))); for (const d of [-1, 1]) { const m = new THREE.Mesh(leaf, pm); m.position.y = .014; m.rotation.y = d > 0 ? 0 : PI; bk.add(m); }
  const turn = new THREE.Group(); turn.position.y = .016; turn.add(new THREE.Mesh(leaf, pm)); turn.rotation.order = 'XYZ'; turn.children[0].rotation.y = s > 0 ? PI : 0; turn.visible = false; bk.add(turn);
  Object.assign(p, { s, turn, look: 0, yaw: 0, pitch: -.42, nod: 9, next: 4 + rnd() * 8, flip: -1, rest: rnd() < .5 }); return p; });

/* ---------- walking ---------- */
const pos = V3(-3.8, 0, 17.8), vel = V3(0, 0, 0); let heading = 0, yaw = 0, dYaw = 0, pitch = 0, phase = 0, gait = 0, near = null, moved = 0, openAt = null, intro = reduce ? 1 : 0;
const keys = new Set(), ALIAS = { KeyW: 'ArrowUp', KeyA: 'ArrowLeft', KeyS: 'ArrowDown', KeyD: 'ArrowRight' }, code = (e) => ALIAS[e.code] || e.code, padB = [...document.querySelectorAll('#pad button')], busy = () => $('reader').open || $('list').open;
const moveKey = k => k.startsWith('Arrow') || (OWL && (k === 'KeyE' || k === 'KeyQ'));
const press = (k, on) => { if (on && k !== 'Space') { path = null; then = null; if (stair && k.startsWith('Arrow')) { stair.auto = false; stair.then = null; } if (sit && moveKey(k)) standUp(); } on ? keys.add(k) : keys.delete(k); padB.find((b) => b.dataset.k === k)?.classList.toggle('on', on); if (on) { intro = Math.max(intro, .999); if (OWL) $('hint').classList.add('off'); } };
let dash = 0, spaceAt = 0, spaceMoved = false; // dash: 0 walking, 1 flat out
addEventListener('keydown', (e) => { if (P && P.key(e)) return; if (busy() || e.metaKey || e.ctrlKey || e.altKey) return; const k = code(e); if (moveKey(k)) { e.preventDefault(); press(k, true); } else if (k.startsWith('Shift')) keys.add('Shift'); else if (k === 'Space' && !e.target.closest?.('button')) { e.preventDefault(); if (!e.repeat) { press('Space', true); spaceAt = performance.now(); spaceMoved = !!path; } } else if (k === 'Enter' && !e.target.closest?.('button')) act(e); });
addEventListener('keyup', (e) => { if (P && P.keyUp(e)) return; const k = code(e); if (moveKey(k)) press(k, false); else if (k.startsWith('Shift')) keys.delete('Shift'); else if (k === 'Space' && keys.has('Space')) { press('Space', false); if (performance.now() - spaceAt < 280 && !spaceMoved && !HOLD) act(e); } }); /* !HOLD: in the air Space is boost, never a tap-to-use */
// Enter, or a quick tap of space: sit, read, or take the stair, whichever is near. Holding space runs, faster the longer it's held
function act(e) { if (sit) { e.preventDefault(); standUp(); } else if (near) { e.preventDefault(); openEssay(near.essay); } else if (seatNear) { e.preventDefault(); goSit(seatNear); } else if (stairNear()) { e.preventDefault(); stairLabel.onclick(); } }
const letGo = () => { for (const k of [...keys]) press(k, false); }; addEventListener('blur', letGo); document.addEventListener('visibilitychange', letGo);
for (const b of padB) { b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); if (b.dataset.k === 'Space') spaceMoved = true; press(b.dataset.k, true); }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => press(b.dataset.k, false)); b.addEventListener('contextmenu', (e) => e.preventDefault()); b.addEventListener('keydown', (e) => { if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); press(b.dataset.k, true); } }); b.addEventListener('keyup', (e) => { if (e.code === 'Enter' || e.code === 'Space') press(b.dataset.k, false); }); }
// drag to look around; a tap on a book opens it
const cv = $('room'), ray = new THREE.Raycaster(); let drag = null;
cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, far: 0 }; cv.setPointerCapture(e.pointerId); cv.classList.add('drag'); });
cv.addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.far += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY; if (FP && P) P.drag(dx, dy); else { const ls = P ? P.ctrl.lookSens : 1; dYaw += dx * .0045 * ls; pitch = clamp(pitch + dy * .0035 * ls, -.35, 1.15); } if (drag.far > 6) intro = Math.max(intro, .999); });
const drop = (e) => { if (P && drag && drag.far < 6 && e.type === 'pointerup' && P.tap(e.clientX, e.clientY)) { drag = null; cv.classList.remove('drag'); return; } if (drag && drag.far < 6 && e.type === 'pointerup') { ray.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), camera); const h = ray.intersectObjects(lit.map((o) => o.mesh))[0], hit = tapAt(ray); if (sit) standUp(); else if (h && hit?.[0] !== 'gallery') goRead(h.object.userData.spot); else if (hit) { const [kind, f, tr] = hit, S = kind === 'floor' && SEATS.find((q) => Math.hypot(f.x - q.x, f.z - q.z) < .75); if (S) goSit(S); else if (kind === 'floor') goTo(f, false); else if (kind === 'gallery') goTo(f, true); else if (lvl) goTo(tr.botOut, false); else goTo(tr.topOut, true); } } drag = null; cv.classList.remove('drag'); }; cv.addEventListener('pointerup', drop); cv.addEventListener('pointercancel', drop);
const R = .3;
/* standing and walking NPCs as circles, only those on the visitor's own floor (0 hall, 1 gallery) */
/* a person's body is a small hard core (.38 m centre to centre) that only stops the visitor's own step into it: it never
   pushes the visitor (a person who walks up to a visitor standing still stops by themselves, library-npc-life.js) */
const NPC_CORE = .38;
function pushNPC(p, up, ox, oz) { if (!cast || ox === undefined) return; const mx = p.x - ox, mz = p.z - oz; if (mx * mx + mz * mz < 1e-10) return;
  for (const [cx, cz, cr, cl] of cast.obstacles) { if ((cl ? 1 : 0) !== up) continue; const m = Math.min(NPC_CORE, cr + R - .04), d = Math.hypot(p.x - cx, p.z - cz); if (d >= m) continue;
    const d0 = Math.hypot(ox - cx, oz - cz); if (d >= d0 || d0 < 1e-4) continue; const nx = (ox - cx) / d0, nz = (oz - cz) / d0, inn = (p.x - ox) * nx + (p.z - oz) * nz; if (inn < 0) { p.x -= nx * inn; p.z -= nz * inn; } } }
function collide(p, ox, oz) {
  for (const [x0, x1, z0, z1] of SOLID) { const a = x0 - R, b = x1 + R, c = z0 - R, d = z1 + R; if (p.x > a && p.x < b && p.z > c && p.z < d) { const o = [p.x - a, b - p.x, p.z - c, d - p.z], i = o.indexOf(Math.min(...o)); if (i === 0) p.x = a; else if (i === 1) p.x = b; else if (i === 2) p.z = c; else p.z = d; } }
  for (const [x, z, r] of CIRC) { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz), m = r + R - .04; if (d < m && d > 1e-4) { p.x = x + dx / d * m; p.z = z + dz / d * m; } }
  for (const [cx, cz, c, s, hx, z0, z1] of LOW) { const dx = p.x - cx, dz = p.z - cz, m = .18; let lx = c * dx - s * dz, lz = s * dx + c * dz; const nx = clamp(lx, -hx, hx), nz = clamp(lz, z0, z1), ex = lx - nx, ez = lz - nz, d = Math.hypot(ex, ez); if (d >= m) continue;
    if (d > 1e-4) { lx = nx + ex / d * m; lz = nz + ez / d * m; } else { const o = [lx + hx, hx - lx, lz - z0, z1 - lz], i = o.indexOf(Math.min(...o)); if (i === 0) lx = -hx - m; else if (i === 1) lx = hx + m; else if (i === 2) lz = z0 - m; else lz = z1 + m; }
    p.x = cx + c * lx + s * lz; p.z = cz - s * lx + c * lz; }
  pushNPC(p, 0, ox, oz);
  p.x = clamp(p.x, -W + .75, W - .75); p.z = clamp(p.z, -L - 5.5, L + 5.5);
}
// can you stand here? (a little extra room so paths keep clear of corners)
const free = (x, z, pad = .08) => { if (Math.abs(x) > W - .75 || Math.abs(z) > L + 5.5) return false; for (const [x0, x1, z0, z1] of SOLID) if (x > x0 - R - pad && x < x1 + R + pad && z > z0 - R - pad && z < z1 + R + pad) return false; for (const [cx, cz, r] of CIRC) if (Math.hypot(x - cx, z - cz) < r + R + pad - .04) return false; for (const o of LOW) if (lowD(o, x, z) < .16 + pad) return false; return true; };
const lowD = ([cx, cz, c, s, hx, z0, z1], x, z) => { const dx = x - cx, dz = z - cz, lx = c * dx - s * dz, lz = s * dx + c * dz; return Math.hypot(Math.max(Math.abs(lx) - hx, 0), Math.max(z0 - lz, lz - z1, 0)); };
const clear = (a, b, f = free) => { const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / .1); for (let i = 1; i <= n; i++) if (!f(a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n)) return false; return true; };
/* tap to walk: a grid search around the furniture, then the corners pulled tight */
const G = .25, GX = Math.ceil(2 * W / G) + 1, GZ = Math.ceil(2 * (L + 7) / G) + 1, gx = (i) => -W + i * G, gz = (j) => -(L + 7) + j * G;
const OPEN = new Map(); const grid = (f) => { let o = OPEN.get(f); if (!o) { o = new Uint8Array(GX * GZ); for (let j = 0; j < GZ; j++) for (let i = 0; i < GX; i++) o[j * GX + i] = f(gx(i), gz(j)) ? 1 : 0; OPEN.set(f, o); } return o; };
function route(from, to, f = free) {
  const o = grid(f), cell = (p) => [clamp(Math.round((p.x + W) / G), 0, GX - 1), clamp(Math.round((p.z + L + 7) / G), 0, GZ - 1)], near = ([i, j]) => { let best = null, bd = 1e9; for (let dj = -8; dj <= 8; dj++) for (let di = -8; di <= 8; di++) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= GX || b >= GZ || !o[b * GX + a]) continue; const d = di * di + dj * dj; if (d < bd) { bd = d; best = [a, b]; } } return best; };
  const s = near(cell(from)), e = near(cell(to)); if (!s || !e) return null; const S = s[1] * GX + s[0], E = e[1] * GX + e[0], g = new Float32Array(GX * GZ).fill(1e9), came = new Int32Array(GX * GZ).fill(-1), heap = [[0, S]]; g[S] = 0;
  const h = (k) => Math.hypot(k % GX - e[0], (k / GX | 0) - e[1]);
  while (heap.length) { let bi = 0; for (let i = 1; i < heap.length; i++) if (heap[i][0] < heap[bi][0]) bi = i; const [, k] = heap[bi]; heap[bi] = heap[heap.length - 1]; heap.pop(); if (k === E) break; const i = k % GX, j = k / GX | 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { if (!di && !dj) continue; const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= GX || b >= GZ) continue; const n = b * GX + a; if (!o[n] || (di && dj && (!o[j * GX + a] || !o[b * GX + i]))) continue; const c = g[k] + (di && dj ? 1.414 : 1); if (c < g[n]) { g[n] = c; came[n] = k; heap.push([c + h(n), n]); } } }
  if (came[E] < 0 && E !== S) return null; const pts = []; for (let k = E; k !== -1; k = came[k]) pts.unshift(V3(gx(k % GX), 0, gz(k / GX | 0))); if (f(to.x, to.z)) pts.push(V3(to.x, 0, to.z));
  const out = [V3(from.x, 0, from.z)]; let a = 0; while (a < pts.length - 1) { let b = pts.length - 1; while (b > a + 1 && !clear(a ? pts[a] : out[0], pts[b], f)) b--; out.push(pts[b]); a = b; } return out.slice(1);
}
let path = null, then = null, stuckT = 0, replT = 0, stuckRe = false;
function replan(f) { const end = path[path.length - 1], r = route(pos, end, f); if (r && r.length) { const last = r[r.length - 1]; if (last.distanceTo(end) > .01) r.push(end.clone()); if (lvl) for (const q of r) q.y = GLY; path = r; } }
const ring = new THREE.Mesh(new THREE.RingGeometry(.2, .26, 40).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: '#fff1d6', transparent: true, opacity: 0, depthWrite: false })); ring.position.y = .02; scene.add(ring);
function walkTo(p, after = null, exact = false) { pre = null; const r = route(pos, p); if (r && exact && (!r.length || r[r.length - 1].distanceTo(V3(p.x, 0, p.z)) > .01)) r.push(V3(p.x, 0, p.z)); if (!r || !r.length) { if (after) after(); return; } path = r; then = after; const end = r[r.length - 1]; ring.position.set(end.x, .02, end.z); ring.userData.on = !after; intro = Math.max(intro, .999); $('hint').classList.add('off'); }
const goRead = (o) => { if ((!OWL || pos.y<2.2) && !lvl && !stair && Math.hypot(pos.x - o.stand.x, pos.z - o.stand.z) < .5) { openEssay(o.essay); return; } goTo(o.stand, false, () => openEssay(o.essay)); };

/* ---------- reading ---------- */
const reader = $('reader'), list = $('list'); if (matchMedia('(pointer: coarse)').matches) $('hint').textContent = 'Tap anywhere to walk there, or hold Run to go faster. Drag to look around.';
function controls(){
  if (!CHOICE) return;
  const touch = matchMedia('(pointer: coarse)').matches;
  $('characterBar').hidden = false;
  for (const b of $('characterBar').querySelectorAll('[data-character]'))
    b.setAttribute('aria-pressed',String(b.dataset.character === curC()));
  $('hint').textContent = OWL ? (touch ? 'Tap to fly. Hold Rise or Lower to change height.' :
    'Click or use arrows to fly. E rises, Q lowers. Hold space to boost.') :
    (touch ? 'Tap to walk or open an essay. Drag to look around.' :
    'Click or use arrows to walk. Hold space to run. Drag to look around.');
  $('pad').setAttribute('aria-label', OWL ? 'Flight controls' : 'Walking controls');
  for (const b of padB) {
    if (b.classList.contains('altitude')) b.hidden = !OWL;
    if (b.dataset.k === 'ArrowUp') b.setAttribute('aria-label', OWL ? 'Fly forward' : 'Walk forward');
    if (b.dataset.k === 'ArrowDown') b.setAttribute('aria-label', OWL ? 'Fly back' : 'Walk back');
    if (b.dataset.k === 'Space') {
      b.setAttribute('aria-label', OWL ? 'Hold to boost' : 'Hold to run');
      b.querySelector('span').textContent = OWL ? 'Boost' : 'Run';
    }
  }
}
controls();
$('characterBar').addEventListener('click', (event) => {
  const button = event.target.closest('[data-character],[data-view]'); /* data-view: the Rowan / first-person view button (character-menu.js) */
  if (!CHOICE || !button) return;
  const next = button.dataset.character || button.dataset.view;
  if (next !== 'rowan' && next !== 'first') return; /* Rowan and the first-person view are the only choices (2026-12-25) */
  if (event.detail) button.blur();
  if (next === 'rowan' && !(window.__chars && window.__chars.rowan)) return;
  if (curC() === next) return; const wasFP = FP, prevC = curC();
  letGo();
  if (sit) pos.copy(sit.origin);
  if (stair) pos.copy(stair.s > stair.len/2 ? stair.tr.top : stair.tr.bot);
  sit = stair = path = then = preSit = pre = hold = dz = near = seatNear = null;
  pitch = dYaw = dash = stuckT = hand = slow = softL = 0;
  preOn = preWas = false;
  camV.set(0,0,0); lookV.set(0,0,0);
  ring.userData.on = false;
  OWL = next === 'owl'; FP = PLAY && next === 'first'; ROWAN = next === 'rowan';
  if (!OWL) {
    // Switching while hovering places the reader on a reachable surface.
    // Search a circle around the owl so a desk can't trap the new model.
    const high = pos.y >= GLY-.05 && (pos.x >= GLX-.4 || Math.abs(pos.z)>L+.6);
    const valid = high ? freeU : free;
    let found = valid(pos.x,pos.z);
    for (let r=.1; !found && r<=4; r+=.1) for (let i=0; i<48; i++){
      const x = pos.x + r*Math.cos(i*PI/24), z = pos.z + r*Math.sin(i*PI/24);
      if (valid(x,z)) { pos.x=x; pos.z=z; found=true; break; }
    }
    if (!found) pos.set(0,0,15.2);
    lvl = found && high ? 1 : 0;
    pos.y = lvl*GLY;
    if (lvl && Math.abs(pos.z)<L-1.25) yaw=balconySide(yaw)>0 ? 0 : PI;
    human.directed=false;
    human.reset();
  }
  air.reset();
  if (OWL) owl.reset(Math.atan2(cam.x-pos.x,cam.z-pos.z));
  me = OWL ? owl : human;
  owl.root.visible = OWL; human.root.visible = !OWL && !FP; if (wasFP && !FP && !OWL) heading = yaw; if (P) P.switched(next);
  controls();
  $('hint').classList.remove('off'); moved = 0; intro = 1;
  try { localStorage.setItem(PLAY ? 'essays.play.character' : 'essays.character',next); } catch {}
  const url = new URL(location.href);
  url.searchParams.set('me',next);
  history.replaceState(history.state,'',url);
  window.dispatchEvent(new CustomEvent('character:switched', { detail: { from: prevC, to: next } }));
});
function show(essay) { reader.querySelector('.meta').textContent = `${essay.tag} · ${essay.date} · ${essay.time}`; $('readH').textContent = essay.title; reader.querySelector('.reader-body').innerHTML = essay.body; if (list.open) list.close(); letGo(); openAt = SPOTS.find((o) => o.essay === essay) || null; if (openAt) snd.rustle(openAt.book.x, openAt.book.y, openAt.book.z, 1); if (!reader.open) reader.showModal(); reader.scrollTop = 0; $('hint').classList.add('off'); intro = 1; }
const openEssay = (essay) => { if (location.hash !== '#' + essay.slug) history.pushState(null, '', '#' + essay.slug); show(essay); };
const fromHash = () => { const e = ESSAYS.find((x) => '#' + x.slug === location.hash); if (e) show(e); else if (reader.open) reader.close(); };
addEventListener('popstate', fromHash); reader.addEventListener('close', () => { openAt = null; if (location.hash) history.replaceState(null, '', location.pathname + location.search); }); for (const b of document.querySelectorAll('dialog .close')) b.onclick = () => b.closest('dialog').close(); for (const d of [reader, list]) d.addEventListener('click', (e) => { if (e.target === d && e.offsetX < 0 | (d === list && (e.offsetY < 0 || e.offsetX > d.offsetWidth || e.offsetY > d.offsetHeight))) d.close(); });
$('listBtn').onclick = () => { letGo(); list.showModal(); };
// sound starts off; the choice is remembered, but a browser only lets it play after a click or a key press
const sBtn = $('soundBtn'); let soundOn = false; try { soundOn = localStorage.getItem('essays-sound') === '1'; } catch { /* private mode */ }
const showSound = () => { sBtn.setAttribute('aria-pressed', String(soundOn)); sBtn.title = soundOn ? 'Sound is on' : 'Sound is off'; }; showSound();
sBtn.onclick = () => { soundOn = !soundOn; snd.enable(soundOn); showSound(); try { localStorage.setItem('essays-sound', soundOn ? '1' : '0'); } catch { /* private mode */ } };
if (soundOn) { const go = () => { if (soundOn && !snd.on) snd.enable(true); }; addEventListener('pointerdown', go, { once: true }); addEventListener('keydown', go, { once: true }); }
for (const e of ESSAYS) { const li = document.createElement('li'), b = document.createElement('button'), s = document.createElement('span'); b.type = 'button'; b.textContent = e.title; s.textContent = `${e.date} · ${e.time}`; b.append(s); b.onclick = () => openEssay(e); li.append(b); list.querySelector('ul').append(li); }
for (const o of lit) { const b = document.createElement('button'), s = document.createElement('span'); b.type = 'button'; b.textContent = o.essay.title; s.textContent = matchMedia('(pointer: coarse)').matches ? 'Tap to read' : 'Click or press Enter to read'; b.append(s); b.onclick = () => goRead(o); $('labels').append(b); o.label = b; }

/* ---------- picture ---------- */
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: REAL ? 2 : 4 })); composer.addPass(new RenderPass(scene, camera)); const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .32, .6, .95); composer.addPass(bloom); composer.addPass(new OutputPass()); const ink = addInk(composer, camera, { fade: [40, 110] }); if (ink && (PLATE || PILOT)) ink.enabled = false;
bloom.materialHighPassFilter.fragmentShader = bloom.materialHighPassFilter.fragmentShader.replace('texture2D( tDiffuse, vUv );', 'texture2D( tDiffuse, vUv );if(!(dot(texel.xyz,vec3(1.))<9999.))texel=vec4(0.,0.,0.,1.);'); // one invalid pixel must never spread through the glow
let SHARP = 1; /* 1, .85 or .7: how much of the full sharpness this computer can keep smooth (tuneSharp) */
const size = () => { const w = innerWidth, h = innerHeight, d = Math.max(Math.min(1, devicePixelRatio), Math.min(devicePixelRatio, w < 700 ? 1.5 : 1.75) * SHARP); renderer.setPixelRatio(d); renderer.setSize(w, h, false); composer.setPixelRatio(d); composer.setSize(w, h); camera.aspect = w / h; camera.fov = w < h ? 70 : 58; camera.updateProjectionMatrix(); }; addEventListener('resize', size); size();
/* if the picture keeps falling behind (a typical frame over 1/42 s for about a second and a half), draw it slightly softer; one step at a time, and try the sharper step again once after 20 smooth seconds */
const TS = { a: [], cool: 0, tried: false }; const tuneSharp = (ms, now) => { if (!REAL || window.__snap || document.hidden || now < 9000 || ms > 250) { TS.a.length = 0; return; } if (now < TS.cool) return; TS.a.push(ms); if (TS.a.length < 60) return; const m = TS.a.sort((x, y) => x - y)[30]; TS.a = [];
  if (m > 24 && SHARP > .7) { SHARP = SHARP > .9 ? .85 : .7; TS.cool = now + 1500; TS.good = now; size(); } else if (m > 18) TS.good = now; else if (SHARP < 1 && !TS.tried && now - TS.good > 20000) { TS.tried = true; SHARP = SHARP < .8 ? .85 : 1; TS.cool = now + 1500; size(); } };
const cam = V3(0, 2, 19), look = V3(0, 3, 0), wantC = V3(0, 0, 0), wantL = V3(0, 0, 0), tmp = V3(0, 0, 0); let first = true, idle = 0, cut = false; // cut: jump straight to the new shot this frame addEventListener('resize', () => { idle = 0; });
// the camera never ends up inside a wall: it slides in along the line toward you until the view is clear
const camBlocked = (x, y, z) => Math.abs(x) > W - .45 || (x > GLX - .15 && Math.abs(y - GLY + .05) < .42 && Math.abs(z) < GLZ) || (Math.hypot(x - STC.x, z - STC.z) < STR + .2 && y < GLY + 1.3) || Math.abs(z) > L + 5.8 || WALLS.some(([a, b, c, d, y0, y1]) => x > a - .22 && x < b + .22 && z > c - .22 && z < d + .22 && y > y0 - .1 && y < y1);
const DOORC = V3(6.0, GLY + 2.0, L - 5.5), DOORL = V3(7.6, GLY + 1.0, L + .5), DOUTC = V3(4.8, GLY + 2.2, L - 1.2), DOUTL = V3(7.3, GLY + 1.0, L - 9), _dl = V3(0, 0, 0), _dz = V3(0, 0, 0); // the balcony camera that watches the south door (mirrored for the north)
const _h = V3(0, 0, 0), _p = V3(0, 0, 0), _lv = V3(0, 0, 0); function boom(c) { _h.set(pos.x, pos.y + 1.6, pos.z); let ok = _h.clone(); for (let i = 1; i <= 20; i++) { _p.copy(_h).lerp(c, i / 20); if (camBlocked(_p.x, _p.y, _p.z)) break; ok.copy(_p); } c.copy(ok); }

// how far the camera can stand back from his head at angle a before something blocks it; and the angle nearest a where it can stand back at least 2.2 m
function roomLen(a, back) { const fx = -Math.sin(a), fz = -Math.cos(a), y = pos.y + 1.8; let ok = 0; for (let i = 1; i <= 12; i++) { const d = back * i / 12; if (camBlocked(pos.x - fx * d, y, pos.z - fz * d)) break; ok = d; } return ok; }
function roomy(a, back) { const need = 2.2; if (roomLen(a, back) >= need) return a; let best = a, bl = -1; for (let i = 1; i <= 24; i++) for (const sg of [1, -1]) { const c = a + sg * i * PI / 24, l = roomLen(c, back); if (l >= need) return c; if (l > bl) { bl = l; best = c; } } return best; }

/* ---------- sitting by the fire ---------- */
let sit = null, seatNear = null, slow = 0; // sit: { s: the seat, k: 0 standing .. 1 settled, out: getting up }
// painted look, the reading-room stairs: the camera's long moves there (out to a still shot, back in to him) ease in and out on a spring with a top speed, instead of starting at full speed
let hold = null, hand = 0, pre = null, preOn = false, preWas = false, dz = null, doorOn = false; const camV = V3(0, 0, 0); let softL = 0, fsU = 0; const lookV = V3(0, 0, 0); // softL: after the fireside chair, the aim eases off from rest too; fsU: how far the camera's move to that chair has got // pre: walking up on a reading room's gallery to its stair top, to go down: the camera takes the stair's upper shot early, so the climb starts in it // hold: after the climb the still shot stays on him while he walks toward it; hand: seconds left of the spring after it lets go
function damp(c, t, v, st, dt, max) { const om = 2 / st, x = om * dt, ex = 1 / (1 + x + .48 * x * x + .235 * x * x * x); let dx = c.x - t.x, dy = c.y - t.y, dz = c.z - t.z; const m = max * st, l = Math.hypot(dx, dy, dz); if (l > m) { dx *= m / l; dy *= m / l; dz *= m / l; }
  const qx = (v.x + om * dx) * dt, qy = (v.y + om * dy) * dt, qz = (v.z + om * dz) * dt; v.set((v.x - om * qx) * ex, (v.y - om * qy) * ex, (v.z - om * qz) * ex);
  const ox = c.x - dx + (dx + qx) * ex, oy = c.y - dy + (dy + qy) * ex, oz = c.z - dz + (dz + qz) * ex; if ((t.x - c.x) * (ox - t.x) + (t.y - c.y) * (oy - t.y) + (t.z - c.z) * (oz - t.z) > 0) { c.copy(t); v.set(0, 0, 0); } else c.set(ox, oy, oz); }
// painted look: he stands where his feet will be once seated (the clip carries his hips back onto the seat), so nothing slides
const seatFeet = (S) => { const [bx, by] = (ME && ME.meta.book && ME.meta.book.seated_pelvis_xy) || [-.05, .38], h = S.r, lx = -bx, lz = by; return V3(S.x + S.fx * .07 - (lx * Math.cos(h) + lz * Math.sin(h)), 0, S.z + S.fz * .07 - (-lx * Math.sin(h) + lz * Math.cos(h))); };
let preSit = null; // mv=2: at the chair he first turns his back to it, stepping on the spot, then sits
const goSit = (S) => goTo(ME ? seatFeet(S) : V3(S.x + S.fx * .78, 0, S.z + S.fz * .78), false, () => { if ((MV >= 2 || PEOPLE) && ME && !preSit && Math.abs(angle(S.r - heading)) > .06) { preSit = S; return; } sit = { s: S, origin: pos.clone(), k: 0, out: false, cs: (cam.x - S.x) * S.fz - (cam.z - S.z) * S.fx < 0 ? -1 : 1, c0: cam.clone(), l0: look.clone() }; $('hint').classList.add('off'); if (!OWL) snd.thump(S.x, .5, S.z, 1.1); }, true);
const standUp = () => { if (sit && !sit.out) { sit.out = true; yaw = CHOICE ? (sit.cs > 0 ? .14 : PI - .14) : sit.s.r + (FS_ON && sit.s === SEATS[0] ? .95 : 0); dYaw = 0; pitch = 0; } }; // the fireside chair: come out to a three-quarter view from the open side, not straight behind him (a reading table and its lamp stand there)
const seatLabel = document.createElement('button'); seatLabel.type = 'button'; seatLabel.className = 'seat'; seatLabel.hidden = true; seatLabel.onclick = () => (sit ? standUp() : seatNear && goSit(seatNear)); $('labels').append(seatLabel);
const angle = (a) => ((a + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI;
function stepSit(dt) {
  if (CHOICE) {
    if (ME) {
      const {s,out} = sit;
      sit.k = clamp(sit.k + (out ? -1 : 1)*dt / ME.dur(out ? 'stand_up' : 'sit_down'));
      heading += angle(s.r - heading) * (1 - Math.exp(-dt * 9));
      pos.lerp(seatFeet(s), 1 - Math.exp(-dt * 10));
      vel.set(0,0,0);
      if (out && !sit.k) { sit = null; air.reset(); }
      return;
    }
    const {s, origin, out} = sit;
    sit.k = clamp(sit.k + (out ? -1 : 1) * dt / 1.18);
    const u = ss(.08, .81, sit.k);
    pos.set(origin.x + (s.x + s.fx * .22 - origin.x) * u, 0,
            origin.z + (s.z + s.fz * .22 - origin.z) * u);
    heading += angle(s.r - heading) * (1 - Math.exp(-dt * 8));
    vel.set(0, 0, 0);
    if (OWL) me.speed = 0;
    if (out && sit.k <= 0) { sit = null; air.reset(); }
    return;
  }
  const S = sit.s; sit.k = clamp(sit.k + (sit.out ? -1 : 1) * dt / (ME ? ME.dur(sit.out ? 'stand_up' : 'sit_down') : 1.4)); const a = ss(0, .4, sit.k), b = ss(.25, 1, sit.k);
  heading += angle(S.r - heading) * a * (1 - Math.exp(-dt * 9)); // turn your back to the chair
  const back = .06; if (ME && MV >= 2) pos.lerp(seatFeet(S), 1 - Math.exp(-dt * 10)); else if (ME) pos.copy(seatFeet(S)); /* mv=2 (cp14): ease the last few cm onto the seat mark; the snap skidded the planted feet ~7 cm in two frames */ else pos.set(S.x + S.fx * (.78 - (.78 + back) * b), 0, S.z + S.fz * (.78 - (.78 + back) * b)); vel.set(0, 0, 0); gait = 0;
  for (const [i] of [[0], [1]]) { const [th, shn] = me.legs[i]; th.rotation.x = (-PI / 2 + .1) * b - .04 * (1 - b); th.rotation.y = (i ? 1 : -1) * .07 * b; shn.rotation.x = (PI / 2 - .05) * b + .06 * (1 - b); }
  for (const [k, A] of [[-1, 'R'], [1, 'L']]) { pose[A + 'x'] = k * (.235 + .13 * b); pose[A + 'y'] = -.05 + .21 * b; pose[A + 'z'] = .03 + .13 * b; pose[A + 'Nx'] = -k * (1 - b); pose[A + 'Ny'] = -b; pose[A + 'Nz'] = .2 * (1 - b); pose[A + 'c'] = .35 + .2 * b; }
  pose.rise = 0; pose.lean = .03 - .13 * b; pose.roll = 0; pose.hx += (-.05 * b - pose.hx) * Math.min(1, dt * 4); pose.lid = .32 * b; pose.mc = .5 + .32 * b; me.root.position.y = .935 - (.935 - .57) * b;
  if (sit.out && sit.k <= 0) { if (FS_ON && sit.s === SEATS[0] && sit.rel == null) { yaw = Math.atan2(cam.x - pos.x, cam.z - pos.z); dYaw = 0; pitch = 0; hand = 2.5; camV.set(0, 0, 0); softL = 2.5; lookV.set(0, 0, 0); } sit = null; slow = 1.5; me.root.position.y = .935; pose.lid = 0; pose.mc = .5; for (const [th] of me.legs) th.rotation.y = 0; }
}
/* ---------- the stair: one winding track between the floor and the gallery ---------- */
let lvl = 0, stair = null; // lvl: 0 on the floor, 1 on the gallery; stair: where you are on the track, which way you're going, what happens at the end
const hyp = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), _cb = V3(0, 0, 0);
const TRACKS = [{ pts: [STB0, STB, ...Array.from({ length: 73 }, (_, k) => helix(k / 72)), STT, STT2], bot: STB, top: STT, botOut: V3(STB0.x - .3, 0, STB0.z + .9), topOut: STT2, inB: (x, z) => -z > .5, inT: (x) => -x > .5, box: new THREE.Box3(V3(STC.x - STR, 0, STC.z - STR), V3(STC.x + STR, GLY + 1.2, STC.z + STR)) }];
for (const e of [-1, 1]) { // the straight flights in the reading rooms: up along the back wall, off at the landing, a turn into the gallery
  const zc = e * (L + 5.05), x0 = .8, x1 = -6.2, d = V3(x1 - x0, GLY, 0).normalize(), top = V3(-6.7, GLY, zc);
  const sx = PAINT ? (x0 - x1) / 36 : 0; // painted look: the walking line runs through the tread tops' centres, half a tread lower down the room, so feet land on treads
  const loC = V3(6, 1.9, e * 21.6), loAt = V3(-6, 1.9, e * 24.5), hiC = V3(6.5, 7.1, e * 23.2), hiAt = V3(-6, 6.5, e * 23); // where the painted views p10/p11 (below) and p14/p15 (above) stand and look: from there the paint is exactly as painted
  TRACKS.push({ dUp: d, zc, shot: (h) => (h ? [hiC, hiAt] : [loC, loAt]), pts: [V3(2.5, 0, zc), V3(1.5, 0, zc), ...Array.from({ length: 13 }, (_, k) => V3(x0 + sx + (x1 - x0) * k / 12, GLY * k / 12, zc)), top, V3(-7.3, GLY, e * (L + 4.2))], bot: V3(1.5, 0, zc), top, botOut: V3(2.6, 0, e * (L + 4.4)), topOut: V3(-7.3, GLY, e * (L + 4.2)), inB: (x) => -x > .5, inT: (x) => x > .5,
    box: new THREE.Box3(V3(x1, 0, zc - .6), V3(x0, GLY + 1.2, zc + .6)),
    cam: PAINT ? (C, Lk) => { // painted look: two still cameras standing where this room was painted from, one down in the room and one up on the gallery floor, cutting from one to the other as his head passes through the floor
      const S = stair, h = S.hi === undefined ? pos.y > 3.85 : pos.y > (S.hi ? 3.75 : 3.95); if (S.hi !== undefined && h !== S.hi) cut = true; S.hi = h; // the cut comes once head and shoulders are through the floor
      const f = camera.aspect < 1 ? .9 : .35; Lk.set(pos.x, pos.y + 1.2, pos.z); if (h) { C.copy(hiC); Lk.lerp(hiAt, 1 - f); } else { C.copy(loC); Lk.lerp(loAt, 1 - f); } } // framed as the painting was, turned a little toward him (on a phone, all the way)
      : (C, Lk) => { const up = clamp(pos.y / 2); C.set(pos.x - d.x * 2.4, pos.y + 1.5 - up, zc - e * .35); Lk.set(pos.x + d.x * 1.2, pos.y + 1.15 + d.y * 1.2, pos.z); } }); // a camera a step behind and below, kept inside the stairwell
}
// the way onto the spiral: a fan about 3 m wide in front of the first step, for anyone heading roughly toward it
const atFoot = (dx, dz) => { const x = STC.x - STW - pos.x, z = STC.z - pos.z, d = Math.hypot(x, z); return pos.z > STC.z + .5 && d < 2.3 && Math.abs(x) < 1.75 && (dx * x + dz * z) / d > .72; };
function climb(dir, auto = false, after = null, tr = null) { pre = null;
  tr = tr || TRACKS.reduce((b, t) => (hyp(pos, dir > 0 ? t.bot : t.top) < hyp(pos, dir > 0 ? b.bot : b.top) ? t : b));
  let pts = tr.pts.map((p) => p.clone());
  if (dir > 0 && tr === TRACKS[0]) { // onto the spiral from anywhere in front of it: one smooth curve that leaves the way he is already going and meets the first step square on (2026-12-30)
    const e = pts[2], v = Math.hypot(vel.x, vel.z), hx = v > .2 ? vel.x / v : -Math.sin(heading), hz = v > .2 ? vel.z / v : -Math.cos(heading), d = Math.hypot(e.x - pos.x, e.z - pos.z), k = d * .42, C = [];
    for (let i = 0; i < 24; i++) { const u = i / 24, a = (1 - u) ** 3, b = 3 * u * (1 - u) ** 2, c = 3 * u * u * (1 - u), f = u ** 3; C.push(V3(a * pos.x + b * (pos.x + hx * k) + c * e.x + f * e.x, 0, a * pos.z + b * (pos.z + hz * k) + c * (e.z + k) + f * e.z)); }
    for (const p of C) p.y = e.y * ss(.4, 0, Math.hypot(p.x - e.x, p.z - e.z)); pts = [...C, ...pts.slice(2)]; slow = Math.max(slow, 1.6);
  } else if (dir > 0) pts[0].set(pos.x, 0, pos.z); else pts[pts.length - 1].set(pos.x, GLY, pos.z);
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
  stair = { tr, pts, cum, len: cum[cum.length - 1], s: dir > 0 ? 0 : cum[cum.length - 1], dir, v: Math.hypot(vel.x, vel.z) * dir, auto, then: after, prev: 1 }; path = null; then = null; vel.set(0, 0, 0); ring.userData.on = false; $('hint').classList.add('off');
}
const onTrack = (s, out) => { const { pts, cum } = stair; let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const f = clamp((s - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1])); return out.copy(pts[i - 1]).lerp(pts[i], f); };
function walkG(p, after = null) { pre = null; const r = route(pos, p, freeU); if (!r || !r.length) { if (after) after(); return; } for (const q of r) q.y = GLY; path = r; then = after; const end = r[r.length - 1]; ring.position.set(end.x, GLY + .02, end.z); ring.userData.on = !after; intro = Math.max(intro, .999); $('hint').classList.add('off'); }
// go anywhere: up or down whichever stair makes the shorter trip, if the place is on the other floor
const via = (to, up) => TRACKS.reduce((b, t) => { const c = up ? hyp(pos, t.bot) + hyp(t.top, to) : hyp(pos, t.top) + hyp(t.bot, to); return !b || c < b.c ? { t, c } : b; }, null).t;
const air = makeFlight({pos,vel,free,freeU,GLY,GLX,STC,W,L,TX,ROWS});
function goTo(p, up, after = null, exact = false) {
  if (OWL) {
    path=air.route(p,up); then=after;
    const end=path[path.length-1];
    ring.position.set(end.x,end.y+.025,end.z); ring.userData.on=!after;
    $('hint').classList.add('off'); intro=1; return;
  }
  if (stair) { stair.auto = true; stair.dir = up ? 1 : -1; stair.then = () => goTo(p, up, after, exact); return; }
  if (!lvl && up) { const t = via(p, true); walkTo(t.bot, () => climb(1, true, () => walkG(p, after), t)); }
  else if (lvl && !up) { const t = via(p, false); walkG(t.top, () => climb(-1, true, () => walkTo(p, after, exact), t)); pre = PAINT && t.cam && path ? t : null; }
  else if (lvl) walkG(p, after); else walkTo(p, after, exact);
}
const _q = V3(0, 0, 0), _q2 = V3(0, 0, 0);
function stepStair(dt, iy, talk) {
  const S = stair; if (iy < 0 && S.prev >= 0) { S.dir = -S.dir; S.auto = false; S.then = null; } S.prev = iy; // back turns you round, like on the floor
  const fast = keys.has('Shift') ? 1.6 : 1 + dash * .9, want = talk ? 0 : iy ? S.dir * SPD.stair * fast : S.auto ? S.dir * SPD.stair : 0; S.v += (want - S.v) * (1 - Math.exp(-dt * 6));
  const was = S.s; S.s = clamp(S.s + S.v * dt, 0, S.len); onTrack(S.s, pos); onTrack(clamp(S.s + (S.v >= 0 ? .25 : -.25), 0, S.len), _q2);
  const dx = _q2.x - pos.x, dz = _q2.z - pos.z; if (Math.abs(S.v) > .05 && Math.hypot(dx, dz) > .02) heading += angle(Math.atan2(-dx, -dz) - heading) * (1 - Math.exp(-dt * 10));
  const real = Math.abs(S.s - was) / Math.max(dt, 1e-4);
  if ((S.s >= S.len && S.v > 0) || (S.s <= 0 && S.v < 0)) { // off the stair
    lvl = S.s > 0 ? 1 : 0; pos.y = lvl ? GLY : 0; const f = S.then; stair = null; const keyed = keys.has('ArrowUp') || keys.has('ArrowDown'); yaw = heading; if (PAINT && !PLAIN && S.tr.cam) { if (keyed) hand = 2.5; else hold = { c: S.tr.shot(S.hi)[0], at: S.tr.shot(S.hi)[1], t: 0, still: 0 }; } dYaw = 0; pitch = 0; slow = 1.5; // painted look, a tap: the still shot stays on him; arrow keys: forward stays the way he faces
    if (f) f();
  }
  return real;
}
const stairLabel = document.createElement('button'); stairLabel.type = 'button'; stairLabel.className = 'seat'; stairLabel.hidden = true; $('labels').append(stairLabel);
stairLabel.onclick = () => { if (stair) return; const t = stairNear() || TRACKS[0]; if (lvl) goTo(t.botOut, false); else goTo(t.topOut, true); };
const stairNear = () => (OWL || stair || sit || openAt || path) ? null : TRACKS.find((t) => (lvl ? hyp(pos, t.top) < 2.2 : hyp(pos, t.bot) < 2.4)) || null;
const GBOX = new THREE.Box3(V3(GLX - .12, GLY - .45, -GLZ), V3(W, GLY + 1.1, GLZ)), GBOXES = [GBOX, ...[-1, 1].map((e) => new THREE.Box3(V3(-W, GLY - .3, Math.min(...zz(e, .9, 6))), V3(W, GLY + 1.1, Math.max(...zz(e, .9, 6)))))];
function tapAt(r) { // where did a tap land: the floor, the gallery, or the stair?
  const o = r.ray.origin, hits = [], fl = r.ray.direction.y < -.02 && r.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), V3(0, 0, 0)); if (fl) hits.push(['floor', fl]);
  for (const B of GBOXES) { const g = r.ray.intersectBox(B, V3(0, 0, 0)); if (g) hits.push(['gallery', g]); } for (const t of TRACKS) { const st = r.ray.intersectBox(t.box, V3(0, 0, 0)); if (st) hits.push(['stair', st, t]); }
  hits.sort((a, b) => a[1].distanceTo(o) - b[1].distanceTo(o)); return hits[0] || null;
}

// Once a click finishes on the narrow balcony, forward follows the view.
function balconySide(a) {
  return pos.z>15 ? -1 : pos.z< -15 ? 1 : Math.cos(a)<0 ? -1 : 1;
}
function stepFlight(dt) {
  const down = k => Number(!busy() && keys.has(k));
  const stk = P && P.ctrl.stick ? P.ctrl.stick() : null, sOn = !!stk && !busy(); /* the touch thumb stick, analogue */
  const ix = sOn ? stk[0] : down('ArrowRight')-down('ArrowLeft'), iy = sOn ? stk[1] : down('ArrowUp')-down('ArrowDown');
  const verticalKey = down('KeyE')-down('KeyQ');
  const sprint = down('Space') && (ix || iy || verticalKey || path);
  if (sprint) spaceMoved = true;
  dash += ((sprint ? 1 : 0)-dash)*-Math.expm1(-dt*4);
  const boost = 2.8*dash + (keys.has('Shift') ? 1.1 : 0);
  if (ix || iy) {
    yaw += dYaw; dYaw = 0;
    yaw -= ix*dt*(iy ? 1.25 : 1.6);
    pitch *= Math.exp(-dt*1.6);
  }
  const speed = (2.75+boost)*(iy ? 1 : .62)/(Math.hypot(ix,iy)||1)*(sOn ? stk[2] : 1);
  const tx = (ix*Math.cos(yaw)-iy*Math.sin(yaw))*speed;
  const tz = (-ix*Math.sin(yaw)-iy*Math.cos(yaw))*speed;
  const auto = !!path && !busy();
  const status = air.step(dt,{path:auto ? path : null,tx,tz,verticalKey,boost});
  lvl = air.floor() === GLY ? 1 : 0;
  me.speed = air.speed;
  if (Math.hypot(vel.x,vel.z)>.08) {
    heading += angle(Math.atan2(-vel.x,-vel.z)-heading)*-Math.expm1(-dt*10);
    if (auto) yaw += clamp(angle(heading-yaw)*-Math.expm1(-dt*1.7),-dt,dt);
  }
  if (status) {
    const done=then;
    path=then=null;ring.userData.on=false;
    if (status==='arrived' && lvl && Math.abs(pos.z)<L-1.25){
      yaw=balconySide(yaw)>0 ? 0 : PI;
      dYaw=0;
    }
    if (status==='arrived' && done) done();
  }
  near = null;
  if (!lvl && pos.y<2.35 && !sit) {
    let best=1.5;
    for (const o of lit) {
      const d=Math.hypot(pos.x-o.stand.x,pos.z-o.stand.z);
      if(d<best){best=d;near=o;}
    }
  }
}
function step(dt, t) {
  if (HOLD) return;
  if (sit) { stepSit(dt); if (CHOICE) { near = null; return; } me.apply(pose, reduce ? 0 : t, dt); you.g.position.copy(pos); you.g.rotation.y = heading; blob.position.x = pos.x; blob.position.z = pos.z; near = null; return; }
  if (OWL) { stepFlight(dt); return; }
  const talk = busy() || !!(P && P.busy()), fpI = FP && P ? P.input(dt, talk) : null, stk = !FP && P && P.ctrl.stick ? P.ctrl.stick() : null, ix = fpI ? fpI[0] : talk ? 0 : stk ? stk[0] : (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0), iy = fpI ? fpI[1] : talk ? 0 : stk ? stk[1] : (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0), on = ix || iy; /* stk: the touch thumb stick, analogue [x, y, magnitude] (play/exploration-controller.js) */
  if (on && !stair && fpI) { moved += dt; if (moved > 2.2) $('hint').classList.add('off'); } else if (on && !stair) { yaw += dYaw * Math.min(1, dt * 4); dYaw -= dYaw * Math.min(1, dt * 4); pitch += (0 - pitch) * Math.min(1, dt * 1.6); yaw -= ix * dt * (iy ? 1.5 : 1.9); moved += dt; if (moved > 2.2) $('hint').classList.add('off'); }
  const sprint = keys.has('Space') && (on || path || stair); if (sprint && on) spaceMoved = true; dash = sprint ? Math.min(1, dash + dt / 2.5) : Math.max(0, dash - dt * 2.5); const boost = ss(0, 1, dash) * (SPD.dash - SPD.walk);
  const sp = fpI ? P.speed(Math.hypot(ix, iy)) : ((keys.has('Shift') ? SPD.shift : SPD.walk) + boost) * (iy ? 1 : .55) * (stk && !talk ? stk[2] : 1), n = Math.hypot(ix, iy) || 1, f = [-Math.sin(yaw), -Math.cos(yaw)], r = [Math.cos(yaw), -Math.sin(yaw)], k = 1 - Math.exp(-dt * 10); let tx = on ? (f[0] * iy + r[0] * ix) / n * sp : 0, tz = on ? (f[1] * iy + r[1] * ix) / n * sp : 0, auto = false;
  // following a tapped path: walk (or run, if it's far), slow down for the last step, turn the camera gently to follow
  if (path && !on && !talk) { let w = path[0], dx = w.x - pos.x, dz = w.z - pos.z, d = Math.hypot(dx, dz); if (d < (path.length > 1 ? .35 : .06)) { path.shift(); if (!path.length) { path = null; const f2 = then; then = null; if (f2) f2(); } else { w = path[0]; dx = w.x - pos.x; dz = w.z - pos.z; d = Math.hypot(dx, dz); } }
    if (path) { let left = d; for (let i = 1; i < path.length; i++) left += path[i].distanceTo(path[i - 1]); const v = Math.min((left > 9 ? SPD.far : SPD.walk) + boost, CHOICE ? .13 + Math.sqrt(3.4 * left) : MV >= 2 ? .12 + Math.sqrt(1.8 * left) : .6 + left * 2.4); tx = dx / d * v; tz = dz / d * v; auto = true; } }
  let real;
  if (stair) real = stepStair(dt, iy, talk);
  else { if ((MV >= 2 || (PEOPLE && ME)) && (on || auto) && Math.hypot(tx, tz) > .01) { // cp13: he turns toward where he is going at a walking pace and travels the way he faces (an arc), slower while the turn is large
      const wa = Math.atan2(-tx, -tz), da = angle(wa - heading), ts = Math.hypot(tx, tz); heading += clamp(da * (1 - Math.exp(-dt * 8)), -2.4 * dt, 2.4 * dt);
      const sc = clamp(.3 + .7 * Math.cos(angle(wa - heading)), .22, 1); tx = -Math.sin(heading) * ts * sc; tz = -Math.cos(heading) * ts * sc; }
    if (CHOICE && !FP && !ME && (on || auto)) {
      // Leave enough time for the first planted turn before accelerating.
      const lead = Math.atan2(tx,tz);
      const ramp = .065+.935*ss(-.4,.92,Math.cos(lead-me.root.rotation.y));
      tx*=ramp; tz*=ramp;
    }
    const kk = CHOICE && !ME ? 1 - Math.exp(-dt * (on || auto ? 8.8 : 12)) : (MV >= 2 || (PEOPLE && ME)) ? 1 - Math.exp(-dt * (Math.hypot(tx, tz) > Math.hypot(vel.x, vel.z) ? ACC[0] : ACC[1])) : k; if (STYL) styVel(tx, tz, dt); else { vel.x += (tx - vel.x) * kk; vel.z += (tz - vel.z) * kk; } const ox = pos.x, oz = pos.z; pos.x += vel.x * dt; pos.z += vel.z * dt; if (lvl) { if (!freeU(pos.x, pos.z)) { if (freeU(pos.x, oz)) pos.z = oz; else if (freeU(ox, pos.z)) pos.x = ox; else { pos.x = ox; pos.z = oz; } } pushNPC(pos, 1, ox, oz); if (!freeU(pos.x, pos.z)) { pos.x = ox; pos.z = oz; } } else collide(pos, ox, oz); real = Math.hypot(pos.x - ox, pos.z - oz) / Math.max(dt, 1e-4);
    // walking onto the stair: at its foot heading in, or at the top heading out over the landing
    const ln = Math.hypot(tx, tz); if (on && ln > .1 && !talk) for (const t of TRACKS) { if (!lvl && (t === TRACKS[0] ? atFoot(tx / ln, tz / ln) : hyp(pos, t.bot) < .5 && t.inB(tx / ln, tz / ln))) { climb(1, false, null, t); break; } if (lvl && hyp(pos, t.top) < .5 && t.inT(tx / ln, tz / ln)) { climb(-1, false, null, t); break; } } }
  // a tapped spot he can't quite reach (a chair or table in the way): stop trying after a second of standing still
  // off the planned line (a corner taken wide), the straight way to the next point can cross a wall or a jamb: plan again from here (2026-12-25)
  if (path && !on && !talk && !stair) { replT -= dt; const fq = lvl ? freeU : free; if (replT <= 0 && path.length && !clear(pos, path[0], fq)) { replT = .4; replan(fq); } }
  if (path && !on && !talk && !stair) { stuckT = real < .15 ? stuckT + dt : 0; if (stuckT > .6 && !stuckRe) { stuckRe = true; stuckT = 0; replan(lvl ? freeU : free); } else if (stuckT > 1) { path = null; then = null; ring.userData.on = false; stuckT = 0; stuckRe = false; } } else { stuckT = 0; if (!path) stuckRe = false; }
  near = null; let best = lvl || stair ? 0 : 1.5; for (const o of lit) { const d = Math.hypot(pos.x - o.stand.x, pos.z - o.stand.z); if (d < best) { best = d; near = o; } }
  if (preSit) { const S2 = preSit, da2 = angle(S2.r - heading); heading += clamp(da2 * (1 - Math.exp(-dt * 6)), -2 * dt, 2 * dt); if (Math.abs(da2) < .04 || path || on) { preSit = null; if (!path && !on) goSit(S2); } }
  let want = heading; if (stair) want = heading; else if (on || auto) want = Math.atan2(-tx, -tz); else if (near && real < .3 && !preSit) want = Math.atan2(-(near.book.x - pos.x), -(near.book.z - pos.z)); let da = ((want - heading + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI; if (!stair) heading += da * (1 - Math.exp(-dt * (on || auto ? 11 : 4))); if (auto) { const dy = ((heading - yaw + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI; const yr = dy * (1 - Math.exp(-dt * 1.6 * (1 - ss(0, 2.5, hand)))); const ym = dt * (camera.aspect < 1 ? .85 : 1.1); yaw += PAINT ? clamp(yr, -ym, ym) : yr; pitch += (0 - pitch) * Math.min(1, dt * 1.2); }
  if (CHOICE) { human.directed = !!(on || auto); return; }
  gait += (clamp(real / (stair ? 1.6 : SPD.walk), 0, 1.35) - gait) * (1 - Math.exp(-dt * 9)); phase += real * dt * (stair ? 4.6 : 2.35); const s = Math.sin(phase), c = Math.cos(phase);
  if (c > 0 !== step.foot) { if (gait > .12 && !ME) snd.step(stair ? 'stair' : lvl ? 'wood' : 'tile'); step.foot = c > 0; } // a footfall each time a leg swings through
  // legs swing (signs flipped because he faces +z); hands hang at his sides and swing against the legs
  [[1, 0], [-1, 1]].forEach(([d, i]) => { const [th, shn] = me.legs[i]; th.rotation.x = -(s * d * .62 * gait + .04); shn.rotation.x = (.06 + Math.max(0, c * d) * (stair ? 1.35 : .95)) * gait; if (stair) th.rotation.x -= Math.max(0, c * d) * .35 * gait; });
  for (const [k, A] of [[-1, 'R'], [1, 'L']]) { pose[A + 'x'] = k * .235; pose[A + 'y'] = -.05 + .03 * gait; pose[A + 'z'] = .03 + k * s * .2 * gait; pose[A + 'Nx'] = -k; pose[A + 'Ny'] = 0; pose[A + 'Nz'] = .2; }
  const br = reduce ? 0 : Math.sin(t * 1.7) * .004; pose.rise = Math.abs(c) * .045 * gait - .02 * gait + br; pose.lean = .03 + .05 * gait + .07 * dash; pose.roll = -s * .018 * gait; pose.hx += ((near && !on ? .3 : 0) - pose.hx) * (1 - Math.exp(-dt * 6)); me.apply(pose, reduce ? 0 : t, dt); you.g.position.copy(pos); you.g.rotation.y = heading; blob.position.set(pos.x, pos.y + .015, pos.z); blob.visible = !stair;
}

// the readers: breathing, turning pages, and looking up when you pass
const _v = V3(0, 0, 0);
function liveReader(p, i, t, dt) {
  p.body.scale.y = 1 + Math.sin(t * 1.25 + i * 1.7) * .006;
  _v.set(pos.x, pos.y + 1.62, pos.z); p.g.worldToLocal(_v); _v.y -= 1.62; const d = Math.hypot(_v.x, _v.z), yaw = Math.atan2(-_v.x, -_v.z), want = d < 3.4 && Math.abs(yaw) < 1.35 && !openAt;
  if (want && !p.look) p.nod = 0; p.look = want; p.nod += dt;
  const ty = want ? clamp(yaw, -1, 1) : Math.sin(t * .35 + i * 2) * .14, tp = want ? clamp(Math.atan2(_v.y + .35, d), -.3, .25) - (p.nod < .9 ? Math.sin(clamp((p.nod - .35) / .5) * PI) * .22 : 0) : -.42;
  const k = 1 - Math.exp(-dt * (want ? 3.5 : 1.6)); p.yaw += (ty - p.yaw) * k; p.pitch += (tp - p.pitch) * k; p.head.rotation.set(p.pitch, p.yaw, 0, 'YXZ');
  // every so often: reach across with the right hand and turn the page
  p.next -= dt; if (p.next < 0 && p.flip < 0 && !want) { p.flip = 0; snd.rustle(p.g.position.x - p.s * .62, .85, p.g.position.z, .7); p.next = 7 + rnd() * 9; } const [ua, fa] = p.arms[1];
  if (p.flip >= 0) { p.flip += dt / 1.3; const f = clamp(p.flip), reach = Math.sin(f * PI); ua.rotation.x = .75 + .35 * reach; ua.rotation.z = .1 - .32 * reach; fa.rotation.x = .1 * reach; p.turn.visible = f > .2 && f < .95; p.turn.rotation.x = p.s * ss(.2, .9, f) * PI; if (p.flip >= 1) { p.flip = -1; p.turn.visible = false; } }
  else { ua.rotation.x = .75; ua.rotation.z = .1; }
}
const _sc = V3(0, 0, 0), _sl = V3(0, 0, 0); // the seated view, and a look target
let styHold = null; function styVel(tx, tz, dt) { // cp15 me=stylized: a person gets going over a couple of steps: a short weight shift (0.24 s) before moving, then at most 1.0 m/s² up and 1.6 m/s² down (the page's own 3.2/s easing outran the feet)
  const tl = Math.hypot(tx, tz), vl = Math.hypot(vel.x, vel.z); if (vl < .02 && tl > .1) { styHold = styHold == null ? .24 : styHold - dt; if (styHold > 0) return; } else if (tl < .05) styHold = null;
  let dx = tx - vel.x, dz = tz - vel.z; const m = Math.hypot(dx, dz), lim = (tl > vl ? (vl < .6 ? .7 : 1.0) : 1.6) * dt; if (m > lim) { dx *= lim / m; dz *= lim / m; } vel.x += dx; vel.z += dz; }
const _ga = V3(0, 0, 0); function glanceAt() { // cp15 me=stylized: the nearest lit desk ahead of him within 4.5 m, for his eyes and head to go to as he passes
  if (lvl || stair || sit) return null; let best = null, bd = 4.5; const fx = -Math.sin(heading), fz = -Math.cos(heading);
  for (const o of lit) { const dx = o.x - pos.x, dz = o.z - .95 - pos.z, d = Math.hypot(dx, dz); if (d < bd && (dx * fx + dz * fz) / Math.max(d, 1e-3) > -.35) { bd = d; best = o; } }
  return best ? _ga.set(best.x + best.s * .02, 1, best.z - .95) : null; }
function frame(now) {
  requestAnimationFrame(frame); tuneSharp(now - (frame.t || now), now); const dt = Math.min(.05, (now - (frame.t || now)) / 1000), t = now / 1000; frame.t = now; idle = reader.open ? idle + dt : 0; if (idle > 3.5 && !window.__snap) return; step(dt, t);
  if (CHOICE) {
    you.g.position.copy(pos);
    const seatHeight = PAINT ? .42 : .49;
    const view = Math.atan2(cam.x - pos.x, cam.z - pos.z);
    const lift = OWL ? me.update(dt, {heading, seat:sit, seatHeight,view,airborne:air.airborne&&!sit}) : 0;
    if(!OWL && !ME) human.update(dt,{pos,heading,view,seat:sit,seatHeight,stairs:!!stair,directed:human.directed});
    const onSeat = sit && sit.k > .65;
    blob.position.set(pos.x, (OWL ? air.floor() : pos.y) + .015 + (onSeat ? seatHeight : 0), pos.z);
    blob.visible = !stair && !FP && !HOLD;
    blob.scale.setScalar(onSeat ? .66 : .92 + .52 * lift);
    blob.material.opacity = OWL ? (1-.59*lift)*(1-ss(2,5,pos.y-air.floor())) : 1;
  }
  if (cast) {
    const show = !OWL && !FP;
    if (CHOICE) human.root.visible = false;
    cast.player.holder.visible = show && !HOLD;
    ME = show ? cast.player : null;
    if (CHOICE) you.g.rotation.y = show ? heading : 0;
    cast.update(dt,pos,!stair && !sit && !OWL && !busy());
  }
  if (ME && !HOLD) { const q = Math.max(dt, 1e-4), vy = (pos.y - (ME.py ?? pos.y)) / q, hs = Math.hypot(pos.x - (ME.px ?? pos.x), pos.z - (ME.pz ?? pos.z)) / q; ME.px = pos.x; ME.py = pos.y; ME.pz = pos.z;
    const r = ME.update(dt, { speed: sit ? 0 : hs, stair: stair ? { vy, y: pos.y, kind: stair.tr === TRACKS[0] ? 'c' : 's', rise: stair.tr === TRACKS[0] ? GLY / (NT + 1) : GLY / 18 } : null, sit: sit && { k: sit.k, out: sit.out }, look: near && hs < .3 ? 1 : 0, lookAt: STYL ? glanceAt() : null }, you.g);
    if (r && r.foot) snd.step(r.foot === 'stair' ? 'stair' : lvl ? 'wood' : 'tile'); }
  if (meRim) { const fx0 = -W + 1.7, d = Math.hypot(pos.x - fx0, pos.z - HEARTH); meRim.uFireDir.value.set(fx0 - pos.x, -.1, HEARTH - pos.z).normalize(); meRim.uFireAmt.value = lvl || stair ? 0 : .55 * (fireLight.intensity / 24) * (1 - ss(3, 8.5, d)); meRim.uWinAmt.value = .28; } // his rim lights: the fire's, flickering with it, only down in the hall near the hearth; the windows' everywhere
  // in the lane between the fireside chairs and the hearth the camera stays out in the room, never behind him against the stone
  const tall = camera.aspect < 1, lane = stair || lvl ? 0 : ss(-5.2, -5.65, pos.x) * ss(3.9, 3.2, Math.abs(pos.z - HEARTH)); let a = yaw + dYaw; if (!CHOICE && lane > 0 && Math.sin(a) < .5) a += angle(Math.atan2(.5, Math.cos(a) < 0 ? -.866 : .866) - a) * lane;
  const back = (OWL ? (tall ? 3.78 + .64 * me.lift : 3.08 + .25 * me.lift) : CHOICE ? (tall ? 4.5 : 3.95) : tall ? 5.1 : 4.1) * (P && !FP ? P.ctrl.zoom : 1); /* touch pinch: .75-1.25 */
  if ((ME || CHOICE) && !PLAIN && !lane && !stair && !sit) a = roomy(a, back); // painted look: if a wall would pull the camera in closer than 2.2 m from his head, it swings round to the nearest angle with room
  const fx = -Math.sin(a), fz = -Math.cos(a);
  wantC.set(pos.x - fx * back, pos.y + (OWL ? 1.61 + .29 * me.lift : CHOICE ? 1.82 : tall ? 2.25 : 1.95) - pitch * 1.1, pos.z - fz * back); wantC.x = clamp(wantC.x, -W + .6, W - .6); wantC.y = Math.max(pos.y + .5, wantC.y); if (PLAIN) { _lv.copy(wantC); boom(wantC); if (wantC.distanceTo(_h) < 1.5) { _lv.y = pos.y + 1.6; boom(_lv); if (_lv.distanceTo(_h) > wantC.distanceTo(_h) + .2) wantC.copy(_lv); } } else boom(wantC); /* plain: blocked from above (a doorway), the camera drops level with his head instead of closing in */ if (!CHOICE && wantC.x < -W + 2.6 && Math.abs(wantC.z - HEARTH) < 3.6) wantC.x = -W + 2.6;
  wantL.set(pos.x + fx * 5, pos.y + (tall ? 1.75 : 2.3) + pitch * 8, pos.z + fz * 5); if (lane > 0) wantL.lerp(_sl.set(pos.x + fx * .8, pos.y + 1.2, pos.z + fz * .8), lane); // in the lane: look at him, not at the stone ahead
  if (OWL) {
    const high = ss(1.3,6,pos.y);
    wantC.y += high*.79;
    wantL.set(pos.x + fx*1.7, pos.y + (tall ? .63 : .9) - .36*high + pitch*3, pos.z + fz*1.7);
    // Clear the chair backs without reversing direction as we cross the aisle.
    const hearth = stair || lvl ? 0 : ss(-3.6, -5.9, pos.x) * ss(5.3, 2.3, Math.abs(pos.z - HEARTH));
    if (hearth > 0) {
      wantC.y += hearth * (1.05 + 1.3 * Math.abs(fx));
      wantL.lerp(_sl.set(pos.x, pos.y + .61, pos.z), hearth);
    }
  }
  if (CHOICE && !OWL) {
    wantL.set(pos.x+fx*2.1,pos.y+(tall?1.02:1.35)+pitch*3,pos.z+fz*2.1);
  }
  if (PEOPLE && !FP && !OWL && !lane && !sit) {
    wantL.set(pos.x+fx*2.4,pos.y+(tall?.88:1.52)+pitch*3,pos.z+fz*2.4);
  }
  if (CHOICE && !OWL && lane) {
    wantC.y += lane*2.05;
    wantL.lerp(_sl.set(pos.x,pos.y+.92,pos.z),lane);
  }
  // Look along the balcony when perched, clear of its iron railing.
  if (CHOICE && !PLAIN && lvl && !stair && Math.abs(pos.z)<L-1.25 && pos.x>GLX) {
    const mix = ss(GLX,GLX+.6,pos.x)*(1-ss(GLY+.04,GLY+1.38,pos.y));
    const side = balconySide(a);
    wantC.lerp(_sc.set(7.14,GLY+(OWL?1.55:1.99),pos.z+side*(tall?4.1:3.45)),mix);
    wantL.lerp(_sl.set(pos.x,pos.y+(OWL ? .64 : 1.01),pos.z),mix);
  }
  if (stair && PLAIN) { const tr = stair.tr; // plain: the straight flights, a camera a few steps behind him and above, whichever way he goes; the spiral, a camera out in the hall that rises with him
    if (tr.dUp) { const dv = stair.dir >= 0 ? 1 : -1, d = tr.dUp, e = Math.sign(tr.zc); wantC.set(pos.x - d.x * dv * 2.8, pos.y + 1.75, tr.zc - e * .3); wantL.set(pos.x + d.x * dv * 1.4, pos.y + 1.35 + d.y * dv * 1.0, pos.z); }
    else { const m = tall ? 1.3 : 1; wantC.set(STC.x - 4.2 * m, pos.y + 1.6, STC.z + 3.6 * m); wantL.set(pos.x, pos.y + 1.1, pos.z); } }
  else if (stair && stair.tr.cam) stair.tr.cam(wantC, wantL); else if (stair) { const m = tall ? 1.3 : 1; wantC.set(STC.x - 4.2 * m, pos.y + 1.5, STC.z + 3.6 * m); wantL.set(pos.x, pos.y + 1.05, pos.z); } // on the stair a still camera out in the room rises with you
  slow = Math.max(0, slow - dt); fsU = 0;
  if (sit && CHOICE) {
    // Move around the owl on an arc. Interpolating across the chord of
    // this turn would push the lens through the wing opposite the fire.
    const S = sit.s, u = ss(.01, .97, sit.k);
    const side = (OWL ? (tall ? 1.81 : 1.34) : (tall ? 2.54 : 2.16)) * sit.cs;
    const dx = 1.41*S.fx + side*S.fz, dz = 1.41*S.fz - side*S.fx;
    const start = sit.out ? wantC : sit.c0;
    const origin = sit.out ? pos : sit.origin;
    const x = start.x - origin.x, z = start.z - origin.z;
    const a0 = Math.atan2(x, z), theta = a0 + angle(Math.atan2(dx, dz) - a0)*u;
    const r = Math.hypot(x,z)*(1-u) + Math.hypot(dx,dz)*u;
    wantC.set(pos.x + r*Math.sin(theta), start.y*(1-u) + (OWL ? 1.21 : 1.48)*u, pos.z + r*Math.cos(theta));
    wantL.lerp(_sl.set(pos.x, OWL ? .95 + .4 * me.lift : 1.02, pos.z), u);
  } else if (sit) { const u = ss(.05, .55, sit.k), S = sit.s, c = sit.cs || S.side, far = c !== S.side, sx = S.fz * c, sz = -S.fx * c; const f = (tall ? .15 : .3) + (far ? .25 : 0), sd = tall ? 2.9 : 2.5, lf = tall ? .35 : .95, cy = far ? 1.55 : 1.3; const fsSeat = FS_ON && S === SEATS[0]; let uu = u, free = false, lift = .45; if (fsSeat) { if (sit.big == null) { const C0 = sit.c0, T = FS_CAM[0]; sit.a0 = Math.atan2(C0.z - S.z, C0.x - S.x); sit.a1 = Math.atan2(T.z - S.z, T.x - S.x); sit.r0 = Math.hypot(C0.x - S.x, C0.z - S.z); sit.r1 = Math.hypot(T.x - S.x, T.z - S.z); sit.big = ss(1.2, 2.8, Math.abs(sit.a1 - sit.a0)); } if (!sit.out) { if (sit.k >= .05) sit.cu = Math.min(1, (sit.cu || 0) + dt / (1.63 + .7 * sit.big)); uu = sit.uL = ss(0, 1, sit.cu || 0); fsU = uu; } else if (sit.rel == null && !(FS && FS.amount > 0)) { sit.rel = 0; free = true; hand = 2.5; camV.set(0, 0, 0); softL = 2.5; lookV.set(0, 0, 0); fsU = sit.uL || 0; } else if (sit.rel == null) { uu = sit.uL || 0; fsU = uu; } else { sit.rel += dt; free = true; fsU = (sit.uL || 0) * (1 - ss(0, .8, sit.rel)); } lift = .45 + 1.1 * sit.big; } /* the fireside chair: the camera swings round him to where the painting was made from, arriving as he settles (a long swing rises over the reading table and pulls in, so no lamp or chair comes between); standing, it holds until the painting has faded, then eases out from rest to following him */ if (!free && (uu > 0 || fsSeat)) { if (fsSeat) { const T = FS_CAM[0], C0 = sit.c0, an = sit.a0 + (sit.a1 - sit.a0) * uu, rm = (sit.r0 + sit.r1) / 2, r = Math.max(Math.min(2, sit.r0), sit.r0 + (sit.r1 - sit.r0) * uu - sit.big * Math.max(0, rm - 2.4) * Math.sin(uu * PI)); wantC.set(S.x + Math.cos(an) * r, C0.y + (T.y - C0.y) * uu, S.z + Math.sin(an) * r); wantL.copy(sit.l0).lerp(FS_CAM[1], uu); } else { wantC.lerp(_sc.set(S.x + S.fx * f + sx * sd, cy, S.z + S.fz * f + sz * sd), u); wantL.lerp(_sl.set(S.x + S.fx * lf, .95, S.z + S.fz * lf), u); } wantC.y += Math.sin(uu * PI) * lift; } } // the fireside chair: settle exactly where its painting was made from, so the change to the painting keeps the framing
  stepLevers(Math.min(dt, .033)); shaftM.opacity = .17 - .1 * ss(3.4, 6.2, cam.y); // up on the gallery you stand inside the sunbeams: thin them so they don't wash the view out
  if (openAt) { wantC.set(openAt.x - openAt.s * 1.75, 1.95, openAt.z + openAt.s * .55); wantL.set(openAt.x + openAt.s * 1.4, .55, openAt.z - (tall ? 0 : openAt.s * 0)); const side = innerWidth > 900 ? 1.15 : 0; wantL.z += openAt.s * side; }
  if ((CHOICE || PEOPLE) && intro < 1) {
    intro = Math.min(1, intro + dt / 1.2);
    const q = 1 - ss(0, 1, intro);
    wantC.y += .33 * q;
    wantC.z += .45 * q;
  } else if (intro < 1) { intro = Math.min(1, intro + dt / 5.2); const e = ss(0, 1, intro), q = 1 - e; wantC.lerp(tmp.set(2.4, 12.5, -13), q * q); wantL.lerp(tmp.set(-1.5 * q, 10.5, 4), q); wantC.y += Math.sin(e * PI) * .8; cam.copy(wantC); look.copy(wantL); }
  if (PAINT && window.__camAt) { const [c, l] = window.__camAt; wantC.set(...c); wantL.set(...l); } // test hook: hold the camera for stills
  // painted look: the door from the hall's balcony into each reading room is too tight for a camera to follow him through. Near it, a still camera just off the balcony watches the door;
  // once he is through, a cut to the room's painted shot. Going back out, the camera waits in the room while he is in the passage, then cuts to the balcony camera, which he walks toward and past.
  const az = Math.abs(pos.z), de = Math.sign(pos.z) || 1, onUp = !OWL && PAINT && !PLAIN && lvl && !stair && !sit && !openAt, inPass = onUp && pos.x > 6.55 && az > L - .8 && az < L + 1.45, nearD = onUp && !inPass && az > L - 5.5 && az <= L - .8, toD = vel.z * de; doorOn = false;
  if (inPass && (dz === 'room' || (!dz && Math.abs(cam.z) > L + .5))) { if (dz !== 'room') { hold = null; hand = 0; camV.set(0, 0, 0); } dz = 'room'; wantC.copy(cam); wantL.set(pos.x, pos.y + 1.2, de * Math.max(az, L + 1.2)); } // going out: the camera stands where it is in the room and watches him into the doorway
  else if (nearD && (dz === 'room' || dz === 'out')) { // just out into the hall: a camera off the end of the balcony, beside the door, that he walks away from
    if (dz === 'room') { cut = true; hand = 0; } if (az < L - 4.6 || toD > .3) { dz = null; yaw = Math.atan2(cam.x - pos.x, cam.z - pos.z); dYaw = 0; pitch = 0; hand = 2.5; } // far enough up the balcony that following him is clear of the door (or he turned back)
    else { dz = 'out'; hold = null; doorOn = true; wantC.copy(DOUTC).z *= de; wantL.set(pos.x, pos.y + 1.2, pos.z).lerp(_dl.copy(DOUTL).multiply(_dz.set(1, 1, de)), camera.aspect < 1 ? .15 : .55); } }
  else if (inPass || (nearD && (dz === 'bal' || toD > .3))) { dz = 'bal'; hold = null; doorOn = true; wantC.copy(DOORC).z *= de; wantL.set(pos.x, pos.y + 1.2, pos.z).lerp(_dl.copy(DOORL).multiply(_dz.set(1, 1, de)), camera.aspect < 1 ? .1 : .5); // going in: a camera just off the balcony watches him to the door and through it
    if (!inPass && toD < -.3) { dz = null; yaw = Math.atan2(cam.x - pos.x, cam.z - pos.z); dYaw = 0; pitch = 0; hand = 2.5; } } // he turned back before the door: following him again
  else if (dz === 'bal' && onUp && az > L + .4) { dz = null; cut = true; hand = 0; const t = TRACKS.find((t) => t.cam && Math.sign(t.top.z) === de), [c, at] = t.shot(true); hold = { c, at, t: 0, still: 0, door: true, ex: V3(7.3, GLY, de * (L + 1.45)) }; } // through into the reading room: cut to its painted shot
  else if (dz === 'bal' || dz === 'out') { dz = null; yaw = Math.atan2(cam.x - pos.x, cam.z - pos.z); dYaw = 0; pitch = 0; hand = 2.5; }
  else if (dz === 'room' && !inPass) dz = null;
  if (onUp && !dz && !hold && !preOn && az > L + .4 && !inPass) wantC.z = de * clamp(Math.abs(wantC.z), L + 2.3, L + 4.6); // in a reading room's gallery: keep the following camera off the walls on either side
  preOn = !!(PAINT && !PLAIN && pre && lvl && !stair && !inPass && path && Math.sign(pos.z) === Math.sign(pre.top.z) && Math.abs(pos.z) > L + .4); // inside that room's gallery, still on the way to the stair top
  if (preOn) { const [c, at] = pre.shot(true); wantC.copy(c); wantL.set(pos.x, pos.y + 1.2, pos.z).lerp(at, camera.aspect < 1 ? .1 : .65); }
  else if (preWas && !stair) { yaw = Math.atan2(cam.x - pos.x, cam.z - pos.z); dYaw = 0; pitch = 0; hand = 2.5; } // he went somewhere else after all: back to following him, from where the camera is
  preWas = preOn;
  if (hold) { const sp = Math.hypot(pos.x - (hold.px ?? pos.x), pos.z - (hold.pz ?? pos.z)) / Math.max(dt, 1e-4); hold.px = pos.x; hold.pz = pos.z; hold.t += dt; hold.still = !path && sp < .05 ? hold.still + dt : 0; // let go when he comes close, stands still a moment, or anything else starts
    const arrows = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].some((k) => keys.has(k)), dc = Math.hypot(pos.x - hold.c.x, pos.z - hold.c.z); if (hold.door && dc > 4.5) hold.armed = true;
    if (stair || sit || openAt || hold.still > 1.2 || hold.t > 14 || (hold.door ? (hold.armed && dc < 3) || (arrows && Math.hypot(pos.x - hold.ex.x, pos.z - hold.ex.z) > 4.8) : arrows || dc < 5.5)) { yaw = Math.atan2(cam.x - pos.x, cam.z - pos.z); dYaw = 0; pitch = 0; hold = null; hand = 2.5; } // after the door: he starts beside the camera, so it lets go once he comes back to it, or (arrow keys) once following him is clear of the passage
    else { const fd = hold.door ? ss(.5, 2.5, ((pos.x - hold.c.x) * (hold.at.x - hold.c.x) + (pos.z - hold.c.z) * (hold.at.z - hold.c.z)) / Math.hypot(hold.at.x - hold.c.x, hold.at.z - hold.c.z)) : 1; wantC.copy(hold.c); wantL.set(pos.x, pos.y + 1.2, pos.z).lerp(hold.at, 1 - fd * (camera.aspect < 1 ? .9 : .35)); } } // turned toward him only once he is in front of it
  const k = first || cut || reduce || window.__snap ? 1 : 1 - Math.exp(-dt * (openAt ? 3.2 : stair ? 3 : sit && CHOICE ? 4.5 : sit && FS_ON && sit.s === SEATS[0] ? 12 : sit || slow ? 2 : 7)); first = false; cut = false;
  if (k < 1 && PAINT && !PLAIN && (stair?.tr.cam || hold || preOn || doorOn || hand > 0)) damp(cam, wantC, camV, doorOn ? .9 : stair || hold || preOn ? .6 : .2 + .4 * ss(0, 1.5, hand), Math.min(dt, .05), 7); else { cam.lerp(wantC, k); camV.set(0, 0, 0); } hand = Math.max(0, hand - dt); if (softL > 0 && k < 1) { damp(look, wantL, lookV, .2 + .4 * ss(0, 1.5, softL), Math.min(dt, .05), 7); softL = Math.max(0, softL - dt); } else { look.lerp(wantL, k); lookV.set(0, 0, 0); } if (!HOLD) { camera.position.copy(cam); camera.lookAt(look); } if (P) P.camera(dt, t); if (window.__peek) { camera.up.set(0, 1, 0); camera.position.set(...window.__peek.slice(0, 3)); camera.lookAt(...window.__peek.slice(3)); }
  if (window.__camLog) { const hx = pos.x, hy = pos.y + 1.55, hz = pos.z, dx = camera.position.x - hx, dy = camera.position.y - hy, dz2 = camera.position.z - hz, dd = Math.hypot(dx, dy, dz2); if (dd < (window.__camLogMax || 3)) window.__camLog.push([+t.toFixed(2), +dd.toFixed(2), +((-Math.sin(heading) * dx - Math.cos(heading) * dz2) / dd).toFixed(2), sit ? 'sit' : stair ? (stair.tr.cam ? 'stairshot' : 'stair') : dz ? 'door-' + dz : hold ? 'hold' : preOn ? 'pre' : openAt ? 'open' : 'follow', +pos.x.toFixed(1), +pos.y.toFixed(1), +pos.z.toFixed(1)]); } // test only: how close the camera comes to his head, and whether it faces him
  if (finial) { const fs = ss(1.2, 2.2, camera.position.distanceTo(finial.position)); finial.scale.setScalar(Math.max(fs, 1e-3)); finial.visible = fs > .01; }
  lit.sort((p, q) => p.stand.distanceToSquared(pos) - q.stand.distanceToSquared(pos)); pool.forEach((l, i) => l.position.set(lit[i].x - lit[i].s * .15, 1.35, lit[i].z));
  if (!reduce) { for (const f of fire.children) { const p = f.userData.p; f.scale.set(1, .8 + .35 * Math.sin(t * 7 + p) + .15 * Math.sin(t * 13.3 + p * 2), 1); f.rotation.x = Math.sin(t * 4 + p) * .12; } fireLight.intensity = 24 + Math.sin(t * 9) * 3 + Math.sin(t * 14.7) * 2.4; readers.forEach((p, i) => liveReader(p, i, t, dt)); }
  const d = new Date(); if (d.getSeconds() !== frame.sec) { if (frame.sec !== undefined) snd.tick(d.getSeconds() % 2); frame.sec = d.getSeconds(); } const S = d.getSeconds() + (reduce ? 0 : d.getMilliseconds() / 1000), mi = d.getMinutes() + S / 60; clock.s.rotation.z = -S / 30 * PI; clock.m.rotation.z = -mi / 30 * PI; clock.h.rotation.z = -(d.getHours() % 12 + mi / 60) / 6 * PI;
  seatNear = null; if ((!OWL || pos.y < 2.55) && !sit && !openAt && !path && !lvl && !stair) { let best = 1.7; for (const S of FS_ON ? SEATS.slice(0, 1) : SEATS) { const d = Math.hypot(pos.x - S.x - S.fx * .5, pos.z - S.z - S.fz * .5); if (d < best) { best = d; seatNear = S; } } }
  // Keep controls and titles clear of the moving character, even when
  // the view swings in close along the gallery.
  camera.updateMatrixWorld();
  let headX, headTop, headMargin;
  if (CHOICE) {
    tmp.set(pos.x, pos.y+(OWL ? 1.10 : 1.90), pos.z).project(camera);
    headX = (tmp.x+1)*innerWidth/2;
    headTop = (1-tmp.y)*innerHeight/2-9;
    headMargin = .48*innerHeight / Math.max(1, camera.position.distanceTo(pos));
  }
  const panelEdge = CHOICE && innerWidth <= 640 && innerHeight > 590
    ? ($('hint').classList.contains('off') ? $('characterBar') : $('hint')).getBoundingClientRect().bottom + 6 : 0;
  const aboveHead = (x,y,w,h) => {
    const top = CHOICE && Math.abs(x-headX)<headMargin+w/2 ? Math.min(y,Math.max(h+92,headTop)) : y;
    return panelEdge ? Math.max(top,panelEdge+h) : top;
  };
  { const S = sit && !sit.out && sit.k > .9 ? sit.s : seatNear; seatLabel.hidden = !S || intro < .8; if (S) { seatLabel.textContent = OWL ? (sit ? 'Take off' : 'Perch by the fire') : sit ? 'Stand up' : 'Sit by the fire'; const w = seatLabel.offsetWidth, h = seatLabel.offsetHeight; let x, y;
    if (sit) { const pr = $('pad').getBoundingClientRect(), mid = Math.abs(pr.left + pr.width / 2 - innerWidth / 2) < 40; x = innerWidth / 2; y = mid ? pr.top - 14 : pr.bottom; } // seated: never over him. Bottom centre, level with the walk pad (on phones, where the pad is centred, just above it)
    else { tmp.set(S.x, OWL ? 1.67 + me.lift * .50 : 1.35, S.z).project(camera); x = clamp((tmp.x + 1) / 2 * innerWidth, w / 2 + 10, innerWidth - w / 2 - 10); y = clamp((1 - tmp.y) / 2 * innerHeight, h + 90, innerHeight - 90); }
    if (!sit) y = aboveHead(x,y,w,h);
    seatLabel.style.transform = `translate(${(x - w / 2).toFixed(1)}px,${(y - h).toFixed(1)}px)`; } }
  { const on = stairNear(); stairLabel.hidden = !on || intro < .8; if (on) { stairLabel.textContent = lvl ? 'Go back down' : 'Climb to the gallery'; (lvl ? tmp.set(on.top.x, GLY + 1.9, on.top.z) : tmp.set(on.bot.x, 2.1, on.bot.z)).project(camera); const w = stairLabel.offsetWidth, h = stairLabel.offsetHeight, x = clamp((tmp.x + 1) / 2 * innerWidth, w / 2 + 10, innerWidth - w / 2 - 10), y = clamp((1 - tmp.y) / 2 * innerHeight, h + 90, innerHeight - 90); stairLabel.style.transform = `translate(${(x - w / 2).toFixed(1)}px,${(y - h).toFixed(1)}px)`; } }
  const taken = [];
  if (CHOICE && !seatLabel.hidden) {
    const r = seatLabel.getBoundingClientRect();
    taken.push([r.left, r.top, r.right, r.bottom]);
  }
  for (const o of lit) { tmp.copy(o.book).setY(OWL ? 1.72 + .53 * me.lift : CHOICE ? 2.02 : 1.72); const far = tmp.distanceTo(camera.position); tmp.project(camera); const vis = !PLAY && (!OWL || pos.y < 4.5) && intro > .8 && !openAt && !sit && tmp.z < 1 && Math.abs(tmp.x) < 1.15 && Math.abs(tmp.y) < 1.1 && far < 24, b = o.label, is = o === near; b.hidden = !vis; if (!vis) continue; b.classList.toggle('near', is); const w = b.offsetWidth, h = b.offsetHeight, sc = is ? 1 : clamp(1.15 - far * .025, .72, 1), x = clamp((tmp.x + 1) / 2 * innerWidth, w / 2 + 10, innerWidth - w / 2 - 10), y = aboveHead(x,clamp((1 - tmp.y) / 2 * innerHeight, h + 90, innerHeight - 20), w*sc,h*sc); const bx = [x - w / 2 * sc, x + w / 2 * sc, y - h * sc, y]; if (taken.some((q) => bx[0] < q[1] + 6 && bx[1] > q[0] - 6 && bx[2] < q[3] + 6 && bx[3] > q[2] - 6)) { b.hidden = true; continue; } taken.push(bx); b.style.transform = `translate(${(x - w / 2).toFixed(1)}px,${(y - h).toFixed(1)}px) scale(${sc.toFixed(3)})`; b.style.transformOrigin = '50% 100%'; b.style.zIndex = is ? 99 : 60 - far | 0; }
  ring.material.opacity += ((path && ring.userData.on ? .55 : 0) - ring.material.opacity) * Math.min(1, dt * 8); ring.visible = ring.material.opacity > .01;
  snd.frame(camera, pos);
  if (FS) { if (seatNear) FS.preload(); FS.update(dt, !!(sit && !sit.out && sit.k >= .999 && sit.s === SEATS[0] && cam.distanceTo(FS_CAM[0]) < .01 && look.distanceTo(FS_CAM[1]) < .02), fsU); } // seated by the fire: cut to the painting of him reading there
  for (const f of FRAME_HOOKS) f(dt, t);
  composer.render();
}
requestAnimationFrame(frame); fromHash();
if (PLATE || PILOT) for (const p of readers) p.g.visible = false; if (PILOT && !PLATE) { shadeOn.color.setRGB(1.25, .92, .55); scene.traverse((o) => { const m = o.material; if ((o.isMesh || o.isSprite) && m && !Array.isArray(m) && m.blending === THREE.AdditiveBlending) o.visible = false; }); } // the paintings already hold the lamplight and the sun: soft computer glows on top would double it
if (PLATE) { me.root.visible = false; blob.visible = false; blob.material.visible = false; bloom.enabled = false; scene.traverse((o) => { const m = o.material; if (o.isMesh && m && !Array.isArray(m) && m.transparent && m.blending === THREE.AdditiveBlending) o.visible = false; }); } // no glow or sunbeams for the painter either: they'd be painted onto the walls
// fs=1 (cp14): the painted fireside close-up for the low-poly candidates too (me=lp with mo=1 or mo=2)
const FS_ON = PILOT === 'a' && (MEV === 'v2' || (MEV === 'lp' && /[?&]fs=1/.test(location.search))) && !PLATE, FS_CAM = [V3(-6.0426, 1.1055, -2.4955), V3(-6.0012, .8809, .1907)]; let FS = null; // the painted fireside still is made for the v2 avatar in the first armchair, so only that chair is sat in
if (FS_ON) import('./fireside.js').then(({ fireside }) => { FS = fireside({ renderer, camera, scene, at: FS_CAM, wipe: MEV === 'lp' && !/[?&]fsx=fade/.test(location.search) }); window.__fs = FS; setTimeout(() => FS.preload(), 6000); }).catch((e) => console.warn('fireside did not load', e));
// on a phone the visitor's own character is fetched before the projected room's images (the room is already usable)
const peopleLoading = PEOPLE ? import('./library-people.js').then(({loadPeople}) => loadPeople({desks,reduce,blob,camera,room:{SOLID,CIRC,LOW}})) : null;
const rowanLoading = PEOPLE && CHOICE ? import('./rowan-mode.js').then((m) => { m.preloadRowan({ snd, reduce }); return m; }) : null; /* his rig loads off-stage while the room comes in */
const roomFirst = Promise.resolve(); /* 2026-12-25: the loading cover hides the order, so phones fetch the photos and the cast in parallel too (was: photos after the cast) */
/* the visual pass (2026-12-24), real look: the ~100 window panes were a mesh and a material each (a draw call apiece); they share a handful of
   textures and gains, so each (texture, gain) pair becomes one merged mesh. The beam's glass chips still find them (env-break looks for
   scene-level MeshBasicMaterial meshes with a map). The skylight stays its own mesh (roofGlass). ?vis=0 keeps them separate. */
if (REAL && !/[?&]vis=0\b/.test(location.search)) { const gl = new Map(); for (const o of [...scene.children]) { const m = o.material; if (!o.isMesh || o.isInstancedMesh || o.name || !m || !m.isMeshBasicMaterial || !m.map || m.fog !== false || m.transparent) continue; const k = m.map.uuid + '|' + m.color.getHexString(); if (!gl.has(k)) gl.set(k, []); gl.get(k).push(o); }
  for (const list of gl.values()) { if (list.length < 2) continue; const geos = list.map((o) => { o.updateMatrixWorld(); const g = o.geometry.clone().applyMatrix4(o.matrixWorld); return g.index ? g.toNonIndexed() : g; }); const mg = mergeGeometries(geos); if (!mg) continue; const mesh = new THREE.Mesh(mg, list[0].material); for (const o of list) { scene.remove(o); o.geometry.dispose(); if (o.material !== list[0].material) o.material.dispose(); } for (const g of geos) g.dispose(); scene.add(mesh); } }
const furnitureLoading = REAL && !/[?&]bake=0\b/.test(location.search) ? import('./library-furnish.js').then((m) => m.loadFurniture().then((F) => [m, F])).catch((e) => { console.warn('new furniture unavailable', e); return [null, null]; }) : Promise.resolve([null, null]);
const PHONEISH = matchMedia('(max-width: 820px), (pointer: coarse)').matches; /* the room is painted once into textures, then the photos are let go (library-bake.js; &bake=0 keeps the old way) */
const roomReady = PILOT && roomFirst.then(() => import('./paint-pilot.js')).then(({ applyPilot }) => applyPilot({ THREE, scene, renderer, composer, camera, M, mode: PILOT, skip: [...readers.map((p) => p.g), you.g, blob, ring] })).then((P) => { window.__pilot = P; if (REAL && !/[?&]vis=0\b/.test(location.search)) return import('./real-visual.js').then(({ initVisual }) => { window.__visual = initVisual({ scene, renderer, composer, camera, M, sun, bloom, pilot: P, reduce, people: window.__people }); }).then(() => { if (/[?&]bake=0\b/.test(location.search)) return; return Promise.all([import('./library-bake.js'), furnitureLoading]).then(([{ bakeRoom, dropPhotos }, [mod, F]]) => { const r = bakeRoom({ scene, renderer, M, pilot: P, W, L, small: PHONEISH }); dropPhotos({ scene, pilot: P, keep: ['roofGlass'] }); if (mod) r.stats.placed = mod.furnish({ scene, F, places: PLACES, books: BOOKS, env: window.__visual?.env, W, L, small: PHONEISH }); r.sunOnce(); window.__bake = r.stats; }); }).catch((e) => console.warn('visual pass did not load', e)); }).catch((e) => console.warn('pilot did not load', e));
/* 2026-12-25: the loading cover (essays.html #veil) stays up until the photo room and Rowan are both in, then fades: no plain room, no pop-in */
{ const V = window.__veil; if (V) { THREE.DefaultLoadingManager.onProgress = (u, l, t) => V.progress(l / t * .95);
  const rowanUp = () => new Promise((res) => { const t = () => (window.__noRowan || (window.__rowan && window.__rowan.ready)) ? res() : setTimeout(t, 80); t(); });
  const frames = () => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))); setTimeout(r, 1500); });
  /* 2026-12-27: also wait for the readers (no one appearing in an empty chair after the reveal), Rowan's transformed form (its
     set-up froze the page for about a second just after the reveal), then for the room to draw smoothly. Each wait is capped. */
  const cap = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(r, ms))]);
  const castUp = () => PEOPLE && peopleLoading ? peopleLoading.then((people) => people.ready) : null;
  const wardenUp = () => new Promise((res) => { const t = () => (window.__noRowan || (window.__rowan && (window.__rowan.wardenReady || window.__rowan.wardenFailed))) ? res() : setTimeout(t, 100); t(); });
  const smooth = () => new Promise((res) => { let last = performance.now(), ok = 0; const t0 = last; const f = (n) => { ok = n - last < 40 ? ok + 1 : 0; last = n; if (ok >= 12 || n - t0 > 3000) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); setTimeout(res, 3500); });
  Promise.all([roomReady || null, PEOPLE ? rowanUp() : null]).then(() => Promise.all([cap(castUp(), 9000), PEOPLE ? cap(wardenUp(), 9000) : null])).then(frames).then(smooth).then(() => V.done(), () => V.done()); } }
if (PEOPLE) {
  window.__chars = Object.assign(window.__chars || {}, { rowan: true });
  const loading = peopleLoading;
  // the visitor's own character can show before the projected room is up (all its meshes are skinned, which the pilot
  // leaves alone); the rest of the cast group (the front desk, the contact shadows) still waits for the room
  loading.then((people) => { if (cast) return; scene.add(people.player.holder); cast = window.__people = people; window.__me = people.player; }).catch(() => {});
  Promise.all([roomReady,loading]).then(([,people]) => {
    people.group.add(people.player.holder);
    scene.add(people.group);
    cast = window.__people = people;
    window.__me = people.player;
    (rowanLoading || import('./rowan-mode.js')).then(({ rowanMode }) => rowanMode({ people, scene, camera, renderer, snd, reduce, room: { SOLID, CIRC, LOW }, lib: window.__lib })) /* 2026-12-25: the beam and time reversal (rowan-combat.js, env-break.js) are removed */.catch((e) => { window.__noRowan = true; console.warn('Rowan mode unavailable', e); });
  }).catch(error => {
    window.__noRowan = true;
    if (!FP && !OWL) me.root.visible = true;
    console.warn('Library people unavailable',error);
  });
}
if (PLAY) import('./play/play.js').then(({ initPlay }) => { P = initPlay({ THREE, scene, camera, renderer, composer, M, snd, ESSAYS, lit, LEVERS, SEATS, fire, fireLight, clock, reader, list: $('list'), keys, reduce, W, L, GLY, HEARTH, human, owl, you, blob, ring, cam, look,
  get pos() { return pos; }, get vel() { return vel; }, get yaw() { return yaw; }, set yaw(v) { yaw = v; }, get dYaw() { return dYaw; }, set dYaw(v) { dYaw = v; }, get heading() { return heading; }, set heading(v) { heading = v; },
  get FP() { return FP; }, get OWL() { return OWL; }, get sit() { return sit; }, get stair() { return stair; }, get lvl() { return lvl; }, set lvl(v) { lvl = v; }, get near() { return near; }, get seatNear() { return seatNear; }, get path() { return path; }, get intro() { return intro; }, set intro(v) { intro = v; }, get openAt() { return openAt; },
  cancel() { path = null; then = null; preSit = null; ring.userData.on = false; if (stair) { stair.auto = false; stair.then = null; } }, free, freeU, collide, openEssay, goRead, goTo, goSit, standUp, stairNear, controls, letGo,
  character: (name) => $('characterBar').querySelector(`[data-character="${name}"]`)?.click() }); window.__play = P; }).catch((e) => console.warn('play did not load', e));
if (REAL && !PLAY && !PLATE) import('./play/environmental-effects.js').then(({ initEnv }) => { window.__env = initEnv({ THREE, scene, fire, fireLight, reduce, W, L, HEARTH, snd, composer, lit, SEATS, get pos() { return pos; }, get lvl() { return lvl; }, get sit() { return sit; } }); }).catch((e) => console.warn('room effects did not load', e)); /* the hyper-real look's fire, dust, contact shadows, grade and time of day (play/environmental-effects.js) */
window.__lib = { get character(){return cast && !OWL && !FP ? 'julian' : CHOICE ? (OWL?'owl':'reader') : 'legacy';}, get camPose() { return [camera.position.toArray(), look.toArray(), camera.fov, camera.aspect]; }, freeAt: (x, z) => free(x, z), routeLen: (x0, z0, x1, z1) => { const r = route(V3(x0, 0, z0), V3(x1, 0, z1)); return r ? r.length : -1; }, snd, sitAt: (i) => goSit(SEATS[i]), get sitting() { return sit && +sit.k.toFixed(2); }, stand: () => standUp(), spots: () => lit.map((o) => [o.essay.slug, o.x, o.z, o.s]), readers: () => readers.map((p) => [+p.yaw.toFixed(2), +p.pitch.toFixed(2), p.flip >= 0]), flipAll: () => readers.forEach((p) => { p.next = 0; }), walkTo: (x, z) => goTo(V3(x, 0, z), false), goGallery: (z) => goTo(V3(7.3, GLY, z), true), goUp: (x, z) => goTo(V3(x, GLY, z), true), goDown: (x, z) => goTo(V3(x, 0, z), false), climbAt: (i, d) => climb(d, false, null, TRACKS[i]), stairAt: (i, f) => { const t = TRACKS[i]; path = null; then = null; lvl = 0; pos.copy(t.bot); climb(1, false, null, t); stair.s = f * stair.len; stair.v = 0; onTrack(stair.s, pos); }, get lvl() { return stair ? +(stair.s / stair.len).toFixed(2) + (stair.dir > 0 ? 'up' : 'down') : lvl; }, climb: (d) => climb(d), get path() { return path && path.length; }, get pathPts() { return path && path.map((q) => [+q.x.toFixed(2), +q.z.toFixed(2)]); }, pos, set: (x, z, y, p = 0, g = 0) => { stair = null; lvl = g; pos.set(x, g ? GLY : 0, z); yaw = y; heading = y; dYaw = 0; pitch = p; intro = 1; if(CHOICE){air.reset();human.reset();} }, intro: (v) => { intro = v; }, composer, renderer, scene, SOLID, CIRC, get near() { return near?.essay.slug; }, read: (k) => goRead(typeof k === "string" ? lit.find((o) => o.essay.slug === k) : lit[k]), get reading() { return !!reader.open; }, get heading() { return heading; }, get who() { return curC(); }, get busy() { return busy() || !!(P && P.busy()) || !!sit || !!stair; }, get stick() { return P && P.ctrl && P.ctrl.stick ? P.ctrl.stick() : null; }, setSpeed: (o) => { const was = { ...SPD }; Object.assign(SPD, o); return was; }, setAccel: (up, down) => { ACC = up ? [3 / up, 3 / down] : [3.2, 6]; }, suspendMove: (on) => { if (HOLD && !on) { cam.copy(camera.position); camera.getWorldDirection(tmp); look.copy(camera.position).addScaledVector(tmp, Math.max(1, camera.position.distanceTo(pos))); camV.set(0, 0, 0); lookV.set(0, 0, 0); vel.set(0, 0, 0); } HOLD = !!on; }, get suspended() { return HOLD; }, onFrame: (f) => { FRAME_HOOKS.push(f); return () => { const i = FRAME_HOOKS.indexOf(f); if (i >= 0) FRAME_HOOKS.splice(i, 1); }; }, camera, reduce }; // read/reading/heading: cp15 directed-sequence hooks
