// The living library (essays.html?look=real&play=1): first person by default, things you can use, a reader that
// remembers. library.js still owns the room, movement, collisions, stairs, chairs and the reader/owl characters;
// this layer adds a way of looking and doing, and calls back into it through ctx.
import { makeState } from './reading-state.js';
import { makeController } from './exploration-controller.js';
import { makeInteractions } from './interaction-manager.js';
import { makeSfx } from './sfx.js';
import { makeCams } from './library-camera.js';
import { makeEssays } from './essay-interactions.js';
import { makeUI } from './play-ui.js';
import { makeDiploma } from './desk-diploma.js';
import { makeGreens } from './desk-greens.js';
import { makeFireside } from './fireside-play.js';

const MOVE = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function initPlay(ctx) {
  if (!document.querySelector('link[data-play]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('./play.css', import.meta.url).href; l.dataset.play = ''; document.head.append(l); }
  const state = makeState(), sfx = makeSfx(ctx.snd), cams = makeCams(ctx), ui = makeUI(ctx, state);
  const ctrl = makeController(ctx, state, ui), ix = makeInteractions(ctx, ui), essays = makeEssays(ctx, { state, sfx, cams, ix, ui });
  const diploma = makeDiploma(ctx, { state, sfx, cams, ix, ui, essays }), greens = makeGreens(ctx, { state, sfx, cams, ix, ui, essays }), fire = makeFireside(ctx, { state, sfx, cams, ui, ctrl });
  const lastP = ctx.pos.clone();
  let env = null, dragT = 0, locT = 0, prevChar = ctx.FP ? 'first' : ctx.OWL ? 'owl' : 'reader';
  import('./environmental-effects.js').then(({ initEnv }) => { env = initEnv(ctx, { sfx, state, ix, ui }); window.__play.env = env; }).catch((e) => console.warn('effects did not load', e));
  ui.setBusy(() => essays.busy || greens.busy);

  // the first-person choice joins the reader and the owl in the character bar
  const bar = document.getElementById('characterBar');
  if (bar && !bar.querySelector('[data-character="first"]') && !bar.querySelector('#charTransform')) {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.character = 'first'; b.setAttribute('aria-pressed', String(!!ctx.FP)); b.setAttribute('aria-label', 'First person: just you, no character');
    b.innerHTML = '<svg viewBox="0 0 40 40" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" d="M4 20q16-15 32 0q-16 15-32 0Z"/><circle cx="20" cy="20" r="5.6" fill="currentColor"/></svg><span>You</span>';
    bar.querySelector('button')?.before(b); bar.hidden = false;
    for (const x of bar.querySelectorAll('[data-character]')) x.setAttribute('aria-pressed', String(x.dataset.character === prevChar));
  }
  const hint = document.getElementById('hint'); setTimeout(() => document.body.classList.add('play-moved'), 25000); /* the walking hint never outstays 25 s */
  const fpHint = () => { if (ctx.FP) hint.textContent = matchMedia('(pointer: coarse)').matches ? 'Left thumb to walk, drag to look. Tap a lit desk to use it.' : 'W A S D to walk, drag to look, E to use what’s in front of you. Hold Space to walk faster, V for Rowan.'; };
  fpHint(); ctrl.showStick();

  // returning visitors start where they last stood (if it is still a safe place to stand)
  const loc = state.loc;
  if (false && loc && state.seen('intro') && !location.hash) { /* 2026-12-27: every visit starts at the front desk */
    if (!loc.lvl && (ctx.lit || []).some((o) => Math.hypot(o.x + o.s * .2 - loc.x, o.z - loc.z) < 1.6)) { const bx = loc.x + Math.sin(loc.yaw) * 1.3, bz = loc.z + Math.cos(loc.yaw) * 1.3; if (ctx.free(bx, bz)) { loc.x = bx; loc.z = bz; } } /* saved right at a desk: come back a step behind it, not nose to the lampshade */
    const ok = loc.lvl ? ctx.freeU(loc.x, loc.z) : ctx.free(loc.x, loc.z);
    if (ok && window.__lib) window.__lib.set(loc.x, loc.z, loc.yaw, 0, loc.lvl || 0);
  }

  const leverDesk = ctx.lit.find((o) => o.essay.slug === 'force-multiplier');
  ui.bind({
    list: () => document.getElementById('listBtn').click(),
    resume: () => { const r = state.resume, e = r && ctx.ESSAYS.find((x) => x.slug === r.slug); if (e) ctx.openEssay(e); },
    lock: () => ctrl.lock(),
    readOnly: () => { document.body.classList.add('play-readonly'); const l = ctx.list; document.getElementById('listBtn').click(); l.addEventListener('close', () => document.body.classList.remove('play-readonly'), { once: true }); },
    reset: () => { state.reset(); essays.refresh(); greens.refresh(); ui.refreshContinue(); },
    nudge: (d) => essays.nudge(d), push: (on) => essays.push(on),
    leverRead: () => { essays.stopLever(); if (leverDesk) setTimeout(() => essays.readAt(leverDesk), 50); },
    leverDone: () => essays.stopLever(),
    primary: () => ix.primary(),
  });

  const P = {
    ctx, state, essays, ix, ctrl, cams, sfx, ui,
    busy: () => essays.busy || greens.busy, diploma, greens, fire,
    input: (dt, talk) => ctrl.input(dt, talk || essays.busy || greens.busy || ui.blocked()),
    speed: (m) => ctrl.speed(m),
    drag(dx, dy) { if (essays.busy || greens.busy) return; dragT = .6; if (Math.abs(dx) + Math.abs(dy) > 40) ui.moved(); ctrl.drag(dx, dy); },
    tap(x, y) { if (essays.busy || greens.busy) return true; if (ui.blocked()) return false; ui.hideIntro(); return ix.tap(x, y); },
    key(e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return false;
      if (ctx.reader.open || ctx.list.open || ui.helpOpen) return false; // the dialogs keep their own keys (Esc closes)
      const c = e.code, onBtn = !!e.target.closest?.('button,a,input,select,textarea');
      if (essays.mode === 'lever') { // the lever's own keys; nothing walks while you work it
        if (c === 'KeyA' || c === 'ArrowLeft') { e.preventDefault(); if (!e.repeat) essays.nudge(-1); return true; }
        if (c === 'KeyD' || c === 'ArrowRight') { e.preventDefault(); if (!e.repeat) essays.nudge(1); return true; }
        if (c === 'Space') { e.preventDefault(); if (!e.repeat) essays.push(true); return true; } // Space always pushes, whichever button has focus
        if (c === 'Escape' || c === 'KeyE' || c === 'KeyQ') { e.preventDefault(); essays.stopLever(); return true; }
        return onBtn ? false : MOVE.has(c) || c.startsWith('Shift') || c === 'Space';
      }
      if (essays.busy || greens.busy) { if (c === 'Escape') { if (!essays.cancel()) greens.cancel(); } return true; }
      if (c === 'Escape') { if (ctrl.locked) return false; if (ctx.path) { ctx.cancel(); return true; } if (ctx.sit) { ctx.standUp(); return true; } return false; }
      if (c === 'Slash' && e.shiftKey) { document.querySelector('.play-help-btn').click(); return true; }
      if (ctx.FP) ctrl.key(e, true);
      if (MOVE.has(c)) { if (ctx.path) ctx.cancel(); ui.moved(); return false; }
      if ((c === 'KeyE' || c === 'KeyF' || c === 'KeyR' || (c === 'Enter' && !onBtn)) && !e.repeat) { if (ix.key(c)) { e.preventDefault(); return true; } }
      return false;
    },
    keyUp(e) { ctrl.key(e, false); if (essays.mode === 'lever' && e.code === 'Space') { e.preventDefault(); essays.push(false); return true; } return false; },
    camera(dt, t) {
      dragT = Math.max(0, dragT - dt);
      if (ctx.FP) { // moving on its own (a tapped path, a stair): the view turns gently toward where you're going, unless you're looking around
        const p = ctx.pos, mx = p.x - lastP.x, mz = p.z - lastP.z, sp = Math.hypot(mx, mz) / Math.max(dt, 1e-3); lastP.copy(p);
        if ((ctx.path || ctx.stair) && sp > .25 && sp < 8 && !dragT && !essays.busy && !greens.busy) ctx.yaw += angle(Math.atan2(-mx, -mz) - ctx.yaw) * Math.min(1, dt * (ctx.stair ? 4 : 2.2));
        if (ctx.stair && !dragT) ctrl.pitch += ((ctx.stair.dir > 0 ? .12 : -.22) - ctrl.pitch) * Math.min(1, dt * 2); // look up the flight going up, down it coming down
        ctrl.place(dt, t);
      }
      fire.frame(dt, t); cams.apply(dt); ix.frame(dt); essays.frame(dt, t); greens.frame(dt, t); if (env) env.frame(dt, t);
      if ((locT += dt) > 2 && !ctx.stair && !ctx.sit && !ctx.path) { locT = 0; const p = ctx.pos; if (!ctx.OWL || p.y < .1 || ctx.lvl) state.setLoc({ x: +p.x.toFixed(2), z: +p.z.toFixed(2), lvl: ctx.lvl || 0, yaw: +ctx.yaw.toFixed(3) }); }
    },
    switched(next) {
      if (prevChar === 'first' && next !== 'first') ctrl.unlock();
      prevChar = next; ctrl.showStick(); fpHint(); if (next === 'first') ctrl.pitch = 0;
      for (const x of bar.querySelectorAll('[data-character]')) x.setAttribute('aria-pressed', String(x.dataset.character === next));
    },
    get debug() { return { char: prevChar, focus: ix.focus?.id || null, hover: ix.hover?.id || null, mode: essays.mode, lever: essays.leverState, pitch: +ctrl.pitch.toFixed(3), yaw: +ctx.yaw.toFixed(3), pos: ctx.pos.toArray().map((n) => +n.toFixed(2)), cam: cams.active, locked: ctrl.locked }; },
  };
  return P;
}
