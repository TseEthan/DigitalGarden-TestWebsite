// Loader for AI-generated GLB props: strips baked lighting so they sit in our scene and under the ink pass in ink.js.
// loadGen(url, {scale, tint:'#hex', rough, instances:[{p,r,s}], shadow}) -> Promise<THREE.Group>
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const draco = new DRACOLoader().setDecoderPath(new URL('./vendor/three/addons/libs/draco/gltf/', import.meta.url).href);
const loader = new GLTFLoader().setDRACOLoader(draco);

export function loadGen(url, { scale = 1, tint = null, rough = .9, instances = null, shadow = false } = {}) {
  return new Promise((ok, no) => loader.load(url, (gl) => {
    const mats = new Map(), out = new THREE.Group(), parts = new Map();
    const flat = (src) => {  // matte, base colour only: no normal, metal or emissive maps
      if (!mats.has(src)) {
        const m = new THREE.MeshStandardMaterial({ map: src.map || null, roughness: rough, metalness: 0 });
        if (m.map) m.map.colorSpace = THREE.SRGBColorSpace; else m.color.copy(src.color || new THREE.Color('#d8cdb8'));
        if (tint) m.color.set(tint);
        mats.set(src, m);
      }
      return mats.get(src);
    };
    gl.scene.updateMatrixWorld(true);
    gl.scene.traverse((m) => {
      if (!m.isMesh) return;
      m.material = flat(m.material); m.castShadow = m.receiveShadow = shadow;
      if (!instances) return;
      const g = m.geometry.clone().applyMatrix4(m.matrixWorld).scale(scale, scale, scale);
      if (!parts.has(m.material)) parts.set(m.material, []); parts.get(m.material).push(g);
    });
    if (!instances) { gl.scene.scale.multiplyScalar(scale); out.add(gl.scene); return ok(out); }
    for (const [mat, gs] of parts) {  // one merged geometry per material, one InstancedMesh each
      const keep = Object.keys(gs[0].attributes).filter((k) => gs.every((g) => g.attributes[k]));
      const same = gs.every((g) => !!g.index === !!gs[0].index);
      for (const g of gs) { for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k); }
      const geo = mergeGeometries(same ? gs : gs.map((g) => g.index ? g.toNonIndexed() : g));
      const im = new THREE.InstancedMesh(geo, mat, instances.length), d = new THREE.Object3D();
      instances.forEach((t, i) => { d.position.set(...t.p); d.rotation.set(...(t.r || [0, 0, 0])); d.scale.setScalar(t.s ?? 1); d.updateMatrix(); im.setMatrixAt(i, d.matrix); });
      im.castShadow = im.receiveShadow = shadow; out.add(im);
    }
    ok(out);
  }, undefined, no));
}
