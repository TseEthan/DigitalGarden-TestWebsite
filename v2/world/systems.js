// Systems, rough draft 2: one person, two systems. Technology orbits on the outside; the human is at the centre. HORUS is a small companion.
// Nothing scrolls: you click a layer to go into it. Words come from systems.html. The backdrop is one breathing glow over a sea of light (systems-sea.js); no credits were spent.
import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { makeSea } from './systems-sea.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { USES } from './systems-tools.js';
import { AGENTS, burst, hide, snapshot, together, isApart } from './systems-horus.js';
import { askHorus } from './ask-horus.js';
import * as brain from './horus-brain.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], body = document.body;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, clamp = T.MathUtils.clamp, mix = T.MathUtils.lerp;

/* ---------- words ---------- */
const src = new DOMParser().parseFromString(await (await fetch('./systems-text.html')).text(), 'text/html');
const intro = $('#o1 p', src).textContent.trim(); let [, techLine, humanLine] = intro.match(/halves:\s*(.+?),?\s+and\s+(.+?)\.?$/) || [, 'the software I run on', 'the habits no software can run for me'];
techLine = techLine.replace(/^the /i, 'some ');   // the owner's wording: "Some software I run on"
const cap = s => s[0].toUpperCase() + s.slice(1) + '.';
const TOOLS = $$('#o2 .tools li', src).map(x => x.textContent), TOPICS = $$('#o5 .group', src).map(g => ({ name: g.dataset.group, q: $$('details', g).map(d => d.innerHTML) }));
const FAMILY = { 'Ask and think': ['Claude', 'Gemini', 'Perplexity', 'ChatGPT', 'Grok'], 'Capture': ['Notion', 'NotebookLM', 'WisprFlow', 'Granola AI'], 'Plan and coordinate': ['Focus To-Do', 'Calendly', 'Slack', 'Airtable'] };   // my grouping, for the owner to correct
const family = t => Object.keys(FAMILY).find(k => FAMILY[k].includes(t)) || 'Everyday', ORDER = ['Capture', 'Plan and coordinate', 'Everyday', 'Ask and think']   /* the row of five sits lowest, clear of the menu */;
const tools = ORDER.flatMap(f => TOOLS.filter(t => family(t) === f)), rows = ORDER.map(f => tools.filter(t => family(t) === f));
$('#toTech span').textContent = cap(techLine); $('#toHuman span').textContent = cap(humanLine);
const hp = $$('#o4 p', src).map(p => p.innerHTML), essay = $$('#o6 p', src)[1].innerHTML, WHY = $('#o7', src);

/* ---------- where you are: home, technology(/tool), human(/topic), horus. It lives in the address, so Back works ---------- */
const panel = $('#panel'), toolBox = $('#tool'); let view = 'home', topic = -1, sel = -1, sub = '', ag = -1;   // sub: which part of HORUS (dashboard, team or why); ag: which agent
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const read = () => { const [v, x] = location.hash.slice(1).split('/'); view = ['technology', 'human', 'horus'].includes(v) ? v : 'home'; topic = view === 'human' && x ? TOPICS.findIndex(t => slug(t.name) === x) : -1; sel = view === 'technology' && x ? tools.findIndex(t => slug(t) === x) : -1; ag = view === 'horus' && x ? AGENTS.findIndex(a => slug(a[0]) === x) : -1; const was = sub; sub = view !== 'horus' ? '' : ag >= 0 ? 'team' : x === 'dashboard' || x === 'team' || x === 'why' ? x : ''; draw(); ask.show(view === 'horus'); if (sub === 'dashboard') { if (was !== sub) open(); } else hide(); };
let birdAt = null; const open = () => burst(birdAt && birdAt(), calm).then(said);
const go = (v, x) => { const h = v === 'home' ? '' : '#' + v + (x ? '/' + slug(x) : ''); if (h === location.hash) return; history.pushState(null, '', location.pathname + location.search + h); read(); };
addEventListener('popstate', read);
function draw() {
  body.dataset.view = view; body.dataset.sub = sub; $$('#dock button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === view));
  panel.innerHTML = view === 'technology' ? `<h2>Technology</h2><p>${cap(techLine)}</p>`
    : sub === 'dashboard' ? ''
    : sub === 'team' ? `<div class="top"><h2>The agents</h2><p>Eight helpers, one job each. The final call stays with me.</p></div><div class="acts"><button class="alt" data-h="dashboard">Back to dashboard</button></div>`
    : sub === 'why' ? `<button class="alt back" data-h="">Back to HORUS</button><h2>Why I built it</h2><p class="mani">${$('blockquote', WHY).innerHTML}</p><p class="cite">${$('.cite', WHY).innerHTML}</p><div class="topics"><section>${$$('details', WHY).map(d => `<details name="q">${d.innerHTML}</details>`).join('')}</section></div>`
    : view === 'horus' ? `<h2>HORUS</h2><p class="stands">Habits, Objectives, Routines, Utilization, Synthesis</p><p class="lead">${$('#o3 blockquote', src).textContent}</p><p>${hp[0].replace(/:$/, '.')}</p><p>${hp[2]}</p><button class="go" data-h="dashboard">Open HORUS</button><button class="alt why" data-h="why">Why I built it</button><p>${essay}</p>`
    : view !== 'human' ? '' : `<h2>Human</h2><p>${cap(humanLine)}</p><div class="topics">${TOPICS.map((t, i) => `<section data-t="${i}"><h3>${t.name}</h3>${t.q.map(q => `<details name="q">${q}</details>`).join('')}</section>`).join('')}</div>`;
  panel.scrollTop = 0;
  $$('#flock .tag').forEach((b, i) => b.setAttribute('aria-pressed', i === ag));
  toolBox.hidden = sel < 0 && ag < 0; $('ul', toolBox).innerHTML = ''; $('[data-step="-1"]', toolBox).ariaLabel = ag >= 0 ? 'Previous agent' : 'Previous tool'; $('[data-step="1"]', toolBox).ariaLabel = ag >= 0 ? 'Next agent' : 'Next tool'; if (ag >= 0) { $('b', toolBox).textContent = AGENTS[ag][0]; $('p', toolBox).textContent = AGENTS[ag][1]; }
  if (sel >= 0) { $('b', toolBox).innerHTML = `<span class="sr">${tools[sel]}, </span>${sel + 1} of ${tools.length}`; const [line, ...uses] = USES[tools[sel]] || ['']; $('p', toolBox).textContent = line; $('ul', toolBox).innerHTML = uses.map(u => `<li>${u}</li>`).join(''); } }
panel.onclick = e => { const h = e.target.closest('[data-h]'); if (h) return go('horus', h.dataset.h); if (e.target.closest('[data-again]')) return burst(null, calm); };
// one answer open at a time; bring it into view if it opens below the fold
panel.addEventListener('toggle', e => { if (e.target.open) e.target.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' }); }, true);
const ask = askHorus({ app: 'horus', context: snapshot, note: 'Sample data', brain, hello: 'Hi, I’m HORUS. Ask me how I work, how to use AI without losing your own thinking, or what’s on today.', chips: [brain.flow.OPENER, 'What is HORUS?', 'How do you use AI without getting lazier?'] });
let told = false; const said = () => { if (!told && sub === 'dashboard') { told = true; ask.pulse('Want help with that outline?', 3500); } };
$('#dash').addEventListener('click', () => ask.hush());
$('#toTech').onclick = () => go('technology'); $('#toHuman').onclick = () => go('human'); $('#bird').onclick = () => go('horus', 'dashboard');
$('#dock').onclick = e => e.target.dataset.v && go(e.target.dataset.v);
const step = n => ag >= 0 ? go('horus', AGENTS[(ag + n + 8) % 8][0]) : go('technology', tools[(sel + n + tools.length) % tools.length]);
toolBox.onclick = e => { const b = e.target.closest('button'); if (!b) return; b.dataset.step ? step(+b.dataset.step) : ag >= 0 ? go('horus', 'team') : go('technology'); };
addEventListener('keydown', e => { if (e.key === 'Escape') ask.isOpen() ? ask.close() : isApart() ? together() : sel >= 0 ? go('technology') : topic >= 0 ? go('human') : ag >= 0 ? go('horus', 'team') : sub === 'team' ? go('horus', 'dashboard') : sub ? go('horus') : go('home'); if ((sel >= 0 || ag >= 0) && !e.metaKey && !e.altKey) { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); } });
$('#flock').innerHTML = AGENTS.map((a, i) => `<button class="tag" data-i="${i}">${a[0]}</button>`).join(''); $('#flock').onclick = e => { const b = e.target.closest('.tag'); if (b) go('horus', AGENTS[b.dataset.i][0]); };
if (matchMedia('(pointer: coarse)').matches) $('#hint').textContent = 'Drag to spin the screens. Tap one, or tap me.';
read();

/* ---------- layer 1, farthest: the filmed sky ---------- */
const ren = new T.WebGLRenderer({ canvas: $('#hall'), antialias: true, powerPreference: 'high-performance' });   // if there is no 3D, everything above still works
ren.toneMapping = T.ACESFilmicToneMapping; ren.shadowMap.enabled = true; ren.shadowMap.type = T.PCFShadowMap;
const scene = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, .1, 80);
// one background, "The breath": a glow that slowly swells and fades. One palette: ink, warm white, one gold
const PL = { sky: 1, key: '#fff1e2', cool: '#c6cede', warm: '#f3bf72', amb: .6 };
const skyM = new T.MeshBasicMaterial({ depthWrite: false }), sky = new T.Mesh(new T.PlaneGeometry(16, 9), skyM); sky.renderOrder = -5;
 scene.add(sky);
const GU = { uFrost: { value: null }, uSky: { value: new T.Vector3(0, 0, 1) }, uCool: { value: new T.Color() }, uWarm: { value: new T.Color() } };   // frosted glass sees a blurred copy of the place behind it
{ const map = await new T.TextureLoader().loadAsync('./media/systems/bg-breath.jpg'); map.colorSpace = T.SRGBColorSpace;
  const a = document.createElement('canvas'), b = document.createElement('canvas'), x = b.getContext('2d'); a.width = 26; a.height = 15; a.getContext('2d').drawImage(map.image, 0, 0, 26, 15); b.width = 208; b.height = 120; x.imageSmoothingQuality = 'high'; for (const d of [-6, -2, 2, 6]) { x.globalAlpha = d === -6 ? 1 : .4; x.drawImage(a, d, d / 2, 208, 120); } const frost = new T.CanvasTexture(b); frost.colorSpace = T.SRGBColorSpace;
  skyM.map = map; GU.uFrost.value = frost; GU.uCool.value.set(PL.cool); GU.uWarm.value.set(PL.warm); }

const room = new RoomEnvironment(), pm = new T.PMREMGenerator(ren); scene.environment = pm.fromScene(room, .04).texture; scene.environmentIntensity = .3; pm.dispose();
const key = new T.DirectionalLight('#ffe3c2', 2.6), rimW = new T.DirectionalLight('#ffa65c', 4.2), rimC = new T.DirectionalLight('#7fb2ff', 3.2); key.position.set(-2, 3.4, 4.2); rimW.position.set(2.2, 2.6, -3.4); rimC.position.set(-3, 2, -2.6); const amb = new T.HemisphereLight('#dfe8ff', '#6a5a40', .5);
key.castShadow = true; key.shadow.mapSize.set(1024, 1024); ren.shadowMap.autoUpdate = false; key.shadow.radius = 5; key.shadow.normalBias = .004; key.shadow.bias = -.0002; Object.assign(key.shadow.camera, { left: -3.4, right: 3.4, top: 2.6, bottom: -1.6, near: 1, far: 11 }); scene.add(key, rimW, rimC, amb);

/* ---------- the ground: a small stage, and a sheen that mirrors him and the glass ---------- */
const stone = new T.MeshStandardMaterial({ color: '#0c101c', roughness: .6, metalness: .1 }), brass = new T.MeshStandardMaterial({ color: '#c8964e', roughness: .3, metalness: 1, emissive: '#5a3410', emissiveIntensity: .7 });
{ const d = new T.Mesh(new T.CylinderGeometry(.72, .72, .06, 96), stone), e = new T.Mesh(new T.TorusGeometry(.72, .007, 8, 128), brass); d.position.y = -.03; d.receiveShadow = true; e.rotation.x = Math.PI / 2; scene.add(d, e); }
// the ground is water: a sea of light he stands above
const sea = makeSea(ren, matchMedia('(pointer: coarse)').matches || innerWidth < 820); scene.add(sea.mesh);
/* ---------- layer 2: Technology, 17 floating screens ---------- */
await Promise.all(['500 30px "Hanken Grotesk"', '700 60px "Hanken Grotesk"'].map(f => document.fonts.load(f)));
// the slab: real thickness, a round polished rim, and the gentle bend of the wall it belongs to
const HX = .5, HY = .3, HZ = .034, bend = x => x * x * .22, slab = new T.BoxGeometry(1, .6, 2, 44, 26, 10); { const q = slab.attributes.position, RR = .05, B = .03; for (let i = 0; i < q.count; i++) { let x = q.getX(i), y = q.getY(i); const z = Math.sin(q.getZ(i) * Math.PI / 2); const ax = Math.abs(x) - HX + RR, ay = Math.abs(y) - HY + RR;
    if (ax > 0 && ay > 0) { const f = Math.max(ax, ay) / Math.hypot(ax, ay); x = Math.sign(x) * (HX - RR + ax * f); y = Math.sign(y) * (HY - RR + ay * f); } const ins = B * (1 - Math.sqrt(Math.max(0, 1 - z * z))); x *= 1 - ins / HX; y *= 1 - ins / HY; q.setXYZ(i, x, y, z * HZ + bend(x)); } slab.computeVertexNormals(); }
const studio = (() => { const s = new T.Scene(); s.background = new T.Color('#1a2030'); const lamp = (w, h, x, y, z, c, k) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); }; lamp(9, 1.6, 0, 7, 3, '#ffffff', 9); lamp(1.2, 8, -7, 1, 3, '#cfe0ff', 6); lamp(1.2, 8, 7, 1, 3, '#ffe2c0', 6); lamp(14, 5, 0, -7, 0, '#404858', 1); const g = new T.PMREMGenerator(ren), e = g.fromScene(s, .02).texture; g.dispose(); return e; })();
function glass(f) { const m = new T.MeshPhysicalMaterial({ color: '#0b0f1a', roughness: .3, clearcoat: 1, clearcoatRoughness: .1, envMap: studio, envMapIntensity: .9, transparent: true }), U = m.userData.u = { uB: { value: 1 }, uHot: { value: 0 } };
  m.customProgramCacheKey = () => 'glass'; m.onBeforeCompile = sh => { Object.assign(sh.uniforms, U, GU);
    sh.vertexShader = 'varying vec3 vGW; varying vec2 vGL;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vGW = (modelMatrix * vec4(transformed, 1.)).xyz; vGL = position.xy;');
    sh.fragmentShader = 'uniform sampler2D uFrost; uniform vec3 uSky, uCool, uWarm; uniform float uB, uHot; varying vec3 vGW; varying vec2 vGL;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `{ vec3 uHue = mix(uCool, uWarm, uHot); vec3 p = cameraPosition + (vGW - cameraPosition) * ((-16. - cameraPosition.z) / (vGW.z - cameraPosition.z)); vec2 suv = (p.xy - uSky.xy) / (vec2(16., 9.) * uSky.z) + .5 - normal.xy * .05; vec3 fr = texture2D(uFrost, clamp(suv, .01, .99)).rgb;
      float g = smoothstep(-.55, .55, vGL.x * .8 + vGL.y * .55), rim = pow(clamp(1. - abs(dot(normal, normalize(vViewPosition))), 0., 1.), 2.5); fr = mix(vec3(dot(fr, vec3(.3, .59, .11))), fr, 1.1);
      totalEmissiveRadiance += (fr * mix(.22, .6, g) + uCool * mix(.02, .2, g * g) + uHue * rim * (.7 + uHot) + vec3(1.) * rim * .2) * uB * (1. + uHot * .3); }`); }; return m; }
function ink(name) { const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 1024; c.height = 614; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.shadowColor = 'rgba(2,5,16,.6)'; x.shadowBlur = 16; x.shadowOffsetY = 7; let px = 164; do x.font = `700 ${px -= 4}px "Hanken Grotesk"`; while (x.measureText(name).width > 890); x.fillText(name, 58, 500);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; }
const sheet = new T.PlaneGeometry(1, .6, 14, 1); { const q = sheet.attributes.position; for (let i = 0; i < q.count; i++) q.setZ(i, bend(q.getX(i)) + HZ + .012); }
// each family has its own small moving object, floating off the glass: thinking rings, a voice, a planner, and everyday beads
const O3 = new T.Object3D(), KIT = {
  'Ask and think': { n: 5, g: new T.TorusGeometry(1, .085, 10, 64), c: j => j / 5 * .7, pose: (j, s) => { if (j === 4) { O3.scale.setScalar(.024); O3.rotation.set(s, s, 0); return; } O3.scale.setScalar(.05 + j * .024); O3.rotation.set(.75 + Math.sin(s * .5 + j * .9) * .4, Math.cos(s * .4 + j * .8) * .6, 0); } },
  'Capture': { n: 11, g: new T.CapsuleGeometry(.5, 1, 6, 12), c: j => .25 + .5 * Math.abs(Math.sin(j * 1.7)), pose: (j, s) => { const h = .03 + .075 * Math.abs(Math.sin(j * 1.7 + .6)) * (.65 + .35 * Math.sin(s * 2.2 + j * .8)); O3.position.x = (j - 5) * .027; O3.scale.set(.0145, h, .0145); } },
  'Plan and coordinate': { n: 12, g: new RoundedBoxGeometry(1, 1, 1, 3, .16), c: j => [1, 6, 11].includes(j) ? .85 : .12, pose: (j, s) => { const up = [1, 6, 11].includes(j); O3.position.set((j % 4 - 1.5) * .068, (1 - (j / 4 | 0)) * .068, up ? .03 + Math.sin(s * 1.3 + j) * .01 : 0); O3.scale.set(.056, .056, .022); } },
  'Everyday': { n: 3, g: new T.SphereGeometry(1, 32, 20), c: j => .15 + j * .28, pose: (j, s) => { const a = s * .45 + j * 2.1; O3.position.set(Math.cos(a) * .072, Math.sin(a) * .05, Math.sin(a * 1.3) * .02 + .02); O3.scale.setScalar(.062 - j * .01); } } };
function charm(f) { const K = KIT[f], m = new T.InstancedMesh(K.g, new T.MeshPhysicalMaterial({ roughness: .2, clearcoat: 1, clearcoatRoughness: .08, envMap: studio, envMapIntensity: .8, transparent: true }), K.n); for (let j = 0; j < K.n; j++) m.setColorAt(j, new T.Color().setScalar(.45 + .55 * K.c(j))); m.position.set(.27, .075, bend(.27) + HZ + .07); m.scale.setScalar(1.18); m.castShadow = true; m.frustumCulled = false; m.userData.K = K; return m; }
const pose = (m, s) => { for (let j = 0; j < m.userData.K.n; j++) { O3.position.set(0, 0, 0); O3.rotation.set(0, 0, 0); m.userData.K.pose(j, s); O3.updateMatrix(); m.setMatrixAt(j, O3.matrix); } m.instanceMatrix.needsUpdate = true; };
const screens = tools.map((t, i) => { const f = family(t), m = new T.Mesh(slab, glass(f)), txt = new T.Mesh(sheet, new T.MeshBasicMaterial({ map: ink(t), transparent: true, depthWrite: false })), ch = charm(f); m.receiveShadow = true; txt.renderOrder = 1; m.add(txt, ch); pose(ch, i);
  m.userData = { i, f, hot: 0, b: 1, tx: 0, ty: 0, p: new T.Vector3(0, 1, -3), v: new T.Vector3(), txt, ch }; m.position.copy(m.userData.p); m.scale.setScalar(.01); scene.add(m); return m; });
let tall = false; const V = new T.Vector3();
// the curved wall: three rings wrap round behind him. A screen that leaves one side comes back on the other, so all 17 are always there. Drag a ring to spin it.
const spin = [0, .26, .1], push = [0, 0, 0], tier = i => Math.floor(i / 6), PI = Math.PI;
function ring(i, u) { const n = tier(i), per = n < 2 ? 6 : 5; let a = (i % 6) / per * PI + spin[n]; a = ((a % PI) + PI) % PI - PI / 2; const Rr = (tall ? 1.95 : 3.7) - u.hot * .25;
  u.a = a; u.p.set(Math.sin(a) * Rr, tall ? 1.98 - n * .62 : 1.93 - n * .75, -Math.cos(a) * Rr); return clamp((PI / 2 - Math.abs(a)) / .16, 0, 1); }
function wall(i) { let r = 0, k = i; while (k >= rows[r].length) k -= rows[r++].length;
  if (tall) return [(i % 3 - 1) * 1.02 + (i > 14 ? .51 : 0), 5.2 - Math.floor(i / 3) * .6, 0, .94];   // phones: a tidy shelf above his head
  const xs = rows[r].length === 5 ? [-1.92, -1, 1, 1.92, 2.84] : [-1.92, -1, 1, 1.92]; return [xs[k], 2.0 - r * .57, -.1 + (Math.abs(xs[k]) - 1) * .22, .86]; }

/* ---------- layer 3, the centre: him, and five warm points ---------- */
const human = new T.Group(); scene.add(human); let R = null; const place = new T.Object3D(); place.rotation.y = Math.PI; const bones = {};
const hitMe = new T.Mesh(new T.CylinderGeometry(.34, .34, 1.9, 8), new T.MeshBasicMaterial()); hitMe.position.y = .95; hitMe.visible = false; scene.add(hitMe);
// he is shown only once he is fully painted, then fades in over .7 s. Both versions of each material (see-through for the fade, solid after it) are prepared first, so neither moment stutters
async function arrive(h) { const ms = new Set(); h.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) ms.add(m); }); const own = [...ms].map(m => [m, m.transparent, m.opacity]), warm = () => ren.compileAsync(h, cam, scene).catch(() => {}); await warm();
  if (calm) { h.visible = true; return; }
  for (const [m] of own) { m.transparent = true; m.opacity = 0; m.needsUpdate = true; } await warm(); h.visible = true; const t0 = performance.now();
  await new Promise(done => { const step = n => { const u = Math.min(1, Math.max(0, (n - t0) / 700)), e = u * u * (3 - 2 * u); for (const [m, , o] of own) m.opacity = o * e; if (u < 1) requestAnimationFrame(step); else done(); }; requestAnimationFrame(step); });
  for (const [m, tr, o] of own) { m.transparent = tr; m.opacity = o; m.needsUpdate = true; } }
import('./rowan.js').then(async m => { const him = await m.loadRowan(scene, { ready: ren }); R = him; scene.traverse(o => { if (o.isSkinnedMesh) { o.castShadow = o.name !== 'TripoHair'; o.receiveShadow = true; for (const m of [].concat(o.material)) if (m.emissiveMap) { m.emissiveIntensity = 0; m.color.setRGB(.93, .86, .82); } } }); for (const n of ['head', 'hand_l', 'hand_r', 'calf_l', 'spine_03']) bones[n] = R.holder.getObjectByName(n); for (let i = 0; i < 30; i++) R.update(1 / 60, { speed: 0, stair: null, sit: null, look: 0 }, place); await arrive(him.holder); body.dataset.me = 'ready'; }).catch(e => { console.error('character did not load', e); body.dataset.me = 'missing'; });

/* ---------- the companion: HORUS, small ---------- */
const gold = new T.MeshStandardMaterial({ color: '#b9812f', metalness: 0, roughness: .95, flatShading: true, side: T.DoubleSide, emissive: '#6a3d0c', emissiveIntensity: .3 }), bird = new T.Group();
const trunk = new T.Mesh(new T.LatheGeometry([[0, -7], [1, -5.6], [1.9, -3], [2.2, 0], [1.8, 2.4], [1.15, 3.6], [1.4, 4.6], [1.05, 5.6], [0, 6.1]].map(p => new T.Vector2(...p)), 9), gold); trunk.rotation.x = 1.15;
const shape = (p, t) => { const g = new T.BufferGeometry().setFromPoints(p.map(q => new T.Vector3(...q))); g.setIndex(t); g.computeVertexNormals(); return new T.Mesh(g, gold); };
const wing = s => { const p = [], t = []; for (let i = 0; i <= 7; i++) { const u = i / 7; p.push([s * (1.4 + u * 15), .4 + Math.sin(u * 2.4) * 1.4, 2.4 - u * u * 3], [s * (1.4 + u * 14), .2 + Math.sin(u * 2.4) * 1.1, -4 + u * 1.2 - (i % 2 ? .9 : 0)]); } for (let i = 0; i < 7; i++) t.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); return shape(p, t); }, wl = wing(-1), wr = wing(1);
bird.add(trunk, wl, wr, shape([[-1, -2, -5], [1, -2, -5], [-2.4, -2.6, -10.5], [0, -2.6, -11.4], [2.4, -2.6, -10.5]], [0, 2, 3, 0, 3, 1, 1, 3, 4]), shape([[0, 2.6, 6.4], [.5, 2.2, 5], [-.5, 2.2, 5], [0, 1.2, 6.4]], [0, 1, 3, 0, 3, 2, 0, 2, 1])); scene.add(bird);
const hitBird = new T.Mesh(new T.SphereGeometry(13, 8, 6), new T.MeshBasicMaterial()); hitBird.visible = false; bird.add(hitBird);

// the flock: one falcon becomes eight, one for each agent
const flock = AGENTS.map((a, i) => { const g = bird.clone(), hit = g.children[g.children.length - 1]; hit.material = hitBird.material; hit.userData.agent = i; g.scale.setScalar(.0001); g.visible = false; scene.add(g); return g; }), hits = flock.map(g => g.children[g.children.length - 1]);
const perch = (i, v) => { const j = i % 4, d = i < 4 ? -1 : 1; return tall ? v.set(d * .84, 4.75 - j * .66, .2) : v.set(d * (1.2 + (j % 2) * .98), 2.2 - j * .5, .2 - (j % 2) * .4); };

/* ---------- camera and finish ---------- */
const comp = new EffectComposer(ren, new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: 2 })), bloom = new UnrealBloomPass(new T.Vector2(1, 1), .22, .6, 1.15); comp.addPass(new RenderPass(scene, cam));
// one invalid pixel would be smeared into big dark blocks by the glow, so none may reach it. Checked inside the glow's own first step: a separate full-screen pass cost too much
{ const f = bloom.materialHighPassFilter, a = 'vec4 texel = texture2D( tDiffuse, vUv );'; if (f.fragmentShader.includes(a)) f.fragmentShader = f.fragmentShader.replace(a, a + ' texel = vec4(texel.r >= 0. && texel.r < 1000. ? texel.r : 0., texel.g >= 0. && texel.g < 1000. ? texel.g : 0., texel.b >= 0. && texel.b < 1000. ? texel.b : 0., 1.);'); else console.error('glow guard missing'); }
comp.addPass(bloom); comp.addPass(new OutputPass());
const SHOT = () => tall ? { home: [0, 1.0, 11.2, 0, .82], technology: [0, 3.0, 13.6, 0, 2.92], human: [0, 1.1, 9.4, 0, .14], horus: [.1, 1.5, 6.4, .1, .62], why: [.1, 1.5, 6.4, .1, .62], dashboard: [.1, 1.5, 6.4, .1, .62], team: [0, 3.0, 13.6, 0, 2.92] } : { home: [0, 1.6, 8.3, 0, 1.54], technology: [.42, 1.3, 8, .42, 1.14], human: [-.78, 1.2, 5.3, -.78, .98], horus: [-.5, 1.6, 4.2, -.5, 1.42], why: [-.62, 1.6, 4.4, -.62, 1.42], dashboard: innerHeight < 760 ? [-2.75, 2, 9, -2.75, 1.8] : [-2.75, 1.6, 9, -2.75, 1.34]   /* short windows: keep him below the menu */, team: [0, 1.6, 8.3, 0, 1.3] };
let shot = SHOT(); const c0 = [...shot[sub || view]], mouse = { x: 0, y: 0, on: false }, sway = { x: 0, y: 0 };
// sharpness gives way before smoothness does: if frames run late for about a second, draw slightly fewer pixels (never fewer than one per point)
let sharp = 1.5, late = 0, count = 0, beat = 0;
function pace(ms) { if (document.hidden || ms > 250) { late = count = 0; return; } count++; if (ms > 19) late++; if (count < 60) return; if (late > 24 && Math.min(devicePixelRatio, sharp) > 1) { sharp = Math.max(1, Math.min(devicePixelRatio, sharp) - .25); size(); } late = count = 0; }
function size() { const w = innerWidth, h = innerHeight, p = Math.min(devicePixelRatio, sharp); tall = w / h < .85; shot = SHOT(); ren.setPixelRatio(p); ren.setSize(w, h, false); comp.setPixelRatio(p); comp.setSize(w, h); bloom.setSize(w * p / 2, h * p / 2); cam.aspect = w / h; cam.updateProjectionMatrix();
  const narrow = tall ? 1 : Math.max(1, 1.5 / cam.aspect); for (const k in shot) shot[k][2] *= narrow; }
addEventListener('resize', size); size(); shot[sub || view].forEach((v, i) => c0[i] = v);

/* ---------- pointing and clicking the 3D things ---------- */
const ray = new T.Raycaster(); const P2 = new T.Vector2(); let hot = null, hitAt = null;
function pick(x, y) { P2.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2); ray.setFromCamera(P2, cam); const L = [hitMe, hitBird, ...screens]; hitAt = null; const h = ray.intersectObjects(view === 'technology' ? [...screens, hitBird, hitMe] : sub === 'team' ? [...hits, hitBird, hitMe] : view === 'human' || view === 'horus' ? [hitBird] : L, false).find(q => q.object === hitMe || q.object === hitBird || q.object.userData.agent !== undefined || q.object.visible); if (h) hitAt = h.point; return h ? h.object : null; }
addEventListener('pointermove', e => { mouse.x = e.clientX / innerWidth * 2 - 1; mouse.y = 1 - e.clientY / innerHeight * 2; mouse.on = e.pointerType !== 'touch' && e.target === ren.domElement; mouse.px = e.clientX; mouse.py = e.clientY; }, { passive: true });
let drag = null, moved = 0; ren.domElement.addEventListener('pointerdown', e => { moved = 0; if (view !== 'home') return; const o = pick(e.clientX, e.clientY), n = o && o.userData.i !== undefined ? [tier(o.userData.i)] : [0, 1, 2]; drag = { x: e.clientX, n, t: performance.now() }; ren.domElement.setPointerCapture(e.pointerId); });
ren.domElement.addEventListener('pointermove', e => { if (!drag) return; const dx = e.clientX - drag.x, w = performance.now(), da = dx / innerWidth * (tall ? 1.7 : 2.3); moved += Math.abs(dx); drag.n.forEach(n => { spin[n] += da; push[n] = clamp(da / Math.max(.008, (w - drag.t) / 1000), -3, 3); }); drag.x = e.clientX; drag.t = w; });
for (const q of ['pointerup', 'pointercancel']) ren.domElement.addEventListener(q, () => { drag = null; });
ren.domElement.addEventListener('click', e => { if (moved > 7) return; const o = pick(e.clientX, e.clientY); if (o === hitBird) go('horus', 'dashboard'); else if (o && o.userData.agent !== undefined) go('horus', AGENTS[o.userData.agent][0]); else if (o === hitMe) go('human'); else if (o) go('technology', o.userData.i === sel ? '' : tools[o.userData.i]); else if (sel >= 0) go('technology'); });
let want = null; for (const [id, v] of [['#toTech', 'technology'], ['#toHuman', 'human']]) { const b = $(id); b.onpointerenter = b.onfocus = () => want = v; b.onpointerleave = b.onblur = () => want = null; }

// critically damped: starts soft, lands soft, never overshoots, and feels the same at any frame rate
function glide(cur, vel, to, time, dt) { const w = 2 / time, x = w * dt, e = 1 / (1 + x + .48 * x * x + .235 * x * x * x); for (const a of ['x', 'y', 'z']) { const d = cur[a] - to[a], q = (vel[a] + w * d) * dt; vel[a] = (vel[a] - w * q) * e; cur[a] = to[a] + (d + q) * e; } }
const lamp = new T.PointLight('#ffffff', 0, 3.2, 1.6); scene.add(lamp); const WHITE = new T.Color('#fff'), TILT = new T.Quaternion(), hueC = new T.Color(), camP = new T.Vector3(c0[0], c0[1], c0[2]), camV = new T.Vector3(), camL = new T.Vector3(c0[3], c0[4], 0), camLV = new T.Vector3(), W = new T.Vector3();
const GP = new T.Plane(new T.Vector3(0, 1, 0), .06), TQ = new T.Quaternion(), UP = new T.Vector3(0, 1, 0); let last = performance.now(), t = 0; const A = new T.Vector3(), B = new T.Vector3(), headQ = new T.Quaternion(), E = new T.Euler(), HQ = new T.Quaternion(); let turned = false, hx = 0, hy = 0;
const put = (el, v, side = 0) => { A.copy(v).project(cam); const x = (A.x + 1) / 2 * innerWidth, y = (1 - A.y) / 2 * innerHeight; el.style.transform = `translate(${x}px,${y}px) translate(${side < 0 ? 'calc(-100% + 1.1rem)' : side > 0 ? '-1.1rem' : '-50%'},-50%)`; };
const inTech = () => view === 'technology';
let dim = 1; const hand = { x: 0, y: 0, on: false }; addEventListener('pointermove', e => { hand.x = e.clientX / innerWidth * 2 - 1; hand.y = 1 - e.clientY / innerHeight * 2; hand.on = true; }, { passive: true }); document.documentElement.addEventListener('pointerleave', () => { hand.on = false; }); addEventListener('pointerup', e => { if (e.pointerType === 'touch') hand.on = false; });
function frame(now) { const dt = Math.min(.05, (now - last) / 1000), k = calm ? 1 : 1 - Math.exp(-dt * 3.6); pace(now - last); last = now; if (!(beat++ % 4)) ren.shadowMap.needsUpdate = true; if (!calm) t += dt;
  hot = mouse.on ? pick(mouse.px, mouse.py) : null; ren.domElement.style.cursor = drag && moved > 7 ? 'grabbing' : hot ? 'pointer' : view === 'home' ? 'grab' : '';
  const aim = view === 'home' ? (want || (hot === hitMe ? 'human' : hot && hot !== hitBird ? 'technology' : null)) : null; $('#toTech').classList.toggle('on', aim === 'technology'); $('#toHuman').classList.toggle('on', aim === 'human');
  const S = shot[sub || view]; if (calm) { camP.set(S[0], S[1], S[2]); camL.set(S[3], S[4], 0); } else { const ct = inTech() ? .4 : .55; glide(camP, camV, W.set(S[0], S[1], S[2]), ct, dt); glide(camL, camLV, W.set(S[3], S[4], 0), ct * .9, dt); } c0[0] = camP.x; c0[1] = camP.y; c0[2] = camP.z; c0[3] = camL.x; c0[4] = camL.y; const ks = 1 - Math.exp(-dt * 2.4), kh = 1 - Math.exp(-dt * 9); sway.x = mix(sway.x, calm || tall ? 0 : mouse.x, ks); sway.y = mix(sway.y, calm || tall ? 0 : mouse.y, ks);
  cam.position.set(c0[0] + sway.x * .28, c0[1] + sway.y * .12, c0[2]); cam.lookAt(c0[3], c0[4], 0);
  // the sky always fills the frame, and slides a little less than everything else
  const D = 16, hh = 2 * Math.tan(cam.fov * Math.PI / 360) * (c0[2] + D), sc = Math.max(hh / 9, hh * cam.aspect / 16) * 1.16; const far2 = (c0[2] + D) / c0[2]; sky.scale.setScalar(sc); sky.position.set(c0[0] + clamp(-c0[0] * far2, -.05 * hh * cam.aspect, .05 * hh * cam.aspect) + sway.x * .5, c0[1] + (c0[4] - c0[1]) * far2 + hh * .04, -D); GU.uSky.value.set(sky.position.x, sky.position.y, sc); const breath = calm ? 1 : 1 + Math.sin(t * .7) * .16; dim = mix(dim, view === 'home' ? 1 : inTech() ? .72 : .5, k); skyM.color.setScalar(dim * breath * PL.sky);

  // Technology
  const inT = view === 'technology', settled = Math.abs(camP.z - S[2]) < .55 && Math.abs(camP.x - S[0]) < .3;   // the cards wait for the camera, so they never cross the menu
  for (let n = 0; n < 3; n++) { push[n] *= Math.exp(-dt * 2.4); if (!drag) spin[n] += push[n] * dt; if (!calm && !drag && !hot) spin[n] += dt * (n % 2 ? -.022 : .022); }
  screens.forEach((m, i) => { const u = m.userData, far = view === 'human' || view === 'horus'; let s, o = 1, b = 1, snap = false; u.hot = mix(u.hot, hot === m ? 1 : 0, kh); if (hot === m && hitAt && !calm) { W.copy(hitAt); m.worldToLocal(W); u.tx = mix(u.tx, -W.y * .5, kh); u.ty = mix(u.ty, W.x * .42, kh); } else { u.tx = mix(u.tx, 0, ks); u.ty = mix(u.ty, 0, ks); }
    if (inT) { const w = wall(i); u.p.set(w[0], w[1] + Math.sin(t * .8 + i) * .008, w[2] + u.hot * .3); s = w[3] * (1 + u.hot * .05); b = .84 + u.hot * .4; if (sel >= 0) { if (sel === i) { u.p.set(tall ? 0 : 1.55, tall ? 3.75 : 1.24, 1.4); s = tall ? 2.35 : 1.6; b = .8; } else { o = .1; } }
      // coming from Human or HORUS: wait, unseen, in the right place, then fade in. Nothing flies across him
      if (u.gone) { u.gone = false; u.wait = calm ? 0 : .04 + (i % 6) * .035; if (m.material.opacity < .06) { snap = true; m.position.copy(u.p); u.v.set(0, 0, 0); m.scale.setScalar(s); m.material.opacity = 0; } }
      if (u.wait > 0) { if (settled) u.wait -= dt; o = 0; } u.wall = true; }
    else if (far) { u.gone = true; u.wall = false; u.a = undefined; u.p.copy(m.position); u.v.set(0, 0, 0); s = m.scale.x; o = 0; b = u.b; }   // leaving: fade where it hangs
    else { const was = u.a ?? 9, edge = ring(i, u); s = tall ? .94 : 1.33; o = far ? 0 : edge; b = (aim === 'human' ? .3 : aim === 'technology' ? 1 : .78) + u.hot * .25; u.gone = false; if (u.wall) u.wall = false; else if (Math.abs(u.a - was) > 1 || was === 9) { snap = true; m.position.copy(u.p); u.v.set(0, 0, 0); m.material.opacity = 0; } }
    const kk = calm ? 1 : 1 - Math.exp(-dt * (drag ? 18 : 6)); if (calm) m.position.copy(u.p); else glide(m.position, u.v, u.p, drag ? .09 : .34 + (i % 6) * .035, dt); m.scale.setScalar(mix(m.scale.x, s, k)); TQ.setFromAxisAngle(UP, -(u.a || 0)); if (inT) { TQ.setFromAxisAngle(UP, tall ? 0 : sel === i ? -.16 : -u.p.x * .085); TQ.premultiply(cam.quaternion); } TQ.multiply(TILT.setFromEuler(E.set(u.tx, u.ty, 0))); if (!far) m.quaternion.slerp(TQ, snap ? 1 : kk);
    const op = m.material.opacity = mix(m.material.opacity, o, Math.min(1, k * (far ? 5 : 1.4))); m.visible = op > .01; m.material.depthWrite = op > .95;   // a faint card must not cut a hole in the waves
     u.txt.material.opacity = op; u.ch.material.opacity = op; u.b = mix(u.b, b, k * 1.5); u.on = mix(u.on || 0, sel === i ? 1 : u.hot, kh); const U = m.material.userData.u; U.uB.value = u.b; U.uHot.value = u.on; hueC.copy(GU.uCool.value).lerp(GU.uWarm.value, u.on); u.ch.material.color.copy(hueC).lerp(WHITE, .35); u.ch.material.emissive.copy(hueC); u.ch.material.emissiveIntensity = .3 + u.on * .3; u.ch.visible = u.on > .03; u.ch.scale.setScalar(1.18 * u.on); u.txt.material.color.setScalar(Math.min(1.05, .62 + u.b * .45)); u.ch.position.z = bend(.27) + HZ + .07 + u.hot * .05; if (u.ch.visible && !calm) pose(u.ch, t + i * 1.3); });
  // a small lamp follows the pointer, so light slides over the glass; his edge light picks up the colour of the card you are on
  if (hot && hot.userData.f && hitAt) { W.copy(cam.position).sub(hitAt).normalize().multiplyScalar(.5).add(hitAt); lamp.position.lerp(W, kh); } lamp.intensity = mix(lamp.intensity, hot && hot.userData.f ? 1.6 : 0, kh);
  lamp.color.copy(GU.uWarm.value); rimC.color.lerp(GU.uCool.value, ks); key.color.lerp(hueC.set(PL.key), ks); rimW.color.lerp(hueC.set(PL.warm), ks); amb.intensity = mix(amb.intensity, PL.amb, ks);

  // him: breathing, and his eyes follow you a little
  if (R) { if (turned) bones.head.quaternion.copy(headQ); R.update(calm ? 0 : dt, { speed: 0, stair: null, sit: null, look: 0 }, place); hx = mix(hx, calm ? 0 : clamp(mouse.x, -1, 1) * .38, .05); hy = mix(hy, calm ? 0 : -mouse.y * .13, .05); headQ.copy(bones.head.quaternion);
    bones.head.parent.getWorldQuaternion(HQ); const w = new T.Quaternion().setFromEuler(E.set(hy, hx, 0)); bones.head.quaternion.premultiply(HQ).premultiply(w).premultiply(HQ.invert()); turned = true; bones.head.updateMatrixWorld(true); }
  const lit = aim === 'human' || view === 'human' ? 1 : aim === 'technology' || inT ? .45 : .8; rimW.intensity = mix(rimW.intensity, 5.4 * lit, k); key.intensity = mix(key.intensity, sel >= 0 ? .7 : 1.3 + 1.5 * lit, k);
  const team = sub === 'team'; sea.update(dt, cam, hand, dim * breath, calm);

  // HORUS: hovers by his shoulder, comes forward when called
  const near = view === 'horus'; B.set((tall ? .5 : .62) + Math.sin(t * .5) * .04, (tall ? 1.8 : 1.74) + Math.sin(t * .9) * .035, .3); if (near) B.set(tall ? .52 : -.52, 1.74 + Math.sin(t * .9) * .02, .5); if (sub === 'team') B.set(tall ? .42 : .5, 1.85 + Math.sin(t * .9) * .02, .3); if (view === 'human') B.set(tall ? .55 : -.6, 1.78 + Math.sin(t * .9) * .02, .2); if (inT) B.set(tall ? .75 : -.42, tall ? 1.2 : 1.98 + Math.sin(t * .9) * .02, .3);
  bird.position.lerp(B, calm ? 1 : 1 - Math.exp(-dt * 3)); bird.scale.setScalar(mix(bird.scale.x > .5 ? .0135 : bird.scale.x, near && !sub ? .021 : hot === hitBird ? .0165 : inT ? .0095 : .0135, k)); bird.rotation.set(.25, -.55 + Math.sin(t * .4) * .12, Math.sin(t * .7) * .08); const fl = calm ? .15 : Math.sin(t * 5.2) * .34 + .16; wl.rotation.z = -fl; wr.rotation.z = fl;
  flock.forEach((g, i) => { const on = team, home = bird.position; if (on) perch(i, B); else B.copy(home); if (!g.visible && on) g.position.copy(home); B.y += on ? Math.sin(t * .9 + i) * .03 : 0; g.position.lerp(B, calm ? 1 : 1 - Math.exp(-dt * (2 + (i % 4) * .35))); const big = ag === i || hot === hits[i]; g.scale.setScalar(mix(g.scale.x, on ? (big ? .0165 : .0118) : .0001, k)); g.visible = g.scale.x > .0006;
    if (g.visible) { const w = calm ? .15 : Math.sin(t * 5 + i * 1.3) * .34 + .16; g.children[1].rotation.z = -w; g.children[2].rotation.z = w; g.rotation.set(.25, i < 4 ? .6 : -.6, Math.sin(t * .7 + i) * .08); } if (on) { B.copy(g.position); B.y -= tall ? .22 : .19; put($$('#flock .tag')[i], B); } });
  if (view === 'home') { B.copy(bird.position); B.y -= .2; put($('#bird'), B); }
  // behind the open dashboard the scene is only a blurred backdrop: once the camera has settled, redraw it every second frame, so the frosted glass re-blurs half as often
  if (sub !== 'dashboard') deskAt = now; if (now - deskAt < 1800 || beat % 2) comp.render(); }
let deskAt = 0;
birdAt = () => { A.copy(bird.position).project(cam); return [(A.x + 1) / 2 * innerWidth, (1 - A.y) / 2 * innerHeight]; };
ren.setAnimationLoop(frame);
window.__sys = { scene, ren, sea, go, tools, screens, cam, get view() { return view + (topic >= 0 ? '/' + topic : '') + (sel >= 0 ? '/' + sel : '') + (sub ? '/' + sub : '') + (ag >= 0 ? '/' + ag : ''); }, flock, bird, T, spin };
