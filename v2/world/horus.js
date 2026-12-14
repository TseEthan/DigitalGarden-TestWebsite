// HORUS: me, augmented. The same code-built Ethan as the rest of the world, in a leather jacket, with the augmentations modelled in Blender
// (blender/horus.py): a chrome plate round his left eye with a lens, a temple hatch over a glowing panel, inlay lines, an ear ring,
// a neck implant and a high collar. Clicking opens the hatch on one of the five parts.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { addInk, INK } from './ink.js';
import { paintMats, paintBackdrop } from './paint.js';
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
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); } catch { document.body.classList.add('flat'); } paintBackdrop(canvas, 'horus:backdrop');

if (renderer) {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.localClippingEnabled = true;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(24, 1, .05, 20);
  // the shared illustrated look; a transparent canvas, so the page shows through around him
  let composer = null; if (INK) { composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })); composer.addPass(new RenderPass(scene, camera)); composer.addPass(new OutputPass()); addInk(composer, camera, { fade: [6, 16], alpha: true }); }
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .45;

  // a warm key from above, a soft cyan edge on the augmented side, a warm edge on the other
  const key = new THREE.DirectionalLight('#fff3e6', 2); key.position.set(.3, 2.2, 1.6);
  const rimC = new THREE.DirectionalLight(CYAN, 1.3); rimC.position.set(1.7, .7, -.7);
  const rimW = new THREE.DirectionalLight('#ffb070', 1.1); rimW.position.set(-1.7, .5, -.6);
  const front = new THREE.DirectionalLight('#ffe6c8', .8); front.position.set(-.5, .1, 1.6);
  scene.add(key, rimC, rimW, front, new THREE.HemisphereLight('#a3adc2', '#2a1d18', .8));

  /* Ethan as a bust: tan leather jacket, green sweater at the neck */
  const E = makeEthan(); scene.add(E.root);
  for (const a of E.arms) a.ua.visible = a.fa.visible = false; for (const [t] of E.legs) t.visible = false;
  E.K.shirt.color.set('#9c6c44'); E.K.shirt.roughness = .58; E.K.trim.color.set('#3a2618');
  const sweater = new THREE.MeshStandardMaterial({ color: '#566f37', roughness: .9 });
  E.body.traverse((o) => { if (!o.isMesh) return; if (o.material !== E.K.shirt && o.material.color?.getHexString() === 'eef0f1') o.material.color.set('#9c6c44'); if (o.geometry.parameters?.width === .078) o.visible = false; if (o.material === E.K.skin && o.geometry.attributes.position.count === 3) o.material = sweater; });

  /* the augmentations, modelled in Blender; until they arrive he is simply himself */
  const dir = (a, e, v = new THREE.Vector3()) => v.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
  const R = (a, e, off = 0) => { const d = dir(a, e); return d.multiplyScalar(skull(d) + off); };
  const glow = (c) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false });
  const MAT = { chrome: new THREE.MeshPhysicalMaterial({ color: '#eef1f4', metalness: .85, roughness: .16, clearcoat: .4, clearcoatRoughness: .2 }), dark: new THREE.MeshPhysicalMaterial({ color: '#1c1f26', metalness: .6, roughness: .35 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#06090d', metalness: .3, roughness: .05, clearcoat: 1 }), leather: new THREE.MeshStandardMaterial({ color: '#8a5a34', roughness: .6 }), core: glow('#5fe3f5'), light: glow('#7feaf7') };
  const aug = new THREE.Group(); E.head.add(aug);
  const add = (geo, m, par = aug) => { const o = new THREE.Mesh(geo, m); par.add(o); return o; };

  // the lens: the iris rings sit on the glass and narrow as you come close
  const EYE = [.36, .03], lens = new THREE.Group(), iris = new THREE.Group(); aug.add(lens);
  { const d = dir(...EYE); lens.position.copy(R(...EYE, .0035)); lens.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d);
    lens.add(iris); iris.position.z = .0108; add(new THREE.TorusGeometry(.0102, .0013, 10, 48), glow('#a6f1ff'), iris); add(new THREE.TorusGeometry(.0052, .0008, 8, 36), glow('#a6f1ff'), iris); }

  /* the temple hatch over the second brain: hinged along its top edge */
  const HATCH = [.74, 1.04, -.02, .25], p1 = R(HATCH[0], HATCH[3], .0092), p2 = R(HATCH[1], HATCH[3], .0092), hinge = p1.clone().add(p2).multiplyScalar(.5), axis = p2.clone().sub(p1).normalize();
  const pivot = new THREE.Group(); pivot.position.copy(hinge); aug.add(pivot);
  const mid = R((HATCH[0] + HATCH[1]) / 2, (HATCH[2] + HATCH[3]) / 2), sign = Math.sign(new THREE.Vector3().crossVectors(axis, mid.clone().sub(hinge)).dot(mid.clone().normalize())) || 1;
  const draco = new DRACOLoader().setDecoderPath(new URL('./vendor/three/addons/libs/draco/gltf/', import.meta.url).href);
  new GLTFLoader().setDRACOLoader(draco).load(new URL('./models/horus.glb', import.meta.url).href, (gl) => {
    const parts = []; gl.scene.traverse((o) => { if (o.isMesh) parts.push(o); });
    for (const o of parts) { const m = MAT[o.material.name] || MAT.chrome, g = o.geometry; o.updateWorldMatrix(true, false); g.applyMatrix4(o.matrixWorld);
      if (o.name.startsWith('head_hatch')) add(g.translate(-hinge.x, -hinge.y, -hinge.z), m, pivot); else add(g, m, o.name.startsWith('body_') ? E.body : aug); }
    paintMats(MAT, 'horus'); draco.dispose();
  });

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
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; size.w = w; size.h = h; renderer.setSize(w, h, false); if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); }
    const asp = w / h, tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), d = Math.max(.33 / tan, .29 / (tan * asp));
    camera.aspect = asp; camera.position.set(0, .72, d); camera.lookAt(0, .685, 0); camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(canvas); resize();

  const frame = (now) => {
    const dt = Math.min(.05, (now - last) / 1000); last = now; t += dt;
    // where to look: the pointer, or a slow look around when nobody is there
    const hs = headScreen();
    if (still) { look.tx = look.ty = 0; look.near = 0; }
    else if (ptr.live && t - look.at < 4) { const dx = ptr.x - hs.x, dy = ptr.y - hs.y; look.tx = clamp(dx / (innerWidth * .42), -1, 1); look.ty = clamp(dy / (innerHeight * .42), -1, 1); look.near = 1 - ss(.12, .75, Math.hypot(dx, dy) / (Math.min(innerWidth, innerHeight) * .5)); }
    else { look.tx = Math.sin(t * .23) * .55 + Math.sin(t * .61) * .12; look.ty = Math.sin(t * .17 + 1) * .3; look.near *= .97; }
    if (hatchTo === 1 && t > blinkUntil + .3) { look.tx = -.6; look.ty = .12; }   // turn, so the open temple hatch faces you
    const k = 1 - Math.exp(-dt * 3.2); look.x += (look.tx - look.x) * k; look.y += (look.ty - look.y) * k;
    s.hy = look.x * .61; s.hx = look.y * .35; s.hz = -look.x * .04; s.twist = look.x * .08;
    const ke = 1 - Math.exp(-dt * 7); s.lx += (clamp(look.tx * 1.6, -1, 1) - s.lx) * ke; s.ly += (clamp(-look.ty * 1.6, -1, 1) - s.ly) * ke;
    s.open = t < blinkUntil ? 0 : 1;
    E.apply(s, still ? 0 : t, dt);
    // lens: narrows as you come close, snaps on a click
    kick = Math.max(0, kick - dt * 1.6); iris.scale.setScalar(1 - .38 * look.near - .35 * Math.sin(Math.min(1, kick) * Math.PI));
    iris.rotation.z += dt * (.4 + look.near);
    // the hatch, and the card for this part sliding out
    if (t > hatchUntil) hatchTo = 0; hatch += (hatchTo - hatch) * (still ? 1 : 1 - Math.exp(-dt * 5));
    pivot.quaternion.setFromAxisAngle(axis, sign * hatch * 1.05);
    MAT.core.color.set('#5fe3f5').multiplyScalar(.55 + .9 * hatch);
    if (hatch < .02 && hatchTo === 0) PARTS.forEach((q) => q.li.classList.remove('on'));
    if (composer) composer.render(); else renderer.render(scene, camera);
    if (running) requestAnimationFrame(frame);
  };
  const go = (on) => { if (on === running) return; running = on; if (on) { last = performance.now(); requestAnimationFrame(frame); } };
  new IntersectionObserver(([e]) => go(e.isIntersecting && !document.hidden)).observe(stage);
  document.addEventListener('visibilitychange', () => go(!document.hidden));
  requestAnimationFrame(frame);

}
