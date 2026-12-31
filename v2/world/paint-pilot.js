// Essays look pilot, only behind ?look=paint&pilot=a|b. Not part of any shipped page yet.
// b: painterly shading on the room's own materials: stepped light, a warm band where light turns to shadow, cool shadows,
//    brush-broken light edges and surface texture, and a paint filter over the picture.
// a: b, plus painted views wrapped back onto the room from the cameras they were painted from. Paint sticks to the surfaces,
//    so it doesn't swim as the camera moves. Each surface takes the two paintings that saw it most squarely and closely;
//    wherever no painting saw a surface, b shows.
// The views are listed in paint/essays-pilot/views.json: [{ name, pos, at }], each painted at fov 58, 16:9.
// Extra switches: &src=plate wraps the clean plates (alignment self-test), &src=none wraps nothing (coverage tests),
// &views=p1,p3 uses only those views, &shade=0 turns b's shading off, &hy=0 drops the painted textures,
// &dbg=1 weight, 2 which view, 3 grey test, 4 best painting, 5 uncovered surfaces in magenta.
import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const Q = new URLSearchParams(location.search);
const REAL = Q.get('look') === 'real'; /* the hyper-real look: photographs instead of paintings, no paint filter, no brush shading, the hearth's photographed fire */
const DIR = REAL ? 'paint/essays-real/' : 'paint/essays-pilot/';
const FALLBACK = [{ name: 'p1', pos: [0, 1.95, 19.3], at: [0, 2.3, 10.2] }, { name: 'p2', pos: [-3.4, 2.2, 5.6], at: [-6.5, 1.0, 0.3] }];
const SMALL = matchMedia('(max-width: 820px), (pointer: coarse)').matches; // phones get lighter paintings
const SRC = Q.get('src') || 'paint';
const src = (v) => { const n = v.mirror || v.same || v.name; return SRC === 'plate' ? `ref/essays-pilot/plates/${n}.png` : `${DIR}${SMALL ? 'm/' : ''}${n}.webp`; }; // a mirror view reuses its twin's painting, flipped
const GLY = 5.2; // the upper floors
const ROOMZ = 20.3; // past this |z| are the two end rooms, whose floors are split by a slab

function brushTex() { // tileable short strokes, grey around .5: breaks up light edges and surfaces the way a brush would
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'); let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  x.fillStyle = '#808080'; x.fillRect(0, 0, N, N); x.lineCap = 'round';
  for (let i = 0; i < 2400; i++) { const px = rnd() * N, py = rnd() * N, a = (rnd() - .5) * .8 + (rnd() < .35 ? Math.PI / 2 : 0), len = 10 + rnd() * 44, g = Math.round(128 + (rnd() - .5) * 150);
    x.strokeStyle = `rgba(${g},${g},${g},${(.22 + rnd() * .34).toFixed(2)})`; x.lineWidth = 3 + rnd() * 10; const dx = Math.cos(a) * len / 2, dy = Math.sin(a) * len / 2;
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { x.beginPath(); x.moveTo(px + ox - dx, py + oy - dy); x.lineTo(px + ox + dx, py + oy + dy); x.stroke(); } }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return t;
}

const head = (NV) => /* glsl */`
#define NV ${NV}
#define REALK ${REAL ? 1 : 0}
varying vec3 vPW; varying vec3 vPN;
uniform sampler2D uBrush; uniform float uBS, uJit, uAlb, uShade, uExp, uProj, uWarmK, uCoolK, uDbg, uBlend;
uniform vec3 uWarm, uCool, uSteps; uniform float uEdgeR, uFlat, uLoose, uTwoSide, uFill;
uniform sampler2D uFbT; uniform vec3 uFbC; uniform float uFbOn, uFbK, uFbCh, uFea, uRoof; uniform vec3 uSunD; uniform float uSkyOn, uSkyT; uniform float uRoofPh, uRoofGain; uniform vec3 uRoofPlT, uRoofTiT;
uniform highp sampler2DArray uPTA; uniform highp sampler2DArray uPDA; uniform mat4 uPM[NV]; uniform vec3 uPP[NV]; uniform vec3 uPF[NV]; uniform float uPOn[NV]; uniform float uPRoof[NV]; uniform vec3 uPSk0[NV]; uniform vec3 uPSk1[NV];
float brushN(vec3 p, vec3 n, float sc) { vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z + 1e-5);
  return texture2D(uBrush, p.zy * sc).r * w.x + texture2D(uBrush, p.xz * sc).r * w.y + texture2D(uBrush, p.xy * sc).r * w.z - 0.5; }
const mat3 PIN = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
const mat3 POUT = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
vec3 invAces(vec3 c, float ex) { // the value that the picture's tone curve turns back into c, so painted colours arrive on screen as painted
  vec3 v = clamp(inverse(POUT) * clamp(c, 0.0, 1.0), 0.0, 1.0);
  vec3 A = 1.0 - 0.983729 * v, B = 0.0245786 - 0.4329510 * v, C = -(0.000090537 + 0.238081 * v);
  vec3 x = (-B + sqrt(max(B * B - 4.0 * A * C, 0.0))) / (2.0 * A);
  return max(inverse(PIN) * x, 0.0) / (ex / 0.6); }
vec3 toLin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
// how well view i saw this surface: 0 if not at all; uv where, q how squarely and closely, s2 the score to beat
vec3 gDX, gDY; // this pixel's world footprint (set before the views are scored): how stretched each photo would be here
float projI(int i, vec3 pw, vec3 n, float s2, out vec2 uv, out float q, out float oc, out float sn) {
  q = 0.0; oc = 0.0; sn = 0.0; uv = vec2(0.0); if (uPOn[i] < 0.5) return 0.0;
  vec4 c = uPM[i] * vec4(pw, 1.0); if (c.w <= 0.0) return 0.0;
  uv = c.xy / c.w * 0.5 + 0.5; if (uv.x <= 0.0 || uv.x >= 1.0 || uv.y <= 0.0 || uv.y >= 1.0) return 0.0;
  float ndl = dot(n, normalize(uPP[i] - pw)); if (ndl <= 0.0) return 0.0;
  if (abs(pw.z) > ${ROOMZ.toFixed(2)} && (uPP[i].y > ${GLY.toFixed(2)}) != (pw.y > ${(GLY - .05).toFixed(2)})) return 0.0; // the end rooms: a painting made on one floor doesn't paint the other floor through the stairwell or the balcony door (it saw those surfaces steeply, and smeared them)
#if REALK > 0
  if (abs(pw.z) > ${(ROOMZ + .7).toFixed(2)} && abs(uPP[i].z) < ${(ROOMZ + .3).toFixed(2)}) return 0.0;
  if (abs(pw.z) > 20.04 && abs(pw.z) < 20.86 && abs(n.z) < 0.5) return 0.0;
  if (abs(pw.x) > 8.54 && abs(pw.x) < 9.36 && abs(n.x) < 0.5 && abs(pw.z) < 20.0 && pw.y > 4.9) return 0.0; // the same for the side walls' window and arch reveals // the end walls' reveals and soffits, inside the wall's thickness: every photo saw them edge-on (stair-stepped smears); the photo-matched stone shows // the real look (2026-12-25): inside the reading rooms, only photos taken in them; a hall photo saw those walls through an arch or the balcony door, edge-on, and stretched a sliver across them
#endif
  float d = dot(pw - uPP[i], uPF[i]), fi = float(i), inv = texture(uPDA, vec3(uv, fi)).r, sd = inv > 0.0 ? 1.0 / inv : 1e5;
  float vis = uLoose > 0.5 ? 1.0 - smoothstep(0.3, 0.5, d - sd) : 1.0 - smoothstep(0.02 + 0.01 * d, 0.06 + 0.02 * d, d - sd); if (vis <= 0.0) { oc = ndl / max(d, 0.5); return 0.0; } sn = 1.0; // bookcases: paint reaches into the gaps between books
  vec2 e = min(uv, 1.0 - uv); float w = vis * smoothstep(0.0, 0.1, ndl) * smoothstep(0.0, REALK > 0 ? 0.03 : 0.012, min(e.x, e.y)); q = ndl / max(d, 0.5);
#if REALK > 0
  { vec4 cx = uPM[i] * vec4(pw + gDX, 1.0), cy = uPM[i] * vec4(pw + gDY, 1.0); vec2 ts = vec2(textureSize(uPTA, 0).xy);
    vec2 ax = (cx.xy / cx.w * 0.5 + 0.5 - uv) * ts, ay = (cy.xy / cy.w * 0.5 + 0.5 - uv) * ts; float la = length(ax), lb = length(ay), mn = min(la, lb), mx = max(la, lb);
    w *= 1.0 - smoothstep(3.5, 7.0, mx / max(mn, 1e-4)) * (1.0 - smoothstep(0.7, 1.4, mn)); // 2026-12-25: a photo stretched across this pixel (seen from far below, now seen up close, e.g. flying): the stair-step smear; the room's own materials show
    w *= 1.0 - smoothstep(8.0, 14.0, 1.0 / max(mx, 1e-4)); } // or blown up past ~10x every way
#endif
#if REALK > 0
  if (uLoose < 0.5) { float nc = max(dot(n, normalize(cameraPosition - pw)), 0.0); w *= 1.0 - smoothstep(3.0, 5.0, nc / max(ndl, 0.02)) * (1.0 - smoothstep(0.1, 0.25, ndl)); } // a surface this photo saw nearly edge-on (smeared) but you see squarely: the photo-matched fallback shows instead of the smear
#endif
  if (uEdgeR > 0.0 && uLoose < 0.5 && q * w > s2) { // 1/depth is flat across any plane, so a bump in it marks a silhouette or a thin object: chairs, lamps, rails get no paint
    vec2 px = uEdgeR / vec2(textureSize(uPDA, 0).xy);
    float n1 = texture(uPDA, vec3(uv + vec2(px.x, 0.0), fi)).r, n2 = texture(uPDA, vec3(uv - vec2(px.x, 0.0), fi)).r, n3 = texture(uPDA, vec3(uv + vec2(0.0, px.y), fi)).r, n4 = texture(uPDA, vec3(uv - vec2(0.0, px.y), fi)).r;
    float ef = smoothstep(0.03, 0.09, (abs(n1 + n2 - 2.0 * inv) + abs(n3 + n4 - 2.0 * inv)) / max(inv, 1e-4)); w *= 1.0 - ef;
    if (n1 + n2 + n3 + n4 - 4.0 * inv > 0.0) { sn = 1.0 - ef; oc = ef * ndl / max(d, 0.5); } } // a wall just beside a nearer object (not the object's own rim): left to the fill, like the patch hidden behind it
  return w; }
// a wall the best view saw only behind something (a lamp, a chair, a globe): from that view, take the paint just beside the thing, where the
// view saw this same flat surface, from up to four sides, nearer ones counting more. Without it the hidden patch shows bare, a brown ghost of the thing.
const float TANH = 0.5543091, ASP = 1.7777778; // every view: fov 58, 16:9
bool onPl(float fi, vec2 u2, vec3 F, vec3 R, vec3 Up, vec3 n, float pn) { // does this pixel of the view see the same flat surface (the wall the hidden point is on)?
  if (u2.x <= 0.002 || u2.x >= 0.998 || u2.y <= 0.002 || u2.y >= 0.998) return false;
  vec3 dr = F + (2.0 * u2.x - 1.0) * TANH * ASP * R + (2.0 * u2.y - 1.0) * TANH * Up; float dn = dot(dr, n), inv = texture(uPDA, vec3(u2, fi)).r;
  if (dn >= -1e-4 || inv <= 0.0) return false; float de = pn / dn; return de > 0.0 && abs(1.0 / inv - de) < 0.03 + 0.012 * de; }
vec3 fillI(int i, vec3 pw, vec3 n, vec2 uv, out float ok) { // paint for a patch no view saw (an object stood in front of it): borrowed from the nearest wall around it in the view that saw past the object
  ok = 0.0; vec3 O = uPP[i], F = uPF[i], R = normalize(cross(F, vec3(0.0, 1.0, 0.0))), Up = cross(R, F);
  float pn = dot(pw - O, n), fi = float(i); vec2 px = 1.0 / vec2(textureSize(uPDA, 0).xy); vec3 acc = vec3(0.0); float ws = 0.0;
  for (int dir = 0; dir < 4; dir++) { vec2 st = dir == 0 ? vec2(px.x, 0.0) : dir == 1 ? vec2(-px.x, 0.0) : dir == 2 ? vec2(0.0, px.y) : vec2(0.0, -px.y); float k = 2.0;
    for (int j = 0; j < (REALK > 0 ? 8 : 12); j++) { if (onPl(fi, uv + st * k, F, R, Up, n, pn) && onPl(fi, uv + st * (k + 5.0), F, R, Up, n, pn)) { // two steps on the wall in a row: past the painted edge of the object, which never lines up exactly with its shape
        float wt = 1.0 / k; acc += toLin(textureLod(uPTA, vec3(uv + st * (k + 5.0), fi), 1.6).rgb) * wt; ws += wt; break; }
      k *= 1.42; } }
  if (ws > 0.0) ok = 1.0; return ws > 0.0 ? acc / ws : vec3(0.0); }
// real look: how far this point sits from the edge of something nearer that view i saw it past (a pier, an arch, a balustrade, an opening's rim).
// Near such an edge the view's score is lowered, so a view that saw the surface in the open takes over gradually instead of at the edge itself,
// where two photos that disagree in light would meet in a hard line. Only the score changes, not the paint's opacity: with no other view, nothing is lost.
float occAt(float fi, vec2 u2, vec3 F, vec3 R, vec3 Up, vec3 n, float pn) {
  vec3 dr = F + (2.0 * u2.x - 1.0) * TANH * ASP * R + (2.0 * u2.y - 1.0) * TANH * Up; float dn = dot(dr, n), inv = texture(uPDA, vec3(u2, fi)).r;
  if (inv <= 0.0 || dn >= -1e-4) return 0.0; float de = pn / dn; return smoothstep(0.03 + 0.015 * de, 0.08 + 0.03 * de, de - 1.0 / inv); }
float featherI(int i, vec3 pw, vec3 n, vec2 uv) {
  vec3 O = uPP[i], F = uPF[i], R = normalize(cross(F, vec3(0.0, 1.0, 0.0))), Up = cross(R, F); float pn = dot(pw - O, n), fi = float(i), o = 0.0;
  vec2 px = 1.0 / vec2(textureSize(uPDA, 0).xy);
  for (int k = 0; k < 8; k++) { float a = float(k) * 0.7854 + 0.3; o += occAt(fi, uv + vec2(cos(a), sin(a)) * px * (k % 2 == 0 ? 4.0 : 10.0), F, R, Up, n, pn); }
  return 1.0 - 0.85 * smoothstep(0.0, 3.0, o); }
// the real look's roof (phase 5): its own materials, never photo-projected. Shaded from the roof's real geometry (rafters every 4 m, the big ones
// on the odd lines, purlins at |x| 3.15 / 5.85 / 8.3, the slope's underside) so contact shade and grain line up with the timbers that are there.
float rh(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float rn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(rh(i), rh(i + vec3(1.0, 0.0, 0.0)), f.x), mix(rh(i + vec3(0.0, 1.0, 0.0)), rh(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(rh(i + vec3(0.0, 0.0, 1.0)), rh(i + vec3(1.0, 0.0, 1.0)), f.x), mix(rh(i + vec3(0.0, 1.0, 1.0)), rh(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z); }
float rf(vec3 p) { return 0.5 * rn(p) + 0.25 * rn(p * 2.03) + 0.125 * rn(p * 4.01) + 0.0625 * rn(p * 8.02); }
vec3 roofPlaster(vec3 p) { float ax = abs(p.x);
  vec3 c = vec3(0.56, 0.47, 0.35); // warm aged lime plaster, as light as the end rooms' plaster under daylight
  float bid = floor(p.z / 4.0); /* a bay runs rafter to rafter */ c *= 0.85 + 0.3 * rh(vec3(bid, step(5.85, ax), sign(p.x))); /* each bay between rafters and purlins its own age */ c *= 1.0 - 0.1 * smoothstep(0.55, 0.85, rn(vec3(p.z * 2.6, ax * 0.18, 4.0))) * smoothstep(3.3, 6.0, ax); /* faint damp streaks running down the slope */ c *= (0.74 + 0.48 * rf(p * vec3(0.28, 0.28, 0.22))) * (0.96 + 0.08 * rn(vec3(p.z * 2.2, abs(p.x) * 0.25, 1.0))) * (0.97 + 0.06 * rf(p * 1.3)) * (0.985 + 0.03 * rn(p * 9.0)); // bay-sized clouding, then trowel-sized, then grain
  c = mix(c, c * vec3(0.93, 0.9, 0.84), 0.6 * smoothstep(0.55, 0.8, rf(p * vec3(0.5, 0.5, 0.9) + 7.0))); // patches where the lime has yellowed
  float zr = p.z - 4.0 * floor(p.z / 4.0 + 0.5), hw = mod(floor(p.z / 4.0 + 0.5), 2.0) > 0.5 ? 0.18 : 0.07;
  float ao = mix(0.74, 1.0, smoothstep(hw, hw + 0.5, abs(zr))) * mix(0.8, 1.0, smoothstep(0.17, 0.5, abs(ax - 3.15))) * mix(0.84, 1.0, smoothstep(0.1, 0.4, abs(ax - 5.85))) * mix(0.8, 1.0, smoothstep(0.15, 0.5, abs(ax - 8.3)));
  float tide = smoothstep(0.0, 0.15, ax - 5.95) * (1.0 - smoothstep(0.15, 0.9, ax - 5.95)) * smoothstep(0.45, 0.75, rf(p * vec3(0.7, 0.7, 1.6) + 3.0)); // faint tide marks below the middle purlin
  return c * (1.0 - 0.07 * tide) * ao * mix(0.82, 1.0, smoothstep(8.5, 3.4, ax)); } // the laylight lights the upper slope most
vec3 roofTimber(vec3 p, vec3 n) { float ax = abs(p.x), zr = p.z - 4.0 * floor(p.z / 4.0 + 0.5);
  vec3 ga = vec3(0.0, 0.0, 1.0); // grain: purlins run along the hall; in a truss the grain follows each member
  if (abs(zr) < 0.3) ga = p.y < 11.0 || (abs(ax - 5.6) < 0.17 && p.y < 15.6) ? vec3(0.0, 1.0, 0.0) : p.y < 13.25 ? normalize(vec3(sign(p.x) * -0.6, 0.8, 0.0)) : p.y < 13.65 || ax < 3.3 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(sign(p.x) * 0.8632, -0.5049, 0.0));
  float along = dot(p, ga), id = floor(p.z / 4.0 + 0.5) * 3.1 + floor(ax * 0.5) * 1.7 + floor(p.y * 0.7) * 0.9; vec3 q = p - ga * along; float acr = q.x + q.y + q.z;
  vec3 c = vec3(0.088, 0.05, 0.028) * (0.88 + 0.24 * rh(vec3(id, 1.0, 2.0))); // dark oak, each member its own shade
  float gr = rn(vec3(acr * 11.0 + 0.8 * rn(vec3(along * 0.45, id, 3.0)), along * 0.3, id)); c *= 0.78 + 0.3 * smoothstep(0.25, 0.75, gr) + 0.1 * rn(vec3(acr * 38.0, along * 1.4, id + 5.0)); c *= 1.0 - 0.32 * smoothstep(0.55, 0.95, abs(sin(acr * 42.0 + 5.0 * rn(vec3(along * 0.4, id, 3.0)) + 2.0 * gr))); /* wavy grain lines a few cm apart, readable from the floor, finer figure close up */
  float ao = mix(0.7, 1.0, smoothstep(0.0, 0.35, (15.69 - (ax - 5.85) * 0.58491 - p.y) * 0.8632)); // where timber meets the plaster
  ao *= mix(0.75, 1.0, smoothstep(0.0, 0.45, 8.5 - ax)) * (ax < 3.3 ? mix(0.8, 1.0, smoothstep(0.0, 0.25, 17.2 - p.y)) : 1.0); // into the wall; against the laylight
  return c * ao * (0.8 + 0.2 * clamp(n.y * 0.5 + 0.5, 0.0, 1.0) + 0.06 * max(-sign(p.x) * n.x, 0.0)); }
// the visual pass (2026-12-24): the sky over the laylight, display-referred (it goes through invAces like the photos): a late-afternoon gradient,
// slow soft clouds lit from the sun's side, and a warm glow where the sun sits (the same direction the sun's shadows fall from)
vec3 skyAt(vec3 d) { float up = clamp(d.y, 0.0, 1.0), sd = max(dot(d, uSunD), 0.0);
  vec3 c = mix(vec3(0.94, 0.86, 0.72), vec3(0.47, 0.64, 0.88), pow(up, 0.6)); c = mix(c, vec3(1.0, 0.88, 0.68), 0.45 * pow(sd, 5.0));
  vec2 p = d.xz / max(d.y, 0.12) * 0.3 + vec2(uSkyT * 0.006, uSkyT * 0.0022); float cl = rf(vec3(p * 1.7, 2.0)), cv = smoothstep(0.36, 0.66, cl) * (0.6 + 0.4 * smoothstep(0.3, 0.7, rn(vec3(p * 0.35, 9.0))));
  float lit = clamp(0.5 + 2.2 * (cl - rf(vec3(p * 1.7 + uSunD.xz * 0.09, 2.0))), 0.0, 1.0); vec3 cc = mix(vec3(0.74, 0.74, 0.78), vec3(1.0, 0.95, 0.86), lit) * mix(1.0, 1.08, pow(sd, 3.0));
  c = mix(c, cc, cv * 0.95); return c + vec3(1.0, 0.86, 0.6) * (0.22 * pow(sd, 24.0) + 0.5 * pow(sd, 600.0)); }
bool nookAt(vec3 p) { return p.x > 6.2 && p.x < 9.6 && p.y < 4.88 && p.z > -21.6 && p.z < -15.3; } /* the corner round the spiral stair */
float nookCam() { return smoothstep(1.0, 2.4, cameraPosition.x) * (1.0 - smoothstep(-12.4, -10.8, cameraPosition.z)); } /* 1 while you stand at or climb the stair */
bool soffitAt(vec3 p) { return p.x > 6.62 && p.y > 4.88 && p.y < 5.0 && abs(p.z) < 19.7; } // the gallery's underside: its boards and the joists under them
vec3 soffitWood(vec3 p, vec3 n) { bool joist = p.y < 4.962 || abs(n.z) > 0.5; // boards run along the gallery, joists across it every 1.6 m
  float u = (p.x - 6.62) / 0.14, id = joist ? floor((p.z + 19.1) / 1.6 + 0.5) : floor(u), bf = fract(u);
  vec3 c = joist ? vec3(0.075, 0.045, 0.026) : vec3(0.19, 0.118, 0.066); c *= 0.86 + 0.28 * rh(vec3(id, joist ? 7.0 : 3.0, 1.0));
  float along = joist ? p.x : p.z, acr = joist ? p.y + p.z : p.x;
  c *= 0.8 + 0.28 * smoothstep(0.25, 0.75, rn(vec3(acr * 30.0 + 0.8 * rn(vec3(along * 0.4, id, 1.0)), along * 0.25, id)));
  if (!joist) { c *= mix(0.45, 1.0, smoothstep(0.0, 0.07, min(bf, 1.0 - bf))); float dz = abs(fract((p.z + 19.1) / 1.6 + 0.5) - 0.5) * 1.6; c *= mix(0.72, 1.0, smoothstep(0.05, 0.35, dz)); } // gaps between boards; shade beside each joist
  return c * mix(0.78, 1.0, smoothstep(6.62, 7.2, p.x)); } // a little darker by the gallery's front edge
`;

function patch(mat, U, NV) {
  mat.userData.uFlat = { value: 0 }; // 0 painted from every view, 1 floors and desk tops left to their painted texture, 2 no paint at all (furniture)
  mat.userData.uLoose = { value: 0 }; mat.userData.uTwoSide = { value: mat.side === 2 ? 1 : 0 };
  mat.userData.uRoof = { value: 0 }; // real look: 1 laylight glass, 2 roof plaster, 3 roof timber (tagged in library.js)
  mat.userData.uFbOn = { value: 0 }; mat.userData.uFbC = { value: new THREE.Vector3() }; mat.userData.uFbK = { value: .6 }; mat.userData.uFbCh = { value: 0 }; // the real look: where no photo lands, a photo-matched colour instead of the lit material
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U); sh.uniforms.uFlat = mat.userData.uFlat; sh.uniforms.uLoose = mat.userData.uLoose; sh.uniforms.uTwoSide = mat.userData.uTwoSide; for (const k of ['uFbOn', 'uFbC', 'uFbK', 'uFbCh', 'uRoof']) sh.uniforms[k] = mat.userData[k];
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPW; varying vec3 vPN;').replace('#include <project_vertex>', `#include <project_vertex>
{ vec4 pw4 = vec4(transformed, 1.0); vec3 on = ${mat.isMeshBasicMaterial ? 'normal' : 'objectNormal'};
#ifdef USE_INSTANCING
  pw4 = instanceMatrix * pw4; on = mat3(instanceMatrix) * on;
#endif
  vPW = (modelMatrix * pw4).xyz; vPN = normalize(mat3(modelMatrix) * on); }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + head(NV))
      .replace('#include <map_fragment>', '#include <map_fragment>\nif (uShade > 0.5) diffuseColor.rgb *= 1.0 + uAlb * brushN(vPW, normalize(vPN), uBS * 2.3);')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
if (uShade > 0.5) {
  float nz = brushN(vPW, normalize(vPN), uBS), j = 1.0 + nz * uJit;
  vec3 dc = max(material.diffuseColor, vec3(1e-3)), Dr = reflectedLight.directDiffuse / (dc * RECIPROCAL_PI);
  float L = max(Dr.r, max(Dr.g, Dr.b)); vec3 hue = Dr / max(L, 1e-4);
  float t1 = uSteps.x * j, t2 = uSteps.y * j, t3 = uSteps.z * j;
  float s1 = smoothstep(t1 - 0.07, t1 + 0.07, L), s2 = smoothstep(t2 - 0.1, t2 + 0.1, L), s3 = smoothstep(t3 - 0.18, t3 + 0.18, L);
  float q = mix(L, 1.15 + s2 * 1.25 + s3 * 1.2, s1);
  float band = smoothstep(t2 - 0.55, t2 - 0.05, L) * (1.0 - smoothstep(t2 + 0.05, t2 + 0.45, L));
  reflectedLight.directDiffuse = (hue * q + uWarm * band * uWarmK) * dc * RECIPROCAL_PI;
  reflectedLight.indirectDiffuse *= mix(vec3(1.0), uCool, (1.0 - s1) * uCoolK);
}`)
      .replace('#include <fog_fragment>', `#include <fog_fragment>
if (uProj > 0.5) {
  gDX = dFdx(vPW); gDY = dFdy(vPW);
  vec3 nN = normalize(vPN); if (uTwoSide > 0.5 && !gl_FrontFacing) nN = -nN; // glass is two-sided: face the side we are on
  float up = smoothstep(0.6, 0.85, nN.y), h1 = vPW.y - ${GLY.toFixed(2)}, floorish = up * max(1.0 - smoothstep(1.0, 1.3, vPW.y), h1 > -0.3 ? 1.0 - smoothstep(1.0, 1.3, h1) : 0.0);
  float sk = uFlat > 1.75 ? 0.0 : 1.0 - floorish * min(uFlat, 1.0); if (uFlat > 1.25 && uFlat < 1.75 && vPW.y < 0.72) sk = 0.0; /* 1.5: also the parts below a desk top (legs, aprons, stretchers), which every photo smeared */ // floors and desk tops are seen too flat from a standing eye: they keep their painted textures
  sk *= 1.0 - smoothstep(0.6, 0.85, -nN.y) * (1.0 - smoothstep(${(GLY + .3).toFixed(2)}, ${(GLY + .6).toFixed(2)}, vPW.y)); // the low ceilings under the galleries: every painting saw them edge-on, and they disagree
  float s1 = 0.0, s2 = 0.0, w1 = 0.0, w2 = 0.0, so = 0.0, seen = 0.0; int i1 = -1, i2 = -1, io = -1; vec2 uv1 = vec2(0.0), uv2 = vec2(0.0), uvo = vec2(0.0);
  if (sk > 0.0) for (int i = 0; i < NV; i++) { if ((uPRoof[i] > 0.5) != (uRoof > 0.5)) continue; if (all(greaterThan(vPW, uPSk0[i])) && all(lessThan(vPW, uPSk1[i]))) continue; /* a box this view must not paint (views.json skip) */ if (uPRoof[i] > 0.5 && abs(uPF[i].x) > 0.3 && (vPW.x - uPP[i].x) * sign(uPF[i].x) < 3.9) continue; vec2 uv; float q, oc, sn; float w = projI(i, vPW, nN, s2, uv, q, oc, sn); seen = max(seen, sn); if (oc > so) { so = oc; io = i; uvo = uv; } float s = q * w;
#if REALK > 0
    if (uFea > 0.5 && uLoose < 0.5 && s > s2) s *= featherI(i, vPW, nN, uv);
#endif
    if (w <= 0.0 || s <= s2) continue;
    if (s > s1) { s2 = s1; w2 = w1; i2 = i1; uv2 = uv1; s1 = s; w1 = w; i1 = i; uv1 = uv; } else { s2 = s; w2 = w; i2 = i; uv2 = uv; } }
  float k = i2 < 0 ? 1.0 : smoothstep(-uBlend, uBlend, REALK > 0 ? (s1 - s2) / max(s1, 1e-5) : s1 - s2), w = i1 < 0 ? 0.0 : mix(w2, w1, k) * sk; // two views that saw it about equally well blend; s1 >= s2, so k runs .5 to 1
#if REALK > 0
  if (uRoof < 0.5 && abs(vPW.x) > 7.6 && abs(vPW.z) < 19.9 && vPW.y > 13.58) w = 0.0; if (uFbOn > 0.5 && soffitAt(vPW)) w = 0.0; if (uFbOn > 0.5 && nookAt(vPW)) w *= 1.0 - nookCam(); if (uFbOn > 0.5 && nN.y > 0.9 && vPW.y < 0.1) w = 0.0; /* the stone threshold slabs under the arcades: photos threw books and shelves across their tops */ /* the stair corner, from the stair: the photos saw it far off and edge-on, so close up it smears; it shows dressed stone and brick instead */ if (uFbOn > 0.5 && vPW.x > 8.0 && vPW.y > 5.25 && vPW.y < 11.0 && abs(vPW.z) < 19.7 && nN.x < -0.7) w *= 1.0 - smoothstep(4.0, 5.6, cameraPosition.y) * smoothstep(4.5, 6.0, cameraPosition.x); if (uFbOn > 0.5 && vPW.x > 8.0 && vPW.y > 5.2 && vPW.y < 6.71 && abs(vPW.z) < 19.7) w *= 1.0 - smoothstep(4.0, 5.6, cameraPosition.y); /* the strip behind the gallery's bookcases, from anywhere up high, flying included: smeared books and rails */ /* the wall beside the gallery, seen from the gallery itself: every photo saw it edge-on and it smeared; up there it takes the photo-matched ashlar instead (from the floor it keeps the photos) */ // the side walls' top cornice and wall heads, under the roof: the photos put their own roof glass there
#endif
  if (uLoose > 0.5 && i1 >= 0) { float nv = max(dot(nN, normalize(uPP[i1] - vPW)), 0.0), nc = max(dot(nN, normalize(cameraPosition - vPW)), 0.0); w *= 1.0 - smoothstep(1.8, 2.8, nc / max(nv, 0.02)) * (1.0 - smoothstep(0.3, 0.45, nv)); } // books that every painting saw nearly edge-on but you see squarely: the paint is smeared there, so they keep their own texture
  // where the chosen view changes from one pixel to the next, the uv jump would make the sampler reach for its blurriest level and draw a thin dull line along the seam: sample sharp there instead
  vec2 g1x = dFdx(uv1), g1y = dFdy(uv1), g2x = dFdx(uv2), g2y = dFdy(uv2);
  if (fwidth(float(i1)) > 0.0 || max(length(g1x), length(g1y)) > 0.05) { g1x = vec2(0.0); g1y = vec2(0.0); }
  if (fwidth(float(i2)) > 0.0 || max(length(g2x), length(g2y)) > 0.05) { g2x = vec2(0.0); g2y = vec2(0.0); }
  vec3 c1 = i1 < 0 ? vec3(0.0) : toLin(textureGrad(uPTA, vec3(uv1, float(i1)), g1x, g1y).rgb), c2 = i2 < 0 ? c1 : toLin(textureGrad(uPTA, vec3(uv2, float(i2)), g2x, g2y).rgb);
  if (uFbOn > 0.5 && !(vPW.x < -6.9 && abs(vPW.z) < 1.6 && vPW.y < 2.1)) { vec3 an = abs(nN); vec2 tc = an.y > max(an.x, an.z) ? vPW.xz : an.x > an.z ? vPW.zy : vPW.xy; vec2 dt = texture2D(uFbT, tc * 0.27).rg; // photo-matched fallback: the photos' own colour for this material, with stone or plaster grain cut from them (not inside the firebox, which the live fire lights),
    float gr = mix(dt.r, dt.g, uFbCh);
#if REALK > 0
    if (nookAt(vPW) || (uFbK > 0.55 && vPW.x > 8.0 && vPW.y > 5.25 && vPW.y < 11.0 && nN.x < -0.7)) gr = dt.g; /* where the blocks are drawn: grain only (the stone channel also carries a photo's diamond of shade, which tiled into a saw-tooth row) */
#endif
    vec3 fb = uFbC * (1.0 + (gr - 0.5) * 2.0 * uFbK) * (1.0 - 0.24 * smoothstep(0.3, 0.9, -nN.y)); // undersides a little in shade, as in the photos
#if REALK > 0
    fb *= 1.0 - 0.3 * smoothstep(13.2, 13.9, vPW.y) * step(7.6, abs(vPW.x)); if (soffitAt(vPW)) fb = soffitWood(vPW, nN); bool gwall = (vPW.x > 8.0 && vPW.y > 5.25 && vPW.y < 11.0 && nN.x < -0.7) || nookAt(vPW); float hz = abs(nN.x) > abs(nN.z) ? vPW.z : vPW.x; if (uFbK > 0.55 && gwall) { float cy = (vPW.y - 5.25) / 0.42, row = floor(cy), cz = hz / 0.84 + 0.5 * mod(row, 2.0), jy = min(fract(cy), 1.0 - fract(cy)) * 0.42, jz = min(fract(cz), 1.0 - fract(cz)) * 0.84; fb *= (0.9 + 0.2 * rh(vec3(floor(cz), row, 5.0))) * mix(0.62, 1.0, smoothstep(0.004, 0.016, min(jy, jz))); } else if (uFbK > 0.48 && uFbK < 0.52 && gwall) { float by = vPW.y / 0.076, brow = floor(by), bz = hz / 0.23 + 0.5 * mod(brow, 2.0), ky = min(fract(by), 1.0 - fract(by)) * 0.076, kz = min(fract(bz), 1.0 - fract(bz)) * 0.23; fb *= (0.84 + 0.3 * rh(vec3(floor(bz), brow, 7.0))) * mix(0.7, 1.0, smoothstep(0.003, 0.009, min(ky, kz))); } /* its brick panels: stretcher courses, each brick its own tone */ /* the gallery wall's ashlar: coursed blocks, each its own tone, with mortar joints */ /* the gallery underside: timber boards and joists, not flat plaster */ // the wall heads sit in the eaves' shade, not lit like the wall below
#endif
    gl_FragColor.rgb = invAces(fb, uExp); }
  float fk = 1.0;
#if REALK > 0
  if (uFbOn > 0.5 && nookAt(vPW)) fk = 1.0 - nookCam(); if (uFbOn > 0.5 && vPW.x > 8.0 && vPW.y > 5.2 && vPW.y < 6.71 && abs(vPW.z) < 19.7) fk *= 1.0 - smoothstep(4.0, 5.6, cameraPosition.y); /* the stair corner, seen from the stair: no borrowed paint either (it tiled another photo's railing into a saw-tooth row) */
#endif
  float fw = 0.0; if (uFill > 0.5 && io >= 0 && seen < 0.5 && !(REALK > 0 && uFbOn > 0.5 && soffitAt(vPW)) && (REALK < 1 || dot(nN, normalize(uPP[io] - vPW)) > 0.15)) { /* real look: borrow paint only for a surface that faces the view it borrows from (wall heads above every camera smeared) */ float ok; vec3 fc = fillI(io, vPW, nN, uvo, ok); if (ok > 0.5) { fw = sk * fk; gl_FragColor.rgb = mix(gl_FragColor.rgb, invAces(fc, uExp), fw); } } // only where no view saw it at all: thin things a view did see (rails, chair backs, book edges) stay as they are
  float gwin = 0.0;
#if REALK > 0
  if (uTwoSide > 0.5 && vPW.x > 8.0 && vPW.y > 4.9 && vPW.y < 11.0 && abs(vPW.z) < 19.7) { gwin = smoothstep(4.0, 5.6, cameraPosition.y) * smoothstep(4.5, 6.0, cameraPosition.x); w *= 1.0 - gwin; } // the round windows beside the gallery, seen from the gallery: every photo saw them edge-on
#endif
  gl_FragColor.rgb = mix(gl_FragColor.rgb, invAces(mix(c2, c1, k), uExp), w); gl_FragColor.a = 1.0 - max(w, fw);
#if REALK > 0 && defined(USE_MAP) && defined(USE_INSTANCING)
  if (uLoose > 0.5 && w > 0.0) { float bk = (1.0 - smoothstep(1.2, 3.2, length(cameraPosition - vPW))) * w; if (bk > 0.0) { vec3 st = texture2D(map, vMapUv).rgb; float sl = dot(st, vec3(0.3, 0.59, 0.11)) / 0.8, ex = min(vMapUv.x - 0.08, 0.92 - vMapUv.x), ed = vMapUv.y < 0.985 ? mix(0.62, 1.0, smoothstep(0.0, 0.07, ex)) : 1.0; vec3 tn = vec3(1.0);
#ifdef USE_COLOR
    tn = mix(vec3(1.0), vColor.rgb / max(dot(vColor.rgb, vec3(0.3333)), 0.05), 0.22);
#endif
    gl_FragColor.rgb *= mix(vec3(1.0), clamp(sl * ed * tn, vec3(0.5), vec3(1.3)), bk * 0.85); } } /* shelved books close up: the photos are soft at arm's length, so each spine's own bands, edges and tint are laid over them (fades in under about 3 m) */
#endif
#if REALK > 0
  if (gwin > 0.0) gl_FragColor.rgb = mix(gl_FragColor.rgb, invAces(clamp(diffuseColor.rgb * 0.5, 0.0, 1.0) * vec3(0.8, 0.9, 1.06), uExp), gwin); // their own leaded glazing, at the photos' daylight level rather than blown white
#endif
  float eb = 0.0;
#if REALK > 0
  if (uRoof > 1.5 && uRoof < 2.5) { eb = smoothstep(16.8, 18.0, abs(vPW.z)); w *= 1.0 - eb; } /* the end bays' plaster: no roof photo saw it squarely (it smeared white low down), so it is the designed plaster, with more of its own mottling */
#endif
  float pane = 0.0; vec3 skyC = vec3(0.0); float sunG = 0.0;
  if (uRoof > 0.5 && uRoof < 1.5 && uSkyOn > 0.5) { float lu = dot(diffuseColor.rgb, vec3(0.3333)); pane = smoothstep(0.28, 0.5, lu); vec3 vd = normalize(vPW - cameraPosition); vd.y = abs(vd.y); /* the panes: clear glass with the sky behind, each pane's own tone and the grime along its bars kept */
    skyC = skyAt(vd) * mix(vec3(1.0), diffuseColor.rgb / max(lu, 0.05), 0.35) * (0.93 + 0.07 * smoothstep(0.5, 0.9, lu)); sunG = smoothstep(0.995, 0.9995, dot(vd, uSunD)); w = 0.0; }
  if (uRoof > 0.5) { if (uRoof > 2.5 && vPW.y < 13.28) w = 0.0; /* braces and wall posts below the hammer beam: the photos drew them as iron scrollwork */ vec3 rc = uRoof < 1.5 ? diffuseColor.rgb : uRoof < 2.5 ? roofPlaster(vPW) * (uRoofPh > 0.5 ? uRoofPlT : vec3(1.0)) * mix(vec3(1.0), (0.8 + 0.4 * rf(vPW * vec3(0.9, 0.9, 0.7) + 11.0)) * (0.92 + 0.16 * rn(vPW * vec3(3.1, 3.1, 1.7))) * vec3(1.3, 1.06, 0.72), eb) : roofTimber(vPW, nN) * (uRoofPh > 0.5 ? uRoofTiT : vec3(1.0)); gl_FragColor.rgb = invAces(mix(rc, mix(c2, c1, k) * uRoofGain, w), uExp); /* with roof photos, the designed roof is toned to them where it shows through */ gl_FragColor.a = 0.0; } // the roof: its own photos (views tagged roof) where they saw it, the designed roof under them as the soft fallback; no glow added on top
  if (pane > 0.0) { gl_FragColor.rgb = mix(gl_FragColor.rgb, invAces(skyC, uExp), pane); gl_FragColor.a = pane * sunG; } // only the sun itself glows; the rest of the sky stays crisp
  if (uDbg > 6.5) gl_FragColor.rgb = invAces(vec3(i1 < 0 ? 0.0 : float(i1 + 1) / float(NV), i2 < 0 ? 0.0 : float(i2 + 1) / float(NV), k), uExp); // 7: first view, second view, their blend
  else if (uDbg > 5.5) { if (fw > 0.5 && w < 0.5) gl_FragColor.rgb = invAces(vec3(0.0, 0.7, 0.2), uExp); } // filled: green
  else if (uDbg > 4.5) { if (sk > 0.0 && max(w, fw) < 0.5) gl_FragColor.rgb = invAces(vec3(0.6, 0.0, 0.6), uExp); } // uncovered: magenta
  else if (uDbg > 0.5) { vec3 hc = 0.5 + 0.5 * cos(6.2832 * (fract(float(i1) * 0.618) + vec3(0.0, 0.33, 0.67)));
    gl_FragColor.rgb = invAces(uDbg > 3.5 ? c1 : uDbg > 2.5 ? vec3(0.2) : uDbg > 1.5 ? (i1 < 0 ? vec3(0.6, 0.0, 0.6) : hc * w) : vec3(w), uExp); }
}`);
  };
  mat.customProgramCacheKey = () => 'essays-pilot-' + NV; mat.needsUpdate = true;
}

const DEPTH_MAT = () => new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uPP: { value: new THREE.Vector3() }, uPF: { value: new THREE.Vector3() } },
  vertexShader: 'varying vec3 vW; void main() { vec4 p = vec4(position, 1.0);\n#ifdef USE_INSTANCING\np = instanceMatrix * p;\n#endif\nvec4 w = modelMatrix * p; vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: 'uniform vec3 uPP, uPF; varying vec3 vW; void main() { gl_FragColor = vec4(1.0 / max(dot(vW - uPP, uPF), 0.01), 0.0, 0.0, 1.0); }' });

function depthMaps(renderer, scene, cams, skip, w = 1024, h = 576) { // per view: 1/distance along its view, 0 where nothing is
  const rt = new THREE.WebGLArrayRenderTarget(w, h, cams.length, { type: THREE.HalfFloatType, format: THREE.RedFormat, minFilter: REAL ? THREE.LinearFilter : THREE.NearestFilter, magFilter: REAL ? THREE.LinearFilter : THREE.NearestFilter, depthBuffer: true });
  rt.texture.generateMipmaps = false; const mat = DEPTH_MAT();
  const hidden = []; scene.traverse((o) => { if (!o.visible) return; const m = o.material, see = (q) => q.transparent || !q.depthWrite; if (skip.has(o) || o.isSkinnedMesh || o.isPoints || o.isLine || o.isSprite || (m && (Array.isArray(m) ? m.some(see) : see(m)))) { o.visible = false; hidden.push(o); } });
  const keep = [scene.background, scene.fog, scene.overrideMaterial, renderer.getClearColor(new THREE.Color()), renderer.getClearAlpha(), renderer.getRenderTarget()];
  scene.background = null; scene.fog = null; scene.overrideMaterial = mat; renderer.setClearColor(0x000000, 0);
  cams.forEach((cam, i) => { mat.uniforms.uPP.value.copy(cam.position); cam.getWorldDirection(mat.uniforms.uPF.value); renderer.setRenderTarget(rt, i); renderer.clear(); renderer.render(scene, cam); });
  [scene.background, scene.fog, scene.overrideMaterial] = keep; renderer.setClearColor(keep[3], keep[4]); renderer.setRenderTarget(keep[5]); for (const o of hidden) o.visible = true;
  return rt;
}

function paintLayers(renderer, n, w, h) { // every painting in one texture array: one sampler, however many views
  const rt = new THREE.WebGLArrayRenderTarget(w, h, n, { depthBuffer: false }); const t = rt.texture;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const mat = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, flip: { value: 0 } }, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform sampler2D t; uniform float flip; varying vec2 vUv; void main() { gl_FragColor = texture2D(t, vec2(flip > 0.5 ? 1.0 - vUv.x : vUv.x, vUv.y)); }' });
  const sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); sc.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
  const put = (tex, i, flip) => { mat.uniforms.t.value = tex; mat.uniforms.flip.value = flip ? 1 : 0; const prev = renderer.getRenderTarget(); renderer.setRenderTarget(rt, i); renderer.render(sc, cam); renderer.setRenderTarget(prev); tex.dispose(); };
  return { rt, put };
}

const kuwahara = () => new ShaderPass({ // a small 4-quadrant Kuwahara: flattens smooth gradients into strokes; alpha < 1 marks painted pixels, which it leaves alone
  uniforms: { tDiffuse: { value: null }, uPx: { value: new THREE.Vector2(1 / 1280, 1 / 720) }, uStep: { value: 1 }, uMix: { value: .9 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uPx; uniform float uStep, uMix; varying vec2 vUv;
  void main() { vec4 c0 = texture2D(tDiffuse, vUv); vec3 m0 = vec3(0.), m1 = vec3(0.), m2 = vec3(0.), m3 = vec3(0.), q0 = vec3(0.), q1 = vec3(0.), q2 = vec3(0.), q3 = vec3(0.); vec2 d = uPx * uStep;
    for (int j = 0; j <= 3; j++) for (int i = 0; i <= 3; i++) { vec2 o = vec2(float(i), float(j)) * d; vec3 a = texture2D(tDiffuse, vUv + vec2(-o.x, -o.y)).rgb, b = texture2D(tDiffuse, vUv + vec2(o.x, -o.y)).rgb, c = texture2D(tDiffuse, vUv + vec2(-o.x, o.y)).rgb, e = texture2D(tDiffuse, vUv + o).rgb;
      m0 += a; q0 += a * a; m1 += b; q1 += b * b; m2 += c; q2 += c * c; m3 += e; q3 += e * e; }
    m0 /= 16.; m1 /= 16.; m2 /= 16.; m3 /= 16.; vec3 v0 = abs(q0 / 16. - m0 * m0), v1 = abs(q1 / 16. - m1 * m1), v2 = abs(q2 / 16. - m2 * m2), v3 = abs(q3 / 16. - m3 * m3);
    float s0 = v0.r + v0.g + v0.b, s1 = v1.r + v1.g + v1.b, s2 = v2.r + v2.g + v2.b, s3 = v3.r + v3.g + v3.b; vec3 r = m0; float s = s0;
    if (s1 < s) { s = s1; r = m1; } if (s2 < s) { s = s2; r = m2; } if (s3 < s) { s = s3; r = m3; }
    gl_FragColor = vec4(mix(c0.rgb, r, uMix * clamp(c0.a, 0.0, 1.0)), c0.a); }`,
});

function laylightTex() { // the one glazing pattern: plain rectangular panes in thin iron bars, laid to the roof's own grid (cells between the
  // purlins at |x| 1.05 and the crossbeams every 4 m, 4 x 8 panes each), each pane a little different in tone, no two cells alike
  const Wd = 512, H = 4096, c = document.createElement('canvas'); c.width = Wd; c.height = H; const x = c.getContext('2d'); let sd = 11; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const rgb = (a, b, d) => `rgb(${Math.round(a)},${Math.round(b)},${Math.round(d)})`, cw = Wd / 3, ch = H / 10;
  for (let ci = 0; ci < 3; ci++) for (let cj = 0; cj < 10; cj++) for (let i = 0; i < 4; i++) for (let j = 0; j < 8; j++) {
    const x0 = ci * cw + i * cw / 4, y0 = cj * ch + j * ch / 8, w = cw / 4, h = ch / 8, l = .94 + r() * .1, t = (r() - .5) * 6, sky = 1 - Math.abs((x0 + w / 2) / Wd - .5) * .12;
    const R = 203 * l * sky + t, G = 208 * l * sky + t * .6, B = 204 * l * sky - t * .4, gr = x.createLinearGradient(x0, y0, x0 + w * (.3 + r() * .7), y0 + h);
    gr.addColorStop(0, rgb(R + 4, G + 4, B + 4)); gr.addColorStop(1, rgb(R - 5, G - 5, B - 4)); x.fillStyle = gr; x.fillRect(x0, y0, w, h);
    x.strokeStyle = 'rgba(70,64,56,.16)'; x.lineWidth = 5; x.strokeRect(x0 + 2.5, y0 + 2.5, w - 5, h - 5); } // a little grime along the bars
  for (let k = 0; k < 60; k++) { const g = x.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, `rgba(${r() < .5 ? '255,255,250' : '120,116,108'},.05)`); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.save(); x.translate(r() * Wd, r() * H); x.scale(60 + r() * 120, 100 + r() * 300); x.fillStyle = g; x.fillRect(-1, -1, 2, 2); x.restore(); } // weathering, sky behind
  x.fillStyle = '#1d1c1b'; for (let i = 0; i <= 12; i++) x.fillRect(i * cw / 4 - (i % 4 ? 2 : 6), 0, i % 4 ? 4 : 12, H);
  for (let j = 0; j <= 80; j++) x.fillRect(0, j * ch / 8 - (j % 8 ? 2 : 7), Wd, j % 8 ? 4 : 14);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

async function viewList() {
  let v = FALLBACK; try { const r = await fetch((Q.get('vdir') === 'pilot' ? 'paint/essays-pilot/' : DIR) + 'views.json', { cache: 'no-store' }); /* vdir=pilot: the painted look's 25 cameras, for coverage audits with src=none */ if (r.ok) v = await r.json(); } catch { /* the two pilot views */ }
  const only = Q.get('views'); return only ? v.filter((x) => only.split(',').includes(x.name)) : v;
}

// The fire as a drawn effect: three flat bands of colour with hard, slightly wobbly edges, redrawn 12 times a second (on twos),
// in place of the live cones, which read as plastic in front of the painted hearth.
function drawnFire(scene, renderer) {
  const g = scene.getObjectByName('fire'); if (!g || !g.children.length) return null;
  const box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
  for (const f of g.children) f.visible = false;
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { uT: { value: 0 }, uExp: { value: renderer.toneMappingExposure } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
varying vec2 vUv; uniform float uT, uExp;
const mat3 PIN = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
const mat3 POUT = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
vec3 invAces(vec3 c, float ex) { vec3 v = clamp(inverse(POUT) * clamp(c, 0.0, 1.0), 0.0, 1.0); vec3 A = 1.0 - 0.983729 * v, B = 0.0245786 - 0.4329510 * v, C = -(0.000090537 + 0.238081 * v);
  vec3 x = (-B + sqrt(max(B * B - 4.0 * A * C, 0.0))) / (2.0 * A); return max(inverse(PIN) * x, 0.0) / (ex / 0.6); }
vec3 toLin(vec3 c) { return pow(c, vec3(2.2)); }
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  float t = floor(uT * 12.0) / 12.0; vec2 u = vUv;
  float body = 1.0 - smoothstep(0.0, 0.36, abs(u.x - 0.5) - 0.08); // the fire sits in the middle of the grate
  float x = u.x * 7.0 + (n(vec2(u.y * 2.5 - t * 2.2, u.x * 1.3)) - 0.5) * 1.1 * u.y; // tongues: the tips sway, the base stays put
  float tri = 1.0 - abs(2.0 * fract(x) - 1.0), hgt = (0.4 + 0.6 * n(vec2(x * 0.9, t * 1.7))) * body; // each tongue rises and falls on its own
  float st = (n(vec2(u.x * 40.0, u.y * 6.0 - t * 1.3)) - 0.5) * 0.035; // knife strokes break up each band's edge: painted, not cut out
  float b0 = 0.08 + 0.25 * hgt, t1 = b0 + 0.62 * hgt * pow(tri, 0.75), t2 = b0 * 0.8 + 0.42 * hgt * pow(max(tri - 0.15, 0.0) / 0.85, 0.8), t3 = b0 * 0.6 + 0.22 * hgt * pow(max(tri - 0.35, 0.0) / 0.65, 0.85); // pointed tips, broad shoulders, short gaps
  float a1 = smoothstep(0.0, 0.025, t1 * body - u.y + st), a2 = smoothstep(0.0, 0.025, t2 * body - u.y + st), a3 = smoothstep(0.0, 0.025, t3 * body - u.y + st);
  vec3 col = mix(mix(vec3(0.80, 0.33, 0.10), vec3(0.97, 0.58, 0.20), a2), vec3(1.0, 0.86, 0.55), a3); // deep orange, orange, a pale gold core
  if (a1 < 0.01) discard;
  gl_FragColor = vec4(invAces(toLin(col), uExp), a1 * mix(0.55, 0.92, a2)); // the outer flame is thin and lets the firebox through
}`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(sz.z * .95, sz.y * .9), mat); m.rotation.y = Math.PI / 2; m.position.set(c.x - .02, box.min.y + sz.y * .45, c.z); m.renderOrder = 2; scene.add(m);
  m.onBeforeRender = (r, s, cam) => { const d = Math.atan2(cam.position.x - m.position.x, cam.position.z - m.position.z) - Math.PI / 2; m.rotation.y = Math.PI / 2 + Math.max(-.55, Math.min(.55, Math.atan2(Math.sin(d), Math.cos(d)))); }; // turns a little toward you, so from the chairs the flames aren't a flat card
  return mat;
}

export async function applyPilot({ scene, renderer, composer, mode, M = {}, skip = [], extra = {} }) {
  for (const k in M) if (M[k] && M[k].userData) M[k].userData.libKey = k; /* env-break.js tells the room's materials apart by these tags */
  const proj = mode === 'a', views = proj ? await viewList() : [], NV = Math.max(1, views.length), ROOFV = views.some((v) => v.roof); /* roof views (roof: true in views.json) paint only the roof; until there are any, the roof is wholly the designed one */
  const U = {
    uBrush: { value: brushTex() }, uBS: { value: .9 }, uJit: { value: .55 }, uAlb: { value: .32 }, uShade: { value: Q.get('shade') === '0' || (REAL && Q.get('shade') !== '1') ? 0 : 1 }, uExp: { value: renderer.toneMappingExposure }, uProj: { value: 0 }, uDbg: { value: +(Q.get('dbg') || 0) }, uBlend: { value: +(Q.get('blend') || (REAL ? .3 : .015)) },
    uWarm: { value: new THREE.Color(1, .38, .1) }, uWarmK: { value: 1.6 }, uCool: { value: new THREE.Vector3(.8, .9, 1.12) }, uCoolK: { value: 1 }, uSteps: { value: new THREE.Vector3(.55, 1.7, 3.4) }, uEdgeR: { value: Q.get('hy') === '0' ? 0 : 2 }, uFill: { value: Q.get('fill') === '0' ? 0 : 1 },
    uPTA: { value: null }, uPDA: { value: null }, uPM: { value: Array.from({ length: NV }, () => new THREE.Matrix4()) }, uPP: { value: Array.from({ length: NV }, () => new THREE.Vector3()) }, uPF: { value: Array.from({ length: NV }, () => new THREE.Vector3()) }, uPOn: { value: new Array(NV).fill(0) }, uRoofPh: { value: ROOFV ? 1 : 0 }, uRoofGain: { value: 1.5 }, uRoofPlT: { value: new THREE.Vector3(0.54, 0.51, 0.54) }, uRoofTiT: { value: new THREE.Vector3(0.3, 0.36, 0.44) }, /* measured: roof photo over designed roof, linear */ uPSk0: { value: Array.from({ length: NV }, (_, i) => new THREE.Vector3(...(views[i]?.skip ? views[i].skip.slice(0, 3) : [1e5, 1e5, 1e5]))) }, uPSk1: { value: Array.from({ length: NV }, (_, i) => new THREE.Vector3(...(views[i]?.skip ? views[i].skip.slice(3, 6) : [-1e5, -1e5, -1e5]))) }, uPRoof: { value: views.map((v) => (v.roof ? 1 : 0)).concat([0]).slice(0, NV) },
    uFbT: { value: null }, uFea: { value: Q.get('fea') === '0' ? 0 : 1 }, uSunD: { value: new THREE.Vector3(.76, .6, .24) }, uSkyOn: { value: REAL && Q.get('sky') !== '0' ? 1 : 0 }, uSkyT: { value: 0 },
  };
  const skipSet = new Set(); for (const o of skip) o?.traverse((c) => skipSet.add(c));
  const mats = new Set(), loose = new Set([M.dark, M.books, M.coal].filter(Boolean)); scene.traverse((o) => { if (!o.isMesh || skipSet.has(o) || o.isSkinnedMesh) return; for (const m of [].concat(o.material)) {
    if ((m.isMeshLambertMaterial || m.isMeshPhongMaterial) && !m.transparent) { mats.add(m); if (o.isInstancedMesh && m.map) loose.add(m); } // the shelved books
    else if (proj && m.isMeshBasicMaterial && m.map && m.fog === false && !m.transparent) mats.add(m); } }); // window glass and the skylight take the painting too
  for (const m of mats) { patch(m, U, NV); if (loose.has(m)) m.userData.uLoose.value = 1; }
  if (REAL) { for (const [k, v] of [['roofPlaster', 2], ['roofTimber', 3]]) if (M[k]?.userData.uRoof) { M[k].userData.uRoof.value = v; M[k].userData.uFlat.value = ROOFV ? 0 : 2; }
    const lg = scene.getObjectByName('roofGlass'); if (lg?.material.userData.uRoof) { Object.assign(lg.material, { map: laylightTex(), needsUpdate: true }); lg.material.color.set('#ffffff'); lg.material.userData.uRoof.value = 1; lg.material.userData.uFlat.value = ROOFV ? 0 : 2; } }
  scene.traverse((o) => { if (o.isDirectionalLight && o.castShadow) { o.shadow.radius = 3.5; renderer.shadowMap.needsUpdate = true; } }); // softer sun edges for the brush to break up
  const kw = kuwahara(); kw.setSize = (w, h) => { kw.uniforms.uPx.value.set(1 / w, 1 / h); kw.uniforms.uStep.value = Math.max(1.6, renderer.getPixelRatio() * 1.1); }; composer.insertPass(kw, 1);
  const { width, height } = renderer.getDrawingBufferSize(new THREE.Vector2()); kw.setSize(width, height); if (REAL) { kw.uniforms.uMix.value = 0; kw.enabled = false; } /* it did nothing here but read every pixel 64 times */
  for (const p of composer.passes) if (p.materialHighPassFilter) { const m = p.materialHighPassFilter; m.fragmentShader = m.fragmentShader.replace('gl_FragColor = mix( outputColor, texel, alpha );', 'gl_FragColor = mix( outputColor, texel, alpha * clamp( texel.a, 0.0, 1.0 ) );'); m.needsUpdate = true; }
  for (const p of composer.passes) if (p.isOutputPass || p.constructor.name === 'OutputPass') { const m = p.material; m.fragmentShader = m.fragmentShader.replace(/}\s*$/, '\tgl_FragColor.a = 1.0;\n}'); m.needsUpdate = true; } // the canvas is see-through: the mask kept in alpha must not let the page show through
  // painted pixels already have their glow painted in: don't glow them twice, and spread no glow onto them
  if (proj) for (const p of composer.passes) if (p.blendMaterial) Object.assign(p.blendMaterial, { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, needsUpdate: true });
  if (proj) scene.traverse((o) => { const m = o.material; if (o.isMesh && m && !Array.isArray(m) && m.transparent && m.blending === THREE.AdditiveBlending) o.visible = false; }); // live beams and light pools would double the painted ones
  const fireM = proj && !REAL ? drawnFire(scene, renderer) : null; if (proj && REAL) { const fg = scene.getObjectByName('fire'); if (fg) for (const f of fg.children) f.visible = false; } /* real look: the hearth keeps its glow, the 3D flame cones go */ if (fireM) { const t0 = performance.now(); (function tick() { fireM.uniforms.uT.value = (performance.now() - t0) / 1000; requestAnimationFrame(tick); })(); }
  const ready = [];
  if (proj && views.length) {
    const cams = views.map((v) => { const c = new THREE.PerspectiveCamera(58, 16 / 9, .1, 120); c.position.set(...v.pos); c.lookAt(...v.at); c.updateMatrixWorld(); c.updateProjectionMatrix(); return c; });
    cams.forEach((c, i) => { U.uPM.value[i].multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); U.uPP.value[i].copy(c.position); c.getWorldDirection(U.uPF.value[i]); });
    U.uPDA.value = depthMaps(renderer, scene, cams, skipSet).texture;
    const L = paintLayers(renderer, NV, SMALL ? 1280 : 1920, SMALL ? 720 : 1080); U.uPTA.value = L.rt.texture; U.uProj.value = 1;
    const loader = new THREE.TextureLoader(), at = new THREE.Vector3(...views[0].pos);
    const order = views.map((v, i) => i).sort((a, b) => at.distanceTo(cams[a].position) - at.distanceTo(cams[b].position)); // the opening view's neighbours first
    if (SRC === 'none') for (const i of order) U.uPOn.value[i] = 1;
    else for (const i of order) ready.push(loader.loadAsync(src(views[i])).then((t) => { t.colorSpace = THREE.NoColorSpace; L.put(t, i, !!views[i].mirror); U.uPOn.value[i] = 1; }).catch((e) => console.warn('view did not load', views[i].name, e)));
  }
  await Promise.all(ready);
  if (Q.get('hy') !== '0') { // hybrid: the floor and the furniture take painted textures (lit by b), since no single painting fits them from every side
    const loader = new THREE.TextureLoader(), sw = async (f, rep) => { const t = await loader.loadAsync(DIR + f); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t; };
    const [fl, wd, pl, lth] = await Promise.all([sw('floor.webp', 2.4 / 3.6).catch(() => null), sw(Q.get('wood') || 'wood.webp', 1).catch(() => null), sw('plaster.webp', 4 / 2.4).catch(() => null), sw('leather.webp', 1 / .55).catch(() => null)]);
    if (lth && M.leather) { M.leather.map = lth; M.leather.emissiveMap = lth; M.leather.color.set('#e0d4d0'); M.leather.emissive.set('#5a4a46'); M.leather.needsUpdate = true; } // the armchairs in the fireplace painting's own leather
    if (pl && M.plaster) { M.plaster.map = pl; M.plaster.emissiveMap = pl; M.plaster.color.set('#000000'); M.plaster.emissive.set('#dcdce4'); M.plaster.needsUpdate = true; } // the low ceilings, in the end rooms' own painted plaster, lit as painted (lamplight from below turned them rust)
    if (fl && M.floor) { M.floor.map = fl; M.floor.color.set('#ece4d8'); M.floor.specular.set('#2a2018'); M.floor.userData.uFlat.value = 1; M.floor.needsUpdate = true; }
    if (wd && M.wood) { M.wood.map = wd; M.wood.color.set('#ffffff'); M.wood.userData.uFlat.value = 1; M.wood.needsUpdate = true; }
    if (REAL) { /* photographed swatches carry their own colour: neutral tints, the leather lit rather than glowing */
      if (fl && M.floor) { M.floor.color.set('#cfd2d4'); M.floor.specular.set('#3a3a3a'); M.floor.shininess = 60; }
      if (lth && M.leather) { M.leather.color.set('#ffffff'); M.leather.emissive.set('#6e625e'); }
      if (wd && M.wood) { M.wood.color.set('#bdb6bc'); M.wood.userData.uFlat.value = 1.5; } /* the desks and gallery boards read orange beside the photographed shelves and stair: a cooler, darker tint */ }
    if (REAL && Q.get('fb') !== '0') { /* photo-matched fallback (&fb=0 shows the old lit colours): undersides, arch soffits, the gallery soffit, the end rooms' ceilings and any patch no photo saw
      take each material's colour as the photos show it (sampled from p14/p18/p2/p1), with grain cut from p18's ashlar and p14's plaster, instead of the lit material, which went orange */
      const fbt = await loader.loadAsync(DIR + 'fallback.webp').catch(() => null);
      if (fbt) { fbt.colorSpace = THREE.NoColorSpace; fbt.wrapS = fbt.wrapT = THREE.RepeatWrapping; fbt.anisotropy = 4; U.uFbT.value = fbt;
        const lin = (r, g, b) => new THREE.Vector3(...[r, g, b].map((c) => { c /= 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }));
        for (const [k, c, kk, ch] of [['stone', [158, 134, 102], .6, 0], ['trim', [168, 146, 113], .45, 0], ['brick', [128, 74, 58], .5, 0], ['plaster', [142, 123, 99], .3, 1], ['ceil', [142, 123, 99], .3, 1], ['timber', [54, 48, 44], .25, 0]])
          if (M[k]?.userData.uFbOn) { M[k].userData.uFbOn.value = 1; M[k].userData.uFbC.value.copy(lin(...c)); M[k].userData.uFbK.value = kk; M[k].userData.uFbCh.value = ch; } } }
    for (const k of ['brass', 'cream', 'rod', ...(REAL && Q.get('bake') !== '0' ? ['iron'] : [])]) if (M[k]) M[k].userData.uFlat.value = 2; // rails, lamp globes, fittings: too thin for the 1024-wide depth maps, the paint on them came out jagged
  if (M.leather) M.leather.userData.uFlat.value = 2; // one oxblood leather everywhere: the paintings disagree on the chairs (bright red in one, brown in the next), so paint on them would change colour as you walk
  if (REAL) scene.traverse((o) => { const m = o.material; if (o.isInstancedMesh && m?.userData?.uFlat && !m.map && m.color?.getHexString() === '5b2a1a') { /* the reading chairs: the photos smeared red and white over their thin legs and hoops; plain mahogany in the desks' grain */
    m.userData.uFlat.value = 2; if (M.wood?.map) { m.map = M.wood.map; m.color.set('#8c705f'); } m.needsUpdate = true; } });
  if (M.coal) { // the back of the firebox: soot over an ember glow, drawn here, not projected (the paintings' flames landed on it as dark drips seen from the chairs)
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 256; const x = cv.getContext('2d'), gr = x.createLinearGradient(0, 256, 0, 0);
    gr.addColorStop(0, '#c85c1c'); gr.addColorStop(.2, '#8e3412'); gr.addColorStop(.5, '#42190c'); gr.addColorStop(1, '#180d09'); x.fillStyle = gr; x.fillRect(0, 0, 64, 256);
    for (let i = 0; i < 90; i++) { x.globalAlpha = .1; x.fillStyle = i % 2 ? '#000000' : '#6a3014'; x.fillRect((i * 37) % 64, (i * 53) % 256, 8 + (i * 7) % 18, 2 + i % 3); } // a few dry strokes
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.set(1 / 3, 1 / 2.1);
    M.coal.map = null; M.coal.color.set('#000000'); M.coal.emissive.set('#ffffff'); M.coal.emissiveMap = t; M.coal.userData.uFlat.value = 2; M.coal.needsUpdate = true; }
    if (pl && M.ceil) { M.ceil.map = pl; M.ceil.emissiveMap = pl; M.ceil.color.set('#000000'); M.ceil.emissive.set('#d2cbcc'); M.ceil.userData.uFlat.value = REAL ? 0 : 2; M.ceil.needsUpdate = true; } // gallery ceilings: the rooms' own painted plaster (the paintings invented clouds up there, and timber boards read as dark streaks, worst on phones); the real look keeps its photos there
  }
  return { U, kw, mats: mats.size, views: views.map((v) => v.name), set: (k, v) => { if (U[k]?.value?.set && Array.isArray(v)) U[k].value.set(...v); else if (U[k]) U[k].value = v; else if (k === 'kuwa') kw.uniforms.uMix.value = v; } };
}
