// Loads the Contact page's files into the browser's cache while someone is reading another page, so Contact opens at once.
// Quiet on purpose: starts well after this page has finished, three small files at a time, never on a metered or slow connection.
const c = navigator.connection || {};
if (!c.saveData && c.type !== 'cellular' && !/2g|3g/.test(c.effectiveType || '') && !/contact/.test(location.pathname)) {
  const V = './vendor/three/', A = V + 'addons/', small = matchMedia('(max-width:640px),(max-aspect-ratio:1/1)').matches;
  const list = ['contact.html', 'cafe.css', small ? 'paint/cafe-still-tall.webp' : 'paint/cafe-still.webp', 'cafe.js', 'stage.js', 'ethan.js', 'street.js', 'paint.js', 'project.js', V + 'three.module.js', V + 'three.core.js',
    ...['geometries/RoundedBoxGeometry.js', 'loaders/GLTFLoader.js', 'loaders/DRACOLoader.js', 'postprocessing/EffectComposer.js', 'postprocessing/RenderPass.js', 'postprocessing/UnrealBloomPass.js', 'utils/BufferGeometryUtils.js', 'postprocessing/OutputPass.js', 'shaders/CopyShader.js', 'postprocessing/ShaderPass.js', 'postprocessing/MaskPass.js', 'postprocessing/Pass.js', 'shaders/OutputShader.js', 'shaders/LuminosityHighPassShader.js', 'utils/SkeletonUtils.js', 'libs/draco/gltf/draco_wasm_wrapper.js', 'libs/draco/gltf/draco_decoder.wasm'].map((n) => A + n),
    'models/cafe.glb', ...['cafe-room2', 'cafe-clean', 'cafe-view', 'cafe-lamp', 'cafe-cup', 'walkers', 'ferry', 'sail', 'me/type', 'me/type-low2'].map((n) => `paint/${n}.webp`), 'paint/me/tw.json',
    ...'base type2 blink glance wave1 wave2 sip laugh annoyed angry stop temper burst singed singed2 nervous eyeroll facepalm crossed loudtype'.split(' ').map((n) => `paint/me/${n}.webp`)];
  const next = async () => { while (list.length) { if (document.hidden) await new Promise((r) => document.addEventListener('visibilitychange', r, { once: true })); const u = list.shift(); try { await (await fetch(new URL(u, import.meta.url), { priority: 'low' })).arrayBuffer(); } catch { return; } } };
  const go = () => setTimeout(() => { next(); next(); next(); }, 5000);
  document.readyState === 'complete' ? go() : addEventListener('load', go, { once: true });
}
