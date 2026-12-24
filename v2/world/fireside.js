// The fireside still (painted look, with the v2 avatar). Once he has sat down by the fire, a hard cut to a painting of him reading
// there: up close, a painting holds up where the 3D figure can't. It was painted over a render from beside this armchair, so the cut
// keeps his chair, pose, clothes and the firelight. Its own painted flames keep moving (nudged about and redrawn 12 times a second,
// like a hand-drawn effect), the firelit stone flickers a touch, and the view leans a little toward the pointer. "Stand up" cuts back.
// Files (tools/fireside_prep.py): fireside.webp (the whole painting), fireside-tall.webp (a crop around him, for portrait screens),
// fireside-mask.png (red: the flames, green: what the fire lights).
import * as THREE from 'three';

const LAYER = 30; // only the painting is drawn while it shows
const ASPECT = 2688 / 1520; // the painting
const TALL = [.10, .55]; // the tall crop's span of the painting's width
const FOCUS = .32; // a narrow screen centres on him
const LEAN = .035; // overscan, for the lean
const FOV = 58.2; // the painting's own lens: the plate's 58 degrees, plus the few rows the painter added (it lines up with the plate to ~1.4 px)
const IN = .6, OUT = .3; // seconds: the 3D view turns into the painting at the same framing, and back
const WIN = 1.1, WOUT = .7; // the brush dissolve's (cp14), slower: it has to read as being painted over

const FRAG = /* glsl */`
varying vec2 vUv; uniform sampler2D uTex, uMask; uniform vec4 uCrop; uniform vec2 uSpan; uniform float uT, uExp, uMove, uA, uW;
const mat3 PIN = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
const mat3 POUT = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
vec3 invAces(vec3 c, float ex) { vec3 v = clamp(inverse(POUT) * clamp(c, 0.0, 1.0), 0.0, 1.0); vec3 A = 1.0 - 0.983729 * v, B = 0.0245786 - 0.4329510 * v, C = -(0.000090537 + 0.238081 * v);
  vec3 x = (-B + sqrt(max(B * B - 4.0 * A * C, 0.0))) / (2.0 * A); return max(inverse(PIN) * x, 0.0) / (ex / 0.6); }
vec3 toLin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 p = uCrop.xy + vUv * uCrop.zw;                                     // where on the whole painting (y up)
  float t = floor(uT * 12.0) / 12.0;                                      // on twos
  vec2 m = texture2D(uMask, p).rg * uMove, q = p * vec2(1.0, 0.565);     // q: square noise cells on the wide painting
  vec2 d = vec2(n(q * 55.0 + vec2(0.0, -t * 3.2)) - 0.5, n(q * 40.0 + vec2(9.1, -t * 4.3)) - 0.5); // little pushes that rise through the flames
  vec2 pf = p + d * vec2(0.0035, 0.009) * m.r;
  vec3 c = toLin(texture2D(uTex, vec2((pf.x - uSpan.x) / (uSpan.y - uSpan.x), pf.y)).rgb);
  float fl = n(vec2(t * 2.7, 3.1)) - 0.5, fs = n(q * 22.0 + vec2(0.0, -t * 2.6)) - 0.5;
  c *= 1.0 + m.r * (0.16 * fs + 0.07 * fl) + m.g * 0.06 * fl;            // the flames brighten and dim in patches; the stone they light follows the whole fire
  float al = uA;
  if (uW > 0.5) { // cp14 brush dissolve: each spot turns at its own moment, along stroke-shaped noise that spreads out from the fire, so there is never a half-faded double of him
    float k = (1.0 - p.x) * 0.55 + (n(vec2(p.x * 9.0, p.y * 34.0) + 3.7) * 0.6 + n(q * vec2(60.0, 140.0)) * 0.4) * 0.45;
    al = smoothstep(k - 0.035, k + 0.035, uA * 1.12 - 0.06);
  }
  gl_FragColor = vec4(invAces(c, uExp), al);                              // blended over the 3D view by uA; what it leaves in alpha is 0 where it's fully in: painted, so the brush filter and the glow leave it alone
}`;

export function fireside({ renderer, camera, scene, at, dir = 'paint/essays-pilot/', wipe = false }) { // wipe (cp14): the brush dissolve instead of the cross-fade; with reduced motion, a plain cut
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches, hover = matchMedia('(hover: hover)').matches;
  const U = { uTex: { value: null }, uMask: { value: null }, uCrop: { value: new THREE.Vector4(0, 0, 1, 1) }, uSpan: { value: new THREE.Vector2(0, 1) }, uT: { value: 0 }, uExp: { value: renderer.toneMappingExposure }, uMove: { value: reduce ? 0 : 1 }, uA: { value: 0 }, uW: { value: wipe ? 1 : 0 } };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: U, depthTest: false, depthWrite: false, transparent: true, toneMapped: false, fog: false,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FRAG }));
  quad.frustumCulled = false; quad.renderOrder = 1e6; quad.layers.set(LAYER); scene.add(quad);
  const L = new THREE.TextureLoader(), tex = {}, asked = {}, lean = new THREE.Vector2(), want = new THREE.Vector2();
  const load = (k, f, lin) => { if (asked[k]) return; asked[k] = 1; L.loadAsync(dir + f).then((t) => { t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; if (!lin) t.anisotropy = 4; tex[k] = t; }).catch((e) => console.warn('fireside: did not load', f, e)); };
  const narrow = () => innerWidth / innerHeight < .75;
  const preload = () => { load('mask', 'fireside-mask.png', true); if (narrow()) load('tall', 'fireside-tall.webp'); else load('full', 'fireside.webp'); };
  if (hover) addEventListener('pointermove', (e) => want.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2).multiplyScalar(.9), { passive: true });
  let a = 0, mode = 0, mask = 1, T = 0; // a: how far the painting is in; mode 0 3D only, 1 both (changing), 2 the painting only
  const setMode = (m) => { if (m === mode) return; if (mode === 0) mask = camera.layers.mask; mode = m;
    if (m === 0) camera.layers.mask = mask; // the projection is handed back by update(), once the move away has blended it back
    else if (m === 1) { camera.layers.mask = mask; camera.layers.enable(LAYER); } else camera.layers.set(LAYER); };
  const natFov = () => (innerWidth < innerHeight ? 70 : 58); let proj = false; // proj: the camera's projection is ours
  // u: how far the camera's move to the chair has got (0..1). Over that move the view narrows from the ordinary one to the painting's
  // crop, so when the painting fades in nothing else changes; standing up, it widens back the same way once the painting has gone.
  function update(dt, on, u = 0) {
    T += dt; if (on) preload();
    const tall = narrow() && tex.tall, t = tall ? tex.tall : tex.full, can = !!t && !!tex.mask; // a portrait screen can make do with the whole painting while its crop loads
    const tin = wipe ? (reduce ? 1e-3 : WIN) : IN, tout = wipe ? (reduce ? 1e-3 : WOUT) : OUT;
    a = on && can ? Math.min(1, a + dt / tin) : Math.max(0, a - dt / tout); if (!can) a = 0; if (on && can && window.__fsA != null) a = window.__fsA; // test hook: hold the change part-way
    setMode(a <= 0 ? 0 : a >= 1 ? 2 : 1);
    const A = innerWidth / innerHeight; let sw, sh; if (A >= ASPECT) { sw = 1; sh = ASPECT / A; } else { sh = 1; sw = A / ASPECT; }
    const lo = tall ? TALL[0] : 0, hi = tall ? TALL[1] : 1, vw = sw * (1 - LEAN), vh = sh * (1 - LEAN), ea = a * a * (3 - 2 * a);
    if (!mode) lean.set(0, 0); else { if (reduce) want.set(0, 0); else if (!hover) want.set(Math.sin(T * .23) * .7, Math.sin(T * .19 + 1.3) * .5); lean.lerp(want, 1 - Math.exp(-dt * 2.5)); } // touch screens: a slow drift instead
    let cx = (A >= ASPECT ? .5 : FOCUS) + lean.x * ea * sw * LEAN * .5, cy = .5 + lean.y * ea * sh * LEAN * .5; // the lean grows and fades with the painting, so it is centred again when the painting goes
    cx = Math.min(Math.max(cx, lo + vw / 2), hi - vw / 2); cy = Math.min(Math.max(cy, vh / 2), 1 - vh / 2);
    const e = mode ? 1 : Math.min(1, Math.max(0, u));
    if (e > 0 && at) { // the 3D camera shows the same piece of the same view, so the two line up while one turns into the other
      const fh = Math.tan(natFov() * Math.PI / 360) / Math.tan(FOV * Math.PI / 360), fw = fh * A / ASPECT, W = fw + (vw - fw) * e, H = fh + (vh - fh) * e, X = .5 + (cx - .5) * e, Y = .5 + (cy - .5) * e;
      if (mode) { camera.position.copy(at[0]); camera.up.set(0, 1, 0); camera.lookAt(at[1]); }
      camera.fov = FOV; camera.aspect = ASPECT; camera.setViewOffset(2688, 1520, (X - W / 2) * 2688, (1 - Y - H / 2) * 1520, W * 2688, H * 1520); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); proj = true;
    } else if (proj) { camera.clearViewOffset(); camera.fov = natFov(); camera.aspect = A; camera.updateProjectionMatrix(); proj = false; }
    if (!mode) return false;
    U.uTex.value = t; U.uMask.value = tex.mask; U.uT.value = T; U.uA.value = wipe ? a : ea; U.uSpan.value.set(lo, hi);
    U.uCrop.value.set(cx - vw / 2, cy - vh / 2, vw, vh);
    return true;
  }
  return { update, preload, get active() { return mode === 2; }, get amount() { return a; }, get ready() { return !!((tex.full || tex.tall) && tex.mask); } };
}
