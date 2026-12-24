// The living library's few words on screen: one prompt at a time, a short welcome, the controls card, the lever's
// panel and "Continue reading". Everything else is in the room.
export function makeUI(ctx, state) {
  const touch = matchMedia('(pointer: coarse)').matches, $ = (s) => document.querySelector(s), el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  let act = {}, shown = null, busyCheck = () => false;
  document.body.classList.add('play');

  // one prompt: what you can do with the thing in front of you
  const prompt = el('div', 'play-prompt'); prompt.setAttribute('role', 'status'); prompt.setAttribute('aria-live', 'polite'); prompt.hidden = true; document.body.append(prompt);
  const dot = el('div', 'play-dot'); dot.setAttribute('aria-hidden', 'true'); document.body.append(dot);
  const keyName = (k, owl) => ({ KeyE: owl ? 'R' : 'E', KeyF: 'F', Enter: '↵' })[k];

  // a short welcome on the first visit; afterwards only "Continue reading"
  const intro = el('section', 'play-intro'); intro.setAttribute('aria-label', 'Welcome');
  intro.innerHTML = `<h2>The Reading Room</h2><p>Three essays are waiting under the lamps. Walk over, look closer, pick one up, or skip straight to the list.</p>
    <p class="play-keys">${touch ? 'Left thumb to walk · drag to look · pinch to zoom · tap things to use them' : '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> walk · drag to look · <kbd>E</kbd> use · <kbd>Shift</kbd> faster'}</p>
    <div class="play-row"><button type="button" data-a="explore">Look around</button><button type="button" data-a="list">Essay list</button><button type="button" data-a="continue" hidden></button></div>`;
  document.body.append(intro);
  const cont = el('button', 'play-continue'); cont.type = 'button'; cont.hidden = true; document.body.append(cont);
  function refreshContinue() {
    const r = state.resume, e = r && ctx.ESSAYS.find((x) => x.slug === r.slug), b = intro.querySelector('[data-a="continue"]');
    for (const x of [cont, b]) { x.hidden = !e; if (e) x.textContent = `Continue reading: ${e.title} · ${Math.round(r.progress * 100)}%`; }
    if (!intro.hidden && e) cont.hidden = true;
  }
  intro.addEventListener('click', (e) => { const a = e.target.closest('button')?.dataset.a; if (!a) return; hideIntro(); if (a === 'list') act.list?.(); if (a === 'continue') act.resume?.(); });
  cont.onclick = () => act.resume?.();
  const firstVisit = !state.seen('intro'); intro.hidden = !firstVisit && !ctx.reduceIntro; if (!firstVisit) intro.hidden = true;
  function hideIntro() { if (intro.hidden) return; intro.classList.add('off'); state.see('intro'); setTimeout(() => { intro.hidden = true; refreshContinue(); }, 450); }

  // the controls card: keys, comfort settings, reading-only, reset
  const helpBtn = el('button', 'play-help-btn', '?'); helpBtn.type = 'button'; helpBtn.setAttribute('aria-label', 'Controls and settings'); helpBtn.setAttribute('aria-expanded', 'false'); document.body.append(helpBtn);
  const help = el('dialog', 'play-help'); help.setAttribute('aria-labelledby', 'playHelpH');
  help.innerHTML = `<h2 id="playHelpH">Controls</h2>
    <dl>${touch ? '<dt>Walk</dt><dd>Left thumb, anywhere low on the left; push to the edge to run</dd><dt>Look</dt><dd>Drag the room</dd><dt>Zoom</dt><dd>Pinch</dd><dt>Use</dt><dd>Tap the thing, or the round button</dd><dt>Go somewhere</dt><dd>Tap the floor</dd><dt>Owl</dt><dd>Round arrows rise and descend</dd>'
      : '<dt><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></dt><dd>Walk and step sideways</dd><dt><kbd>←</kbd><kbd>→</kbd></dt><dd>Turn</dd><dt>Drag</dt><dd>Look around</dd><dt><kbd>Shift</kbd></dt><dd>Walk faster</dd><dt>Click the floor</dt><dd>Walk there</dd><dt><kbd>E</kbd></dt><dd>Use (<kbd>R</kbd> as the owl)</dd><dt><kbd>F</kbd></dt><dd>Look closer</dd><dt><kbd>Esc</kbd></dt><dd>Stop, put down, step back</dd><dt><kbd>E</kbd> / <kbd>Q</kbd></dt><dd>Owl: rise and descend</dd>'}</dl>
    <label>Look speed <input type="range" min=".4" max="2" step=".1" data-p="sens"></label>
    <label><input type="checkbox" data-p="sway"> A little sway while walking</label>
    ${touch ? '<label>Thumb stick dead zone <input type="range" min="0" max=".35" step=".01" data-p="dead"></label><label><input type="checkbox" data-p="pad"> Arrow buttons instead of the thumb stick</label>' : ''}
    ${touch ? '' : '<button type="button" data-a="lock">Steer the view with the mouse (Esc to stop)</button>'}
    <div class="play-row"><button type="button" data-a="readonly">Just the essays</button><button type="button" data-a="reset">Forget my progress</button></div>
    <p class="play-small" data-store></p>
    <button type="button" class="close" data-a="close">Close</button>`;
  document.body.append(help);
  const sens = help.querySelector('[data-p="sens"]'), sway = help.querySelector('[data-p="sway"]');
  sens.value = state.prefs.sens; sway.checked = !!state.prefs.sway;
  sens.oninput = () => state.pref('sens', +sens.value); sway.onchange = () => state.pref('sway', sway.checked);
  const dead = help.querySelector('[data-p="dead"]'), padP = help.querySelector('[data-p="pad"]');
  if (dead) { dead.value = state.prefs.dead ?? .12; dead.oninput = () => state.pref('dead', +dead.value); }
  if (padP) { padP.checked = !!state.prefs.pad; padP.onchange = () => state.pref('pad', padP.checked); }
  help.querySelector('[data-store]').textContent = state.persistent ? 'Your place, bookmarks and progress are kept in this browser only.' : 'This browser isn’t keeping anything, so progress lasts for this visit only.';
  helpBtn.onclick = () => { help.showModal(); helpBtn.setAttribute('aria-expanded', 'true'); };
  help.addEventListener('close', () => helpBtn.setAttribute('aria-expanded', 'false'));
  help.addEventListener('click', (e) => { const a = e.target.closest('button')?.dataset.a; if (e.target === help) help.close();
    if (a === 'close') help.close(); if (a === 'lock') { help.close(); act.lock?.(); } if (a === 'readonly') { help.close(); act.readOnly?.(); }
    if (a === 'reset' && confirm('Forget your reading progress, bookmarks and the state of the desks in this browser?')) { act.reset?.(); help.close(); toast('Progress forgotten'); } });

  // the lever's panel: slide the weight, push the long end, read the essay
  const lev = el('section', 'play-lever'); lev.setAttribute('aria-label', 'The lever'); lev.hidden = true;
  lev.innerHTML = `<h2>Lever</h2>
    <div class="play-lv-rows"><div><span>Block</span><b data-r="block"></b></div><div><span>Brass weight</span><b data-r="weight"></b></div></div>
    <div class="play-notches" aria-hidden="true"></div>
    <p class="play-verdict" aria-live="polite"></p>
    <div class="play-row"><button type="button" data-a="left" aria-label="Slide the weight toward the pivot">◀ ${touch ? '' : '<kbd>A</kbd>'}</button><button type="button" data-a="push" aria-label="Push the long end (hold)">Push ${touch ? '(hold)' : '<kbd>Space</kbd>'}</button><button type="button" data-a="right" aria-label="Slide the weight away from the pivot">${touch ? '' : '<kbd>D</kbd>'} ▶</button></div>
    <p class="play-note" hidden>Half the weight, twice the arm: the block rises. That is all a force multiplier is.</p>
    <div class="play-row"><button type="button" data-a="read" class="play-primary">Read the essay</button><button type="button" data-a="done">Done ${touch ? '' : '<kbd>Esc</kbd>'}</button></div>`;
  document.body.append(lev);
  const pushB = lev.querySelector('[data-a="push"]');
  lev.addEventListener('click', (e) => { const a = e.target.closest('button')?.dataset.a; if (a === 'left') act.nudge?.(-1); if (a === 'right') act.nudge?.(1); if (a === 'read') act.leverRead?.(); if (a === 'done') act.leverDone?.(); });
  pushB.addEventListener('pointerdown', (e) => { e.preventDefault(); pushB.setPointerCapture(e.pointerId); act.push?.(true); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) pushB.addEventListener(t, () => act.push?.(false));
  pushB.addEventListener('keydown', (e) => { if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) { e.preventDefault(); act.push?.(true); } });
  pushB.addEventListener('keyup', (e) => { if (e.code === 'Enter' || e.code === 'Space') act.push?.(false); });

  // the touch action button: does what the prompt says
  // touch: a round button with a pictogram (the prompt above it says the words); its label stays for screen readers
  const actB = el('button', 'play-act'); actB.type = 'button'; actB.hidden = true; document.body.append(actB); actB.onclick = () => act.primary?.();
  actB.addEventListener('pointerdown', (e) => e.stopPropagation()); actB.addEventListener('contextmenu', (e) => e.preventDefault());
  const PICT = [[/talk|ask|margaret/i, '<path d="M4.5 6.5h15v9h-8l-4 3.5v-3.5h-3z"/><path d="M8.5 10.5h7M8.5 13h4"/>'], [/read|essay|book|unroll|diploma|list/i, '<path d="M12 7.5c-2-1.6-4.6-2-7.5-1.6v11.5c2.9-.4 5.5 0 7.5 1.6 2-1.6 4.6-2 7.5-1.6V5.9C16.6 5.5 14 5.9 12 7.5zM12 7.5v11.5"/>'],
    [/sit|perch|fire/i, '<path d="M7 4v9h10M7 13v7M17 13v7M7 9h9"/>'], [/look|closer/i, '<path d="M3 12q9-9 18 0-9 9-18 0z"/><circle cx="12" cy="12" r="2.6"/>'], [/lever|work|pull/i, '<path d="M7 20h10M12 20 16 6"/><circle cx="16.4" cy="5" r="2"/>']];
  const pict = (label) => `<svg viewBox="0 0 24 24" aria-hidden="true">${(PICT.find(([r]) => r.test(label)) || [0, '<path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V10m0-1a1.5 1.5 0 0 1 3 0v1.5m0-.5a1.5 1.5 0 0 1 3 0v4.5a6 6 0 0 1-6 6h-.6a6 6 0 0 1-4.8-2.4L5 15.5a1.5 1.5 0 0 1 2.3-1.9L9 15"/>'])[1]}</svg>`;
  function setAct(label) { if (actB.dataset.label === label) return; actB.dataset.label = label; actB.innerHTML = pict(label); const v = el('span', 'vh'); v.textContent = label; actB.append(v); actB.setAttribute('aria-label', label); actB.title = label; }
  const toastEl = el('div', 'play-toast'); toastEl.setAttribute('role', 'status'); document.body.append(toastEl); let toastT = 0;
  function toast(t) { toastEl.textContent = t; toastEl.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), 1800); }

  refreshContinue();
  return {
    bind(a) { act = a; }, setBusy(f) { busyCheck = f; },
    blocked: () => ctx.reader.open || ctx.list.open || help.open || document.body.classList.contains('play-talking') || busyCheck(), // a conversation holds the room still
    prompt(item, reach) {
      if (!item || ctx.reader.open) { if (shown) { prompt.hidden = true; actB.hidden = true; shown = null; } return; }
      const key = item.id + (reach ? 1 : 0) + (ctx.OWL ? 'o' : ''); if (key === shown) return; shown = key;
      prompt.innerHTML = reach ? item.actions.map((a) => touch ? `<span>${a.label}</span>` : `<span><kbd>${keyName(a.key, ctx.OWL)}</kbd> ${a.label}</span>`).slice(0, touch ? 1 : 2).join('') : `<span>${touch ? 'Tap' : 'Click'} to go to it</span>`;
      prompt.hidden = false; actB.hidden = !(touch && reach); setAct(item.actions[0].label);
    },
    lever(on, r) {
      lev.hidden = !on; document.body.classList.toggle('play-operating', on); if (!on) return;
      lev.querySelector('[data-r="block"]').textContent = r.block; lev.querySelector('[data-r="weight"]').textContent = r.weight; lev.querySelector('.play-verdict').textContent = r.verdict;
      lev.querySelector('.play-notches').innerHTML = Array.from({ length: r.n }, (_, i) => `<i${i === r.notch ? ' class="on"' : ''}></i>`).join('');
      lev.querySelector('[data-a="left"]').disabled = r.notch === 0; lev.querySelector('[data-a="right"]').disabled = r.notch === r.n - 1;
      if (!lev.contains(document.activeElement)) lev.querySelector('[data-a="right"]').focus({ preventScroll: true });
    },
    leverNote(on) { lev.querySelector('.play-note').hidden = !on; },
    toast, hideIntro, refreshContinue,
    reading(on) { document.body.classList.toggle('play-reading', on); if (!on) refreshContinue(); },
    carrying(slug) { document.body.classList.toggle('play-carrying', !!slug); },
    lockChanged(l) { document.body.classList.toggle('play-locked', l); if (l) toast('Mouse steers the view · Esc to stop'); },
    moved() { document.body.classList.add('play-moved'); hideIntro(); },
    get helpOpen() { return help.open; }, get introOpen() { return !intro.hidden; },
  };
}
