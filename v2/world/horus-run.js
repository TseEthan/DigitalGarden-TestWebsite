// HORUS, Today: one prompt that grows into its live steps, then waits for a yes.
// The three requests are samples: nothing is read, moved or saved.
const RUNS = [
  { ask: 'Plan my evening', hit: /evening|tonight|plan (my|the) day|today/i, steps: [['Checking', 'your <b>calendar</b> after 5:00', 'Calendar', 1.7], ['Weighing', '<b>three open tasks</b> against your energy', 'Tasks', 2.1], ['Fitting in', 'a walk <b>after dinner</b>', 'Health', 1.6], ['Writing', 'a plan for you to approve', 'Notes', 1.9]], end: 'Outline for 45 minutes. Walk and call home after dinner. Read at 8:00.', yes: 'Keep it' },
  { ask: 'Get me ready for Friday', hit: /friday|case study|ready|outline/i, steps: [['Reading', 'your <b>case study notes</b>', 'Notion', 1.9], ['Finding', 'what’s missing: <b>two results</b> and a headline', 'Notes', 2.2], ['Holding', '<b>9:00 to 11:00</b> until you say yes', 'Calendar', 1.5], ['Listing', 'the questions only you can answer', 'Tasks', 1.8]], end: 'Two hours are on hold for tomorrow morning. The headline is yours to pick.', yes: 'Keep the hold' },
  { ask: 'Stress-test my plan', hit: /stress|second opinion|wrong|council|challenge/i, steps: [['Asking', '<b>three AI models</b> the same question', 'Agents', 2.2], ['Comparing', 'where they <b>disagree</b>', 'Agents', 1.9], ['Checking', 'how last month’s choice turned out', 'Notes', 1.7], ['Narrowing', 'it down to one question', 'Agents', 1.6]], end: 'They agree on the outline. One asks whether Project C can really wait.', yes: 'Good question' },
];
const TICK = '<svg class="tick" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.500 4.500 4.500L19 7.500"/></svg>', UP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
export function askFirst({ el, q, BOT, still, isApart }) {
    const wait = ms => new Promise(r => setTimeout(r, ms)); let id = 0, raf = 0, live = null, touched = false, told = false, tab = 'Today';

  /* ---------- the prompt that grows into its steps ---------- */
  const run = document.createElement('div'); run.className = 'run'; run.dataset.at = 'idle';
  run.innerHTML = `<div class="hi"><p class="big">Good evening, Ethan</p><p class="left">Three of seven done. One thing left that matters.</p></div>
    <div class="rwrap"><i class="glow" aria-hidden="true"></i><div class="rcard"><div class="rlist"><div><header><b></b><span>Sample run</span><time></time></header><ol></ol><div class="rend" aria-live="polite"></div></div></div>
    <form><input type="text" maxlength="80" autocomplete="off" aria-label="Give HORUS something to do" placeholder="What should HORUS do?"><button aria-label="Send">${UP}<i></i></button></form></div></div>
    <div class="rchips">${RUNS.map(r => `<button type="button">${r.ask}</button>`).join('')}</div>`;
  const $ = s => run.querySelector(s), inp = $('input'), go = $('form button'), ol = $('ol'), end = $('.rend'), clock = $('time');
  const ready = () => go.classList.toggle('go', !!inp.value.trim() || run.dataset.at === 'busy');
  const at = s => { run.dataset.at = s; go.setAttribute('aria-label', s === 'busy' ? 'Stop' : 'Send'); ready(); };
  function tick() { if (!live) return; const s = (performance.now() - live.t0) / 1000, k = Math.min(1, s / live.d); live.li.style.setProperty('--n', k); live.li.querySelector('time').textContent = Math.min(s, live.d).toFixed(1) + 's'; clock.textContent = ((performance.now() - live.start) / 1000).toFixed(1) + 's'; raf = requestAnimationFrame(tick); }
  const glow = li => { const c = $('.rcard').getBoundingClientRect(), r = li.getBoundingClientRect(); $('.glow').style.setProperty('--y', `${r.top - c.top + r.height / 2}px`); };
  function halt() { id++; cancelAnimationFrame(raf); live = null; }
  function stop() { halt(); ol.querySelectorAll('li:not([data-state=done])').forEach(l => { l.dataset.state = 'off'; }); end.innerHTML = '<p>Stopped. Nothing was changed.</p>'; at('done'); }
  async function start(job) { halt(); const me = id; inp.value = ''; $('header b').textContent = job.ask; clock.textContent = ''; end.innerHTML = '';
    ol.innerHTML = job.steps.map(([a, b, c], i) => `<li data-state="wait">${BOT(i)}${TICK}<b>${a}</b><span>${b}</span><em>${c}</em><time></time><u></u></li>`).join(''); at('busy'); const T0 = performance.now(); await wait(still ? 0 : 520);
    for (const [i, s] of job.steps.entries()) { if (me !== id) return; const li = ol.children[i]; li.dataset.state = 'on'; glow(li); live = { li, t0: performance.now(), d: s[3], start: T0 }; cancelAnimationFrame(raf); tick(); await wait(s[3] * 1000); if (me !== id) return; li.dataset.state = 'done'; li.style.setProperty('--n', 1); li.querySelector('time').textContent = s[3].toFixed(1) + 's'; }
    cancelAnimationFrame(raf); live = null; end.innerHTML = `<p>${job.end}</p><div><button type="button" data-yes>${job.yes}</button><button type="button" data-no>Change it</button></div>`; at('done'); }
  function send(t) { t = t.trim(); if (!t) return; const job = RUNS.find(r => r.ask.toLowerCase() === t.toLowerCase()) || RUNS.find(r => r.hit.test(t)); if (job) return start(job); halt(); ol.innerHTML = ''; clock.textContent = ''; $('header b').textContent = 'This demo knows three requests'; end.innerHTML = '<p>Pick one below, or use Ask HORUS for anything else.</p>'; inp.value = ''; at('done'); }
  $('form').addEventListener('submit', e => { e.preventDefault(); run.dataset.at === 'busy' && !inp.value.trim() ? stop() : send(inp.value); });
  inp.addEventListener('input', ready);
  run.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.parentNode.className === 'rchips') send(b.textContent); else if ('yes' in b.dataset) { end.innerHTML = '<p>Done. This is a demo, so nothing was saved.</p>'; inp.focus({ preventScroll: true }); } else if ('no' in b.dataset) { halt(); at('idle'); inp.focus({ preventScroll: true }); } });
  // it shows itself once, on its own, unless you get there first
  el.addEventListener('pointerdown', () => { touched = true; }, true); el.addEventListener('keydown', () => { touched = true; }, true);
  async function show() { if (told || touched || still) return; told = true; let calm = 0; while (calm < 5) { await wait(300); if (touched) return; calm = !el.hidden && !isApart() && tab === 'Today' && !document.hidden ? calm + 1 : 0; } for (const c of RUNS[0].ask) { if (touched) { inp.value = ''; return ready(); } inp.value += c; ready(); await wait(48); } await wait(380); if (!touched && tab === 'Today') send(inp.value); }

  /* ---------- a light that follows the cursor along the glass edges, on the dashboard and the page's own bars ---------- */
  const lit = () => [q('.slab'), document.querySelector('#dock'), document.querySelector('#tool')].filter(Boolean); if (!still && matchMedia('(hover:hover)').matches) { lit().forEach(n => { n.classList.add('lit'); if (!n.querySelector(':scope>.edge')) n.insertAdjacentHTML('beforeend', '<i class="edge" aria-hidden="true"></i>'); }); addEventListener('pointermove', e => lit().forEach(n => { const r = n.getBoundingClientRect(); n.style.setProperty('--mx', e.clientX - r.left + 'px'); n.style.setProperty('--my', e.clientY - r.top + 'px'); }), { passive: true }); }

  return { fill(t) { tab = t; if (t === 'Today') { q('.p0').replaceChildren(run); show(); } }, stop() { if (run.dataset.at === 'busy') stop(); } };
}
