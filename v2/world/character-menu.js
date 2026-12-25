// The character bar: Rowan is the only character (the old menu, You / Reader / Owl, is gone). It holds his portrait, which
// is also the transform toggle, and the view button (Rowan or first person, V). rowan-mode.js owns the button's behaviour (it shows it while
// Rowan is in the room, toggles on click, sets aria-pressed / title / aria-label to Transform or Land); this file only
// mirrors that state into the portrait (Rowan or the Lantern-Warden) and the hover label.
//
// window.__charMenu (kept so older callers do not break):
//   current             'rowan' or 'first' (the first-person view)
//   refresh()           re-read the state now
//   onTransform(fn)     fn('rowan' | 'warden') runs after the button is pressed
//   showTransform(bool) force the button on or off (null: rowan-mode decides)
//   open() / close() / isOpen   no menu any more: no-ops, isOpen false
const bar = document.getElementById('characterBar');
if (bar) {
  const btn = bar.querySelector('#charTransform'), nameEl = btn && btn.querySelector('.char-name');
  const tCbs = []; let forceT = null;
  bar.dataset.current = 'rowan';
  const flying = () => btn.getAttribute('aria-pressed') === 'true' || document.body.classList.contains('rowan-flying');
  function sync() {
    if (!btn) return;
    const w = flying(); bar.classList.toggle('warden', w);
    const word = w ? 'Land' : 'Transform';
    if (nameEl && nameEl.dataset.word !== word) { nameEl.dataset.word = word; nameEl.innerHTML = `${word} <kbd>T</kbd>`; }
    if (forceT != null && btn.hidden === forceT) btn.hidden = !forceT;
    syncView();
    bar.classList.toggle('empty', btn.hidden && (!viewB || viewB.hidden));
  }
  // The view button (2026-12-25): Rowan (third person) or first person, the only two ways to be in the room. V toggles it;
  // T in first person brings Rowan back and transforms him once he is on his feet.
  const viewB = bar.querySelector('#charView'), viewName = viewB && viewB.querySelector('.char-name');
  let fp = false;
  function syncView() {
    if (!viewB) return;
    const air = flying() || document.body.classList.contains('rowan-flying') || /transform|landing|revers/.test((window.__rowan && window.__rowan.mode) || '');
    const want = !(window.__chars && window.__chars.rowan) || air; if (viewB.hidden !== want) viewB.hidden = want;
    bar.classList.toggle('fp', fp); bar.dataset.current = fp ? 'first' : 'rowan';
    viewB.dataset.view = fp ? 'rowan' : 'first';
    const word = fp ? 'Rowan' : 'First person', label = fp ? 'Back to Rowan (third person)' : 'First person view';
    viewB.setAttribute('aria-pressed', String(fp)); viewB.title = label; viewB.setAttribute('aria-label', label);
    if (viewName && viewName.dataset.word !== word) { viewName.dataset.word = word; viewName.innerHTML = `${word} <kbd>V</kbd>`; }
  }
  addEventListener('character:switched', (e) => { fp = !!(e.detail && e.detail.to === 'first'); sync(); });
  if (viewB) viewB.addEventListener('click', () => { if (viewB.hidden) return; setTimeout(sync, 0); });
  const typing = (t) => !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
  const blockedNow = () => !!document.querySelector('dialog[open]') || document.body.classList.contains('play-reading') || document.body.classList.contains('play-operating') || document.body.classList.contains('play-talking');
  addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || typing(e.target) || blockedNow() || !viewB) return;
    if (e.code === 'KeyV' && !viewB.hidden) { e.preventDefault(); viewB.click(); return; }
    if (e.code === 'KeyT' && fp) {            // first person has no body to transform: Rowan comes back, then transforms
      e.preventDefault(); e.stopImmediatePropagation(); viewB.click();
      const t0 = performance.now(); const go = () => { const r = window.__rowan; if (r && r.mode === 'walk' && !fp) { dispatchEvent(new CustomEvent('rowan:transform', { detail: { source: 'key' } })); return; } if (performance.now() - t0 < 6000) setTimeout(go, 120); }; setTimeout(go, 150);
    }
  }, true);
  setInterval(sync, 500);
  if (btn) {
    new MutationObserver(sync).observe(btn, { attributes: true, attributeFilter: ['aria-pressed', 'hidden'] });
    new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    btn.addEventListener('click', () => { const was = flying() ? 'warden' : 'rowan'; for (const f of tCbs) try { f(was); } catch (err) { console.warn(err); } });
  }
  window.__charMenu = {
    refresh: sync, open() {}, close() {}, get isOpen() { return false; }, get current() { return fp ? 'first' : 'rowan'; },
    onTransform(fn) { if (typeof fn === 'function') tCbs.push(fn); }, showTransform(on) { forceT = on == null ? null : !!on; sync(); },
  };
  sync();
}
