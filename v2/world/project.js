// Camera projection, the way painted 3D animation is made: a painting made over a render from one fixed camera (the projector)
// is cast back onto the scene's own geometry from that camera, so the scene keeps real depth, occlusion and a little parallax.
//  - Each mesh keeps the paint at its rest pose: the projection uses the matrix it had when painted, so a lamp that swings or a
//    cup that hops carries its own paint with it instead of sliding through the picture.
//  - Surfaces the projector could not see (the wall behind the table, from a camera a little to the side) take a second,
//    clean painting (`clean`: the same view with the furniture painted out) instead of a smeared copy of whatever hid them.
//  - Past the painting's edge it mirrors, so the brushwork carries on instead of smearing.
//  - Everything is unlit: the light is in the painting.
import * as THREE from 'three';

export function makeProjector({ pos, at, fov, aspect, near = .1, far = 120 }) {
  const cam = new THREE.PerspectiveCamera(fov, aspect, near, far); cam.position.set(...pos); cam.lookAt(...at); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  const VP = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  const depthRT = new THREE.WebGLRenderTarget(2048, Math.round(2048 / aspect), { depthTexture: new THREE.DepthTexture(2048, Math.round(2048 / aspect), THREE.FloatType) });
  const shared = { uVP: { value: VP }, uDepth: { value: depthRT.depthTexture }, uNear: { value: near }, uFar: { value: far }, uHasDepth: { value: 0 } };
  const loader = new THREE.TextureLoader(), load = (src) => new Promise((ok) => loader.load(src, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; ok(t); }, undefined, () => ok(null)));
  const vert = `uniform mat4 uVP,uRest;varying vec4 vP;void main(){vP=uVP*uRest*vec4(position,1.);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
  const frag = `uniform sampler2D uPaint,uClean,uDepth;uniform float uNear,uFar,uHasDepth,uUseDepth,uBias,uOpacity;varying vec4 vP;
    float lin(float d){return uNear*uFar/(uFar-d*(uFar-uNear));}
    void main(){vec3 p=vP.xyz/vP.w;vec2 uv=p.xy*.5+.5;vec4 c=texture2D(uPaint,uv);
      if(uHasDepth*uUseDepth>.5&&uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.){float seen=lin(texture2D(uDepth,uv).x),me=lin(p.z*.5+.5);if(me>seen*(1.+uBias)+.01)c=texture2D(uClean,uv);}
      gl_FragColor=vec4(c.rgb,uOpacity);}`;
  const mats = [];
  return {
    cam, VP,
    /** a material for `mesh` that shows the painting where the projector saw it; call when the mesh is at its rest pose */
    material(mesh, paint, clean = paint, { bias = .015, opacity = 1, depth = true } = {}) {
      mesh.updateWorldMatrix(true, false);
      const m = new THREE.ShaderMaterial({ uniforms: { ...shared, uPaint: { value: paint }, uClean: { value: clean }, uRest: { value: mesh.matrixWorld.clone() }, uBias: { value: bias }, uOpacity: { value: opacity }, uUseDepth: { value: depth ? 1 : 0 } }, vertexShader: vert, fragmentShader: frag, side: THREE.DoubleSide, fog: false, transparent: opacity < 1 });
      mats.push(m); return m;
    },
    /** what the projector sees, as depth, so hidden surfaces can take the clean painting */
    depth(renderer, scenes, skip = []) {
      const was = skip.map((o) => o.visible); skip.forEach((o) => { o.visible = false; });
      const rt = renderer.getRenderTarget(), ac = renderer.autoClear, dm = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); renderer.setRenderTarget(depthRT); renderer.clear(); renderer.autoClear = false;
      for (const scene of [scenes].flat()) { const bg = scene.background, ov = scene.overrideMaterial; scene.background = null; scene.overrideMaterial = dm; renderer.render(scene, cam); scene.overrideMaterial = ov; scene.background = bg; }
      renderer.autoClear = ac; renderer.setRenderTarget(rt); skip.forEach((o, i) => { o.visible = was[i]; }); shared.uHasDepth.value = 1;
    },
    load,
  };
}

/** a flat card at `depth` metres in front of the projector that shows a painting exactly as the projector framed it
    (a character, or the far view) */
//  rect: [x, y, w, h] of the projector's frame it covers (0-1, y from the top), for a painting of only part of the frame.
//  pivot: [x, y] within the rect (0-1, y from the top) that the card scales and moves around, e.g. where a figure sits.
export function projectorCard(P, tex, depth, { opacity = 1, order = 0, rect = [0, 0, 1, 1], pivot = [.5, .5], overlay = false, segs = 1 } = {}) {
  const H = 2 * depth * Math.tan(P.cam.fov * Math.PI / 360), W = H * P.cam.aspect, [x, y, rw, rh] = rect, w = rw * W, h = rh * H;
  const px = (x + pivot[0] * rw - .5) * W, py = (.5 - y - pivot[1] * rh) * H, cx = (x + rw / 2 - .5) * W, cy = (.5 - y - rh / 2) * H;
  const g = new THREE.PlaneGeometry(w, h, 1, segs).translate(cx - px, cy - py, 0);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity, depthWrite: false, depthTest: !overlay, toneMapped: false, fog: false }));
  m.position.copy(P.cam.position).add(new THREE.Vector3(px, py, -depth).applyQuaternion(P.cam.quaternion)); m.quaternion.copy(P.cam.quaternion); m.renderOrder = order;
  m.userData.home = m.position.clone(); return m;
}
