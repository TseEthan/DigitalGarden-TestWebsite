// The living library's memory: one small, versioned record in localStorage. No accounts, no network, nothing personal.
// Works without storage (private windows, blocked cookies): it then remembers for this visit only.
const KEY = 'essays.play.v1', VERSION = 1;
const blank = () => ({ v: VERSION, essays: {}, desks: {}, loc: null, prefs: { sens: 1, sway: true, lock: false }, seen: {} });

let store = null;
try { const k = '__essays_probe'; localStorage.setItem(k, '1'); localStorage.removeItem(k); store = localStorage; } catch { store = null; }

function load() {
  if (!store) return blank();
  try {
    const raw = JSON.parse(store.getItem(KEY) || 'null');
    if (!raw || typeof raw !== 'object' || raw.v !== VERSION) return blank(); // an unknown version starts fresh rather than misreading old data
    const b = blank(); return { ...b, ...raw, prefs: { ...b.prefs, ...(raw.prefs || {}) }, essays: raw.essays || {}, desks: raw.desks || {}, seen: raw.seen || {} };
  } catch { return blank(); }
}

export function makeState() {
  let s = load(), t = 0;
  const save = () => { if (!store) return; clearTimeout(t); t = setTimeout(() => { try { store.setItem(KEY, JSON.stringify(s)); } catch { /* full or blocked: keep going in memory */ } }, 120); };
  const essay = (slug) => (s.essays[slug] ||= { opened: 0, read: false, progress: 0, bookmarks: [], at: 0 });
  return {
    get persistent() { return !!store; },
    get prefs() { return s.prefs; },
    pref(k, v) { s.prefs[k] = v; save(); },
    essay: (slug) => s.essays[slug] || null,
    opened(slug) { const e = essay(slug); e.opened++; e.at = Date.now(); s.last = slug; save(); },
    // opening is not reading: an essay counts as read once most of it has been on screen
    progress(slug, f) { const e = essay(slug); e.progress = Math.max(0, Math.min(1, f)); e.pos = e.progress; if (f > .9) e.read = true; e.at = Date.now(); s.last = slug; save(); },
    bookmark(slug, f, label) { const e = essay(slug); if (!e.bookmarks.some((b) => Math.abs(b.f - f) < .01)) e.bookmarks.push({ f, label, at: Date.now() }); e.bookmarks.sort((a, b) => a.f - b.f); save(); },
    unbookmark(slug, f) { const e = essay(slug); e.bookmarks = e.bookmarks.filter((b) => Math.abs(b.f - f) >= .005); save(); },
    // the essay to offer under "Continue reading": the last one opened and not finished
    get resume() { const e = s.last && s.essays[s.last]; return e && !e.read && e.progress > .02 ? { slug: s.last, progress: e.progress } : null; },
    desk: (id) => s.desks[id] || null,
    setDesk(id, v) { s.desks[id] = { ...(s.desks[id] || {}), ...v }; save(); },
    get loc() { return s.loc; },
    setLoc(l) { s.loc = l; save(); },
    seen: (k) => !!s.seen[k],
    see(k) { s.seen[k] = Date.now(); save(); },
    reset() { s = blank(); if (store) try { store.removeItem(KEY); store.removeItem('essays.play.character'); } catch { /* ignore */ } },
  };
}
