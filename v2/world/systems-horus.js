import { askFirst } from './horus-run.js';
import { sections, facts } from './horus-views.js';
import { planner } from './horus-planner.js';
// HORUS inside the Systems draft: a dashboard that comes apart in mid-air and snaps back together, and the team of agents. All figures are samples.
export const AGENTS = [
  ['Learning Coach', 'Turns what I read into questions I have to answer.'],
  ['Research Scout', 'Goes out, reads widely, and brings back only what matters.'],
  ['Idea Connector', 'Links today’s note to one I wrote months ago.'],
  ['Second Opinion', 'Asks several AI models the same question and shows me where they disagree.'],
  ['Decision Historian', 'Remembers what I chose, why, and how it turned out.'],
  ['Priority Planner', 'Suggests the next task and tells me why. I still pick.'],
  ['Workflow Fixer', 'Tries my routines, finds the slow step, and suggests a better one.'],
  ['Playbook Builder', 'Turns what worked once into steps I can use again.'],
];
const RECS = [['Finish the case study outline', 'It’s due Friday, takes about 45 minutes, and two other tasks are waiting on it.'], ['Reply to the two open emails', 'Ten minutes now clears your morning for deep work.'], ['Take the walk you moved yesterday', 'You have a free half hour, and you’ve been sitting since noon.']];
let rec = 0;
const li = a => `<ul>${a.map(([x, y, done]) => `<li${done ? ' class="done"' : ''}><span>${x}</span><em>${y || ''}</em></li>`).join('')}</ul>`, card = (t, b) => `<h4>${t}</h4>${b}`, bar = (t, n) => `<div class="bar"><span>${t}</span><em>${n}%</em><i style="--n:${n}%"></i></div>`;
// the Claude Code character: moves only while its agent works (see .bot in systems-draft.css)
const BOT = i => `<svg class="bot" data-m="${i % 4}" style="--d:${-(i * .37).toFixed(2)}s" viewBox="0 0 18 13" shape-rendering="crispEdges" aria-hidden="true"><path class="legs a" d="M4 9h1v3H4zM11 9h1v3h-1z"/><path class="legs b" d="M6 9h1v3H6zM13 9h1v3h-1z"/><g class="top"><path class="arm l" d="M1 5h3v2H1z"/><path class="arm r" d="M14 5h3v2h-3z"/><path d="M3 2h12v8H3z"/><g class="eyes"><path d="M5 4h1v2H5zM12 4h1v2h-1z"/></g></g></svg>`;
const ring = (n, t) => `<div class="num"><b>${n}%</b><span>${t}</span></div>`;
const hero = (t, p, side = '') => `<div class="say"><p class="big">${t}</p><p>${p}</p></div>${side}`, cols = (a, on, l) => `<div class="cols">${a.map((h, i) => `<span class="${i === on ? 'on' : ''}"><i style="--h:${h}%"></i>${l[i]}</span>`).join('')}</div>`, DAYS = [...'MTWTFSS'];
const pick = big => big ? `<div class="say"><h4>Recommended next</h4><p class="big">${RECS[rec][0]}</p><p>${RECS[rec][1]}</p><button class="chip" data-rec>Suggest another</button></div>` : `<h4>Do this first</h4><p class="mid">${RECS[rec][0]}</p><p>${RECS[rec][1]}</p>`;
const TABS = {
  'Today': () => [hero('Good evening, Ethan', 'Three of seven done. One thing left that matters.', ring(43, 'Today')), pick(), card('Schedule', li([['Deep work', '9:00', 1], ['Team call', '1:30', 1], ['Reading', '8:00']])), card('Habits', li([['Say one idea out loud', '', 1], ['Move for 30 minutes', ''], ['Call home', '']])), card('Reminders', li([['Send the invoice', 'Thu'], ['Renew library card', 'Sat']]))],
  'Agents': () => [`<div class="crew"><header><div><p class="big">Agents at work</p><p class="count"></p></div></header><ol>${AGENTS.map((a, i) => `<li data-a="${i}">${BOT(i)}<div><b>${a[0]}</b><p></p><u></u></div></li>`).join('')}</ol><p class="pass" aria-live="off"></p></div>`, '', '', '', ''],
  'Tasks': () => facts['Tasks'](),
  'Calendar': () => facts['Calendar'](),
  'Health': () => facts['Health'](),
  'Work': () => facts['Work'](),
  'Home & Money': () => facts['Home & Money'](),
  'Notes': () => facts['Notes'](),
};
const ICON = { Today: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>', Agents: '<circle cx="12" cy="12" r="2.6"/><circle cx="5" cy="6" r="2"/><circle cx="19" cy="6" r="2"/><circle cx="5" cy="18" r="2"/><circle cx="19" cy="18" r="2"/>', Tasks: '<path d="m4 12 5 5L20 6"/>', Calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>', Health: '<path d="M12 20S4 15 4 9.2C4 6 8.500 4.500 12 8c3.500-3.500 8-2 8 1.200C20 15 12 20 12 20z"/>', Work: '<rect x="4" y="8" width="16" height="11" rx="2"/><path d="M9 8V5h6v3"/>', 'Home & Money': '<path d="m4 11 8-7 8 7v9H4zM10 20v-6h4v6"/>', Notes: '<path d="M6 4h9l4 4v12H6zM9 12h7M9 16h5"/>' };
const el = document.createElement('div'); el.id = 'dash'; el.hidden = true; el.setAttribute('role', 'region'); el.setAttribute('aria-label', 'HORUS dashboard preview');
const esc = t => t.replace('&', '&amp;');
el.innerHTML = `<div class="rig"><div class="part slab"></div>
  <div class="part side"><h2>HORUS</h2><p class="by">Habits, Objectives, Routines, Utilization, Synthesis</p><div class="tabs" role="tablist" aria-orientation="vertical">${Object.keys(TABS).map((t, i) => `<button role="tab" data-tab="${esc(t)}" aria-selected="${!i}"><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[t]}</svg>${esc(t)}</button>`).join('')}<span class="bead" aria-hidden="true"><i></i></span></div><div class="more"><button data-again>Take it apart</button><p class="sample">Powered by Claude and Notion (Sample data)</p></div></div>
  <div class="part p0"></div><div class="part p1"></div><div class="part p2"></div><div class="part p3"></div><div class="part p4"></div></div>`;
document.querySelector('main').append(el);
const rig = el.querySelector('.rig'), q = s => el.querySelector(s); let tab = 'Today', live = [];

/* ---------- agents at work: eight small loops, one of which always comes back to the human ---------- */
const JOBS = [['Turning chapter three into five questions', 'Checking which ones you missed last week', 'Lining up tonight’s review'], ['Reading twelve articles on preventive care', 'Dropping the nine that repeat each other', 'Pulling quotes from the best three'], ['Comparing today’s note with 2024', 'Found a link: patience and compound interest', 'Adding both notes to one thread'], ['Asking three models the same question', 'Lining up where they disagree', 'Two of them disagree. Which headline?'], ['Logging this morning’s decision', 'Checking last month’s against the result', 'Writing down what changed'], ['Weighing deadlines against your energy', 'Moving the walk to 5:30', 'Putting the case study first'], ['Timing your weekly review', 'The slow step is copying notes by hand', 'Testing a shorter version'], ['Reading how the last launch went', 'Writing it as six steps', 'Removing the step nobody used']];
const PASS = ['Research Scout handed three sources to Idea Connector', 'Workflow Fixer sent a faster review to Playbook Builder', 'Decision Historian reminded Priority Planner what worked', 'Idea Connector gave Learning Coach a new question'];
let plan = null; const crew = JOBS.map((j, i) => ({ s: i % 2, n: 0, wait: false })); let beat = 0, clock = 0; crew[3].s = 2; crew[3].wait = true;
function paint(i) { const n = q(`[data-a="${i}"]`); if (!n) return; const c = crew[i], p = n.querySelector('p'), o = plan?.row(i); n.dataset.state = o ? o[1] : c.wait ? 'you' : c.done ? 'done' : 'on'; const txt = o ? o[0] : c.said || JOBS[i][c.s]; if (p.dataset.t !== txt) { p.dataset.t = txt; p.textContent = txt; p.getAnimations?.().forEach(a => a.cancel()); if (!still) p.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'ease-out' }); }
  if (c.wait) { if (!n.querySelector('.ask')) p.insertAdjacentHTML('afterend', '<div class="ask"><button data-say="Clear">The clear one</button><button data-say="Clever">The clever one</button></div>'); } else n.querySelector('.ask')?.remove(); n.style.setProperty('--n', o ? o[2] + '%' : c.wait ? '100%' : `${Math.min(100, (c.s + c.n) / 3 * 100)}%`); }
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
function crewDraw() { crew.forEach((_, i) => paint(i)); const st = [...el.querySelectorAll('.crew [data-a]')].map(n => n.dataset.state), w = st.filter(x => x === 'you').length, d = st.filter(x => x === 'done').length; const N = ['None', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight']; q('.count').textContent = `${N[8 - w - d]} working${d ? `, ${N[d].toLowerCase()} done` : ''}${w ? `. ${N[w]} need${w > 1 ? '' : 's'} you.` : '. Nothing needs you right now.'}`; q('.pass').textContent = PASS[Math.floor(beat / 6) % PASS.length]; }
function step() { beat++; const i = beat * 3 % 8, c = crew[i]; crew.forEach(k => { if (!k.wait && !k.done) k.n = Math.min(.92, k.n + .16); }); if (!c.wait) { delete c.said; c.n = 0; if (c.done) { c.done = false; c.s = 0; } else if (++c.s > 2) { c.s = 2; c.n = 1; c.done = true; c.said = 'Done. Saved to your notes.'; } if (i === 3 && c.s === 2 && !c.done) c.wait = true; } crewDraw(); }
const run = () => { clearInterval(clock); clock = 0; if (tab === 'Agents' && !el.hidden) { crewDraw(); if (!still) clock = setInterval(() => document.hidden || el.matches(':has(.ask button:focus-visible)') || step(), 1500); } };

// the open tab is a bead of glass: it sinks, slides along the rail as a stretched drop, and settles at the next tab
const tabs = q('.tabs'), bead = q('.bead'); let at = null;
function slide(jump) {
  const b = tabs.querySelector('[aria-selected=true]'); if (!b || !b.offsetWidth) return;
  const to = { x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight, n: b.dataset.tab }, was = at; at = to;
  if (was && was.n === to.n && was.x === to.x && was.y === to.y && was.w === to.w && was.h === to.h) return;
  const m = new DOMMatrix(getComputedStyle(bead).transform), W0 = bead.offsetWidth, H0 = bead.offsetHeight, a = { x: m.e + W0 / 2, y: m.f + H0 / 2, w: W0 * m.a, h: H0 * m.d };
  bead.getAnimations({ subtree: true }).forEach(n => n.cancel()); Object.assign(bead.style, { width: to.w + 'px', height: to.h + 'px', transform: `translate(${to.x}px,${to.y}px)` });
  if (jump || still || !was || was.n === to.n) return;
  const X = to.x + to.w / 2, Y = to.y + to.h / 2, up = Math.abs(Y - a.y) > Math.abs(X - a.x), far = up ? Math.abs(Y - a.y) / to.h : Math.abs(X - a.x) / to.w, ms = far < 1.6 ? 240 : far < 4 ? 280 : 320;
  const F = [], ease = u => 1 - (1 - u) ** 3; // leaves at full speed, so it answers the click at once
  for (let i = 0; i <= 30; i++) { const t = i / 30, k = Math.min(1, t / .74), u = ease(k), dive = Math.sin(Math.PI * k), z = Math.max(0, t - .74) / .26, hop = z ? .045 * Math.exp(-3.2 * z) * Math.sin(z * 11) : 0, long = 1 + dive * Math.min(.85, .3 + far * .14), thin = 1 - dive * .3;
    const sx = (a.w + (to.w - a.w) * u) / to.w * ((up ? thin : long) + hop), sy = (a.h + (to.h - a.h) * u) / to.h * ((up ? long : thin) + hop); F.push({ transform: `translate(${a.x + (X - a.x) * u - to.w / 2}px,${a.y + (Y - a.y) * u - to.h / 2}px) scale(${sx},${sy})`, opacity: 1 - dive * .28 }); }
  bead.animate(F, { duration: ms }); bead.firstChild.animate([{ transform: 'translateX(-130%) skewX(-18deg)', opacity: 0 }, { opacity: 1, offset: .45 }, { transform: 'translateX(330%) skewX(-18deg)', opacity: 0 }], { duration: 420, delay: ms * .6, easing: 'ease-in-out', fill: 'backwards' });
  const all = [...tabs.querySelectorAll('[role=tab]')], i0 = all.findIndex(n => n.dataset.tab === was.n), i1 = all.indexOf(b), dir = Math.sign(i1 - i0);
  for (let i = i0 + dir; i !== i1; i += dir) all[i].firstElementChild.animate([{ transform: 'none' }, { transform: up ? 'translateX(4px)' : 'translateY(-3px)' }, { transform: 'none' }], { duration: 170, delay: ms * .4 * Math.abs(i - i0) / Math.abs(i1 - i0) - 40, easing: 'ease-in-out' });
  b.firstElementChild.querySelectorAll('path,circle,rect,line,polyline').forEach(n => { n.setAttribute('pathLength', 1); n.animate([{ strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], { duration: 260, delay: ms * .2, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' }); });
}
new ResizeObserver(() => slide(true)).observe(tabs);
const today = askFirst({ el, q, BOT, still, isApart: () => isApart() }), views = sections({ el, q, BOT, still, AGENTS });
const fill = () => { rig.dataset.tab = tab; rig.toggleAttribute('data-full', views.has(tab)); if (!views.fill(tab)) TABS[tab]().forEach((h, i) => { q('.p' + i).innerHTML = h; }); el.querySelectorAll('[role=tab]').forEach(b => { const on = b.dataset.tab === tab; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; if (on && innerWidth <= 900) b.parentNode.scrollTo({ left: b.offsetLeft - 60, behavior: still ? 'auto' : 'smooth' }); }); slide(); run(); today.fill(tab); }; fill();
plan = planner({ el, q, BOT, still, AGENTS, isApart: () => isApart(), redraw: () => { if (tab === 'Agents' && !el.hidden) crewDraw(); } });
el.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.tab) { if (tab !== b.dataset.tab) { tab = b.dataset.tab; fill(); } } else if ('rec' in b.dataset) { rec = (rec + 1) % RECS.length; fill(); q('[data-rec]').focus(); } else if (b.dataset.say) { Object.assign(crew[3], { wait: false, done: true, said: `Going with the ${b.dataset.say.toLowerCase()} one. Thanks.` }); crewDraw(); } });
// a mouse opens a tab as the button goes down; touch waits for the tap, since a finger may be scrolling the tabs
el.addEventListener('pointerdown', e => { const b = e.target.closest('[role=tab]'); if (b && e.pointerType === 'mouse' && !e.button && tab !== b.dataset.tab) { tab = b.dataset.tab; fill(); } });
el.addEventListener('keydown', e => { const n = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!n || e.target.getAttribute('role') !== 'tab') return; e.preventDefault(); const k = Object.keys(TABS); tab = k[(k.indexOf(tab) + n + k.length) % k.length]; fill(); q('[aria-selected=true]').focus(); });
// what Ask HORUS is allowed to see: exactly what is on the screen, and nothing else
export const snapshot = () => ({ name_stands_for: LAYERS.map(l => l[0] + ': ' + l[1]), note: 'All figures are sample data for a portfolio preview.', tab_open: tab, tabs: Object.fromEntries(Object.entries(TABS).filter(([k]) => k !== 'Agents').map(([k, f]) => [k, f().map(h => { const d = document.createElement('div'); d.innerHTML = h.replace(/<\/(p|li|h4|span|b|em)>/g, ' $&'); return d.textContent.replace(/\s+/g, ' ').trim(); })])), week_progress: plan.week(), task_suggestions: RECS.map(r => r.join(': ')), agents: AGENTS.map(([name, job], i) => ({ name, job, now: plan.row(i)?.[0] || crew[i].said || JOBS[i][crew[i].s], needs_owner: plan.row(i) ? plan.row(i)[1] === 'you' : crew[i].wait })) });

/* ---------- take it apart: the dashboard tips over and separates into the five layers its name stands for ---------- */
const week = a => `<span class="wk">${[...a].map(x => `<i${x === '1' ? ' class="on"' : ''}></i>`).join('')}</span>`, line = (t, n) => `<p>${t}<u style="--n:${n}%"></u></p>`;
const LAYERS = [
  ['Habits', 'Agents remind me. I do the reps.', 'Today', `<p>Say one idea out loud${week('1101111')}</p><p>Move for 30 minutes${week('1011010')}</p><p>Call home${week('0010001')}</p>`],
  ['Objectives', 'My second brain knows what I’m aiming for.', 'Work', line('Publish the case study', 80) + line('Run a half marathon', 45) + line('Save for a trip home', 40)],
  ['Routines', 'AI agents run my repeat work.', 'Calendar', '<div class="day"><span style="flex:3">Deep work</span><span style="flex:2">Calls</span><span style="flex:1.5">Move</span><span style="flex:2">Read</span></div><p class="hrs"><span>9:00</span><span>1:30</span><span>5:30</span><span>8:00</span></p>'],
  ['Utilization', 'Agents take the busywork. I keep the hard calls.', 'Agents', '<div class="use">' + [70, 45, 88, 30, 60, 52, 24, 38].map(h => `<i style="height:${h}%"></i>`).join('') + '</div>'],
  ['Synthesis', 'My second brain learns from what I write.', 'Notes', '<p class="q">People don’t need another watch. They need more time.</p>'] ];
const ap = document.createElement('div'); ap.className = 'apart';
ap.innerHTML = `<div class="iso" aria-hidden="true">${LAYERS.map((l, i) => `<div class="sheet" data-l="${i}" style="--k:${i - 2};--i:${i}">${l[3]}</div>`).join('')}</div><ol>${LAYERS.map((l, i) => `<li style="--k:${i - 2};--i:${i}"><button data-l="${i}" aria-pressed="false"><b>${l[0]}</b><span>${l[1]}</span></button><button class="see" data-see="${l[2]}">Open ${l[2]}</button></li>`).join('')}</ol><button class="back2" data-together>Put it back together</button>`;
el.append(ap); let turn = 0, pickd = -1; const wait = ms => new Promise(f => setTimeout(f, ms));
const lift = i => { pickd = i; ap.toggleAttribute('data-one', i >= 0); ap.querySelectorAll('[data-l]').forEach(n => { const on = +n.dataset.l === i; n.classList.toggle('on', on); if (n.tagName === 'BUTTON') { n.setAttribute('aria-pressed', on); n.parentNode.classList.toggle('on', on); } }); };
const set = on => { if (on) views.stop(); el.toggleAttribute('data-apart', on); rig.inert = on; lift(-1); };
export const isApart = () => el.hasAttribute('data-apart') && !el.hidden, together = () => { turn++; set(false); q('[data-again]').focus({ preventScroll: true }); };
ap.addEventListener('click', e => { const l = e.target.closest('[data-l]'), see = e.target.closest('[data-see]'); if (see) { tab = see.dataset.see; fill(); together(); } else if (e.target.closest('[data-together]')) together(); else if (l) { turn++; lift(+l.dataset.l === pickd ? -1 : +l.dataset.l); } });
q('[data-again]').addEventListener('click', () => { turn++; set(true); ap.querySelector('ol button').focus({ preventScroll: true }); });
// from = where the falcon is on screen. The first time, it opens into its layers once and closes again; after that it simply opens
export async function burst(from, calm) { const me = ++turn; live.forEach(a => a.cancel()); live = []; el.hidden = false; set(false); run(); if (calm || !rig.animate) return;
  const r = rig.getBoundingClientRect(), dx = from ? from[0] - r.left - r.width / 2 : 0, dy = from ? from[1] - r.top - r.height / 2 : 0;
  live.push(rig.animate([{ transform: `translate(${dx}px,${dy}px) scale(.03)`, opacity: 0 }, { opacity: 1, offset: .3 }, { transform: 'none', opacity: 1 }], { duration: 750, easing: 'cubic-bezier(.2,.8,.2,1)' }));
  await wait(1100); if (me !== turn) return new Promise(() => {}); }
export const hide = () => { turn++; live.forEach(a => a.cancel()); live = []; set(false); today.stop(); views.stop(); plan.stop(); el.hidden = true; clearInterval(clock); };
