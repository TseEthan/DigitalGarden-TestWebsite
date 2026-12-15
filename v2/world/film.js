// The painted film: the page's background is a sequence of set-A paintings and painted clips, played by scroll.
// A shot is either a still (one painting, held while its text is up) or a clip (a WebP frame sequence cut by blender/frames.py)
// that plays between two sections. Holds dissolve from the last frame of the clip before to the first frame of the clip after,
// so a hold never jumps even if a clip's end frame drifted a little from the painting.
// Frames are drawn on one canvas, cover-fitted, blended between neighbouring frames and eased, so trackpads, wheels and
// touch all feel like one continuous camera.
const $ = (s) => document.querySelector(s), cv = $('#film'), cx = cv.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FILM = window.FILM; // [{ clip: 'film/f1/', from: '#s1', to: '#s2' }, ...]: the clip plays while scrolling from the end of `from` to the top of `to`
// Each clip folder has meta.json from tools/film.py: n frames and a pacing table (pace[i] = scroll fraction at frame i),
// so the same amount of scrolling always moves the picture about the same visual distance.
const metas = await Promise.all(FILM.map((c) => fetch(`${c.clip}meta.json`).then((r) => r.json()).catch(() => ({ n: c.n }))));

// Loading, built for real connections: a normal scroll crosses ~5 film frames per screen-height, far more than a screen
// can show, so frames arrive coarse-to-fine. Every 8th frame (and each clip's ends) first and furthest ahead, then every
// 4th, 2nd, and finally every frame close to the viewer, always favouring the direction of travel and looking further
// ahead the faster the scroll. Files are kept as small compressed blobs; only frames near the viewer are decoded into
// bitmaps (decoded off the main thread), so memory stays small enough for phones however long the film gets.
// Phones get 960px frames, everything else 1280px (tools/tiers.py); the 1600px masters are never sent.
const TIER = Math.min(innerWidth, innerHeight * 16 / 9) < 700 ? '960/' : '1280/';
const clips = FILM.map((c, k) => { const m = metas[k], n = m.n; return { ...c, n, pace: m.pace, frames: new Array(n).fill(null), blobs: new Array(n).fill(null), asked: new Array(n).fill(false), dec: new Array(n).fill(false) }; });
// scroll fraction -> fractional frame index, through the pacing table
const toFrame = (c, f) => { const p = c.pace; if (!p) return f * (c.n - 1); let lo = 0, hi = p.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p[m] <= f) lo = m; else hi = m; } return lo + Math.min(1, Math.max(0, (f - p[lo]) / Math.max(1e-6, p[hi] - p[lo]))); };
const url = (c, i) => `${c.clip}${TIER}${String(i).padStart(3, '0')}.webp`;
const lvl = (c, i) => (i === 0 || i === c.n - 1 || i % 8 === 0) ? 8 : i % 4 === 0 ? 4 : i % 2 === 0 ? 2 : 1;
let here = { k: 0, x: 0 }, vel = 0, dir = 1; // vel: frames per second along the whole film
const offs = []; { let o = 0; for (const c of clips) { offs.push(o); o += c.n; } }
const gpos = () => offs[here.k] + here.x;
// how far a frame is from the viewer, in frames, counting frames behind the direction of travel three times over
const reach = (k, i) => { const d = offs[k] + i - gpos(); return d * dir >= 0 ? Math.abs(d) : Math.abs(d) * 3; };
// the coarsest level a screen can still show at this speed (a screen shows at most ~60 frames a second)
const stride = () => { const v = Math.abs(vel); return v > 260 ? 8 : v > 130 ? 4 : v > 60 ? 2 : 1; };
const nextFetch = () => {
  const s = stride(), v = Math.abs(vel), ahead = Math.min(900, 420 + v * 2.5), lim = { 8: ahead, 4: Math.min(400, 120 + v * 1.5), 2: Math.min(160, 50 + v), 1: Math.min(90, 30 + v * .5) }; // coarse frames reach far, so a flick lands on something
  let best = null, bc = Infinity; const g = gpos();
  clips.forEach((c, k) => { const lo = Math.max(0, Math.floor(g - ahead - offs[k])), hi = Math.min(c.n - 1, Math.ceil(g + ahead - offs[k]));
    for (let i = lo; i <= hi; i++) { if (c.asked[i]) continue; const L = lvl(c, i); if (L < s) continue; const r = reach(k, i); if (r > lim[L]) continue; const cost = r / L; if (cost < bc) { bc = cost; best = [c, k, i]; } } });
  return best;
};
const fetcher = async () => { for (;;) { const w = nextFetch(); if (!w) { await new Promise((r) => setTimeout(r, 80)); continue; } const [c, , i] = w; c.asked[i] = true;
  try { const r = await fetch(url(c, i)); if (!r.ok) throw 0; c.blobs[i] = await r.blob(); } catch { c.asked[i] = false; await new Promise((r) => setTimeout(r, 300)); } } };
// decode the frames the next moments can show: at speed only the coarse ones (a screen shows at most ~60 a second)
const MAXBMP = TIER === '960/' ? 48 : 64;
const nextDecode = () => { // coarse frames are decoded further ahead than fine ones, so a sudden scroll always has something
  const s = stride(), v = Math.abs(vel), rad = { 1: Math.min(60, 24 + v * .3), 2: Math.min(110, 40 + v * .5), 4: Math.min(200, 80 + v * .6), 8: Math.min(320, 160 + v * .8) };
  let best = null, bc = Infinity; const g = gpos();
  clips.forEach((c, k) => { const lo = Math.max(0, Math.floor(g - rad[8] - offs[k])), hi = Math.min(c.n - 1, Math.ceil(g + rad[8] - offs[k]));
    for (let i = lo; i <= hi; i++) { if (c.frames[i] || c.dec[i] || !c.blobs[i]) continue; const L = lvl(c, i); if (L < s) continue; const r = reach(k, i); if (r > rad[L]) continue; if (r / L < bc) { bc = r / L; best = [c, i]; } } });
  return best;
};
const decoder = async () => { for (;;) { const w = nextDecode(); if (!w) { await new Promise((r) => setTimeout(r, 16)); continue; } const [c, i] = w; c.dec[i] = true;
  try { c.frames[i] = await createImageBitmap(c.blobs[i]); } catch { c.blobs[i] = null; c.asked[i] = false; } c.dec[i] = false; trim(); } };
// keep the decoded frames nearest the viewer, and compressed files within reach
const pinned = new Set(); // the frames on screen right now are never released
const trim = () => { const have = []; clips.forEach((c, k) => { for (let i = 0; i < c.n; i++) if (c.frames[i] && !pinned.has(c.frames[i])) have.push([reach(k, i) / lvl(c, i), c, i]); });
  if (have.length > MAXBMP) { have.sort((a, b) => b[0] - a[0]); for (const [, c, i] of have.slice(0, have.length - MAXBMP)) { c.frames[i].close?.(); c.frames[i] = null; } } };
setInterval(() => clips.forEach((c, k) => { for (let i = 0; i < c.n; i++) if (c.blobs[i] && reach(k, i) > 900) { c.blobs[i] = null; c.asked[i] = false; } }), 1000);
for (let j = 0; j < 6; j++) fetcher();
for (let j = 0; j < 3; j++) decoder();

/* where we are, from the scroll position */
let marks = [];
const measure = () => {
  // a clip starts when its `from` section's end reaches the bottom of the screen, or right after the previous clip
  // (plus `blend` vh of dissolve); it ends at the top of its `to` section, or after `span` vh of scrolling
  const vh = innerHeight; let prev = 0;
  marks = clips.map((c) => {
    const f = c.from && $(c.from), a = f ? f.offsetTop + f.offsetHeight - vh : prev + (c.blend || 0) * vh / 100;
    const b = c.to ? $(c.to).offsetTop : a + c.span * vh / 100; prev = b; return [a, b];
  });
};
// returns { k, f } = clip index and fraction through it (f in 0..1), plus hold progress h for dissolves
const autoT = new Map(); // clip index -> when it started playing by itself
const where = () => {
  const y = scrollY, r = where0(y), c = clips[r.k], now = performance.now();
  clips.forEach((x, k) => { if (x.auto && (k > r.k || (k === r.k && r.hold >= 0))) autoT.delete(k); });
  if (c.auto && r.hold < 0) { if (!autoT.has(r.k)) autoT.set(r.k, now); return { k: r.k, f: still ? 1 : Math.min(1, (now - autoT.get(r.k)) / 1000 / c.auto), hold: -1 }; }
  return r;
};
const where0 = (y) => {
  for (let k = 0; k < marks.length; k++) {
    const [a, b] = marks[k];
    if (y < a) { const p0 = k ? marks[k - 1][1] : a, h = k ? Math.min(1, Math.max(0, (y - p0) / Math.max(1, a - p0))) : 1; return { k, f: 0, hold: k ? h : -1 }; }
    if (y <= b) return { k, f: (y - a) / Math.max(1, b - a), hold: -1 };
  }
  return { k: marks.length - 1, f: 1, hold: -1 };
};

let shown = null, px = 0, py = 0, tx = 0, ty = 0, hx = 0, hy = 0, last = performance.now();
addEventListener('pointermove', (e) => { tx = e.clientX / innerWidth - .5; ty = e.clientY / innerHeight - .5; }, { passive: true });
const size = () => { const r = Math.min(devicePixelRatio, 2); cv.width = Math.round(innerWidth * r); cv.height = Math.round(innerHeight * r); measure(); draw(true); };
addEventListener('resize', size);

// Where a clip's subject is, across the clip (`focus: [[at, x], ...]`, at = 0..1 through the clip, x = 0..1 across the
// frame). Only matters where the frame is cropped hard (a phone held upright); a wide screen sees the whole frame anyway.
let FX = .5;
const focusAt = (c, x) => {
  const F = c.focus; if (!F) return .5; const f = Math.max(0, Math.min(1, x / Math.max(1, c.n - 1)));
  if (f <= F[0][0]) return F[0][1]; for (let i = 1; i < F.length; i++) if (f <= F[i][0]) { const u = (f - F[i - 1][0]) / (F[i][0] - F[i - 1][0]), e = u * u * (3 - 2 * u); return F[i - 1][1] + (F[i][1] - F[i - 1][1]) * e; }
  return F.at(-1)[1];
};
function cover(im, alpha) {
  if (!im) return false; const W = cv.width, H = cv.height, z = still ? 1 : 1.035, s = Math.max(W / im.width, H / im.height) * z, w = im.width * s, h = im.height * s;
  const X = Math.min(0, Math.max(W - w, (W - w) / 2 - (px + hx) * (w - W) * .9 - (FX - .5) * w));
  cx.globalAlpha = alpha; cx.drawImage(im, X, (H - h) / 2 - (py + hy) * (h - H) * .9, w, h); return true;
}
const frame = (c, x) => { // a fractional frame position: the nearest decoded frame at or before it and after it, blended
  const i = Math.max(0, Math.min(c.n - 1, x)), a = Math.floor(i);
  let lo = -1, hi = -1; for (let j = a; j >= 0 && a - j < 96; j--) if (c.frames[j]) { lo = j; break; } for (let j = a + 1; j < c.n && j - a < 96; j++) if (c.frames[j]) { hi = j; break; }
  if (lo < 0 && hi < 0) { for (let j = 1; j < c.n; j++) { if (c.frames[a - j]) { lo = a - j; break; } if (c.frames[a + j]) { lo = a + j; break; } } }
  if (lo < 0) return [c.frames[hi] || null, c.frames[hi] || null, 0, hi, 1];
  if (hi < 0) return [c.frames[lo], c.frames[lo], 0, lo, 1];
  const u = (i - lo) / (hi - lo); return [c.frames[lo], c.frames[hi], u, u < .5 ? lo : hi, hi - lo];
};
// words on the page that light up when the film reaches a place: data-lit="clipname@fraction"
const lits = [...document.querySelectorAll('[data-lit]')].map((el) => { const [c, r] = el.dataset.lit.split('@'), [f, e] = r.split('-'); return { el, k: clips.findIndex((x) => x.clip.includes(c)), f: +f, e: e === undefined ? Infinity : +e }; });
function draw(force) {
  const w = where(); let pos;
  if (w.hold >= 0) pos = { k: w.k, hold: w.hold }; else pos = { k: w.k, x: toFrame(clips[w.k], w.f) }; { const g0 = gpos(), t1 = performance.now(), dts = Math.max(.001, (t1 - (draw.t || t1 - 16)) / 1000); draw.t = t1; here = { k: w.k, x: pos.x ?? 0 }; const dv = (gpos() - g0) / dts; vel += (dv - vel) * Math.min(1, dts * 6); if (Math.abs(vel) > 2) dir = Math.sign(vel); }
  // ease toward where the scroll says we are, in frames
  const now = performance.now(), dt = Math.min(.05, (now - last) / 1000); last = now;
  if (!shown || still || force) shown = { ...pos }; else if (pos.hold === undefined && shown.hold === undefined && pos.k === shown.k) shown.x += (pos.x - shown.x) * (1 - Math.exp(-dt * 9)); else shown = { ...pos };
  { const kk = shown.k, ff = shown.hold !== undefined ? 0 : shown.x / Math.max(1, clips[kk].n - 1); for (const l of lits) l.el.classList.toggle('lit', l.k >= 0 && ((kk > l.k && l.e === Infinity) || (kk === l.k && ff >= l.f && ff < l.e))); }
  const kp = 1 - Math.exp(-dt * 3); px += (tx * .5 - px) * kp; py += (ty * .5 - py) * kp;
  // a person holding the camera: slow, never-repeating drift and a hair of roll (off for reduced motion)
  const t = now / 1000; if (!still) { hx = .05 * (Math.sin(t * .37) + .6 * Math.sin(t * .91 + 1.3)); hy = .05 * (Math.sin(t * .29 + 2.1) + .6 * Math.sin(t * .77)); }
  const roll = still ? 0 : .0011 * Math.sin(t * .23 + .7);
  cx.setTransform(1, 0, 0, 1, 0, 0); cx.translate(cv.width / 2, cv.height / 2); cx.rotate(roll); cx.translate(-cv.width / 2, -cv.height / 2);
  cx.globalAlpha = 1; cx.fillStyle = '#1a1210'; cx.fillRect(0, 0, cv.width, cv.height);
  let drew = false; const pin = (...ims) => { pinned.clear(); for (const im of ims) if (im) pinned.add(im); };
  FX = focusAt(clips[shown.k], shown.hold !== undefined ? 0 : shown.x);
  if (shown.hold !== undefined) { // between clip k-1 and clip k: dissolve the old clip's last frame into the new clip's first frame
    const A = clips[shown.k - 1].frames.at(-1), B = clips[shown.k].frames[0], h = Math.min(1, Math.max(0, (shown.hold - .3) / .4));
    drew = cover(A || B, 1); if (h > 0) cover(B, h * h * (3 - 2 * h)); if (drew) pin(A, B);
    AUD && AUD.note(shown.k, 0, A || B ? (B ? 0 : -1) : -1);
  } else { const [A, B, u, ia, gap] = frame(clips[shown.k], shown.x); AUD && AUD.note(shown.k, Math.round(shown.x), ia); drew = cover(A, 1); if (drew) pin(A, B); const v = gap > 1 ? u : Math.min(1, Math.max(0, (u - .3) / .4)), e = v * v * (3 - 2 * v); if (e > .01 && B !== A) cover(B, e); } // cross-fade only in the middle of a step: less time showing two frames at once
  if (!drew) for (const im of pinned) { cover(im, 1); break; } // nothing decoded for this moment yet: hold the last picture, never go dark
  cx.globalAlpha = 1; cx.setTransform(1, 0, 0, 1, 0, 0);
  atmosphere(t, clips[shown.k].haze ?? 1);
}
// drawn on twos like hand-made effects: a band of warm haze that breathes and drifts, stepped at 12 fps;
// then lens falloff on the bottom and left edges only (the menu's top-right corner stays clean)
function atmosphere(t, k) {
  const W = cv.width, H = cv.height, q = Math.floor(t * 12) / 12;
  if (k > 0) {
    const y = H * (.56 + .025 * Math.sin(q * .21)), h = H * .34, a = k * (.045 + .02 * Math.sin(q * .53));
    const g = cx.createLinearGradient(0, y - h / 2, 0, y + h / 2); g.addColorStop(0, 'rgba(255,196,150,0)'); g.addColorStop(.5, `rgba(255,196,150,${a})`); g.addColorStop(1, 'rgba(255,196,150,0)');
    cx.globalCompositeOperation = 'screen'; cx.fillStyle = g; cx.fillRect(0, y - h / 2, W, h); cx.globalCompositeOperation = 'source-over';
  }
  let g = cx.createLinearGradient(0, H * .68, 0, H); g.addColorStop(0, 'rgba(14,9,16,0)'); g.addColorStop(1, 'rgba(14,9,16,.3)'); cx.fillStyle = g; cx.fillRect(0, H * .68, W, H * .32);
  g = cx.createLinearGradient(0, 0, W * .22, 0); g.addColorStop(0, 'rgba(14,9,16,.22)'); g.addColorStop(1, 'rgba(14,9,16,0)'); cx.fillStyle = g; cx.fillRect(0, 0, W * .22, H);
}
// ?audit: count every drawn moment where the frame on screen is not the one the scroll asked for (a freeze or a jump)
const AUD = new URLSearchParams(location.search).has('audit') ? (window.__film = { draws: 0, stale: 0, blank: 0, worst: 0, streak: 0, maxStreak: 0, t0: 0, log: [],
  note(k, want, got) { const now = performance.now(), off = got < 0 ? Infinity : Math.abs(got - want), step = this.pk === k ? Math.abs(want - this.pw) : 0; this.pk = k; this.pw = want; this.draws++;
    if (got < 0) this.blank++; const bad = off > Math.max(1.5, 2 * step); if (bad) { this.stale++; this.worst = Math.max(this.worst, off === Infinity ? 1e9 : off); if (!this.t0) this.t0 = now; this.streak = now - this.t0; this.maxStreak = Math.max(this.maxStreak, this.streak); } else this.t0 = 0;
    this.log.push([Math.round(now), k, want, got]); } }) : null;
function tick() { draw(false); requestAnimationFrame(tick); }
size(); requestAnimationFrame(tick);
