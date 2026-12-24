// What each essay's desk lets you do, and the walk from desk to page and back.
//   - every desk: a brass plaque with the title, the open book (read it), a ribbon once you have opened it
//   - "Are you a force multiplier?": the lever, worked by hand (the Phase B slice)
//   - the reader: progress, resume, bookmarks, read-by-the-fire, and a camera that goes down to the book and back
const NOTCHES = [.06, .14, .22, .30, .38], ARM = .41, BLOCK = { m: 2, x: .17 }, PUSH = .2; // metres, kg, kg·m

export function makeEssays(ctx, { state, sfx, cams, ix, ui }) {
  const { THREE, lit, reader, reduce } = ctx, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), tmp = V(), tmp2 = V();
  let mode = null; // null | { kind: 'lever', o } | { kind: 'book', o, t }
  const bySlug = (s) => lit.find((o) => o.essay.slug === s);

  /* ---------- brass plaques: the titles live on the desks now, not floating in the air ---------- */
  function plaqueTex(o) {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 160; const g = c.getContext('2d'), e = state.essay(o.essay.slug);
    const grd = g.createLinearGradient(0, 0, 0, 160); grd.addColorStop(0, '#d9b06a'); grd.addColorStop(.5, '#a87a3a'); grd.addColorStop(1, '#7a5426'); g.fillStyle = grd; g.fillRect(0, 0, 1024, 160);
    g.strokeStyle = '#5a3a18'; g.lineWidth = 6; g.strokeRect(8, 8, 1008, 144); g.strokeStyle = '#f0d49a55'; g.lineWidth = 2; g.strokeRect(16, 16, 992, 128);
    g.fillStyle = '#2a1a0c'; g.textAlign = 'center'; g.textBaseline = 'middle'; let size = 58; g.font = `${size}px "Young Serif", Georgia, serif`;
    while (g.measureText(o.essay.title).width > 900 && size > 30) { size -= 2; g.font = `${size}px "Young Serif", Georgia, serif`; }
    g.fillText(o.essay.title, 512, e?.read ? 70 : 82);
    if (e?.read) { g.font = '600 26px "Hanken Grotesk", sans-serif'; g.fillStyle = '#3a240f'; g.fillText('READ', 512, 124); }
    else if (e?.progress > .02) { g.font = '600 26px "Hanken Grotesk", sans-serif'; g.fillStyle = '#3a240f'; g.fillText(`${Math.round(e.progress * 100)}% READ`, 512, 128); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  }
  for (const o of lit) {
    const m = new THREE.MeshLambertMaterial({ map: plaqueTex(o), emissive: '#2a1a08' });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(.62, .097), m); // on the desk's aisle-facing edge
    p.position.set(o.x - o.s * .757, .75, o.z + .55); p.rotation.y = -o.s * Math.PI / 2; p.name = 'plaque'; ctx.scene.add(p); o.plaque = p;
    // the ribbon: a page marker that appears once the book has been opened
    o.mesh.parent.traverse((c) => { if (c.isMesh && c !== o.mesh) c.receiveShadow = false; }); // curved pages caught shadow-map acne up close
    const bk = o.mesh.parent, rib = new THREE.Mesh(new THREE.PlaneGeometry(.014, .16), new THREE.MeshLambertMaterial({ color: '#8e2a22', side: THREE.DoubleSide }));
    rib.position.set(.035, -.25, .03); rib.rotation.z = .05; rib.visible = !!state.essay(o.essay.slug)?.opened; bk.add(rib); o.ribbon = rib;
    // a page that can turn: hinged at the spine, lying on the right half
    const hinge = new THREE.Object3D(); hinge.position.set(0, 0, .042); bk.add(hinge);
    const pg = new THREE.PlaneGeometry(.265, .375, 6, 1); pg.translate(.134, 0, 0); const pa = pg.attributes.position; for (let i = 0; i < pa.count; i++) { const u = pa.getX(i) / .27; pa.setZ(i, Math.sin(u * Math.PI) * .02); } pg.computeVertexNormals();
    const leaf = new THREE.Mesh(pg, new THREE.MeshLambertMaterial({ color: '#fbf1dc', emissive: '#3a2c18', side: THREE.DoubleSide })); hinge.add(leaf); hinge.visible = false; o.leaf = hinge;
  }
  const refreshDesk = (o) => { o.plaque.material.map.dispose(); o.plaque.material.map = plaqueTex(o); o.ribbon.visible = !!state.essay(o.essay.slug)?.opened; };

  /* ---------- reading: approach the book, turn a page, then the page becomes the reader ---------- */
  function readAt(o, after) {
    if (mode) return; ui.hideIntro();
    const bk = o.mesh.parent; bk.updateWorldMatrix(true, false); const c = bk.localToWorld(V(0, 0, 0)), n = bk.localToWorld(V(0, 0, 1)).sub(c).normalize();
    const eye = c.clone().addScaledVector(n, .62).add(V(0, .08, 0));
    mode = { kind: 'book', o, t: 0 }; cams.to(eye, c, reduce ? .001 : .85);
    sfx.paper(o.book, .7);
    const go = () => { mode = null; o.leaf.visible = false; ctx.openEssay(o.essay); if (after) after(); };
    if (reduce) { setTimeout(go, 60); return; }
    mode.done = go;
  }
  const readHere = (o) => { // walk to the desk first if needed (third person / owl), then read
    const d = Math.hypot(ctx.pos.x - o.stand.x, ctx.pos.z - o.stand.z);
    if (d < 1.6 && !ctx.lvl && !ctx.stair && (!ctx.OWL || ctx.pos.y < 2.2)) readAt(o); else ctx.goTo(o.stand, false, () => readAt(o));
  };

  // reader extras: a progress line, resume, bookmarks, read by the fire
  const bar = document.createElement('div'); bar.className = 'play-progress'; bar.innerHTML = '<span></span>';
  const tools = document.createElement('div'); tools.className = 'play-tools';
  tools.innerHTML = '<button type="button" data-a="mark" aria-pressed="false">Bookmark this place</button><button type="button" data-a="fire">Read by the fire</button><span class="play-resume" hidden></span><ol class="play-marks" aria-label="Bookmarks"></ol>';
  const head = document.createElement('div'); head.className = 'play-head'; reader.prepend(head); head.append(reader.querySelector('.close'), tools, bar); // stays in reach while you read
  const marksHome = document.createElement('div'); marksHome.className = 'play-marks-home'; reader.querySelector('article').before(marksHome);
  const resumeNote = tools.querySelector('.play-resume'), marks = tools.querySelector('.play-marks'); marksHome.append(marks);
  let openSlug = null, saveT = 0;
  const frac = () => { const max = reader.scrollHeight - reader.clientHeight; return max > 0 ? reader.scrollTop / max : 0; };
  const jump = (f) => { const max = reader.scrollHeight - reader.clientHeight; reader.scrollTo({ top: f * max, behavior: reduce ? 'auto' : 'smooth' }); };
  function drawMarks() {
    const e = openSlug && state.essay(openSlug); marks.replaceChildren(); bar.querySelectorAll('i').forEach((i) => i.remove());
    for (const b of e?.bookmarks || []) {
      const li = document.createElement('li'), go = document.createElement('button'), rm = document.createElement('button');
      go.type = rm.type = 'button'; go.textContent = `${Math.round(b.f * 100)}% · ${b.label}`; go.onclick = () => jump(b.f); rm.textContent = '×'; rm.setAttribute('aria-label', `Remove bookmark at ${Math.round(b.f * 100)}%`); rm.onclick = () => { state.unbookmark(openSlug, b.f); drawMarks(); };
      li.append(go, rm); marks.append(li); const tick = document.createElement('i'); tick.style.left = `${b.f * 100}%`; bar.append(tick);
    }
  }
  reader.addEventListener('scroll', () => { if (!openSlug) return; const f = frac(); bar.firstChild.style.width = `${f * 100}%`; clearTimeout(saveT); saveT = setTimeout(() => state.progress(openSlug, f), 250); }, { passive: true });
  tools.addEventListener('click', (e) => {
    const a = e.target.closest('button')?.dataset.a; if (!a || !openSlug) return;
    if (a === 'mark') { const f = frac(), p = [...reader.querySelectorAll('.reader-body p, .reader-body h3')].find((el) => el.offsetTop + el.offsetHeight > reader.scrollTop + 80); state.bookmark(openSlug, f, (p?.textContent || 'Here').trim().slice(0, 48) + '…'); drawMarks(); ui.toast('Bookmarked'); }
    if (a === 'fire') { const slug = openSlug, S = ctx.SEATS[0]; reader.close(); carry(slug, S); }
  });
  // carry the book to the fire: walk there, sit, then open it again where you left off
  function carry(slug, S) {
    const o = bySlug(slug); ui.toast('Taking the book to the fire'); if (o) o.mesh.parent.visible = false; ui.carrying(slug);
    ctx.goSit(S); const wait = () => { const s = ctx.sit; if (s && !s.out && s.k > .97) { const e = ctx.ESSAYS.find((x) => x.slug === slug); if (e) ctx.openEssay(e); return; } if (!ctx.sit && !ctx.path) { if (o) o.mesh.parent.visible = true; ui.carrying(null); return; } requestAnimationFrame(wait); };
    requestAnimationFrame(wait);
  }
  const putBack = () => { for (const o of lit) o.mesh.parent.visible = true; ui.carrying(null); };

  new MutationObserver(() => {
    if (reader.open) {
      const slug = location.hash.slice(1), e = state.essay(slug), o = bySlug(slug); if (!slug || openSlug === slug) return; openSlug = slug;
      state.opened(slug); if (o) refreshDesk(o);
      const p = e?.progress || 0; resumeNote.hidden = !(p > .02 && p < .97);
      if (!resumeNote.hidden) { resumeNote.innerHTML = `Picked up at ${Math.round(p * 100)}% <button type="button">Start from the top</button>`; resumeNote.querySelector('button').onclick = () => { jump(0); resumeNote.hidden = true; }; requestAnimationFrame(() => requestAnimationFrame(() => { const max = reader.scrollHeight - reader.clientHeight; reader.scrollTop = p * max; })); }
      bar.firstChild.style.width = `${p * 100}%`; drawMarks(); ui.reading(true);
    } else if (openSlug) {
      state.progress(openSlug, Math.max(frac(), state.essay(openSlug)?.progress || 0)); const o = bySlug(openSlug); if (o) refreshDesk(o); openSlug = null; ui.reading(false);
      if (!ctx.sit) putBack(); cams.release(reduce ? .001 : .9);
    }
  }).observe(reader, { attributes: true, attributeFilter: ['open'] });

  /* ---------- the lever (the vertical slice) ---------- */
  const lv = bySlug('force-multiplier') || lit.find((o) => o.lever); const L = lv?.lever;
  const lever = { notch: 2, push: 0, pushing: false, lifted: false, lastClunk: 0, lastCreak: 0 };
  if (L) {
    L.own = true; const saved = state.desk('lever'); if (saved) { lever.notch = saved.notch ?? 2; lever.lifted = !!saved.lifted; }
    placeBall(true); // where you left it last time: a heavy ball at the far end keeps the block raised
  }
  function placeBall(now) { lv.ball.userData.to = NOTCHES[lever.notch]; if (now) lv.ball.position.x = NOTCHES[lever.notch]; }
  const torque = () => BLOCK.m * BLOCK.x - NOTCHES[lever.notch] * 1 - lever.push * PUSH; // >0: block side stays down
  function stepLever(dt) {
    if (!L) return; const b = lv.ball, to = b.userData.to; b.position.x += (to - b.position.x) * Math.min(1, dt * 9); // the weight slides to its notch
    const tq = BLOCK.m * BLOCK.x - b.position.x - lever.push * PUSH, K = 34; // K: gravity over the beam's inertia, tuned so a tipped beam swings over in about a second
    L.v += (Math.cos(L.a) * tq * K - L.v * 3.2) * dt; L.a += L.v * dt;
    const pv = lv.g.localToWorld(tmp2.set(0, .11, 0)), now = performance.now();
    if (L.a > L.rest) { L.a = L.rest; if (L.v > .35 && now - lever.lastClunk > 120) { sfx.clunk(pv, Math.min(1, L.v / 2)); lever.lastClunk = now; } L.v *= -.22; }
    if (L.a < L.lo) { L.a = L.lo; if (L.v < -.35 && now - lever.lastClunk > 120) { sfx.clunk(pv, Math.min(1, -L.v / 2)); lever.lastClunk = now; } L.v *= -.28;
      if (!lever.lifted && mode?.kind === 'lever') { lever.lifted = true; state.setDesk('lever', { lifted: true }); ui.leverNote(true); } }
    if (Math.abs(L.v) > .25 && now - lever.lastCreak > 260) { sfx.creak(pv, Math.min(2, Math.abs(L.v))); lever.lastCreak = now; }
    L.beam.rotation.z = L.a;
  }
  function leverView() {
    // side-on, the lever in the part of the screen the panel leaves free (left on wide screens, top on tall ones)
    const g = lv.g, tall = innerHeight > innerWidth; g.updateWorldMatrix(true, false);
    const at = g.localToWorld(tall ? V(.1, -.06, 0) : V(.34, .1, 0)), eye = g.localToWorld(tall ? V(.1, .36, 1.25) : V(.34, .36, .98));
    return [eye, at];
  }
  const lampHid = []; /* the desk lamp stands right of the lever and filled a third of the close-up: tuck it away while the lever is worked */
  function hideLamp(on) {
    if (!on) { for (const m of lampHid) m.visible = true; lampHid.length = 0; return; }
    const lx = lv.x + lv.s * .2, lz = lv.z, wp = new ctx.THREE.Vector3();
    ctx.scene.traverse((m) => { if (!(m.isMesh || m.isSprite) || !m.visible) return; if (m.isMesh && m.geometry) { if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); if (m.geometry.boundingSphere.radius > .5) return; wp.copy(m.geometry.boundingSphere.center).applyMatrix4(m.matrixWorld); } else m.getWorldPosition(wp); /* lamp parts are built with their place baked into the geometry */ if (wp.y > .82 && wp.y < 1.7 && Math.hypot(wp.x - lx, wp.z - lz) < .3) { m.visible = false; lampHid.push(m); } });
  }
  function operate() {
    if (!L || mode) return; ui.hideIntro(); mode = { kind: 'lever', o: lv }; hideLamp(true); const [eye, at] = leverView(); cams.to(eye, at, .9, ctx.camera.fov * .92); ui.lever(true, readout()); state.see('lever');
  }
  function stopLever() { if (mode?.kind !== 'lever') return; mode = null; hideLamp(false); lever.push = 0; lever.pushing = false; ui.lever(false); cams.release(.8); }
  function nudge(d) { const n = Math.max(0, Math.min(NOTCHES.length - 1, lever.notch + d)); if (n === lever.notch) return; lever.notch = n; placeBall(false); sfx.roll(lv.g.localToWorld(tmp.set(NOTCHES[n], .14, 0)), .25); state.setDesk('lever', { notch: n }); ui.lever(true, readout()); }
  function readout() {
    const w = NOTCHES[lever.notch], lifts = w > BLOCK.m * BLOCK.x, pushLifts = !lifts && w + PUSH > BLOCK.m * BLOCK.x;
    return { notch: lever.notch, n: NOTCHES.length, block: `${BLOCK.m} kg × ${BLOCK.x.toFixed(2)} m = ${(BLOCK.m * BLOCK.x).toFixed(2)}`, weight: `1 kg × ${w.toFixed(2)} m = ${w.toFixed(2)}`,
      verdict: lifts ? 'The small weight lifts the block on its own.' : pushLifts ? 'Not enough alone. Push the long end and it lifts.' : 'Too close to the pivot: even a push won’t lift it.', lifts, pushLifts };
  }

  /* ---------- the interactables ---------- */
  for (const o of lit) {
    ix.add({ id: `book:${o.essay.slug}`, objects: [o.mesh.parent], at: o.book, dist: 2.1, approach: () => readHere(o),
      actions: [{ key: 'KeyE', label: `Read “${o.essay.title}”`, run: () => readHere(o) }, { key: 'KeyF', label: 'Read by the fire', run: () => carry(o.essay.slug, ctx.SEATS[0]) }] });
    ix.add({ id: `plaque:${o.essay.slug}`, objects: [o.plaque], at: o.plaque.position, dist: 2, approach: () => readHere(o), actions: [{ key: 'KeyE', label: `Read “${o.essay.title}”`, run: () => readHere(o) }] });
  }
  if (L) lv.g.updateWorldMatrix(true, true);
  if (L) ix.add({ id: 'lever', objects: [lv.g], at: lv.g.localToWorld(V(.1, .1, 0)), dist: 2.1, approach: () => ctx.goTo(V(lv.x - lv.s * 1.2, 0, lv.z - .95), false, operate),
    actions: [{ key: 'KeyE', label: 'Work the lever', run: operate }, { key: 'KeyF', label: 'Look closer', run: operate }] });

  // the photo projection (paint-pilot) patches every opaque material it finds, desk objects included; their small curved
  // shapes catch stray bits of the photos (white shards on the pages), so once it has run they keep their own colours
  let unpainted = false, unpaintT = 0;
  function unpaint(dt) {
    if (unpainted || (unpaintT += dt) < .5) return; unpaintT = 0; let hit = 0;
    for (const o of lit) for (const root of [o.mesh.parent, o.g, o.plaque]) root?.traverse((c) => { for (const m of [].concat(c.material || [])) if (m.userData?.uFlat) { m.userData.uFlat.value = 2; hit++; } });
    if (hit) unpainted = true;
  }
  function frame(dt) {
    unpaint(dt); stepLever(dt);
    if (mode?.kind === 'book' && mode.done) { // the page turns once the camera has arrived
      if (cams.settled) { mode.t += dt; const o = mode.o; o.leaf.visible = true; const k = Math.min(1, mode.t / .55); o.leaf.rotation.y = -Math.PI * (k * k * (3 - 2 * k)); if (mode.t > .05 && !mode.sfx) { mode.sfx = true; sfx.paper(o.book, 1); }
        if (k >= 1) mode.done(); }
    }
    if (mode?.kind === 'lever') { lever.push += ((lever.pushing ? 1 : 0) - lever.push) * Math.min(1, dt * 5); }
  }

  return {
    frame, operate, stopLever, nudge, readAt, readHere, carry,
    push(on) { if (mode?.kind === 'lever') { lever.pushing = on; if (on) ui.lever(true, readout()); } },
    get busy() { return !!mode; }, get mode() { return mode && mode.kind; },
    cancel() { if (mode?.kind === 'lever') { stopLever(); return true; } if (mode?.kind === 'book') { mode.o.leaf.visible = false; mode = null; cams.release(.6); return true; } return false; },
    refresh() { for (const o of lit) refreshDesk(o); if (L) { const s = state.desk('lever'); lever.notch = s?.notch ?? 2; lever.lifted = !!s?.lifted; placeBall(true); } },
    get leverState() { return L ? { notch: lever.notch, a: +L.a.toFixed(3), lifted: lever.lifted, push: +lever.push.toFixed(2), torque: +torque().toFixed(3) } : null; },
  };
}
