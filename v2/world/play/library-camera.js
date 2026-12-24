// Close-ups: ease the camera from wherever it is (first person, the reader's follow camera, the owl's) to a framed
// shot and back again. The base camera keeps running underneath, so letting go returns to a live view, not a frozen one.
export function makeCams(ctx) {
  const { THREE, camera, reduce } = ctx, ease = (x) => x * x * (3 - 2 * x);
  const bp = new THREE.Vector3(), bq = new THREE.Quaternion(), op = new THREE.Vector3(), oq = new THREE.Quaternion(), m = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0);
  let k = 0, dir = 0, dur = .9, on = false, done = null, fov0 = null, fovTo = null;
  function to(pos, target, d = .9, fov = null) { op.copy(pos); m.lookAt(pos, target, up); oq.setFromRotationMatrix(m); dur = reduce ? .001 : d; dir = 1; on = true; done = null; fovTo = fov; }
  function release(d = .8, then = null) { if (!on) { if (then) then(); return; } dur = reduce ? .001 : d; dir = -1; done = then; }
  function apply(dt) {
    if (!on) return; k = Math.min(1, Math.max(0, k + dir * dt / dur));
    if (fov0 == null) fov0 = camera.fov;
    bp.copy(camera.position); bq.copy(camera.quaternion); const e = ease(k);
    camera.position.lerpVectors(bp, op, e); camera.quaternion.slerpQuaternions(bq, oq, e);
    const f = fovTo ? fov0 + (fovTo - fov0) * e : fov0; if (Math.abs(camera.fov - f) > .01) { camera.fov = f; camera.updateProjectionMatrix(); }
    if (dir < 0 && k <= 0) { on = false; dir = 0; if (camera.fov !== fov0) { camera.fov = fov0; camera.updateProjectionMatrix(); } fov0 = null; const f2 = done; done = null; if (f2) f2(); }
  }
  return { to, release, apply, get active() { return on; }, get settled() { return on && dir > 0 && k >= 1; }, get k() { return k; } };
}
