// The site menu: always on screen, as plain words. A column at top right; one line across the top on narrow screens.
const PAGES = [['About', './'], ['Introspection', './introspection.html'], ['Systems', './systems.html'], ['Learning', './essays.html'], ['Contact', './contact.html']];
const painted = document.body.classList.contains("painted");
const here = painted ? "" : location.pathname.replace(/index\.html$/, '').split('/').pop(), home = here === '', at = document.body.dataset.in || here, nav = document.createElement('nav'), still = matchMedia('(prefers-reduced-motion: reduce)');
nav.id = 'menu'; nav.setAttribute('aria-label', 'Site'); if (home) document.body.classList.add('story');
nav.innerHTML = `<ol>${PAGES.map(([t, h], i) => `<li><a href="${h}"${h.replace('./', '') === at ? ' aria-current="page"' : ''}><span>0${i + 1}</span>${t}</a></li>`).join('')}</ol><a class="orig" href="/?nointro">Back to the minimalistic site</a>`;
if (painted) {
  const back = nav.querySelector('.orig');
  back.textContent = 'Minimalistic site';
  back.setAttribute('aria-label', 'Back to the minimalistic site');
  // The standalone preview and the Digital Garden run on separate local ports.
  if (location.port === '3200' && location.pathname === '/pilot.html') {
    const garden = new URL('/', location.href);
    garden.port = '3100';
    back.href = garden.href;
  }
}
document.body.prepend(nav);
if (home) {
  nav.querySelector('a').onclick = (e) => { e.preventDefault(); scrollTo({ top: 0, behavior: still.matches ? 'auto' : 'smooth' }); };
}
if (home && !painted) {
  // chapter text fades as it leaves, so it never slides through the menu
  const pins = [...document.querySelectorAll('.pin')], fade = () => { const span = innerHeight * (innerWidth < 901 ? .1 : .45); for (const p of pins) { const y = p.getBoundingClientRect().top; p.style.opacity = y < 0 ? Math.max(0, 1 + y / span) : 1; } document.body.classList.toggle('ending', scrollY > document.documentElement.scrollHeight - innerHeight * 1.35); };
  addEventListener('scroll', fade, { passive: true }); addEventListener('resize', fade); fade();
}

// "how I got here": a slow flight down to the first chapter, handed back the moment the visitor takes over
const how = document.getElementById('how');
if (how) how.onclick = (e) => {
  const section = document.getElementById(how.hash.slice(1));
  if (!section || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  const to = section.offsetTop + (painted ? 0 : innerHeight * .1), from = scrollY;
  if (still.matches) return scrollTo(0, to);
  const controller = new AbortController();
  const cancel = () => controller.abort();
  for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown', 'resize']) {
    addEventListener(type, cancel, { passive: true, signal: controller.signal });
  }
  const duration = painted ? 5100 : 3400;
  let start;
  requestAnimationFrame(function fly(t) {
    if (controller.signal.aborted) return;
    start ??= t;
    const u = Math.min(1, (t-start)/duration);
    // A short ramp, steady travel and a soft landing at the shop.
    const q = painted ? u-Math.sin(2*Math.PI*u)/(2*Math.PI)
                      : u<.5 ? 4*u**3 : 1-(-2*u+2)**3/2;
    scrollTo(0, from+(to-from)*q);
    if (u<1) requestAnimationFrame(fly);
    else cancel();
  });
};

import('./warm.js').catch(() => {}); // quietly loads the Contact page's files for later
