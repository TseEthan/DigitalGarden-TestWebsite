// San Luis Obispo from the hills above town, drawn in code: Madonna Mountain, Bishop Peak, and green hills rolling away behind them.
import * as THREE from 'three';
import { makeWind } from './wind.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { addInk, INK } from './ink.js';
import { paintUniforms, skyGLSL, surfGLSL } from './paint.js';
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches, small = innerWidth < 760;
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('bg'), antialias: true });
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 1, .3, 9000);
// the shared illustrated look. No output pass: this page's shaders already write display colours
let composer = null; if (INK) { composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })); composer.addPass(new RenderPass(scene, camera)); addInk(composer, camera, { fade: [400, 3000], near: [70, 160] }); }
let seed = 11; const rnd = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647; };
const T = { value: 0 }, EYE = 120, deg = Math.PI / 180, dirOf = (az, el) => new THREE.Vector3(Math.sin(az * deg) * Math.cos(el * deg), Math.sin(el * deg), -Math.cos(az * deg) * Math.cos(el * deg));
const SUN = { value: dirOf(21.5, 9.8) }, KEY = { value: new THREE.Vector3(.78, .5, .12).normalize() };
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };

const GLSL = `uniform float uT;uniform vec2 uCl;uniform vec3 uSun,uKey;
float h1(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*43.7);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+1.),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n2(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return s;}
vec3 air(vec3 d){float e=max(d.y,0.),s=max(dot(d,uSun),0.);vec3 c=mix(vec3(.80,.89,.94),vec3(.45,.69,.89),smoothstep(0.,.22,e));c=mix(c,vec3(.20,.46,.76),smoothstep(.14,.62,e));
  c=mix(c,vec3(1.,.87,.62),pow(s,9.)*.62*(1.-smoothstep(.1,.6,e)*.6));return mix(c,vec3(1.,.94,.78),pow(s,90.)*.55);}
vec3 haze(vec3 c,vec3 P,vec3 E){vec3 d=P-E;float l=length(d);d/=l;float k=1.-exp(-l*.00021);return mix(c,air(vec3(d.x,.02,d.z)),k*.92);}
float cloudShade(vec3 P){return mix(.80,1.,smoothstep(.36,.56,fbm(P.xz*.0022-uCl*.0025)));}
vec3 lit(vec3 c,vec3 N,vec3 P){float k=max(dot(N,uKey),0.),s=.5+.5*N.y;return c*(vec3(.50,.58,.72)*s*.78+vec3(1.22,1.04,.74)*k*cloudShade(P)+vec3(.12,.10,.06));}`;
const CL = { value: new THREE.Vector2(96, 0) }, U = { uT: T, uCl: CL, uSun: SUN, uKey: KEY, ...paintUniforms('uPSky', 'intro:sky'), ...paintUniforms('uPLand', 'intro:land') }; // CL: how far the clouds have been carried by the wind, in metres
const add = (g, vs, fs, o = {}) => { const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: U, vertexShader: vs, fragmentShader: GLSL + fs, ...o })); scene.add(m); return m; };

/* sky: deep blue overhead, thin combed cloud, a low sun just above Bishop Peak */
const dome = add(new THREE.SphereGeometry(8000, 48, 32), `varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  `varying vec3 v;${skyGLSL('uPSky')}void main(){vec3 d=normalize(v);float e=max(d.y,0.),s=max(dot(d,uSun),0.);vec3 c=uPSkySky(air(d),d);
  vec2 p=d.xz/(e+.16);p=mat2(.92,.39,-.39,.92)*p;float w=fbm(p*vec2(.5,1.9)-uCl*.0021+fbm(p*.8)*1.1),b=fbm(p*vec2(1.1,3.6)+3.-uCl*.0029);
  float m=smoothstep(.47,.74,w*.72+b*.34)*smoothstep(.015,.14,e);vec3 cl=mix(vec3(.94,.97,1.),vec3(1.,.90,.70),pow(s,5.));c=mix(c,cl,m*.82);
  c+=vec3(1.,.93,.74)*(smoothstep(.99972,.99986,s)*1.1+pow(s,900.)*.42);gl_FragColor=vec4(min(c,1.),1.);}`, { side: THREE.BackSide, depthWrite: false }); dome.renderOrder = -9;

/* the land: one height function shared by the hills, the houses, and the trees */
const vh = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
const vn = (x, z) => { const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * (3 - 2 * f), w = g * g * (3 - 2 * g); return (vh(i, j) * (1 - u) + vh(i + 1, j) * u) * (1 - w) + (vh(i, j + 1) * (1 - u) + vh(i + 1, j + 1) * u) * w; };
const fb = (x, z) => vn(x, z) * .53 + vn(x * 2.1 + 5, z * 2.1) * .27 + vn(x * 4.3, z * 4.3 + 9) * .14 + vn(x * 8.7, z * 8.7) * .06;
const MAD = [18, -1180], BIS = [452, -1230];
// a cone with a softened tip and a long, concave skirt, the way these old volcanic plugs sit in their valley
const peak = (x, z, [cx, cz], h, rx, rz, pw, tip = .05) => { const d = Math.hypot((x - cx) / rx, (z - cz) / rz, tip) - tip; return d >= 1 ? 0 : h * Math.pow(1 - d, pw); };
// the country behind the peaks: long ridges, each row a little taller than the one in front
const ROWS = [[-2350, 118, 430, 3], [-3050, 162, 520, 17], [-3900, 214, 640, 31], [-5000, 286, 800, 47]];
const range = (x, z) => { if (z > -1750) return 0; let y = 0; for (const [cz, h, deep, k] of ROWS) { const bend = (vn(x * .0007 + k, k) - .5) * 700, t = clamp(1 - Math.abs(z - cz - bend) / deep), top = .45 + .75 * vn(x * .0016 + k, 2) + .22 * vn(x * .005 + k, 5); y = Math.max(y, h * top * t * t * (3 - 2 * t)); } return y * (.9 + .24 * fb(x * .006, z * .006)) * ss(-1750, -2050, z); };
function land(x, z) {
  const r = (fb(x * .011, z * .011) - .5) * (z < -1500 && x > -200 && x < 640 ? .4 : 1), r2 = fb(x * .03 + 40, z * .03) - .5; let y = 5 + r * 14;
  // Madonna Mountain: a broad, rounded dome with a long shoulder on each side
  const m = Math.max(peak(x, z, MAD, 188, 268, 360, 1.5, .24), peak(x, z, [-82, -1150], 118, 270, 300, 1.3, .2), peak(x, z, [84, -1140], 112, 165, 240, 1.2, .2)); const ma = m * (1 + r * .22) + r2 * Math.min(m, 60) * .36;
  // Bishop Peak: long slopes up to a craggy point, a lower twin beside it, then the smaller peaks in the same line
  const b = Math.max(peak(x, z, BIS, 184, 300, 370, 1.5, .03), peak(x, z, [578, -1262], 172, 280, 300, 1.4, .1), peak(x, z, [408, -1200], 120, 170, 240, 1.2, .15)), cr = ss(105, 172, b); const bi = b * (1 + r * .12) + cr * ((Math.abs(r2) * 2 - .2) * 44 + peak(x, z, [BIS[0] - 6, BIS[1]], 40, 40, 80, 1, .06)); y += Math.cbrt(ma * ma * ma + bi * bi * bi);
  const o = Math.max(peak(x, z, [752, -1560], 190, 250, 280, 1.7, .05), peak(x, z, [1190, -2080], 236, 330, 330, 1.5, .12), peak(x, z, [1290, -2110], 218, 260, 280, 1.5, .1)); y += o * (1 + r * .3);
  y += peak(x, z, [-900, -1780], 150, 760, 420, 1.2, .2) * (1 + r);
  return y + range(x, z);
}
for (const [nx, nz, zAt] of [[small ? 190 : 300, small ? 170 : 260, (k) => -110 - Math.pow(k, 1.25) * 2500], [small ? 150 : 240, small ? 70 : 110, (k) => -2600 - k * 3300]]) {
  const p = [], ix = []; for (let j = 0; j <= nz; j++) { const z = zAt(j / nz); for (let i = 0; i <= nx; i++) { const x = (i / nx * 2 - 1) * (620 + -z * .62) + 130; p.push(x, land(x, z), z); } } for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; ix.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals();
  add(g, `varying vec3 P,N;void main(){P=position;N=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    `varying vec3 P,N;${surfGLSL('uPLand')}void main(){vec3 F=normalize(cross(dFdx(P),dFdy(P)));if(F.y<0.)F=-F;vec3 n=normalize(mix(normalize(N),F,.55));float a=fbm(P.xz*.012),b=fbm(P.xz*.045+9.),st=1.-n.y;
    vec3 grass=mix(vec3(.50,.62,.24),vec3(.72,.70,.34),smoothstep(.35,.65,a));vec3 oak=vec3(.20,.30,.17);
    float wood=smoothstep(.50,.60,b+smoothstep(70.,190.,P.y)*.22+smoothstep(.0,.35,st)*.06);vec3 c=mix(grass,oak,wood*.88);
    float rock=smoothstep(.24,.42,st+b*.20)*smoothstep(122.,180.,P.y)*smoothstep(250.,330.,P.x);c=mix(c,vec3(.56,.48,.38),rock*.85);
    c=mix(c,vec3(.36,.43,.25),(1.-smoothstep(14.,30.,P.y))*.6);c=uPLandAt(c,P.xz/90.); // painted ground, if any
    float far=smoothstep(1800.,2600.,-P.z);c=mix(c,mix(vec3(.42,.62,.24),vec3(.62,.72,.32),smoothstep(.3,.7,fbm(P.xz*.004)))*mix(1.,.62,smoothstep(.50,.62,fbm(P.xz*.011+4.))),far*.9);
    gl_FragColor=vec4(haze(lit(c,n,P),P,cameraPosition),1.);}`);
}
/* the town and its trees */
const IV = `varying vec3 P,N,K;varying vec3 L;void main(){vec4 w=instanceMatrix*vec4(position,1.);P=w.xyz;L=position;N=normalize(mat3(instanceMatrix)*(normal/vec3(dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz),dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz),dot(instanceMatrix[2].xyz,instanceMatrix[2].xyz))));K=instanceColor;gl_Position=projectionMatrix*viewMatrix*w;}`;
const many = (geo, list, fs) => { const m = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({ uniforms: U, vertexShader: IV, fragmentShader: GLSL + 'varying vec3 P,N,K,L;' + fs }), list.length), o = new THREE.Object3D(), c = new THREE.Color(); list.forEach((e, i) => { o.position.set(e[0], e[1], e[2]); o.scale.set(e[3], e[4], e[5]); o.rotation.y = e[6]; o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.set(e[7]).convertLinearToSRGB()); }); m.frustumCulled = false; scene.add(m); return m; };
const walls = ['#f3ece0', '#e9dcc6', '#dfc9a8', '#f6f2ea', '#d9b795', '#c9d2d2'], roofs = [], houses = [], trees = [], farTrees = [], pal = ['#3f5a33', '#4d6a38', '#35502f', '#5f7a3f', '#46603a', '#6d8442'];
const ROOF = ['#b5613f', '#a8573a', '#8d6a55', '#c17a52', '#7d7a74', '#d9d4c8'], ang = .22;
for (let i = 0; i < (small ? 3400 : 7000); i++) { const z = -250 - Math.pow(rnd(), 1.05) * 860, x = (rnd() - .5) * (760 + -z * 1.0) + 160, gx = Math.round(x / 11) * 11 + (rnd() - .5) * 3, gz = Math.round(z / 15) * 15 + (rnd() - .5) * 3, y = land(gx, gz); if (y > 27 || fb(gx * .008, gz * .008 + 3) < .36) continue; const big = rnd() < (z > -520 ? .10 : .03), w = big ? 14 + rnd() * 20 : 4.2 + rnd() * 3.6, d = big ? 9 + rnd() * 8 : 4 + rnd() * 3, h = big ? 4 + rnd() * 5 : 2.4 + rnd() * 1.6, t = ang + (rnd() < .5 ? 0 : Math.PI / 2); houses.push([gx, y + h / 2 - 1, gz, w, h + 2, d, t, walls[rnd() * 6 | 0]]); roofs.push(big ? [gx, y + h + .3, gz, w * 1.03, .9, d * 1.03, t, rnd() < .5 ? '#f4f2ec' : '#cfc8ba'] : [gx, y + h + .8, gz, w * 1.12, 1.7, d * 1.12, t, ROOF[rnd() * 6 | 0]]); }
for (let i = 0; i < (small ? 6500 : 15000); i++) { const z = -175 - Math.pow(rnd(), 1.15) * 1000, x = (rnd() - .5) * (700 + -z * 1.05) + 160, y = land(x, z), cl = fb(x * .012 + 20, z * .012); if (y > 60 || cl < .40 + rnd() * .14) continue; const s = 1.7 + rnd() * 2.9; (z > -430 ? trees : farTrees).push([x, y + s * .75, z, s, s * (.95 + rnd() * .5), s, rnd() * 6, pal[rnd() * 6 | 0]]); }
for (let i = 0; i < 420; i++) { const z = -140 - rnd() * 80, x = (rnd() - .5) * 560 + 90, s = 2.6 + rnd() * 3.6; trees.push([x, land(x, z) + s * .8, z, s, s * 1.25, s, rnd() * 6, pal[rnd() * 5 | 0]]); }
many(new THREE.BoxGeometry(1, 1, 1), houses, `void main(){vec3 c=K;float u=abs(L.y)<.35&&abs(normalize(N).y)<.5?smoothstep(.5,.56,fract(P.y/3.)):0.;c=mix(c,c*vec3(.50,.56,.62),u*.55);gl_FragColor=vec4(haze(lit(c,normalize(N),P),P,cameraPosition),1.);}`);
const hip = new THREE.CylinderGeometry(.18, .7071, 1, 4, 1).rotateY(Math.PI / 4).toNonIndexed(); hip.computeVertexNormals(); many(hip, roofs, `void main(){gl_FragColor=vec4(haze(lit(K,normalize(N),P),P,cameraPosition),1.);}`);
for (const [g, l] of [[new THREE.IcosahedronGeometry(1, 1), trees], [new THREE.IcosahedronGeometry(1, 0), farTrees]]) many(g, l, `void main(){vec3 n=normalize(N);gl_FragColor=vec4(haze(lit(K*mix(.72,1.12,smoothstep(-.6,.9,L.y)),n,P),P,cameraPosition),1.);}`);
/* the hillside letter on Madonna Mountain */
{ const pts = [], seg = (a, b) => { for (let i = 0; i <= 14; i++) pts.push([a[0] + (b[0] - a[0]) * i / 14, a[1] + (b[1] - a[1]) * i / 14]); }; seg([-1, 0], [-1, 1]); seg([-1, 1], [0, .25]); seg([0, .25], [1, 1]); seg([1, 1], [1, 0]);
  const on = (x, y) => { let z = -820; while (land(x, z) < y && z > -1180) z -= 1.5; return z; }; many(new THREE.BoxGeometry(1, 1, 1), pts.map(([u, w]) => { const x = 2 + u * 7.5, y = 116 + w * 14; return [x, y + .8, on(x, y) + 1.5, 2, 2, 3, 0, '#f4f1e4']; }), `void main(){gl_FragColor=vec4(haze(K*.96,P,cameraPosition),1.);}`); }

/* the near hill, knee-deep in spring grass, moving in wind you can push around */
let wind = null, grass = null;
const hill = (x, z) => EYE - 3.3 + x * .045 - Math.pow(Math.max(0, -z - 4) / 26, 2) * 4.6 + (vn(x * .16, z * .16) - .5) * .8;
{ const g = new THREE.PlaneGeometry(90, 52, 90, 52).rotateX(-Math.PI / 2).translate(8, 0, -22), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, hill(p.getX(i), p.getZ(i))); g.computeVertexNormals();
  add(g, `varying vec3 P,N;void main(){P=position;N=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`, `varying vec3 P,N;void main(){vec3 c=mix(vec3(.30,.42,.13),vec3(.46,.54,.18),fbm(P.xz*.4));gl_FragColor=vec4(lit(c,normalize(N),P),1.);}`);
  const n = small ? 15000 : 34000, b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -.62, .5, 0, .62, .5, 0, 0, 1, 0], 3)); b.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]); const ig = new THREE.InstancedBufferGeometry(); ig.index = b.index; ig.setAttribute('position', b.attributes.position); const at = [], sh = [];
  for (let i = 0; i < n; i++) { const z = -2.5 - Math.pow(rnd(), .8) * 30, x = (rnd() - .5) * (10 + -z * 1.9) + -z * .12, s = rnd(); at.push(x, hill(x, z) - .05, z, rnd() * 6.283); sh.push(.35 + s * .55 + (rnd() < .035 ? .55 : 0), .012 + rnd() * .014, rnd(), rnd()); }
  // the wind: off for reduced motion (the grass keeps its gentle sway) and on machines that can't run it
  const bl = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const h = clamp((sh[i * 4] - .35) / 1.1); bl.set([at[i * 4], at[i * 4 + 2], h, 2.4 - 1.1 * h], i * 4); }
  wind = reduce ? null : makeWind(renderer, { x0: -36, x1: 46, z0: -34, z1: -1, nx: small ? 64 : 128, nz: small ? 32 : 64, iters: small ? 10 : 18, height: hill, blades: bl });
  if (wind) ig.setAttribute('aI', new THREE.InstancedBufferAttribute(wind.index, 2));
  ig.setAttribute('aA', new THREE.InstancedBufferAttribute(new Float32Array(at), 4)); ig.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(sh), 4)); ig.instanceCount = n;
  const gr = wind ? add(ig, `attribute vec4 aA,aS;attribute vec2 aI;uniform sampler2D uState;varying float vY,vR,vB;varying vec3 P;void main(){float y=position.y,c=cos(aA.w),s=sin(aA.w);float wd=aS.y*(1.+max(0.,-aA.z-5.)*.07);vec3 p=vec3(position.x*wd*c,y*aS.x,position.x*wd*s);vec4 st=texture2D(uState,aI);vec2 bd=st.xy+vec2((aS.w-.5)*.5,(aS.z-.5)*.5);float b=y*y*aS.x;p.x+=b*bd.x;p.z+=b*bd.y;p.y-=b*dot(bd,bd)*.5;p+=aA.xyz;P=p;vY=y;vR=aS.z;vB=length(st.xy);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    `varying float vY,vR,vB;varying vec3 P;void main(){vec3 a=vec3(.20,.31,.08),b=mix(vec3(.60,.72,.20),vec3(.90,.82,.40),smoothstep(.45,.95,vR));vec3 c=mix(a,b,pow(vY,.8));c=mix(c,mix(a,b,.55),.55*smoothstep(6.,24.,-P.z));float s=max(dot(normalize(P-cameraPosition),uSun),0.);c+=vec3(.34,.26,.05)*vY*vY*(.35+pow(s,3.));c=mix(c,c*1.28+vec3(.05,.06,.02),clamp(vB*1.3-.15,0.,1.)*vY*.6);gl_FragColor=vec4(c*mix(.86,1.05,cloudShade(P)),1.);}`, { uniforms: { ...U, uState: { value: null } }, side: THREE.DoubleSide }) : add(ig, `attribute vec4 aA,aS;uniform float uT;varying float vY,vR;varying vec3 P;void main(){float y=position.y,c=cos(aA.w),s=sin(aA.w);float wd=aS.y*(1.+max(0.,-aA.z-5.)*.07);vec3 p=vec3(position.x*wd*c,y*aS.x,position.x*wd*s);float g=sin(uT*.9+aA.x*.22+aA.z*.16)*.5+sin(uT*1.3+aA.x*.5+aS.z*2.)*.10;float b=y*y*aS.x;p.x+=b*(.16+.26*g+(aS.w-.5)*.6);p.z+=b*(aS.z-.5)*.6;p.y-=b*.10;p+=aA.xyz;P=p;vY=y;vR=aS.z;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    `varying float vY,vR;varying vec3 P;void main(){vec3 a=vec3(.20,.31,.08),b=mix(vec3(.60,.72,.20),vec3(.90,.82,.40),smoothstep(.45,.95,vR));vec3 c=mix(a,b,pow(vY,.8));c=mix(c,mix(a,b,.55),.55*smoothstep(6.,24.,-P.z));float s=max(dot(normalize(P-cameraPosition),uSun),0.);c+=vec3(.34,.26,.05)*vY*vY*(.35+pow(s,3.));gl_FragColor=vec4(c*mix(.86,1.05,cloudShade(P)),1.);}`, { side: THREE.DoubleSide }); gr.frustumCulled = false; grass = gr; }

/* picture */
let mx = 0, my = 0, cx = 0, cy = 0; addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; } });
const look = new THREE.Vector3();
// the pointer pushes the air: right where it touches the grass, or more gently on the column of grass below it
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), last = { x: 0, z: 0, t: -1 };
function touch(px, py) {
  if (!wind) return; ndc.set(px / innerWidth * 2 - 1, 1 - py / innerHeight * 2); ray.setFromCamera(ndc, camera); const o = ray.ray.origin, d = ray.ray.direction; let x = 0, z = 0, k = 0;
  for (let t = 1; t < 90; t += .35) { const X = o.x + d.x * t, Y = o.y + d.y * t, Z = o.z + d.z * t; if (Y < hill(X, Z)) { x = X; z = Z; k = 1; break; } }
  if (!k && d.z < -.05) { const t = (-20 - o.z) / d.z; x = o.x + d.x * t; z = -20; k = .5; } if (!k) return;
  const now = performance.now() / 1000, dt = now - last.t; if (last.t > 0 && dt > .004 && dt < .2) { const vx = (x - last.x) / dt, vz = (z - last.z) / dt; wind.push(x, z, vx * .8, vz * .8, k < 1 ? 5.5 : 1.6 + Math.hypot(x - o.x, z - o.z) * .07, k); }
  last.x = x; last.z = z; last.t = now;
}
addEventListener('pointermove', (e) => touch(e.clientX, e.clientY), { passive: true }); addEventListener('touchmove', (e) => { const p = e.touches[0]; if (p) touch(p.clientX, p.clientY); }, { passive: true });
let then = 0;
function draw(now) { const t = reduce ? 0 : now / 1000, dt = Math.min(.1, Math.max(0, t - then)); then = t; T.value = t + 40; if (wind) { wind.step(dt, t); grass.material.uniforms.uState.value = wind.state(); CL.value.addScaledVector(wind.base, dt); } else if (!reduce) CL.value.set(96 + t * 2.4, 0); const wide = camera.aspect > 1; cx += (mx - cx) * .04; cy += (my - cy) * .04;
  camera.position.set((reduce ? 0 : Math.sin(t * .09) * .9 + cx * 2.6), EYE - (reduce ? 0 : cy * .7), 0); look.copy(dirOf(wide ? -2.2 : 11, wide ? 2.6 : 17)).multiplyScalar(1000).add(camera.position); if (!reduce) { look.x += cx * 26; look.y -= cy * 12; } camera.lookAt(look); dome.position.copy(camera.position); (composer ? composer.render() : renderer.render(scene, camera)); }
const size = () => { renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 1.75)); renderer.setSize(innerWidth, innerHeight, false); if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(innerWidth, innerHeight); } camera.aspect = innerWidth / innerHeight; camera.fov = camera.aspect > 1 ? 38 : 58; camera.updateProjectionMatrix(); if (reduce) draw(0); };
addEventListener('resize', size); size(); if (!reduce) renderer.setAnimationLoop(draw);
