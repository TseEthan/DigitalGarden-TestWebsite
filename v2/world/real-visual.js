// The visual pass for the hyper-real look (2026-12-24): what real light does in a sunlit hall, kept bright and sharp.
//   - one shared environment map, rendered once from the middle of the hall after the photos are in: the floor, brass, iron rails,
//     the leather armchairs and the reading chairs become PBR materials that reflect the room; the desks get a faint varnish reflection
//   - normal maps cut from each swatch's own photo (marble veining, leather grain, wood grain), so light catches the surface
//   - the sun's shadow fitted tightly to the hall, its direction shared with the sky shader in paint-pilot.js
//   - bloom only on true light sources (bulbs, fire, the sun in the laylight, Rowan's powered form): higher threshold, small radius
//   - one subtle grade: warm highlights, slightly cool shadows with their detail kept; no grain, no vignette, no change in brightness
//   - dust that drifts only where the sun actually falls (each mote samples the sun's own shadow map), and page dust when a book opens
// Everything here is the hyper-real look only. ?vis=0 turns the whole pass off for comparisons.
import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export function initVisual({ scene, renderer, composer, camera, M, sun, bloom, pilot, reduce, people }) {
  const Q = new URLSearchParams(location.search), on = (k) => Q.get(k) !== '0';
  const PHONE = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 600;
  const out = { mats: {}, stats: {} };

  /* ---------- the sun: direction shared with the sky, shadow fitted to the hall ---------- */
  const sd = sun.position.clone().sub(sun.target.position).normalize();
  if (pilot?.U?.uSunD) pilot.U.uSunD.value.copy(sd);
  if (on('fit')) {
    const lc = new THREE.Matrix4().lookAt(sun.position, sun.target.position, new THREE.Vector3(0, 1, 0)).invert(), p = new THREE.Vector3();
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const x of [-9.4, 9.4]) for (const y of [-.2, 17.6]) for (const z of [-26.5, 26.5]) { p.set(x, y, z).sub(sun.position).applyMatrix4(lc); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
    Object.assign(sun.shadow.camera, { left: x0 - .3, right: x1 + .3, bottom: y0 - .3, top: y1 + .3, near: Math.max(.5, -z1 - 1), far: -z0 + 1 }); sun.shadow.camera.updateProjectionMatrix();
    if (PHONE) { sun.shadow.mapSize.set(1024, 1024); sun.shadow.map?.dispose(); sun.shadow.map = null; }
    sun.shadow.radius = PHONE ? 2.5 : 3; renderer.shadowMap.needsUpdate = true;
    out.stats.shadowBox = [+(x1 - x0).toFixed(1), +(y1 - y0).toFixed(1)];
  }
  scene.traverse((o) => { if (o.isPointLight && PHONE) o.castShadow = false; }); // no lamp shadows on phones (none cast today; kept so it stays that way)

  /* ---------- bloom: only what is brighter than white ---------- */
  if (bloom && on('bloomfix')) { bloom.threshold = 1.15; bloom.radius = .3; bloom.strength = .3; }

  /* ---------- the grade ---------- */
  let grade = null;
  if (on('grade')) {
    grade = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uK: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uK; varying vec2 vUv;
        void main(){ vec4 t = texture2D(tDiffuse, vUv); vec3 c = t.rgb; float l = dot(c, vec3(.2126, .7152, .0722));
          float hi = smoothstep(.25, 1.4, l), lo = 1. - smoothstep(.02, .3, l);
          vec3 g = c * mix(vec3(1.), vec3(1.03, 1.005, .96), hi * uK) * mix(vec3(1.), vec3(.965, .99, 1.04), lo * uK); // warm light, cool shade
          g += vec3(.004, .005, .007) * lo * uK; // lift the deepest shade a touch so it keeps its detail
          float gl = dot(g, vec3(.2126, .7152, .0722)); g *= l / max(gl, 1e-4); // same brightness as before, pixel by pixel
          gl_FragColor = vec4(mix(vec3(l), g, 1. + .04 * uK), t.a); }`,
    });
    const i = composer.passes.findIndex((p) => p.isOutputPass || p.constructor?.name === 'OutputPass'); composer.insertPass(grade, i >= 0 ? i : composer.passes.length);
  }

  /* ---------- environment: one render of the hall from its middle ---------- */
  let env = null, cube = null;
  if (on('env')) {
    const rt = new THREE.WebGLCubeRenderTarget(PHONE ? 128 : 256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const cc = new THREE.CubeCamera(.1, 80, rt); cc.position.set(0, 2.1, 1.5); scene.add(cc);
    const hidden = []; for (const o of [people?.group].filter(Boolean)) { hidden.push([o, o.visible]); o.visible = false; }
    scene.traverse((o) => { if ((o.isPoints || o.isSprite) && o.visible) { hidden.push([o, true]); o.visible = false; } });
    cc.update(renderer, scene); for (const [o, v] of hidden) o.visible = v; scene.remove(cc);
    const pm = new THREE.PMREMGenerator(renderer); env = pm.fromCubemap(rt.texture).texture; pm.dispose(); cube = rt.texture;
  }

  /* ---------- normal maps cut from the swatches' own photographs ---------- */
  const SZ = PHONE ? 512 : 1024;
  function normalFrom(tex, k = 2) {
    const im = tex?.image; if (!im || !(im.width || im.videoWidth)) return null;
    const w = Math.min(SZ, im.width), h = Math.min(SZ, im.height), cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h), s = d.data, H = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) H[i] = (s[i * 4] * .3 + s[i * 4 + 1] * .59 + s[i * 4 + 2] * .11) / 255;
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
      const at = (a, b) => H[((b + h) % h) * w + ((a + w) % w)];
      const dx = (at(xx + 1, yy - 1) + 2 * at(xx + 1, yy) + at(xx + 1, yy + 1) - at(xx - 1, yy - 1) - 2 * at(xx - 1, yy) - at(xx - 1, yy + 1)) * k, dy = (at(xx - 1, yy + 1) + 2 * at(xx, yy + 1) + at(xx + 1, yy + 1) - at(xx - 1, yy - 1) - 2 * at(xx, yy - 1) - at(xx + 1, yy - 1)) * k;
      const l = Math.hypot(dx, dy, 1), o = (yy * w + xx) * 4; s[o] = (-dx / l * .5 + .5) * 255; s[o + 1] = (dy / l * .5 + .5) * 255; s[o + 2] = (1 / l * .5 + .5) * 255; s[o + 3] = 255; }
    x.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(cv); t.wrapS = tex.wrapS; t.wrapT = tex.wrapT; t.repeat.copy(tex.repeat); t.offset.copy(tex.offset); t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.colorSpace = THREE.NoColorSpace; return t;
  }

  /* ---------- PBR: the materials no photo paints (uFlat 2, and the floor, which is always left to its own texture) ---------- */
  const swap = (old, make) => { if (!old) return null; const m = make(old); m.userData = { ...old.userData }; let n = 0; scene.traverse((o) => { if (o.material === old) { o.material = m; n++; } }); for (const k in M) if (M[k] === old) M[k] = m; out.mats[old.userData.libKey || m.name] = n; return m; };
  if (on('pbr')) {
    const ei = (k) => (env ? k : 0);
    swap(M.floor, (o) => new THREE.MeshPhysicalMaterial({ name: 'floor', map: o.map, color: o.color.clone().multiplyScalar(1.02), roughness: .46, metalness: 0, specularIntensity: .45, envMap: env, envMapIntensity: ei(.55), /* honed marble: soft reflections of the room, no hot spots under the lamps */ normalMap: normalFrom(o.map, 1.6), normalScale: new THREE.Vector2(.35, .35) }));
    swap(M.brass, () => new THREE.MeshStandardMaterial({ name: 'brass', color: '#c99a4c', roughness: .36, metalness: 1, envMap: env, envMapIntensity: ei(1.15) }));
    swap(M.rod, () => new THREE.MeshStandardMaterial({ name: 'rod', color: '#3a3029', roughness: .5, metalness: .65, envMap: env, envMapIntensity: ei(.8) }));
    swap(M.iron, (o) => o.userData?.uFlat?.value > 1.75 ? new THREE.MeshStandardMaterial({ name: 'iron', color: '#2a201b', roughness: .55, metalness: .6, envMap: env, envMapIntensity: ei(.7) }) : o);
    swap(M.leather, (o) => new THREE.MeshPhysicalMaterial({ name: 'leather', map: o.map, color: '#e2d2cc', emissive: o.emissive.clone().multiplyScalar(.6), emissiveMap: o.emissiveMap, roughness: .55, metalness: 0, sheen: .18, sheenRoughness: .7, sheenColor: new THREE.Color('#b86a55'), clearcoat: .1, clearcoatRoughness: .5, specularIntensity: .6, envMap: env, envMapIntensity: ei(.28), normalMap: normalFrom(o.map, 2.4), normalScale: new THREE.Vector2(.45, .45) }));
    // the reading chairs (instanced, mahogany in the desks' grain)
    scene.traverse((o) => { const m = o.material; if (o.isInstancedMesh && m?.userData?.uFlat && m.userData.uFlat.value > 1.75 && m.map && m.color?.getHexString() === '8c705f') {
      const n = new THREE.MeshStandardMaterial({ name: 'chair', map: m.map, color: '#8c705f', roughness: .42, metalness: 0, envMap: env, envMapIntensity: ei(.6), normalMap: normalFrom(m.map, 1.8), normalScale: new THREE.Vector2(.4, .4) }); n.userData = { ...m.userData }; o.material = n; out.mats.chair = o.count; } });
    // the desks and gallery boards keep their projected sides; a faint varnish reflection and the grain's relief on their tops
    if (M.wood && cube) { Object.assign(M.wood, { envMap: cube, combine: THREE.MixOperation, reflectivity: .06, normalMap: normalFrom(M.wood.map, 1.6), normalScale: new THREE.Vector2(.3, .3), needsUpdate: true }); out.mats.wood = 'varnish'; }
  }

  /* ---------- dust in the sunbeams ---------- */
  const t0 = performance.now(), U = { uT: { value: 0 }, uSh: { value: null }, uShM: { value: sun.shadow.matrix }, uPR: { value: renderer.getPixelRatio() }, uCol: { value: new THREE.Color(1, .93, .8) } };
  let dust = null;
  if (Q.get('dust') === '1' && !reduce) { /* 2026-12-25: off by default (read as floating white specks); &dust=1 brings it back */
    const N = PHONE ? 380 : 1100, pos = new Float32Array(N * 3), seed = new Float32Array(N); let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < N; i++) { pos[i * 3] = (r() - .5) * 15.6; pos[i * 3 + 1] = .4 + r() * 12; pos[i * 3 + 2] = (r() - .5) * 39; seed[i] = r() * 100; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    const mat = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `uniform float uT, uPR; uniform mat4 uShM; uniform sampler2DShadow uSh; attribute float seed; varying float vA;
        void main(){ vec3 p = position; float t = uT;
          p += vec3(sin(t * .061 + seed) * .32 + sin(t * .17 + seed * 2.1) * .06, sin(t * .043 + seed * 1.7) * .22 - mod(t * (.004 + .006 * fract(seed * 3.7)) + seed, 1.) * .5, cos(t * .052 + seed * .7) * .32); // slow eddies, a slow settle
          vec4 sc = uShM * vec4(p, 1.); float lit = 0.;
          if (sc.x > 0. && sc.x < 1. && sc.y > 0. && sc.y < 1. && sc.z < 1.) lit = texture(uSh, vec3(sc.xy, sc.z - .0015));
          vec4 mv = modelViewMatrix * vec4(p, 1.); float dz = -mv.z;
          vA = lit * (.35 + .65 * fract(seed * 7.3)) * smoothstep(.35, 1.2, dz) * (1. - smoothstep(14., 26., dz)) * (.75 + .25 * sin(t * .9 + seed * 5.));
          gl_PointSize = (.018 + .02 * fract(seed * 13.1)) * 700. * uPR / max(dz, .3); gl_Position = projectionMatrix * mv; if (vA < .01) gl_Position = vec4(2., 2., 2., 1.); }`,
      fragmentShader: `uniform vec3 uCol; varying float vA; void main(){ vec2 d = gl_PointCoord - .5; float a = smoothstep(.5, .0, length(d)); gl_FragColor = vec4(uCol * a * vA * .85, 1.); }`,
    });
    dust = new THREE.Points(g, mat); dust.frustumCulled = false; dust.name = 'sun dust'; dust.renderOrder = 5; scene.add(dust);
  }

  /* ---------- page dust: a puff where you open a book ---------- */
  let puff = null, puffAt = -99;
  if (Q.get('dust') === '1' && !reduce) { /* 2026-12-25: off by default (read as floating white specks); &dust=1 brings it back */
    const N = 48, pos = new Float32Array(N * 3), vel = new Float32Array(N * 3); let s = 3; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < N; i++) { const a = r() * 6.283, e = r() * .9 + .1; vel[i * 3] = Math.cos(a) * .12 * e; vel[i * 3 + 1] = .05 + r() * .12; vel[i * 3 + 2] = Math.sin(a) * .12 * e; pos[i * 3] = (r() - .5) * .25; pos[i * 3 + 2] = (r() - .5) * .18; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('vel', new THREE.BufferAttribute(vel, 3));
    const PU = { uA: { value: 0 }, uPR: U.uPR };
    const mat = new THREE.ShaderMaterial({ uniforms: PU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `uniform float uA, uPR; attribute vec3 vel; varying float vA; void main(){ float t = uA; vec3 p = position + vel * (1. - exp(-t * 1.6)) / 1.6 * 2. + vec3(0., -.02 * t * t, 0.);
        vec4 mv = modelViewMatrix * vec4(p, 1.); vA = smoothstep(0., .15, t) * (1. - smoothstep(1.2, 3.2, t)); gl_PointSize = 9. * uPR / max(-mv.z, .2); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying float vA; void main(){ float a = smoothstep(.5, .0, length(gl_PointCoord - .5)); gl_FragColor = vec4(vec3(1., .95, .86) * a * vA * .35, 1.); }` });
    puff = new THREE.Points(g, mat); puff.frustumCulled = false; puff.visible = false; scene.add(puff); puff.userData.U = PU;
    const reader = document.getElementById('reader'), fwd = new THREE.Vector3();
    if (reader) new MutationObserver(() => { if (!reader.open) return; camera.getWorldDirection(fwd); puff.position.copy(camera.position).addScaledVector(fwd, .65); puff.position.y -= .25; puffAt = performance.now(); puff.visible = true; }).observe(reader, { attributes: true, attributeFilter: ['open'] });
  }

  /* ---------- per frame: one hook on an always-drawn object, no allocations ---------- */
  const tick = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial()); tick.frustumCulled = false; tick.name = 'visual tick';
  tick.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); tick.material.colorWrite = false; tick.material.depthWrite = false;
  tick.onBeforeRender = () => { const t = (performance.now() - t0) / 1000; U.uT.value = t; if (pilot?.U?.uSkyT) pilot.U.uSkyT.value = t; U.uPR.value = renderer.getPixelRatio();
    if (!U.uSh.value && sun.shadow.map?.depthTexture) U.uSh.value = sun.shadow.map.depthTexture;
    if (puff?.visible) { const a = (performance.now() - puffAt) / 1000; puff.userData.U.uA.value = a; if (a > 3.4) puff.visible = false; } };
  scene.add(tick);

  out.grade = grade; out.dust = dust; out.env = env; out.U = U;
  return out;
}
