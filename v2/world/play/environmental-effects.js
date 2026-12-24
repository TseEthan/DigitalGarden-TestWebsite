// The room's small life, for the hyper-real look: a fire that moves, sun on dust, furniture that sits on the floor,
// the light of the visitor's own time of day, a grade with a little grain, sound that changes with where you stand,
// and two things to find (a worn book, and what happens if you sit by the fire long enough).
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export function initEnv(ctx, { sfx = null, state = null, ix = null, ui = null } = {}) {
  sfx ||= { paper() {}, purr() {} }; state ||= { see() {} };
  const { THREE, scene, fire, fireLight, reduce, W, L, HEARTH, snd } = ctx, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const lib = window.__lib || {}, U = { t: { value: 0 } }, LIFE = new URLSearchParams(location.search).get('life') !== '0', MOOD = new URLSearchParams(location.search).get('mood') === '1'; /* mood=1 brings back the film grade, grain, vignette, dusk dimming, clouds and dust; off by default: the user wants the clear, bright, sharp photo look */ // life=0: test hook, the room without the lamps, clouds and pages (for frame-time A/B)
  const out = { burn: 1 }; // burn: 1 a full fire, 0 embers

  /* ---------- the fire: layered noise flames, embers, light that never repeats ---------- */
  const flameMat = new THREE.ShaderMaterial({
    uniforms: { uT: U.t, uBurn: { value: 1 }, uSeed: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, // additive, but not flagged as such: the pilot hides "additive" meshes
    vertexShader: 'varying vec2 vUv; varying float vFace; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position,1.); vFace = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }',
    fragmentShader: `uniform float uT, uBurn, uSeed; varying vec2 vUv; varying float vFace;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++){ s += a * n(p); p *= 2.03; a *= .5; } return s; }
      void main(){
        vec2 uv = vUv; float t = uT * 1.15 + uSeed * 7.;
        float rise = fbm(vec2(uv.x * 3.2 + uSeed, uv.y * 2.4 - t * 1.6)), side = fbm(vec2(uv.y * 1.7 - t * .7, uSeed * 3.));
        float x = (uv.x - .5) * 2. + (side - .5) * .9 * uv.y;
        float hgt = mix(.2, .92, uBurn) * (.7 + .55 * rise);
        float y = uv.y / hgt, w = sqrt(max(0., 1. - y)) * (.78 + .3 * fbm(vec2(uv.y * 5. - t * 2.2, uSeed)));   // rounded tongues, wide at the logs
        float body = (1. - smoothstep(.25, 1., abs(x) / max(.04, w))) * smoothstep(1., .62, y) * smoothstep(0., .08, uv.y);
        body *= .65 + .5 * fbm(vec2(uv.x * 6. + uSeed, uv.y * 4. - t * 2.6));                                // broken up, licking
        float core = smoothstep(.45, 1., body) * (1. - y);
        vec3 col = mix(vec3(.95, .2, .02), vec3(1., .46, .08), smoothstep(.1, .7, body)); col = mix(col, vec3(1., .7, .32), core * .7);
        float a = clamp(body * 1.1, 0., 1.) * (.4 + .6 * uBurn) * smoothstep(.12, .55, vFace); // planes seen edge-on fade out
        gl_FragColor = vec4(col * .85, a * .62); /* twelve planes overlap: at .9 each the middle summed past white from the armchairs (1.5-2 m) */
      }`,
  });
  const fx = -W + .66, flames = new THREE.Group(); flames.name = 'living fire'; scene.add(flames);
  for (let i = 0; i < 6; i++) {
    const w = .62 + (i % 3) * .14, hgt = .85 + (i % 2) * .3, z = HEARTH - .6 + i * .24 + (Math.random() - .5) * .08;
    for (const r of [0, Math.PI / 2]) { const m = flameMat.clone(); m.uniforms.uT = U.t; m.uniforms.uSeed = { value: i * 1.37 + r }; const q = new THREE.Mesh(new THREE.PlaneGeometry(w, hgt), m); q.position.set(fx + (i % 2) * .1, .34 + hgt / 2, z); q.rotation.y = r + (Math.random() - .5) * .3; q.renderOrder = 3; flames.add(q); }
  }
  const coalMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, .35, .06), transparent: true, opacity: .55, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, depthWrite: false });
  const coals = new THREE.Mesh(new THREE.PlaneGeometry(.75, 1.7).rotateX(-Math.PI / 2), coalMat); coals.position.set(fx + .05, .36, HEARTH); flames.add(coals);
  // embers: a few sparks that rise, drift and go out
  const NE = 60, ePos = new Float32Array(NE * 3), eLife = new Float32Array(NE), eVel = new Float32Array(NE * 3);
  const eGeo = new THREE.BufferGeometry(); eGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3));
  const eMat = new THREE.PointsMaterial({ color: new THREE.Color(1.6, .55, .12), size: .022, transparent: true, opacity: .9, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor });
  const embers = new THREE.Points(eGeo, eMat); embers.frustumCulled = false; flames.add(embers);
  const spark = (i) => { ePos[i * 3] = fx + (Math.random() - .3) * .25; ePos[i * 3 + 1] = .45 + Math.random() * .3; ePos[i * 3 + 2] = HEARTH + (Math.random() - .5) * 1.2; eVel[i * 3] = (Math.random() - .2) * .12; eVel[i * 3 + 1] = .35 + Math.random() * .6; eVel[i * 3 + 2] = (Math.random() - .5) * .15; eLife[i] = .6 + Math.random() * 1.8; };
  for (let i = 0; i < NE; i++) { spark(i); eLife[i] *= Math.random(); }
  // the light: library.js writes a regular flicker every frame; we keep its value and replace it with an irregular one
  let libI = 24, flick = 1, flickV = 0;
  Object.defineProperty(fireLight, 'intensity', { get: () => libFire(), set: (v) => { libI = v; }, configurable: true });
  const libFire = () => (24 * out.burn * .85 + 3) * flick;
  const fireBase = fireLight.color.clone(), emberCol = new THREE.Color('#ff4a12');

  /* ---------- dust in the skylight's sun ---------- */
  const ND = reduce || !MOOD ? 0 : 420, dPos = new Float32Array(ND * 3), dSeed = new Float32Array(ND);
  for (let i = 0; i < ND; i++) { dPos[i * 3] = (Math.random() - .5) * 4.5; dPos[i * 3 + 1] = 1 + Math.random() * 9; dPos[i * 3 + 2] = (Math.random() - .5) * 2 * (L - 3); dSeed[i] = Math.random() * 100; }
  const dGeo = new THREE.BufferGeometry(); dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  const dTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'), r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, 'rgba(255,240,215,1)'); r.addColorStop(1, 'rgba(255,240,215,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
  const dMat = new THREE.PointsMaterial({ map: dTex, color: '#fff1d6', size: .035, transparent: true, opacity: .32, depthWrite: false, sizeAttenuation: true });
  const dust = new THREE.Points(dGeo, dMat); dust.frustumCulled = false; if (ND) scene.add(dust);

  /* ---------- contact shadows: tables, chairs and armchairs touch the floor ---------- */
  const sTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 8, 64, 64, 64); r.addColorStop(0, 'rgba(0,0,0,.55)'); r.addColorStop(.6, 'rgba(0,0,0,.25)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
  const sMat = new THREE.MeshBasicMaterial({ map: sTex, transparent: true, depthWrite: false, opacity: .8, polygonOffset: true, polygonOffsetFactor: -2 });
  const shadows = new THREE.Group(); shadows.name = 'contact shadows'; scene.add(shadows);
  const blobs = new Map(), blob = (x, z, w, d, r = 0, op = .8) => { const g = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).rotateY(r).translate(x, .006, z); (blobs.get(op) || blobs.set(op, []).get(op)).push(g); }; /* one merged mesh per opacity: a mesh per blob cost ~90 draw calls a frame (the phone's main cost) */
  for (const [x0, x1, z0, z1] of lib.SOLID || []) { const w = x1 - x0, d = z1 - z0; if (w > 2.4 || d > 4.2 || w < .3) continue; blob((x0 + x1) / 2, (z0 + z1) / 2, w + .5, d + .5); }
  for (const [x, z, r] of lib.CIRC || []) blob(x, z, r * 3, r * 3, 0, .55);
  for (const [x, z] of [[-5.15, -1.95], [-5.15, -.65], [-5.15, .7], [-5.15, 2], [-6.6, -5], [-6.6, 5]]) blob(x, z, 1.35, 1.35, 0, .9);
  for (const [op, gs] of blobs) { const pos = [], uv = [], idx = []; let n = 0; for (const g of gs) { pos.push(...g.attributes.position.array); uv.push(...g.attributes.uv.array); for (const i of g.index.array) idx.push(i + n); n += g.attributes.position.count; g.dispose(); } const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); mg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); mg.setIndex(idx); mg.computeBoundingSphere(); const m = new THREE.Mesh(mg, op === .8 ? sMat : Object.assign(sMat.clone(), { opacity: op })); m.frustumCulled = false; shadows.add(m); }

  /* ---------- lamp bulbs that glow inside their shades; the shades themselves less blown out ---------- */
  scene.traverse((o) => { const m = o.material; if (o.isMesh && m && m.isMeshBasicMaterial && m.side === THREE.DoubleSide && !m.map && m.color.r > 1.1 && m.color.b < m.color.r * .6) m.color.setRGB(1.12, .86, .5); });
  const bulbM = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.0, 1.2) }), bulbs = new Map();
  for (const o of ctx.lit) { const b = new THREE.Mesh(new THREE.SphereGeometry(.035, 12, 8), LIFE ? bulbM.clone() : bulbM); b.position.set(o.x + o.s * .2, 1.24, o.z); scene.add(b); bulbs.set(o, b); }

  /* ---------- reading lamps you can switch: shade, bulb and the desk's share of the four pooled lamp lights dim together ---------- */
  const lampRecs = [];
  if (LIFE) {
    // in first person the lamp answers only when you look right at it: its centre sits beside the book, and reading must stay the easy thing to do
    const ray = new THREE.Raycaster(), fwd = V(); ray.far = 2.6;
    const aimed = (shade) => { const cam = ctx.camera; if (!ctx.FP || !cam) return true; cam.getWorldDirection(fwd); ray.set(cam.position, fwd); return ray.intersectObject(shade, false).length > 0; };
    const shadeOff = new THREE.Color(.36, .32, .26), bulbOff = new THREE.Color(.3, .26, .2), shades = [], pooled = [];
    scene.traverse((o) => { const m = o.material; if (o.isMesh && m?.isMeshBasicMaterial && !m.map && m.side === THREE.DoubleSide && o.geometry.type === 'CylinderGeometry') { o.geometry.computeBoundingSphere(); shades.push(o); }
      if (o.isPointLight && o !== fireLight) pooled.push(o); });
    for (const o of ctx.lit) {
      const lx = o.x + o.s * .2, shade = shades.find((m) => { const c = m.geometry.boundingSphere.center; return Math.abs(c.x - lx) < .05 && Math.abs(c.z - o.z) < .05 && Math.abs(c.y - 1.28) < .1; });
      if (!shade) continue; shade.material = shade.material.clone(); // the lit shades share one material: each lamp gets its own so one can go out
      const slug = o.essay.slug, bulb = bulbs.get(o), saved = state.desk?.(slug)?.lamp;
      const r = { o, slug, shade, bulb, on: saved !== false, k: saved === false ? 0 : 1, shadeOn: shade.material.color.clone(), bulbOn: bulb.material.color.clone(), lx: o.x - o.s * .15 };
      r.paint = () => { shade.material.color.copy(shadeOff).lerp(r.shadeOn, r.k); bulb.material.color.copy(bulbOff).lerp(r.bulbOn, r.k * r.k); }; r.paint();
      lampRecs.push(r);
      if (ix) ix.add({ get id() { return `lamp:${slug}:${r.on ? 'on' : 'off'}`; }, objects: [shade, bulb], at: V(lx, 1.28, o.z), dist: 1.8, enabled: () => aimed(shade), // the id carries on/off so the prompt redraws with the new words
        actions: [{ key: 'KeyE', get label() { return r.on ? 'Turn the lamp off' : 'Turn the lamp on'; }, run: () => { r.on = !r.on; sfx.click?.(V(lx, 1.1, o.z)); state.setDesk?.(slug, { lamp: r.on }); } }] });
    }
    // library.js moves the four pooled lights to the four nearest lit desks every frame; each reads its brightness from the desk it lands on
    for (const l of pooled) { let base = l.intensity; Object.defineProperty(l, 'intensity', { configurable: true, set: (v) => { base = v; },
      get: () => { for (const r of lampRecs) if (Math.abs(l.position.x - r.lx) < .02 && Math.abs(l.position.z - r.o.z) < .02) return base * r.k; return base; } }); }
  }

  /* ---------- the grade: the photos' colour, the visitor's time of day, a fine grain, a soft vignette ---------- */
  const grade = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uT: U.t, uWarm: { value: new THREE.Vector3(1, 1, 1) }, uLift: { value: 0 }, uGrain: { value: reduce ? .012 : .022 }, uVig: { value: .22 }, uDusk: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uT, uLift, uGrain, uVig, uDusk; uniform vec3 uWarm; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){ vec4 c = texture2D(tDiffuse, vUv); vec3 col = c.rgb * uWarm + uLift;
        float l = dot(col, vec3(.299, .587, .114)); col = mix(vec3(l), col, 1.04); // a touch richer
        col = mix(col, col * .84 + max(col - .62, 0.) * .3, uDusk); // evening: the photographed daylight in the walls sinks a little; lamps and fire keep their highlights
        vec2 d = vUv - .5; col *= 1. - uVig * smoothstep(.25, .85, dot(d, d) * 2.2);
        col += (h(vUv * vec2(1920., 1080.) + fract(uT * 7.) * 91.) - .5) * uGrain;
        gl_FragColor = vec4(col, c.a); }`,
  });
  const comp = ctx.composer; if (comp?.passes) { const i = comp.passes.findIndex((p) => p.constructor?.name === 'OutputPass'); comp.insertPass(grade, i >= 0 ? i : comp.passes.length); } grade.enabled = MOOD;
  // time of day from the visitor's clock: noon neutral, golden late afternoon, blue dusk with the lamps brighter
  const lamps = []; scene.traverse((o) => { if (o.isSprite && o.material.blending === THREE.AdditiveBlending) lamps.push([o, o.material.opacity]); });
  const lights = []; scene.traverse((o) => { if (o.isDirectionalLight || o.isHemisphereLight) lights.push([o, o.intensity]); });
  function daylight() {
    if (!MOOD) { out.dayMul = 1; out.dusk = 0; out.hour = new Date().getHours(); return; }
    const d = new Date(), hr = d.getHours() + d.getMinutes() / 60, q = new URLSearchParams(location.search).get('hour'), h = q != null ? +q : hr;
    const gold = Math.max(0, 1 - Math.abs(h - 17) / 3), dusk = h >= 19 || h < 6.5 ? 1 : h > 18 ? h - 18 : h < 7.5 ? 7.5 - h : 0, morning = Math.max(0, 1 - Math.abs(h - 9) / 2.5);
    grade.uniforms.uWarm.value.set(1 + .05 * gold - .06 * dusk, 1 + .01 * gold - .03 * dusk, 1 - .06 * gold + .07 * dusk + .03 * morning);
    grade.uniforms.uDusk.value = dusk; out.dayMul = 1 - .45 * dusk; for (const [o, i] of lights) o.intensity = i * out.dayMul;
    for (const [o, op] of lamps) o.material.opacity = Math.min(1, op * (1 + .6 * dusk));
    out.hour = h; out.dusk = dusk;
  }
  daylight(); setInterval(daylight, 60000);

  /* ---------- weather outside: clouds crossing the sun, felt as the sunlight easing and soft shade drifting down the aisle ---------- */
  const sun = lights.find(([o]) => o.isDirectionalLight && o.castShadow);
  const cloudU = { uT: U.t, uK: { value: 0 } }, cloudMat = new THREE.ShaderMaterial({ uniforms: cloudU, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3,
    vertexShader: 'varying vec2 vP; void main(){ vP = (modelMatrix * vec4(position,1.)).xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `uniform float uT, uK; varying vec2 vP;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){ vec2 p = vP * vec2(.16, .1) + vec2(-uT * .011, uT * .024);                       // big soft shapes, drifting along the hall at walking-pace/10
        float c = n(p) * .65 + n(p * 2.3 + 4.1) * .35, a = smoothstep(.5, .78, c) * uK;
        a *= (1. - smoothstep(2.4, 3.6, abs(vP.x))) * (1. - smoothstep(${(L - 4).toFixed(1)}, ${(L - 1).toFixed(1)}, abs(vP.y))); // only the open aisle under the skylight
        gl_FragColor = vec4(.02, .025, .04, a); }` });
  const clouds = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 2 * L).rotateX(-Math.PI / 2), cloudMat); clouds.position.y = .009; clouds.renderOrder = 1; clouds.name = 'cloud shade'; clouds.visible = LIFE && MOOD && !reduce; scene.add(clouds);
  const cover = (t) => .5 + .5 * (Math.sin(t * .041) * .55 + Math.sin(t * .0173 + 1.9) * .3 + Math.sin(t * .0071 + .4) * .15); // 0 clear, 1 a cloud on the sun: periods of 2.5-15 minutes, never in step

  /* ---------- now and then a page on one of the open books lifts in a draught and settles ---------- */
  const leaves = [];
  if (LIFE) for (const o of ctx.lit) { const bk = o.mesh?.parent, right = bk?.children.find((c) => c.isMesh && c.material?.isMeshLambertMaterial && c.material.side === THREE.DoubleSide && (c.geometry.computeBoundingBox(), c.geometry.boundingBox.min.x > -.01)); // the right-hand page
    if (!right) continue; const hinge = new THREE.Group(), leaf = new THREE.Mesh(right.geometry, right.material); hinge.position.z = .002; hinge.add(leaf); hinge.visible = false; bk.add(hinge); leaves.push({ o, hinge, t: -1, amp: 0 }); }
  let stirAt = 20 + Math.random() * 40;
  function pages(dt) {
    if (!leaves.length || reduce) return;
    if ((stirAt -= dt) < 0) { stirAt = 20 + Math.random() * 40; const L0 = leaves[Math.floor(Math.random() * leaves.length)];
      if (L0.t < 0 && !ctx.reader?.open) { L0.t = 0; L0.amp = .28 + Math.random() * .35; L0.dur = 1.8 + Math.random() * 1.2; L0.hinge.visible = true;
        const eye = ctx.camera?.position || ctx.pos; if (eye && eye.distanceTo(L0.o.book) < 6) sfx.paper(L0.o.book, .22); } }
    for (const q of leaves) { if (q.t < 0) continue; q.t += dt; const u = q.t / q.dur;
      if (u >= 1) { q.t = -1; q.hinge.visible = false; q.hinge.rotation.y = 0; continue; }
      q.hinge.rotation.y = -q.amp * Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.15)), 2) * (1 + .12 * Math.sin(q.t * 11)); } // up quick, a flutter, down slower
  }

  /* ---------- sound that knows where you are ---------- */
  let ambT = 0;
  function ambience(dt) {
    if ((ambT += dt) < .4) return; ambT = 0; // a few times a second is plenty for a slow room tone (and keeps audio automation events from piling up)
    const m = snd.mix; if (!m?.hush || !snd.ctx) return; const p = ctx.pos, up = (ctx.lvl || 0) > 0 || p.y > 3, endRoom = Math.abs(p.z) > L - .5, nearFire = Math.hypot(p.x - fx, p.z - HEARTH) < 4.5, t = snd.ctx.currentTime;
    m.hush.gain.setTargetAtTime(endRoom ? .011 : up ? .014 : .018, t, 1.2); m.air.gain.setTargetAtTime(up ? .0042 : endRoom ? .0016 : .0024, t, 1.2);
    m.roar.gain.setTargetAtTime(.1 * (.25 + .75 * out.burn), t, 2); snd.crackle = .3 + .7 * out.burn * (nearFire ? 1 : .8);
  }

  /* ---------- easter egg: one worn book, pulled out a little further than the rest ---------- */
  // NOTE for Ethan: the note's words below are a placeholder. Replace NOTE_TEXT with your own.
  const NOTE_TEXT = 'You found the worn one. This is where the unpublished drafts will live: the half-finished essays, the ones still arguing with me. Come back later.';
  const wx = W - .82, wz = 12.35, worn = new THREE.Group(); worn.position.set(wx, .7, wz); worn.rotation.y = -Math.PI / 2; scene.add(worn);
  const spineTex = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#7a5038'; g.fillRect(0, 0, 64, 256); g.fillStyle = 'rgba(235,205,160,.22)'; g.fillRect(0, 60, 64, 110); /* rubbed pale where hands have pulled it */
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${200 + Math.random() * 40},${170 + Math.random() * 30},${130},${Math.random() * .08})`; g.fillRect(Math.random() * 64, Math.random() * 256, 2 + Math.random() * 6, 1 + Math.random() * 3); }
    g.fillStyle = '#c9a25a'; g.fillRect(6, 30, 52, 3); g.fillRect(6, 220, 52, 3); g.save(); g.translate(40, 128); g.rotate(-Math.PI / 2); g.font = '18px Georgia'; g.fillStyle = '#d8b878'; g.textAlign = 'center'; g.fillText('Drafts', 0, 0); g.restore();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const wMat = [new THREE.MeshLambertMaterial({ color: '#4a2e22' }), new THREE.MeshLambertMaterial({ color: '#4a2e22' }), new THREE.MeshLambertMaterial({ color: '#efe2c4' }), new THREE.MeshLambertMaterial({ color: '#efe2c4' }), new THREE.MeshLambertMaterial({ map: spineTex, emissive: '#1a0d06' }), new THREE.MeshLambertMaterial({ color: '#4a2e22' })];
  const wb = new THREE.Mesh(new THREE.BoxGeometry(.045, .27, .2), wMat); wb.position.set(0, .135, .03); worn.add(wb);
  let pulled = 0, pullTo = 0;
  const note = document.createElement('dialog'); note.className = 'play-note-dialog'; note.setAttribute('aria-label', 'A note in the worn book');
  note.innerHTML = `<p></p><button type="button" class="close">Put it back</button>`; note.querySelector('p').textContent = NOTE_TEXT; document.body.append(note);
  note.querySelector('.close').onclick = () => note.close(); note.addEventListener('close', () => { pullTo = 0; sfx.paper(worn.position, .6); });
  if (ix) ix.add({ id: 'worn-book', objects: [worn], at: worn.position.clone().add(V(0, .14, 0)), dist: 1.9,
    actions: [{ key: 'KeyE', label: 'Pull out the worn book', run: () => { pullTo = 1; sfx.paper(worn.position, .8); state.see('worn-book'); setTimeout(() => note.showModal(), reduce ? 0 : 650); } }] });

  /* ---------- easter egg: sit by the fire a full minute; it burns down and someone joins you ---------- */
  let sitT = 0, burnTo = 1, cat = null, catOn = 0, purrT = 0;
  function makeCat(x, z, r, y = .47) {
    const g = new THREE.Group(), fur = new THREE.MeshLambertMaterial({ color: '#5a4a3e' }), dark = new THREE.MeshLambertMaterial({ color: '#2e241d' }), pink = new THREE.MeshLambertMaterial({ color: '#b07a6c' });
    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), fur); body.scale.set(.2, .1, .15); body.position.y = .1; g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(.075, 14, 10), fur); head.position.set(.15, .09, .08); head.scale.set(1, .85, 1); g.add(head);
    for (const s of [-1, 1]) { const ear = new THREE.Mesh(new THREE.ConeGeometry(.026, .05, 4), dark); ear.position.set(.15 + s * .03, .16, .08 + s * .02); ear.rotation.z = -s * .25; g.add(ear); }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(.008, 6, 4), pink); nose.position.set(.2, .085, .14); g.add(nose);
    const tail = new THREE.Mesh(new THREE.TorusGeometry(.17, .022, 8, 20, Math.PI * 1.1), fur); tail.rotation.x = Math.PI / 2; tail.position.set(0, .05, 0); tail.rotation.z = 1.4; g.add(tail);
    for (let i = 0; i < 4; i++) { const st = new THREE.Mesh(new THREE.TorusGeometry(.12 + i * .02, .006, 4, 12, 1.2), dark); st.rotation.set(Math.PI / 2, 0, -.6 + i * .25); st.position.y = .175 - i * .01; st.scale.set(1, 1, .3); g.add(st); }
    g.position.set(x, y, z); g.rotation.y = r; g.scale.setScalar(.001); g.traverse((c) => { c.castShadow = true; }); scene.add(g); g.userData.breathe = body; return g;
  }
  function fireside(dt) {
    const s = ctx.sit, settled = s && !s.out && s.k > .97;
    sitT = settled ? sitT + dt : Math.max(0, sitT - dt * 3);
    if (sitT > 60 && burnTo === 1) { burnTo = 0; ui?.toast('The fire settles to embers'); }
    if (!s && burnTo === 0 && sitT === 0) burnTo = 1; // stand up: someone puts another log on
    out.burn += (burnTo - out.burn) * Math.min(1, dt / (burnTo < out.burn ? 9 : 14));
    if (burnTo === 0 && out.burn < .45 && !cat) { const other = ctx.SEATS.find((q) => q !== s?.s) || ctx.SEATS[1]; cat = makeCat(-ctx.W + 1.3, ctx.HEARTH + .85, -.5, .1); /* on the hearth stone, in the seated view (the other chair's seat sat behind its own backrest) */ void other; state.see('cat'); }
    if (cat) { catOn += ((burnTo === 0 ? 1 : 0) - catOn) * Math.min(1, dt * (burnTo === 0 ? .8 : 1.5)); cat.scale.setScalar(Math.max(.001, catOn));
      if (!reduce) cat.userData.breathe.scale.y = .1 * (1 + .04 * Math.sin(performance.now() / 650));
      if (catOn > .9 && (purrT -= dt) < 0) { purrT = 3 + Math.random() * 2; sfx.purr(cat.position, 2.6); }
      if (catOn < .01 && burnTo === 1) { scene.remove(cat); cat = null; } }
  }

  function frame(dt, t) {
    U.t.value = reduce ? 1.5 : t;
    // fire light: a slow breathing plus a jittery spring, never the same twice
    if (!reduce) { flickV += ((.86 + Math.random() * .28) - flick) * 14 * dt - flickV * 4 * dt; flick += flickV * dt * 6; flick = Math.max(.7, Math.min(1.25, flick)); }
    fireLight.color.copy(fireBase).lerp(emberCol, 1 - out.burn);
    for (const q of flames.children) if (q.material.uniforms?.uBurn) q.material.uniforms.uBurn.value = out.burn;
    coalMat.opacity = .45 + .35 * (1 - out.burn) + .08 * Math.sin(t * 1.3);
    if (!reduce) { const rate = out.burn; for (let i = 0; i < NE; i++) { eLife[i] -= dt; if (eLife[i] <= 0) { if (Math.random() < rate) spark(i); else { ePos[i * 3 + 1] = -5; eLife[i] = .5; } continue; }
      eVel[i * 3] += (Math.random() - .5) * dt * .8; eVel[i * 3 + 2] += (Math.random() - .5) * dt * .8; ePos[i * 3] += eVel[i * 3] * dt; ePos[i * 3 + 1] += eVel[i * 3 + 1] * dt; ePos[i * 3 + 2] += eVel[i * 3 + 2] * dt; }
      eGeo.attributes.position.needsUpdate = true; }
    // dust: drifting slowly, brighter where the sun from the skylight reaches (the middle of the hall)
    if (ND) { for (let i = 0; i < ND; i++) { const s = dSeed[i]; dPos[i * 3] += Math.sin(t * .13 + s) * .0009; dPos[i * 3 + 1] += (Math.sin(t * .09 + s * 1.7) * .0006 - .00025); dPos[i * 3 + 2] += Math.cos(t * .11 + s) * .0009; if (dPos[i * 3 + 1] < .8) dPos[i * 3 + 1] = 10; }
      dGeo.attributes.position.needsUpdate = true; dMat.opacity = .3 * (1 - .7 * (out.dusk || 0)); }
    pulled += (pullTo - pulled) * Math.min(1, dt * 6); worn.position.x = wx - pulled * .12; worn.rotation.z = pulled * .12;
    fireside(dt); ambience(dt);
    if (LIFE) { for (const r of lampRecs) { const want = r.on ? 1 : 0; if (r.k !== want) { r.k = reduce ? want : Math.abs(want - r.k) < .004 ? want : r.k + (want - r.k) * Math.min(1, dt * (r.on ? 7 : 4)); r.paint(); } } // a filament: on quickly, off with a short fade
      const c = MOOD ? cover(t + 200) : 0; if (sun) sun[0].intensity = sun[1] * (out.dayMul ?? 1) * (1 - .22 * c); cloudU.uK.value = .14 * c * (1 - (out.dusk || 0)); out.cloud = c;
      pages(dt); }
  }
  void libI; // library.js's own flicker value, kept so the property stays writable
  if (!ui) { let last = performance.now(); const loop = (now) => { const dt = Math.min(.1, (now - last) / 1000); last = now; frame(dt, now / 1000); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
  return Object.assign(out, { frame, grade, flames, dust, shadows, lamps: lampRecs, leaves, clouds, stir: () => { stirAt = 0; }, worn }), Object.defineProperties(out, { sitT: { get: () => sitT, configurable: true }, cat: { get: () => !!cat, configurable: true } }), out;
}
