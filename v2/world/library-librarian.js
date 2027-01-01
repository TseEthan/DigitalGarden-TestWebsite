// The librarian's front desk (essays.html?look=real&people=1): a U-shaped circulation counter by the entrance, built from
// three.js geometry dressed in the room's own photographed timber (paint/essays-real/wood.webp, the reading tables'
// texture, mapped at real-world scale so the grain runs along each board), with worn edges, brass, a banker's lamp and its
// pool of light, a card catalogue, books with cloth covers and page edges, a nameplate, contact shadows and a few things
// of hers. Walk up and the play layer offers "Talk to Margaret": a small panel with a greeting and a few choices, while
// the camera eases to an over-the-shoulder view. The words are all in LINES below.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PI = Math.PI;
// Counter front faces the hall (+x); she sits inside the U, facing the hall. Collision box for library.js:
// SOLID.push([-6.75, -5.25, 14.9, 17.5]) (the whole station, her chair included).
export const STATION = { x: -5.75, z: 16.2, box: [-6.75, -5.25, 14.9, 17.5], seat: { x: -6.38, z: 16.2, facing: PI / 2 }, talkAt: { x: -5.1, z: 16.2 } };

// What she says. Edit here. {desks} becomes the lit desks' titles, {nearest} the closest one, {resume} the saved essay;
// in `recommend`, {title}, {tag} and {time} come from the essay list (only essays with a lit desk are recommended).
export const LINES = {
  name: 'Margaret, the librarian',
  greeting: 'Welcome! This is where the owner keeps his writing and learnings: his essays, with Substack pieces and the projects he’s building on the way. He’s always adding to the shelves, so do come back.',
  choices: [
    { id: 'recommend', label: 'What would you recommend?' },
    { id: 'here', label: 'What’s here?', say: 'Three lamps are lit on the reading desks, each over an essay: {desks}. The Essays button has all of them, and his Substack pieces will join them soon. The Projects button is for his flagship projects, each with its case study and the artifacts behind it. That shelf is still being filled.' },
    { id: 'start', label: 'Where should I start?', say: 'The nearest lit desk is “{nearest}”. Walk up to the lamp and pick it up.', resume: 'You were partway through “{resume}”. You can carry on where you left off.' },
    { id: 'new', label: 'Anything new?', say: 'Do come back. The owner of this library is always adding new things to the shelves.' },
    { id: 'bye', label: 'Goodbye', say: 'Do come back. The owner of this library is always adding new things to the shelves.', close: true },
  ],
  recommend: 'Try “{title}”. It’s filed under {tag}, a {time}. Its lamp is lit on one of the reading desks. Shall I show you the way?',
  guide: 'Of course. Follow the ring on the floor; the lamp over it is the one.',
};

// ---------------------------------------------------------------- materials (small canvas textures, made once)
function canvasTex(w, h, draw, srgb = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
function noise(x, w, h, a, seed = 1) { let s = seed; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647); const d = x.getImageData(0, 0, w, h), p = d.data; for (let i = 0; i < p.length; i += 4) { const n = (r() - .5) * a; p[i] += n; p[i + 1] += n; p[i + 2] += n; } x.putImageData(d, 0, 0); }
function mats() {
  const tl = new THREE.TextureLoader(), wood = tl.load('paint/essays-real/wood.webp'); wood.colorSpace = THREE.SRGBColorSpace; wood.wrapS = wood.wrapT = THREE.RepeatWrapping; wood.anisotropy = 8;
  const plate = canvasTex(640, 160, (x, w, h) => { // brushed brass, a fine bevel, engraved lettering
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#cdb27a'); g.addColorStop(.5, '#b8975a'); g.addColorStop(1, '#9c7c43'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${Math.random() < .5 ? '255,240,200' : '70,50,20'},${Math.random() * .06})`; x.fillRect(0, Math.random() * h, w, 1); }
    x.strokeStyle = '#6a5228'; x.lineWidth = 3; x.strokeRect(10, 10, w - 20, h - 20); x.strokeStyle = '#e6d3a0aa'; x.lineWidth = 1.5; x.strokeRect(14, 14, w - 28, h - 28);
    x.textAlign = 'center'; x.fillStyle = '#3a2a12'; x.font = '600 64px Georgia, "Times New Roman", serif'; x.fillText('Margaret', w / 2, 86);
    x.font = '700 22px Georgia, serif'; if ('letterSpacing' in x) x.letterSpacing = '7px'; x.fillText('LIBRARIAN', w / 2 + 3, 122); });
  const cloth = (hex, seed) => canvasTex(128, 128, (x, w, h) => { x.fillStyle = hex; x.fillRect(0, 0, w, h); for (let i = 0; i < w; i += 2) { x.fillStyle = `rgba(0,0,0,${.04 + (i % 4) * .01})`; x.fillRect(i, 0, 1, h); } noise(x, w, h, 18, seed); });
  const spine = (hex, seed) => canvasTex(256, 64, (x, w, h) => { x.fillStyle = hex; x.fillRect(0, 0, w, h); noise(x, w, h, 16, seed);
    x.fillStyle = '#c9a85a'; for (const u of [22, 30, w - 31, w - 23]) x.fillRect(u, 6, 2, h - 12); x.fillRect(w * .38, h * .34, w * .24, h * .32); x.fillStyle = hex; x.fillRect(w * .39, h * .4, w * .22, h * .2);
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0005'); g.addColorStop(.25, '#0000'); g.addColorStop(.75, '#0000'); g.addColorStop(1, '#0006'); x.fillStyle = g; x.fillRect(0, 0, w, h); });
  const pages = canvasTex(256, 64, (x, w, h) => { x.fillStyle = '#e9ddc0'; x.fillRect(0, 0, w, h); for (let v = 2; v < h - 2; v += 2) { x.fillStyle = `rgba(110,90,60,${.08 + Math.random() * .12})`; x.fillRect(0, v, w, 1); }
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#8a6a3a66'); g.addColorStop(.12, '#0000'); g.addColorStop(.88, '#0000'); g.addColorStop(1, '#8a6a3a66'); x.fillStyle = g; x.fillRect(0, 0, w, h); });
  const label = canvasTex(128, 64, (x, w, h) => { x.fillStyle = '#9c7c43'; x.fillRect(0, 0, w, h); x.fillStyle = '#efe5cc'; x.fillRect(9, 9, w - 18, h - 18); x.fillStyle = '#5a4a3a'; x.font = 'italic 17px Georgia, serif'; x.textAlign = 'center';
    x.fillText(['A – Ba', 'Be – Co', 'Cr – Ex', 'F – Ha', 'He – Lo', 'M – Pe', 'Ph – Sa', 'Sc – Z'][Math.floor(Math.random() * 8)], w / 2, 39); });
  const ledgerTex = canvasTex(256, 192, (x, w, h) => { x.fillStyle = '#efe6d0'; x.fillRect(0, 0, w, h); x.strokeStyle = '#9fb4c8'; x.lineWidth = 1; for (let v = 22; v < h; v += 11) { x.beginPath(); x.moveTo(8, v); x.lineTo(w - 8, v); x.stroke(); }
    x.strokeStyle = '#c98a7a'; x.beginPath(); x.moveTo(36, 0); x.lineTo(36, h); x.stroke(); x.fillStyle = '#3a3a5a'; for (let v = 31; v < h - 10; v += 11) { if (v > 120) break; x.fillRect(42, v - 4, 40 + Math.random() * 120, 1.4); } });
  const radial = (inner, outer) => canvasTex(64, 64, (x, w) => { const g = x.createRadialGradient(w / 2, w / 2, 1, w / 2, w / 2, w / 2); g.addColorStop(0, inner); g.addColorStop(1, outer); x.fillStyle = g; x.fillRect(0, 0, w, w); });
  const std = (o) => new THREE.MeshStandardMaterial(o);
  return {
    wood: std({ map: wood, color: '#f6dcc0', roughness: .58, vertexColors: true }),
    dark: std({ map: wood, color: '#c69a76', roughness: .62, vertexColors: true }),
    top: std({ map: wood, color: '#ffe6c6', roughness: .4, vertexColors: true }),
    leather: std({ map: Object.assign(tl.load('paint/essays-real/leather.webp'), { colorSpace: THREE.SRGBColorSpace }), color: '#6f8a6a', roughness: .55 }),
    brass: std({ color: '#c9a24e', metalness: .45, roughness: .34, emissive: '#2a1d08', emissiveIntensity: .35 }),
    bell: std({ color: '#d2ab58', metalness: .5, roughness: .28, emissive: '#000000' }),     // its own material: the highlight lights the bell and the plate only
    plate: std({ map: plate, metalness: .35, roughness: .42, emissive: '#000000' }),
    shade: std({ color: '#1f5c3c', roughness: .22, metalness: .1, emissive: '#18402a', emissiveIntensity: .5, side: THREE.FrontSide }),
    shadeIn: new THREE.MeshBasicMaterial({ color: '#ffe3a8', side: THREE.BackSide }),
    bulb: new THREE.MeshBasicMaterial({ color: '#fff4d6' }),
    paper: std({ map: ledgerTex, roughness: .9 }),
    card: std({ color: '#ece2c8', roughness: .9 }),
    ceramic: std({ color: '#e9e2d4', roughness: .35 }),
    tortoise: std({ color: '#3b2416', roughness: .3, metalness: .1 }),
    pencil: std({ color: '#d9a62e', roughness: .5 }),
    terracotta: std({ color: '#a8583a', roughness: .85 }),
    leaf: std({ color: '#4c6e3a', roughness: .6, side: THREE.DoubleSide }),
    label: std({ map: label, roughness: .7 }),
    pages: std({ map: pages, roughness: .9 }),
    books: [['#5a2418', 3], ['#26364a', 5], ['#2d4a2f', 7], ['#6a4a1c', 11], ['#4a2a3a', 13], ['#3a3020', 17]].map(([c, s]) => ({ cover: std({ map: cloth(c, s), roughness: .82 }), spine: std({ map: spine(c, s), roughness: .78 }) })),
    pool: new THREE.MeshBasicMaterial({ map: radial('rgba(255,214,150,.32)', 'rgba(255,200,120,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2 }),
    shadow: new THREE.MeshBasicMaterial({ map: radial('rgba(0,0,0,.62)', 'rgba(0,0,0,0)'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, color: '#1a120c' }),
    glow: new THREE.SpriteMaterial({ map: radial('rgba(255,220,150,.38)', 'rgba(255,200,120,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
  };
}

// Real-scale UVs (one tile of the photographed timber per 0.9 m, grain along the longest run of each face) and a little
// wear: bevelled edges a shade paler, the plinth a shade darker.
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
function prep(geo, s = .9) {
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, n = g.attributes.normal, cnt = p.count;
  const uv = new Float32Array(cnt * 2), col = new Float32Array(cnt * 3);
  for (let i = 0; i < cnt; i += 3) {
    _a.fromBufferAttribute(p, i); _b.fromBufferAttribute(p, i + 1); _c.fromBufferAttribute(p, i + 2);
    _c.sub(_b); _a.sub(_b); _c.cross(_a); const ax = Math.abs(_c.x) > Math.abs(_c.y) ? (Math.abs(_c.x) > Math.abs(_c.z) ? 0 : 2) : (Math.abs(_c.y) > Math.abs(_c.z) ? 1 : 2);
    for (let j = 0; j < 3; j++) { const k = i + j, x = p.getX(k), y = p.getY(k), z = p.getZ(k);
      const [u, v] = ax === 0 ? [z, y] : ax === 1 ? [z, x] : [x, y]; uv[k * 2] = u / s + 7.3; uv[k * 2 + 1] = v / s;
      const m = Math.max(Math.abs(n.getX(k)), Math.abs(n.getY(k)), Math.abs(n.getZ(k))), w = (m < .95 ? 1 : .86) * (y < .1 ? .8 : 1);
      col[k * 3] = col[k * 3 + 1] = col[k * 3 + 2] = w; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  for (const key of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(key)) g.deleteAttribute(key);
  return g;
}

export function buildStation(parent) {
  const M = mats(), g = new THREE.Group(); g.name = 'librarian station'; g.userData.interactable = 'librarian';
  const parts = new Map(); const put = (m, geo) => { if (!parts.has(m)) parts.set(m, []); parts.get(m).push(prep(geo)); };
  const box = (m, x, y, z, w, h, d, r = .012) => put(m, new RoundedBoxGeometry(w, h, d, 2, r).translate(x, y, z));
  const shadows = [], shadow = (x, y, z, w, d) => shadows.push(new THREE.PlaneGeometry(w, d).rotateX(-PI / 2).translate(x, y, z));
  const add = (geo, m) => { const o = new THREE.Mesh(geo, m); g.add(o); return o; };
  const { x: X, z: Z } = STATION; // local frame: +x toward the hall
  const FX = .5, BX = -.95, L = 2.6, H = 1.05; // front face, back of the wings, counter length along z, counter height
  // the front counter: plinth, a panelled front with raised fields, moulding, a wide top with an overhang
  box(M.dark, FX - .14, .05, 0, .34, .1, L);
  box(M.wood, FX - .14, .58, 0, .26, .96, L - .02);
  for (let i = 0; i < 4; i++) { const zc = -L / 2 + .33 + i * (L - .66) / 3; box(M.dark, FX - .003, .56, zc, .02, .64, .52, .006); box(M.wood, FX + .006, .56, zc, .014, .54, .42, .008); }
  box(M.dark, FX - .14, H - .03, 0, .3, .04, L + .02);
  box(M.top, FX - .2, H + .015, 0, .5, .05, L + .1, .015);
  shadow(FX - .14, .004, 0, .62, L + .3);
  // the two wings, back toward the wall, with their own tops
  for (const s of [-1, 1]) { const zc = s * (L / 2 - .13); box(M.dark, (FX + BX) / 2 - .1, .05, zc, FX - BX, .1, .3); box(M.wood, (FX + BX) / 2 - .1, .58, zc, FX - BX - .1, .96, .24); box(M.top, (FX + BX) / 2 - .12, H + .015, zc, FX - BX, .05, .36, .015);
    shadow((FX + BX) / 2 - .1, .004, zc, FX - BX + .3, .6); }
  // her writing surface inside the U, at desk height (knees go under)
  box(M.top, -.08, .74, 0, .5, .04, L - .5, .01);
  const TOP = H + .041, DESK = .761;
  // nameplate on the front, facing the hall: small, engraved, understated
  { const p = add(new THREE.PlaneGeometry(.36, .09), M.plate); p.position.set(FX + .016, .87, 0); p.rotation.y = PI / 2; }
  // banker's lamp: a brass foot, a stem and arm, a green glass half-cylinder shade lit from inside, and its pool of light
  { const lx = FX - .26, lz = .66; box(M.brass, lx, TOP + .014, lz, .13, .026, .22, .01); put(M.brass, new THREE.CylinderGeometry(.009, .009, .3, 10).translate(lx - .045, TOP + .17, lz));
    put(M.brass, new THREE.CylinderGeometry(.007, .007, .09, 8).rotateZ(PI / 2).translate(lx, TOP + .31, lz));
    const shade = new THREE.CylinderGeometry(.068, .068, .27, 24, 1, true, PI / 2, PI).rotateX(PI / 2).scale(.82, .78, 1).translate(lx + .02, TOP + .3, lz); add(shade, M.shade);
    add(shade.clone(), M.shadeIn); /* the same surface seen from below: lit glass */
    for (const e of [-1, 1]) put(M.brass, new THREE.TorusGeometry(.056, .004, 6, 16, PI).rotateZ(0).translate(lx + .02, TOP + .3, lz + e * .135));
    add(new THREE.CapsuleGeometry(.012, .16, 4, 8).rotateX(PI / 2).translate(lx + .02, TOP + .29, lz), M.bulb);
    const pool = add(new THREE.PlaneGeometry(.62, .52).rotateX(-PI / 2), M.pool); pool.position.set(lx + .08, TOP + .002, lz - .02);
    const s = new THREE.Sprite(M.glow); s.position.set(lx + .02, TOP + .27, lz); s.scale.setScalar(.34); s.raycast = () => {}; /* decorative: raycasters without .camera (taps, line of sight) must skip it */ g.add(s);
    shadow(lx, TOP + .001, lz, .26, .34); }
  // card catalogue on the left wing: a cabinet of drawers with brass cup pulls and label cards
  { const cx = -.25, cz = -(L / 2 - .13), y0 = TOP, w = .42, h = .3, d = .3; box(M.dark, cx, y0 + h / 2, cz, w, h, d, .01); const labels = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) { const yy = y0 + .055 + r * .095, zz = cz - .07 + c * .14; box(M.wood, cx + w / 2 - .004, yy, zz, .012, .082, .128, .004);
      put(M.brass, new THREE.TorusGeometry(.014, .0035, 6, 10, PI).rotateY(PI / 2).rotateX(PI).translate(cx + w / 2 + .006, yy - .016, zz));
      labels.push(new THREE.PlaneGeometry(.05, .025).rotateY(PI / 2).translate(cx + w / 2 + .004, yy + .014, zz)); }
    add(mergeGeometries(labels), M.label); shadow(cx, TOP + .001, cz, w + .12, d + .12); }
  // books: a stack on the counter and three upright between brass bookends on the right wing, each with a cloth cover,
  // a lettered spine toward the hall and cream page edges
  const book = (x, y, z, d, t, w, i, ry = 0, upright = false) => { const b = M.books[i % M.books.length];
    const m = upright ? new THREE.Mesh(new THREE.BoxGeometry(d, w, t), [b.cover, M.pages, M.pages, M.pages, b.cover, b.cover]) : new THREE.Mesh(new THREE.BoxGeometry(d, t, w), [b.spine, M.pages, b.cover, b.cover, M.pages, M.pages]);
    m.position.set(x, y, z); m.rotation.y = ry; g.add(m); return m; };
  { let y = TOP; const sx = FX - .22, sz = -.55; [[.24, .17, .05], [.22, .16, .04], [.26, .18, .06], [.2, .15, .035]].forEach(([w, d, t], i) => { book(sx, y + t / 2, sz, d, t, w, i, (i - 1.5) * .06); y += t; });
    shadow(sx, TOP + .001, sz, .3, .38);
    const wz = L / 2 - .13, wx = -.3; for (let i = 0; i < 3; i++) book(wx, TOP + .11, wz - .07 + i * .045, .15, .04, .22, i + 3, 0, true);
    for (const e of [-1, 1]) box(M.brass, wx, TOP + .06, wz + e * .095 - .025, .12, .12, .008, .003); shadow(wx, TOP + .001, wz - .02, .26, .3); }
  // her desk: the open ledger, reading glasses folded on it, a mug, a pencil cup, a little plant on the wing
  { const ledger = add(new THREE.BoxGeometry(.3, .022, .4), M.paper); ledger.position.set(-.06, DESK + .011, -.18); ledger.rotation.y = .1; shadow(-.06, DESK + .001, -.18, .4, .52);
    for (const e of [-1, 1]) put(M.tortoise, new THREE.TorusGeometry(.022, .0028, 6, 18).rotateX(-PI / 2).translate(-.02, DESK + .026, -.12 + e * .03));
    put(M.tortoise, new THREE.CylinderGeometry(.002, .002, .018, 4).rotateX(PI / 2).translate(-.02, DESK + .026, -.12)); put(M.tortoise, new THREE.CylinderGeometry(.002, .002, .1, 4).rotateX(PI / 2).translate(-.042, DESK + .025, -.12));
    put(M.ceramic, new THREE.CylinderGeometry(.04, .036, .095, 18).translate(-.02, DESK + .048, .3)); put(M.ceramic, new THREE.TorusGeometry(.024, .007, 6, 12).rotateY(PI / 2).translate(-.02, DESK + .05, .345)); shadow(-.02, DESK + .001, .3, .14, .14);
    put(M.dark, new THREE.CylinderGeometry(.033, .033, .1, 14).translate(-.02, DESK + .05, .5)); for (let i = 0; i < 3; i++) put(M.pencil, new THREE.CylinderGeometry(.004, .004, .17, 6).rotateZ((i - 1) * .14).translate(-.02 + (i - 1) * .012, DESK + .12, .5 + (i % 2) * .008)); shadow(-.02, DESK + .001, .5, .12, .12);
    const px = -.55, pz = -(L / 2 - .13); put(M.terracotta, new THREE.CylinderGeometry(.055, .042, .09, 14).translate(px, TOP + .045, pz)); shadow(px, TOP + .001, pz, .16, .16);
    for (let i = 0; i < 7; i++) { const a = i / 7 * 2 * PI; const leaf = new THREE.PlaneGeometry(.05, .13).translate(0, .065, 0).rotateX(-.5).rotateY(a).translate(px, TOP + .085, pz); put(M.leaf, leaf); } }
  // the brass bell at the front of the counter (its own mesh: it is what lights up when you can talk)
  { const bx = FX - .1, bz = -.12, bell = [new THREE.CylinderGeometry(.044, .05, .01, 20).translate(bx, TOP + .005, bz), new THREE.SphereGeometry(.038, 20, 10, 0, 2 * PI, 0, PI / 2).translate(bx, TOP + .01, bz), new THREE.CylinderGeometry(.006, .006, .022, 8).translate(bx, TOP + .056, bz), new THREE.SphereGeometry(.009, 10, 6).translate(bx, TOP + .068, bz)].map((x) => x.toNonIndexed());
    for (const b of bell) { b.deleteAttribute('uv'); } add(mergeGeometries(bell), M.bell); shadow(bx, TOP + .001, bz, .14, .14); }
  // her chair: a desk chair like the hall's, with a green leather seat
  { const sx = STATION.seat.x - X - .02, sz = 0; put(M.dark, new THREE.CylinderGeometry(.23, .21, .05, 16).translate(sx, .58, sz));
    for (const a of [-.15, .15]) for (const b of [-.14, .14]) put(M.dark, new THREE.CylinderGeometry(.018, .022, .58, 6).translate(sx + a, .28, sz + b));
    put(M.brass, new THREE.TorusGeometry(.205, .011, 6, 24).rotateX(PI / 2).translate(sx, .09, sz)); /* footrest ring for her raised seat */
    put(M.dark, new THREE.TorusGeometry(.22, .02, 6, 16, PI).scale(1, 2.1, 1).rotateY(-PI / 2).translate(sx - .19, .6, sz)); shadow(sx, .004, sz, .62, .62);
    add(new THREE.CylinderGeometry(.215, .2, .02, 16).translate(sx, .61, sz), M.leather); }
  for (const [m, list] of parts) { const mesh = new THREE.Mesh(mergeGeometries(list), m); mesh.receiveShadow = true; g.add(mesh); }
  { const sh = new THREE.Mesh(mergeGeometries(shadows), M.shadow); sh.renderOrder = 1; g.add(sh); }
  // an invisible box over the desk and her, for taps and the play layer's pointer
  const hitBox = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.7, L + .2), new THREE.MeshBasicMaterial({ visible: false })); hitBox.position.set(-.2, .85, 0); g.add(hitBox);
  g.position.set(X, 0, Z); parent.add(g); g.updateMatrixWorld(true);

  // ---------------------------------------------------------------- the conversation
  let person = null, panel = null, registered = false, back = null, rec = 0, talkCam = false;
  const talkAt = new THREE.Vector3(STATION.talkAt.x, 0, STATION.talkAt.z), headV = new THREE.Vector3(), eyeV = new THREE.Vector3();
  const npc = () => window.__npc?.librarian;
  const litList = () => (window.__play?.ctx?.lit || []).filter((o) => o.essay && o.essay.title);
  function herHead(out) { const h = person?.actor?.holder?.getObjectByName?.('head') || person?.root?.getObjectByName?.('head'); if (h) return h.getWorldPosition(out); return out.set(STATION.seat.x, 1.2, STATION.seat.z); }
  function visitorHead(out) { const c = window.__play?.ctx; if (!c) return out.set(talkAt.x, 1.5, talkAt.z); return c.FP ? out.copy(c.camera.position) : out.set(c.pos.x, (c.pos.y || 0) + (c.OWL ? .35 : 1.55), c.pos.z); }
  // over the visitor's shoulder, toward her face; whichever side is open floor (never inside the counter or a wall)
  function frameTalk() {
    const P = window.__play, c = P?.ctx; if (!P?.cams || !c) return;
    herHead(headV); visitorHead(eyeV);
    const dx = headV.x - eyeV.x, dz = headV.z - eyeV.z, d = Math.hypot(dx, dz) || 1, fx = dx / d, fz = dz / d, px = -fz, pz = fx;
    const floor = (x, z) => (c.free ? c.free(x, z) : true) && !(x > STATION.box[0] - .15 && x < STATION.box[1] + .15 && z > STATION.box[2] - .15 && z < STATION.box[3] + .15);
    let pos = null;
    for (const [back_, side] of [[.7, .62], [.7, -.62], [.55, .48], [.55, -.48], [.4, .32], [.4, -.32]]) { const x = eyeV.x - fx * back_ + px * side, z = eyeV.z - fz * back_ + pz * side; if (floor(x, z)) { pos = new THREE.Vector3(x, Math.max(1.74, Math.min(1.86, eyeV.y + .14)), z); break; } }
    if (!pos) pos = new THREE.Vector3(eyeV.x - fx * .3, eyeV.y + .1, eyeV.z - fz * .3);
    const target = headV.clone().lerp(eyeV, .15); target.y = headV.y - .08;
    P.cams.to(pos, target, .9, 42); talkCam = true;
  }
  // her recorded voice (media/margaret): she says the line on screen; the button in her panel turns it off and is remembered
  let voice = null, voiceOn = true; try { voiceOn = localStorage.getItem('margaret-voice') !== '0'; } catch { /* private mode */ }
  const TAKES = { 'public-health': 1, unstuck: 1, 'force-multiplier': 1 };
  function hush() { if (voice) { voice.pause(); voice = null; } }
  function speak(id, slug) { hush(); last = [id, slug]; if (!voiceOn || (slug !== undefined && !TAKES[slug])) return; const v = voice = new Audio(`./media/margaret/${id}${slug ? '-' + slug : ''}.mp3`); v.volume = .95; v.play().catch(() => {}); }
  let last = [];
  function showVoice() { const b = panel?.querySelector('.lib-v'); if (!b) return; b.setAttribute('aria-pressed', String(voiceOn)); b.textContent = voiceOn ? 'Voice on' : 'Voice off'; }
  const nearest = () => { const c = window.__play?.ctx, pos = c?.pos || talkAt, lit = litList(); return lit.reduce((a, o) => (!a || Math.hypot(o.x - pos.x, o.z - pos.z) < Math.hypot(a.x - pos.x, a.z - pos.z) ? o : a), null); };
  function render(text, list) {
    panel.querySelector('[data-say]').textContent = text;
    const row = panel.querySelector('.lib-choices'); row.innerHTML = '';
    for (const c of list) { const b = document.createElement('button'); b.type = 'button'; b.dataset.id = c.id; b.textContent = c.label; b.onclick = () => choose(c); row.append(b); }
    row.querySelector('button')?.focus({ preventScroll: true });
  }
  function fill(s) {
    const ctx = window.__play?.ctx, lit = litList(), pos = ctx?.pos || talkAt;
    const titles = lit.map((o) => '“' + o.essay.title + '”'), desks = titles.length > 1 ? titles.slice(0, -1).join(', ') + ' and ' + titles.at(-1) : titles[0] || 'the essays';
    let near = lit[0]; for (const o of lit) if (Math.hypot(o.x - pos.x, o.z - pos.z) < Math.hypot(near.x - pos.x, near.z - pos.z)) near = o;
    const r = window.__play?.state?.resume, re = r && ctx?.ESSAYS?.find((e) => e.slug === r.slug);
    return s.replace('{desks}', desks).replace('{nearest}', near ? near.essay.title : 'the first lamp').replace('{resume}', re ? re.title : '');
  }
  const others = (id) => LINES.choices.filter((x) => x.id !== id);
  function recommend() {
    const lit = litList(); if (!lit.length) return hush(), render(fill(LINES.choices.find((c) => c.id === 'here').say), others('recommend').slice(0, 4));
    const o = lit[rec % lit.length], e = o.essay;
    speak('rec', e.slug || '');
    render(LINES.recommend.replace('{title}', e.title).replace('{tag}', (e.tag || 'Essays')).replace('{time}', e.time || 'short read'), [
      { id: 'guide', label: 'Show me the way', run: () => guide(o) },
      { id: 'read', label: 'Open it here', run: () => { close(); window.__play?.ctx?.openEssay?.(e); } },
      ...(lit.length > 1 ? [{ id: 'another', label: 'Something else?', run: () => { rec++; recommend(); } }] : []),
      { id: 'bye2', label: 'Goodbye', run: () => choose(LINES.choices.find((c) => c.id === 'bye')) }]);
  }
  function guide(o) { // she looks toward the desk, then the visitor walks there along a path (the room's own ring marks it)
    panel.querySelector('[data-say]').textContent = LINES.guide; speak('guide');
    const spot = new THREE.Vector3(o.x - (o.s || 1) * 1.2, 1, o.z);
    npc()?.lookAt?.(spot); if (person?.glance) person.glance.st.want = 0;
    setTimeout(() => { close(); const c = window.__play?.ctx, ok = c?.free ? c.free(spot.x, spot.z) : true; window.__lib?.walkTo?.(ok ? spot.x : o.x - (o.s || 1) * 1.5, spot.z); }, window.__play?.ctx?.reduce ? 200 : 1100);
  }
  function choose(c) {
    if (c.run) return c.run();
    if (c.id === 'recommend') return recommend();
    const r = window.__play?.state?.resume, resumable = c.resume && r && window.__play?.ctx?.ESSAYS?.some((e) => e.slug === r.slug);
    const extra = [];
    if (c.id === 'here') extra.push({ id: 'list', label: 'Open the essays', run: () => { close(); document.getElementById('listBtn')?.click(); } });
    if (resumable) extra.push({ id: 'resume', label: 'Continue reading', run: () => { close(); document.querySelector('.play-continue')?.click(); } });
    if (resumable) speak('resume', r.slug); else if (c.id === 'start') speak('start', nearest()?.essay.slug || ''); else speak(c.id === 'new' ? 'bye' : c.id);
    render(fill(resumable ? c.resume : c.say), c.close ? [{ id: 'ok', label: 'Close', run: close }] : extra.concat(others(c.id)).slice(0, 4));
  }
  function releaseKeys() { // keys held when she started talking must not keep walking you once the panel has focus
    for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space', 'KeyQ', 'KeyE']) dispatchEvent(new KeyboardEvent('keyup', { code, key: code }));
    const c = window.__play?.ctx; if (c?.path) c.cancel?.();
  }
  function open() {
    if (panel?.open) return; if (!panel) build();
    back = document.activeElement; releaseKeys();
    person?.glance && (person.glance.st.want = 1); npc()?.attend?.(true);
    speak('greeting'); render(fill(LINES.greeting), LINES.choices.slice(0, 5)); panel.showModal(); document.body.classList.add('play-talking');
    panel.querySelector('.lib-choices button')?.focus({ preventScroll: true });
    frameTalk(); dispatchEvent(new CustomEvent('talk-open', { detail: { who: 'librarian' } }));
  }
  function close() { if (panel?.open) panel.close(); }
  function onClosed() {
    if (last[0] !== 'guide' && last[0] !== 'bye') hush(); // her goodbye and directions finish as you walk off
    document.body.classList.remove('play-talking'); if (person?.glance) person.glance.st.want = 0;
    const n = npc(); if (n?.attend) setTimeout(() => n.attend(false), 1600);
    if (talkCam) { talkCam = false; window.__play?.cams?.release(.8); }
    const tgt = back && back.isConnected && back !== document.body ? back : document.getElementById('room'); tgt?.focus?.({ preventScroll: true });
    dispatchEvent(new CustomEvent('talk-close', { detail: { who: 'librarian' } }));
  }
  function build() {
    if (!document.querySelector('style[data-lib-talk]')) { const st = document.createElement('style'); st.dataset.libTalk = ''; st.textContent = `
      .lib-talk { position: fixed; inset: auto 0 max(1.25rem, env(safe-area-inset-bottom)) 0; margin: 0 auto; width: min(31rem, calc(100% - 2rem)); max-height: min(60vh, 26rem); overflow: auto; padding: 1.05rem 1.2rem 1rem;
        border: 0; border-radius: 12px; background: #f4ead4f2; color: #3a2616; font: 400 1.02rem/1.55 'Young Serif', Georgia, serif; box-shadow: 0 12px 40px #0008; z-index: 30; }
      .lib-talk::backdrop { background: transparent; }
      .lib-talk h2 { margin: .1rem 8rem .7rem 0; font: 600 .78rem/1.2 'Hanken Grotesk', sans-serif; letter-spacing: .08em; text-transform: uppercase; color: #7a5532; }
      .lib-talk p { margin: 0 0 .8rem; }
      .lib-choices { display: flex; flex-wrap: wrap; gap: .45rem; }
      .lib-choices button, .lib-talk .lib-x { padding: .5rem .85rem; border: 0; border-radius: 8px; background: #3a26161a; color: inherit; font: 600 .92rem 'Hanken Grotesk', sans-serif; cursor: pointer; min-height: 2.75rem; }
      .lib-choices button:hover, .lib-choices button:focus-visible { background: #3a26162e; outline: 2px solid #7a5532; outline-offset: 1px; }
      .lib-talk .lib-x { position: absolute; top: .35rem; right: .4rem; min-width: 2.75rem; padding: .25rem .55rem; background: transparent; font-size: 1.25rem; line-height: 1; }
      .lib-talk .lib-v { position: absolute; top: .45rem; right: 3.1rem; min-height: 2.5rem; padding: .25rem .5rem; border: 0; border-radius: 8px; background: transparent; color: #7a5532; font: 600 .82rem 'Hanken Grotesk', sans-serif; cursor: pointer; }
      .lib-talk .lib-v:hover { background: #3a26161a; } .lib-talk .lib-v:focus-visible { outline: 2px solid #7a5532; }
      .lib-talk .lib-x:focus-visible { outline: 2px solid #7a5532; }
      @media (max-width: 600px) { .lib-talk { font-size: .95rem; padding: .9rem 1rem .85rem; } .lib-choices button { flex: 1 1 auto; } }`; document.head.append(st); }
    panel = document.createElement('dialog'); panel.className = 'lib-talk'; panel.setAttribute('aria-labelledby', 'libTalkH'); panel.setAttribute('aria-describedby', 'libTalkSay');
    panel.innerHTML = `<h2 id="libTalkH">${LINES.name}</h2><p id="libTalkSay" data-say aria-live="polite"></p><div class="lib-choices" role="group" aria-label="Reply"></div><button type="button" class="lib-v" aria-label="Margaret’s voice"></button><button type="button" class="lib-x" aria-label="Close">×</button>`;
    panel.querySelector('.lib-x').onclick = close; showVoice();
    panel.querySelector('.lib-v').onclick = () => { voiceOn = !voiceOn; try { localStorage.setItem('margaret-voice', voiceOn ? '1' : '0'); } catch { /* private mode */ } showVoice(); if (voiceOn) speak(...last); else hush(); };
    // keys: Escape and E close; nothing reaches the room's walking keys while she talks (key-ups do, so held keys let go)
    panel.addEventListener('keydown', (e) => { if (e.key === 'Escape' || (e.code === 'KeyE' && !e.repeat)) { e.preventDefault(); close(); } e.stopPropagation(); });
    panel.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    // a tap or click outside the panel (on the room) closes it, like the close button
    panel.addEventListener('pointerdown', (e) => { if (e.target !== panel) return; const r = panel.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) { e.preventDefault(); close(); } });
    panel.addEventListener('close', onClosed);
    document.body.append(panel);
  }
  function register() {
    const ix = window.__play?.ix; if (!ix || registered) return; registered = true;
    ix.add({ id: 'librarian', objects: [g], at: talkAt, dist: 2.95, level: 0, glow: [M.bell, M.plate], approach: () => window.__lib?.walkTo?.(talkAt.x + .5, talkAt.z),
      actions: [{ key: 'KeyE', label: 'Talk to Margaret', run: open }] });
  }
  return {
    group: g, open, close, get talking() { return !!panel?.open; },
    attach(p) { person = p; },
    update(dt, pos) { register(); if (!panel?.open) return; if (pos && Math.hypot(pos.x - talkAt.x, pos.z - talkAt.z) > 4.5) return close(); const n = npc(); if (n?.lookAt) n.lookAt(visitorHead(eyeV)); },
  };
}
