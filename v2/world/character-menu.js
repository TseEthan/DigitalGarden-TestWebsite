// The compact character selector: one small portrait of who you are; click it for a little menu (You, Reader, Owl and,
// when it exists, Rowan). library.js still owns the switch itself: it listens for clicks on [data-character] inside
// #characterBar and sets aria-pressed on them; this file only opens, closes and mirrors that state.
//
// Hooks for the coordinator (window.__charMenu):
//   refresh()            re-read window.__chars?.rowan / ?me=rowan and the current character
//   onTransform(fn)      fn() runs when the transform button is pressed (it also dispatches 'rowan:transform' on window)
//   showTransform(bool)  force the transform button on or off (default: shown only while Rowan is the current character)
//   current              the current character name
const bar = document.getElementById('characterBar');
if (bar && bar.querySelector('#charToggle')) {
  const toggle = bar.querySelector('#charToggle'), menu = bar.querySelector('#charMenu'), portrait = toggle.querySelector('.char-portrait'), nameEl = toggle.querySelector('.char-name');
  const transform = bar.querySelector('#charTransform'), q = new URLSearchParams(location.search);
  const PLAY = /[?&]look=real\b/.test(location.search) && /[?&]play=1\b/.test(location.search);
  const items = () => [...menu.querySelectorAll('[data-character]')].filter((b) => !b.hidden);
  const label = (b) => b.querySelector('span')?.textContent || b.dataset.character;
  let current = null, forceT = null; const tCbs = [];

  const youItem = menu.querySelector('[data-character="first"]'); if (youItem) youItem.hidden = !PLAY;
  const rowanOn = () => !!(window.__chars && window.__chars.rowan) || q.get('me') === 'rowan';

  function sync() {
    const rowan = menu.querySelector('[data-character="rowan"]'); if (rowan) rowan.hidden = !rowanOn();
    for (const b of bar.querySelectorAll('button:not([data-character])')) if (b.hasAttribute('aria-pressed')) b.removeAttribute('aria-pressed'); // library.js marks every button in the bar
    let cur = menu.querySelector('[data-character][aria-pressed="true"]');
    if (!cur && q.get('me') === 'rowan' && rowanOn()) cur = menu.querySelector('[data-character="rowan"]');
    for (const b of menu.querySelectorAll('[data-character]')) { const on = b === cur; if (b.getAttribute('aria-checked') !== String(on)) b.setAttribute('aria-checked', String(on)); b.tabIndex = -1; }
    if (cur && cur.dataset.character !== current) {
      current = cur.dataset.character; const svg = cur.querySelector('svg'); if (svg) portrait.replaceChildren(svg.cloneNode(true));
      nameEl.textContent = label(cur); toggle.setAttribute('aria-label', `Character: ${label(cur)}. Choose another`); toggle.title = label(cur);
      bar.dataset.current = current;
    }
    const tOn = forceT != null ? forceT : current === 'rowan' && rowanOn(); if (transform.hidden === tOn) transform.hidden = !tOn;
  }
  new MutationObserver(sync).observe(bar, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });

  const isOpen = () => !menu.hidden;
  function open(focus = 'current') {
    sync(); if (isOpen()) return; menu.hidden = false; toggle.setAttribute('aria-expanded', 'true'); bar.classList.add('open');
    const list = items(), cur = list.find((b) => b.getAttribute('aria-checked') === 'true');
    const tgt = focus === 'last' ? list[list.length - 1] : focus === 'first' ? list[0] : cur || list[0];
    if (focus !== 'none') tgt?.focus({ preventScroll: true });
  }
  function close(refocus = false) { if (!isOpen()) return; menu.hidden = true; toggle.setAttribute('aria-expanded', 'false'); bar.classList.remove('open'); if (refocus) toggle.focus({ preventScroll: true }); }

  toggle.addEventListener('click', (e) => { if (isOpen()) close(); else open(e.detail ? 'none' : 'current'); });
  toggle.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); open('current'); } else if (e.key === 'ArrowUp') { e.preventDefault(); open('last'); }
    else if (e.key === 'Escape' && isOpen()) { e.preventDefault(); e.stopPropagation(); close(true); }
  });
  menu.addEventListener('keydown', (e) => {
    const list = items(), i = list.indexOf(document.activeElement);
    const go = (j) => { e.preventDefault(); list[(j + list.length) % list.length]?.focus({ preventScroll: true }); };
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') go(i + 1); else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') go(i - 1);
    else if (e.key === 'Home') go(0); else if (e.key === 'End') go(list.length - 1);
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
    else if (e.key === 'Tab') close(false);
    else if (e.key === ' ' || e.key === 'Enter') e.stopPropagation(); // the page's own Space/Enter (run, use) must not fire from the menu
  });
  // the choice: library.js handles the click (it bubbles to #characterBar); afterwards the menu folds away
  menu.addEventListener('click', (e) => { const b = e.target.closest('[data-character]'); if (!b) return; const kb = !e.detail; setTimeout(() => { sync(); close(kb); }, 0); });
  document.addEventListener('pointerdown', (e) => { if (isOpen() && !bar.contains(e.target)) close(false); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) { e.preventDefault(); e.stopPropagation(); close(bar.contains(document.activeElement)); } }, true);
  addEventListener('blur', () => close(false));
  transform.addEventListener('click', () => { window.dispatchEvent(new CustomEvent('rowan:transform', { detail: { from: current } })); for (const f of tCbs) try { f(current); } catch (err) { console.warn(err); } });
  addEventListener('chars:changed', sync);

  window.__charMenu = {
    refresh: sync, open: () => open('current'), close: () => close(false), get isOpen() { return isOpen(); }, get current() { return current; },
    onTransform(fn) { if (typeof fn === 'function') tCbs.push(fn); }, showTransform(on) { forceT = on == null ? null : !!on; sync(); },
  };
  sync();
}
