// The intro's "mental model" panel. Words come from the original site's About page (v2/index.html, TIPS).
const DEF = {
  rule: 'What do people need <em>now</em>? And how do we fulfill that need in the next 5 years instead of 50?',
  systems: '<b>Turning process into leverage.</b> The people, infrastructure, and tools (AI included) that make strategy, operations, and growth repeatable.',
  strategy: '<b>Turning complexity into direction.</b> Using research, evidence, and ontologies to uncover the truth and communicate our next steps.',
  operations: '<b>Turning commitments into delivery.</b> Everything the business does, day to day, to get its product or service into customers’ hands, every time.',
  growth: '<b>Turning attention into adoption.</b> Uniting sales, business development, and marketing into a go-to-market engine.',
  star: '<b>Giving first, and giving more.</b> Time is the one thing no one can earn back, so I try to return more of it than I use.',
};
const mm = document.getElementById('mm'), open = document.getElementById('mm-open'), def = mm.querySelector('.def'), parts = [...mm.querySelectorAll('[data-k]')];
let timer = 0;
const pick = (k) => { for (const p of parts) p.setAttribute('aria-pressed', p.dataset.k === k); def.innerHTML = k ? DEF[k] : 'Choose any part to see what it means.'; };
function show() { clearTimeout(timer); pick(''); mm.hidden = false; mm.offsetWidth; document.body.classList.add('mm-on'); open.setAttribute('aria-expanded', 'true'); mm.querySelector('h2').focus({ preventScroll: true }); }
function hide(back = true) { if (!document.body.classList.contains('mm-on')) return; document.body.classList.remove('mm-on'); open.setAttribute('aria-expanded', 'false'); timer = setTimeout(() => { mm.hidden = true; }, 320); if (back) open.focus({ preventScroll: true }); }
open.addEventListener('click', () => (document.body.classList.contains('mm-on') ? hide() : show()));
mm.querySelector('.x').addEventListener('click', () => hide());
for (const p of parts) p.addEventListener('click', () => pick(p.getAttribute('aria-pressed') === 'true' ? '' : p.dataset.k));
addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
document.addEventListener('pointerdown', (e) => { if (!mm.contains(e.target) && !open.contains(e.target)) hide(false); });
