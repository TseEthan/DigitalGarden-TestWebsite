// Wind you can touch. The air over the near hillside is a small fluid simulation (stable fluids: carry the air along,
// push it, keep its swirls alive, then make it incompressible), and every grass blade is its own spring and damper,
// pushed by that air. Moving the pointer drags the air; gusts roll across from upwind; the slope of the land steers it.
import * as THREE from 'three';

const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const NOISE = 'float h1(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*43.7);}float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+1.),f.x),f.y);}';

export function makeWind(renderer, { x0, x1, z0, z1, nx, nz, iters, height, blades }) {
  const gl = renderer.getContext(), ext = renderer.extensions;
  if (!renderer.capabilities.isWebGL2 || !(ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float'))) return null;
  const size = new THREE.Vector2(x1 - x0, z1 - z0), origin = new THREE.Vector2(x0, z0), texel = new THREE.Vector2(1 / nx, 1 / nz), cell = new THREE.Vector2(size.x / nx, size.y / nz);
  const rt = (w, h, filter) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: filter, magFilter: filter, depthBuffer: false, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
  const pair = (w, h, f) => { const p = { r: rt(w, h, f), w: rt(w, h, f), swap() { [p.r, p.w] = [p.w, p.r]; } }; return p; };
  const vel = pair(nx, nz, THREE.LinearFilter), prs = pair(nx, nz, THREE.NearestFilter), div = rt(nx, nz, THREE.NearestFilter), curl = rt(nx, nz, THREE.NearestFilter);

  // the land under the air: its slope, and whether it bulges up (a crest, where wind speeds up) or dips
  const hd = new Float32Array(nx * nz * 4), e = .6; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = x0 + (i + .5) * cell.x, z = z0 + (j + .5) * cell.y, h = height(x, z), hx = (height(x + e, z) - height(x - e, z)) / (2 * e), hz = (height(x, z + e) - height(x, z - e)) / (2 * e), lap = (height(x + 2, z) + height(x - 2, z) + height(x, z + 2) + height(x, z - 2) - 4 * h) / 4; hd.set([hx, hz, lap, 0], (j * nx + i) * 4); }
  const land = new THREE.DataTexture(hd, nx, nz, THREE.RGBAFormat, THREE.FloatType); land.needsUpdate = true;

  // each blade: where it stands, how tall it is, how fast it would sway on its own; its state lives in a texture of its own
  const n = blades.length / 4, bw = Math.min(256, Math.ceil(Math.sqrt(n))), bh = Math.ceil(n / bw), bd = new Float32Array(bw * bh * 4); bd.set(blades);
  const bladeT = new THREE.DataTexture(bd, bw, bh, THREE.RGBAFormat, THREE.FloatType); bladeT.needsUpdate = true;
  const st = pair(bw, bh, THREE.NearestFilter), index = new Float32Array(n * 2); for (let i = 0; i < n; i++) index.set([(i % bw + .5) / bw, ((i / bw | 0) + .5) / bh], i * 2);

  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; scene.add(quad);
  const U = { uV: { value: null }, uP: { value: null }, uS: { value: null }, uD: { value: null }, uC: { value: null }, uLand: { value: land }, uBlade: { value: bladeT }, uSize: { value: size }, uX0: { value: origin }, uTx: { value: texel }, uCell: { value: cell },
    uDt: { value: .016 }, uT: { value: 0 }, uBase: { value: new THREE.Vector2(2.4, 0) }, uPtr: { value: new THREE.Vector4(0, 0, 3, 0) }, uPv: { value: new THREE.Vector2() }, uG: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 1, 0)) }, uDrift: { value: new THREE.Vector2() } };
  const mat = (fs) => new THREE.ShaderMaterial({ uniforms: U, vertexShader: VS, fragmentShader: 'precision highp float;varying vec2 vUv;uniform sampler2D uV,uP,uS,uD,uC,uLand,uBlade;uniform vec2 uSize,uX0,uTx,uCell,uBase,uPv,uDrift;uniform float uDt,uT;uniform vec4 uPtr,uG[4];' + NOISE + fs, depthTest: false, depthWrite: false });
  const M = {
    // carry the air along with itself, losing a little to friction with the grass
    advect: mat('void main(){vec2 v=texture2D(uV,vUv).xy;gl_FragColor=vec4(texture2D(uV,vUv-uDt*v/uSize).xy*exp(-uDt*.08),0.,1.);}'),
    // the breeze it settles back to, gusts rolling through, the slope turning it, and the pointer dragging it
    force: mat(`void main(){vec2 w=uX0+vUv*uSize,v=texture2D(uV,vUv).xy,dir=normalize(uBase),want=uBase;
      for(int i=0;i<4;i++){vec2 d=w-uG[i].xy;want+=dir*uG[i].w*exp(-dot(d,d)/(uG[i].z*uG[i].z));}
      v+=(want-v)*(1.-exp(-uDt*.45));vec3 l=texture2D(uLand,vUv).xyz;v-=l.xy*dot(v,l.xy)*.9*uDt*4./(1.+dot(l.xy,l.xy));
      vec2 d=w-uPtr.xy;float s=exp(-dot(d,d)/(uPtr.z*uPtr.z))*uPtr.w;v+=(uPv-v)*s*(1.-exp(-uDt*14.));gl_FragColor=vec4(v,0.,1.);}`),
    curl: mat('void main(){float L=texture2D(uV,vUv-vec2(uTx.x,0.)).y,R=texture2D(uV,vUv+vec2(uTx.x,0.)).y,B=texture2D(uV,vUv-vec2(0.,uTx.y)).x,T=texture2D(uV,vUv+vec2(0.,uTx.y)).x;gl_FragColor=vec4((R-L)/(2.*uCell.x)-(T-B)/(2.*uCell.y),0.,0.,1.);}'),
    // keep the little whirlwinds the pointer leaves behind from smearing away too soon
    vort: mat(`void main(){float L=abs(texture2D(uC,vUv-vec2(uTx.x,0.)).x),R=abs(texture2D(uC,vUv+vec2(uTx.x,0.)).x),B=abs(texture2D(uC,vUv-vec2(0.,uTx.y)).x),T=abs(texture2D(uC,vUv+vec2(0.,uTx.y)).x),C=texture2D(uC,vUv).x;
      vec2 N=vec2((R-L)/(2.*uCell.x),(T-B)/(2.*uCell.y));N/=length(N)+1e-4;vec2 v=texture2D(uV,vUv).xy+1.6*C*vec2(N.y,-N.x)*uDt;gl_FragColor=vec4(v,0.,1.);}`),
    div: mat('void main(){float L=texture2D(uV,vUv-vec2(uTx.x,0.)).x,R=texture2D(uV,vUv+vec2(uTx.x,0.)).x,B=texture2D(uV,vUv-vec2(0.,uTx.y)).y,T=texture2D(uV,vUv+vec2(0.,uTx.y)).y;gl_FragColor=vec4((R-L)/(2.*uCell.x)+(T-B)/(2.*uCell.y),0.,0.,1.);}'),
    jacobi: mat('void main(){vec2 c2=1./(uCell*uCell);float L=texture2D(uP,vUv-vec2(uTx.x,0.)).x,R=texture2D(uP,vUv+vec2(uTx.x,0.)).x,B=texture2D(uP,vUv-vec2(0.,uTx.y)).x,T=texture2D(uP,vUv+vec2(0.,uTx.y)).x;gl_FragColor=vec4(((L+R)*c2.x+(B+T)*c2.y-texture2D(uD,vUv).x)/(2.*(c2.x+c2.y)),0.,0.,1.);}'),
    fade: mat('void main(){gl_FragColor=vec4(texture2D(uP,vUv).x*.85,0.,0.,1.);}'),
    grad: mat('void main(){float L=texture2D(uP,vUv-vec2(uTx.x,0.)).x,R=texture2D(uP,vUv+vec2(uTx.x,0.)).x,B=texture2D(uP,vUv-vec2(0.,uTx.y)).x,T=texture2D(uP,vUv+vec2(0.,uTx.y)).x;gl_FragColor=vec4(texture2D(uV,vUv).xy-vec2((R-L)/(2.*uCell.x),(T-B)/(2.*uCell.y)),0.,1.);}'),
    // every blade: a damped spring, bent by drag from the air moving past it (which also feels the blade moving back)
    blades: mat(`void main(){vec4 s=texture2D(uS,vUv),b=texture2D(uBlade,vUv);vec2 uv=(b.xy-uX0)/uSize;vec2 w=texture2D(uV,uv).xy;vec3 l=texture2D(uLand,uv).xyz;
      w*=1.+clamp(-l.z*2.2,-.3,.7);float sp=length(w);vec2 q=(b.xy-uDrift)*.9;w+=(vec2(n2(q+uT*.6),n2(q.yx+7.3-uT*.5))-.5)*sp*.7;
      vec2 bend=s.xy,v=s.zw;float om=6.2832*b.w,k=om*om,c=2.*.17*om,dt=min(uDt,.05)*.5;
      for(int i=0;i<2;i++){vec2 rel=w-v*.45*b.z;vec2 F=rel*length(rel)*4.2*(.55+.7*b.z);float bb=dot(bend,bend);v+=(F-k*bend*(1.+1.8*bb)-c*v)*dt;bend+=v*dt;float m=length(bend);if(m>1.15){bend*=1.15/m;v*=.5;}}
      gl_FragColor=vec4(bend,v);}`),
  };
  const pass = (m, target) => { quad.material = m; renderer.setRenderTarget(target); renderer.render(scene, cam); };
  // gusts: soft round pushes of extra wind that roll in from upwind and travel across
  const G = U.uG.value, gust = (g, first) => { const d = U.uBase.value.clone().normalize(), side = new THREE.Vector2(-d.y, d.x), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = Math.hypot(size.x, size.y) / 2 + 10, a = first ? (Math.random() * 2 - 1) * r : -r;
    g.set(cx + d.x * a + side.x * (Math.random() - .5) * size.y, cz + d.y * a + side.y * (Math.random() - .5) * size.y, 5 + Math.random() * 6, 1.2 + Math.random() * 3.2); };
  G.forEach((g) => gust(g, true));
  const ptr = { x: 0, z: 0, vx: 0, vz: 0, on: 0, r: 3 }; let clear = true;

  return {
    state: () => st.r.texture, index, base: U.uBase.value,
    // where the pointer touches the ground, and how fast it is moving there (metres, metres per second)
    push(x, z, vx, vz, r, strength) { const m = Math.hypot(vx, vz), cap = 15; if (m > cap) { vx *= cap / m; vz *= cap / m; } Object.assign(ptr, { x, z, vx, vz, r }); ptr.on = Math.max(ptr.on, strength); },
    step(dt, t) {
      dt = Math.min(dt, .05); U.uDt.value = dt; U.uT.value = t;
      // the prevailing breeze veers and swells slowly; clouds and grass both answer to it
      const ang = .1 + .22 * Math.sin(t * .029) + .08 * Math.sin(t * .071 + 1), mag = 2.3 + .7 * Math.sin(t * .053 + 2) + .3 * Math.sin(t * .17);
      U.uBase.value.set(Math.cos(ang) * mag, -Math.sin(ang) * mag); U.uDrift.value.addScaledVector(U.uBase.value, dt);
      const d = U.uBase.value.clone().normalize(); for (const g of G) { g.x += d.x * mag * 1.7 * dt; g.y += d.y * mag * 1.7 * dt; const cx = g.x - (x0 + x1) / 2, cz = g.y - (z0 + z1) / 2; if (cx * d.x + cz * d.y > Math.hypot(size.x, size.y) / 2 + 12) gust(g, false); }
      U.uPtr.value.set(ptr.x, ptr.z, ptr.r, ptr.on); U.uPv.value.set(ptr.vx, ptr.vz); ptr.on *= Math.exp(-dt * 7);
      const was = renderer.getRenderTarget(), auto = renderer.autoClear; renderer.autoClear = false;
      if (clear) { for (const t2 of [vel.r, vel.w, prs.r, prs.w, st.r, st.w]) { renderer.setRenderTarget(t2); renderer.setClearColor(0x000000, 0); renderer.clear(); } clear = false; }
      U.uV.value = vel.r.texture; pass(M.advect, vel.w); vel.swap();
      U.uV.value = vel.r.texture; pass(M.force, vel.w); vel.swap();
      U.uV.value = vel.r.texture; pass(M.curl, curl); U.uC.value = curl.texture; pass(M.vort, vel.w); vel.swap();
      U.uV.value = vel.r.texture; pass(M.div, div); U.uD.value = div.texture;
      U.uP.value = prs.r.texture; pass(M.fade, prs.w); prs.swap();
      for (let i = 0; i < iters; i++) { U.uP.value = prs.r.texture; pass(M.jacobi, prs.w); prs.swap(); }
      U.uP.value = prs.r.texture; U.uV.value = vel.r.texture; pass(M.grad, vel.w); vel.swap();
      U.uV.value = vel.r.texture; U.uS.value = st.r.texture; pass(M.blades, st.w); st.swap();
      renderer.setRenderTarget(was); renderer.autoClear = auto;
    },
    get drift() { return U.uDrift.value; }, gusts: G, ptr,
  };
}
