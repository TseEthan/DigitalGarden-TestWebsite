// The view from the cafe window: a Brooklyn waterfront promenade, the East River, and the Manhattan skyline across it,
// with the Brooklyn Bridge on the right. People stroll by on the promenade, a ferry crosses, the water drifts. Built from plain shapes.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tex, mixer, weld } from './stage.js';
import { PAINT, paintTex } from './paint.js';
export function makeStreet() {
  const rnd = mixer(41), PI = Math.PI, s = new THREE.Scene(), L = (c, o) => new THREE.MeshLambertMaterial({ color: c, ...o }), add = (geo, m, x, y, z, par = s, cast = true) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; par.add(o); return o; }, box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  s.background = tex(8, 256, (x) => { const g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#5a9fd6'); g.addColorStop(.55, '#a9d2ee'); g.addColorStop(1, '#e9eee8'); x.fillStyle = g; x.fillRect(0, 0, 8, 256); }); s.fog = new THREE.Fog('#d3e3ea', 30, 130);
  s.add(new THREE.HemisphereLight('#dcefff', '#b8a98e', 1.9)); const sun = new THREE.DirectionalLight('#fff0d0', 3); sun.position.set(-7, 11, 3); sun.target.position.set(0, 0, -5); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 8, bottom: -8, near: 1, far: 30 }); sun.shadow.autoUpdate = false; sun.shadow.needsUpdate = true; let odd = 0; sun.shadow.bias = -.0008; sun.shadow.normalBias = .02; s.add(sun, sun.target);

  /* the promenade: pale pavers, a green railing, benches and park lamps */
  add(box(80, .12, 4.6), L('#d2cbbd'), 0, -.1, -3.3, s, false); add(box(80, .03, .12), L('#b9b1a2'), 0, -.03, -1.4, s, false);
  for (let i = -30; i <= 30; i++) add(box(.02, .01, 4.4), L('#c3bcae'), i * 1.3, -.035, -3.3, s, false);
  add(box(80, .5, .5), L('#a69f92'), 0, -.32, -5.8, s, false); // the edge
  { const g = L('#2f4d3e'); add(box(80, .06, .06), g, 0, .82, -5.55); add(box(80, .035, .035), g, 0, .45, -5.55);
    for (let i = -40; i <= 40; i++) add(box(.05, .86, .05), g, i * 1.1, .4, -5.55); }
  for (const x of [-6.2, 3.4, 11]) { const g = L('#2f4d3e'); add(new THREE.CylinderGeometry(.05, .08, 2.9, 10), g, x, 1.4, -5.1); add(new THREE.CylinderGeometry(.16, .1, .3, 10), g, x, 2.95, -5.1); add(new THREE.SphereGeometry(.13, 16, 12), L('#fbf3dc', { emissive: '#fff1cc', emissiveIntensity: .25 }), x, 2.75, -5.1); } // park lamps
  for (const x of [-2.6, 7.4]) { const w = L('#8a5f3e'), m = L('#2f4d3e'); add(box(1.6, .06, .42), w, x, .45, -4.9); add(box(1.6, .42, .06), w, x, .72, -5.12); for (const k of [-.7, .7]) add(box(.06, .45, .42), m, x + k, .22, -4.9); } // benches

  /* the East River: a long sheet of water with soft drifting ripples */
  const ripple = tex(256, 256, (x) => { x.fillStyle = '#6f93a2'; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 260; i++) { const y = rnd() * 256, w = 10 + rnd() * 50; x.fillStyle = rnd() < .5 ? 'rgba(220,238,245,.35)' : 'rgba(60,92,108,.35)'; x.fillRect(rnd() * 256, y, w, 1.5); } }, true);
  ripple.repeat.set(14, 10); const river = add(new THREE.PlaneGeometry(260, 80), L('#ffffff', { map: ripple }), 0, -.55, -46, s, false); river.rotation.x = -PI / 2; river.castShadow = false;

  const near = new Set(s.children); // everything from here to the clouds is far away and still: a painted view can stand in for it
  /* Manhattan across the water: a low shore, then a dense band of thin towers, downtown ahead, midtown further back on the right.
     Every tower shares a few tiled window textures (5 floors and 4 bays per unit), and towers of one colour are merged into one mesh. */
  add(box(200, .5, 6), L('#8c8c84'), 0, -.4, -52, s, false); // the far shore
  const FL = 5, BY = 4, tile = (c, glass) => tex(32, 32, (x) => { x.fillStyle = c; x.fillRect(0, 0, 32, 32); for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) { x.fillStyle = glass ? ['#9bbcd0', '#86a8bd', '#adc9d9'][(r * 5 + i * 3) % 3] : ['#8aa6b8', '#7893a6', '#9fb8c8'][(r * 7 + i * 3) % 3]; x.fillRect(i * 8 + (glass ? .5 : 2), r * 8 + (glass ? 1 : 2.5), glass ? 7 : 4, glass ? 6 : 3.5); } }, true);
  const KINDS = [['#cdbfa6'], ['#b9a58a'], ['#a5a9aa'], ['#a8654c'], ['#c4ae8e'], ['#8f969c'], ['#d6d2c8'], ['#6f8ea4', 1], ['#7e9bb0', 1], ['#5f7f96', 1]].map(([c, glass]) => ({ m: L('#ffffff', { map: tile(c, glass) }), g: [] }));
  const slab = (k, x, y, z, w, h, d = w) => { const g = box(w, h, d), uv = g.attributes.uv, n = g.attributes.normal; for (let i = 0; i < uv.count; i++) { const side = Math.abs(n.getY(i)) < .5, across = Math.abs(n.getX(i)) > .5 ? d : w; uv.setXY(i, side ? uv.getX(i) * across * BY / 4 : 0, side ? uv.getY(i) * h * FL / 4 : 0); } g.translate(x, y, z); KINDS[k].g.push(g); };
  const pick = () => Math.floor(rnd() * KINDS.length), tower = (x, z, w, h, k = pick()) => { slab(k, x, h / 2 - .2, z, w, h); if (h > 2.6 && rnd() < .45) slab(k, x, h - .2 + .15, z, w * .7, .3); };
  for (let x = -28; x <= 28; x += .38 + rnd() * .4) {
    const down = Math.exp(-(((x + 4) / 3.2) ** 2)), mid = Math.exp(-(((x - 4.5) / 4.5) ** 2)), w = .32 + rnd() * .45;
    tower(x, -51.5 - rnd() * 2.5, w, 1.7 + rnd() * 1.2 + down * (1.8 + rnd() * 2.6) + mid * (.8 + rnd() * 1.5));
    tower(x + rnd() * .3, -56 - rnd() * 6, w * (.8 + rnd() * .5), 2 + rnd() * 1.5 + down * (1.3 + rnd() * 2.2) + mid * (1.8 + rnd() * 3.2));
  }
  for (const k of KINDS) if (k.g.length) { const o = new THREE.Mesh(mergeGeometries(k.g), k.m); o.receiveShadow = true; s.add(o); }
  // One World Trade: a tall faceted glass tower with a spire, standing above downtown
  { const g = new THREE.CylinderGeometry(.24, .62, 6.4, 4, 1).rotateY(PI / 4), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4 * 1.0, uv.getY(i) * 6.4 * FL / 4); add(g, L('#ffffff', { map: tile('#7f9fb6', 1) }), -4.6, 3.3, -55, s, false); add(box(.88, .5, .88), L('#9bb3c3'), -4.6, .05, -55, s, false); add(new THREE.CylinderGeometry(.012, .035, 1.5, 8), L('#e7ecef'), -4.6, 7.25, -55, s, false); }
  // the stepped tower with its mast, and the silver crown with its needle, in midtown
  { const ls = L('#cbbfa9'), X = 3.6, Z = -62; let y = -.2; for (const [w, h] of [[1.3, 3.4], [1, .8], [.74, .7], [.54, .18], [.41, .16], [.3, .14], [.22, .12]]) { add(box(w, h, w), ls, X, y + h / 2, Z, s, false); y += h; }
    add(new THREE.CylinderGeometry(.05, .07, .18, 12), ls, X, y + .09, Z, s, false); add(new THREE.CylinderGeometry(.01, .025, .5, 8), ls, X, y + .43, Z, s, false);
    const sv = L('#e3e7ea', { emissive: '#ffffff', emissiveIntensity: .12 }), cx = 6.1, cz = -60; add(box(.7, 4.5, .7), L('#c3c7cb'), cx, 2.05, cz, s, false);
    for (let i = 0; i < 5; i++) add(new THREE.CylinderGeometry(.28 - i * .05, .33 - i * .05, .12, 8, 1).rotateY(PI / 8), sv, cx, 4.36 + i * .12, cz, s, false); add(new THREE.ConeGeometry(.03, .42, 8), sv, cx, 5.17, cz, s, false); }

  /* the Brooklyn Bridge on the right: a stone tower with two pointed arches standing in the river, its deck and cables running across to Manhattan */
  { const stone = L('#b9a78b'), sh = new THREE.Shape([[-1.5, 0], [1.5, 0], [1.5, 8.6], [-1.5, 8.6]].map((a) => new THREE.Vector2(...a)));
    for (const k of [-1, 1]) { const p = new THREE.Path(); const cx = k * .72; p.moveTo(cx - .42, 3.2); p.lineTo(cx - .42, 6.3); p.quadraticCurveTo(cx - .42, 7.1, cx, 7.5); p.quadraticCurveTo(cx + .42, 7.1, cx + .42, 6.3); p.lineTo(cx + .42, 3.2); p.lineTo(cx - .42, 3.2); sh.holes.push(p); }
    const B = new THREE.Group(); B.position.set(7.4, -.55, -34); B.rotation.y = .5; B.scale.setScalar(.6); s.add(B);
    add(new THREE.ExtrudeGeometry(sh, { depth: 1.1, bevelEnabled: false }).translate(0, 0, -.55), stone, 0, 0, 0, B); add(box(3.3, .35, 1.3), stone, 0, 8.75, 0, B); add(box(3.6, 1.2, 1.6), L('#a89678'), 0, .4, 0, B);
    const deck = L('#6f6a62'); add(box(2.6, .28, 34), deck, 0, 3.35, -17, B); add(box(2.6, .28, 12), deck, 0, 3.35, 6, B);
    const cable = L('#4a4a47'), sag = (a, b, dip, n = 40) => new THREE.CatmullRomCurve3(Array.from({ length: n + 1 }, (_, i) => { const t = i / n, p = a.clone().lerp(b, t); p.y -= dip * 4 * t * (1 - t); return p; }));
    for (const xo of [-1.05, 1.05]) { for (const [a, b, dip] of [[new THREE.Vector3(xo, 8.6, 0), new THREE.Vector3(xo, 3.6, -34), 2.4], [new THREE.Vector3(xo, 8.6, 0), new THREE.Vector3(xo, 3.6, 12), 1]]) { const c = sag(a, b, dip); add(new THREE.TubeGeometry(c, 60, .06, 6), cable, 0, 0, 0, B, false); for (let i = 1; i < 24; i++) { const p = c.getPoint(i / 24); if (p.y - 3.5 > .15) add(new THREE.CylinderGeometry(.02, .02, p.y - 3.5, 4), cable, p.x, (p.y + 3.5) / 2, p.z, B, false); } }
      for (let i = 1; i < 8; i++) { const st = new THREE.Vector3(xo, 8.4, 0), en = new THREE.Vector3(xo, 3.5, -i * 2.4), d = en.clone().sub(st), m = add(new THREE.CylinderGeometry(.015, .015, d.length(), 4), cable, (st.x + en.x) / 2, (st.y + en.y) / 2, (st.z + en.z) / 2, B, false); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); } } }

  /* clouds and two trees at the ends of the promenade */
  const cloudM = new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false }), clouds = [[-14, 15, -80, 2.2], [16, 17, -90, 2.6], [2, 19.5, -95, 1.6]].map(([x, y, z, k]) => { const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(k); for (const [a, b, r] of [[0, 0, 1], [1.2, -.15, .8], [-1.2, -.2, .75], [.5, .5, .8], [2.1, -.35, .5], [-2, -.4, .5]]) add(new THREE.SphereGeometry(r, 18, 12).scale(1.25, .72, .6), cloudM, a, b, 0, g, false); s.add(g); return g; });
  if (PAINT['contact:view']) { const far = s.children.filter((o) => !near.has(o)); paintTex('contact:view').then((t) => { if (!t) return; // the sky, skyline and bridge, painted, on one sheet behind the river
    const v = new THREE.Mesh(new THREE.PlaneGeometry(240, 80), new THREE.MeshBasicMaterial({ map: t, fog: false })); v.position.set(0, 39.4, -58); s.add(v); for (const o of far) o.visible = false; }); }
  const leaf = [L('#6fa552'), L('#83b85f'), L('#5b9147')], trees = [[-9.5, -4.6, 1.15], [14.5, -4.6, 1.1]].map(([x, z, k]) => { const g = new THREE.Group(); g.position.set(x, -.05, z); g.scale.setScalar(k); s.add(g); add(new THREE.CylinderGeometry(.05, .075, 1.3, 8), L('#7a5a44'), 0, .65, 0, g); const top = new THREE.Group(); top.position.y = 1.5; g.add(top); for (let i = 0; i < 9; i++) { const a = i * 2.4, r = i ? .34 : 0; add(new THREE.IcosahedronGeometry(.34 + rnd() * .12, 3), leaf[i % 3], Math.cos(a) * r, (rnd() - .35) * .5, Math.sin(a) * r * .8, top); } return top; });

  /* a ferry and a sailboat on the river */
  const boat = (kind, x, z, v) => { const g = new THREE.Group(); g.position.set(x, -.5, z); g.rotation.y = v > 0 ? 0 : PI; s.add(g);
    if (kind === 'ferry') { add(new RoundedBoxGeometry(3.4, .5, 1, 3, .12), L('#f4f1ea'), 0, .2, 0, g, false); add(box(3.42, .1, 1.02), L('#2f6fa3'), 0, .3, 0, g, false); add(new RoundedBoxGeometry(2.2, .45, .86, 3, .08), L('#fbfaf6'), -.1, .65, 0, g, false); add(box(2.1, .14, .88), L('#5d7f95'), -.1, .7, 0, g, false); add(box(1.4, .3, .7), L('#f4f1ea'), -.2, 1.0, 0, g, false); }
    else { add(new RoundedBoxGeometry(1.1, .22, .34, 2, .08), L('#f6f3ec'), 0, .08, 0, g, false); add(new THREE.CylinderGeometry(.02, .02, 1.5, 6), L('#cfc8b8'), .05, .9, 0, g, false); const sail = new THREE.BufferGeometry(); sail.setAttribute('position', new THREE.Float32BufferAttribute([.08, .3, 0, .08, 1.6, 0, .6, .3, 0], 3)); sail.computeVertexNormals(); add(sail, L('#fffdf6', { side: THREE.DoubleSide }), 0, 0, 0, g, false); }
    return { g, v }; };
  const boats = [boat('ferry', -10, -26, .55), boat('sail', 6, -17, -.22)];

  /* people on the promenade */
  const G = { torso: new THREE.CapsuleGeometry(.15, .36, 6, 16).scale(1, 1, .72), coat: new THREE.CylinderGeometry(.15, .215, .62, 16).scale(1, 1, .74), head: new THREE.SphereGeometry(.115, 20, 16).scale(.92, 1.08, 1), hair: new THREE.SphereGeometry(.13, 20, 12, 0, PI * 2, 0, PI * .55), bun: new THREE.SphereGeometry(.06, 12, 10), long: new THREE.CapsuleGeometry(.1, .14, 5, 12).scale(1, 1, .55), leg: new THREE.CapsuleGeometry(.066, .34, 5, 10).translate(0, -.2, 0), arm: new THREE.CapsuleGeometry(.047, .42, 5, 10).translate(0, -.22, 0), shoe: new RoundedBoxGeometry(.1, .08, .24, 2, .03), bag: new RoundedBoxGeometry(.1, .26, .3, 2, .03), pack: new RoundedBoxGeometry(.27, .36, .15, 3, .06), cup: new THREE.CylinderGeometry(.035, .028, .1, 12) };
  function walker([coat, pants, skin, hair, kind], x, z, v, k) {
    const g = new THREE.Group(), b = new THREE.Group(), C = L(coat), P = L(pants), S = L(skin), H = L(hair), part = (geo, m, px, py, pz, par = b) => add(geo, m, px, py, pz, par); g.add(b); s.add(g); g.position.set(x, -.04, z); g.scale.setScalar(k); g.rotation.y = Math.sign(v) * PI / 2;
    part(G.torso, C, 0, 1.2, 0); if (kind % 3 === 0) part(G.coat, C, 0, .88, 0); const hd = new THREE.Group(); hd.position.y = 1.6; b.add(hd); part(G.head, S, 0, 0, 0, hd); part(G.hair, H, 0, .018, -.016, hd).rotation.x = -.35; if (kind % 2) part(G.bun, H, 0, .07, -.13, hd); else if (kind === 4) part(G.long, H, 0, -.1, -.075, hd); part(new THREE.CylinderGeometry(.045, .05, .1, 10), S, 0, 1.47, 0);
    const legs = [-1, 1].map((i) => { const a = new THREE.Group(), c = new THREE.Group(); a.position.set(i * .075, .88, 0); c.position.y = -.42; b.add(a); a.add(c); part(G.leg, P, 0, 0, 0, a); part(G.leg, P, 0, 0, 0, c); part(G.shoe, L('#eee6d8'), 0, -.42, .05, c); return [a, c]; }), arms = [-1, 1].map((i) => { const a = new THREE.Group(); a.position.set(i * .19, 1.4, 0); a.rotation.z = i * .08; b.add(a); part(G.arm, C, 0, 0, 0, a); part(new THREE.SphereGeometry(.045, 10, 8), S, 0, -.5, 0, a); return a; });
    if (kind === 1) part(G.pack, L('#d8973c'), 0, 1.24, -.18); if (kind === 2) part(G.bag, L('#7c3f34'), .25, .86, 0); if (kind === 3) part(G.cup, L('#f7f2e8'), 0, -.52, .06, arms[1]); let dog; if (kind === 5) { dog = new THREE.Group(); dog.position.set(.1, 0, 1); g.add(dog); const D = L('#c98f52'); part(new THREE.CapsuleGeometry(.09, .26, 5, 12).rotateX(PI / 2), D, 0, .3, 0, dog); part(new THREE.SphereGeometry(.09, 14, 10), D, 0, .43, .24, dog); part(new THREE.CapsuleGeometry(.035, .07, 4, 8).rotateX(PI / 2), D, 0, .41, .34, dog); part(new THREE.CapsuleGeometry(.018, .13, 4, 8), D, 0, .44, -.24, dog).rotation.x = -.6; dog.legs = [[-.05, .13], [.05, .13], [-.05, -.13], [.05, -.13]].map(([px, pz]) => part(new THREE.CapsuleGeometry(.024, .2, 4, 8).translate(0, -.1, 0), D, px, .24, pz, dog)); const r = part(new THREE.CylinderGeometry(.006, .006, 1.05, 5), L('#34302c'), .17, .68, .62); r.rotation.x = 1.02; }
    return { g, b, hd, legs, arms, v, k, kind, dog, ph: rnd() * 7 };
  }
  const LOOKS = [['#d8563f', '#2d3850', '#d9a07a', '#2a1b15', 0], ['#3f6f8f', '#3a3633', '#8d5a3e', '#17110e', 1], ['#efe3c8', '#55708a', '#edc3a2', '#7a4a2a', 2], ['#2f4a44', '#26292d', '#c98f69', '#1d1512', 3], ['#e0a53a', '#33415c', '#f0cbae', '#b9702f', 4], ['#7d9cb8', '#4b4038', '#6f4530', '#120d0b', 5], ['#b7c7a0', '#3d4c63', '#e2b090', '#3b2519', 2], ['#8a4a5c', '#2b2d33', '#d8a37d', '#231712', 3]];
  const people = [[0, -5.5, -2.6, .62, .93], [1, 2.6, -3.3, -.7, .9], [4, -2.1, -3.9, .58, .88], [5, 6.5, -2.9, -.5, .92], [3, 9.5, -4.2, -.62, .88], [2, -9.5, -3.5, .55, .9], [6, -12, -4.4, .48, .86]].map(([i, x, z, v, k]) => walker(LOOKS[i], x, z, v, k));

  // the far view (skyline, bridge, clouds) is kept out of the weld, so a painted view can hide it
  const far = s.children.filter((o) => !near.has(o) && !people.some((p) => p.g === o) && !boats.some((b) => b.g === o) && !trees.includes(o)); for (const o of far) o.userData.moves = true;
  weld(s);
  const wrap = (o, w) => { if (o.position.x > w) o.position.x = -w; if (o.position.x < -w) o.position.x = w; };
  return { scene: s, sun, people, boats, far, tick(dt, t) {
    if (odd++ % 3 === 0) sun.shadow.needsUpdate = true; // promenade shadows can lag a frame or two
    for (const p of people) { p.g.position.x += p.v * dt; wrap(p.g, 14); const f = t * Math.abs(p.v) / p.k * 4.6 + p.ph, a = Math.sin(f), c = Math.cos(f); p.b.position.y = Math.abs(c) * .03 - .02; [a, -a].forEach((q, i) => { p.legs[i][0].rotation.x = -q * .5; p.legs[i][1].rotation.x = .1 + Math.max(0, (i ? c : -c)) * .75; p.arms[i].rotation.x = p.kind === 3 && i ? -1.1 : q * .42; }); p.dog?.legs.forEach((l, i) => { l.rotation.x = Math.sin(f * 1.7 + (i % 3 ? 0 : PI)) * .5; }); }
    for (const b of boats) { b.g.position.x += b.v * dt; wrap(b.g, 26); b.g.position.y = -.5 + Math.sin(t * 1.1 + b.v * 9) * .02; }
    ripple.offset.x = t * .004; ripple.offset.y = t * .002; trees.forEach((g, i) => { g.rotation.z = Math.sin(t * .9 + i * 2) * .018; }); clouds.forEach((c) => { c.position.x += dt * .05; });
  } };
}
