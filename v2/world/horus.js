// HORUS: half me, half my second brain. The human half is the same code-built Ethan as the rest of the world, cut down the middle;
// the other half is machined plates over the very same skull shape, with cyan light in the seams, a lens for an eye,
// and a hatch that opens on the five parts. Built only from basic shapes; no models, no images.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { makeEthan, REST, skull, clamp, ss } from './ethan.js';

const $ = (s) => document.querySelector(s), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const YEL = '#fcee0a', CYAN = '#02d7f2', RED = '#ff2a55';
const PARTS = [...document.querySelectorAll('#parts li')].map((li) => ({ li, L: li.querySelector('b').textContent, name: li.querySelector('strong').textContent, line: li.querySelector('p').textContent }));

/* ---------- the questions, one at a time, in a box that never changes height ---------- */
{
  const deck = $('#deck'), cards = [...deck.children], count = $('#count'), prev = $('#prev'), next = $('#next'); let at = 0;
  const show = (i, move) => {
    at = (i + cards.length) % cards.length;
    cards.forEach((c, j) => { c.classList.toggle('on', j === at); c.inert = j !== at; c.setAttribute('aria-hidden', j !== at); });
    count.textContent = `${at + 1} of ${cards.length}`; prev.disabled = at === 0; next.textContent = at === cards.length - 1 ? 'Back to the first' : 'Next question';
    if (move) deck.focus({ preventScroll: true });
  };
  deck.classList.add('stepped'); $('#steps').hidden = false;
  prev.onclick = () => show(at - 1, true); next.onclick = () => show(at + 1, true);
  deck.onkeydown = (e) => { if (e.key === 'ArrowRight') show(at + 1); if (e.key === 'ArrowLeft' && at > 0) show(at - 1); };
  show(0);
}

/* ---------- the cyborg ---------- */
const canvas = $('#cy'), stage = $('#stage'), hero = $('#hero');
let renderer = null;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); } catch { document.body.classList.add('flat'); }

if (renderer) {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.localClippingEnabled = true;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = .95;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(24, 1, .05, 20);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .45;

  // one soft light from above, a cyan light on the machine side, a red one on the human side
  const key = new THREE.DirectionalLight('#fff3e6', 1.5); key.position.set(.3, 2.2, 1.6);
  const rimC = new THREE.DirectionalLight(CYAN, 3.2); rimC.position.set(1.7, .7, -.7);
  const rimR = new THREE.DirectionalLight(RED, 2.4); rimR.position.set(-1.7, .5, -.6);
  const front = new THREE.DirectionalLight('#ffe6b0', .45); front.position.set(-.5, .1, 1.6);
  scene.add(key, rimC, rimR, front, new THREE.HemisphereLight('#5d6b86', '#14070f', .55));

  /* the human: the world's Ethan, as a bust in a dark jacket */
  const E = makeEthan(); scene.add(E.root);
  for (const a of E.arms) a.ua.visible = a.fa.visible = false; for (const [t] of E.legs) t.visible = false;
  E.K.shirt.color.set('#15171e'); E.K.shirt.roughness = .5; E.K.trim.color.set('#2a2d36');
  E.body.traverse((o) => { if (!o.isMesh) return; if (o.material !== E.K.shirt && o.material.color?.getHexString() === 'eef0f1') o.material.color.set('#15171e'); if (o.geometry.parameters?.width === .078) o.visible = false; });

  // cut the head down the middle: his right half stays human; the plane turns with the head
  const cutHead = new THREE.Plane(), cutBody = new THREE.Plane(new THREE.Vector3(-1, 0, 0), .0006), keepAug = new THREE.Plane();
  for (const m of E.head.children) if (m.isMesh) { m.material = m.material.clone(); m.material.clippingPlanes = [cutHead]; }
  E.hair.material.side = THREE.DoubleSide;
  E.body.traverse((o) => { if (o.isMesh && o.material === E.K.skin && !E.head.getObjectById(o.id)) { o.material = o.material.clone(); o.material.clippingPlanes = [cutBody]; } });

  /* the machine half: plates laid over the same skull, a hair apart, with light in the gaps */
  const dir = (a, e, v = new THREE.Vector3()) => v.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
  const R = (a, e, k = 1, off = 0) => { const d = dir(a, e); return d.multiplyScalar(skull(d) * k + off); };
  const patch = (a0, a1, e0, e1, k = 1, off = .0022) => {
    const nA = Math.max(6, Math.ceil((a1 - a0) * 34)), nE = Math.max(6, Math.ceil((e1 - e0) * 34)), p = [], ix = [];
    for (let j = 0; j <= nE; j++) for (let i = 0; i <= nA; i++) { const v = R(a0 + (a1 - a0) * i / nA, e0 + (e1 - e0) * j / nE, k, off); p.push(v.x, v.y, v.z); }
    for (let j = 0; j < nE; j++) for (let i = 0; i < nA; i++) { const a = j * (nA + 1) + i, b = a + nA + 1; ix.push(a, a + 1, b, a + 1, b + 1, b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
  };
  const plate = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, metalness: .55, roughness: .32, clearcoat: .6, clearcoatRoughness: .25, ...o });
  const M = { gun: plate('#262a33'), dark: plate('#14161c', { roughness: .45 }), yel: plate(YEL, { metalness: .2, roughness: .35, emissive: YEL, emissiveIntensity: .12 }), red: plate(RED, { metalness: .25, emissive: RED, emissiveIntensity: .15 }) };
  const glow = (c) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false });
  const aug = new THREE.Group(); E.head.add(aug);
  const add = (geo, m, par = aug) => { const o = new THREE.Mesh(geo, m); par.add(o); return o; };

  const A = [0, .32, .78, 1.3, 1.85, 2.5, Math.PI], EL = [-1.25, -.62, -.12, .32, .7, 1.2, Math.PI / 2], GAP = .009;
  const isHatch = (i, j) => j === 4 && (i === 1 || i === 2), tint = { '1,1': M.yel, '5,3': M.red, '4,1': M.dark, '3,4': M.dark };
  for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) {
    if (isHatch(i, j)) continue;
    const ga = GAP / Math.max(.3, Math.cos((EL[j] + EL[j + 1]) / 2));
    add(patch(A[i] + ga, A[i + 1] - ga, EL[j] + GAP, Math.min(EL[j + 1] - GAP, 1.565)), tint[`${i},${j}`] || M.gun);
    add(patch(A[i], A[i + 1], EL[j], EL[j + 1], .99, 0), glow(CYAN));   // the light under the plates
  }
  // the dark inside, seen only when the hatch is open
  { const cav = add(new THREE.SphereGeometry(.088, 40, 30), new THREE.MeshStandardMaterial({ color: '#07080c', roughness: .9, clippingPlanes: [keepAug] })); cav.position.set(0, .012, -.006); }

  // the seam down the middle of the face, in red
  { const pts = []; for (let i = 0; i <= 80; i++) { const u = i / 80, a = u < .5 ? 0 : Math.PI, e = u < .5 ? -1.25 + (Math.PI / 2 + 1.25) * u * 2 : Math.PI / 2 - (Math.PI / 2 + .9) * (u - .5) * 2; pts.push(R(a, Math.min(e, 1.5707), 1, .0035).setX(.0024)); }
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, .0021, 8), glow(RED)); }

  // the lens eye, where his left eye would be
  const lens = new THREE.Group(), iris = new THREE.Group(); aug.add(lens);
  { const d = dir(.345, .035); lens.position.copy(d.clone().multiplyScalar(skull(d) - .002)); lens.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d);
    add(new THREE.CylinderGeometry(.029, .031, .02, 40).rotateX(Math.PI / 2), M.dark, lens).position.z = -.002;
    add(new THREE.TorusGeometry(.028, .0034, 12, 56), M.yel, lens).position.z = .008;
    add(new THREE.SphereGeometry(.023, 40, 20).scale(1, 1, .5), new THREE.MeshPhysicalMaterial({ color: '#05070b', roughness: .06, metalness: .3, clearcoat: 1 }), lens).position.z = .006;
    lens.add(iris); iris.position.z = .0175; add(new THREE.TorusGeometry(.0115, .0022, 10, 48), glow(CYAN), iris); add(new THREE.TorusGeometry(.0058, .0011, 8, 36), glow(CYAN), iris); }
  // ear module and jaw hinge
  { const d = dir(Math.PI / 2, -.04), g = new THREE.Group(); g.position.copy(d.clone().multiplyScalar(skull(d))); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d); aug.add(g);
    add(new THREE.CylinderGeometry(.03, .032, .014, 40).rotateX(Math.PI / 2), M.dark, g); add(new THREE.TorusGeometry(.024, .0022, 10, 48), glow(CYAN), g).position.z = .0075;
    const h = dir(1.2, -.62), hg = add(new THREE.CylinderGeometry(.011, .011, .008, 24).rotateX(Math.PI / 2), M.yel); hg.position.copy(h.clone().multiplyScalar(skull(h) + .002)); hg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), h); }

  /* the hatch over the second brain: hinged along its top edge */
  const HA = [A[1] + GAP, A[3] - GAP], HE = [EL[4] + GAP, EL[5] - GAP];
  const p1 = R(HA[0], HE[1]), p2 = R(HA[1], HE[1]), hinge = p1.clone().add(p2).multiplyScalar(.5), axis = p2.clone().sub(p1).normalize();
  const pivot = new THREE.Group(); pivot.position.copy(hinge); aug.add(pivot);
  add(patch(HA[0], HA[1], HE[0], HE[1]).translate(-hinge.x, -hinge.y, -hinge.z), M.yel, pivot);
  const mid = R((HA[0] + HA[1]) / 2, (HE[0] + HE[1]) / 2), sign = Math.sign(new THREE.Vector3().crossVectors(axis, mid.clone().sub(hinge)).dot(mid.clone().normalize())) || 1;
  // hatch edge light, so the opening reads
  { const pts = []; for (let i = 0; i <= 40; i++) pts.push(R(HA[0] + (HA[1] - HA[0]) * i / 40, HE[0] - .004, 1, .002)); add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, .0016, 6), glow(YEL)); }
  // inside: five cards, one per part, stacked on the brain
  const n = dir((A[1] + A[3]) / 2, (EL[4] + EL[5]) / 2), base = n.clone().multiplyScalar(.082), cards = [YEL, CYAN, RED, CYAN, YEL].map((c, i) => {
    const m = add(new RoundedBoxGeometry(.06, .006, .042, 2, .002), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: .6, roughness: .4 }));
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n); m.userData.home = base.clone().addScaledVector(n, i * .0085); m.position.copy(m.userData.home); return m;
  });

  /* the neck and shoulder on the machine side */
  { const nk = add(new THREE.CylinderGeometry(.051, .057, .13, 32, 1, true, 0, Math.PI), M.gun, E.body); nk.position.set(.0004, .6, .004); nk.material = M.gun.clone(); nk.material.side = THREE.DoubleSide;
    [[CYAN, .018, .05], [YEL, .034, .036], [RED, .046, .012]].forEach(([c, z, x]) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(x, .67, z), new THREE.Vector3(x + .012, .61, z + .008), new THREE.Vector3(x + .03, .55, z + .01)]), 24, .0038, 8), glow(c), E.body)); }

  /* looking, blinking, opening */
  const s = { ...REST, open: 1, lid: .05 }, look = { x: 0, y: 0, tx: 0, ty: 0, near: 0, at: -9 }, ptr = { x: 0, y: 0, live: false };
  let hatch = 0, hatchTo = 0, hatchUntil = 0, part = -1, blinkUntil = 0, kick = 0, t = 0, last = performance.now(), running = true;
  const hp = new THREE.Vector3(), size = { w: 1, h: 1 };
  const headScreen = () => { E.head.getWorldPosition(hp); hp.project(camera); const r = canvas.getBoundingClientRect(); return { x: r.left + (hp.x + 1) / 2 * r.width, y: r.top + (1 - hp.y) / 2 * r.height, r }; };
  const point = (x, y) => { ptr.x = x; ptr.y = y; ptr.live = true; look.at = t; };
  addEventListener('pointermove', (e) => point(e.clientX, e.clientY), { passive: true });
  addEventListener('touchmove', (e) => point(e.touches[0].clientX, e.touches[0].clientY), { passive: true });

  const tags = $('#tags');
  const openBrain = (x, y) => {
    part = (part + 1) % PARTS.length; const P = PARTS[part]; hatchTo = 1; hatchUntil = t + 3; blinkUntil = t + .14; kick = 1;
    PARTS.forEach((q, i) => q.li.classList.toggle('on', i === part));
    const r = stage.getBoundingClientRect(), tag = document.createElement('div'); tag.className = 'tag';
    tag.innerHTML = `<b>${P.L}</b><span><strong>${P.name}</strong> ${P.line}</span>`;
    tags.replaceChildren(tag); const w = Math.min(300, r.width - 24); tag.style.width = w + 'px';
    if (r.width < 640) { tag.style.left = (r.width - w) / 2 + 'px'; tag.style.top = r.height - 84 + 'px'; } else { const ty = clamp(y - r.top + 14, 12, r.height - 90), right = ty < 300 ? 290 : 12; tag.style.left = clamp(x - r.left + 14, 12, r.width - w - right) + 'px'; tag.style.top = ty + 'px'; }
    clearTimeout(openBrain.k); openBrain.k = setTimeout(() => tag.classList.add('out'), 2700);
  };
  hero.addEventListener('click', (e) => { if (e.target.closest('a,button,.parts')) return; point(e.clientX, e.clientY); openBrain(e.clientX, e.clientY); });

  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; size.w = w; size.h = h; renderer.setSize(w, h, false);
    const asp = w / h, tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), d = Math.max(.33 / tan, .29 / (tan * asp));
    camera.aspect = asp; camera.position.set(0, .72, d); camera.lookAt(0, .685, 0); camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(canvas); resize();

  const X = new THREE.Vector3(), O = new THREE.Vector3();
  const frame = (now) => {
    const dt = Math.min(.05, (now - last) / 1000); last = now; t += dt;
    // where to look: the pointer, or a slow look around when nobody is there
    const hs = headScreen();
    if (still) { look.tx = look.ty = 0; look.near = 0; }
    else if (ptr.live && t - look.at < 4) { const dx = ptr.x - hs.x, dy = ptr.y - hs.y; look.tx = clamp(dx / (innerWidth * .42), -1, 1); look.ty = clamp(dy / (innerHeight * .42), -1, 1); look.near = 1 - ss(.12, .75, Math.hypot(dx, dy) / (Math.min(innerWidth, innerHeight) * .5)); }
    else { look.tx = Math.sin(t * .23) * .55 + Math.sin(t * .61) * .12; look.ty = Math.sin(t * .17 + 1) * .3; look.near *= .97; }
    if (hatchTo === 1 && t > blinkUntil + .3) { look.tx = -.55; look.ty = .85; }   // bow and turn, so the open hatch faces you
    const k = 1 - Math.exp(-dt * 3.2); look.x += (look.tx - look.x) * k; look.y += (look.ty - look.y) * k;
    s.hy = look.x * .61; s.hx = look.y * .35; s.hz = -look.x * .04; s.twist = look.x * .08;
    const ke = 1 - Math.exp(-dt * 7); s.lx += (clamp(look.tx * 1.6, -1, 1) - s.lx) * ke; s.ly += (clamp(-look.ty * 1.6, -1, 1) - s.ly) * ke;
    s.open = t < blinkUntil ? 0 : 1;
    E.apply(s, still ? 0 : t, dt);
    // the cut follows the head
    E.head.updateWorldMatrix(true, false); X.setFromMatrixColumn(E.head.matrixWorld, 0).normalize(); E.head.getWorldPosition(O);
    cutHead.setFromNormalAndCoplanarPoint(X.clone().negate(), O); cutHead.constant += .0006; keepAug.setFromNormalAndCoplanarPoint(X, O);
    // lens: narrows as you come close, snaps on a click
    kick = Math.max(0, kick - dt * 1.6); iris.scale.setScalar(1 - .38 * look.near - .35 * Math.sin(Math.min(1, kick) * Math.PI));
    iris.rotation.z += dt * (.4 + look.near);
    // the hatch, and the card for this part sliding out
    if (t > hatchUntil) hatchTo = 0; hatch += (hatchTo - hatch) * (still ? 1 : 1 - Math.exp(-dt * 5));
    pivot.quaternion.setFromAxisAngle(axis, sign * hatch * 1.05);
    cards.forEach((c, i) => c.position.copy(c.userData.home).addScaledVector(n, i === part ? hatch * .065 : 0));
    if (hatch < .02 && hatchTo === 0) PARTS.forEach((q) => q.li.classList.remove('on'));
    renderer.render(scene, camera);
    if (running) requestAnimationFrame(frame);
  };
  const go = (on) => { if (on === running) return; running = on; if (on) { last = performance.now(); requestAnimationFrame(frame); } };
  new IntersectionObserver(([e]) => go(e.isIntersecting && !document.hidden)).observe(stage);
  document.addEventListener('visibilitychange', () => go(!document.hidden));
  requestAnimationFrame(frame);

}
