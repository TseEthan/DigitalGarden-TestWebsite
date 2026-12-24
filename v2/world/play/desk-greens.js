// The microgreens on "How to get unstuck": a small action, visible evidence. Water the tray and watch it come up.
//   E "Water the tray": the view closes in, a little brass can tips, a thin stream falls for a moment with a soft
//     trickle, then a short time-lapse: the sprouts rise from short to full height, staggered, swaying a little, their
//     leaves opening and deepening in colour. One line from the essay, and a panel: Read the essay / Water again / Done.
//   F "Look closer": the same framing, no water.
// The tray (InstancedMesh stems + paired leaves) is built by library.js; this only rewrites its instance matrices and
// colours, from a copy of the originals taken once, so nothing allocates per frame. Growth is kept with the desks
// (state.setDesk('greens', { stage, at })): a first visit finds the tray just sprouted, a returning one finds it grown.
const F = [.3, 1, 1.05, 1.09], CAP = F.length - 1; // height of each stage, as a share of the sprout's full height
const LIFT = .55, POUR = 1.5, BACK = .6, GROW = 5; // seconds
const LINES = ['Most people think they need more confidence. What they really need is more evidence.', // the essay's own words
  'Confidence is manufactured by wins, so learn to appreciate almost any win: big or small.',
  'Just go get the evidence, by doing.'];

export function makeGreens(ctx, { state, sfx, cams, ix, ui, essays }) {
  const { THREE, lit, reduce, scene, camera } = ctx, o = lit.find((x) => x.essay.slug === 'unstuck');
  const stub = { frame() {}, cancel: () => false, refresh() {}, water() {}, look() {}, busy: false, mode: null, debug: null };
  if (!o?.sprouts || !o.g) return stub;
  const [stem, leafs] = o.sprouts, N = stem.count, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const m4 = new THREE.Matrix4(), p = V(), q = new THREE.Quaternion(), s = V(), qs = new THREE.Quaternion(), qy = new THREE.Quaternion(), qz = new THREE.Quaternion(), e = new THREE.Euler(), up = V(0, 1, 0), zA = V(0, 0, 1), top = V(), c = new THREE.Color();
  const PALE = new THREE.Color('#c9d88a');

  /* ---------- the tray as library.js built it: position, lean and full height of each stem; side, turn and colour of each leaf ---------- */
  const SB = new Float32Array(N * 8), LB = new Float32Array(N * 2 * 6), DL = new Float32Array(N), PH = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    stem.getMatrixAt(i, m4); m4.decompose(p, q, s); SB.set([p.x, p.y, p.z, q.x, q.y, q.z, q.w, s.y], i * 8);
    top.set(0, s.y, 0).applyQuaternion(q).add(p);
    for (let k = 0; k < 2; k++) { const j = i * 2 + k; leafs.getMatrixAt(j, m4); const lp = V().setFromMatrixPosition(m4).sub(top); leafs.getColorAt(j, c); LB.set([lp.x, lp.z, Math.atan2(-lp.z, lp.x), c.r, c.g, c.b], j * 6); }
    // who comes up first: a soft wave across the tray plus a little chance, so it reads as growth, not a lift
    DL[i] = Math.min(.42, Math.max(0, (p.x + .25) / .5 * .22 + Math.random() * .2)); PH[i] = Math.random() * 6.283;
  }

  /* ---------- write the tray for a growth value g (stage index, fractional while growing) ---------- */
  const fOf = (g) => { const a = Math.max(0, Math.min(CAP, g)), i = Math.min(CAP - 1, Math.floor(a)), k = a - i; return F[i] + (F[i + 1] - F[i]) * k; };
  // easeOutBack with a small overshoot: a sprout pushes up, then settles
  const pop = (k) => { const b = 1.4, x = k - 1; return 1 + (b + 1) * x * x * x + b * x * x; };
  function pose(g0, g1, T, sway) { // T: 0..1 through the time-lapse (1 = at rest at g1)
    const deep = Math.max(0, Math.min(1, fOf(g1) - 1) / (F[CAP] - 1));
    for (let i = 0; i < N; i++) {
      const b = i * 8, k = Math.max(0, Math.min(1, (T - DL[i]) / .58)), f = fOf(g0) + (fOf(g1) - fOf(g0)) * (T >= 1 ? 1 : pop(k)), h = SB[b + 7] * f;
      const open = Math.max(0, Math.min(1, (f - F[0]) / (1 - F[0]) * 1.1)); // leaves unfold as the stem gets its height
      q.set(SB[b + 3], SB[b + 4], SB[b + 5], SB[b + 6]);
      if (sway > 0) { const a = sway * (1 - k * .6) * .09; e.set(Math.sin(PH[i] + T * 11) * a, 0, Math.cos(PH[i] * 1.3 + T * 9) * a); qs.setFromEuler(e); q.premultiply(qs); }
      p.set(SB[b], SB[b + 1], SB[b + 2]); stem.setMatrixAt(i, m4.compose(p, q, s.set(1, h, 1)));
      top.set(0, h, 0).applyQuaternion(q).add(p);
      for (let n = 0; n < 2; n++) {
        const j = i * 2 + n, l = j * 6, sc = .4 + .6 * open;
        qy.setFromAxisAngle(up, LB[l + 2]); qz.setFromAxisAngle(zA, 1.15 - .8 * open); qy.multiply(qz); // folded up when young, spread when grown
        p.set(top.x + LB[l] * sc, top.y, top.z + LB[l + 1] * sc); leafs.setMatrixAt(j, m4.compose(p, qy, s.set(sc, 1, sc)));
        c.setRGB(LB[l + 3], LB[l + 4], LB[l + 5]).lerp(PALE, (1 - open) * .65).multiplyScalar(1 - .12 * deep); leafs.setColorAt(j, c);
      }
    }
    stem.instanceMatrix.needsUpdate = leafs.instanceMatrix.needsUpdate = true; if (leafs.instanceColor) leafs.instanceColor.needsUpdate = true;
  }
  let stage = Math.max(0, Math.min(CAP, state.desk('greens')?.stage ?? 0));
  pose(stage, stage, 1, 0); stem.computeBoundingSphere(); leafs.computeBoundingSphere();
  stem.boundingSphere.radius *= 1.3; leafs.boundingSphere.radius *= 1.3; // room for the tallest stage and the sway

  /* ---------- a small brass watering can beside the tray, its spout toward it ---------- */
  const brass = new THREE.MeshPhongMaterial({ color: '#b98a42', specular: '#6b5530', shininess: 46, emissive: '#1e1407' }), dark = new THREE.MeshLambertMaterial({ color: '#3d2c18' });
  const can = new THREE.Group(), tilt = new THREE.Group(); can.add(tilt); can.name = 'watering-can';
  const body = new THREE.LatheGeometry([[0, 0], [.047, 0], [.052, .008], [.054, .075], [.049, .1], [.03, .113], [.027, .121], [0, .121]].map(([x, y]) => new THREE.Vector2(x, y)), 22);
  const SP = -.95, tipL = V(.04 + Math.sin(-SP) * .17, .03 + Math.cos(-SP) * .17, 0);
  const part = (geo, m = brass) => { const k = new THREE.Mesh(geo, m); k.castShadow = true; tilt.add(k); return k; };
  part(body); part(new THREE.CircleGeometry(.026, 16).rotateX(-Math.PI / 2).translate(0, .1215, 0), dark);
  part(new THREE.CylinderGeometry(.006, .011, .17, 8).translate(0, .085, 0).rotateZ(SP).translate(.04, .03, 0));
  part(new THREE.CylinderGeometry(.017, .008, .022, 12).rotateZ(SP).translate(tipL.x, tipL.y, 0));
  part(new THREE.TorusGeometry(.042, .006, 6, 18, Math.PI).rotateZ(.12).translate(-.035, .118, 0));
  tipL.addScaledVector(V(Math.sin(-SP), Math.cos(-SP), 0), .012); // the rose's face, where the water leaves
  // at rest: on the desk past the far end of the tray from the book, nudged toward the aisle; its spout points along the desk at the tray
  const tc = o.g.position.clone(), away = Math.sign(tc.z - o.z) || -1, rest = V(tc.x - o.s * .06, .785, tc.z + away * .42);
  can.position.copy(rest); can.rotation.y = away > 0 ? Math.PI / 2 : -Math.PI / 2; scene.add(can);
  const pourAt = V(tc.x - o.s * .06, .785 + .2, tc.z + away * .36); // lifted, the rose over the near end of the tray

  /* ---------- the stream: a pool of droplets, reused ---------- */
  const DN = 120, dpos = new Float32Array(DN * 3), dvel = new Float32Array(DN * 3), dgeo = new THREE.BufferGeometry();
  dgeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3)); for (let i = 0; i < DN; i++) dpos[i * 3 + 1] = -99;
  const drops = new THREE.Points(dgeo, new THREE.PointsMaterial({ color: '#d8ecff', size: .0095, transparent: true, opacity: .85, depthWrite: false }));
  drops.frustumCulled = false; drops.visible = false; scene.add(drops);
  const tipW = V(), dirW = V(), SOIL = .785 + .055; let dNext = 0, dI = 0;
  function stepDrops(dt, emit) {
    tilt.updateWorldMatrix(true, false); tipW.copy(tipL).applyMatrix4(tilt.matrixWorld); dirW.set(Math.sin(-SP), Math.cos(-SP), 0).transformDirection(tilt.matrixWorld);
    let alive = 0;
    for (let i = 0; i < DN; i++) { const b = i * 3; if (dpos[b + 1] < -50) continue;
      dvel[b + 1] -= 9.8 * dt; dpos[b] += dvel[b] * dt; dpos[b + 1] += dvel[b + 1] * dt; dpos[b + 2] += dvel[b + 2] * dt;
      if (dpos[b + 1] < SOIL) dpos[b + 1] = -99; else alive++; }
    if (emit) for (dNext -= dt; dNext < 0; dNext += 1 / 160) { // ~160 drops a second from the rose, a little spread
      const b = (dI = (dI + 1) % DN) * 3; if (dpos[b + 1] > -50) continue;
      dpos[b] = tipW.x + (Math.random() - .5) * .012; dpos[b + 1] = tipW.y; dpos[b + 2] = tipW.z + (Math.random() - .5) * .012;
      dvel[b] = dirW.x * .35 + (Math.random() - .5) * .06; dvel[b + 1] = dirW.y * .35; dvel[b + 2] = dirW.z * .35 + (Math.random() - .5) * .06; alive++; }
    dgeo.attributes.position.needsUpdate = true; drops.visible = alive > 0; return alive;
  }

  /* ---------- the trickle: filtered noise in short grains, placed at the tray; silent unless the room's sound is on ---------- */
  let white = null;
  function trickle(dur) {
    const snd = ctx.snd, a = snd?.ctx; if (!a || !snd.on) return;
    if (!white) { white = a.createBuffer(1, a.sampleRate, a.sampleRate); const d = white.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const pn = a.createPanner(); pn.panningModel = 'HRTF'; pn.distanceModel = 'inverse'; pn.refDistance = .8; pn.rolloffFactor = 1.2;
    if (pn.positionX) { pn.positionX.value = tc.x; pn.positionY.value = SOIL; pn.positionZ.value = tc.z; } else pn.setPosition(tc.x, SOIL, tc.z);
    pn.connect(a.destination); setTimeout(() => pn.disconnect(), (dur + 1) * 1000);
    const t0 = a.currentTime + .02, grain = (t, f, q, d, g) => { const n = a.createBufferSource(), bp = a.createBiquadFilter(), en = a.createGain(); n.buffer = white; bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      en.gain.setValueAtTime(0, t); en.gain.linearRampToValueAtTime(g, t + d * .3); en.gain.exponentialRampToValueAtTime(.0001, t + d); n.connect(bp).connect(en).connect(pn); n.start(t, Math.random() * .8, d + .05); };
    grain(t0, 1100, .7, dur + .25, .05); // the bed of it
    for (let t = 0; t < dur; t += .025 + Math.random() * .04) grain(t0 + t, 1800 + Math.random() * 2600, 3 + Math.random() * 3, .03 + Math.random() * .05, .05 + Math.random() * .05); // drops landing
  }

  /* ---------- the panel ---------- */
  if (!document.getElementById('playGreensCss')) { const st = document.createElement('style'); st.id = 'playGreensCss';
    st.textContent = `.play-greens{position:fixed;right:clamp(1rem,3vw,2.4rem);top:50%;transform:translateY(-50%);z-index:8;width:min(22rem,calc(100% - 2rem));padding:1.1rem 1.2rem;border-radius:16px;background:#1e130de8;color:#fbeedd;font:400 1rem/1.45 'Hanken Grotesk',system-ui,sans-serif;box-shadow:0 8px 36px #0007}
.play-greens[hidden]{display:none}.play-greens h2{margin:0 0 .5rem;font:400 1.35rem/1.2 'Young Serif',Georgia,serif}
.play-greens .play-gr-line{margin:.2rem 0 .3rem;min-height:4.4em;font:400 1.08rem/1.45 'Young Serif',Georgia,serif;color:#f6e5c8;opacity:0;transition:opacity .8s}.play-greens .play-gr-line.on{opacity:1}
.play-greens .play-gr-state{margin:0;color:#e4cda9;font-size:.9rem}.play-greens .play-row button:focus-visible{outline:2px solid #fff;outline-offset:2px}
@media (max-width:640px){.play-greens{top:auto;bottom:max(.8rem,env(safe-area-inset-bottom));transform:none;left:50%;right:auto;translate:-50% 0}.play-greens .play-gr-line{min-height:0}}`; document.head.append(st); }
  const touch = matchMedia('(pointer: coarse)').matches, panel = document.createElement('section'); panel.className = 'play-greens'; panel.setAttribute('aria-label', 'The microgreens'); panel.hidden = true;
  panel.innerHTML = `<h2>Microgreens</h2><p class="play-gr-line" aria-live="polite"></p><p class="play-gr-state"></p>
    <div class="play-row"><button type="button" data-a="read" class="play-primary">Read the essay</button><button type="button" data-a="water">Water the tray</button><button type="button" data-a="done">Done ${touch ? '' : '<kbd>Esc</kbd>'}</button></div>`;
  document.body.append(panel);
  const lineEl = panel.querySelector('.play-gr-line'), stateEl = panel.querySelector('.play-gr-state'), waterB = panel.querySelector('[data-a="water"]');
  const stageText = () => ['Just sprouted. Nothing to go on yet.', 'Grown, from a little water.', 'Grown, and greener for the extra care.', 'As full as this tray gets.'][Math.round(stage)];
  function showPanel(on) {
    panel.hidden = !on; document.body.classList.toggle('play-operating', on); if (!on) return;
    stateEl.textContent = stageText(); waterB.textContent = stage > 0 ? 'Water again' : 'Water the tray';
    if (!panel.contains(document.activeElement)) panel.querySelector('[data-a="read"]').focus({ preventScroll: true });
  }
  const say = (t) => { lineEl.textContent = t; lineEl.classList.toggle('on', !!t); };
  panel.addEventListener('click', (ev) => { const a = ev.target.closest('button')?.dataset.a; if (a === 'done') done(); if (a === 'water') water(); if (a === 'read') read(); });

  /* ---------- using it ---------- */
  let mode = null; // null | { kind: 'look' } | { kind: 'water', t, g0, g1 }
  function frameShot() { // over the tray from the aisle side, the tray in the part of the screen the panel leaves free
    const tall = innerHeight > innerWidth, at = V(tc.x, SOIL + .02, tc.z + away * (tall ? .03 : .1)), far = tall ? 1.75 : 1; // a narrow view needs to stand back to fit the tray
    const eye = at.clone().add(V(-o.s * .62 * far, .48 * far, 0)); at.z += tall ? 0 : o.s * .1; if (tall) at.y -= .09; // screen-right is world +s·z from this side
    return [eye, at];
  }
  function open(kind) {
    if (mode && mode.kind !== 'look') return false; ui.hideIntro?.();
    if (!mode) { const [eye, at] = frameShot(); cams.to(eye, at, reduce ? .001 : .9, camera.fov * .9); }
    mode = { kind, t: 0 }; showPanel(true); return true;
  }
  function look() { if (!open('look')) return; say(stage > 0 ? LINES[stage > 1 ? 1 : 0] : ''); state.see?.('greens'); }
  function water() {
    if (mode?.kind === 'water') return; if (!open('water')) return;
    const g0 = stage; stage = Math.min(CAP, stage + 1); state.setDesk('greens', { stage, at: Date.now() }); // kept the moment you pour, so leaving early still counts
    Object.assign(mode, { g0, g1: stage, poured: false, said: false }); say(''); waterB.disabled = true; stateEl.textContent = 'Watering…';
    if (reduce) { pose(stage, stage, 1, 0); finish(); }
  }
  function finish() { if (mode?.kind !== 'water') return; pose(mode.g1, mode.g1, 1, 0); can.position.copy(rest); tilt.rotation.z = 0; drops.visible = false; for (let i = 0; i < DN; i++) dpos[i * 3 + 1] = -99;
    say(LINES[mode.g0 === 0 ? 0 : mode.g1 >= CAP ? 2 : 1]); mode = { kind: 'look' }; waterB.disabled = false; showPanel(true); }
  function close(then) { if (!mode) return false; if (mode.kind === 'water') finish(); mode = null; showPanel(false); say(''); cams.release(reduce ? .001 : .8, then); return true; }
  const done = () => close();
  const read = () => close(() => setTimeout(() => essays.readAt(o), 30));
  const sm = (x) => x * x * (3 - 2 * x);

  function frame(dt) {
    if (mode?.kind !== 'water' || reduce) return;
    if (!cams.settled && mode.t === 0) return; // start once the view has arrived
    const T = mode.t += dt;
    // the can: lift and tip, pour, set back down
    const kU = sm(Math.min(1, T / LIFT)), kD = sm(Math.max(0, Math.min(1, (T - LIFT - POUR) / BACK))), k = kU * (1 - kD);
    can.position.lerpVectors(rest, pourAt, k); tilt.rotation.z = -.85 * k;
    const pouring = T > LIFT * .8 && T < LIFT + POUR;
    if (pouring && !mode.poured) { mode.poured = true; trickle(POUR); }
    stepDrops(dt, pouring);
    // the time-lapse starts as the water reaches the soil
    const G = (T - LIFT - .35) / GROW;
    if (G > 0) { if (!mode.said) { mode.said = true; say(LINES[mode.g0 === 0 ? 0 : mode.g1 >= CAP ? 2 : 1]); } pose(mode.g0, mode.g1, Math.min(1, G), mode.g0 === mode.g1 ? .5 : 1); }
    if (G >= 1 && !drops.visible && kD >= 1) finish();
  }

  /* ---------- the projection would paint stray photo bits onto these small shapes: they keep their own colours ---------- */
  let unT = 0, unN = 0;
  function unpaint(dt) { if (unN > 40 || (unT += dt) < .5) return; unT = 0; unN++;
    for (const root of [can, drops, o.g]) root.traverse((x) => { for (const m of [].concat(x.material || [])) if (m.userData?.uFlat) m.userData.uFlat.value = 2; }); }

  ix.add({ id: 'greens', objects: [o.g, can], at: V(tc.x, SOIL + .05, tc.z), dist: 2.1, approach: () => ctx.goTo(o.stand, false, water),
    actions: [{ key: 'KeyE', get label() { return stage > 0 ? 'Water the tray again' : 'Water the tray'; }, run: water }, { key: 'KeyF', label: 'Look closer', run: look }] });

  return {
    water, look,
    frame(dt) { unpaint(dt); frame(dt); },
    get busy() { return !!mode; }, get mode() { return mode && mode.kind; },
    cancel: () => close(),
    refresh() { if (mode) close(); stage = Math.max(0, Math.min(CAP, state.desk('greens')?.stage ?? 0)); pose(stage, stage, 1, 0); },
    get debug() { return { stage, mode: mode && mode.kind, t: mode?.t != null ? +mode.t.toFixed(2) : null, drops: drops.visible, tilt: +tilt.rotation.z.toFixed(2) }; },
  };
}
