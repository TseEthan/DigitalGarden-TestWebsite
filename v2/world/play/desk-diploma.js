// The degree on the public-health desk ("Why I studied Public Health"): a rolled diploma you can handle. The ribbon
// slips off, the scroll unrolls along the desk toward you, and the question the essay starts from is set on the sheet.
// The sheet is one bent grid: flat where it has unrolled, a tightening spiral where it hasn't, so the roll shrinks as it
// travels. A visitor who has opened it before finds it left partly open, ribbon lying beside it.
//
// Hook (play/play.js): makeDiploma(ctx, { state, sfx, cams, ix, ui, essays }) once `essays` exists. It folds itself into
// essays.busy / cancel / frame / refresh, so play.js's existing checks (no walking, Esc, the per-frame call, reset) cover it.
const W = .3, LEN = .23, NX = 12, NU = 72, RC = .006, TH = .0039; // sheet width and length (m), grid, innermost radius, layer spacing
const REST = .4, OPEN_T = 1.5, SLIP_T = .45, ROLL_T = .7; // partly open after a first visit; unroll, ribbon and roll-up times (s)
const ease = (x) => x * x * (3 - 2 * x), clamp01 = (x) => Math.max(0, Math.min(1, x));

// the essay's opening question: its pull quote, else its first heading, else its first sentence that asks something
function openingQuestion(e) {
  const d = new DOMParser().parseFromString(`<div>${e?.body || ''}</div>`, 'text/html'), clean = (s) => s.replace(/\s+/g, ' ').trim().replace(/^["“”']+|["“”']+$/g, '');
  const q = d.querySelector('blockquote, h1, h2, h3'); if (q && clean(q.textContent)) return clean(q.textContent);
  const ask = (d.body.textContent || '').match(/[^.!?]*\?/); return ask ? clean(ask[0]) : e?.title || '';
}

export function makeDiploma(ctx, { state, sfx, cams, ix, ui, essays }) {
  const { THREE, lit, reduce } = ctx, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const o = lit.find((x) => x.essay.slug === 'public-health'); if (!o || !o.g || !o.dp) return null;
  if (!document.querySelector('link[data-play-diploma]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('./desk-diploma.css', import.meta.url).href; l.dataset.playDiploma = ''; document.head.append(l); }
  const question = openingQuestion(ctx.ESSAYS.find((e) => e.slug === 'public-health') || o.essay);

  /* ---------- the sheet: hand-set lettering on parchment, drawn once (again when the fonts arrive) ---------- */
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = Math.round(1024 * LEN / W);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  function draw() {
    const g = cv.getContext('2d'), w = cv.width, h = cv.height; let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    g.fillStyle = '#f2e7cd'; g.fillRect(0, 0, w, h);
    const vg = g.createRadialGradient(w / 2, h / 2, h * .3, w / 2, h / 2, w * .72); vg.addColorStop(0, '#0000'); vg.addColorStop(1, '#7a5a2e40'); g.fillStyle = vg; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(${rnd() < .5 ? '120,90,50' : '255,250,235'},${.04 + rnd() * .08})`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, .6 + rnd()); } // paper fibre
    g.strokeStyle = '#7a5a2e'; g.lineWidth = 4; g.strokeRect(34, 34, w - 68, h - 68); g.lineWidth = 1.5; g.strokeRect(46, 46, w - 92, h - 92);
    g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = '#5b3f1e'; g.font = '600 26px "Hanken Grotesk", sans-serif';
    const head = o.essay.title.toUpperCase().split('').join('\u200A'); g.fillText(head, w / 2, 112);
    g.fillRect(w / 2 - 70, 132, 140, 1.5); g.beginPath(); g.arc(w / 2, 132.7, 4, 0, 7); g.fill();
    // the question, set word by word; each letter pressed a touch unevenly, as metal type inks paper
    let size = 66; const words = `“${question}”`.split(' '), lines = [];
    for (;;) { g.font = `${size}px "Young Serif", Georgia, serif`; lines.length = 0; let cur = ''; for (const wd of words) { const t = cur ? cur + ' ' + wd : wd; if (g.measureText(t).width > 800 && cur) { lines.push(cur); cur = wd; } else cur = t; } lines.push(cur); if (lines.length <= 4 || size < 36) break; size -= 4; }
    const lh = size * 1.28, y0 = h * .5 - (lines.length - 1) * lh / 2 + size * .3;
    lines.forEach((ln, i) => { let x = w / 2 - g.measureText(ln).width / 2; g.textAlign = 'left';
      for (const ch of ln) { const cw = g.measureText(ch).width, jx = (rnd() - .5) * .9, jy = (rnd() - .5) * 1.1, a = .82 + rnd() * .18;
        g.fillStyle = `rgba(42,28,16,${(a * .25).toFixed(3)})`; g.fillText(ch, x + jx + .8, y0 + i * lh + jy + .6); g.fillStyle = `rgba(42,28,16,${a.toFixed(3)})`; g.fillText(ch, x + jx, y0 + i * lh + jy); x += cw; } });
    // a red wax seal with two ribbon tails, low on the right
    const sx = w - 170, sy = h - 150; g.fillStyle = '#7e2420'; for (const d of [-1, 1]) { g.beginPath(); g.moveTo(sx + d * 10, sy + 20); g.lineTo(sx + d * 34, sy + 96); g.lineTo(sx + d * 20, sy + 86); g.lineTo(sx + d * 12, sy + 100); g.closePath(); g.fill(); }
    const sg = g.createRadialGradient(sx - 12, sy - 14, 4, sx, sy, 46); sg.addColorStop(0, '#c2453a'); sg.addColorStop(1, '#6e1c18'); g.fillStyle = sg; g.beginPath();
    for (let i = 0; i <= 24; i++) { const a = i / 24 * Math.PI * 2, r = 44 + (i % 2 ? 3 : -2); g.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r); } g.fill();
    g.strokeStyle = '#f0b0a040'; g.lineWidth = 2; g.beginPath(); g.arc(sx, sy, 30, 0, 7); g.stroke();
    tex.needsUpdate = true;
  }
  draw(); document.fonts?.load('66px "Young Serif"').then(draw, () => {}); document.fonts?.ready.then(draw);

  /* ---------- the rig: a sheet that rolls, a ribbon that slips off ---------- */
  o.g.updateWorldMatrix(true, true);
  const rig = new THREE.Group(); rig.position.set(o.dp.position.x, 0, o.dp.position.z); rig.rotation.y = o.dp.rotation.y; rig.name = 'diploma'; o.g.add(rig);
  o.dp.visible = false; // this rig replaces the static roll (and its ribbon) at the same spot
  const n = (NX + 1) * (NU + 1), pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = [];
  for (let j = 0; j <= NU; j++) for (let i = 0; i <= NX; i++) { const k = j * (NX + 1) + i; uv[k * 2] = i / NX; uv[k * 2 + 1] = 1 - j / NU; }
  for (let j = 0; j < NU; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1; idx.push(a, c, b, b, c, d); } // wound so the printed face looks up when flat
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
  const face = new THREE.MeshLambertMaterial({ map: tex, emissive: '#2a2216', side: THREE.FrontSide }), back = new THREE.MeshLambertMaterial({ color: '#efe3c6', emissive: '#2a2216', side: THREE.BackSide });
  const sheet = new THREE.Mesh(geo, face), sheetB = new THREE.Mesh(geo, back); sheet.castShadow = sheetB.castShadow = true; sheet.frustumCulled = sheetB.frustumCulled = false; rig.add(sheet, sheetB);
  const ribbon = new THREE.Mesh(new THREE.TorusGeometry(.021, .0045, 6, 20).rotateY(Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#8e332f' })); ribbon.castShadow = true; rig.add(ribbon);
  const RIB_OFF = { x: .2, y: .0045, z: -.045, rz: Math.PI / 2 };

  // bend the grid for an unrolled fraction k: flat behind the roll, a spiral (radius shrinking by TH per turn) inside it
  let shownK = -1;
  function bend(k) {
    if (Math.abs(k - shownK) < 1e-5) return; shownK = k;
    const flat = k * LEN, R = LEN - flat, r0 = Math.sqrt(RC * RC + R * TH / Math.PI), zc = flat, sCore = (r0 * r0 - RC * RC) * Math.PI / TH;
    for (let j = 0; j <= NU; j++) {
      const s = j / NU * LEN; let y, z;
      if (s <= flat) { const lip = Math.max(0, 1 - s / .035); const tail = Math.max(0, 1 - (LEN - s) / .03) * clamp01((k - .9) / .1); z = s - .004 * tail * tail; y = .0012 + .009 * lip * lip * Math.min(1, flat / .06) + .007 * tail * tail; } // both ends remember the roll and lift
      else { const a = s - flat, rho = a < sCore ? Math.sqrt(r0 * r0 - a * TH / Math.PI) : RC, th = a < sCore ? 2 * Math.PI * (r0 - rho) / TH : 2 * Math.PI * (r0 - RC) / TH + (a - sCore) / RC;
        z = zc + rho * Math.sin(th); y = r0 - rho * Math.cos(th) + .0006; }
      for (let i = 0; i <= NX; i++) { const x = (i / NX - .5) * W, e = (x / (W / 2)) ** 2, p = (j * (NX + 1) + i) * 3; pos[p] = x; pos[p + 1] = y + (s <= flat ? .0018 * e * e : 0); pos[p + 2] = z; }
    }
    geo.attributes.position.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere();
    rig.rotation.y = o.dp.rotation.y * (1 - ease(clamp01(k / .3))); // squared up toward you as it opens
  }
  // on the roll it slides off the end first, then drops and lies flat beside it
  function placeRibbon(f) { const m = ease(clamp01(f * 1.6)), drop = ease(clamp01(f * 2 - 1)), r0 = Math.sqrt(RC * RC + LEN * (1 - Math.max(0, shownK)) * TH / Math.PI);
    ribbon.position.set(RIB_OFF.x * m, r0 + (RIB_OFF.y - r0) * drop, shownK * LEN * (1 - drop) + RIB_OFF.z * drop); ribbon.rotation.z = RIB_OFF.rz * drop; }

  /* ---------- the panel ---------- */
  const touch = matchMedia('(pointer: coarse)').matches, panel = document.createElement('section'); panel.className = 'play-diploma'; panel.hidden = true; panel.setAttribute('aria-label', 'The diploma');
  panel.innerHTML = `<h2>The diploma</h2><blockquote aria-live="polite"></blockquote><p class="play-dp-sub">Where the essay begins.</p>
    <div class="play-row"><button type="button" data-a="read" class="play-primary">Read the essay</button><button type="button" data-a="roll">Roll it up ${touch ? '' : '<kbd>Esc</kbd>'}</button></div>`;
  document.body.append(panel); const quote = panel.querySelector('blockquote');
  panel.addEventListener('click', (e) => { const a = e.target.closest('button')?.dataset.a; if (a === 'read') read(); if (a === 'roll') rollUp(); });

  /* ---------- using it ---------- */
  let mode = null; // null | { phase: 'open' | 'shut', t }
  const anim = { from: 0, to: 0, t: 0, dur: 1, rib: 0, ribFrom: 0, ribTo: 0, ribT: 0, delay: 0 }, saved = () => state.desk('diploma');
  function rest() { const s = saved(); shownK = -1; anim.from = anim.to = s?.unrolled ? REST : 0; anim.t = anim.dur = 1; anim.rib = anim.ribFrom = anim.ribTo = s?.unrolled ? 1 : 0; anim.ribT = 1; bend(anim.to); placeRibbon(anim.rib); }
  rest();
  function view() { // the sheet in the part of the screen the panel leaves free (left on wide screens, top on tall ones)
    const tall = innerHeight > innerWidth, c = V(rig.position.x, 0, rig.position.z + LEN / 2), at = c.clone().add(tall ? V(0, 0, .1) : V(.075, 0, 0)), eye = at.clone().add(tall ? V(0, .52, .22) : V(0, .42, .27));
    o.g.updateWorldMatrix(true, false); return [o.g.localToWorld(eye), o.g.localToWorld(at)];
  }
  function go(to, dur, delay = 0) { anim.from = currentK(); anim.to = to; anim.t = 0; anim.dur = Math.max(.001, dur); anim.delay = delay; }
  const currentK = () => anim.from + (anim.to - anim.from) * ease(clamp01(anim.t / anim.dur));
  function open() {
    if (mode || essays.mode) return; ui.hideIntro(); mode = { phase: 'open', t: 0 }; const [eye, at] = view(); cams.to(eye, at, reduce ? .001 : .9, ctx.camera.fov * .92);
    quote.textContent = `“${question}”`; panel.hidden = false; document.body.classList.add('play-operating', 'play-diploma-on'); mode.focused = false; // focus moves to the panel once it has opened, so Space/Enter skip the unrolling meanwhile
    anim.ribFrom = anim.rib; anim.ribTo = 1; anim.ribT = 0;
    if (reduce) { anim.ribT = 1; anim.rib = 1; placeRibbon(1); go(1, .001); } else { go(1, OPEN_T * (1 - currentK()), anim.rib >= 1 ? .1 : SLIP_T * .8); sfx.paper(rig.getWorldPosition(V()), .6); }
    const s = saved(); state.setDesk('diploma', { unrolled: true, n: (s?.n || 0) + 1, at: Date.now() }); state.see('diploma');
  }
  function focusPanel() { if (mode?.phase === 'open' && !mode.focused) { mode.focused = true; if (!panel.contains(document.activeElement)) panel.querySelector('[data-a="read"]').focus({ preventScroll: true }); } }
  function skip() { if (mode?.phase !== 'open') return; anim.ribT = 1; anim.rib = 1; placeRibbon(1); anim.from = anim.to = 1; anim.t = anim.dur; anim.delay = 0; bend(1); focusPanel(); }
  function rollUp(after) {
    if (!mode) return;
    if (mode.phase === 'shut') { anim.t = anim.dur; anim.delay = 0; bend(anim.to); return; } // a second Esc: finish now
    mode = { phase: 'shut', t: 0 }; panel.hidden = true; document.body.classList.remove('play-operating', 'play-diploma-on');
    go(REST, reduce ? .001 : ROLL_T * (currentK() - REST) / (1 - REST)); if (!reduce) sfx.paper(rig.getWorldPosition(V()), .4);
    cams.release(reduce ? .001 : .8, () => { mode = null; if (after) after(); });
  }
  function read() { rollUp(() => essays.readAt(o)); } // out of the close-up first: a camera move straight from shot to shot would jump
  const stand = V(o.x - o.s * 1.2, 0, o.z - .5); // in the aisle beside it, clear of the chair pulled up at that end of the desk
  const approach = () => { if (Math.hypot(ctx.pos.x - stand.x, ctx.pos.z - stand.z) < 1.4 && !ctx.lvl && !ctx.stair) open(); else ctx.goTo(stand, false, open); };
  ix.add({ id: 'diploma', objects: [rig], at: rig.localToWorld(V(0, .03, .06)), dist: 2.1, approach,
    actions: [{ key: 'KeyE', label: 'Unroll the diploma', run: open }, { key: 'KeyF', label: 'Look closer', run: open }] });

  // skip the unrolling: a key that isn't Esc (Esc rolls it up), or a tap on the room
  addEventListener('keydown', (e) => { if (mode?.phase === 'open' && anim.t < anim.dur + anim.delay && ['Space', 'Enter', 'KeyE', 'KeyF'].includes(e.code) && !e.target.closest?.('button')) skip(); }, true);
  document.getElementById('room')?.addEventListener('pointerup', () => { if (mode?.phase === 'open' && mode.t > .25) skip(); }); /* not the tap that opened it */

  // the photo projection patches every opaque material it finds; once it has, this rig keeps its own colours
  let unpainted = false, unpaintT = 0, unpaintAll = 0;
  function unpaint(dt) { if (unpainted || (unpaintT += dt) < .5) return; unpaintAll += unpaintT; unpaintT = 0; let hit = 0; rig.traverse((c) => { for (const m of [].concat(c.material || [])) if (m.userData?.uFlat) { m.userData.uFlat.value = 2; hit++; } }); if (hit || unpaintAll > 30) unpainted = true; }

  function frame(dt) {
    unpaint(dt); if (mode) mode.t += dt;
    if (anim.ribT < 1) { anim.ribT = Math.min(1, anim.ribT + dt / SLIP_T); anim.rib = anim.ribFrom + (anim.ribTo - anim.ribFrom) * anim.ribT; }
    if (anim.delay > 0) anim.delay -= dt; else if (anim.t < anim.dur) { const k0 = currentK(); anim.t = Math.min(anim.dur, anim.t + dt); const k1 = currentK(); if (mode?.phase === 'open' && k0 < .5 && k1 >= .5) sfx.paper(rig.getWorldPosition(V()), .5); }
    bend(currentK()); placeRibbon(anim.rib); if (mode?.phase === 'open' && anim.delay <= 0 && anim.t >= anim.dur) focusPanel();
  }

  // fold into the essays layer: play.js already stops walking, routes Esc and calls frame() through it
  const desc = (k) => Object.getOwnPropertyDescriptor(essays, k), busyD = desc('busy'), modeD = desc('mode'), cancel0 = essays.cancel, frame0 = essays.frame, refresh0 = essays.refresh;
  Object.defineProperty(essays, 'busy', { configurable: true, enumerable: true, get: () => !!mode || busyD.get.call(essays) });
  Object.defineProperty(essays, 'mode', { configurable: true, enumerable: true, get: () => (mode ? 'diploma' : modeD.get.call(essays)) });
  essays.cancel = (...a) => { if (mode) { rollUp(); return true; } return cancel0(...a); };
  essays.frame = (dt, t) => { frame0(dt, t); frame(dt); };
  essays.refresh = (...a) => { refresh0(...a); if (!mode) rest(); };

  return { open, rollUp, skip, read, approach, frame, get busy() { return !!mode; }, get state() { return { mode: mode && mode.phase, k: +currentK().toFixed(3), ribbon: +anim.rib.toFixed(2), question, saved: saved() }; } };
}
