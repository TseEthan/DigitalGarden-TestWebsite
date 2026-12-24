// One way to use things in the room. Each interactable says what it is, where, how close you must be, what you can do
// with it and how it answers. The manager picks at most one in focus (what you look at in first person, what you're
// beside as the reader or owl, what's under the pointer), lights it a little and shows one small prompt.
//
// item = { id, objects: [Object3D], at: Vector3, dist, level: 0|1, actions: [{ key: 'KeyE'|'KeyF'|'Enter', label, run }],
//          enabled?: () => bool, glow?: [materials] }
export function makeInteractions(ctx, ui) {
  const { THREE, camera } = ctx, items = [], ray = new THREE.Raycaster(), v = new THREE.Vector3(), f = new THREE.Vector3(), ndc = new THREE.Vector2();
  let focus = null, hover = null, pointer = null, glowT = 0, hoverWas = false; const base = new Map(), room = document.getElementById('room');
  const touch = matchMedia('(pointer: coarse)').matches;

  // item.glow: the materials that light up when it is in focus (default: every emissive material it has; give a small
  // part, e.g. a bell or a nameplate, to keep the rest of the object's own look)
  function add(item) { item.dist ??= 2.2; item.level ??= 0; item.glow ??= collectGlow(item.objects); for (const m of item.glow) if (!base.has(m)) base.set(m, m.emissive.clone()); items.push(item); return item; }
  function collectGlow(objs) { const out = new Set(); for (const o of objs) o.traverse((c) => { const m = c.material; if (c.isMesh && m && !Array.isArray(m) && m.emissive) out.add(m); }); for (const m of out) if (!base.has(m)) base.set(m, m.emissive.clone()); return [...out]; }
  const usable = (it) => (!it.enabled || it.enabled()) && it.level === (ctx.lvl || 0) && !ctx.stair;

  // seen and not behind a wall: walk the floor plan from the eye to the object, ignoring the last stretch (the desk it sits on)
  function clear(from, to) {
    const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz), n = Math.ceil(Math.max(0, d - .95) / .12);
    const ok = ctx.lvl ? ctx.freeU : ctx.free;
    for (let i = 1; i <= n; i++) { const k = i * .12 / d; if (!ok(from.x + dx * k, from.z + dz * k, 0)) return false; } return true;
  }

  function pick() {
    const fp = ctx.FP, eye = camera.position;
    if (ctx.sit || ctx.OWL && ctx.pos.y > (ctx.lvl ? ctx.GLY + 2.4 : 2.6)) return null;
    let best = null, bd = Infinity;
    if (fp) { // what's straight ahead: a hit on the object, or its centre within a few degrees of the middle of the view
      camera.getWorldDirection(f); ray.set(eye, f); ray.far = 4;
      // score: a direct hit wins; otherwise the item whose centre is closest to the middle of the view (within ~13°)
      for (const it of items) { if (!usable(it)) continue; v.copy(it.at).sub(eye); const dd = v.length(); if (dd > it.dist + .6) continue;
        const h = ray.intersectObjects(it.objects, true)[0], ang = Math.acos(Math.min(1, v.dot(f) / dd)), score = h && h.distance < it.dist + .6 ? -1 + h.distance * .01 : ang < .23 ? ang : Infinity;
        if (score < bd) { best = it; bd = score; } }
      if (best && Math.hypot(best.at.x - eye.x, best.at.z - eye.z) > 1.7 && !clear(eye, best.at)) best = null; // close by, nothing tall can stand between (chairs are low)
    } else { // beside you: the nearest thing you could reach, on your side of the camera
      for (const it of items) { if (!usable(it)) continue; const d = Math.hypot(it.at.x - ctx.pos.x, it.at.z - ctx.pos.z); if (d < it.dist * .85 && d < bd && (d < 1.7 || clear(ctx.pos, it.at))) { best = it; bd = d; } }
    }
    return best;
  }

  function pointAt(x, y) { // what the pointer is over, if close enough to use from where you stand
    ndc.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2); ray.setFromCamera(ndc, camera); ray.far = 30;
    let best = null, bd = Infinity; for (const it of items) { if (!usable(it)) continue; const h = ray.intersectObjects(it.objects, true)[0]; if (h && h.distance < bd) { best = it; bd = h.distance; } }
    return best;
  }
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') pointer = [e.clientX, e.clientY]; });

  function frame(dt) {
    const prev = focus; focus = ui.blocked() ? null : pick();
    hover = !touch && pointer && !ctx.FP && !ui.blocked() ? pointAt(...pointer) : null;
    const shown = focus || hover;
    glowT += dt;
    for (const it of items) { const on = it === shown, k = on ? .5 + .5 * Math.sin(glowT * 2.4) : 0; for (const m of it.glow) { const b = base.get(m); m.emissive.copy(b).lerp(GLOW, on ? .1 + .08 * k : 0); } }
    if (shown !== prev || shown) ui.prompt(shown, shown && reach(shown));
    if (!!hover !== hoverWas) { hoverWas = !!hover; room.classList.toggle('can-use', hoverWas); }
  }
  const GLOW = new THREE.Color('#ffcf8a');
  const reach = (it) => it === focus; // in reach (else only pointed at from afar: clicking walks there first)

  function run(it, keyName) { const a = it.actions.find((x) => x.key === keyName) || (keyName === 'primary' ? it.actions[0] : null); if (!a) return false; a.run(it); return true; }

  return {
    add, frame, get focus() { return focus; }, get hover() { return hover; },
    // keys: E (R as the owl, whose E rises), F to look closer, Enter for the first action
    key(code) { const it = focus; if (!it) return false; const k = ctx.OWL && code === 'KeyR' ? 'KeyE' : code; if (ctx.OWL && code === 'KeyE') return false; return run(it, k === 'Enter' ? 'primary' : k); },
    primary() { const it = focus || hover; return it ? run(it, 'primary') : false; },
    // a tap or click on a thing: use it if it's in reach, otherwise go to it
    tap(x, y) { const it = pointAt(x, y); if (!it) return false; const from = ctx.FP ? camera.position : ctx.pos;
      const near = it.at.distanceTo(from) < it.dist + .5 && usable(it) && (Math.hypot(it.at.x - from.x, it.at.z - from.z) < 1.7 || clear(from, it.at)); // no using things through a wall or a rail
      if (it === focus || near) return run(it, 'primary'); if (it.approach) { it.approach(); return true; } return false; },
  };
}
