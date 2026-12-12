// The shared illustrated look: ink lines from depth, soft cel bands, paper grain, a warm grade.
// One effect for every 3D page so they read as drawn by the same hand. ?look=off shows the old look.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export const INK = !/look=off/.test(location.search);

const frag = `uniform sampler2D tDiffuse,tDepth;uniform vec2 uRes,uFade,uNearFade;uniform float uNear,uFar,uPx,uLine,uAlpha,uStrength;varying vec2 vUv;
float Z(vec2 uv){float d=texture2D(tDepth,uv).x;return uNear*uFar/(uFar-d*(uFar-uNear));}
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
void main(){vec4 t=texture2D(tDiffuse,vUv);float A=uAlpha>.5?t.a:1.;vec3 c=uAlpha>.5?t.rgb/max(A,.001):t.rgb;
 vec2 px=uPx*uLine/uRes;float z=Z(vUv),zl=Z(vUv-vec2(px.x,0.)),zr=Z(vUv+vec2(px.x,0.)),zd=Z(vUv-vec2(0.,px.y)),zu=Z(vUv+vec2(0.,px.y));
 // outline the far side of an edge only, so thin glowing lines keep their colour
 float sil=max(max(z-zl,z-zr),max(z-zu,z-zd))/z,w=1./z,cre=max(0.,1./zl+1./zr+1./zu+1./zd-4.*w)/w;
 float ink=max(smoothstep(.02,.06,sil),smoothstep(.01,.03,cre))*(1.-smoothstep(uFade.x,uFade.y,min(z,min(min(zl,zr),min(zu,zd)))))*smoothstep(uNearFade.x,uNearFade.y+.001,z);
 float L=dot(c,vec3(.299,.587,.114)),q=L*5.,b=(floor(q)+smoothstep(.3,.7,fract(q)))/5.;
 c*=mix(1.,clamp(b/max(L,.002),.6,1.5),.55);
 c=mix(vec3(dot(c,vec3(.333))),c,.94);
 c=mix(vec3(.03,.022,.018),vec3(1.,.975,.93),c);
 vec2 sp=vUv*uRes/uPx;float g=vn(sp*vec2(.9,.12))*.55+vn(sp*.35)*.3+h(floor(sp))*.15;
 c*=1.-.06*(g-.5)-.03;
 float k=ink*.75*uStrength;  // premultiplied "over", which also holds for an opaque canvas
 gl_FragColor=vec4(vec3(.13,.09,.07)*k+c*A*(1.-k),k+A*(1.-k));}`;

// fade: the distances (scene units) over which lines fade out; near: lines fade in from here (keeps grass clean); alpha: keep a transparent canvas transparent
export function addInk(composer, camera, { fade = [500, 2600], near = [0, 0], line = 1.1, alpha = false } = {}) {
  if (!INK) return null;
  for (const rt of [composer.renderTarget1, composer.renderTarget2]) rt.depthTexture = new THREE.DepthTexture(4, 4);
  const grab = new Pass(); grab.needsSwap = false; let depth = null; grab.render = (r, w, read) => { depth = read.depthTexture; };
  const out = composer.passes.findIndex((p) => p instanceof OutputPass);
  if (out < 0) composer.addPass(grab); else composer.insertPass(grab, out);
  const mat = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uFade: { value: new THREE.Vector2(...fade) }, uNearFade: { value: new THREE.Vector2(...near) }, uNear: { value: 1 }, uFar: { value: 2 }, uPx: { value: 1 }, uLine: { value: line }, uAlpha: { value: alpha ? 1 : 0 }, uStrength: { value: 1 } },
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: frag, depthTest: false, depthWrite: false, transparent: alpha,
  });
  const quad = new FullScreenQuad(mat), pass = new Pass(), U = mat.uniforms;
  pass.render = (r, w, read) => { U.tDiffuse.value = read.texture; U.tDepth.value = depth; U.uRes.value.set(read.width, read.height); U.uPx.value = r.getPixelRatio(); U.uNear.value = camera.near; U.uFar.value = camera.far; r.setRenderTarget(pass.renderToScreen ? null : w); if (alpha) r.clear(); quad.render(r); };
  composer.addPass(pass); pass.uniforms = U; // uniforms.uStrength: 0..1, how strongly lines draw
  return pass;
}
