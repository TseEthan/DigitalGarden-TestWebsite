// What every 3D page shares: the renderer, a gentle glow, sizing, and one steady clock.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { addInk } from './ink.js';
export const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const mixer = (seed) => () => { seed = seed * 16807 % 2147483647; return seed / 2147483647; };
export const tex = (w, h, draw, repeat) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
export const soft = () => tex(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); for (let i = 1; i <= 10; i++) { const r = i / 10; g.addColorStop(r, `rgba(255,255,255,${(Math.pow(1 - r, 2) * Math.exp(-r * 1.2)).toFixed(3)})`); } x.fillStyle = g; x.fillRect(0, 0, 64, 64); });

// Things that never move are welded into a few big pieces (colour kept per corner), so the graphics card gets far fewer jobs.
export function weld(scene) {
  const sets = new Map(), gone = []; scene.updateMatrixWorld(true);
  for (const o of scene.children) { const m = o.material; if (!o.isMesh || o.isInstancedMesh || o.userData.moves || Array.isArray(m) || !(m.isMeshLambertMaterial || m.isMeshStandardMaterial) || m.map || m.transparent || m.side !== THREE.FrontSide || m.emissive.getHex() && m.emissiveIntensity) continue;
    const k = [m.type, o.castShadow, o.receiveShadow, m.fog, m.roughness, m.metalness].join(), g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld), n = g.attributes.position.count, c = new Float32Array(n * 3); for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal') g.deleteAttribute(a); for (let i = 0; i < n; i++) m.color.toArray(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); if (!sets.has(k)) sets.set(k, { o, g: [] }); sets.get(k).g.push(g); gone.push(o); }
  for (const o of gone) scene.remove(o); for (const { o, g } of sets.values()) { const m = o.material.clone(); m.color.set('#fff'); m.vertexColors = true; const w = new THREE.Mesh(mergeGeometries(g), m); w.castShadow = o.castShadow; w.receiveShadow = o.receiveShadow; scene.add(w); }
}

// `scenes` are drawn back to front: later ones sit in front of everything in earlier ones
export function makeStage(canvas, scenes, camera, { sharp = 1.75, exposure = 1, glow = [.25, .6, 1], fit, tick, ink }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = exposure; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
  scenes.forEach((s, i) => { const p = new RenderPass(s, camera); if (i) { p.clear = false; p.clearDepth = true; } composer.addPass(p); });
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), ...glow); composer.addPass(bloom); composer.addPass(new OutputPass()); addInk(composer, camera, ink);
  bloom.materialHighPassFilter.fragmentShader = bloom.materialHighPassFilter.fragmentShader.replace('texture2D( tDiffuse, vUv );', 'texture2D( tDiffuse, vUv );if(!(dot(texel.xyz,vec3(1.))<9999.))texel=vec4(0.,0.,0.,1.);'); // one invalid pixel must never spread through the glow
  const size = () => { const w = innerWidth, h = innerHeight, d = Math.min(devicePixelRatio, w < 700 ? Math.min(1.5, sharp) : sharp); renderer.setPixelRatio(d); renderer.setSize(w, h, false); composer.setPixelRatio(d); composer.setSize(w, h); bloom.setSize(w * d / 2, h * d / 2); camera.aspect = w / h; fit(w, h); camera.updateProjectionMatrix(); };
  addEventListener('resize', size); size(); let last = 0, first = true;
  let n = 0, sum = 0, drops = 0; // if the computer is struggling, draw a little softer rather than stutter
  const frame = (now) => { requestAnimationFrame(frame); const gap = now - (last || now), dt = Math.min(.05, gap / 1000); last = now; if (gap > 0 && gap < 200 && drops < 3 && ++n > 45) { sum += gap; if (n === 165) { if (sum / 120 > 25) { sharp = Math.min(sharp, devicePixelRatio) * .82; drops++; size(); } else drops = 3; n = sum = 0; } } tick(dt, now / 1000); composer.render(); if (first) { first = false; document.documentElement.classList.add('lit'); } };
  requestAnimationFrame(frame); return { renderer, composer, bloom, size };
}
