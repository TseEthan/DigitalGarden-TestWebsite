// Contact: Ethan at a window table in a New York cafe. Hover and he waves. Poke him and, well.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { makeStage, still, tex, soft, mixer, weld } from './stage.js';
import { makeEthan, REST, ease, clamp, ss } from './ethan.js';
import { makeStreet } from './street.js';
import { paintMats } from './paint.js';
import { makeProjector, projectorCard } from './project.js';

// ?plate=room|ethan renders the still plate a painting is made from: a fixed master camera (PROJ), nothing that moves.
export const PROJ = { pos: [-.25, 1.32, 4.4], at: [-.25, 1.32, -1], fov: 38 }; const PLATE = new URLSearchParams(location.search).get('plate');
// The painted room (paint/cafe-*) cast back onto the scene from PROJ: the default since 2026-12-25 (user approved). ?look=plain shows the old 3D room.
/* 2026-12-25, changed 2026-12-27: the live painting (canvas) waits for every painted piece, then fades in over the blurred backdrop */
const VEIL = new Set(['room', 'walk', 'boats', 'me']), veil = (k) => { VEIL.delete(k); if (!VEIL.size && window.__veil) requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => { try { if (!still) intro = 0; } catch (e) {} window.__veil.done(); }))); }; // the push-in starts as the painting appears
const PROJECT = !/look=plain/.test(location.search), ME_RECT = [1515 / 4096, 806 / 2304, 1429 / 4096, 1429 / 2304]; let walkers = null, lampCard = null, cupCard = null, meCard = null, meShown = true, meFace = null, meOld = null, meHead = null, blinkAt = 3, faceCur = null, faceQ = [], smear = 0; const BREATH = { value: 0 }; const FACES = 'base type2 blink glance wave1 wave2 sip laugh nervous annoyed angry eyeroll facepalm crossed loudtype stop temper burst singed singed2'.split(' '); // where the painted figure's crop sits in the room painting
const $ = (id) => document.getElementById(id), PI = Math.PI, rnd = mixer(19), scene = new THREE.Scene(), street = makeStreet(), camera = new THREE.PerspectiveCamera(30, 1, .1, 120);
const M = (c, o) => new THREE.MeshStandardMaterial({ color: c, roughness: .8, ...o }), box = (w, h, d, r) => r ? new RoundedBoxGeometry(w, h, d, 3, r) : new THREE.BoxGeometry(w, h, d), put = (geo, m, x, y, z, par = scene, cast = true) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; par.add(o); return o; };

/* ---------- the room ---------- */
const WIN = { l: -.8, r: .84, b: .66, t: 2.24, z: -1.05 }, wall = M('#24493e', { roughness: .95 }), wood = M('#6d4027', { roughness: .55 }), dark = M('#4a2a1a', { roughness: .6 }), brass = M('#d9a24e', { roughness: .32, metalness: .75 }), marble = M('#efeae0', { roughness: .35 });
{ const z = WIN.z - .1; const sh = new THREE.Shape([[-8, -.5], [8, -.5], [8, 7], [-8, 7]].map((a) => new THREE.Vector2(...a))); sh.holes.push(new THREE.Path([[WIN.l, WIN.b], [WIN.l, WIN.t], [WIN.r, WIN.t], [WIN.r, WIN.b]].map((a) => new THREE.Vector2(...a)))); put(new THREE.ExtrudeGeometry(sh, { depth: .2, bevelEnabled: false }), wall, 0, 0, z - .1);
  const f = .075, cx = (WIN.l + WIN.r) / 2, w = WIN.r - WIN.l, h = WIN.t - WIN.b, cy = (WIN.t + WIN.b) / 2; for (const x of [WIN.l, WIN.r]) put(box(f, h + f, .16, .012), wood, x, cy, WIN.z + .03); put(box(w + f + .1, .1, .2, .014), wood, cx, WIN.t + .02, WIN.z + .04); put(box(w + .24, .055, .3, .014), wood, cx, WIN.b, WIN.z + .1); put(box(w, .04, .07), wood, cx, 1.88, WIN.z); put(box(.04, WIN.t - 1.88, .07), wood, cx, (WIN.t + 1.88) / 2, WIN.z);
  // panelling below, and a slim rail that carries on past the window
  put(box(14, .05, .06, .01), dark, 0, .52, WIN.z + .03); for (let i = -14; i < 15; i++) put(box(.36, .34, .025, .01), M('#1f4136', { roughness: .9 }), i * .46, .25, WIN.z + .012); put(box(14, .1, .05), dark, 0, .03, WIN.z + .03); }
const floor = put(new THREE.PlaneGeometry(14, 9).rotateX(-PI / 2), M('#ffffff', { roughness: .5, map: tex(256, 256, (x) => { x.fillStyle = '#e9dfcb'; x.fillRect(0, 0, 256, 256); x.fillStyle = '#2d4a40'; x.fillRect(0, 0, 128, 128); x.fillRect(128, 128, 128, 128); }, true) }), 0, 0, 2.4, scene, false); floor.material.map.repeat.set(14, 9);
const sheen = new THREE.Mesh(new THREE.PlaneGeometry(WIN.r - WIN.l, WIN.t - WIN.b), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: .2, map: tex(256, 220, (x) => { x.fillStyle = '#fff'; for (const [a, w, o] of [[30, 44, .3], [92, 14, .22], [196, 30, .2]]) { x.globalAlpha = o; x.beginPath(); x.moveTo(a + 60, 0); x.lineTo(a + 60 + w, 0); x.lineTo(a + w - 40, 220); x.lineTo(a - 40, 220); x.fill(); } }) })); sheen.position.set((WIN.l + WIN.r) / 2, (WIN.t + WIN.b) / 2, WIN.z - .02); scene.add(sheen);

/* ---------- the table, turned toward the visitor's left ---------- */
const TURN = -.8, seat = new THREE.Group(); seat.position.set(.02, 0, -.3); seat.rotation.y = TURN; scene.add(seat); const TOP = .75, spot = (x, z) => [x, z + .56];
const s0 = seat.children.length; put(new THREE.CylinderGeometry(.43, .43, .028, 64), marble, 0, TOP - .014, .56, seat); put(new THREE.CylinderGeometry(.437, .437, .018, 64), brass, 0, TOP - .016, .56, seat); put(new THREE.CylinderGeometry(.03, .035, .7, 18), M('#23282a', { roughness: .5 }), 0, .37, .56, seat); put(new THREE.CylinderGeometry(.2, .23, .03, 32), M('#23282a', { roughness: .5 }), 0, .02, .56, seat);
const s1 = seat.children.length;
{ put(new THREE.CylinderGeometry(.21, .2, .04, 40), wood, 0, .47, -.02, seat); for (const [x, z] of [[-.15, -.17], [.15, -.17], [-.15, .13], [.15, .13]]) put(new THREE.CylinderGeometry(.015, .013, .46, 10), wood, x, .23, z, seat); for (const r of [.2, .13]) { const a = put(new THREE.TorusGeometry(r, .0145, 12, 40, PI), wood, 0, .78 - (.2 - r) * .5, -.2, seat); for (const s of [-1, 1]) put(new THREE.CylinderGeometry(.0145, .0145, .31, 10), wood, s * r, .63 - (.2 - r) * .25, -.2, seat); a.rotation.x = -.06; } }
const s2 = seat.children.length, oldTable = seat.children.slice(s0, s1), oldChair = seat.children.slice(s1, s2);
const laptop = new THREE.Group(), shell = M('#c4c9cc', { roughness: .4, metalness: .35 }); { const [x, z] = spot(0, -.06); laptop.position.set(x, TOP, z); seat.add(laptop); put(box(.33, .014, .225, .006), shell, 0, .008, 0, laptop); put(box(.29, .002, .1), M('#3a3f43'), 0, .0155, -.0 + .035, laptop, false); const lid = new THREE.Group(); lid.position.set(0, .012, .11); lid.rotation.x = .32; laptop.add(lid); laptop.lid = lid; put(box(.33, .222, .009, .004), shell, 0, .111, 0, lid); const sc = put(new THREE.PlaneGeometry(.31, .2).rotateY(PI), new THREE.MeshBasicMaterial({ color: '#dcecf4' }), 0, .112, -.0052, lid, false); sc.castShadow = false; for (const [a, w, c] of [[-.07, .05, '#e0a44a'], [.05, .1, '#4f8f7a']]) put(new THREE.PlaneGeometry(w, .07).rotateY(PI), new THREE.MeshBasicMaterial({ color: c }), a, .12, -.0058, lid, false); put(new THREE.CircleGeometry(.014, 24), brass, 0, .116, .0052, lid, false); }
const cup = new THREE.Group(); { const [x, z] = spot(.25, .1), P = M('#f6f1e6', { roughness: .35 }); cup.position.set(x, TOP, z); seat.add(cup); put(new THREE.CylinderGeometry(.068, .05, .01, 32), P, 0, .006, 0, cup); put(new THREE.LatheGeometry([[0, .012], [.026, .012], [.032, .02], [.041, .05], [.044, .074], [.04, .074], [.037, .05], [0, .045]].map((a) => new THREE.Vector2(...a)), 32), P, 0, 0, 0, cup); put(new THREE.CircleGeometry(.0395, 28).rotateX(-PI / 2), M('#8a5a38', { roughness: .3 }), 0, .064, 0, cup, false); put(new THREE.TorusGeometry(.017, .0045, 8, 20), P, .052, .045, 0, cup); }
const book = new THREE.Group(); { const [x, z] = spot(-.27, .07); book.position.set(x, TOP, z); book.rotation.y = .5; seat.add(book); put(box(.135, .018, .19, .006), M('#b5482f'), 0, .01, 0, book); put(box(.127, .012, .182), M('#f7f0e0'), .005, .01, 0, book); const r = put(new THREE.TorusGeometry(.028, .0055, 10, 32).rotateX(PI / 2), M('#5a3626'), 0, .026, 0, book); r.scale.y = 1.5; put(new THREE.CylinderGeometry(.019, .019, .008, 28), brass, 0, .03, .027, book); put(new THREE.CircleGeometry(.0155, 28).rotateX(-PI / 2), M('#fdf8ea'), 0, .0345, .027, book, false); } // notebook, and a wristwatch resting on it
const glowT = soft(), steam = Array.from({ length: 5 }, (_, i) => { const p = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, color: '#fff6e6', transparent: true, opacity: 0, depthWrite: false })); cup.add(p); p.k = i / 5; return p; });
// a lamp over the table, and a plant in the quiet corner
const lamp = new THREE.Group(); lamp.position.set(-.42, 4.4, -.35); scene.add(lamp); put(new THREE.CylinderGeometry(.005, .005, 2.2, 6), dark, 0, -1.1, 0, lamp); put(new THREE.LatheGeometry([[.02, .11], [.035, .1], [.06, .07], [.125, .02], [.15, -.03], [.146, -.032], [.12, .014], [.02, .09]].map((a) => new THREE.Vector2(...a)), 40), M('#d9a24e', { roughness: .35, metalness: .6, side: THREE.DoubleSide }), 0, -2.24, 0, lamp); put(new THREE.SphereGeometry(.035, 18, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd79a').multiplyScalar(1.8) }), 0, -2.24, 0, lamp, false);
const plant = new THREE.Group(); { const p = plant; p.position.set(1.5, 0, -.62); scene.add(p); put(new THREE.CylinderGeometry(.17, .13, .3, 30), M('#c96f4a'), 0, .15, 0, p); put(new THREE.CylinderGeometry(.155, .155, .02, 30), M('#3a2a20'), 0, .295, 0, p); const lg = new THREE.SphereGeometry(1, 18, 12).scale(.1, .014, .16).translate(0, 0, .16), gs = [M('#3f7a4e'), M('#4f8f58'), M('#2f6543')]; put(new THREE.CylinderGeometry(.012, .018, .75, 8), M('#6b4a33'), 0, .66, 0, p); for (let i = 0; i < 15; i++) { const l = put(lg, gs[i % 3], 0, .42 + i * .044, 0, p), k = 1 - i * .022; l.rotation.order = 'YXZ'; l.rotation.set(-.35 - i * .03, i * 2.4, 0); l.scale.setScalar(k); } }

weld(scene); // the walls, frame and panelling never move

/* the table, chair and fig are modelled in Blender (blender/cafe.py); the simple ones above stand in until the file arrives */
{ const leaf = (c) => M(c, { roughness: .85, side: THREE.DoubleSide }), MAT = { marble, brass, iron: M('#23282a', { roughness: .45, metalness: .3 }), wood: M('#8a4f2c', { roughness: .5 }), cane: M('#d8bd86', { roughness: .85 }),
    pot: M('#c96f4a'), soil: M('#3a2a20'), stem: M('#6b4a33'), leaf0: leaf('#2f6a40'), leaf1: leaf('#3c7d4a'), leaf2: leaf('#245536'), rib: M('#9cc07e', { roughness: .6 }) };
  const draco = new DRACOLoader().setDecoderPath(new URL('./vendor/three/addons/libs/draco/gltf/', import.meta.url).href);
  new GLTFLoader().setDRACOLoader(draco).load(new URL('./models/cafe.glb', import.meta.url).href, (gl) => {
    const parts = []; gl.scene.traverse((m) => { if (m.isMesh) parts.push(m); });
    const swap = (kind, old, par, x = 0, y = 0, z = 0) => { for (const o of old) o.removeFromParent(); for (const m of parts.filter((m) => m.name.startsWith(kind + '_'))) { m.removeFromParent(); m.material = MAT[m.material.name] || MAT.wood; m.castShadow = m.receiveShadow = true; m.position.set(x, y, z); par.add(m); } };
    swap('table', oldTable, seat, 0, 0, .56); swap('chair', oldChair, seat); swap('plant', [...plant.children], plant); paintMats(MAT, 'cafe'); draco.dispose(); if (PROJECT) painted(); else ['room', 'walk', 'boats', 'me'].forEach(veil);
  });
}

/* ---------- light ---------- */
scene.add(new THREE.HemisphereLight('#fff0dc', '#4d4034', 1.15)); const key = new THREE.DirectionalLight('#ffe9cd', 1.75); key.position.set(-1.6, 3.4, 3.6); key.target.position.set(.1, .9, -.3); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -2.2, right: 2.2, top: 2, bottom: -2, near: .5, far: 9 }); key.shadow.bias = -.0006; key.shadow.normalBias = .012; key.shadow.radius = 4; scene.add(key, key.target);
const rim = new THREE.DirectionalLight('#f3f8ff', 2.5); const fill = new THREE.DirectionalLight('#fff3e4', .75); fill.position.set(1.2, 1.6, 4); scene.add(fill); rim.position.set(1.9, 2.5, -2.6); rim.target.position.set(0, .8, 0); scene.add(rim, rim.target); const warm = new THREE.PointLight('#ffc27a', 1.7, 3.2, 1.7); warm.position.set(-.3, 2.02, -.3); scene.add(warm); const pool = new THREE.PointLight('#ffbe7d', 1.1, 5, 1.6); pool.position.set(-2, 1.9, .1); scene.add(pool);

/* ---------- Ethan ---------- */
const me = makeEthan(), s = { ...REST }; me.root.position.set(0, .56, 0); seat.add(me.root); const you = { a: .8 }; // how far he turns to face the visitor
const T = .205; // table top, measured from his hips
const eye = (o = {}) => ({ twist: you.a * .18, hy: you.a * .8, hx: .0, lx: .25, Ry: T + .05, Ly: T + .05, ...o });
const work = (t) => { const burst = ss(-.2, .3, Math.sin(t * .9) + .4 * Math.sin(t * 2.3)), n = (k) => Math.max(0, Math.sin(t * 11 + k * 2.2)) * .016 * burst; return { hx: .3, hy: .02 + Math.sin(t * .5) * .05, ly: -.55, Rx: -.075, Lx: .075, Rz: .33, Lz: .33, Ry: T + .045 + n(0), Ly: T + .045 + n(1), RNy: -1, LNy: -1, Rc: .55, Lc: .55, lean: .1, mc: .28, mw: .13 }; };
const wave = (t, o = {}) => { const a = you.a * .9, w = still ? 0 : Math.sin(t * 8.5); return eye({ Rx: -.37 + w * .06, Ry: .76, Rz: .13, RNx: Math.sin(a), RNy: 0, RNz: Math.cos(a), Rc: .04, mc: 1, mw: .235, mo: .34, by: .35, hz: .07, blush: .6, ...o }); };
const smile = (o) => eye({ mc: 1, mw: .2, blush: .5, by: .15, ...o });
const fists = { Rx: -.17, Lx: .17, Rz: .34, Lz: .34, Ry: T + .035, Ly: T + .035, Rc: 1.7, Lc: 1.7 }, crossed = { el: 1, Rx: .05, Ry: .26, Rz: .2, RNx: 0, RNy: 0, RNz: -1, Rc: .5, Lx: -.05, Ly: .3, Lz: .235, LNx: 0, LNy: 0, LNz: -1, Lc: .5 };
const mad = (o) => eye({ ba: 1, by: -.45, mc: -.7, mw: .15, red: .35, vein: 1, blush: .4, ...fists, ...o });

/* each poke plays one of these: [seconds, pose or pose(t), how quickly he gets there, what he says] */
const jig = (t, f, a) => still ? 0 : Math.sin(t * f) * a;
const POKES = [
  { note: 'Ethan laughs.', go: [[1.9, (t) => eye({ happy: 1, mo: .75, mc: 1, mw: .24, hx: -.16 + jig(t, 19, .05), hz: .1, rise: Math.abs(jig(t, 13, .022)), lean: -.04, blush: 1, Rx: -.02, Ry: .3, Rz: .19, RNz: -1, RNy: 0, Rc: .5 }), 12, 'Ha! Okay, that tickles.'], [1.1, smile(), 6]] },
  { note: 'Ethan looks nervous.', go: [[2.4, (t) => eye({ wob: 1, sweat: ss(0, 1, t), mc: .3, mw: .16, ba: -.9, by: .55, lx: t % 1.5 < .8 ? -.9 : .5, Rx: -.17, Ry: .67, Rz: -.1, RNz: 1, RNy: 0, Rc: .7 + jig(t, 12, .35), hx: .08, hz: -.1, lean: -.06 }), 10, 'Heh. Hi again.'], [1, eye({ sweat: .7, mc: .4, ba: -.6, by: .3, wob: .4 }), 5]] },
  { note: 'Ethan is annoyed.', go: [[.9, eye({ lid: .5, mc: -.1, mw: .12, by: -.25 }), 9], [1.9, (t) => eye({ lid: .56, mc: -.4, mw: .13, by: -.3, ba: .3, Ly: T + .045 + Math.max(0, jig(t, 15, .022)), Lc: .25, hz: -.06 }), 8, 'Can I help you?']] },
  { note: 'Ethan is angry.', go: [[.3, mad({ Ry: .5, Ly: .5, rise: .03, ba: 1.2 }), 18], [2.1, (t) => mad({ lean: .16, mo: t < .9 ? .6 : 0, shake: .2, teeth: 1 }), 24, 'Hey! Cut it out.', 'thump'], [.9, mad({ red: .2 }), 5]] },
  { note: 'Ethan rolls his eyes.', go: [[1.5, (t) => eye({ lid: .22, ly: .95, lx: -.9 + 1.8 * ss(.1, 1.2, t), hx: -.2, hz: .16 - .3 * ss(.1, 1.2, t), mc: -.3, mw: .14, mo: .16, teeth: 0, by: .2 }), 9, 'Oh, come on.'], [1.5, eye({ lid: .6, mc: -.45, mw: .13, hx: .12, lean: .14 }), 4]] },
  { note: 'Ethan puts his face in his hand.', go: [[2.5, (t) => ({ twist: .1, hy: .28, hx: .3, hz: jig(t, 3.4, .05), Rx: -.035, Ry: .585, Rz: .23, RNx: 0, RNy: -.2, RNz: -1, Rc: .28, open: 0, mc: -.6, mw: .14, by: -.3, ba: .4, lean: .14, Ly: T + .05 }), 9, 'Unbelievable.'], [1, eye({ lid: .5, mc: -.35, mw: .12 }), 5]] },
  { note: 'Ethan crosses his arms and turns away.', go: [[2.9, (t) => ({ ...crossed, twist: -.3, hy: -.5, hx: -.2, open: t < 1.7 || t > 2.5 ? 0 : 1, lx: 1, mc: -.75, mw: .12, ba: .5, by: .1, lean: -.05 }), 8, 'Hmph.'], [1, eye({ ...crossed, lid: .4, mc: -.5, mw: .12, ba: .4 }), 5]] },
  { note: 'Ethan types very loudly.', go: [[2.6, (t) => ({ ...work(t), hx: .24, ba: 1, by: -.5, ly: -.4, mc: -.5, grit: .5, mw: .17, red: .22, Ry: T + .045 + Math.max(0, jig(t, 31, .07)), Ly: T + .045 + Math.max(0, jig(t + .1, 31, .07)), lean: .17, shake: .12 }), 12, 'I’m working here!', 'clatter'], [1, eye({ ba: .8, by: -.4, lid: .3, mc: -.5, mw: .13 }), 9]] },
  { note: 'Ethan holds up a hand to stop you.', go: [[2.5, (t) => { const a = you.a; return eye({ Rx: .02 + jig(t, 9, .02), Ry: .5, Rz: .42, RNx: Math.sin(a), RNy: .1, RNz: Math.cos(a), Rc: 0, open: 0, hx: -.06, hy: a * .5, hz: -.08, mc: -.5, mw: .13, by: .25, ba: .3, lean: -.08 }); }, 11, 'Nope. No. Stop.'], [.9, eye({ lid: .55, mc: -.5, mw: .13, ba: .5 }), 5]] },
  { note: 'Ethan loses his temper.', go: [[.35, mad({ Rx: -.28, Lx: .28, Ry: .72, Ly: .72, rise: .09, hx: -.2, wide: .5 }), 16], [3.9, (t) => mad({ rise: .12, lean: .3, hx: -.12, ba: 1.3, mo: .45 + Math.abs(jig(t, 10, .5)), mw: .2, teeth: 1, red: .75, shake: .4, wide: .35, hairUp: .3 }), 22, 'Are you going to contact me, or just keep poking me?!', 'slam'], [1.4, mad({ red: .5, lid: .25 }), 4]] },
  ...['You’re still doing it.', 'I can feel my eyebrows.', 'One more. Try me.', 'Don’t. You. Dare.'].map((say, i) => ({ note: 'Ethan is about to burst.', go: [[2.6, (t) => mad({ red: .62 + i * .13, shake: .4 + i * .32, hs: 1.04 + i * .075 + Math.abs(jig(t, 7 + i * 2, .025)), grit: i > 1 ? 1 : .4 * i, wide: .3 + i * .22, hairUp: .3 + i * .23, rise: .03 + i * .02, mw: .17 + i * .02, mc: -.5, sweat: 1 }), 16, say, 'puff' + i], [2, mad({ red: .5 + i * .1, shake: .2, hs: 1.02 + i * .05, hairUp: .2 + i * .2 }), 3]] })),
];
const BACK = { note: 'Ethan is back, a little singed.', go: [[1.7, eye({ wide: .9, mc: 0, mw: .07, mo: .12, teeth: 0, by: .8, hairUp: 1.5 }), 14], [3, eye({ mc: .8, mw: .2, ba: -.6, by: .4, hairUp: 1.2, hz: .08 }), 6, 'Okay. Email works too.', 'email'], [1.8, smile({ hairUp: .6 }), 3]] };
const frameFor = (a, i, t, now) => { // the painted frame for what he is doing: drawn poses, held, on twelves
  if (a === HELLO || a === HI) return i === 0 ? (Math.floor(t * 4) % 2 ? 'wave2' : 'wave1') : 'glance';
  if (a === GLANCE) return 'glance'; if (a === SIP) return 'sip';
  if (a === BACK) return i === 0 ? 'singed' : 'singed2';
  const k = POKES.indexOf(a); if (k >= 0) return k === 0 && i > 0 ? 'glance' : ['laugh', 'nervous', 'annoyed', 'angry', 'eyeroll', 'facepalm', 'crossed', 'loudtype', 'stop', 'temper'][k] || 'burst';
  if (now > blinkAt && now < blinkAt + .13) return 'blink'; if (now > blinkAt + .13) blinkAt = now + 2.5 + rnd() * 3.5;
  return Math.floor(now * 3) % 2 ? 'type2' : null; };
// Between two painted poses: in-betweens from the flow where it is reliable (paint/me/tw.json), else a one-step drawn dissolve.
const faceShow = (card, n, op) => { const t = meFace.userData.frames[n || 'base']; card.visible = !!t; if (t) { if (card.material.map !== t) { card.material.map = t; card.material.needsUpdate = true; } card.material.opacity = op; } };
function faceStep(want) {
  if (faceQ.length) { faceShow(meFace, faceQ.shift(), 1); meOld.visible = false; return; }
  if (smear) { smear--; faceShow(meFace, faceCur, 1); meOld.visible = false; return; }
  if (want === faceCur) { faceShow(meFace, faceCur, 1); meOld.visible = false; return; }
  const a = faceCur || 'base', b = want || 'base', T = meFace.userData.tw, q = T[a + '>' + b] || (T[b + '>' + a] && [...T[b + '>' + a]].reverse());
  if (q) { faceQ = [...q.slice(1), b]; faceShow(meFace, q[0], 1); meOld.visible = false; }
  else { faceShow(meOld, a, 1); faceShow(meFace, b, .5); smear = 1; }
  faceCur = want; }
const breathe = (m) => { m.onBeforeCompile = (sh) => { sh.uniforms.uBreath = BREATH; sh.vertexShader = 'uniform float uBreath;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed.y += uBreath * smoothstep(.05, .7, position.y);'); }; m.needsUpdate = true; };
const HELLO = { go: [[2.6, (t) => wave(t), 9], [1.2, smile(), 5]] }, GLANCE = { go: [[2, smile({ mw: .17 }), 5]] }, HI = { go: [[2.3, (t) => wave(t, { mo: 0 }), 7], [.8, smile(), 5]] }, SIP = { go: [[1.1, { hy: -.35, hx: -.02, Lx: .1, mc: .4, lx: -.4, twist: -.08, Ry: T + .05, Ly: T + .05 }, 4], [1.6, { hy: -.75, hx: -.04, mc: .45, lx: -.5, twist: -.15, Ry: T + .05, Ly: T + .05 }, 3]] }; // looks out at the street

/* ---------- confetti, smoke and one very large star ---------- */
const CN = 340, cPos = [], conf = new THREE.InstancedMesh(box(.026, .003, .04), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), CN), cols = ['#f2b21b', '#d8563f', '#f7f0e0', '#4f8f7a', '#3f6f8f', '#e58fa2'].map((c) => new THREE.Color(c)); for (let i = 0; i < CN; i++) { conf.setColorAt(i, cols[i % 6]); cPos.push({ p: new THREE.Vector3(0, -9, 0), v: new THREE.Vector3(), r: new THREE.Euler(), w: rnd() * 9 + 3, big: i % 17 === 0 ? 3.2 : 1 }); } conf.frustumCulled = false; conf.visible = false; scene.add(conf);
const PN = 46, puffs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 3), new THREE.MeshLambertMaterial({ color: '#fff3e0', emissive: '#6a5140', emissiveIntensity: .35 }), PN), pf = Array.from({ length: PN }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), a: 9, life: 1, r: .1 })); puffs.frustumCulled = false; scene.add(puffs); let pi = 0; const puff = (x, y, z, vx, vy, vz, r, life) => { const p = pf[pi++ % PN]; p.p.set(x, y, z); p.v.set(vx, vy, vz); p.r = r; p.life = life; p.a = 0; };
const star = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.42), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false, map: tex(1024, 768, (x) => { const burst = (n, a, b, c) => { x.fillStyle = c; x.beginPath(); for (let i = 0; i < n * 2; i++) { const r = i % 2 ? b : a * (.86 + .14 * Math.sin(i * 5.3)), q = i / n * PI; x[i ? 'lineTo' : 'moveTo'](512 + Math.cos(q) * r * 1.3, 384 + Math.sin(q) * r); } x.closePath(); x.fill(); }; burst(17, 382, 270, '#2a1712'); burst(17, 364, 262, '#d8462f'); burst(17, 310, 226, '#f7b51c'); burst(17, 250, 190, '#fff2c4'); x.translate(512, 400); x.rotate(-.1); x.font = '190px "Young Serif",Georgia,serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.lineWidth = 26; x.strokeStyle = '#2a1712'; x.strokeText('POP!', 0, 0); x.fillStyle = '#d8462f'; x.fillText('POP!', 0, 0); }) })); star.renderOrder = 9; star.visible = false; scene.add(star);
const tuft = new THREE.Mesh(me.hair.geometry, me.K.hair), shoes = [-1, 1].map((k) => { const o = new THREE.Mesh(box(.1, .085, .25, .035), me.K.shoe); o.k = k; return o; }), bits = [tuft, ...shoes]; bits.forEach((o) => { o.castShadow = true; o.visible = false; o.v = new THREE.Vector3(); seat.add(o); });
// the pop: 3.5 seconds of stock-footage explosion over the whole page, then he's back, singed. With reduced motion, or if the clip can't play, the POP! star instead
let film = null, filmAt = 0; const boomV = Object.assign(document.createElement('video'), { id: 'boom', src: './media/pop.mp4', preload: 'none', playsInline: true, volume: .6 }); boomV.setAttribute('aria-hidden', 'true'); document.body.append(boomV);
const endFilm = () => { if (!film) return; boomV.classList.remove('on'); setTimeout(() => { boomV.pause(); }, 260); if (filmAt < 0) return; filmAt = -1; at = 1.2; explode(clock); };
boomV.onended = endFilm; boomV.onclick = endFilm; addEventListener('keydown', (e) => { if (e.key === 'Escape') endFilm(); });
function pop() { if (still || boomV.error || boomV.readyState < 3) { film = null; explode(clock); return; } film = boomV; filmAt = 1; me.root.visible = false; meShown = false; boomV.currentTime = 0; boomV.classList.add('on'); boomV.play().catch(() => { film = null; filmAt = 0; boomV.classList.remove('on'); at = 0; explode(clock); }); }
let hop = 0, boom = 0, soot = 0; const C = new THREE.Vector3(), Q = new THREE.Quaternion(), MM = new THREE.Matrix4(), S3 = new THREE.Vector3();
function explode(t) {
  boom = t; me.root.visible = false; meShown = false; hop = 1; seat.localToWorld(C.set(0, .95, .02)); conf.visible = true; for (const c of cPos) { const a = rnd() * 2 * PI, e = rnd() * 1.5 - .25, v = (still ? .8 : 1.5) + rnd() * 2.6; c.p.copy(C); c.p.y += (rnd() - .5) * .6; c.v.set(Math.cos(a) * Math.cos(e) * v, Math.sin(e) * v + 1.5, Math.sin(a) * Math.cos(e) * v * .7 + .5); c.on = true; }
  for (let i = 0; i < 30; i++) { const a = i * 2.4; puff(C.x + Math.cos(a) * .12, C.y + (rnd() - .5) * .5, C.z + Math.sin(a) * .12, Math.cos(a) * 1.1, .35 + rnd() * .8, Math.sin(a) * .8, .1 + rnd() * .09, .9 + rnd() * .7); }
  tuft.position.set(0, 1.35, 0); tuft.v.set(.02, 3.3, .72); shoes.forEach((o) => { o.position.set(o.k * .08, 1.1, .1); o.v.set(o.k * .28, 2.4 + o.k * .3, .45); }); bits.forEach((o) => { o.visible = true; o.rest = false; }); star.position.copy(C).lerp(camera.position, .25); star.visible = !film;
}

/* ---------- what he is doing right now ---------- */
let act = null, at = 0, step = -1, count = 0, lastPoke = -99, nextLook = 2.2, looks = 0, over = false, jolt = 0, clock = 0; const say = $('say'), news = $('news'), btn = $('me'), mail = document.querySelector('.links a');
const speak = (text) => { say.classList.toggle('on', !!text); if (text) { say.textContent = text; say.classList.toggle('loud', /[?!]{2}/.test(text)); } };
const play = (a) => { act = a; at = 0; step = -1; speak(''); if (a?.note) news.textContent = a.note; };
const FX = { thump() { hop = .35; }, clatter() {}, slam() { hop = .8; }, email() { mail.classList.add('please'); setTimeout(() => mail.classList.remove('please'), 5200); } };
btn.onclick = () => { if (act === 'gone' || act === BACK && at < 1) return; lastPoke = clock; jolt = 1; count++; if (count > POKES.length) { count = 0; s.hs = 1.5; play('gone'); news.textContent = 'Ethan explodes.'; pop(); } else { if (count === 5 && !still) { boomV.preload = 'auto'; boomV.load(); } play(POKES[count - 1]); } };
const hello = () => { over = true; if (act !== 'gone' && clock - lastPoke > 4 && act !== HELLO) play(HELLO); }; btn.onpointerenter = (e) => e.pointerType !== 'touch' && hello(); btn.onpointerleave = btn.onblur = () => { over = false; }; btn.onfocus = () => btn.matches(':focus-visible') && hello();
let mx = 0, my = 0, cx = 0, cy = 0, intro = still ? 1 : 0; addEventListener('pointermove', (e) => { if (e.pointerType === 'touch') return; mx = e.clientX / innerWidth * 2 - 1; my = e.clientY / innerHeight * 2 - 1; });

const base = { x: 0, y: 0, z: 0 }, P = new THREE.Vector3(), LK = new THREE.Vector3(), links = document.querySelector('.links');
// The words come first: the window is framed to fit the space the text and the menu leave free.
function fit(w, h) {
  const tall = w / h < 1 || w <= 640, f = h / 2 / Math.tan((PROJECT ? 30 : camera.fov) * PI / 360) /* the painted view changes camera.fov every frame, so a second fit must not read it */, r = links.getBoundingClientRect(); lamp.visible = !tall;
  if (tall) { const A = h / 2 - (r.bottom + scrollY) - 18, B = h / 2; base.z = clamp((1.86 * f - 1.05 * A) / (A + B), 2.6, 9); base.y = .46 + B * base.z / f; base.x = -.04; }
  else { const l = r.right + 34, q = w > 900 ? w - 252 : w - 20, span = WIN.r - WIN.l + .22, ppm = Math.min((q - l) / span, f / 4.5), mid = Math.min(l + span * ppm / 2 + (q - l - span * ppm) * .5, q - span * ppm / 2); base.z = f / ppm + WIN.z; base.x = (WIN.l + WIN.r) / 2 - (mid - w / 2) / ppm; base.y = 1.3 + Math.max(0, base.z - 3.5) * .03; }
}
document.fonts?.ready.then(() => stage.size());
function tick(dt, now) {
  clock = now; street.tick(still ? 0 : dt, still ? 0 : now); at += dt;
  /* choose the pose */
  let pose, rate = 6;
  if (act === 'gone') { pose = eye(); if (film && filmAt > 0) { at = 0; } else if (at > 2.7) { film = null; me.root.visible = true; meShown = true; bits.forEach((o) => { o.visible = false; }); soot = 1; Object.assign(s, REST, BACK.go[0][1]); play(BACK); seat.localToWorld(C.set(0, .9, 0)); for (let i = 0; i < 9; i++) puff(C.x, C.y, C.z, Math.cos(i * .7) * .7, .3, Math.sin(i * .7) * .5, .07, .7); } }
  else if (act) { let t = at, i = 0; while (act && i < act.go.length && t > act.go[i][0]) t -= act.go[i++][0]; if (i >= act.go.length) { if (act === HELLO && over) { pose = smile(); rate = 5; at -= dt; step = i; } else { play(null); nextLook = now + 3.5 + rnd() * 3; } } else { const [, p, r, words, fx] = act.go[i]; if (i !== step) { step = i; speak(words || ''); FX[fx]?.(); } pose = typeof p === 'function' ? p(t) : p; rate = r; if (fx?.startsWith('puff') && !still && rnd() < .1 + .07 * fx[4]) { const k = rnd() < .5 ? -1 : 1; me.head.localToWorld(C.set(k * .12, .03, 0)); puff(C.x, C.y, C.z, k * .5, .35, .1, .022 + .008 * fx[4], .7); } } }
  let fi = -1, ft = 0; if (act && act !== 'gone') { let t = at, i = 0; while (i < act.go.length && t > act.go[i][0]) t -= act.go[i++][0]; fi = Math.min(i, act.go.length - 1); ft = t; }
  if (!pose) { pose = work(still || PLATE ? 0 : now); if (!PLATE && now > nextLook) { looks++; play(looks % 3 === 0 ? SIP : looks % 2 ? HI : GLANCE); } }
  if (count && now - lastPoke > 45) count = 0;
  ease(s, pose, dt, rate); jolt *= Math.exp(-dt * 9); hop *= Math.exp(-dt * 7); soot = Math.max(0, soot - dt / 9);
  const keep = [s.twist, s.roll]; s.twist -= jolt * .16; s.roll += jolt * .09; me.apply(s, still ? 0 : now, dt); [s.twist, s.roll] = keep;
  me.K.skin.color.multiplyScalar(1 - soot * .5); me.K.shirt.color.set('#eef0f1').multiplyScalar(1 - soot * .55); const back = act === BACK ? at : 9, b = still ? 1 : 1 - Math.exp(-back * 6) * Math.cos(back * 15); me.root.scale.set(2 - clamp(b, .6, 1.3), Math.max(.03, b), 2 - clamp(b, .6, 1.3));
  const tw = !PROJECT || still || Math.floor(now * 12) !== Math.floor((now - dt) * 12); // painted look: effects move on twelves
  if (meCard) { // the painted figure stands in for the modelled one: same squash on the way back, same jolt when poked
    me.root.visible = false; meCard.visible = meShown; const sq = me.root.scale; meCard.scale.set(sq.x, sq.y, 1);
    const step = Math.floor(now * 12), j = (k) => Math.sin(step * 12.9898 + k * 78.233) * .5; // shakes move on twelves, like drawn animation
    if (meFace) { const want = still ? null : frameFor(act && act !== 'gone' ? act : null, fi, ft, now) || null; if (tw || still) faceStep(want); meFace.visible = meShown && meFace.visible; meOld.visible = meShown && meOld.visible; const up = faceCur === 'sip' && !faceQ.length; if (cupCard) cupCard.visible = !up; for (const p of steam) p.visible = !up; }
    BREATH.value = still ? 0 : Math.sin(now * 2 * PI / 4.2) * .004;
    meCard.position.copy(meCard.userData.home); meCard.position.x += s.shake * .005 * j(1) - (Math.round(jolt * 3) / 3) * .006; meCard.position.y += s.shake * .004 * j(2); }
  /* things on the table */
  const h = Math.abs(Math.sin(now * 17)) * hop; laptop.position.y = TOP + h * .05; laptop.rotation.z = Math.sin(now * 21) * hop * .07; laptop.lid.rotation.x = .32 + Math.sin(now * 19) * hop * .15; cup.position.y = TOP + h * .07; cup.rotation.z = Math.sin(now * 23) * hop * .14; book.position.y = TOP + h * .035; lamp.rotation.z = Math.sin(now * 1.1) * .006 + (boom ? Math.sin((now - boom) * 3) * .09 * Math.exp(-(now - boom) * .5) : 0);
  if (lampCard) { lampCard.visible = lamp.visible; lampCard.rotation.z = lamp.rotation.z; } if (cupCard) { cupCard.position.y = cupCard.userData.home.y + h * .07; cupCard.rotation.z = cup.rotation.z; }
  if (tw) for (const p of steam) { const k = still ? p.k : (now * .26 + p.k) % 1; p.position.set(Math.sin(k * 6 + p.k * 9) * .012, .08 + k * .19, 0); p.scale.setScalar(.035 + k * .08); p.material.opacity = .28 * Math.sin(k * PI); }
  /* bits in the air */
  if (conf.visible) { let any = false; cPos.forEach((c, i) => { if (c.on) { c.v.y -= 3.4 * dt; c.v.multiplyScalar(1 - 1.5 * dt); c.p.addScaledVector(c.v, dt); c.r.x += c.w * dt; c.r.z += c.w * .6 * dt; if (c.p.y < .01) { c.on = false; c.p.y = .006; c.r.set(0, c.w, 0); } any = true; } const gone = ss(7, 9, now - boom); MM.compose(c.p, Q.setFromEuler(c.r), S3.set(c.big, 1, c.big).multiplyScalar(1 - gone)); if (tw) conf.setMatrixAt(i, MM); }); if (tw) conf.instanceMatrix.needsUpdate = true; if (now - boom > 9.2) conf.visible = false; }
  pf.forEach((p, i) => { p.a += dt; const k = clamp(p.a / p.life); p.v.multiplyScalar(1 - 2.6 * dt); p.p.addScaledVector(p.v, dt); const r = k < 1 ? p.r * (.4 + 1.5 * Math.sqrt(k)) * (1 - ss(.55, 1, k)) : 0; if (PROJECT) MM.compose(p.p, camera.quaternion, S3.set(r, r, r)); else MM.makeScale(r, r, r).setPosition(p.p); if (tw) puffs.setMatrixAt(i, MM); }); if (tw) puffs.instanceMatrix.needsUpdate = true;
  if (PROJECT) bits.forEach((o) => { o.visible = false; });
  if (walkers && tw) for (const p of walkers) { const f = (still ? 0 : now) * Math.abs(p.v) / p.k * 4.6 + p.ph, st = Math.floor(f / PI * 2) % 2; p.card.material.map.offset.x = (p.card.material.map.userData.look * 2 + st) / 10; p.card.position.y = .86 + (st ? .025 : 0); }
  for (const o of bits) if (o.visible && !o.rest) { o.v.y -= 6.5 * dt; o.position.addScaledVector(o.v, dt); o.rotation.x += dt * 5; const g = o === tuft ? TOP + .0 : .03 + TOP; if (o.v.y < 0 && o.position.y < g) { o.position.y = g; o.rest = true; o.rotation.set(o === tuft ? -.5 : 0, o === tuft ? .6 : o.k * .3, 0); } }
  if (star.visible) { const k = now - boom, z = still ? 1 : 1.05 * ss(0, .13, k) + .06 * ss(.1, .8, k); star.scale.setScalar(Math.max(.01, z)); star.material.opacity = 1 - ss(.95, 1.25, k); star.quaternion.copy(camera.quaternion); if (k > 1.3) star.visible = false; }
  /* camera: a slow push in on arrival, then it only leans a little with the pointer */
  intro = Math.min(1, intro + dt / 3.4); const e = window.__snap ? 1 : 1 - Math.pow(1 - intro, 3), k = 1 - Math.exp(-dt * 2.2); if (!still) { cx += (mx - cx) * k; cy += (my - cy) * k; } const sway = still ? 0 : Math.sin(now * .23) * .03;
  if (PROJECT && !PLATE) {
    // Painted: the camera stays where the painting was made from (plus a few centimetres of lean), and the shot is framed with the
    // lens instead: the same window size and place as the unpainted page, so the projection never shows what the painter could not see.
    const X = PROJ.pos[0] + cx * .06 + sway * .6, Y = PROJ.pos[1] - cy * .025, Z = PROJ.pos[2], hh = (base.z + (1 - e) * 1.2 - WIN.z) * Math.tan(PI / 12), D = Z - WIN.z, W = innerWidth, H = innerHeight;
    camera.position.set(X, Y, Z); camera.lookAt(X, Y, -1); camera.fov = 2 * Math.atan(hh / D) * 180 / PI;
    camera.setViewOffset(W, H, (base.x - X) / (hh * W / H) * W / 2, -(base.y - .03 - Y) / hh * H / 2, W, H); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  } else { camera.position.set(base.x + (1 - e) * -1.1 + cx * .1 + sway, base.y + (1 - e) * .22 - cy * .035, base.z + (1 - e) * 1.5); camera.lookAt(LK.set(base.x + cx * .03, base.y - .02, -1)); camera.updateMatrixWorld(); }
  if (PLATE) { camera.fov = PROJ.fov; camera.position.set(...PROJ.pos); camera.lookAt(...PROJ.at); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); me.root.visible = PLATE === 'ethan'; scene.visible = PLATE !== 'street';
    if (PLATE.startsWith('mask')) { // white shapes on black: the whole room (mask), or just the lamp (mask-lamp)
      const W = new THREE.MeshBasicMaterial({ color: '#fff', side: THREE.DoubleSide }), K = new THREE.MeshBasicMaterial({ color: '#000', side: THREE.DoubleSide });
      street.scene.visible = false; street.scene.background = null; sheen.visible = false; stage.bloom.strength = 0; stage.renderer.toneMapping = THREE.NoToneMapping;
      const inLamp = (o) => { for (let q = o; q; q = q.parent) if (q === lamp) return true; return false; };
      const onTable = (o) => { let inSeat = false; for (let q = o; q; q = q.parent) { if (q === me.root || /^chair_/.test(q.name) || oldChair.includes(q)) return false; if (q === seat) inSeat = true; } return inSeat; };
      scene.traverse((o) => { if (o.isMesh && o !== star) o.material = (PLATE === 'mask-lamp' && !inLamp(o)) || (PLATE === 'mask-table' && !onTable(o)) ? K : W; }); } for (const p of steam) p.material.opacity = 0; for (const o of [...street.people.map((p) => p.g), ...street.boats.map((b) => b.g)]) o.visible = false; }
  seat.updateMatrixWorld(); me.root.getWorldPosition(P); you.a = clamp(Math.atan2(camera.position.x - P.x, camera.position.z - P.z) - TURN, .3, 1.2);
  /* keep the button and the speech bubble on him */
  const px = (v) => { v.project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, [hx, hy] = px(P.set(seat.position.x, 1.52, seat.position.z)), [, low] = px(P.set(seat.position.x, .72, seat.position.z)), w = (low - hy) * .62; btn.style.cssText = `left:${hx - w * .52}px;top:${hy}px;width:${w}px;height:${low - hy}px`;
  if (say.classList.contains('on')) { if (meHead && meCard?.visible) { meHead.getWorldPosition(P); P.y += .06; } else { me.head.getWorldPosition(P); P.y += .2 + s.hairUp * .04; } const [bx, by] = px(P), half = say.offsetWidth / 2; say.style.transform = `translate(${clamp(bx - half, 10, innerWidth - 2 * half - 10)}px,${Math.max(8, by - say.offsetHeight - 10)}px)`; }
}
const stage = makeStage($('cafe'), [street.scene, scene], camera, { sharp: 1.6, exposure: 1.02, glow: [.2, .7, 1.1], fit, tick, ink: PROJECT ? false : { fade: [40, 110] } }); document.fonts?.load('190px "Young Serif"').then(() => { const m = star.material.map, x = m.image.getContext('2d'); x.strokeText('POP!', 0, 0); x.fillText('POP!', 0, 0); m.needsUpdate = true; });

/* ---------- the painted room (?look=proj) ---------- */
function painted() {
  const P = makeProjector({ ...PROJ, aspect: 16 / 9 }), loose = new Set([sheen, conf, puffs, star, ...bits, ...steam]);
  const moving = (o) => { for (let p = o; p; p = p.parent) if (p === me.root || loose.has(p)) return true; return false; };
  const blob = (x, w, h, light, dark, n, seed) => { const r = mixer(seed), c = []; for (let i = 0; i < n; i++) { const a = i / n * 2 * PI; c.push([w / 2 + Math.cos(a) * w * .22 * (.7 + r() * .5), h / 2 + Math.sin(a) * h * .18 * (.7 + r() * .5), w * (.13 + r() * .09)]); }
    const draw = (col, dx, dy, k) => { x.fillStyle = col; x.beginPath(); for (const [cx, cy, rr] of c) { x.moveTo(cx + dx + rr * k, cy + dy); for (let j = 1; j <= 14; j++) { const q = j / 14 * 2 * PI, w2 = rr * k * (.9 + .1 * Math.sin(j * 3.7 + cx)); x.lineTo(cx + dx + Math.cos(q) * w2, cy + dy + Math.sin(q) * w2); } } x.fill(); };
    draw(dark, 0, 0, 1); draw(light, -w * .035, -h * .05, .82); x.globalAlpha = .55; for (let i = 0; i < 26; i++) { const [cx, cy, rr] = c[i % n]; x.fillStyle = i % 3 ? light : '#fffaf0'; x.fillRect(cx - w * .06 + r() * rr * .8, cy - h * .09 + r() * rr * .5, w * (.03 + r() * .04), h * (.012 + r() * .015)); } x.globalAlpha = 1; };
  puffs.geometry = new THREE.PlaneGeometry(2.4, 2.4); puffs.material = new THREE.MeshBasicMaterial({ map: tex(256, 256, (x, w, h) => blob(x, w, h, '#f6ead2', '#c7a487', 6, 7)), transparent: true, alphaTest: .4, depthWrite: false, toneMapped: false });
  conf.material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false });
  const wisp = tex(128, 256, (x, w, h) => { x.lineCap = 'round'; x.strokeStyle = '#f5ead8'; x.globalAlpha = .9; for (let k = 0; k < 2; k++) { x.lineWidth = 16 - k * 7; x.beginPath(); for (let j = 0; j <= 20; j++) { const t = j / 20; x[j ? 'lineTo' : 'moveTo'](w / 2 + Math.sin(t * 7 + k) * w * .22 * t, h * (.95 - t * .9)); } x.stroke(); x.strokeStyle = '#fffbf3'; } });
  for (const p of steam) { p.material.map = wisp; p.material.color.set('#ffffff'); p.material.needsUpdate = true; }
  stage.renderer.toneMapping = THREE.NoToneMapping; stage.bloom.strength = .12; sheen.visible = false;
  Promise.all([P.load('paint/cafe-room2.webp'), P.load('paint/cafe-clean.webp'), P.load('paint/cafe-view.webp'), P.load('paint/cafe-lamp.webp'), P.load('paint/cafe-cup.webp')]).then(([room, clean, view, lampT, cupT]) => {
    view = view || room;
    if (!room) { window.__paintFail = true; ['room', 'walk', 'boats', 'me'].forEach(veil); return; } // never fall back to showing the plain room
    // the far view: the painting on one sheet behind everything; the near promenade, railing and river keep their shapes
    const onTop = (o) => { for (let q = o; q; q = q.parent) { if (/^table_/.test(q.name) || q === laptop || q === book) return true; } return false; }; // the table and what is on it always wear the painting: a depth test there only leaves specks
    const far = new Set(street.far), cast = (s) => s.traverse((o) => { if (o.isMesh && !moving(o)) o.material = P.material(o, room, clean || room, { depth: !onTop(o) }); });
    for (const o of street.far) o.visible = false; // people and boats: painted cut-outs on cards in place of the modelled ones, stepping on twelves
    const card = (t, w, h, y, flip) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: .35, depthWrite: false, toneMapped: false, fog: false })); m.position.y = y; m.scale.x = flip ? -1 : 1; return m; };
    const hideKids = (g) => g.children.forEach((c) => { c.visible = false; });
    P.load('paint/walkers.webp').then((t) => { if (!t) return; street.people.forEach((p, i) => { hideKids(p.g); const tt = t.clone(); tt.repeat.set(.1, 1); tt.userData.look = i % 5; tt.needsUpdate = true; const c = card(tt, 1.31, 1.75, .86, p.v < 0); c.rotation.y = -p.g.rotation.y; p.g.add(c); p.card = c; }); walkers = street.people; }).finally(() => veil('walk'));
    Promise.all([P.load('paint/ferry.webp'), P.load('paint/sail.webp')]).then(([f, sl]) => street.boats.forEach((b, i) => { const t = i ? sl : f; if (!t) return; hideKids(b.g); const k = i ? .5 : .48, [w, h] = (i ? [1.55, 1.56] : [3.6, 2.03]).map((v) => v * k), c = card(t, w, h, h / 2 - .06, i ? b.v > 0 : b.v < 0); c.rotation.y = -b.g.rotation.y; b.g.add(c); })).finally(() => veil('boats'));
    const sheet = projectorCard(P, view, 78); sheet.material = P.material(sheet, view, view, { depth: false }); street.scene.add(sheet); street.scene.background = null;
    for (const s of [scene, street.scene]) s.updateMatrixWorld(true);
    // The lamp and the cup are painted cut-outs of their own (ref/contact-fix/cut.py): the modelled ones never matched the painted
    // outlines, so they left ragged holes. cafe-room2 has the wall, laptop and saucer painted in behind them.
    for (const c of [...lamp.children, ...cup.children]) if (!steam.includes(c)) { c.visible = false; loose.add(c); }
    const cut = (t, o, rect, pivot, order) => { if (!t) return null; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; o.getWorldPosition(C); const c = projectorCard(P, t, P.cam.position.z - C.z, { rect, pivot, overlay: true, order }); scene.add(c); loose.add(c); return c; };
    const lampRect = [1780 / 4096, -500 / 2304, 310 / 4096, 1120 / 2304], lampH = 2 * (PROJ.pos[2] - lamp.position.z) * Math.tan(PROJ.fov * PI / 360);
    lampCard = cut(lampT, lamp, lampRect, [149 / 310, (.5 - (lamp.position.y - PROJ.pos[1]) / lampH - lampRect[1]) / lampRect[3]], -2);
    cupCard = cut(cupT, cup, [1960 / 4096, 1540 / 2304, 140 / 4096, 100 / 2304], [.45, .77], -2);
    P.depth(stage.renderer, [scene, street.scene], [me.root, ...loose]);
    // Ethan, painted: frames cut from paintings of the table crop (tools/patch.py), on a card where he sits
    P.load('paint/me/type.webp').then((t) => { if (!t) return veil('me'); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; meCard = projectorCard(P, t, 4.7, { rect: ME_RECT, pivot: [.47, .62], overlay: true, order: -1, segs: 32 }); breathe(meCard.material); meCard.userData.frames = { type: t }; scene.add(meCard);
      const [x, y, w, h] = ME_RECT, R = [x + 380 / 2048 * w, y + 200 / 2048 * h, w / 2, h / 2], px = x + .47 * w, py = y + .62 * h; // the upper-body crop the poses were painted on
      const H = 2 * 4.7 * Math.tan(P.cam.fov * PI / 360), W = H * P.cam.aspect; meHead = new THREE.Object3D(); meHead.position.set((R[0] + .53 * R[2] - px) * W, -(R[1] + .13 * R[3] - py) * H, 0); meCard.add(meHead);
      Promise.all(['paint/me/tw.json', ...(/rig/.test(location.search) ? ['paint/me/tw-rig.json'] : [])].map((u) => fetch(u).then((r) => r.ok ? r.json() : {}).catch(() => ({})))).then((ws) => { const TW = Object.assign({}, ...ws); // ?rig: 3D-driven in-betweens (pilot)
      const names = [...FACES, ...Object.values(TW).flat()];
      Promise.all(names.map((n) => P.load(`paint/me/${FACES.includes(n) ? '' : 'tw/'}${n}.webp`))).then((ts) => { const frames = {}; ts.forEach((f, i) => { if (f) { f.wrapS = f.wrapT = THREE.ClampToEdgeWrapping; frames[names[i]] = f; } });
        const mk = (o) => { const c = projectorCard(P, ts.find(Boolean), 4.7, { rect: R, pivot: [(px - R[0]) / R[2], (py - R[1]) / R[3]], overlay: true, order: o, segs: 24 }); c.position.set(0, 0, 0); c.quaternion.identity(); c.visible = false; breathe(c.material); meCard.add(c); return c; };
        meOld = mk(-.75); meFace = mk(-.5); meFace.userData.frames = frames; meFace.userData.tw = TW;
        P.load('paint/me/type-low2.webp').then((lo) => { if (!lo || !frames.base) return veil('me'); lo.wrapS = lo.wrapT = THREE.ClampToEdgeWrapping; meCard.material.map = lo; meCard.material.needsUpdate = true; faceShow(meFace, 'base', 1); veil('me'); }); }); }); });
    cast(scene); street.scene.traverse((o) => { if (o.isMesh && o !== sheet && !far.has(o) && !street.people.some((p) => p.g === o || p.g.getObjectById(o.id)) && !street.boats.some((b) => b.g.getObjectById(o.id))) o.material = P.material(o, view, view, { depth: false }); });
    veil('room');
  });
}
