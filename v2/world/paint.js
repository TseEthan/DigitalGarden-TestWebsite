// Painted art (from Higgsfield) for the 3D pages, by slot. PAINT is empty until art arrives, and every page looks exactly as it
// does now while a slot is empty. To use a painting: put the image in ./paint/ and add its slot here, e.g.
//   'obs:copper': { src: 'paint/obs-copper.jpg', repeat: .35 },  // a Blender model's material: '<model>:<material name>'
//   'home:sky':   { src: 'paint/la-dusk.jpg', amt: .85 },         // a sky or surface drawn in code
// Skies and code-drawn surfaces use the painting's variation, not its raw colour: each pixel is divided by the image's average,
// so clouds and brushwork come through while the page keeps its own palette and its scroll-driven colour changes.
import * as THREE from 'three';

// New paintings only show with ?look=gen or ?look=paint until the user approves them (PLAN.md rule).
const TRY = typeof location !== 'undefined' && /look=(gen|paint)/.test(location.search);
export const PAINT = !TRY ? {} : {
  'home:sky': { src: 'paint/test-la-sky.jpg', amt: .9 },   // TEST: the set-A LA sky, free, to judge the look before spending credits
  'home:backdrop': { src: 'paint/test-la-backdrop.jpg' },  // TEST: the set-A LA frame, observatory painted out, as the opening view
  // Blender models (UV-mapped, 1 UV unit = 1 model unit; `repeat` sets how many model units one tile covers, inverted)
  //   'obs:wall' 'obs:trim' 'obs:copper' 'obs:dark'   observatory (Home)
  //   'orch:wood' 'orch:pale' 'orch:dark'         orchestra (Systems): 'wood' is each instrument's main colour (brass on the brass), so give it keepTint: true
  //                                               to keep each instrument's own colour under the painting; the violin family keeps its own grain
  //   'cafe:marble' 'cafe:brass' 'cafe:iron' 'cafe:wood' 'cafe:cane' ...   cafe props (Contact)
  //   'horus:leather' 'horus:chrome' ...          HORUS's collar and implants (never his face)
  // Skies:      'home:sky' (LA dusk)  'home:nightSky' (New York)  'intro:sky' (Introspection and the four pages that share it)
  // Surfaces:   'nyc:walls' (New York facades, under the window lights)  'intro:land' (the hills, not the grass)
  // Backdrops:  'contact:view' (sky, skyline and bridge outside the cafe window)  'horus:backdrop' (behind HORUS)
};

const loader = new THREE.TextureLoader(), cache = new Map(), base = new URL('./', import.meta.url);
export function paintTex(key) {
  const e = PAINT[key]; if (!e) return null;
  if (!cache.has(key)) cache.set(key, new Promise((ok) => loader.load(new URL(e.src, base).href, (t) => {
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    // the image's average colour, for the variation-only blend
    const c = document.createElement('canvas'); c.width = c.height = 8; const x = c.getContext('2d'); x.drawImage(t.image, 0, 0, 8, 8);
    const d = x.getImageData(0, 0, 8, 8).data, m = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) m[k] += Math.pow(d[i + k] / 255, 2.2) / 64;
    t.userData.mean = new THREE.Vector3(...m.map((v) => Math.max(v, .02))); ok(t);
  }, undefined, () => ok(null))));
  return cache.get(key);
}

// One of a page's own materials, for slot '<ns>:<name>'. The pages swap a model's materials for their own by name, so this is the usual way in.
export function paintMat(m, key) { const e = PAINT[key]; if (!e || !m) return; paintTex(key).then((t) => { if (!t) return; const tt = t.clone(); tt.repeat.setScalar(e.repeat ?? 1); m.map = tt; if (!e.keepTint) m.color?.set('#ffffff'); m.needsUpdate = true; }); }
export const paintMats = (MAT, ns) => { for (const [n, m] of Object.entries(MAT)) paintMat(m, `${ns}:${n}`); };
// A Blender model: every mesh named <kind>_<material> whose '<ns>:<material>' slot is filled gets the painting as its map.
export function paintModel(root, ns) {
  root.traverse((o) => {
    if (!o.isMesh) return; const mat = o.name.split('_').slice(1).join('_').replace(/\.\d+$/, ''), key = `${ns}:${mat}`, e = PAINT[key]; if (!e) return;
    paintTex(key).then((t) => { if (!t) return; for (const m of [o.material].flat()) { const tt = t.clone(); tt.repeat.setScalar(e.repeat ?? 1); m.map = tt; if (!e.keepTint) m.color?.set('#ffffff'); m.needsUpdate = true; } });
  });
}

// Code-drawn skies and surfaces: uniforms for one slot, and the GLSL that blends it in. With the slot empty, amt stays 0.
const blank = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); blank.needsUpdate = true;
export function paintUniforms(n, key) {
  const u = { [n]: { value: blank }, [n + 'Amt']: { value: 0 }, [n + 'Mean']: { value: new THREE.Vector3(.5, .5, .5) } };
  paintTex(key)?.then((t) => { if (!t) return; u[n].value = t; u[n + 'Mean'].value.copy(t.userData.mean); u[n + 'Amt'].value = PAINT[key].amt ?? .85; });
  return u;
}
// sky: looked up by direction (an equirectangular painting, horizon across the middle)
export const skyGLSL = (n) => `uniform sampler2D ${n};uniform float ${n}Amt;uniform vec3 ${n}Mean;
vec3 ${n}Sky(vec3 c,vec3 d){if(${n}Amt<=0.)return c;vec2 uv=vec2(atan(d.x,-d.z)/6.2832+.5,asin(clamp(d.y,-1.,1.))/3.1416+.5);
  vec3 p=texture2D(${n},uv).rgb;return c*mix(vec3(1.),p/${n}Mean,${n}Amt);}`;
// surface: looked up by a coordinate the shader supplies (already scaled to tiles), the painting tiling across it
export const surfGLSL = (n) => `uniform sampler2D ${n};uniform float ${n}Amt;uniform vec3 ${n}Mean;
vec3 ${n}At(vec3 c,vec2 uv){if(${n}Amt<=0.)return c;vec3 p=texture2D(${n},uv).rgb;return c*mix(vec3(1.),p/${n}Mean,${n}Amt);}`;

// a painted backdrop as a CSS background on an element (HORUS); returns false while the slot is empty
export function paintBackdrop(el, key) { const e = PAINT[key]; if (!e) return false; el.style.background = `center / cover no-repeat url(${new URL(e.src, base).href})`; return true; }
