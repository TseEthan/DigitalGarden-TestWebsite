import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { addInk } from './ink.js';
import { PAINT, paintTex, paintMats, paintUniforms, skyGLSL, surfGLSL } from './paint.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = Math.min(innerWidth, innerHeight) < 600;
const C = (h) => new THREE.Color(h), v = new THREE.Vector3();
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('world'), antialias: true, powerPreference: 'high-performance' }); }
catch (e) { document.getElementById('fail').style.display = 'block'; throw e; }
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xffffff, 120, 1500);
const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 6000);
const pm = new THREE.PMREMGenerator(renderer);
const envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture;

/* ---------- where things are ---------- */
const HUB = new THREE.Vector3(0, 0, -430);      // the city block that opens up
const DEPTH = -95;                               // how far below it the watch sits
const SUN = new THREE.Vector3(0.10, 0.035, -1).normalize();
const STAR = new THREE.Vector3(0, Math.tan(19.5 * Math.PI / 180), -1).normalize(); // straight above the one window that stays lit in New York

const U = {
  uFog: { value: C('#e8a878') }, uNight: { value: 0 }, uIris: { value: 0 }, uTime: { value: 0 },
  uTop: { value: C('#2f5d73') }, uMid: { value: C('#d99a78') }, uLow: { value: C('#ffc98a') },
  ...paintUniforms('uPSky', 'home:sky'), ...paintUniforms('uPNight', 'home:nightSky'),
  uSun: { value: SUN }, uSunAmt: { value: 1 }, uHub: { value: new THREE.Vector2(HUB.x, HUB.z) }, uPx: { value: 1 }, uLit: { value: 1300 }, uStars: { value: 1 }, uMenu: { value: 1 },
};
const POWER = `uniform float uLit;float power(vec2 p){return 1.-smoothstep(uLit-110.,uLit,distance(p,uHub));}`;
const FOG = `vec3 haze(vec3 c,float d){return mix(c,uFog,1.-exp(-pow(max(d,0.)/900.,1.35)));}`;

/* ---------- sky ---------- */
const sky = new THREE.Mesh(new THREE.SphereGeometry(4000, 48, 32), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, uniforms: U,
  vertexShader: `varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader: `varying vec3 vD;uniform vec3 uTop,uMid,uLow,uSun;uniform float uSunAmt,uNight;${skyGLSL('uPSky')}${skyGLSL('uPNight')}
  float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}
  void main(){vec3 d=normalize(vD);float e=d.y;
    vec3 c=mix(uLow,uMid,smoothstep(-.02,.16,e));c=mix(c,uTop,smoothstep(.1,.62,e));c=mix(uPSkySky(c,d),uPNightSky(c,d),smoothstep(.3,.8,uNight)); // painted skies, if any
    float s=max(dot(d,uSun),0.);
    c+=uSunAmt*(vec3(1.,.62,.3)*pow(s,10.)*.22+vec3(1.,.74,.45)*pow(s,420.)*.5+vec3(1.,.88,.66)*smoothstep(.99955,.99968,s)*1.5);
    c+=(h(gl_FragCoord.xy)-.5)/200.;gl_FragColor=vec4(c,1.);}`,
}));
sky.renderOrder = -10; scene.add(sky);

const starMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: U,
  vertexShader: `attribute float aS;varying float vA;uniform float uNight,uTime,uPx,uStars,uMenu;
  void main(){vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;
  float tw=.92+.08*sin(uTime*.7+aS*90.);vA=smoothstep(.35,1.,uNight)*tw*(.30+aS*.70)*uStars;vec2 nd=gl_Position.xy/max(gl_Position.w,1e-4);vA*=1.-.94*uMenu*smoothstep(.54,.68,nd.x)*smoothstep(.28,.42,nd.y);gl_PointSize=(2.3+1.6*aS*aS)*uPx;}`,
  fragmentShader: `varying float vA;void main(){float r=length(gl_PointCoord-.5);gl_FragColor=vec4(vec3(.93,.95,1.),smoothstep(.5,.1,r)*vA);}`,
});
{
  const n = 4200, p = new Float32Array(n * 3), s = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const y = rnd() * 0.98 + 0.01, a = rnd() * Math.PI * 2, r = Math.sqrt(1 - y * y);
    p.set([Math.cos(a) * r * 3500, y * 3500, Math.sin(a) * r * 3500], i * 3); s[i] = Math.pow(rnd(), 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aS', new THREE.BufferAttribute(s, 1));
  const stars = new THREE.Points(g, starMat); stars.frustumCulled = false; sky.add(stars);
}
const north = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uA: { value: 0 }, uTime: U.uTime },
  vertexShader: `varying vec2 v;void main(){v=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader: `varying vec2 v;uniform float uA,uTime;void main(){float r=length(v)*2.;float b=1.+.06*sin(uTime*.9);
    float core=exp(-r*r*2600.)*3.;float glow=.012/(r*r*9.+.02)*.5;
    float ray=exp(-abs(v.x)*420.)*exp(-abs(v.y)*(9.))+exp(-abs(v.y)*420.)*exp(-abs(v.x)*14.);
    float a=(core+glow+ray*.8)*smoothstep(1.,.35,r)*uA*b;gl_FragColor=vec4(vec3(1.,.95,.85)*a,a);}`,
}));
north.position.copy(STAR).multiplyScalar(3200); north.lookAt(0, 0, 0); sky.add(north);

/* ---------- city ---------- */
const CELL = 11, ROAD_X = 6, ROAD_Z = 4;
const spots = [];
const X = small ? 46 : 64, Z = small ? 62 : 84;
for (let i = -X; i <= X; i++) for (let j = 0; j < Z; j++) {
  if (((i % ROAD_X) + ROAD_X) % ROAD_X === 0 || j % ROAD_Z === 0) continue;
  const x = i * CELL, z = -165 - j * CELL;
  const dt = Math.hypot(x - 120, z + 800), core = Math.exp(-(dt * dt) / 9000), mid = Math.exp(-Math.pow(Math.hypot(x + 190, z + 640), 2) / 5000);
  if (rnd() < 0.1 * (1 - core)) continue;
  let h = 2.5 + rnd() * 5 + (rnd() < 0.06 ? rnd() * 12 : 0);
  h += core * (18 + Math.pow(rnd(), 2.6) * 120) + mid * Math.pow(rnd(), 2) * 46;
  spots.push([x + (rnd() - .5) * 2, z + (rnd() - .5) * 2, 6 + rnd() * 3.4, h, 6 + rnd() * 3.4, rnd()]);
}
const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0);
const cityMat = new THREE.ShaderMaterial({
  uniforms: U,
  vertexShader: `attribute float aR;varying vec3 vW,vN;varying float vR,vD;uniform vec2 uHub;uniform float uIris;
  void main(){vec4 w=instanceMatrix*vec4(position,1.);vec2 c=vec2(instanceMatrix[3].x,instanceMatrix[3].z);
    float k=smoothstep(uIris,uIris+45.+uIris*.4,distance(c,uHub)+1.);if(uIris<.5)k=1.;
    w.y=w.y*k-(1.-k)*2.;vW=w.xyz;vN=normal;vR=aR;vec4 m=viewMatrix*w;vD=-m.z;gl_Position=projectionMatrix*m;}`,
  fragmentShader: `varying vec3 vW,vN;varying float vR,vD;uniform vec3 uFog,uSun,uMid;uniform float uNight,uIris;uniform vec2 uHub;${FOG}${POWER}
  float h(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453);}
  void main(){if(vW.y<.04||vN.y<-.5||(uIris>.5&&distance(vW.xz,uHub)<uIris))discard; // nothing shows through the ground
    vec3 base=mix(vec3(.36,.29,.25),vec3(.62,.50,.41),vR);
    float l=max(dot(vN,normalize(uSun+vec3(-.3,.35,.5))),0.);
    vec3 day=base*(.28+.5*l)+uMid*.12*vN.y;vec3 ngt=vec3(.012,.020,.022)+base*.03*vN.y;
    vec3 c=mix(day,ngt,uNight);
    if(vN.y<.5){float u=abs(vN.x)>.5?vW.z:vW.x;vec2 g=vec2(u/1.7,vW.y/2.1);vec2 f=fract(g),px=fwidth(g);
      float w=smoothstep(.24-px.x,.24+px.x,f.x)*(1.-smoothstep(.78-px.x,.78+px.x,f.x))*smoothstep(.3-px.y,.3+px.y,f.y)*(1.-smoothstep(.74-px.y,.74+px.y,f.y));float r=h(vec3(floor(g),floor(vR*99.)));
      float on=step(.62-.1*uNight,r)*smoothstep(.12,.7,uNight+r*.25);float far=1.-smoothstep(.22,.62,max(px.x,px.y)),mean=.40*smoothstep(.12,.7,uNight+.12);
      vec3 lc=mix(vec3(1.,.60,.27),vec3(1.,.72,.42),fract(r*17.));
      c+=mix(vec3(1.,.64,.32)*mean*.24,lc*on*w*1.15,far)*(.35+.65*uNight)*power(vW.xz);}
    gl_FragColor=vec4(haze(c,vD),1.);}`,
});
const city = new THREE.InstancedMesh(box, cityMat, spots.length);
{
  const m = new THREE.Matrix4(), r = new Float32Array(spots.length);
  spots.forEach(([x, z, w, h, d, q], i) => { m.makeScale(w, h, d).setPosition(x, 0, z); city.setMatrixAt(i, m); r[i] = q; });
  box.setAttribute('aR', new THREE.InstancedBufferAttribute(r, 1)); city.frustumCulled = false;
}
const above = new THREE.Group(); scene.add(above); above.add(city);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 3200).rotateX(-Math.PI / 2).translate(0, 0, -1700), new THREE.ShaderMaterial({
  side: THREE.DoubleSide, uniforms: U,
  vertexShader: `varying vec3 vW;varying float vD;void main(){vW=position;vec4 m=modelViewMatrix*vec4(position,1.);vD=-m.z;gl_Position=projectionMatrix*m;}`,
  fragmentShader: `varying vec3 vW;varying float vD;uniform vec3 uFog;uniform float uNight,uIris;uniform vec2 uHub;${FOG}${POWER}
  void main(){float d=distance(vW.xz,uHub);if(uIris>.5&&d<uIris)discard;
    vec3 c=mix(vec3(.22,.19,.15),vec3(.012,.018,.018),uNight);c=haze(c,vD);
    if(uIris>.5)c+=vec3(1.,.58,.26)*exp(-(d-uIris)*.16)*.9*power(vW.xz)*smoothstep(3.,34.,abs(cameraPosition.y))*smoothstep(.02,.16,abs(normalize(cameraPosition-vW).y));gl_FragColor=vec4(c,1.);}`,
}));
above.add(ground);

{ // street lights: long avenues running to the horizon
  const p = [], s = [];
  const push = (x, z) => { p.push(x + (rnd() - .5), 1.6, z + (rnd() - .5)); s.push(rnd()); };
  for (let i = -X; i <= X; i += ROAD_X) for (let z = -160; z > -165 - Z * CELL; z -= small ? 10 : 6) { push(i * CELL - 2, z); push(i * CELL + 2, z - 3); }
  for (let j = 0; j < Z; j += ROAD_Z) for (let x = -X * CELL; x < X * CELL; x += small ? 16 : 10) push(x, -165 - j * CELL);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(s, 1));
  const lights = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: U,
    vertexShader: `attribute float aS;varying float vA,vS;uniform float uNight,uPx,uIris;uniform vec2 uHub;${POWER}
    void main(){vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;float d=-m.z;vS=aS;
      vA=smoothstep(.1+aS*.35,.75,uNight+.22)*exp(-d/1500.)*power(position.xz);if(uIris>.5)vA*=smoothstep(uIris+25.,uIris+110.,distance(position.xz,uHub));vA*=smoothstep(-1080.,-760.,position.z);
      float sz=560./d;vA*=min(1.,pow(sz/2.4,1.15));gl_PointSize=clamp(sz,2.4,7.)*uPx;}`,
    fragmentShader: `varying float vA,vS;void main(){float r=length(gl_PointCoord-.5);vec3 c=mix(vec3(1.,.58,.24),vec3(1.,.84,.6),vS);
      gl_FragColor=vec4(c*1.9,smoothstep(.5,.0,r)*vA);}`,
  }));
  lights.frustumCulled = false; above.add(lights);
}
{ // mountain ridges
  const ridge = (z, hgt, tone, sd) => {
    const s = new THREE.Shape(); s.moveTo(-3200, -20);
    for (let x = -3200; x <= 3200; x += 24) {
      const n = Math.sin(x * .0021 + sd) * .5 + Math.sin(x * .0057 + sd * 2.1) * .28 + Math.sin(x * .0163 + sd * 3.7) * .12 + Math.sin(x * .049 + sd) * .05;
      s.lineTo(x, hgt * (.62 + n * .55));
    }
    s.lineTo(3200, -20);
    const m = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.ShaderMaterial({
      uniforms: { ...U, uTone: { value: tone } },
      vertexShader: `void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform vec3 uFog,uTop;uniform float uTone,uNight;void main(){vec3 c=mix(uTop*.75,uFog,uTone);gl_FragColor=vec4(mix(c,c*.6,uNight),1.);}`,
    }));
    m.position.z = z; above.add(m);
  };
  ridge(-2500, 250, .72, 1.3); ridge(-2100, 165, .5, 4.1);
}

/* ---------- the overlook ---------- */
const sunLight = new THREE.DirectionalLight(0xffc08a, 3); sunLight.position.set(-50, 34, 34); above.add(sunLight);
const hemi = new THREE.HemisphereLight(0x9fb8c4, 0x3a3428, 1); above.add(hemi);
const near = new THREE.Group(); above.add(near);
const hillY = (x, z) => {
  const edge = -16 + Math.sin(x * .045) * 5 + Math.sin(x * .13) * 1.6;
  const f = ss(edge - 150, edge, z);
  return 56 * f - 1 + (1 - Math.abs(f * 2 - 1)) * (Math.sin(x * .06 + z * .05) * 4 + Math.sin(x * .15 - z * .11) * 1.8) - Math.max(0, Math.abs(x) - 70) * .16 * f;
};
{
  const g = new THREE.PlaneGeometry(560, 300, 140, 90).rotateX(-Math.PI / 2).translate(0, 0, -60), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, hillY(p.getX(i), p.getZ(i)));
  g.computeVertexNormals();
  near.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#4b4a30', roughness: 1 })));
  // chaparral
  const n = small ? 900 : 2200, bush = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, flatShading: true }), n);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
  for (let i = 0; i < n; i++) {
    let x, z; do { x = (rnd() - .5) * 420; z = -14 - rnd() * 150; } while (Math.abs(x - 17) < 28 && z > -60);
    const s = .7 + rnd() * rnd() * 3.4;
    m.compose(new THREE.Vector3(x, hillY(x, z) + s * .25, z), q.setFromEuler(new THREE.Euler(rnd() * 3, rnd() * 3, 0)), new THREE.Vector3(s, s * .8, s));
    bush.setMatrixAt(i, m); bush.setColorAt(i, col.setHSL(.2 + rnd() * .09, .24, .1 + rnd() * .1));
  }
  near.add(bush);
}
const glowMat = new THREE.MeshBasicMaterial({ color: '#ffb765' });
{ // a hilltop observatory, stylised rather than a copy of any one building
  const o = new THREE.Group(); o.position.set(14, 53, -38); near.add(o); o.renderOrder = 11; // drawn after the painted backdrop, if there is one
  const wall = new THREE.MeshStandardMaterial({ color: '#efe6d6', roughness: .85 });
  const copper = new THREE.MeshStandardMaterial({ color: '#6d5443', roughness: .5, metalness: .55, envMap: envTex, envMapIntensity: .35 });
  const cyl = (r, h, y, mat = wall, r2 = r) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, h, 72), mat); m.position.y = y + h / 2; o.add(m); return m; };
  const b = (w, h, d, x, y, z, mat = wall) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y + h / 2, z); o.add(m); return m; };
  b(46, 7.5, 16, 6, 0, 3); b(47, .7, 17, 6, 7.5, 3);
  cyl(10.5, 12, 0); cyl(11, .7, 11.6); cyl(10.2, 1.4, 12.2); cyl(10.6, .4, 13.5);
  for (let i = 0; i < 20; i++) {
    const a = i / 20 * Math.PI * 2, m = b(1, 10.6, .7, Math.cos(a) * 10.6, .5, Math.sin(a) * 10.6); m.rotation.y = -a + Math.PI / 2;
    const w = b(1, 4.6, .2, Math.cos(a + .157) * 10.5, 3.6, Math.sin(a + .157) * 10.5, glowMat); w.rotation.y = -(a + .157) + Math.PI / 2;
  }
  for (let i = 0; i < 9; i++) b(.95, 3.4, .2, -14.5 + i * 5, 2, -5.1, glowMat);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(9.9, 72, 36, 0, Math.PI * 2, 0, Math.PI / 2), copper); dome.position.y = 13.9; o.add(dome);
  for (let i = 0; i < 28; i++) { const t = new THREE.Mesh(new THREE.TorusGeometry(9.93, .07, 5, 40, Math.PI), copper); t.position.y = 13.9; t.rotation.y = i / 28 * Math.PI; o.add(t); }
  const slit = new THREE.Mesh(new THREE.SphereGeometry(10.02, 8, 32, -.085, .17, .1, 1.25), glowMat); slit.position.y = 13.9; slit.rotation.y = 2.15; o.add(slit);
  // the modelled building (blender/observatory.py) replaces the simple one above once it arrives
  const trim = new THREE.MeshStandardMaterial({ color: '#e2d6c2', roughness: .8 }), dark = new THREE.MeshStandardMaterial({ color: '#4a3d33', roughness: .7 }), MAT = { wall, trim, copper, glow: glowMat, dark };
  const draco = new DRACOLoader().setDecoderPath(new URL('./vendor/three/addons/libs/draco/gltf/', import.meta.url).href);
  new GLTFLoader().setDRACOLoader(draco).load(new URL('./models/observatory.glb', import.meta.url).href, (gl) => {
    const parts = []; gl.scene.traverse((m) => { if (m.isMesh) parts.push(m); }); o.clear();
    for (const m of parts) { m.material = MAT[m.material.name] || wall; m.removeFromParent(); o.add(m); }
    for (const m of [wall, trim, copper, dark]) m.side = THREE.DoubleSide; paintMats(MAT, 'obs'); draco.dispose();
  });
  // terrace wall
  const t = new THREE.MeshStandardMaterial({ color: '#d9cdb9', roughness: .9 });
  const par = new THREE.Mesh(new THREE.BoxGeometry(74, 1.9, .8), t); par.position.set(-22, 56.2, -9); near.add(par);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(74.6, .28, 1.2), t); cap.position.set(-22, 57.25, -9); near.add(cap);
  const pave = new THREE.Mesh(new THREE.BoxGeometry(90, .4, 80), new THREE.MeshStandardMaterial({ color: '#8f8069', roughness: 1 })); pave.position.set(-14, 55.1, 31); near.add(pave);
}

/* ---------- the watch movement ---------- */
const watch = new THREE.Group(); watch.position.set(HUB.x, DEPTH, HUB.z); watch.rotation.x = -Math.PI / 2; scene.add(watch);
const metal = (c, r = .28) => new THREE.MeshStandardMaterial({ color: c, metalness: 1, roughness: r, envMap: envTex, envMapIntensity: .6, fog: false });
const BRASS = metal('#c9924a', .38), ROSE = metal('#b8694a', .4), STEEL = metal('#8f9a9b', .43), DARK = metal('#2a302e', .5), BLUE = metal('#274a86', .42);
const RUBY = new THREE.MeshStandardMaterial({ color: '#b3123a', emissive: '#7a0a26', emissiveIntensity: .7, roughness: .4, fog: false });
function gearGeo(T, m, depth, spokes) {
  const rp = T * m / 2, ro = rp + m * .9, ri = rp - m * 1.1, s = new THREE.Shape(), st = Math.PI * 2 / T;
  for (let i = 0; i < T; i++) {
    const a = i * st; [[ri, -.29], [rp, -.235], [ro, -.1], [ro, .1], [rp, .235], [ri, .29]].forEach(([r, k], n) => {
      const x = Math.cos(a + k * st) * r, y = Math.sin(a + k * st) * r; (i || n) ? s.lineTo(x, y) : s.moveTo(x, y);
    });
  }
  s.closePath();
  if (spokes) {
    const r1 = Math.max(rp * .2, m * 2), r2 = ri - m * 1.9, w = rp * .045 + m * .18;
    for (let i = 0; i < spokes; i++) {
      // each window between spokes has rounded inside corners, as a real watch wheel's crossings do
      const a0 = i / spokes * Math.PI * 2, a1 = (i + 1) / spokes * Math.PI * 2, h = new THREE.Path(), f = Math.min(m * 1.4, (r2 - r1) * .22);
      const P = (r, a) => new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r), O0 = P(r2, a0 + w / r2), O1 = P(r2, a1 - w / r2), I0 = P(r1, a0 + w / r1), I1 = P(r1, a1 - w / r1);
      const toward = (p, q, d) => p.clone().add(q.clone().sub(p).normalize().multiplyScalar(d)), start = P(r2, a0 + (w + f) / r2), e1 = toward(O1, I1, f), e2 = toward(I1, O1, f), e3 = toward(I0, O0, f), e4 = toward(O0, I0, f);
      h.moveTo(start.x, start.y); h.absarc(0, 0, r2, a0 + (w + f) / r2, a1 - (w + f) / r2, false); h.quadraticCurveTo(O1.x, O1.y, e1.x, e1.y); h.lineTo(e2.x, e2.y);
      const i1 = P(r1, a1 - (w + f * .6) / r1); h.quadraticCurveTo(I1.x, I1.y, i1.x, i1.y); h.absarc(0, 0, r1, a1 - (w + f * .6) / r1, a0 + (w + f * .6) / r1, true); h.quadraticCurveTo(I0.x, I0.y, e3.x, e3.y); h.lineTo(e4.x, e4.y); h.quadraticCurveTo(O0.x, O0.y, start.x, start.y); s.holes.push(h);
    }
  }
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: m * .1, bevelSize: m * .08, bevelSegments: 1, curveSegments: 24 });
  return g;
}
const gears = [];
function gear({ T, m = 1, depth = 1.6, spokes = 5, mat = BRASS, z = 0, on, at, axle }) {
  // on+at: meshes with gear `on` at angle `at`. axle: shares a shaft with another gear.
  const g = { T, m, on, at, axle, rot: 0, mesh: new THREE.Mesh(gearGeo(T, m, depth, spokes), mat) };
  const src = on || axle, p = src ? src.mesh.position : new THREE.Vector3(), d = on ? (on.T + T) * m / 2 : 0;
  g.mesh.position.set(p.x + Math.cos(at || 0) * d, p.y + Math.sin(at || 0) * d, z); watch.add(g.mesh); gears.push(g);
  if (!axle) {
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(m * .9, m * .9, 22, 24).rotateX(Math.PI / 2), STEEL); pin.position.set(g.mesh.position.x, g.mesh.position.y, 1); watch.add(pin);
    const j = new THREE.Mesh(new THREE.TorusGeometry(m * 1.5, m * .5, 14, 32), RUBY); j.position.set(pin.position.x, pin.position.y, z + depth + .5); watch.add(j);
  }
  return g;
}
const g0 = gear({ T: 72, spokes: 5, z: 0 });
const g0p = gear({ T: 18, spokes: 0, z: 2.4, depth: 4, mat: STEEL, axle: g0 });
const g1 = gear({ T: 16, spokes: 0, on: g0, at: .55, depth: 5, mat: STEEL });
const g2 = gear({ T: 60, spokes: 6, axle: g1, z: 6, mat: ROSE });
const g3 = gear({ T: 14, spokes: 0, on: g2, at: 2.5, z: 5, depth: 4, mat: STEEL });
const g4 = gear({ T: 48, spokes: 4, axle: g3, z: 10.5, depth: 1.3 });
const g5 = gear({ T: 40, spokes: 5, on: g0, at: 3.5, mat: ROSE });
const g6 = gear({ T: 26, spokes: 4, on: g5, at: 4.6, mat: BRASS });
const g7 = gear({ T: 30, spokes: 4, on: g0, at: 4.95, mat: STEEL, depth: 1.4 });
const g8 = gear({ T: 54, spokes: 5, on: g0, at: 1.95, mat: BRASS });
gear({ T: 22, spokes: 0, on: g8, at: .9, mat: ROSE });
function turn(a) {
  for (const g of gears) {
    if (g.axle) g.rot = g.axle.rot;
    else if (g.on) g.rot = g.at + Math.PI - (Math.PI - (g.at - g.on.rot) * g.on.T) / g.T;
    else g.rot = a;
    g.mesh.rotation.z = g.rot;
  }
}
let balance, plate;
{ // base plate with brushed stripes, chapter ring, balance wheel, hairspring
  const cv = document.createElement('canvas'); cv.width = cv.height = 1024; const x = cv.getContext('2d');
  for (let i = 0; i < 1024; i += 64) { const g = x.createLinearGradient(i, 0, i + 64, 0); g.addColorStop(0, '#4a4a4a'); g.addColorStop(.5, '#a8a8a8'); g.addColorStop(1, '#4a4a4a'); x.fillStyle = g; x.fillRect(i, 0, 64, 1024); }
  const tex = new THREE.CanvasTexture(cv); tex.repeat.set(1 / 260, 1 / 260); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 8;
  const pm2 = metal('#3a4340', 1); pm2.roughnessMap = tex;
  plate = new THREE.Mesh(new THREE.CircleGeometry(150, 128), pm2); plate.position.z = -9; watch.add(plate);
  const ringMat = metal('#1d2422', .55), ring = new THREE.Mesh(new THREE.RingGeometry(92, 112, 160), ringMat); ring.position.z = 14; watch.add(ring);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(92, 1, 12, 200), BRASS); rim.position.z = 14; watch.add(rim);
  const tick = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, .6), new THREE.MeshBasicMaterial({ color: '#f1dcb8', fog: false }), 60), m = new THREE.Matrix4();
  for (let i = 0; i < 60; i++) { const a = i / 60 * Math.PI * 2, big = i % 5 === 0, L = big ? 11 : 5; m.makeRotationZ(a).scale(new THREE.Vector3(L, big ? 1.3 : .5, 1)).setPosition(Math.cos(a) * (108 - L / 2), Math.sin(a) * (108 - L / 2), 14.5); tick.setMatrixAt(i, m); }
  watch.add(tick);
  const wallM = new THREE.Mesh(new THREE.CylinderGeometry(150, 150, 60, 96, 1, true).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#141a18', metalness: .8, roughness: .6, side: THREE.BackSide, fog: false, envMap: envTex, envMapIntensity: .2 })); wallM.position.z = 20; watch.add(wallM);
  balance = new THREE.Group(); balance.position.set(53, -44, 9); watch.add(balance);
  balance.add(new THREE.Mesh(new THREE.TorusGeometry(19, 1.3, 14, 96), BRASS));
  for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(19, 1.5, 1), BRASS); s.position.set(Math.cos(i * 2.094) * 9.5, Math.sin(i * 2.094) * 9.5, 0); s.rotation.z = i * 2.094; balance.add(s); }
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, s = new THREE.Mesh(new THREE.CylinderGeometry(.9, .9, 2, 14), i % 3 ? BRASS : BLUE); s.position.set(Math.cos(a) * 21, Math.sin(a) * 21, 0); s.rotation.z = a + Math.PI / 2; balance.add(s); }
  const pts = []; for (let i = 0; i <= 420; i++) { const a = i / 420 * Math.PI * 2 * 8; pts.push(new THREE.Vector3(Math.cos(a) * (2 + i / 420 * 11), Math.sin(a) * (2 + i / 420 * 11), 3)); }
  const spring = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 840, .16, 5), BLUE); balance.spring = spring; balance.add(spring);
  const j = new THREE.Mesh(new THREE.TorusGeometry(1.6, .6, 12, 32), RUBY); j.position.z = 4; balance.add(j);
  for (const [a, r] of [[.2, 84], [1.3, 82], [2.75, 83], [4.2, 84], [5.7, 84]]) {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 2, 32).rotateX(Math.PI / 2), BLUE); s.position.set(Math.cos(a) * r, Math.sin(a) * r, -7.5); watch.add(s);
    const c = new THREE.Mesh(new THREE.BoxGeometry(5, .7, .4), DARK); c.position.set(s.position.x, s.position.y, -6.4); c.rotation.z = a * 3; watch.add(c);
  }
}
const lampA = new THREE.PointLight('#ffb066', 0, 0, 1.6); lampA.position.set(-80, 70, 120); watch.add(lampA);
const lampB = new THREE.PointLight('#7fb6c4', 0, 0, 1.6); lampB.position.set(110, -60, 110); watch.add(lampB);

/* ---------- scene 3: the obsolete clock ---------- */
// a light sweeps across the movement: brass on one side, wireframe on the other
renderer.localClippingEnabled = true;
const SWEEP = new THREE.Vector3(1, 0, -0.35).normalize();
const keepSolid = new THREE.Plane(SWEEP.clone(), 999), keepWire = new THREE.Plane(SWEEP.clone().negate(), -999);
for (const m of [BRASS, ROSE, STEEL, BLUE, DARK, RUBY]) { m.clippingPlanes = [keepSolid]; m.side = THREE.DoubleSide; }
const wireMat = new THREE.LineBasicMaterial({ color: '#9fd8b8', transparent: true, opacity: .8, fog: false, clippingPlanes: [keepWire] });
const solids = []; watch.traverse((o) => { if (o.isMesh && [BRASS, ROSE, STEEL, RUBY].includes(o.material)) solids.push(o); });
const circle = (rad, z = 0) => new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 160 }, (_, i) => new THREE.Vector3(Math.cos(i / 80 * Math.PI) * rad, Math.sin(i / 80 * Math.PI) * rad, z))), wireMat);
for (const o of solids) {
  const g = o.geometry;
  if (g.type === 'TorusGeometry') { const q = g.parameters; o.add(circle(q.radius + q.tube), circle(q.radius - q.tube)); }
  else o.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 24), wireMat));
}
const blade = new THREE.Mesh(new THREE.PlaneGeometry(300, 46), new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uA: { value: 0 } },
  vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader: `varying vec2 v;uniform float uA;void main(){float a=(pow(1.-v.y,3.)*.32+smoothstep(.03,.0,v.y)*.7)*smoothstep(0.,.2,v.x)*smoothstep(1.,.8,v.x)*uA;gl_FragColor=vec4(vec3(.62,1.,.76)*a,a);}`,
}));
blade.lookAt(SWEEP); scene.add(blade);

// floating interface panels, drawn as abstract diagrams (no made-up numbers)
const MINT = '#a9dcbd', CLAY = '#eaa777', CREAM = '#f3ead8';
const DRAW = {
  trend(x, w, h) { x.strokeStyle = 'rgba(243,234,216,.14)'; x.lineWidth = 2; for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(50, 130 + i * 90); x.lineTo(w - 50, 130 + i * 90); x.stroke(); }
    const P = [.12, .2, .16, .3, .34, .5, .58, .86].map((v, i) => [50 + i * (w - 100) / 7, h - 70 - v * (h - 190)]);
    x.beginPath(); P.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.strokeStyle = MINT; x.lineWidth = 7; x.lineJoin = 'round'; x.stroke();
    x.lineTo(w - 50, h - 60); x.lineTo(50, h - 60); x.fillStyle = 'rgba(169,220,189,.14)'; x.fill(); const e = P[7]; x.beginPath(); x.arc(e[0], e[1], 13, 0, 7); x.fillStyle = CLAY; x.fill(); },
  network(x, w, h) { const N = [[.5, .52], [.2, .34], [.8, .3], [.24, .78], [.74, .8], [.5, .22], [.9, .58], [.08, .58]].map(([a, b]) => [a * w, b * h]); x.lineWidth = 4; x.strokeStyle = 'rgba(169,220,189,.5)';
    for (const [a, b] of [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [2, 6], [1, 7], [4, 6], [3, 7], [2, 5]]) { x.beginPath(); x.moveTo(...N[a]); x.lineTo(...N[b]); x.stroke(); }
    N.forEach(([a, b], i) => { x.beginPath(); x.arc(a, b, i ? 17 : 34, 0, 7); x.fillStyle = i ? (i % 3 ? MINT : CREAM) : CLAY; x.fill(); }); },
  board(x, w, h) { const c = (w - 140) / 3; for (let i = 0; i < 3; i++) { const l = 50 + i * (c + 20); x.fillStyle = [CLAY, CREAM, MINT][i]; x.fillRect(l, 92, c * .5, 8);
    for (let j = 0; j < [2, 3, 4][i]; j++) { x.fillStyle = `rgba(243,234,216,${i === 2 ? .2 : .11})`; x.beginPath(); x.roundRect(l, 124 + j * 88, c, 72, 10); x.fill(); x.fillStyle = 'rgba(243,234,216,.55)'; x.fillRect(l + 16, 148 + j * 88, c * .6, 7); x.fillStyle = 'rgba(243,234,216,.25)'; x.fillRect(l + 16, 168 + j * 88, c * .4, 7); } } },
  thread(x, w, h) { [[0, .62], [1, .5], [0, .74], [1, .36]].forEach(([me, L], i) => { const W = (w - 100) * L, X = me ? w - 50 - W : 50; x.fillStyle = me ? 'rgba(234,167,119,.85)' : 'rgba(243,234,216,.16)'; x.beginPath(); x.roundRect(X, 96 + i * 96, W, 72, 26); x.fill(); x.fillStyle = me ? 'rgba(40,24,14,.6)' : 'rgba(243,234,216,.6)'; x.fillRect(X + 28, 128 + i * 96, W - 70, 8); }); },
  clock(x, w, h) { x.strokeStyle = 'rgba(243,234,216,.18)'; x.lineWidth = 26; const cx = w / 2, cy = h / 2 + 22, R = 150; x.beginPath(); x.arc(cx, cy, R, 0, 7); x.stroke(); x.lineCap = 'round'; x.strokeStyle = MINT; x.beginPath(); x.arc(cx, cy, R, -Math.PI / 2, Math.PI * .95); x.stroke(); x.strokeStyle = CLAY; x.lineWidth = 12; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx, cy - 92); x.moveTo(cx, cy); x.lineTo(cx + 58, cy + 34); x.stroke(); },
};
const panels = [], panelGroup = new THREE.Group(); // kept out of the scene: the brass-to-wireframe sweep tells this beat on its own
function panel(kind, hub, lift, size, yaw, delay, off = [0, 0]) {
  const w = 768, h = 512, c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
  x.fillStyle = 'rgba(14,26,23,.84)'; x.beginPath(); x.roundRect(4, 4, w - 8, h - 8, 26); x.fill(); x.strokeStyle = 'rgba(190,232,206,.6)'; x.lineWidth = 3; x.stroke();
  DRAW[kind](x, w, h);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size * 1.5, size), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  const px = HUB.x + hub.x, pz = HUB.z - hub.y, base = DEPTH + 8; m.rotation.y = yaw;
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(px, base, pz), new THREE.Vector3(px + off[0], base + lift - size / 2, pz + off[1])]), new THREE.LineBasicMaterial({ color: MINT, transparent: true, opacity: 0, fog: false }));
  panelGroup.add(m, line); panels.push({ m, line, x: px + off[0], z: pz + off[1], y: base + lift, delay, ph: panels.length * 1.7 });
}
const at = (g) => g.mesh.position;
panel('network', at(g8), 46, 27, .12, .42, [6, 0]);
panel('trend', at(g0), 35, 25, -.1, .5, [4, 0]);
panel('board', at(g2), 50, 25, -.3, .58, [5, 0]);
panel('clock', at(g7), 17, 11, -.1, .66, [-9, -4]);
panel('thread', at(g2), 24, 16, -.34, .72, [13, 8]);

/* ---------- scene 4: the pause ---------- */
// three threads (health, business, technology) that start apart and braid together
const threads = ['#e0a088', '#e2cc98', '#9cd2b4'].map((c, i) => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 8, 360, true).translate(0, .5, 0), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, uniforms: { uDraw: { value: 0 }, uBraid: { value: 0 }, uA: { value: 1 }, uTime: U.uTime, uC: { value: C(c) }, uI: { value: i } },
    vertexShader: `uniform float uBraid,uTime,uI;varying float vT;
      vec3 path(float t){float a=t*mix(5.,15.,uBraid)+uI*2.0944+uTime*.1;float R=mix(58.,13.,smoothstep(0.,1.,clamp(uBraid*1.5-abs(t-.5)*.9,0.,1.)));
        return vec3(mix(-420.,420.,t),128.+58.*sin(t*3.14159)+sin(a)*R+(uI-1.)*-26.*(1.-uBraid),-720.+cos(a)*R);}
      void main(){vT=position.y;vec3 c=path(vT),d=normalize(path(vT+.002)-c),u=normalize(cross(d,vec3(0.,0.,1.))),w=cross(d,u);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(c+(u*position.x+w*position.z)*.8,1.);}`,
    fragmentShader: `uniform float uDraw,uA,uTime,uI;uniform vec3 uC;varying float vT;void main(){if(vT>uDraw)discard;
      float beat=pow(max(0.,sin((vT*2.2-uTime*.18)*6.2832+uI*.5)),12.);float tip=smoothstep(uDraw-.04,uDraw,vT)*step(uDraw,.999);
      gl_FragColor=vec4(uC*(.5+beat*.35+tip*.5),uA*smoothstep(0.,.06,vT)*smoothstep(1.,.94,vT));}`,
  }));
  m.frustumCulled = false; m.visible = false; scene.add(m); return m;
});

/* ---------- scene 5: the build ---------- */
// a crew of lights assembles a tower fast, it breaks, they rebuild it properly
const ez = (x) => { x = clamp(x); return 1 - Math.pow(1 - x, 3); };
const build = (() => {
  const A = [], V1 = [], V2 = [], X = [], up = new THREE.Vector3(0, 1, 0), e = new THREE.Euler();
  const put = (list, x, y, z, rx, ry, rz) => list.push({ p: new THREE.Vector3(x, y, z), q: new THREE.Quaternion().setFromEuler(e.set(rx, ry, rz, 'YXZ')) });
  const wall = (list, level, per, pitch, mess) => { const W = 10, half = per * W / 2; for (let s = 0; s < 4; s++) for (let i = 0; i < per; i++) {
    const a = s * Math.PI / 2, u = -half + W * (i + .5), j = () => (rnd() - .5) * mess, lean = mess ? level * level * .075 : 0;
    put(list, Math.cos(a) * u + Math.sin(a) * half + j() * 5 + lean, 6 + level * pitch + j() * 3, -Math.sin(a) * u + Math.cos(a) * half + j() * 5, j() * .5, a + j() * .6, j() * .45); } };
  for (let l = 0; l < 6; l++) wall(V2, l, 4, 8.2, 0); for (let l = 6; l < 11; l++) wall(V2, l, 3, 8.2, 0); for (let l = 11; l < 15; l++) wall(V2, l, 2, 8.2, 0);
  for (let l = 0; V1.length < V2.length; l++) wall(V1, l, 4, 7.4, 1); V1.length = V2.length;
  const n = V2.length, rr = [];
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.283, R = 120 + rnd() * 120; put(A, Math.cos(a) * R, 10 + rnd() * 120, Math.sin(a) * R * .7 - 20, rnd() * 5, rnd() * 5, rnd() * 5);
    const o = V1[i].p, b = Math.atan2(o.z, o.x) + (rnd() - .5) * .9, k = 26 + rnd() * 62; put(X, o.x + Math.cos(b) * k, Math.max(4, o.y + (rnd() - .35) * 46), o.z + Math.sin(b) * k * .8, rnd() * 6, rnd() * 6, rnd() * 6); rr.push(rnd());
  }
  const g = new THREE.BoxGeometry(9.2, 7.3, .5); g.setAttribute('aV', new THREE.InstancedBufferAttribute(new Float32Array(rr), 1));
  const mat = new THREE.ShaderMaterial({ uniforms: { uGood: { value: 0 }, uHurt: { value: 0 } },
    vertexShader: `attribute float aV;varying vec2 vU;varying float vV,vF;void main(){vU=uv;vV=aV;vF=abs(normal.z);gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 vU;varying float vV,vF;uniform float uGood,uHurt;
      float bx(vec2 p,vec2 a,vec2 b){return step(a.x,p.x)*step(p.x,b.x)*step(a.y,p.y)*step(p.y,b.y);}
      void main(){vec3 warm=vec3(1.,.8,.52);vec2 d=min(vU,1.-vU)*vec2(9.2,7.3);float edge=1.-smoothstep(.08,.18,min(d.x,d.y));
        vec2 g=vU*vec2(4.,2.),f=fract(g),id=floor(g);float win=step(.2,f.x)*step(f.x,.8)*step(.18,f.y)*step(f.y,.82);
        float lit=step(.45,fract(sin(dot(id,vec2(12.9898,78.233))+vV*43.7)*43758.5));
        vec3 c=mix(vec3(.02,.024,.03),vec3(.05,.048,.055),uGood)*(1.-edge*.6)+warm*win*(lit*(.32+.34*uGood)+.015);c=mix(c,vec3(.95,.30,.14)*(edge*.8+win*.3)+vec3(.02,.01,.01),uHurt*.65);
        gl_FragColor=vec4(mix(vec3(.025,.024,.028)+vec3(.02,.018,.016)*uGood,c,step(.5,vF)),1.);}` });
  const mesh = new THREE.InstancedMesh(g, mat, n); mesh.frustumCulled = false; const grp = new THREE.Group(); grp.position.set(HUB.x, 0, HUB.z); grp.add(mesh); scene.add(grp); grp.visible = false;
  // the crew: nine lights with short trails
  const CREW = 9, TR = 30, pos = new Float32Array(CREW * TR * 3), sz = new Float32Array(CREW * TR), co = new Float32Array(CREW * TR * 3), pal = ['#8fe6b8', '#ffd98a', '#ff9a76'].map(C);
  for (let i = 0; i < CREW; i++) for (let k = 0; k < TR; k++) { sz[i * TR + k] = Math.pow(1 - k / TR, 1.6); pal[i % 3].toArray(co, (i * TR + k) * 3); }
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); cg.setAttribute('aZ', new THREE.BufferAttribute(sz, 1)); cg.setAttribute('aC', new THREE.BufferAttribute(co, 3));
  const crew = new THREE.Points(cg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPx: U.uPx, uA: { value: 0 } },
    vertexShader: `attribute float aZ;attribute vec3 aC;varying vec3 vC;varying float vZ;uniform float uPx;void main(){vC=aC;vZ=aZ;vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=(2.+aZ*24.)*uPx*200./-m.z;}`,
    fragmentShader: `varying vec3 vC;varying float vZ;uniform float uA;void main(){float r=length(gl_PointCoord-.5)*2.;float a=(exp(-r*r*5.)*.7+smoothstep(.34,.2,r)*1.6)*vZ*uA*smoothstep(1.,.7,r);gl_FragColor=vec4(vC*a,a);}` }));
  crew.frustumCulled = false; grp.add(crew);
  const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3();
  return { grp, n, update(b, t, alpha) {
    grp.visible = b > 0 && alpha > 0; if (!grp.visible) return;
    const hurt = ss(.40, .46, b) * (1 - ss(.62, .74, b)), shake = ss(.33, .4, b) * (1 - ss(.4, .44, b));
    for (let i = 0; i < n; i++) {
      const f = i / n, a = ez((b - .02 - f * .2) / .14), x = ez((b - .405 - (1 - f) * .03) / .13), c = ez((b - .62 - f * .2) / .13);
      P.lerpVectors(A[i].p, V1[i].p, a); Q.slerpQuaternions(A[i].q, V1[i].q, a);
      if (shake) P.x += Math.sin(b * 420 + f * 3) * f * 2.2 * shake;
      if (x) { P.lerp(X[i].p, x); Q.slerp(X[i].q, x); if (c < 1) P.y += Math.sin(t * .8 + i) * 1.2 * x * (1 - c); }
      if (c) { P.lerp(V2[i].p, c); Q.slerp(V2[i].q, c); }
      S.setScalar(ss(0, .12, a)); mesh.setMatrixAt(i, M.compose(P, Q, S));
    }
    mesh.instanceMatrix.needsUpdate = true; mat.uniforms.uHurt.value = hurt; mat.uniforms.uGood.value = ss(.72, .95, b);
    const out = hurt, done = ss(.86, 1, b);
    for (let i = 0; i < CREW; i++) for (let k = 0; k < TR; k++) {
      const T = (reduce ? 0 : t - k * .02) * (.9 + (i % 4) * .16) * (i % 2 ? 1 : -1), an = T + i * .698, R = 36 + (i % 3) * 7 + out * 34 - done * 26, o = (i * TR + k) * 3;
      pos[o] = Math.cos(an) * R; pos[o + 2] = Math.sin(an) * R; pos[o + 1] = 14 + (i / CREW) * 92 * (1 - out * .45) + Math.sin(T * 1.7 + i * 2) * 9;
    }
    cg.attributes.position.needsUpdate = true; crew.material.uniforms.uA.value = ss(.0, .1, b) * (1 - ss(.80, .97, b)) * .8;
  } };
})();

/* ---------- scene 6a: the drive east (a map made of print dots) ---------- */
const DRIVE = (() => {
  const g = new THREE.Group(); g.position.set(0, 0, 20000); g.visible = false; scene.add(g);
  const US = [[-124.7,48.4],[-122.8,49],[-95.2,49],[-94.6,48.7],[-92,48.3],[-89.6,48],[-92.1,46.75],[-90.4,46.6],[-88.2,47.4],[-87.5,46.5],[-85,46.7],[-84.4,46.5],[-84.7,45.9],[-87,45.8],[-88,44.6],[-87.1,45.1],[-87.9,43],[-87.6,41.7],[-86.9,41.7],[-86.3,42.4],[-86.5,43.7],[-85.6,45],[-84.8,45.75],[-83.4,45.2],[-83.4,44.1],[-83.9,43.7],[-82.7,44],[-82.5,43],[-83.1,42.1],[-83.4,41.7],[-82.5,41.4],[-81.2,41.8],[-79,42.7],[-78.9,43.3],[-76.5,43.5],[-76.2,44.1],[-75,45],[-71.5,45],[-70.8,45.4],[-70,46.7],[-69.2,47.45],[-68.3,47.35],[-67.8,47],[-67.8,45.7],[-67,44.85],[-69,44.1],[-70.5,43.4],[-70.8,42.6],[-70.7,41.9],[-70,41.8],[-70.6,41.5],[-72,41.3],[-71.9,41.05],[-73.8,40.55],[-74.1,39.8],[-74.9,38.95],[-75.5,39.5],[-75.1,38.4],[-76,37.1],[-75.9,36.6],[-75.5,35.3],[-76.6,34.7],[-78,33.9],[-79.3,33],[-81,32],[-81.4,30.7],[-80.6,28.4],[-80,26.8],[-80.4,25.2],[-81.1,25.2],[-81.8,26.1],[-82.7,27.7],[-82.8,29],[-84,30.1],[-85.3,29.7],[-87.2,30.4],[-89.4,30.3],[-89.2,29.1],[-91,29.2],[-93.8,29.7],[-95,29.2],[-97.2,27.7],[-97.2,25.95],[-99.1,26.4],[-99.5,27.5],[-100.7,28.9],[-101.4,29.8],[-102.7,29.7],[-103.2,29],[-104.5,29.7],[-106.5,31.8],[-108.2,31.8],[-108.2,31.3],[-111.1,31.3],[-114.8,32.5],[-117.1,32.5],[-118.4,34],[-120.6,34.55],[-121.9,36.6],[-122.5,37.8],[-123.8,39.3],[-124.4,40.4],[-124.1,42],[-124.5,42.8],[-124,46.2]];
  const XY = ([lon, lat]) => [(lon + 96) * 7.9, -(lat - 38) * 10], poly = US.map(XY);
  const inside = (x, y) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i], [d, e] = poly[j]; if ((b > y) !== (e > y) && x < (d - a) * (y - b) / (e - b) + a) c = !c; } return c; };
  const st = small ? 2.5 : 1.75, p = []; let row = 0;
  for (let z = -120; z < 135; z += st * .866, row++) for (let x = -235; x < 235; x += st) { const X = x + (row % 2) * st / 2; if (inside(X, z)) p.push(X, 0, z); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  const head = { value: new THREE.Vector3() };
  const dots = new THREE.Points(geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uHead: head, uPx: U.uPx, uTime: U.uTime, uMenu: U.uMenu },
    vertexShader: `uniform vec3 uHead;uniform float uPx,uTime,uMenu;varying float vK,vQ;void main(){float d=distance(position.xz,uHead.xz);vK=exp(-d*d/900.)+.35*exp(-d/90.);vec3 q=position;q.y+=exp(-d*d/260.)*1.2;
      float s=.42+.12*sin(position.x*.09+position.z*.13+uTime*.5)+vK*.85;vec4 m=modelViewMatrix*vec4(q,1.);gl_Position=projectionMatrix*m;float nr=smoothstep(30.,95.,-m.z);vK*=mix(.42,1.,nr);vK*=1.-.88*smoothstep(1.,15.,-m.z+(modelViewMatrix*vec4(uHead,1.)).z);gl_PointSize=s*mix(.62,1.,nr)*uPx*1050./-m.z;vec2 nd=gl_Position.xy/max(gl_Position.w,1e-4);vQ=1.-.85*uMenu*smoothstep(.50,.68,nd.x)*smoothstep(.20,.42,nd.y);}`,
    fragmentShader: `varying float vK,vQ;void main(){float r=length(gl_PointCoord-.5);vec3 c=mix(vec3(.035,.10,.115),vec3(.85,.36,.16),clamp(vK,0.,1.));gl_FragColor=vec4(c,smoothstep(.5,.26,r)*vQ);}` }));
  dots.frustumCulled = false; g.add(dots);
  const CITY = { la: [-118.24, 34.05], slo: [-120.66, 35.28], ph: [-75.16, 39.95], ny: [-74, 40.71] };
  const curve = new THREE.CatmullRomCurve3([CITY.la, [-119.5, 34.45], CITY.slo, [-115.2, 36.5], [-108.6, 38.9], [-104.9, 39.6], [-94.6, 39.1], [-86.2, 39.8], [-80, 40.3], CITY.ph, CITY.ny].map((a) => { const [x, z] = XY(a); return new THREE.Vector3(x, .7, z); }), false, 'catmullrom', .35);
  const line = new THREE.Mesh(new THREE.TubeGeometry(curve, 700, .34, 8), new THREE.ShaderMaterial({ transparent: true, uniforms: { uD: { value: 0 } },
    vertexShader: `varying float v;void main(){v=uv.x;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying float v;uniform float uD;void main(){if(v>uD)discard;gl_FragColor=vec4(mix(vec3(.75,.30,.13),vec3(1.1,.72,.36),smoothstep(uD-.2,uD,v)),1.);}` }));
  line.renderOrder = 3; line.material.depthTest = false; g.add(line);
  const labels = {}, rings = {};
  const label = (k, text, size, dx, dz, phone = .66) => { const c = document.createElement('canvas'); c.width = 900; c.height = 160; const x = c.getContext('2d'), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, opacity: 0, depthTest: false, fog: false })), [a, b] = XY(CITY[k]); m.renderOrder = 20; m.center.set(dx < 0 ? 1 : 0, .5); const fit = innerWidth < innerHeight ? phone : 1; m.scale.set(size * 5.6 * fit, size * fit, 1); m.position.set(a + dx, 1.5, b + dz); g.add(m); labels[k] = m;
    const R = new THREE.Mesh(new THREE.RingGeometry(size * .16, size * .22, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffe0ae', transparent: true, opacity: 0, fog: false })); R.renderOrder = 19; R.material.depthTest = false; R.position.set(a, .9, b); g.add(R); rings[k] = R;
    const paint = () => { x.clearRect(0, 0, 900, 160); x.font = '104px "Young Serif", Georgia, serif'; x.textBaseline = 'middle'; x.textAlign = dx < 0 ? 'right' : 'left'; x.fillStyle = '#d8d0be'; x.shadowColor = '#050d0c'; x.shadowBlur = 26; for (let i = 0; i < 3; i++) x.fillText(text, dx < 0 ? 880 : 20, 84); x.fillText(text, dx < 0 ? 880 : 20, 84); t.needsUpdate = true; }; paint(); document.fonts?.load('104px "Young Serif"').then(paint); };
  label('la', 'Los Angeles', 4.8, -2.4, 5, .68); label('slo', 'San Luis Obispo', 4.8, 2.4, -3.4, .62); label('ph', 'Philadelphia', 3, 1.5, 2.4, .58); label('ny', 'New York', 3, 1.4, -1.6);
  const pt = new THREE.Vector3();
  // how far along the line each city sits
  const along = (k) => { const [x, z] = XY(CITY[k]); let best = 0, bd = 1e9; for (let i = 0; i <= 4000; i++) { curve.getPointAt(i / 4000, pt); const d = Math.hypot(pt.x - x, pt.z - z); if (d < bd) { bd = d; best = i / 4000; } } return best; };
  const sloT = along('slo'), phT = along('ph');
  return { g, pose(d, pos, look, wide) {
    const u = d < .28 ? ss(.08, .24, d) * sloT : d < .78 ? sloT + (phT - sloT) * ss(.32, .75, d) : phT + (1 - phT) * ss(.81, .93, d); curve.getPointAt(clamp(u), pt); head.value.copy(pt); line.material.uniforms.uD.value = Math.max(.002, u);
    labels.la.material.opacity = ss(.02, .07, d) * (1 - ss(.38, .48, d)); labels.slo.material.opacity = ss(.2, .25, d) * (1 - ss(.38, .48, d)); rings.slo.material.opacity = ss(.2, .25, d); labels.ph.material.opacity = ss(.66, .74, d); labels.ny.material.opacity = ss(.86, .93, d);
    rings.la.material.opacity = ss(.02, .07, d); rings.ph.material.opacity = ss(.68, .74, d); rings.ny.material.opacity = ss(.88, .93, d);
    const far = (.42 + .58 * ss(.3, .46, d)) * (1 - ss(.52, .8, d)), h = 24 + far * 62 + Math.sin(clamp((d - .3) / .42) * Math.PI) * 24, side = wide ? -(5 + far * 22) : 0;
    pos.set(pt.x + side * .6, h, pt.z + h * .95 + (wide ? 0 : 6)).add(g.position); look.set(pt.x + side, 0, pt.z + (wide ? 0 : h * .12)).add(g.position);
  } };
})();

/* ---------- scene 6b: the city that makes you feel small ---------- */
const mixer = (a) => () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const NY = (() => {
  const g = new THREE.Group(); g.position.set(0, 0, 40000); g.visible = false; scene.add(g);
  // a composed night skyline: quiet blocks in front, a few landmarks, giant towers dissolving into blue haze behind
  const B = [], tops = [], NONE = [0, 0, 0], SEED = new THREE.Vector3(0, 190, -500.4); // the one window that stays lit
  const N = { uOut: { value: 0 }, uGrow: { value: 0 }, uLow: U.uLow, uSeed: { value: SEED }, ...paintUniforms('uPWall', 'nyc:walls') };
  const put = (x, y, z, w, h, d, q, a = NONE) => B.push([x, y, z, w, h, d, q, a]);
  const AIR = `uniform float uOut,uGrow;uniform vec3 uLow,uSeed;
  // the power goes out a block at a time, from the horizon toward us
  float live(vec2 c){float b=fract(sin(dot(floor(c/vec2(74.,111.)),vec2(12.9,78.2)))*437.5),T=clamp((c.y+1050.)/1120.,0.,1.)*.78+b*.16;return 1.-smoothstep(T,T+.05,uOut);}
  vec3 air(vec3 c,float d,float y){float k=1.-exp(-pow(max(d,0.)/mix(620.,1500.,smoothstep(.05,.95,uOut)),1.35));vec3 hz=mix(mix(vec3(.040,.064,.148),vec3(.056,.052,.150),exp(-max(y,0.)/95.)),uLow*.62+vec3(.022,.011,.003)*uGrow,smoothstep(.05,.95,uOut));return mix(c,hz,clamp(k+exp(-max(y,0.)/38.)*.22*smoothstep(60.,420.,d)*(1.-.8*smoothstep(.05,.95,uOut)),0.,1.));}`;
  const KEEP = [[0, -520, 58], [-80, -400, 40], [80, -440, 38], [138, -372, 30], [72, -112, 54]]; // room around the landmarks: x, z, radius
  for (let z = 70; z > -1050; z -= 37) for (let c = 0; c < 10; c++) for (const s of [-1, 1]) {
    if ((Math.round((70 - z) / 37) % 5) === 4) continue; // cross streets
    const x = s * (33 + c * 37); if (KEEP.some(([a, b, r]) => Math.hypot(x - a, z - b) < r)) continue;
    const r = rnd(), h = z > -60 ? (c === 0 ? 92 + r * 30 : 46 + r * 50) : z > -330 ? 44 + Math.pow(r, 1.5) * 74 : z > -700 ? 72 + Math.pow(r, 1.8) * 120 : 120 + Math.pow(r, 1.6) * 170, w = 25 + rnd() * 8, d = 26 + rnd() * 8, q = rnd();
    const glow = rnd(), a = h > 100 && z < -60 && glow < .16 ? (glow < .06 ? [.05, .17, .36] : glow < .11 ? [.30, .07, .24] : [.26, .18, .10]) : NONE;
    if (h > 105 && rnd() < .6) { const k = .62 + rnd() * .2; put(x, 0, z, w, h * k, d, q); put(x, h * k, z, w * .72, h * (1 - k), d * .72, q, a); tops.push([x, h, z, w * .72]); } else { put(x, 0, z, w, h, d, q, a); tops.push([x, h, z, w]); }
  }
  { const R = mixer(91); for (let z = -190; z > -1050; z -= 37) for (let c = 10; c < 24; c++) for (const s of [-1, 1]) { if ((Math.round((70 - z) / 37) % 5) === 4) continue; put(s * (33 + c * 37), 0, z, 25 + R() * 8, (z > -600 ? 46 + Math.pow(R(), 1.6) * 70 : 76 + Math.pow(R(), 1.8) * 130) * (1 - (c - 10) * .018), 26 + R() * 8, R()); } }
  // the tall art-deco landmark, its crown washed in cold white
  const ICE = [.62, .86, 1.15]; for (const [y, h, w, a] of [[0, 120, 76], [120, 40, 62], [160, 132, 48], [292, 22, 40, ICE], [314, 20, 32, ICE], [334, 14, 22, ICE], [348, 10, 13, ICE]]) put(0, y, -520, w, h, w * .8, .31, a || NONE);
  // a red-lit glass tower, a clock-tower block, and slabs so big they are mostly weather
  put(80, 0, -440, 44, 212, 40, .83, [.95, .05, .10]); put(80, 212, -440, 30, 26, 28, .83, [.95, .05, .10]);
  put(138, 0, -372, 26, 128, 26, .52); put(138, 0, -366, 52, 74, 40, .52);
  for (const [x, z, w, h] of [[176, -940, 130, 470], [318, -1000, 120, 400], [-168, -900, 92, 330], [-330, -960, 120, 390], [52, -1010, 84, 400]]) put(x, 0, z, w, h, 70, .97);
  // a brick roof close by, for scale
  put(72, 0, -112, 78, 96, 46, .6); put(72, 96, -112, 82, 2.2, 50, .6); tops.push([60, 98.2, -112, 60], [92, 98.2, -118, 50]);
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), aR = new Float32Array(B.length), aS = new Float32Array(B.length * 3), aC = new Float32Array(B.length * 3), M = new THREE.Matrix4();
  const mesh = new THREE.InstancedMesh(box, new THREE.ShaderMaterial({ uniforms: N,
    vertexShader: `attribute float aR;attribute vec3 aS,aC;varying vec3 vP,vN,vS,vL,vC;varying vec2 vO;varying float vR,vD;void main(){vO=instanceMatrix[3].xz;vec4 w=instanceMatrix*vec4(position,1.);vP=w.xyz;vL=position*aS;vS=aS;vN=normal;vR=aR;vC=aC;vec4 m=modelViewMatrix*w;vD=length(m.xyz);gl_Position=projectionMatrix*m;}`,
    fragmentShader: `varying vec3 vP,vN,vS,vL,vC;varying vec2 vO;varying float vR,vD;${AIR}${surfGLSL('uPWall')}float h(vec3 p){p=fract(p*vec3(.1031,.1130,.0973));p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
    void main(){float pw=live(vO);vec3 N=vN;bool side=abs(N.x)>.5;float u=side?vL.z:vL.x,W=side?vS.z:vS.x,top=vS.y-vL.y;bool brick=vR>.5&&vR<.64,slab=vR>.95;
      vec3 base=brick?vec3(.060,.030,.034):(vR<.5?vec3(.018,.024,.052):vec3(.016,.034,.062));if(N.y<.5)base=uPWallAt(base,vec2(u+W*.5+vR*37.,vL.y)/14.); // painted walls, under the windows
      float l=side?(N.x>0.?1.25:.6):1.;vec3 c=base*l*(.75+.5*clamp(vP.y/200.,0.,1.))*mix(.13,1.,pw);
      if(N.y<.5){float gw=brick?2.6:(slab?4.4:mix(1.7,2.3,fract(vR*13.))),gh=brick?3.9:(slab?5.5:3.1);vec2 q=vec2((u+W*.5)/gw,vL.y/gh),f=fract(q),i=floor(q);
        float id=floor(vR*977.)+(side?31.:0.),r=h(vec3(i+2.,id)),row=h(vec3(i.y+5.,id,3.)),zone=h(vec3(floor(i/vec2(5.,4.))+9.,id));
        float p=(slab?.26:mix(.07,.30,fract(vR*7.3)))+step(.90,row)*.45+step(.78,zone)*.18,on=step(1.-p,r);
        vec2 px=fwidth(q);float far=smoothstep(.30,.85,max(px.x,px.y)),w=smoothstep(.16,.16+px.x,f.x)*(1.-smoothstep(.80-px.x,.80,f.x))*smoothstep(.26,.26+px.y,f.y)*(1.-smoothstep(.78-px.y,.78,f.y));
        // one light color per building, so the city reads as shapes before it reads as windows
        vec3 lamp=slab||fract(vR*5.1)<.62?vec3(.95,.66,.36):vec3(.46,.70,.95);float lum=mix(w*on*(.35+.65*h(vec3(i.yx+4.,id))),p*.22,far);
        c+=base*w*.5*(1.-far)*mix(.2,1.,pw)+lamp*lum*(slab?.46:.52)*pw;
        // then one light reaches the next: the circle doubles, and doubles again
        float r2=h(vec3(i+7.,id+3.)),r3=h(vec3(i.yx+11.,id+5.)),ds=length((vP-uSeed)*vec3(1.,1.,.7)),R=5.*pow(2.,uGrow*8.2)*smoothstep(0.,.04,uGrow),on2=smoothstep(1.,1.22,R/(ds*mix(.75+.6*r3,1.,far)+1.)),P2=slab?.10:.24;
        // from far away, windows are drawn in threes so they stay points of light instead of fading into a smear
        vec2 q3=q/vec2(3.,2.),f3=fract(q3),px3=fwidth(q3);float m3=max(px3.x,px3.y),far3=smoothstep(.42,1.1,m3),w3=(1.-smoothstep(.16,.20+px3.x,abs(f3.x-.5)))*(1.-smoothstep(.16,.20+px3.y,abs(f3.y-.5))),r4=h(vec3(floor(q3)+17.,id+9.));
        float L1=w*step(1.-P2,r2)*(.45+.55*r3),L3=mix(w3*step(1.-P2,r4)*(.5+.5*h(vec3(floor(q3.yx)+5.,id))),P2*.16,far3);
        c+=vec3(1.,.62,.28)*mix(L1,L3,far)*on2*(slab?.4:.8);
        float mull=1.-smoothstep(.0,.10+px.x,abs(f.x-.5)-.40);c*=1.-.10*mull*(1.-far);
        c+=vec3(.10,.13,.22)*(1.-smoothstep(.0,.9+vD*.0012,top))*.55*mix(.16,1.,pw);
        // accent light: a wash from the crown down; the red tower carries it in broad reflected panels
        bool red=vC.r>.9&&vC.g<.2;if(red){float x=(u+W*.5)/3.6,b=h(vec3(floor(x),floor(vL.y/46.+h(vec3(floor(x),3.,9.))),7.)),b2=h(vec3(floor(x),floor(vL.y/3.1),11.));c+=vec3(.78,.035,.07)*(smoothstep(.50,.80,b)*(.22+.62*b2*b2)+.045)*smoothstep(10.,110.,vP.y)*pw;}
        else c+=vC*(exp(-top/16.)*(vC.b>1.?.34:.62)+(vC.b>1.?.10+.30*mix(w,.45,far):0.))*pw;}
      else c=base*.7*mix(.16,1.,pw)+vC*.10*pw+vec3(.012,.016,.03)*mix(.5,1.,pw);
      c+=vec3(.10,.05,.15)*exp(-vP.y/30.)*.5*pw;gl_FragColor=vec4(air(c,vD,vP.y),1.);}` }), B.length);
  B.sort((a, b) => b[2] - a[2]); B.forEach(([x, y, z, w, h, d, q, a], i) => { mesh.setMatrixAt(i, M.makeScale(w, h, d).setPosition(x, y, z)); aR[i] = q; aS.set([w, h, d], i * 3); aC.set(a, i * 3); });
  box.setAttribute('aR', new THREE.InstancedBufferAttribute(aR, 1)); box.setAttribute('aS', new THREE.InstancedBufferAttribute(aS, 3)); box.setAttribute('aC', new THREE.InstancedBufferAttribute(aC, 3)); mesh.frustumCulled = false; g.add(mesh);
  // the second landmark: a slim shaft under a tiered, sea-green crown and needle
  const lit = (geo, x, y, z, col, fs = 'c*=.55+.45*smoothstep(-.2,1.,n.x+n.z*.6);', after = '') => { const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { ...N, uC: { value: new THREE.Vector3(...col) }, uAt: { value: new THREE.Vector2(x, z) }, uOrg: { value: g.position } }, vertexShader: `varying vec3 P,L,n;varying float vD;void main(){L=position;n=normal;P=(modelMatrix*vec4(position,1.)).xyz;vec4 m=modelViewMatrix*vec4(position,1.);vD=length(m.xyz);gl_Position=projectionMatrix*m;}`, fragmentShader: `varying vec3 P,L,n;varying float vD;uniform vec3 uC;uniform vec2 uAt;uniform vec3 uOrg;${AIR}void main(){vec3 c=uC;${fs}c*=mix(.014,1.,live(uAt));${after}gl_FragColor=vec4(air(c,vD,P.y),1.);}` })); m.position.set(x, y, z); g.add(m); return m; };
  const shaft = [[0, 92, 50], [92, 122, 36], [214, 10, 31]]; { const at = [-80, -400]; for (const [y, h, w] of shaft) { const m = lit(new THREE.BoxGeometry(w, h, w).translate(0, h / 2, 0), at[0], y, at[1], [.020, .030, .058], `float u=abs(n.x)>.5?L.z:L.x;vec2 q=vec2(u/2.4,L.y/3.4),f=fract(q),i=floor(q),px=fwidth(q);float r=fract(sin(dot(i,vec2(12.9,78.2)))*437.5),far=smoothstep(.3,.85,max(px.x,px.y)),w=step(.2,f.x)*step(f.x,.75)*step(.25,f.y)*step(f.y,.78);c*=abs(n.x)>.5?1.3:1.;c+=vec3(.85,.80,.55)*mix(w*step(.80,r)*.5,.035,far)+vec3(.05,.30,.26)*smoothstep(${(h * .55).toFixed(1)},${h.toFixed(1)},L.y)*${y > 50 ? '.7' : '0.'};`,
      // when the lights spread back from the one lit window, this tower's windows come back on with the rest of the city
      `float ds=length((P-uOrg-uSeed)*vec3(1.,1.,.7)),R=5.*pow(2.,uGrow*8.2)*smoothstep(0.,.04,uGrow),on2=smoothstep(1.,1.22,R/(ds+1.));float r2=fract(sin(dot(i+7.,vec2(39.3,11.7)))*917.3),r3=fract(sin(dot(i.yx+3.,vec2(17.1,63.7)))*311.9);c+=vec3(1.,.62,.28)*mix(w*step(.76,r2)*(.45+.55*r3),.24*.16,far)*on2*.8;`); m.rotation.y = 0; }
    const prof = []; for (let i = 0; i <= 26; i++) { const t = i / 26, step = Math.floor(t * 6) / 6; prof.push(new THREE.Vector2(20 * Math.pow(1 - (t * .45 + step * .55), 1.35) + .5, t * 58)); } lit(new THREE.LatheGeometry(prof, 4).rotateY(Math.PI / 4).toNonIndexed(), at[0], 224, at[1], [.10, .52, .44], `float b=fract(L.y/9.7);c*=.45+.75*b;c+=vec3(.55,.95,.75)*smoothstep(.62,.9,b)*.5;`); lit(new THREE.CylinderGeometry(.12, .9, 34, 6).translate(0, 17, 0), at[0], 280, at[1], [.30, .75, .66]); }
  lit(new THREE.ConeGeometry(19, 30, 4).rotateY(Math.PI / 4).translate(0, 15, 0), 138, 128, -372, [.07, .26, .22]); { const f = lit(new THREE.CircleGeometry(7, 32), 138, 110, -358.6, [1.0, .82, .52], 'c*=1.-.35*smoothstep(5.2,6.4,length(L.xy));vec2 q=L.xy;vec2 m1=vec2(.0,4.8),m2=vec2(2.6,1.7);float d1=length(q-m1*clamp(dot(q,m1)/dot(m1,m1),0.,1.)),d2=length(q-m2*clamp(dot(q,m2)/dot(m2,m2),0.,1.));c*=mix(.12,1.,smoothstep(.35,.75,min(d1,d2)));'); f.renderOrder = 1; }
  lit(new THREE.CylinderGeometry(.35, 2.6, 56, 8).translate(0, 28, 0), 0, 358, -520, [.55, .80, 1.05], 'c*=mix(1.1,.35,smoothstep(0.,56.,L.y));');
  const road = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2).translate(0, 0, -500), new THREE.ShaderMaterial({ uniforms: N, vertexShader: `varying vec3 w;varying float d;void main(){w=position;vec4 m=modelViewMatrix*vec4(position,1.);d=-m.z;gl_Position=projectionMatrix*m;}`,
    fragmentShader: `varying vec3 w;varying float d;${AIR}void main(){float pw=1.-smoothstep(0.,.05,uOut-clamp((w.z+1050.)/1120.,0.,1.)*.86);vec3 c=vec3(.020,.018,.042)*mix(.3,1.,pw);float lane=step(abs(abs(w.x)-4.6),.12)*step(.5,fract(w.z/9.));c+=(vec3(.9,.75,.5)*lane*.5*(1.-smoothstep(200.,420.,d))+vec3(.12,.05,.15)*exp(-abs(abs(w.x)-17.)*.35)*.4)*pw;gl_FragColor=vec4(mix(c,uLow*mix(.9,.16,smoothstep(.05,.95,uOut)),1.-exp(-pow(max(d,0.)/560.,1.25))),1.);}` })); g.add(road);
  // neon: invented signs, no real brands or words
  const SG = [[-17, 40, 8, .6, 20, 5, .02], [17, 30, -34, .6, 16, 5, .40], [-17, 24, -72, .6, 22, 5, .62], [17, 46, -108, .6, 18, 5, .14]]; // x, y, z, w, h, d, color
  const n = SG.length, sg = new THREE.BoxGeometry(1, 1, 1), sv = new Float32Array(n), signs = new THREE.InstancedMesh(sg, new THREE.ShaderMaterial({ uniforms: N,
    vertexShader: `attribute float aV;varying vec2 vU,vO;varying float vV,vD,vF,vY;void main(){vU=uv;vV=aV;vO=instanceMatrix[3].xz;vF=abs(normal.y);vec4 w=instanceMatrix*vec4(position,1.);vY=w.y;vec4 m=modelViewMatrix*w;vD=length(m.xyz);gl_Position=projectionMatrix*m;}`,
    fragmentShader: `varying vec2 vU,vO;varying float vV,vD,vF,vY;${AIR}void main(){float s=fract(vV*9.);vec3 k=s<.34?vec3(.95,.12,.48):(s<.64?vec3(.12,.50,1.):(s<.84?vec3(.80,.38,.14):vec3(.20,.80,.85)));
      vec2 e=min(vU,1.-vU);float b=1.-smoothstep(.03,.08,min(e.x*.5,e.y)),m=smoothstep(.30,.36,vU.x)*smoothstep(.70,.64,vU.x)*smoothstep(.12,.15,vU.y)*smoothstep(.88,.85,vU.y);
      vec3 c=k*(.06+m*.55+b*.35)*(1.-vF*.8)*mix(.03,1.,live(vO));gl_FragColor=vec4(air(c,vD*.7,vY),1.);}` }), n);
  SG.forEach(([x, y, z, w, h, d, v], i) => { signs.setMatrixAt(i, M.makeScale(w, h, d).setPosition(x + (Math.abs(x) === 17 ? -Math.sign(x) * d * 0 : 0), y, z)); sv[i] = v; });
  sg.setAttribute('aV', new THREE.InstancedBufferAttribute(sv, 1)); signs.frustumCulled = false; g.add(signs);
  // traffic
  const tn = 420, tp = new Float32Array(tn * 3), ts = new Float32Array(tn); for (let i = 0; i < tn; i++) { const s = i % 2 ? 1 : -1; tp.set([s * (2.4 + (i % 4 > 1 ? 4.6 : 0)), 1, rnd() * 900], i * 3); ts[i] = rnd(); }
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(tp, 3)); tg.setAttribute('aS', new THREE.BufferAttribute(ts, 1));
  const cars = new THREE.Points(tg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...N, uTime: U.uTime, uPx: U.uPx },
    vertexShader: `attribute float aS;uniform float uTime,uPx;varying vec3 vC;${AIR}void main(){float s=sign(position.x);vec3 q=position;q.z=90.-mod(position.z+s*uTime*(11.+aS*7.),900.);vC=(s>0.?vec3(1.,.10,.10):vec3(1.,.9,.7))*live(vec2(0.,q.z))*smoothstep(90.,40.,q.z)*smoothstep(-810.,-700.,q.z);vec4 m=modelViewMatrix*vec4(q,1.);gl_Position=projectionMatrix*m;gl_PointSize=clamp(900./-m.z,1.5,26.)*uPx*.7;}`,
    fragmentShader: `varying vec3 vC;void main(){float r=length(gl_PointCoord-.5);gl_FragColor=vec4(vC*.75,smoothstep(.5,.05,r));}` })); cars.frustumCulled = false; g.add(cars);
  // the one window that never goes out: someone else, still up
  const pane = (w, h, x, y, m) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(SEED.x + x, SEED.y + y, SEED.z); g.add(o); return o; }, warm = new THREE.MeshBasicMaterial({ color: '#ffb866', fog: false });
  for (const x of [-.72, .72]) for (const y of [-1.02, 1.02]) pane(1.28, 1.88, x, y, warm);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,190,110,.75)'); gr.addColorStop(.18, 'rgba(255,170,90,.26)'); gr.addColorStop(.5, 'rgba(255,150,70,.06)'); gr.addColorStop(1, 'rgba(255,140,60,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })(), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true, opacity: 0 })); halo.position.copy(SEED); halo.position.z += 2; halo.scale.setScalar(30); g.add(halo);
  // the framework, hung over the skyline
  const fc = document.createElement('canvas'); fc.width = 1500; fc.height = 1000; const ft = new THREE.CanvasTexture(fc); ft.colorSpace = THREE.SRGBColorSpace; ft.anisotropy = 8;
  const paint = () => { const x = fc.getContext('2d'); x.clearRect(0, 0, 1500, 1000); const rr = (a, b, w, h) => { x.beginPath(); x.roundRect(a, b, w, h, 22); };
    x.fillStyle = 'rgba(10,12,30,.5)'; rr(20, 20, 1460, 960); x.fill(); x.lineWidth = 3; x.strokeStyle = 'rgba(255,248,234,.35)'; x.stroke();
    x.strokeStyle = 'rgba(255,255,255,.65)'; x.lineWidth = 5; x.beginPath(); x.moveTo(750, 480); x.lineTo(750, 550); x.moveTo(395, 600); x.lineTo(395, 550); x.lineTo(1105, 550); x.lineTo(1105, 600); x.stroke();
    const card = (t, sub, a, b, w, c) => { x.fillStyle = 'rgba(18,20,40,.92)'; rr(a, b, w, 250); x.fill(); x.lineWidth = 3; x.strokeStyle = c; x.stroke(); x.fillStyle = '#fff8ea'; x.font = '84px "Young Serif", Georgia, serif'; x.fillText(t, a + 44, b + 116); x.fillStyle = c; x.font = '600 42px "Hanken Grotesk", sans-serif'; x.fillText(sub, a + 46, b + 190); };
    x.textBaseline = 'alphabetic'; x.fillStyle = '#fff8ea'; x.font = '84px "Young Serif", Georgia, serif'; x.fillText('Systems', 70, 138); card('Strategy', 'Where to go', 470, 225, 560, '#e9c98f'); card('Operations', 'How to get there', 100, 620, 590, '#e9c98f'); card('Growth', 'Who to reach', 810, 620, 590, '#e9c98f'); ft.needsUpdate = true; };
  paint(); Promise.all([document.fonts?.load('84px "Young Serif"'), document.fonts?.load('600 42px "Hanken Grotesk"')]).then(paint);
  const frame = new THREE.Mesh(new THREE.PlaneGeometry(150, 100), new THREE.MeshBasicMaterial({ map: ft, transparent: true, opacity: 0, fog: false, depthTest: false })); frame.renderOrder = 5; g.add(frame);
  const lerp3 = (o, keys, k, f) => { let i = 0; while (i < keys.length - 2 && f > keys[i + 1][0]) i++; const a = keys[i], b = keys[i + 1], t = ss(a[0], b[0], f); return o.set(...a[k].map((x, j) => x + (b[k][j] - x) * t)); };
  const PATH = [[0, [0, 9, 62], [0, 62, -30]], [.2, [0, 46, 52], [0, 104, -60]], [.42, [0, 148, 58], [-58, 204, -462]], [.74, [0, 168, 70], [-52, 216, -462]], [1, [0, 206, 108], [-26, 262, -300]]];
  const dir = new THREE.Vector3(), to = new THREE.Vector3(), at = new THREE.Vector3();
  const aim = (deg) => to.set(0, Math.sin(deg * Math.PI / 180), -Math.cos(deg * Math.PI / 180));
  return { g, frame, N,
  // f: the lights go out, one stays, and it spreads. s: the camera lifts and pulls back until that window sits right under the star
  ending(f, s, pos, look) {
    N.uOut.value = clamp((f - .04) / .36); N.uGrow.value = clamp((f - .60) / .40) * .86 + .14 * ss(0, .8, s);
    const alone = ss(.2, .44, f); warm.color.setRGB(1, .62, .27).multiplyScalar(.7 + 1.5 * alone); halo.material.opacity = alone * .5;
    if (f <= 0) return; const a = ss(0, .52, f), b = ss(0, .92, s); frame.material.opacity *= 1 - ss(0, .06, f); frame.visible = f < .07;
    dir.subVectors(look, pos).normalize().lerp(aim(-1), a).normalize().lerp(aim(8), b).normalize();
    pos.lerp(at.set(0, 222, -10 - 26 * ss(.4, 1, f)).add(g.position), a).lerp(at.set(0, 296, 250).add(g.position), b); look.copy(pos).addScaledVector(dir, 150);
  },
  pose(n, t, pos, look, wide) {
    lerp3(pos, PATH, 1, n); lerp3(look, PATH, 2, n); if (!wide) { look.x *= .25; look.y += 4; }
    const f = ss(.74, .9, n); frame.material.opacity = f; frame.visible = f > 0; frame.position.set(wide ? 30 : -4, (wide ? 198 : 290) - (1 - f) * 14, -110); frame.scale.setScalar(wide ? .74 : .84); frame.rotation.y = wide ? -.16 : 0;
    pos.add(g.position); look.add(g.position); return Math.PI * (1 - ss(.1, .36, n));
  } };
})();

// a short dip to black between places
const wipe = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { uW: { value: 0 } }, vertexShader: `void main(){gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader: `uniform float uW;void main(){gl_FragColor=vec4(.004,.007,.012,uW);}` }));
wipe.frustumCulled = false; wipe.renderOrder = 999; wipe.visible = false; scene.add(wipe);

/* ---------- timeline ---------- */
// [progress, camera position, look target]; Y below 0 is inside the watch
const H = HUB, D = DEPTH;
const KEYS = [
  [0.00, [-17, 61.5, 21], [4, 78, -120]],
  [0.15, [-15, 65, 6], [0, 46, -160]],
  [0.30, [-10, 78, -70], [0, 14, -330]],
  [0.42, [0, 128, -270], [0, -20, H.z - 10]],
  [0.50, [0, 40, H.z + 40], [0, D, H.z - 4]],
  [0.58, [-34, D + 66, H.z + 78], [-22, D, H.z + 6]],
  [0.68, [-52, D + 42, H.z + 74], [-18, D + 4, H.z - 4]],
  [0.77, [-30, D + 40, H.z + 66], [0, D + 34, H.z - 40]],
  [0.86, [0, 40, H.z + 70], [0, 110, H.z - 60]],
  [1.00, [0, 260, H.z + 60], [0, 260 + 62, H.z - 92]],
];
function spline(p, idx) { // monotone-ish cubic Hermite through uneven keys
  let i = 0; while (i < KEYS.length - 2 && p > KEYS[i + 1][0]) i++;
  const k = (n) => KEYS[clamp(n, 0, KEYS.length - 1)], a = k(i), b = k(i + 1), h = b[0] - a[0], t = clamp((p - a[0]) / h);
  const out = [];
  for (let c = 0; c < 3; c++) {
    const tan = (n) => { const q = k(n - 1), r = k(n + 1), s = k(n); const d1 = n > 0 ? (s[idx][c] - q[idx][c]) / (s[0] - q[0]) : 0, d2 = n < KEYS.length - 1 ? (r[idx][c] - s[idx][c]) / (r[0] - s[0]) : 0; return d1 * d2 <= 0 ? 0 : 2 * d1 * d2 / (d1 + d2); };
    const t2 = t * t, t3 = t2 * t;
    out.push((2 * t3 - 3 * t2 + 1) * a[idx][c] + (t3 - 2 * t2 + t) * h * tan(i) + (-2 * t3 + 3 * t2) * b[idx][c] + (t3 - t2) * h * tan(i + 1));
  }
  return out;
}
const SKY = [ // progress, top, mid, low, fog
  [0.00, '#1f4a5c', '#b06a55', '#f2a05a', '#b87a58'],
  [0.18, '#1b3a4a', '#8d5450', '#e8834a', '#8d5848'],
  [0.34, '#12262f', '#4a3f4b', '#b0583f', '#4e3a3d'],
  [0.46, '#08120f', '#12211f', '#33302b', '#15201e'],
  [1.00, '#040a0a', '#081412', '#12211d', '#0a1513'],
].map(([p, ...c]) => [p, ...c.map(C)]);

/* ---------- composer ---------- */
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: small ? 0 : 4 }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .45, .7, .82); composer.addPass(bloom); 
bloom.materialHighPassFilter.fragmentShader = bloom.materialHighPassFilter.fragmentShader.replace('texture2D( tDiffuse, vUv );', 'texture2D( tDiffuse, vUv );if(!(dot(texel.xyz,vec3(1.))<9999.))texel=vec4(0.,0.,0.,1.);'); // one invalid pixel must never spread through the glow
composer.addPass(new OutputPass());
const ink = addInk(composer, camera, { fade: [500, 2600] });
// TEST (?look=paint or ?look=gen): the opening view as one painted backdrop, with only the observatory in 3D in front of it.
// It covers the sky, mountains, city and hill, and fades into the 3D city as the dive begins.
const BD = { m: null };
if (PAINT['home:backdrop']) paintTex('home:backdrop').then((t) => { if (!t) return;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: t, depthTest: false, depthWrite: false, fog: false, toneMapped: false, blending: THREE.CustomBlending }));
  m.renderOrder = 10; m.frustumCulled = false; m.position.z = -10; camera.add(m); if (!camera.parent) scene.add(camera); BD.m = m; BD.ia = t.image.width / t.image.height;
  BD.sun = [sunLight.color.clone(), sunLight.intensity, hemi.color.clone(), hemi.groundColor.clone()]; });
const SUNSET = [new THREE.Color('#ffa772'), new THREE.Color('#7d5a8c'), new THREE.Color('#2e1a26')];
const backdrop = (p) => { const m = BD.m; if (!m) return 0; const a = 1 - ss(.08, .2, p); m.visible = a > 0; m.material.opacity = a;
  // light the observatory like the painting: low orange sun, purple sky fill
  sunLight.color.lerpColors(BD.sun[0], SUNSET[0], a); sunLight.intensity = BD.sun[1]; hemi.color.lerpColors(BD.sun[2], SUNSET[1], a); hemi.groundColor.lerpColors(BD.sun[3], SUNSET[2], a);
  const h = 2 * 10 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), w = h * camera.aspect; if (w / h > BD.ia) m.scale.set(w, w / BD.ia, 1); else m.scale.set(h * BD.ia, h, 1); return a; };

/* ---------- the watch hand around the screen edge ---------- */
const svg = document.getElementById('ticks'); let tickEls = [], hand;
function buildTicks() {
  const w = innerWidth, h = innerHeight, pad = small ? 9 : 16, N = 60; svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.innerHTML = ''; tickEls = [];
  const edge = (a) => { const dx = Math.sin(a), dy = -Math.cos(a), k = Math.min((w / 2 - pad) / Math.max(Math.abs(dx), 1e-6), (h / 2 - pad) / Math.max(Math.abs(dy), 1e-6)); return [w / 2 + dx * k, h / 2 + dy * k, Math.abs(dx) * (h / 2 - pad) > Math.abs(dy) * (w / 2 - pad) ? [-Math.sign(dx), 0] : [0, -Math.sign(dy)]]; };
  const line = (a, L, sw) => { const [x, y, n] = edge(a), e = document.createElementNS('http://www.w3.org/2000/svg', 'line'); e.setAttribute('x1', x); e.setAttribute('y1', y); e.setAttribute('x2', x + n[0] * L); e.setAttribute('y2', y + n[1] * L); e.setAttribute('stroke', 'oklch(.95 .03 85)'); e.setAttribute('stroke-width', sw); svg.append(e); return e; };
  for (let i = 0; i < N; i += 5) tickEls.push(line(i / N * Math.PI * 2, small ? 9 : 14, 1.5));
  hand = (p) => { tickEls.forEach((e, i) => { const d = p * 12 - i; e.style.opacity = d >= 0 ? (d < 1 ? .8 : .55) : .14; }); };
}

/* ---------- run ---------- */
let dr = 0, ny = 0, fm = 0, st = 0, b5 = 0, r4 = 0, q = 0, qT = 0, spin = 0; const then = document.getElementById('then');
const $ = (id) => document.getElementById(id), scrim = $('scrim');
let target = 0, p = 0, mx = 0, my = 0, cx = 0, cy = 0, marks;
// tie story progress to the page sections, so text and camera stay in step at any screen size
function measure() {
  const vh = innerHeight, top = (id) => $(id).offsetTop, end = document.documentElement.scrollHeight - vh;
  marks = [[0, 0], [top('gap') - vh, .1], [top('s2') - vh * .62, .31], [top('s2') - vh * .06, .55], [top('s3') - vh * .6, .68], [top('rise') - vh * .7, .72], [top('s5') - vh * .3, .82], [top('sb') - vh * .6, .86], [top('sd') - vh * .6, .868], [top('sn') - vh * .6, .874], [top('s10') - vh * .75, .877], [top('s10') - vh * .1, .95], [end, 1]];
}
// scrolling sets off a chapter; it then plays right through, no faster than `rate` a second, and rewinds freely
const chase = (now, goal, dt, rate) => now + Math.min((goal - now) * (1 - Math.exp(-dt * 5.5)), rate * dt);
function within(id) { const vh = innerHeight, e = $(id), a = e.offsetTop - vh * .35, b = e.offsetTop - vh * .02; return clamp((scrollY - a) / (b - a)); }
function progress() { const y = scrollY; let i = 0; while (i < marks.length - 2 && y > marks[i + 1][0]) i++; const [a, b] = [marks[i], marks[i + 1]]; return a[1] + (b[1] - a[1]) * clamp((y - a[0]) / (b[0] - a[0])); }
function size() {
  const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio, small ? 1.5 : 1.75);
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); composer.setPixelRatio(dpr); composer.setSize(w, h);
  camera.aspect = w / h; camera.fov = w < h ? 62 : 45; camera.updateProjectionMatrix(); U.uPx.value = dpr; U.uMenu.value = w >= 900 ? 1 : 0; buildTicks(); measure();
}
addEventListener('resize', size); addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; } });
size(); document.fonts?.ready.then(measure);
const look = new THREE.Vector3(), right = new THREE.Vector3();
const v3a = C('#101c44'), v3b = C('#2a3a6b'), v3c = C('#3a3a68'), dkA = C('#04070f'), dkB = C('#0a1226'), dkC = C('#16223f'); // the city's own glow, and the sky without it
const STOPS = [.04, .6, .7, .84, .866, .872, .8756, .94, 1];
const POSE6 = [[-30, 86, HUB.z + 205], [-58, 60, HUB.z - 20]], POSE6M = [[0, 96, HUB.z + 300], [0, 34, HUB.z]];
const POSE5 = [[0, 92, HUB.z + 196], [-30, 150, HUB.z - 300]], POSE5M = [[0, 78, HUB.z + 210], [0, 74, HUB.z - 300]];
const pauseText = document.getElementById('threads'), nyPin = document.querySelector('#sn .pin'), lineText = $('line'), lineHead = lineText.querySelector('h2'), northText = $('north');
// wide shots keep their top right corner quiet: the menu lives there
const POSE3 = [[-44, DEPTH + 44, HUB.z + 136], [-14, DEPTH + 50, HUB.z - 14]], POSE3M = [[-4, DEPTH + 62, HUB.z + 150], [8, DEPTH + 33, HUB.z]];

function frame(now) {
  const dt = Math.min(.05, (now - (frame.t || now)) / 1000), t = now / 1000; frame.t = now;
  target = progress();
  if (reduce) p = STOPS.reduce((a, b) => Math.abs(b - target) < Math.abs(a - target) ? b : a);
  else p = chase(p, target, dt, .45);
  qT = within('s3'); const dT = within('sd'), nT = within('sn'); if (reduce) { dr = p > .87 ? .97 : 0; ny = p > .875 ? 1 : 0; } else { dr = chase(dr, dT, dt, dr < .2 ? .24 : .5); ny = chase(ny, nT, dt, ny < .2 ? .24 : .38); }
  const bT = within('sb'); if (reduce) b5 = p > .862 ? 1 : 0; else b5 = chase(b5, bT, dt, .42); const rT = within('s5'); if (reduce) r4 = p > .8 ? 1 : 0; else r4 = chase(r4, rT, dt, .45); if (reduce) q = p > .65 ? 1 : 0; else q = chase(q, qT, dt, .5);
  // the last chapter is one unbroken shot and plays by itself: the blackout and the line (fm), then the lift to the star (st)
  { const vh = innerHeight, y = scrollY - $('s10').offsetTop, go = ny > .5 && y > -.62 * vh, step = (now, on, sec) => on ? Math.min(1, now + dt / sec) : Math.max(0, now - dt * 1.1);
    if (reduce) { fm = +(p > .9); st = +(p > .97); } else if (window.__snap) { fm = clamp((y / vh + .62) / .42); st = clamp((y / vh + .18) / .34); } else { st = step(st, go && fm >= 1, 4.2); if (go || st <= 0) fm = step(fm, go, 8.4); } }
  if (window.__snap) { p = target; q = qT; r4 = rT; b5 = bT; dr = dT; ny = nT; }
  U.uTime.value = reduce ? 0 : t;

  let i = 0; while (i < SKY.length - 2 && p > SKY[i + 1][0]) i++;
  const a = SKY[i], b = SKY[i + 1], k = ss(a[0], b[0], p);
  U.uTop.value.lerpColors(a[1], b[1], k); U.uMid.value.lerpColors(a[2], b[2], k); U.uLow.value.lerpColors(a[3], b[3], k); U.uFog.value.lerpColors(a[4], b[4], k);
  scene.fog.color.copy(U.uFog.value);
  const night = ss(.06, .42, p); U.uNight.value = night; U.uSunAmt.value = 1 - ss(.05, .3, p);
  U.uSun.value.copy(SUN).setY(SUN.y - ss(0, .3, p) * .16).normalize();
  U.uIris.value = ss(.37, .52, p) * 92;
  sunLight.intensity = 3.4 * (1 - night) + .12; hemi.intensity = 1.1 * (1 - night) + .12; glowMat.color.setRGB(1, .62, .3).multiplyScalar(.35 + night * 1.5);
  lampA.intensity = lampB.intensity = ss(.36, .52, p) * 3000 * (1 - .75 * ss(.78, .95, p));
  watch.visible = p > .34 && p < .97; near.visible = p < .48; above.visible = !(p > .6 && p < .74);
  

  const run = 1 - ss(.02, .24, q) * (1 - ss(.72, .9, r4)), sweep = ss(.2, .56, q), leave = 1 - ss(.725, .775, p);
  if (!reduce) spin += dt * .05 * run;
  turn(spin + Math.min(p, .68) * 1.6);
  const osc = reduce ? 0 : Math.sin(t * 5.2) * 1.25 * run;
  const cut = sweep <= 0 ? -999 : -135 + sweep * 270, off = SWEEP.x * HUB.x + SWEEP.z * HUB.z;
  keepSolid.constant = -(cut + off); keepWire.constant = cut + off;
  blade.visible = sweep > 0 && sweep < 1; blade.material.uniforms.uA.value = Math.sin(sweep * Math.PI);
  blade.position.set(HUB.x, DEPTH + 18, HUB.z).addScaledVector(SWEEP, cut);
  const dim = 1 - .8 * sweep; lampA.intensity *= dim; lampB.intensity *= dim; plate.material.envMapIntensity = .6 * (1 - .85 * sweep);
  panelGroup.visible = q > .3 && leave > 0;
  if (panelGroup.visible) for (const o of panels) {
    const k = ss(o.delay, o.delay + .2, q), bob = reduce ? 0 : Math.sin(t * .6 + o.ph) * .5;
    o.m.position.set(o.x, o.y - (1 - k) * 16 + bob, o.z); o.m.material.opacity = k * leave; o.line.material.opacity = k * leave * .7;
  }
  then.style.opacity = ss(.4, .54, q);
  const out = ss(.12, .4, r4), back = ss(.64, .94, r4), leave4 = 1 - ss(0, .14, b5), dark = out * (1 - back);
  U.uLit.value = back > 0 ? back * 1300 : (1 - out) * 1300;
  for (const t of threads) { const u = t.material.uniforms; t.visible = r4 > .4 && leave4 > 0; u.uDraw.value = ss(.42, .72, r4); u.uBraid.value = ss(.52, .9, r4); u.uA.value = leave4; }
  document.getElementById('sys').style.opacity = ss(.5, .64, ny); pauseText.style.opacity = ss(.46, .6, r4); balance.rotation.z = osc; balance.spring.scale.setScalar(1 + osc * .035);

  camera.position.fromArray(spline(p, 1)); look.fromArray(spline(p, 2));
  if (camera.aspect < 1) { const k = 1 - ss(.12, .32, p); look.y += 33 * k; look.x += 25 * k; } // phones: the observatory sits below the opening text
  const w3 = ss(0, .34, q) * leave;
  if (w3 > 0) { const P3 = camera.aspect < 1 ? POSE3M : POSE3; camera.position.lerp(v.fromArray(P3[0]), w3); look.lerp(v.fromArray(P3[1]), w3); }
  build.update(b5, t, p < .985 ? 1 : 0);
  const w6 = ss(0, .16, b5) * (1 - ss(.876, .925, p));
  const w4 = ss(0, .18, r4) * (1 - ss(.876, .925, p));
  if (w4 > 0) { const P5 = camera.aspect < 1 ? POSE5M : POSE5; camera.position.lerp(v.fromArray(P5[0]), w4); look.lerp(v.fromArray(P5[1]), w4); }
  if (w6 > 0) { const P6 = camera.aspect < 1 ? POSE6M : POSE6; camera.position.lerp(v.fromArray(P6[0]), w6); look.lerp(v.fromArray(P6[1]), w6); }
  cx += ((reduce ? 0 : mx) - cx) * .05; cy += ((reduce ? 0 : my) - cy) * .05;
  v.subVectors(look, camera.position); right.crossVectors(v, camera.up).normalize();
  camera.position.addScaledVector(right, cx * 5); camera.position.y -= cy * 3;
  // leave LA: first the map, then New York. Each change of place hides in a dip to black
  const CUT = .1, inNY = ny > CUT, inMap = dr > CUT && !inNY, tri = (x) => Math.max(0, 1 - Math.abs(x - CUT) / .095); let roll = 0;
  if (inMap || inNY) { above.visible = watch.visible = build.grp.visible = false; scrim.style.opacity = 0; }
  DRIVE.g.visible = inMap; NY.g.visible = inNY; const wide = camera.aspect >= 1, wp = reduce ? 0 : Math.max(tri(dr), tri(ny)); wipe.visible = wp > 0; wipe.material.uniforms.uW.value = ss(0, .8, wp);
  if (inMap) DRIVE.pose((dr - CUT) / (1 - CUT), camera.position, look, wide);
  bloom.strength = inNY ? .26 + .10 * ss(.2, .5, fm) : .45; let black = 0;
  if (inNY) {
    roll = NY.pose((ny - CUT) / (1 - CUT), t, camera.position, look, wide); if (reduce) roll = 0; NY.ending(fm, st, camera.position, look); black = ss(.06, .42, fm);
    U.uTop.value.copy(v3a).lerp(dkA, black); U.uMid.value.copy(v3b).lerp(dkB, black); U.uLow.value.copy(v3c).lerp(dkC, black);
  }
  // a city's light hides the stars; when it goes out, there they are
  U.uStars.value = inNY ? .16 + .86 * black : 1; nyPin.style.opacity = 1 - ss(0, .07, fm);
  { const shine = ss(.45, .9, st); north.material.uniforms.uA.value = ss(.12, .5, st) * (.55 + .45 * shine); north.scale.setScalar(.45 + .5 * shine); }
  lineText.style.opacity = ss(.28, .38, fm) * (1 - ss(.10, .30, st)); if (lineHead) lineHead.style.opacity = ss(.55, .64, fm); northText.style.opacity = ss(.70, .90, st);
  if (inMap || inNY) { v.subVectors(look, camera.position); right.crossVectors(v, camera.up).normalize(); camera.position.addScaledVector(right, cx * 4); camera.position.y -= cy * 2; }
  camera.lookAt(look); if (roll) camera.rotateZ(roll); sky.position.copy(camera.position);

  const vh = innerHeight; if (!inMap && !inNY) scrim.style.opacity = 1 - ss(vh * .35, vh * 1.05, scrollY);
  // city outlines step back while the New York cards are up, so they don't run through the titles
  svg.style.opacity = 1 - .9 * dark; hand(p); const bda = backdrop(p); if (ink) ink.uniforms.uStrength.value = (1 - .85 * (NY.frame.visible ? NY.frame.material.opacity : 0)) * (1 - bda); composer.render(); if (!frame.lit) { frame.lit = true; const c = document.documentElement.classList; c.add('lit'); setTimeout(() => c.add('far'), 900); } requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__ready = true;

