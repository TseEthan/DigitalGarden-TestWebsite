// The memory sea: tens of thousands of points of light riding a slow ocean swell, after the "memory sea" on the original HORUS page.
// Real physics on the graphics card: every point has a velocity, a spring to its place on the wave, water drag, and a push from the cursor. Clicking does nothing.
import * as T from 'three';
import { GPUComputationRenderer } from 'three/addons/misc/GPUComputationRenderer.js';
const COMMON = `uniform sampler2D tBase; uniform float t;
  // where a point belongs right now: it drifts with the current, wrapped inside the view, and rides four rolling (Gerstner) waves
  vec3 home(vec4 b, out float crest){ float s = fract(b.y - t * .0032), z = 5.5 - 31. * pow(s, 1.3), wide = 4.2 + (6. - z) * .5, u = fract(b.x + t * (.0022 + b.z * .003)); vec3 p = vec3((u * 2. - 1.) * wide, 0., z), o = vec3(0.); float h = 0.;
    vec2 q = p.xz; float f;
    f = dot(q, vec2(.42, .78)) - t * .42; o.xz += vec2(.42, .78) * cos(f) * .26; h += sin(f) * .27;
    f = dot(q, vec2(-1.05, .72)) - t * .55; o.xz += vec2(-.82, .56) * cos(f) * .09; h += sin(f) * .11;
    f = dot(q, vec2(1.7, 1.5)) - t * .8; o.xz += vec2(.75, .66) * cos(f) * .045; h += sin(f) * .055;
    f = dot(q, vec2(-.6, 3.4)) - t * 1.05; h += sin(f) * .025; crest = clamp(h / .44 * .5 + .5, 0., 1.);
    p += o; p.y = -.42 + h; if (b.z > .9) { float e = (b.z - .9) * 10.; p.y += .06 + e * e * .8 + sin(t * .35 + b.w * 40.) * .08; } return p; }`;
export function makeSea(ren, small) {
  const N = small ? 144 : 288, M = N * N, gpu = new GPUComputationRenderer(N, N, ren), base = gpu.createTexture(), B = base.image.data;
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < M; i++) { B[i * 4] = (i * .7548776662466927 + rnd() * .003) % 1; B[i * 4 + 1] = (i * .5698402909980532 + rnd() * .003) % 1; B[i * 4 + 2] = rnd(); B[i * 4 + 3] = rnd(); }
  base.needsUpdate = true;
  const pos = gpu.createTexture(), vel = gpu.createTexture(); pos.image.data.fill(0); vel.image.data.fill(0);
  const U = { t: { value: 0 }, dt: { value: 1 / 60 }, tBase: { value: base }, VP: { value: new T.Matrix4() }, R: { value: new T.Vector3() }, Up: { value: new T.Vector3() }, uM: { value: new T.Vector4(0, 0, 0, 1) }, uV: { value: new T.Vector2() } };
  // tP holds how far each point has been carried from its place on the wave; tV its velocity
  const vV = gpu.addVariable('tV', COMMON + `uniform float dt; uniform mat4 VP; uniform vec3 R, Up; uniform vec4 uM; uniform vec2 uV;
    void main(){ vec2 q = gl_FragCoord.xy / resolution.xy; vec4 b = texture2D(tBase, q); vec3 d = texture2D(tP, q).xyz, v = texture2D(tV, q).xyz; float c; vec3 p = home(b, c) + d;
      vec3 a = -d * (5. + b.w * 4.) - v * (2.1 + b.w);                                  // spring home, water drag
      vec4 k = VP * vec4(p, 1.); if (k.w > .5) { vec2 g = (k.xy / k.w - uM.xy) * vec2(uM.w, 1.); float r = length(g), f = exp(-r*r/.026) * uM.z, sp = min(length(uV), 3.); vec2 o = g / max(r, .02) * (.5 + sp * 1.5) + uV * 1.1;   // the hand: it parts the water and drags it along
        a += (R * o.x + Up * o.y) * f * min(k.w, 16.) * .2 * 4.6; }
      v += a * dt; float l = length(v); if (l > 6.) v *= 6. / l; gl_FragColor = vec4(v, 1.); }`, vel);
  const vP = gpu.addVariable('tP', 'uniform float dt; void main(){ vec2 q = gl_FragCoord.xy / resolution.xy; gl_FragColor = vec4(texture2D(tP, q).xyz + texture2D(tV, q).xyz * dt, 1.); }', pos);
  gpu.setVariableDependencies(vV, [vV, vP]); gpu.setVariableDependencies(vP, [vV, vP]); Object.assign(vV.material.uniforms, U); vP.material.uniforms.dt = U.dt; const bad = gpu.init(); if (bad) console.error(bad);
  const g = new T.BufferGeometry(), uv = new Float32Array(M * 3); for (let i = 0; i < M; i++) { uv[i * 3] = (i % N + .5) / N; uv[i * 3 + 1] = ((i / N | 0) + .5) / N; } g.setAttribute('position', new T.BufferAttribute(uv, 3));
  const D = { ...U, tP: { value: null }, tV: { value: null }, px: { value: 900 }, glow: { value: 1 }, warm: { value: new T.Color('#ffdcb4') }, gold: { value: new T.Color('#f3bf72') } };
  const m = new T.ShaderMaterial({ uniforms: D, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: COMMON + `uniform sampler2D tP, tV; uniform float px, glow; varying float vA, vG; void main(){ vec4 b = texture2D(tBase, position.xy); float c; vec3 p = home(b, c) + texture2D(tP, position.xy).xyz; float s = fract(b.y - t * .0032), sp = length(texture2D(tV, position.xy).xyz);
      vec4 e = viewMatrix * vec4(p, 1.); float d = -e.z, size = (.011 + .016 * b.w * b.w + .010 * c * c) * px * 1.85 / max(d, .5); gl_Position = projectionMatrix * e; gl_PointSize = clamp(size, 1.4, 9. * px / 900.);
      float keep = min(1., size / 1.4), ends = smoothstep(0., .05, s) * smoothstep(1., .72, s) * smoothstep(1.6, 3.6, d); vG = clamp(sp * .4 - .06, 0., 1.);
      vA = ends * keep * keep * mix(1., .55, smoothstep(9., 26., d)) * (.26 + 1.05 * pow(c, 2.2)) * (.8 + .2 * sin(t * .9 + b.w * 60.)) * glow + vG * ends * .55; if (b.z > .9) vA = ends * keep * .3 * glow; }`,
    fragmentShader: `uniform vec3 warm, gold; varying float vA, vG; void main(){ float r = length(gl_PointCoord - .5) * 2.; float a = smoothstep(1., .15, r) * vA; if (a < .004) discard; gl_FragColor = vec4(mix(warm, gold, vG) * a, 1.);
      #include <colorspace_fragment>
    }` });
  const mesh = new T.Points(g, m); mesh.frustumCulled = false; mesh.renderOrder = -3;
  const last = { x: 0, y: 0, on: false }, V = U.uV.value, e = new T.Matrix4(); let acc = 0;
  const one = h => { U.dt.value = h; U.t.value += h; gpu.compute(); };
  for (let i = 0; i < 4; i++) one(1 / 60);
  function show() { D.tP.value = gpu.getCurrentRenderTarget(vP).texture; D.tV.value = gpu.getCurrentRenderTarget(vV).texture; } show();
  // hand: { x, y } on screen from -1 to 1, on: whether a cursor is there
  return { mesh, update(dt, cam, hand, bright, still) { D.px.value = ren.domElement.height; D.glow.value = bright; if (still || dt <= 0) return;
    const a = cam.aspect; if (hand.on && last.on) { V.x += ((hand.x - last.x) * a / dt - V.x) * .3; V.y += ((hand.y - last.y) / dt - V.y) * .3; } else V.multiplyScalar(.85); const l = V.length(); if (l > 4) V.multiplyScalar(4 / l);
    U.uM.value.set(hand.x, hand.y, U.uM.value.z + ((hand.on ? 1 : 0) - U.uM.value.z) * .12, a); last.x = hand.x; last.y = hand.y; last.on = hand.on;
    cam.updateMatrixWorld(); U.VP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); e.copy(cam.matrixWorld); U.R.value.setFromMatrixColumn(e, 0); U.Up.value.setFromMatrixColumn(e, 1);
    acc = Math.min(acc + dt, .05); while (acc >= 1 / 60) { one(1 / 60); acc -= 1 / 60; } show(); } }; }
