// The shared illustrated look: ink lines from depth, soft cel bands, paper grain, a warm grade.
// One effect for every 3D page so they read as drawn by the same hand. ?look=off shows the old look.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export const LOOK = /look=off/.test(location.search) ? 'off' : /look=paint/.test(location.search) ? 'paint' : 'ink';
export const INK = LOOK !== 'off';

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


// Painterly preview (?look=paint): a 4-sector Kuwahara filter turns smooth shading into flat brush dabs, then soft broken
// edges, a one-sided warm rim, cool distance haze, and a teal-shadow / amber-highlight grade.
const fragPaint = `uniform sampler2D tDiffuse,tDepth;uniform vec2 uRes,uFade,uNearFade;uniform float uNear,uFar,uPx,uLine,uAlpha,uStrength,uBrush;varying vec2 vUv;
float Z(vec2 uv){float d=texture2D(tDepth,uv).x;return uNear*uFar/(uFar-d*(uFar-uNear));}
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
vec4 T(vec2 uv){vec4 t=texture2D(tDiffuse,uv);return uAlpha>.5?vec4(t.rgb/max(t.a,.001),t.a):vec4(t.rgb,1.);}
void main(){vec4 t0=texture2D(tDiffuse,vUv);float A=uAlpha>.5?t0.a:1.;
 vec2 st=uPx*uBrush*uStrength/uRes;vec3 m0=vec3(0.),m1=m0,m2=m0,m3=m0,s0=m0,s1=m0,s2=m0,s3=m0;
 for(int j=0;j<3;j++)for(int i=0;i<3;i++){vec2 o=vec2(float(i),float(j))*st;
  vec3 a=T(vUv+vec2(-o.x,-o.y)).rgb;m0+=a;s0+=a*a; a=T(vUv+vec2(o.x,-o.y)).rgb;m1+=a;s1+=a*a;
  a=T(vUv+o).rgb;m2+=a;s2+=a*a; a=T(vUv+vec2(-o.x,o.y)).rgb;m3+=a;s3+=a*a;}
 m0/=9.;m1/=9.;m2/=9.;m3/=9.;
 float v0=dot(s0/9.-m0*m0,vec3(1.)),v1=dot(s1/9.-m1*m1,vec3(1.)),v2=dot(s2/9.-m2*m2,vec3(1.)),v3=dot(s3/9.-m3*m3,vec3(1.));
 vec3 c=m0;float v=v0;if(v1<v){v=v1;c=m1;}if(v2<v){v=v2;c=m2;}if(v3<v){c=m3;}
 vec2 px=uPx*uLine*1.4/uRes;float z=Z(vUv),zl=Z(vUv-vec2(px.x,0.)),zr=Z(vUv+vec2(px.x,0.)),zd=Z(vUv-vec2(0.,px.y)),zu=Z(vUv+vec2(0.,px.y));
 float zm=min(z,min(min(zl,zr),min(zu,zd))),far=1.-smoothstep(uFade.x,uFade.y,zm),nearOk=smoothstep(uNearFade.x,uNearFade.y+.001,z);
 vec2 sp=vUv*uRes/uPx;
 float sil=max(max(z-zl,z-zr),max(z-zu,z-zd))/z,edge=smoothstep(.02,.07,sil)*far*nearOk*(.45+.55*vn(sp*.07));
 float rim=smoothstep(.015,.06,max(zl-z,zu-z)/z)*far*nearOk;
 float L=dot(c,vec3(.299,.587,.114));
 c=mix(vec3(L),c,1.18);
 c*=mix(vec3(.82,.95,1.12),vec3(1.1,.99,.86),smoothstep(.12,.8,L));
 c=clamp(c,0.,1.);c=mix(c,c*c*(3.-2.*c),.3);
 c+=vec3(1.,.72,.42)*.16*rim*(.4+L);
 float hz=smoothstep(uFade.x*.08,uFade.y*.9,z)*(1.-step(.9999,texture2D(tDepth,vUv).x));
 c=mix(c,c*.55+vec3(.1,.15,.24),.38*hz);
 mat2 R=mat2(.82,-.57,.57,.82);vec2 bp=R*sp;
 float g=vn(bp*vec2(.55,.05))*.6+vn(bp*vec2(.16,.03))*.4;
 c*=1.+.07*(g-.5);
 float k=edge*.45*uStrength;
 gl_FragColor=vec4(vec3(.07,.06,.11)*k+c*A*(1.-k),k+A*(1.-k));}`;

// fade: the distances (scene units) over which lines fade out; near: lines fade in from here (keeps grass clean); alpha: keep a transparent canvas transparent
export function addInk(composer, camera, opts = {}) {
  if (!INK || opts === false) return null; const { fade = [500, 2600], near = [0, 0], line = 1.1, alpha = false } = opts;
  for (const rt of [composer.renderTarget1, composer.renderTarget2]) rt.depthTexture = new THREE.DepthTexture(4, 4);
  const grab = new Pass(); grab.needsSwap = false; let depth = null; grab.render = (r, w, read) => { depth = read.depthTexture; };
  const out = composer.passes.findIndex((p) => p instanceof OutputPass);
  if (out < 0) composer.addPass(grab); else composer.insertPass(grab, out);
  const mat = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uFade: { value: new THREE.Vector2(...fade) }, uNearFade: { value: new THREE.Vector2(...near) }, uNear: { value: 1 }, uFar: { value: 2 }, uPx: { value: 1 }, uLine: { value: line }, uAlpha: { value: alpha ? 1 : 0 }, uStrength: { value: 1 }, uBrush: { value: 1.6 } },
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: LOOK === 'paint' ? fragPaint : frag, depthTest: false, depthWrite: false, transparent: alpha,
  });
  const quad = new FullScreenQuad(mat), pass = new Pass(), U = mat.uniforms;
  pass.render = (r, w, read) => { U.tDiffuse.value = read.texture; U.tDepth.value = depth; U.uRes.value.set(read.width, read.height); U.uPx.value = r.getPixelRatio(); U.uNear.value = camera.near; U.uFar.value = camera.far; r.setRenderTarget(pass.renderToScreen ? null : w); if (alpha) r.clear(); quad.render(r); };
  composer.addPass(pass); pass.uniforms = U; // uniforms.uStrength: 0..1, how strongly lines draw
  return pass;
}
